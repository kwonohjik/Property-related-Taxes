/**
 * PR-2b — 파이프라인(pipeline.ts) — LLM 호출을 가짜 runner로 바꿔 비용 없이 확인한다.
 * 쪽 분할(D-17) · 쪽 번호 되돌리기 · 문서 1건 실패 시 계속 · abort 시 추가 호출 없음 · 사용량 합산.
 */
import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { runUnlistedAiPipeline, type StructuredRunner, type PipelineFile } from "@/lib/unlisted-stock-ai/pipeline";
import { inspectPdf } from "@/lib/unlisted-stock-ai/pdf-inspect";
import { classifyPagesSchema } from "@/lib/unlisted-stock-ai/classify";
import { DOCUMENT_SCHEMAS } from "@/lib/unlisted-stock-ai/document-schemas";
import { ExtractionFailedError } from "@/lib/one-house-ai/model";
import type { UnlistedAiStreamEvent } from "@/lib/unlisted-stock-ai/route-contract";

async function file(pages: number): Promise<PipelineFile> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) doc.addPage([300, 200]).drawText(`page ${i}`, { x: 10, y: 100, size: 10, font });
  const bytes = await doc.save();
  return { name: "t.pdf", bytes, inspected: await inspectPdf(bytes) };
}

const s = (amount: number, page = 1) => ({ amount, quote: amount.toLocaleString("en-US"), page });
const usage = { input: 10, cacheRead: 0, cacheWrite: 0, output: 5 };

/** 보낸 PDF 블록의 쪽 수 */
async function sentPageCount(user: Parameters<StructuredRunner>[0]["user"]): Promise<number> {
  const block = user[0] as { source: { data: string } };
  return (await PDFDocument.load(Buffer.from(block.source.data, "base64"))).getPageCount();
}

const CLASSIFIED = {
  pages: [
    { page: 1, kind: "form3", alsoContains: [], fiscalYearEnd: "2024-12-31", baseDate: "", corpName: "", bizNo: "" },
    { page: 2, kind: "other", alsoContains: [], fiscalYearEnd: "", baseDate: "", corpName: "", bizNo: "" },
    { page: 3, kind: "form15", alsoContains: [], fiscalYearEnd: "2024-12-31", baseDate: "", corpName: "", bizNo: "" },
    { page: 4, kind: "form15", alsoContains: [], fiscalYearEnd: "2024-12-31", baseDate: "", corpName: "", bizNo: "" },
  ],
};

function fakeRunner(opts: { failKind?: string } = {}) {
  const calls: { schema: unknown; pages: number }[] = [];
  const runner: StructuredRunner = async (p) => {
    const pages = await sentPageCount(p.user);
    calls.push({ schema: p.schema, pages });
    if ((p.schema as unknown) === classifyPagesSchema) return { parsed: CLASSIFIED as never, model: "claude-opus-5-5", usage };
    if ((p.schema as unknown) === DOCUMENT_SCHEMAS.form3) {
      if (opts.failKind === "form3") throw new Error("boom");
      const parsed = { fiscalYearStart: "2024-01-01", fiscalYearEnd: "2024-12-31", corpName: "", bizNo: "", codes: [{ code: "01", item: s(100) }, { code: "04", item: s(100) }, { code: "06", item: s(100) }] };
      return { parsed: parsed as never, model: "claude-opus-5-5", usage };
    }
    if ((p.schema as unknown) === DOCUMENT_SCHEMAS.form15) {
      const parsed = { fiscalYearStart: "2024-01-01", fiscalYearEnd: "2024-12-31", bizNo: "", rows: [{ side: "addback", account: "a", amount: s(7, 2), disposition: "유보", code: "" }], totals: [{ side: "addback", amount: s(7, 2) }] };
      return { parsed: parsed as never, model: "claude-opus-5-5", usage };
    }
    throw new Error("unexpected schema");
  };
  return { runner, calls };
}

describe("PL — runUnlistedAiPipeline", () => {
  it("PL-1 분류 1회(파일 전체) + 문서별 추출(그 쪽만) · 쪽 번호를 파일 쪽으로 · 사용량 합산 · 단계 이벤트", async () => {
    const f = await file(4);
    const { runner, calls } = fakeRunner();
    const events: UnlistedAiStreamEvent[] = [];
    const r = await runUnlistedAiPipeline({ files: [f], runner, emit: (e) => events.push(e) });
    expect(calls.map((c) => c.pages).sort()).toEqual([1, 2, 4]); // 분류 4쪽 · form3 1쪽 · form15 2쪽(3·4)
    expect(r.documents.map((d) => [d.docKey, d.pages])).toEqual([["form3:2024-12-31:0", [1]], ["form15:2024-12-31:0", [3, 4]]]);
    const f15 = r.bundle.find((d) => d.kind === "form15");
    expect(f15?.kind === "form15" && f15.data.rows[0].amount.page).toBe(4); // 잘린 PDF 2쪽 → 파일 4쪽
    expect(r.usage).toMatchObject({ calls: 3, input: 30, output: 15 });
    expect(r.usage.subscription).toBeUndefined();
    expect(events.filter((e) => e.type === "stage").map((e) => e.type === "stage" && `${e.stage}:${e.done}/${e.total}`)).toEqual([
      "classify:0/1", "classify:1/1", "extract:0/2", "extract:1/2", "extract:2/2", "crosscheck:0/1", "crosscheck:1/1",
    ]);
    expect(r.blockers[0]).toContain("평가기준일 현재(가결산) 재무상태표가 없습니다");
  });

  it("PL-1b 구독 실행부 → 중간·최종 사용량 모두 subscription", async () => {
    const { runner } = fakeRunner();
    const events: UnlistedAiStreamEvent[] = [];
    const r = await runUnlistedAiPipeline({ files: [await file(4)], runner, subscription: true, emit: (e) => events.push(e) });
    expect(r.usage.subscription).toBe(true);
    const mid = events.filter((e) => e.type === "usage");
    expect(mid.length).toBeGreaterThan(0);
    expect(mid.every((e) => e.type === "usage" && e.usage.subscription === true)).toBe(true);
  });
  it("PL-2 문서 1건 추출 실패 → extraction_failed finding · 나머지는 계속", async () => {
    const { runner } = fakeRunner({ failKind: "form3" });
    const r = await runUnlistedAiPipeline({ files: [await file(4)], runner });
    expect(r.bundle.map((d) => d.kind)).toEqual(["form15"]);
    expect(r.findings.filter((x) => x.kind === "extraction_failed").map((x) => x.docRefs)).toEqual([["form3:2024-12-31:0"]]);
  });

  it("PL-3 분류 뒤 끊기면 추출 호출을 보내지 않는다", async () => {
    const ac = new AbortController();
    const { runner, calls } = fakeRunner();
    const wrapped: StructuredRunner = async (p) => {
      const r = await runner(p);
      if ((p.schema as unknown) === classifyPagesSchema) ac.abort();
      return r;
    };
    await expect(runUnlistedAiPipeline({ files: [await file(4)], runner: wrapped, signal: ac.signal })).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });

  it("PL-4 모든 파일 분류 실패 → ExtractionFailedError", async () => {
    const runner: StructuredRunner = async () => {
      throw new Error("upstream");
    };
    await expect(runUnlistedAiPipeline({ files: [await file(2)], runner })).rejects.toBeInstanceOf(ExtractionFailedError);
  });
});
