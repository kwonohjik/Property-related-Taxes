/** PR-4 — 화면 쪽 순수 모듈: 첫 화면 판정(D-19) · 진행 상태 · 파일 선검사 · NDJSON 스트림 읽기 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { emptyBasicsDraft, resolveBasics } from "@/lib/calc/unlisted-stock-ai-basics";
import { initialProgress, reduceProgress } from "@/lib/calc/unlisted-stock-ai-progress";
import { checkPdfFiles, requestUnlistedAiExtract } from "@/lib/calc/unlisted-stock-ai-client";
import { UNLISTED_AI_LIMITS } from "@/lib/unlisted-stock-ai/limits";

describe("CG-1 resolveBasics", () => {
  const filled = { ...emptyBasicsDraft("2025-03-20"), purpose: "gift" as const, ownedShares: "10,000" };
  it("빈 칸 → 사유 3개 · 채우면 basics(비최대주주는 할증 칸을 묻지 않는다)", () => {
    expect(resolveBasics(emptyBasicsDraft()).issues).toHaveLength(3);
    expect(resolveBasics(filled)).toEqual({
      basics: { purpose: "gift", evaluationDate: "2025-03-20", ownedShares: 10_000, isMaxShareholder: false, companySize: "small", premiumExclusionReason: "none" },
      issues: [],
    });
  });
  it("최대주주인데 기업 규모가 비어 있으면 막는다(할증 배제 판정에 필요)", () => {
    const r = resolveBasics({ ...filled, premium: { ...filled.premium, isMaxShareholder: true } });
    expect(r.basics).toBeNull();
    expect(r.issues.some((m) => m.includes("규모"))).toBe(true);
  });
  it("최대주주 · 평가기준일 2015(2000~2019) → 50% 초과 여부를 답해야 한다(기존 할증 술어)", () => {
    const d = { ...filled, evaluationDate: "2015-06-30", premium: { ...filled.premium, isMaxShareholder: true, companySize: "large" as const } };
    expect(resolveBasics(d).basics).toBeNull();
    const ok = resolveBasics({ ...d, premium: { ...d.premium, isMaxShareholderOver50: true } });
    expect(ok.basics).toMatchObject({ isMaxShareholder: true, companySize: "large", isMaxShareholderOver50: true });
  });
});

describe("CG-2 reduceProgress", () => {
  it("단계 이벤트 · 뒤 단계가 시작되면 앞 단계는 끝 · usage", () => {
    let s = initialProgress();
    s = reduceProgress(s, { type: "stage", stage: "classify", done: 0, total: 1 });
    s = reduceProgress(s, { type: "stage", stage: "extract", done: 1, total: 3, label: "form3:2024" });
    s = reduceProgress(s, { type: "usage", usage: { calls: 2, input: 1, cacheRead: 0, cacheWrite: 0, output: 1, costUsd: 0.1, costPartial: false } });
    expect([s.stages.inspect.status, s.stages.classify.status, s.stages.extract.status, s.stages.crosscheck.status]).toEqual(["done", "done", "running", "pending"]);
    expect(s.stages.extract.labels).toEqual(["form3:2024"]);
    expect(s.usage?.calls).toBe(2);
  });
});

const pdf = (name: string, size = 10) => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...new Array(size).fill(0)])], name, { type: "application/pdf" });

describe("CG-3 checkPdfFiles", () => {
  it("PDF 아님 · %PDF- 아님 · 중복 · 개수 초과는 빼고 사유", async () => {
    const r = await checkPdfFiles([pdf("a.pdf")], [pdf("a.pdf"), new File(["hello"], "b.txt"), new File(["hello"], "c.pdf"), pdf("d.pdf")]);
    expect(r.accepted.map((f) => f.name)).toEqual(["a.pdf", "d.pdf"]);
    expect(r.errors).toHaveLength(3);
    const many = Array.from({ length: UNLISTED_AI_LIMITS.maxFiles + 1 }, (_, i) => pdf(`${i}.pdf`));
    expect((await checkPdfFiles([], many)).accepted).toHaveLength(UNLISTED_AI_LIMITS.maxFiles);
  });
});

describe("CG-4 requestUnlistedAiExtract", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stream = (chunks: string[]) =>
    new ReadableStream<Uint8Array>({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close(); } });
  it("줄이 여러 조각으로 나뉘어 와도 이벤트를 하나씩 · result를 돌려준다", async () => {
    const result = { documents: [], bundle: [], findings: [], blockers: [], notices: [], usage: {} };
    const lines = [JSON.stringify({ type: "stage", stage: "inspect", done: 1, total: 1 }), JSON.stringify({ type: "result", data: result })].join("\n") + "\n";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream([lines.slice(0, 17), lines.slice(17, 60), lines.slice(60)]), { status: 200 })));
    const events: unknown[] = [];
    const out = await requestUnlistedAiExtract([pdf("a.pdf")], new AbortController().signal, (e) => events.push(e));
    expect(events).toHaveLength(2);
    expect(out).toEqual({ ok: true, data: result });
  });
  it("HTTP 오류 → 서버의 code·message · 스트림 error 줄 → 실패", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "TOO_MANY_PAGES", message: "많음" } }, { status: 413 })));
    expect(await requestUnlistedAiExtract([], new AbortController().signal, () => {})).toEqual({ ok: false, code: "TOO_MANY_PAGES", message: "많음" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream([JSON.stringify({ type: "error", code: "EXTRACTION_FAILED", message: "실패" }) + "\n"]))));
    expect(await requestUnlistedAiExtract([], new AbortController().signal, () => {})).toMatchObject({ ok: false, code: "EXTRACTION_FAILED" });
  });
});
