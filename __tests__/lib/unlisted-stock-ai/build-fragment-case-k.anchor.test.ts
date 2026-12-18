/**
 * PR-3d — 사례 K 끝에서 끝까지: 추출 결과(실호출 3회차 숫자) + 첫 화면 입력 + 교재 해답이 고른 답 → 엔진 = PR-0a 기준선.
 * 답은 질문 목록을 받아 질문마다 채운다(화면과 같은 순서) — 질문이 빠지거나 남으면 여기서 드러난다.
 * 묶음은 화면과 같이 회사 기본정보·평가차이 자료 입력란을 거친다(계획 v3 §3 — 올린 자료로 채운 입력란 그대로).
 */
import { describe, it, expect } from "vitest";
import { buildFragment } from "@/lib/unlisted-stock-ai/build-fragment";
import { runCrossCheck } from "@/lib/unlisted-stock-ai/cross-check";
import type { UnlistedAiAnswer, UnlistedAiAnswers } from "@/lib/unlisted-stock-ai/answers";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { caseKBundle, CASE_K_BASICS } from "./_case-k-bundle.fixture";
import { caseKReservedRows } from "@/__tests__/tax-engine/_helpers/unlisted-case-k.fixture";
import { applyManualDocs, draftFromBundle } from "@/lib/unlisted-stock-ai/manual-docs";

/** 화면 경로 — 분석 결과 → 입력란(올린 자료로 채움) → 묶음 */
function screenBundle() {
  const raw = caseKBundle();
  return applyManualDocs({ bundle: raw, findings: runCrossCheck(raw) }, draftFromBundle(raw));
}

const TREATMENT = Object.fromEntries(caseKReservedRows().map((r) => [r.accountName, r.treatment]));

/** 교재 해답이 고른 답 — 질문마다 */
function textbookAnswer(p: PendingItem): UnlistedAiAnswer {
  switch (p.code) {
    case "J-1": return { code: "J-1", treatment: TREATMENT[p.account!]! };
    case "J-2": return { code: "J-2", statutoryBookAmount: p.amount!, justification: "not_justified" };
    case "J-3": return { code: "J-3", method: "acquisition", amount: p.related!.find((x) => x.label === "취득원가")!.amount };
    case "J-3b": return { code: "J-3b", crossHolding: false, perShare: p.amount! / p.related!.find((x) => x.label === "보유주식수")!.amount };
    case "J-4": return { code: "J-4", target: p.account === "잡손실" ? "subFines" : p.account === "세금과공과금" ? "subWithholdingPenalty" : "none" };
    case "J-5": return { code: "J-5", confirmed: Object.fromEntries((p.rows ?? []).map((r) => [r.key, false])) };
    case "J-6": return { code: "J-6", amount: 500_000_000 - 2_000_000 }; // 보험금 수령 권리 − 장부 계상 보험료
    case "J-7": return { code: "J-7", rows: [] };
    case "J-9": return { code: "J-9", years: [] };
    case "J-10": return { code: "J-10", years: [] };
    case "J-11": return { code: "J-11", prepaidConfirmed: 0, rows: [{ category: "asset", accountName: "미수수익", evaluationAmount: 10_201_485, bookAmount: 12_058_493 }] };
    // 건물 장부 합 차이 → 재무상태표 금액 · 제3호 2022(45 인쇄 오기)·제15호 합계 불일치 → 칸에 쓰는 값은 그대로
    case "J-12": return p.id.includes("delta_book_vs_bs") ? { code: "J-12", useBalanceSheet: true } : { code: "J-12", overrides: {} };
    case "J-13": return { code: "J-13", section25: true };
    case "J-15": return { code: "J-15", years: [] };
    case "J-16": return { code: "J-16", rows: [{ category: "asset", accountName: "구축물(국고보조금 차감 전)", evaluationAmount: 2_300_709_068, bookAmount: 2_067_306_887 }] };
    case "J-17": return { code: "J-17", amount: 124_327_260 };
    case "J-18": return { code: "J-18", corporateTax: 80_000_000, farmSurtax: 0, localIncomeTax: 8_000_000 };
    case "J-21": return { code: "J-21", amount: 0 };
    case "F-4": return { code: "F-4", isRealEstateHeavy: false };
    case "F-6": return { code: "F-6", reason: "none" };
    default: throw new Error(`사례 K에서 예상하지 않은 질문 ${p.id}`);
  }
}

