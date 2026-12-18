/**
 * 직접 작성 자료 입력란 · 빠진 서식 · 제50호(을) 확인 질문 — 계획 `docs/00-pm/unlisted-stock-pdf-v3-kind-and-missing-forms.plan.md`
 * §1 JK(자본금 변동 종류) · §2 MD(빠진 서식) · §3 MP(입력란). 사례 K 추출 결과(실호출 3회차 숫자 fixture) 위에서.
 */
import { describe, it, expect } from "vitest";
import { buildFragment } from "@/lib/unlisted-stock-ai/build-fragment";
import { runCrossCheck } from "@/lib/unlisted-stock-ai/cross-check";
import { missingDocuments } from "@/lib/unlisted-stock-ai/classify";
import {
  applyManualDocs, draftFromBundle, emptyCapitalRow, manualDocsIssues, shiftRowAnswers,
  type ManualDocsDraft,
} from "@/lib/unlisted-stock-ai/manual-docs";
import type { ExtractedDocument } from "@/lib/unlisted-stock-ai/document-schemas";
import type { UnlistedAiAnswers } from "@/lib/unlisted-stock-ai/answers";
import { caseKBundle, CASE_K_BASICS } from "./_case-k-bundle.fixture";

const K = caseKBundle();
const without = (...kinds: ExtractedDocument["kind"][]) => K.filter((d) => !kinds.includes(d.kind));
const run = (bundle: readonly ExtractedDocument[], draft: ManualDocsDraft, answers: UnlistedAiAnswers = {}) => {
  const ap = applyManualDocs({ bundle, findings: runCrossCheck(bundle) }, draft);
  return { ...buildFragment({ bundle: ap.bundle, findings: ap.findings, blockers: [], basics: CASE_K_BASICS, answers }), applied: ap };
};
const texts = (d: ManualDocsDraft) => manualDocsIssues(d).map((x) => x.text);
const cell = (value: number | null) => ({ value, page: 0 });

describe("MP-2 회사 기본정보를 올리지 않음 → 빈 입력란 · 필수 칸", () => {
  const draft = draftFromBundle(without("corp_info"));
  it("빈 칸 5건(법인명·사업개시일·액면가·발행주식총수·자본금 변동 있음/없음) · 배지는 직접 입력", () => {
    expect(draft.corp.source).toBeUndefined();
    expect(texts(draft)).toEqual([
      "회사 기본정보 — 법인명을 넣으세요",
      "회사 기본정보 — 사업개시일을 넣으세요",
      "회사 기본정보 — 1주당 액면가액을 넣으세요",
      "회사 기본정보 — 발행주식총수를 넣으세요",
      "회사 기본정보 — 자본금 변동(증자·감자)이 있는지 고르세요",
    ]);
  });
  it("채우면 엔진 입력의 법인명·액면가·발행주식총수·사업개시일이 그 값 · 질문에 F-7·F-8·발행주식총수 없음", () => {
    const filled: ManualDocsDraft = {
      ...draft,
      corp: { ...draft.corp, corpName: "직접 K", businessStartDate: "2000-01-02", faceValue: cell(5_000), totalShares: cell(200_000), hasCapitalChanges: false },
    };
    expect(texts(filled)).toEqual([]);
    const ap = applyManualDocs({ bundle: without("corp_info"), findings: [] }, filled);
    const corp = ap.bundle.find((d) => d.kind === "corp_info")!;
    expect([corp.docKey, corp.kind === "corp_info" && corp.data.capitalChanges]).toEqual(["manual:corp_info", []]);
    const r = run(without("corp_info"), filled);
    expect(r.questions.some((p) => p.id === "missing_amount:totalShares")).toBe(false);
  });
});

