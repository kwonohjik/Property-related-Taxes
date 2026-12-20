/**
 * POST /api/unlisted-stock-ai/extract — 게이트 · API 키 · 파일 개수·크기·형식·쪽 수 · NDJSON 스트림.
 * 파이프라인(LLM)은 모의한다(비용·네트워크 없음 — 파이프라인 자체는 `__tests__/lib/unlisted-stock-ai/pipeline.test.ts`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { UNLISTED_AI_LIMITS } from "@/lib/unlisted-stock-ai/limits";

const gate = vi.fn();
const pipeline = vi.fn();
const cliMode = vi.fn();
vi.mock("@/lib/unlisted-stock-ai/access-guard", () => ({
  checkUnlistedStockAiAccess: () => gate(),
  aiRateLimitBypass: (b: boolean) => b,
  usesCliRunner: () => cliMode(),
}));
vi.mock("@/lib/unlisted-stock-ai/pipeline", () => ({ runUnlistedAiPipeline: (o: unknown) => pipeline(o) }));

const { POST } = await import("@/app/api/unlisted-stock-ai/extract/route");
const { ExtractionFailedError } = await import("@/lib/one-house-ai/model");

async function pdf(pages = 1): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([100, 100]);
  return d.save();
}
const call = (files: { name: string; bytes: Uint8Array }[]) => {
  const fd = new FormData();
  for (const f of files) fd.append("files", new File([new Uint8Array(f.bytes)], f.name, { type: "application/pdf" }));
  return POST(new NextRequest("http://localhost/api/unlisted-stock-ai/extract", { method: "POST", headers: { [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: fd }));
};
const lines = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l));

const OLD_KEY = process.env.ANTHROPIC_API_KEY;
beforeEach(() => {
  gate.mockReturnValue({ ok: true });
  cliMode.mockReturnValue(false);
  pipeline.mockReset();
  process.env.ANTHROPIC_API_KEY = "test-key";
});
afterEach(() => {
  process.env.ANTHROPIC_API_KEY = OLD_KEY;
});

describe("RT — 요청 검사", () => {
  it("RT-1 게이트 닫힘 → 403 · 키 없음 → 503 (파이프라인 호출 없음)", async () => {
    gate.mockReturnValue({ ok: false, status: 403, code: "FORBIDDEN", message: "x" });
    expect((await call([{ name: "a.pdf", bytes: await pdf() }])).status).toBe(403);
    gate.mockReturnValue({ ok: true });
    delete process.env.ANTHROPIC_API_KEY;
    expect((await call([{ name: "a.pdf", bytes: await pdf() }])).status).toBe(503);
    expect(pipeline).not.toHaveBeenCalled();
  });
  it("RT-1b CLI 실행부면 키 없이 통과하고 파이프라인에 CLI runner를 넘긴다 · 아니면 runner 없음(기본 API)", async () => {
    pipeline.mockResolvedValue({ documents: [], bundle: [], findings: [], blockers: [], notices: [], usage: { calls: 0 } });
    await lines(await call([{ name: "a.pdf", bytes: await pdf() }]));
    expect(pipeline.mock.calls[0][0].runner).toBeUndefined();
    expect(pipeline.mock.calls[0][0].subscription).toBe(false);
    cliMode.mockReturnValue(true);
    delete process.env.ANTHROPIC_API_KEY;
    const res = await call([{ name: "a.pdf", bytes: await pdf() }]);
    expect(res.status).toBe(200);
    await lines(res);
    expect(typeof pipeline.mock.calls[1][0].runner).toBe("function");
    expect(pipeline.mock.calls[1][0].subscription).toBe(true); // 비용 줄 「API 요금 없음」
  });
  it("RT-2 파일 없음·개수 초과 → 400 · PDF 아님 → 400 NOT_PDF", async () => {
    expect((await call([])).status).toBe(400);
    const many = await Promise.all(Array.from({ length: UNLISTED_AI_LIMITS.maxFiles + 1 }, async (_, i) => ({ name: `${i}.pdf`, bytes: await pdf() })));
    expect((await call(many)).status).toBe(400);
    const res = await call([{ name: "x.txt", bytes: new TextEncoder().encode("hello") }]);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("NOT_PDF");
  });
  it("RT-3 파일 크기 초과 → 413 FILE_TOO_LARGE · 쪽 수 합계 초과 → 413 TOO_MANY_PAGES", async () => {
    const big = new Uint8Array(UNLISTED_AI_LIMITS.maxFileBytes + 1);
    big.set(new TextEncoder().encode("%PDF-"));
    const r1 = await call([{ name: "big.pdf", bytes: big }]);
    expect([r1.status, (await r1.json()).error.code]).toEqual([413, "FILE_TOO_LARGE"]);
    const r2 = await call([{ name: "p.pdf", bytes: await pdf(UNLISTED_AI_LIMITS.maxTotalPages + 1) }]);
    expect([r2.status, (await r2.json()).error.code]).toEqual([413, "TOO_MANY_PAGES"]);
    expect(pipeline).not.toHaveBeenCalled();
  });
});

describe("RT — NDJSON 스트림", () => {
  it("RT-4 inspect 이벤트 → 파이프라인 이벤트 → result 한 줄씩", async () => {
    pipeline.mockImplementation(async (o: { emit: (e: unknown) => void; files: unknown[] }) => {
      o.emit({ type: "stage", stage: "classify", done: 1, total: 1 });
      return { documents: [], bundle: [], findings: [], blockers: [], notices: [], usage: { calls: 1 } };
    });
    const res = await call([{ name: "a.pdf", bytes: await pdf(2) }]);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const ev = await lines(res);
    expect(ev.map((e) => e.type + (e.stage ? `:${e.stage}` : ""))).toEqual(["stage:inspect", "stage:classify", "result"]);
    expect(pipeline.mock.calls[0][0].files[0].inspected.pageCount).toBe(2);
  });
  it("RT-5 추출 실패 → error EXTRACTION_FAILED · 그 밖 → AI_UPSTREAM_ERROR(메시지에 원인 노출 안 함)", async () => {
    pipeline.mockRejectedValueOnce(new ExtractionFailedError("모든 파일의 쪽 분류에 실패했습니다"));
    expect((await lines(await call([{ name: "a.pdf", bytes: await pdf() }]))).at(-1)).toEqual({ type: "error", code: "EXTRACTION_FAILED", message: "모든 파일의 쪽 분류에 실패했습니다" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    pipeline.mockRejectedValueOnce(new Error("secret upstream detail"));
    const last = (await lines(await call([{ name: "a.pdf", bytes: await pdf() }]))).at(-1);
    expect(last.code).toBe("AI_UPSTREAM_ERROR");
    expect(last.message).not.toContain("secret");
    spy.mockRestore();
  });
});