describe("BF-1 사례 K — 추출 결과 + 입력란 + 답 → 엔진 = PR-0a 기준선", () => {
  const { bundle, findings } = screenBundle();
  const base = { bundle, findings, blockers: [], basics: CASE_K_BASICS };
  const first = buildFragment({ ...base, answers: {} });

  it("답 전 — 입력을 만들지 않는다 · 질문 = 미답", () => {
    expect(first.input).toBeNull();
    expect(first.unanswered.length).toBe(first.questions.length);
    expect(first.blockers).toEqual([]);
  });

  const answers: UnlistedAiAnswers = Object.fromEntries(first.questions.map((p) => [p.id, textbookAnswer(p)]));
  const done = buildFragment({ ...base, answers });

  it("답 후 — 미답·차단 없음", () => {
    expect(done.unanswered.map((p) => p.id)).toEqual([]);
    expect(done.input).not.toBeNull();
  });

  it("엔진 — 순자산 41,490,185,071 · 연도별 순손익액 · 1주당 301,746 (CK-1·CK-2와 같다)", () => {
    const r = evaluateUnlistedStockV2(done.input!);
    expect(r.fiscalYearBreakdowns.map((y) => y.finalNetIncome)).toEqual([2_013_198_664, 964_878_335, 2_142_965_618]);
    expect(r.netAssetTotal).toBe(41_490_185_071);
    expect(r.netAssetPerShare).toBe(377_183);
    expect(r.netIncomePerShare).toBe(153_210);
    expect(r.finalPerShareValue).toBe(301_746);
  });

  it("MP-1 입력란을 올린 자료 그대로 두면 추출 결과를 바로 쓴 것과 엔진 입력이 같다", () => {
    const raw = caseKBundle();
    const direct = buildFragment({ bundle: raw, findings: runCrossCheck(raw), blockers: [], basics: CASE_K_BASICS, answers });
    expect(direct.input).toEqual(done.input);
    expect(done.input!.capitalChanges.map((c) => [c.changeType, c.sharesIssued, c.pricePerShare])).toEqual([["paid_in", 10_000, 10_000]]);
    expect([done.input!.corpName, done.input!.faceValuePerShare, done.input!.totalShares]).toEqual(["사례 K", 10_000, 110_000]);
    expect(done.input!.businessStartDate?.toISOString().slice(0, 10)).toBe("1991-04-19");
  });

  it("질문 하나를 지우면 다시 입력을 만들지 않는다(미답 = 차단, D-11)", () => {
    const id = first.questions.find((p) => p.code === "J-18")!.id;
    const { [id]: _drop, ...rest } = answers;
    const r = buildFragment({ ...base, answers: rest });
    expect([r.input, r.unanswered.map((p) => p.id)]).toEqual([null, [id]]);
  });

  // 질문 자동화 확대(계획 net-asset-automation · Q-A~Q-F (a)) — 교재 답과 같은 판정을 문언·조문으로 정한다
  // 계획 v3 Q-5 (a) — 사업개시일(F-7)·자본금 변동(J-22)은 질문이 아니라 입력란(31 → 29)
  it("AD-1 답 전 질문 29건 · 자동 판정 6건(③ 유보 4 · J-4 재고자산평가충당금 · ⑬ 배당금) — 교재 답과 같다", () => {
    expect(first.questions).toHaveLength(29);
    expect(first.questions.some((p) => ["F-7", "F-8", "J-22", "missing_doc"].includes(p.code) || p.id === "missing_amount:totalShares")).toBe(false);
    const auto = Object.fromEntries(first.autoDecisions.map((p) => [`${p.code}:${p.account ?? ""}`, p.auto!.answer]));
    expect(auto).toEqual({
      "J-1:미확정비용": { code: "J-1", treatment: TREATMENT["미확정비용"] },
      "J-1:재고자산평가충당금": { code: "J-1", treatment: TREATMENT["재고자산평가충당금"] },
      "J-1:퇴직급여충당부채": { code: "J-1", treatment: TREATMENT["퇴직급여충당부채"] },
      "J-1:퇴직연금부담금": { code: "J-1", treatment: TREATMENT["퇴직연금부담금"] },
      "J-4:재고자산평가충당금": { code: "J-4", target: "none" },
      "J-17:": { code: "J-17", amount: 124_327_260 },
    });
    expect(first.questions.filter((p) => p.code === "J-1").map((p) => p.account)).toEqual(["감가상각비", "미수수익"]);
  });

  it("AD-2 R-3 — J-11 답으로 미수수익 평가 행이 생기면 J-1 미수수익은 질문에서 자동 ㉢으로 옮긴다", () => {
    expect(done.questions).toHaveLength(28);
    expect(done.autoDecisions.find((p) => p.code === "J-1" && p.account === "미수수익")?.auto?.answer).toEqual({ code: "J-1", treatment: "excluded_valued_asset" });
  });

  it("AD-3 「바꾸기」 — 사용자 답이 자동 판정을 이긴다(퇴직급여충당부채를 ③에 넣으면 ③ 행 처리가 바뀐다)", () => {
    const id = first.autoDecisions.find((p) => p.code === "J-1" && p.account === "퇴직급여충당부채")!.id;
    const r = buildFragment({ ...base, answers: { ...answers, [id]: { code: "J-1", treatment: "included" } } });
    expect(r.input!.netAssetValueRaw.corpTaxReservedRows!.find((x) => x.accountName === "퇴직급여충당부채")!.treatment).toBe("included");
    expect(done.input!.netAssetValueRaw.corpTaxReservedRows!.find((x) => x.accountName === "퇴직급여충당부채")!.treatment).toBe("excluded_allowance");
  });
});