describe("JK 자본금 변동 행 — 종류를 고칠 수 있고, 유상이면 1주당 금액이 필수(§1 · V-3)", () => {
  const base = draftFromBundle(K);
  const withRows = (rows: ManualDocsDraft["corp"]["capitalChanges"]): ManualDocsDraft => ({ ...base, corp: { ...base.corp, capitalChanges: rows } });
  const changesOf = (d: ManualDocsDraft) => {
    const corp = applyManualDocs({ bundle: K, findings: [] }, d).bundle.find((x) => x.kind === "corp_info")!;
    return corp.kind === "corp_info" ? corp.data.capitalChanges.map((c) => [c.kind, c.shares.amount, c.pricePerShare.amount, c.pricePerShare.quote]) : [];
  };
  const row = base.corp.capitalChanges[0];

  it("JK-1 무상증자로 읽은 행을 유상증자 + 납입액으로 고침 → 유상증자 10,000주 · 10,000원", () => {
    const fixed = withRows([{ ...row, kind: "paid_in", price: cell(10_000) }]);
    expect(texts(fixed)).toEqual([]);
    expect(changesOf(fixed)).toEqual([["paid_in", 10_000, 10_000, "10,000"]]);
  });
  it("JK-2 유상 → 무상으로 고치면 1주당 금액을 남기지 않는다", () => {
    expect(changesOf(withRows([{ ...row, kind: "free_issue" }]))).toEqual([["free_issue", 10_000, 0, ""]]);
  });
  it("JK-3·JK-5 유상인데 1주당 금액이 없으면 빈 칸 문장 · 그 행은 문서에 넣지 않는다(납입액 없는 유상 행이 통과하던 결함)", () => {
    const noPrice = withRows([{ ...row, price: cell(null) }]);
    expect(texts(noPrice)).toEqual(["회사 기본정보 — 자본금 변동 1행 빈 칸 — 1주당 납입액"]);
    expect(changesOf(noPrice)).toEqual([]);
    expect(texts(withRows([{ ...row, kind: "capital_reduction", price: cell(0) }]))).toEqual(["회사 기본정보 — 자본금 변동 1행 빈 칸 — 1주당 지급액"]);
  });
  it("「있음」인데 행이 없으면 빈 칸 · 빈 행 뒤의 행은 그 행을 채울 때까지 넣지 않는다(행 번호가 밀리지 않게)", () => {
    expect(texts(withRows([]))).toEqual(["회사 기본정보 — 자본금 변동 행을 넣거나 「없음」을 고르세요"]);
    expect(changesOf(withRows([emptyCapitalRow(), row]))).toEqual([]);
    expect(changesOf(withRows([row, emptyCapitalRow()]))).toEqual([["paid_in", 10_000, 10_000, "10,000"]]);
  });
});

describe("MP-3 평가차이 자료 — 있음/없음(Q-6 (a))", () => {
  it("올리지 않음 → 「있음/없음」 미선택 문장 · 「없음」이면 J-2·J-3·J-3b·J-8 없고 평가차이 자료 행 없음", () => {
    const d = draftFromBundle(without("delta_data"));
    expect(texts(d)).toEqual(["평가차이 자료 — 토지·건물·주식 등 평가차이가 있는지 고르세요"]);
    const none: ManualDocsDraft = { ...d, delta: { ...d.delta, has: false } };
    expect(texts(none)).toEqual([]);
    const r = run(without("delta_data"), none);
    expect(r.questions.some((p) => ["J-2", "J-3", "J-3b", "J-8"].includes(p.code))).toBe(false);
    expect(r.applied.bundle.some((x) => x.kind === "delta_data")).toBe(false);
  });
  it("「있음」 + 0행 → 행을 넣으라는 문장", () => {
    const d = draftFromBundle(without("delta_data"));
    expect(texts({ ...d, delta: { ...d.delta, has: true } })).toEqual(["평가차이 자료 — 행을 넣거나 「없음」을 고르세요"]);
  });
  it("사례 K 올린 자료 그대로 → 빈 칸 0건(그 밖의 행 장부가액 빈 칸 = 장부에 없음 0 — V-8)", () => {
    expect(texts(draftFromBundle(K))).toEqual([]);
  });
});

describe("MP-4 토지·건물 장부가액 합 대조를 입력란 값으로 다시 한다", () => {
  const id = (r: ReturnType<typeof run>) => r.questions.filter((p) => p.code === "J-12" && p.id.includes("delta_book_vs_bs")).map((p) => p.id);
  it("사례 K 건물 합 불일치 1건 → 건물 행 장부가액을 재무상태표에 맞추면 사라진다(서버 결과는 버린다)", () => {
    const d = draftFromBundle(K);
    expect(id(run(K, d))).toHaveLength(1);
    const buildings = d.delta.realEstate.map((r, i) => [r, i] as const).filter(([r]) => r.kind === "building");
    const bs = K.find((x) => x.kind === "bs_valuation")!;
    const finding = runCrossCheck(K).find((f) => f.kind === "delta_book_vs_bs")!;
    const gap = finding.expected! - finding.actual!;
    const [first, i] = buildings[0];
    const fixed: ManualDocsDraft = { ...d, delta: { ...d.delta, realEstate: d.delta.realEstate.map((r, j) => (j === i ? { ...first, book: cell(first.book.value! + gap) } : r)) } };
    expect(bs.kind).toBe("bs_valuation");
    expect(id(run(K, fixed))).toEqual([]);
  });
});

