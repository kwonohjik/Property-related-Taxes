/**
 * 스캔 통장 PDF 읽기 — **로컬 개발 서버 전용**. 늘 Claude 구독(`claude` CLI)으로 부르고 API 키는 쓰지 않는다.
 *
 * GET  → { enabled } (화면이 「AI로 읽기」를 보일지)
 * POST multipart `file` → NDJSON(`PassbookAiEvent`): 진행 → 쪽별 거래 줄
 *
 * 거래내역은 저장·기록하지 않는다. 이 경로는 proxy를 거치지 않는다(본문 10MB 잘림 — `proxy.ts`).
 */
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp, shouldBypassRateLimit } from "@/lib/api/rate-limit";
import { runStructuredViaCli } from "@/lib/claude-cli/runner";
import { ExtractionFailedError } from "@/lib/one-house-ai/model";
import { checkPassbookAiAccess } from "@/lib/passbook-ai/access";
import { PASSBOOK_AI_LIMITS, type PassbookAiEvent } from "@/lib/passbook-ai/contract";
import { readScannedPassbook } from "@/lib/passbook-ai/read-scan";
import { aiRateLimitBypass } from "@/lib/unlisted-stock-ai/access-guard";
import { inspectPdf, isPdfBytes } from "@/lib/unlisted-stock-ai/pdf-inspect";

export const maxDuration = 300;

const fail = (status: number, message: string) => NextResponse.json({ error: { message } }, { status });

export function GET() {
  return NextResponse.json({ enabled: checkPassbookAiAccess().ok }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`passbook-ai-read:${getClientIp(request)}`, {
    limit: 5,
    windowMs: 60_000,
    bypass: aiRateLimitBypass(shouldBypassRateLimit(request)),
  });
  if (!rl.allowed) return fail(429, "요청이 너무 많습니다. 잠시 후 다시 시도하세요.");
  const gate = checkPassbookAiAccess();
  if (!gate.ok) return fail(gate.status, gate.message);

  const file = await request.formData().then((f) => f.get("file"), () => null);
  if (!(file instanceof File)) return fail(400, "PDF 파일을 올리세요.");
  if (file.size > PASSBOOK_AI_LIMITS.maxBytes) return fail(413, "파일이 20MB를 넘습니다.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdfBytes(bytes)) return fail(400, "PDF 파일이 아닙니다.");
  let pageCount: number;
  try {
    pageCount = (await inspectPdf(bytes)).pageCount;
  } catch {
    return fail(400, "PDF를 열 수 없습니다. 비밀번호가 걸렸거나 손상된 파일인지 확인하세요.");
  }
  if (pageCount > PASSBOOK_AI_LIMITS.maxPages) {
    return fail(413, `${pageCount}쪽입니다. ${PASSBOOK_AI_LIMITS.maxPages}쪽까지 읽을 수 있으니 필요한 기간만 나누어 올려 주세요.`);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: PassbookAiEvent) => {
        if (!request.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
      };
      try {
        const data = await readScannedPassbook({
          bytes,
          pageCount,
          runner: runStructuredViaCli,
          signal: request.signal,
          onProgress: (done, total) => send({ type: "progress", done, total }),
        });
        send({ type: "result", data });
      } catch (e) {
        if (!request.signal.aborted) {
          if (!(e instanceof ExtractionFailedError)) console.error("[passbook-ai read] 호출 실패", (e as Error).name);
          send({ type: "error", message: e instanceof ExtractionFailedError ? e.message : "AI 호출에 실패했습니다. 잠시 후 다시 시도하세요." });
        }
      }
      if (!request.signal.aborted) controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