describe("BF-2 분기 — 사례 K 답에서 하나씩 바꾼다", () => {
  const { bundle, findings } = screenBundle();
  const base = { bundle, findings, blockers: [] as string[], basics: CASE_K_BASICS };
  const first = buildFragment({ ...base, answers: {} });
  const answers: UnlistedAiAnswers = Object.fromEntries(first.questions.map((p) => [p.id, textbookAnswer(p)]));
  const engine = (a: UnlistedAiAnswers, basics = CASE_K_BASICS) => {
    const r = buildFragment({ ...base, basics, answers: a });
    expect(r.unanswered.map((p) => p.id)).toEqual([]);
    return r.input!;
  };
  const idOf = (code: string, account?: string) => first.questions.find((p) => p.code === code && (!account || p.account === account))!.id;

  it("J-3b 상호보유 → 차단", () => {
    const r = buildFragment({ ...base, answers: { ...answers, [idOf("J-3b")]: { code: "J-3b", crossHolding: true } } });
    expect(r.input).toBeNull();
    expect(r.blockers[0]).toContain("상호보유");
  });
  it("J-10 경정 후 세액이 ⑧·⑨를 대신하고 J-15 외국법인세액은 ⑧에 더한다", () => {
    const y = engine({
      ...answers,
      [idOf("J-10")]: { code: "J-10", years: [{ fiscalYearEnd: "2024-12-31", corporateTax: 400_000_000, additionalTaxes: 40_000_000 }] },
      [idOf("J-15")]: { code: "J-15", years: [{ fiscalYearEnd: "2024-12-31", amount: 1_000 }] },
    }).fiscalYears[0];
    expect([y.subCorporateTax, y.subAdditionalTaxes]).toEqual([400_001_000, 40_000_000]);
  });
  it("J-9 ⑳ = 시인부족액 − 추인액 · ⑥㉑", () => {
    const y = engine({ ...answers, [idOf("J-9")]: { code: "J-9", years: [{ fiscalYearEnd: "2023-12-31", shortage: 500, reversal: 200, forexGain: 7, forexLoss: 9 }] } }).fiscalYears[1];
    expect([y.subDepreciationShortage, y.addForexValuationGain, y.subForexValuationLoss]).toEqual([300, 7, 9]);
  });
  it("J-2 「정당한 사유 있음」이면 하한을 걸지 않는다 · 「없음」이면 장부가액(P-7)", () => {
    const id = idOf("J-2", "토지 2");
    const justified = engine({ ...answers, [id]: { code: "J-2", statutoryBookAmount: 400_000_000, justification: "justified" } });
    const row = justified.netAssetValueRaw.evaluationDeltaRows!.find((r) => r.accountName === "토지 2")!;
    expect(row.bookFloor).toEqual({ statutoryBookAmount: 400_000_000, justification: "justified" });
    expect(evaluateUnlistedStockV2(justified).netAssetTotal).toBe(41_490_185_071 - (400_000_000 - 381_384_900));
  });
  it("상속이면 J-20(하단 묶음)을 묻는다 · 증여면 묻지 않는다", () => {
    const inh = buildFragment({ ...base, basics: { ...CASE_K_BASICS, purpose: "inheritance" }, answers });
    expect(inh.unanswered.map((p) => p.code)).toEqual(["J-20"]);
    expect(first.questions.some((p) => p.code === "J-20")).toBe(false);
  });
  it("문서의 평가기준일과 입력이 다르면 고지 · 재무상태표 기준일이 입력 평가기준일과 달라 차단(D-12)", () => {
    const r = buildFragment({ ...base, basics: { ...CASE_K_BASICS, evaluationDate: "2025-03-21" }, answers });
    expect(r.notices.some((n) => n.includes("2025-03-20"))).toBe(true);
    expect(r.blockers).toEqual(["재무상태표 기준일(2025-03-20)이 평가기준일(2025-03-21)과 다릅니다 — 평가기준일 재무상태표가 필요합니다(D-12)."]);
    expect(r.input).toBeNull();
  });
  it("MP-7 회사 기본정보가 없어도 재무상태표 기준일 ≠ 입력 평가기준일이면 차단(계획 v3 §3.3 ⑦)", () => {
    const b = bundle.filter((d) => d.kind !== "corp_info");
    const r = buildFragment({ bundle: b, findings, blockers: [], basics: { ...CASE_K_BASICS, evaluationDate: "2025-03-21" }, answers });
    expect(r.blockers.some((m) => m.startsWith("재무상태표 기준일(2025-03-20)"))).toBe(true);
  });
  it("제15호가 없는 연도 → 차단(직접 금액으로 대신하지 않는다)", () => {
    const b = bundle.filter((d) => d.docKey !== "form15:2023-12-31:0");
    const r = buildFragment({ bundle: b, findings: runCrossCheck(b), blockers: [], basics: CASE_K_BASICS, answers });
    expect(r.blockers.some((m) => m.includes("소득금액조정합계표"))).toBe(true);
  });
  it("route가 넘긴 차단 사유(D-12·D-14)가 있으면 입력을 만들지 않는다", () => {
    expect(buildFragment({ ...base, blockers: ["평가기준일 재무상태표 없음"], answers }).input).toBeNull();
  });
});