describe("MP-5 평가차이 행을 지우면 답을 옮긴다", () => {
  it("가운데 행(re-1) 삭제 → re-1 답 버림 · re-2 → re-1 · re-3 → re-2 · J-7 rowId도 · 다른 접두는 그대로", () => {
    const a = (n: number) => ({ code: "J-2" as const, statutoryBookAmount: n, justification: "not_justified" as const });
    const answers: UnlistedAiAnswers = {
      "J-2:re-0": a(0), "J-2:re-1": a(1), "J-2:re-2": a(2), "J-8:re-3": { code: "J-8", securedAmount: 3 }, "J-3:sec-1": { code: "J-3", method: "market", amount: 9 },
      "J-7": { code: "J-7", rows: [{ rowId: "re-1", marketValue: 11 }, { rowId: "re-2", marketValue: 22 }] },
    };
    expect(shiftRowAnswers(answers, "re", 1)).toEqual({
      "J-2:re-0": a(0), "J-2:re-1": a(2), "J-8:re-2": { code: "J-8", securedAmount: 3 }, "J-3:sec-1": { code: "J-3", method: "market", amount: 9 },
      "J-7": { code: "J-7", rows: [{ rowId: "re-1", marketValue: 22 }] },
    });
  });
});

describe("MP-6 인쇄 숫자가 어긋난 칸 → 빈 칸 + 인쇄 문자열 · 그 자리 J-12 없음", () => {
  const misprinted = K.map((d) =>
    d.kind === "corp_info" ? { ...d, data: { ...d.data, capitalChanges: d.data.capitalChanges.map((c) => ({ ...c, shares: { ...c.shares, quote: "12,000" } })) } } : d,
  );
  const d = draftFromBundle(misprinted);
  it("주식수 칸은 비고 인쇄 「12,000」을 보인다 · 빈 칸 문장 · J-12(capitalChanges) 없음", () => {
    expect(d.corp.capitalChanges[0].shares).toEqual({ value: null, page: 1, printed: "12,000" });
    expect(texts(d)).toEqual(["회사 기본정보 — 자본금 변동 1행 빈 칸 — 주식수"]);
    expect(run(misprinted, d).questions.some((p) => p.code === "J-12" && p.path?.startsWith("capitalChanges"))).toBe(false);
  });
  it("원본을 보고 10,000을 넣으면 그 행이 엔진 입력에 들어간다", () => {
    const fixed: ManualDocsDraft = { ...d, corp: { ...d.corp, capitalChanges: [{ ...d.corp.capitalChanges[0], shares: { value: 10_000, page: 1, printed: "12,000" } }] } };
    const corp = applyManualDocs({ bundle: misprinted, findings: [] }, fixed).bundle.find((x) => x.kind === "corp_info")!;
    expect(corp.kind === "corp_info" && corp.data.capitalChanges.map((c) => [c.shares.amount, c.shares.quote])).toEqual([[10_000, "10,000"]]);
  });
});

