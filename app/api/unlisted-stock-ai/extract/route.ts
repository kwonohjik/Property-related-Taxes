/**
 * 비상장주식 PDF 자동 입력 API Route — **로컬 개발 서버 전용**(계획 D-1·D-5).
 *
 * POST /api/unlisted-stock-ai/extract  multipart `files`[] (PDF)
 *
 *   Rate limit(분당 5 · 업로드 1회 = 1회) → 개발 서버 게이트 → API 키(CLI 실행부면 생략) → 파일 개수·크기 → `%PDF-` → 쪽 수
 *   → NDJSON 스트림(`UnlistedAiStreamEvent` 한 줄씩): 분류 → 문서별 추출(쪽 분할 D-17) → 검산 → `result`
 *
 * 값을 계산·판단하지 않는다 — 칸 매핑·질문은 PR-3(`bundle`로 만든다). 이 경로는 proxy를 거치지 않는다(본문 10MB 잘림 — `proxy.ts`).
 */
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp, shouldBypassRateLimit } from "@/lib/api/rate-limit";
import { aiRateLimitBypass, checkUnlistedStockAiAccess, usesCliRunner } from "@/lib/unlisted-stock-ai/access-guard";
import { runStructuredViaCli } from "@/lib/claude-cli/runner";
import { UNLISTED_AI_LIMITS } from "@/lib/unlisted-stock-ai/limits";
import { inspectPdf, isPdfBytes } from "@/lib/unlisted-stock-ai/pdf-inspect";
import { runUnlistedAiPipeline, type PipelineFile } from "@/lib/unlisted-stock-ai/pipeline";
import { ExtractionFailedError } from "@/lib/one-house-ai/model";
import type { UnlistedAiErrorCode, UnlistedAiStreamEvent } from "@/lib/unlisted-stock-ai/route-contract";

// V-2 실측: 분류 10~18초 + 추출 문서당 8~34초(동시 4) — 사례 K 11문서 86~90초. 여유를 둔다.
export const maxDuration = 300;

const MB = 1024 * 1024;
const fail = (status: number, code: UnlistedAiErrorCode, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`unlisted-stock-ai-extract:${getClientIp(request)}`, {
    limit: 5,
    windowMs: 60_000,
    bypass: aiRateLimitBypass(shouldBypassRateLimit(request)),
  });
  if (!rl.allowed) return fail(429, "RATE_LIMITED", "요청이 너무 많습니다. 잠시 후 다시 시도하세요");

  const gate = checkUnlistedStockAiAccess();
  if (!gate.ok) return fail(gate.status, gate.code, gate.message);

  // 키 값은 응답·로그에 남기지 않는다. CLI 실행부는 키 대신 구독 로그인을 쓴다
  const useCli = usesCliRunner();
  if (!useCli && !process.env.ANTHROPIC_API_KEY) return fail(503, "AI_UNAVAILABLE", "PDF 자동 입력이 설정되지 않았습니다(ANTHROPIC_API_KEY).");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "INVALID_INPUT", "업로드 본문을 읽을 수 없습니다");
  }
  const uploads = form.getAll("files").filter((f): f is File => f instanceof File);
  const L = UNLISTED_AI_LIMITS;
  if (uploads.length === 0) return fail(400, "INVALID_INPUT", "PDF 파일을 1개 이상 올리세요");
  if (uploads.length > L.maxFiles) return fail(400, "INVALID_INPUT", `파일은 ${L.maxFiles}개까지 올릴 수 있습니다`);
  const big = uploads.find((f) => f.size > L.maxFileBytes);
  if (big) return fail(413, "FILE_TOO_LARGE", `「${big.name}」이 ${L.maxFileBytes / MB}MB를 넘습니다`);
  if (uploads.reduce((n, f) => n + f.size, 0) > L.maxTotalBytes) {
    return fail(413, "FILE_TOO_LARGE", `파일 합계가 ${L.maxTotalBytes / MB}MB를 넘습니다`);
  }

  const files: PipelineFile[] = [];
  for (const f of uploads) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (!isPdfBytes(bytes)) return fail(400, "NOT_PDF", `「${f.name}」은 PDF가 아닙니다`);
    try {
      files.push({ name: f.name, bytes, inspected: await inspectPdf(bytes) });
    } catch {
      return fail(400, "NOT_PDF", `「${f.name}」을 PDF로 열 수 없습니다(암호·손상 여부를 확인하세요)`);
    }
  }
  const pages = files.reduce((n, f) => n + f.inspected.pageCount, 0);
  if (pages > L.maxTotalPages) return fail(413, "TOO_MANY_PAGES", `쪽 수 합계(${pages})가 ${L.maxTotalPages}쪽을 넘습니다`);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: UnlistedAiStreamEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
      send({ type: "stage", stage: "inspect", done: files.length, total: files.length });
      try {
        const data = await runUnlistedAiPipeline({
          files,
          signal: request.signal,
          emit: send,
          runner: useCli ? runStructuredViaCli : undefined,
          subscription: useCli,
        });
        send({ type: "result", data });
      } catch (e) {
        // 사용자가 떠나 요청이 끊겼다 — 받을 쪽이 없다
        if (request.signal.aborted) {
          controller.close();
          return;
        }
        if (e instanceof ExtractionFailedError) send({ type: "error", code: "EXTRACTION_FAILED", message: e.message });
        else {
          console.error("[unlisted-stock-ai extract] LLM 호출 실패", { name: (e as Error).name, message: (e as Error).message });
          send({ type: "error", code: "AI_UPSTREAM_ERROR", message: "AI 호출에 실패했습니다. 잠시 후 다시 시도하세요" });
        }
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