describe("MD 빠진 서식", () => {
  const ev = CASE_K_BASICS.evaluationDate;
  const kinds = (b: readonly ExtractedDocument[]) => missingDocuments(b, ev).map((m) => [m.kind, m.level]);
  const dropYear = (kind: "form3" | "form15", end: string) => K.filter((d) => !(d.kind === kind && d.data.fiscalYearEnd === end));

  it("MD-1 사례 K 전부 있음 → 0건 · 서식 하나씩 빼면 그 줄 하나(level)", () => {
    expect(missingDocuments(K, ev)).toEqual([]);
    expect(kinds(without("bs_valuation"))).toEqual([["bs_valuation", "block"]]);
    expect(kinds(without("form50eul"))).toEqual([["form50eul", "confirm"]]);
    expect(kinds(without("corp_info"))).toEqual([["corp_info", "input"]]);
    expect(kinds(without("delta_data"))).toEqual([["delta_data", "input"]]);
    expect(kinds(without("misc_notes"))).toEqual([["misc_notes", "notice"]]);
    expect(kinds(without("bs_fiscal", "income_stmt"))).toEqual([]);
  });
  it("MD-2 제3호 2023만 빠짐 → 「2023 사업연도」 · 제3호·제15호 모두 2023 없음 → 「있는 연도: 2022, 2024」", () => {
    expect(missingDocuments(dropYear("form3", "2023-12-31"), ev).map((m) => m.text)).toEqual(["법인세 과세표준 및 세액조정계산서 — 2023 사업연도가 없습니다"]);
    expect(missingDocuments(dropYear("form15", "2023-12-31"), ev).map((m) => m.text)).toEqual(["소득금액조정합계표 — 2023 사업연도가 없습니다"]);
    const both = dropYear("form3", "2023-12-31").filter((d) => !(d.kind === "form15" && d.data.fiscalYearEnd === "2023-12-31"));
    expect(missingDocuments(both, ev).map((m) => m.text)).toEqual([
      "법인세 과세표준 및 세액조정계산서 — 직전 3개 사업연도가 필요합니다(있는 연도: 2022, 2024)",
      "소득금액조정합계표 — 직전 3개 사업연도가 필요합니다(있는 연도: 2022, 2024)",
    ]);
  });
  it("MD-2b 사업연도가 12월에 끝나지 않아도 추출한 종료일로 본다(R-12)", () => {
    const shifted = K.map((d) => (d.kind === "form3" || d.kind === "form15" ? { ...d, data: { ...d.data, fiscalYearEnd: d.data.fiscalYearEnd.replace("-12-31", "-06-30") } } : d)) as ExtractedDocument[];
    const r = shifted.filter((d) => !(d.kind === "form3" && d.data.fiscalYearEnd === "2023-06-30"));
    expect(missingDocuments(r, ev).map((m) => m.text)).toEqual(["법인세 과세표준 및 세액조정계산서 — 2023 사업연도가 없습니다"]);
  });
  it("MD-3 제50호(을) 없음 → 확인 질문 1건(맨 위) · 「없음」 → 답한 질문 · 「있음」 → 미답(종목을 만들지 않음)", () => {
    const b = without("form50eul");
    const d = draftFromBundle(b);
    const first = run(b, d);
    expect(first.questions[0].id).toBe("missing_doc:form50eul");
    const no = run(b, d, { "missing_doc:form50eul": { code: "missing_doc", hasDocument: false } });
    expect(no.unanswered.some((p) => p.code === "missing_doc")).toBe(false);
    const yes = run(b, d, { "missing_doc:form50eul": { code: "missing_doc", hasDocument: true } });
    expect(yes.unanswered.some((p) => p.code === "missing_doc")).toBe(true);
    expect(run(K, draftFromBundle(K)).questions.some((p) => p.code === "missing_doc")).toBe(false);
  });
  it("MD-4 빠진 사업연도 finding(서버 문서 세트 점검)은 고지 목록에 다시 나오지 않는다 — 「빠진 서식」 카드 한 곳", () => {
    const ap = applyManualDocs({ bundle: K, findings: runCrossCheck(K) }, draftFromBundle(K));
    const f = { id: "missing_fiscal_year:form3", kind: "missing_fiscal_year" as const, severity: "mismatch" as const, docRefs: [], message: "제3호가 2개 사업연도뿐입니다" };
    const r = buildFragment({ bundle: ap.bundle, findings: [...ap.findings, f], blockers: [], basics: CASE_K_BASICS, answers: {} });
    expect(r.notices.some((n) => n.includes("2개 사업연도뿐"))).toBe(false);
  });
  it("MD-4b 빠진 서식 차단 문구는 화면이 카드와 겹치는 줄을 가릴 수 있게 종류를 알려 준다", async () => {
    const { missingFormBlockerKind, FORM3_MISSING_BLOCKER } = await import("@/lib/unlisted-stock-ai/build-fragment");
    const r = run(dropYear("form15", "2023-12-31"), draftFromBundle(K));
    expect(r.blockers.map(missingFormBlockerKind)).toEqual(["form15"]);
    expect([missingFormBlockerKind(FORM3_MISSING_BLOCKER), missingFormBlockerKind("다른 사유")]).toEqual(["form3", null]);
  });
});
