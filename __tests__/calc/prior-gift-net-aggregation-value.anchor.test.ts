/**
 * 증여세 이력 불러오기 — 사전증여 일반 행 giftAmount = 그 회차 과세가액 중 이번 회차분(순액) (RO2612 남은 별건 2, 2026-12-11)
 *
 * 근거: 상증법 §47① 「증여세 과세가액은 …증여재산가액을 합친 금액…에서 그 증여재산에 담보된 채무…로서 수증자가 인수한 금액을
 * 뺀 금액으로 한다.」 — 엔진도 이번 회차는 순액(netCurrentGiftValue)으로 합산한다(gift-tax.ts·gift-tax-two-stream.ts).
 * 조심2016서3286(2017.5.10.)은 사전증여 부담부증여분의 인수 채무(임대보증금)를 상속세 과세가액 가산액에서 뺐다(§13 가산).
 * 현행 시행규칙 별지 제10호서식 부표 1 작성방법 6(개정 2026.3.20.)도 증여재산가산(A24~A26) ⑦ 평가가액에 인수 채무를 뺀
 * 금액을 적게 한다(그 문구가 들어간 개정 시기는 확인 필요 — 2017·2020 개정 서식에는 없다).
 * 사용자 결정 K2-1(순액·옛 뒤 회차 이력 제외)·K2-2(부·모 혼합 비율 분자 = 순액).
 *
 * Pre-Do(수정 전 origin/master 262689473 — 행 giftAmount = grossGiftValue): 아래 「수정 전」 값.
 * 이력은 운영 경로로 만든다 — 폼 → ④ buildGiftTaxInput → calcGiftTax → resultData(JSON) → 후보 → candidateToPriorGifts.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";
/** 사용자 결정 K2-1 문구 그대로 */
const LEGACY_MSG = "앞 회차 부담부증여 이력을 채무를 빼기 전 가액으로 합산한 이력입니다 — 다시 계산한 뒤 불러오세요";

const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
const apt = (v: number, debt: number): EstateItem =>
  ({ id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: v, standardPrice: v, assumedDebtForGift: debt }) as unknown as EstateItem;

function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id,
    taxType: "gift",
    clientId: null,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
    createdAt: "2026-01-01T00:00:00Z",
    title: id,
  } as unknown as CalculationRecord;
}
function gift(date: string, donor: GiftDonorRelation, items: EstateItem[], priors: PriorGift[] = []): FormState {
  return { ...INITIAL_FORM, giftDate: date, donor, donorRelation: "lineal_ascendant_adult", giftItems: items, priorGifts: priors } as FormState;
}
function giftRows(records: CalculationRecord[], date: string, donor: GiftDonorRelation, ids: string[]): PriorGift[] {
  const { candidates, warnings } = filterPriorGiftCandidates(records, date, null, [], donor);
  return ids.flatMap((id) => {
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`증여 모드 후보 없음: ${id} ${JSON.stringify(warnings)}`);
    return candidateToPriorGifts(c);
  });
}
function giftCalc(form: FormState) {
  const r = calcGiftTax(buildGiftTaxInput(form));
  return { aggregated: r.aggregatedGiftValue, taxBase: r.taxBase, computedTax: r.computedTax, credit58: r.creditDetail.giftTaxCredit, finalTax: r.finalTax };
}
const resultOf = (r: CalculationRecord) => r.resultData as unknown as Record<string, number>;

const S: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "6001012234567" } as Heir;
const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8501011234567" } as Heir;
const HEIRS = [S, A];
function inhRows(records: CalculationRecord[], ids: string[], gender: "male" | "female" = "male"): PriorGift[] {
  const { candidates, warnings } = filterInheritancePriorGiftCandidates(records, DEATH, [], gender);
  return ids.flatMap((id) => {
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`상속 모드 후보 없음: ${id} ${JSON.stringify(warnings)}`);
    return candidateToPriorGifts(c, { forInheritance: true }).map((g) => ({ ...g, doneeId: "a", beneficiaryType: "heir" as const, isHeir: true }));
  });
}
function inheritance(rows: PriorGift[], land: number) {
  const input = {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land } as unknown as EstateItem],
    heirs: HEIRS,
    preGiftsWithin10Years: rows,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: land, deathDate: DEATH },
    creditInput: { priorGifts: rows, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
  const r = calcInheritanceTax(input);
  return {
    taxBase: r.taxBase,
    finalTax: r.finalTax,
    giftCredit: r.creditDetail.giftTaxCredit,
    spouseDeduction: r.deductionDetail.spouseDeduction,
    v8: validateInheritanceTaxInput(input),
  };
}
const rowView = (rows: PriorGift[]) => rows.map((g) => [g.giftAmount, g.giftTaxBase, g.giftTaxPaid]);

// ── 이력 ──
/** 2016 아파트 2억 · 수증자 인수 채무 1억 (성년 자녀, 부) — 순액 1억 */
const B = rec("B", gift("2016-01-01", "father", [apt(2 * EOK, 1 * EOK)]));
/** Q1 2015 현금 3억 → Q2 2016 아파트 2억·채무 1억(Q1 합산) → Q3 2025 현금 2억 (Q1 탈락 행 + Q2) */
const Q1 = rec("Q1", gift("2015-01-01", "father", [cash("q1", 3 * EOK)]));
const Q2 = rec("Q2", gift("2016-01-01", "father", [apt(2 * EOK, 1 * EOK)], giftRows([Q1], "2016-01-01", "father", ["Q1"])));
const q3Rows = () => [...giftRows([Q1], "2016-01-01", "father", ["Q1"]), ...giftRows([Q1, Q2], "2025-03-01", "father", ["Q2"])];
const Q3 = rec("Q3", gift("2025-03-01", "father", [cash("q3", 2 * EOK)], q3Rows()));
/** 고치기 전 방식으로 저장된 뒤 회차 — Q2 행 가액 = Q2 총액(sourceCalculationId 유지) */
const Q3old = rec(
  "Q3old",
  gift("2025-03-01", "father", [cash("q3", 2 * EOK)], q3Rows().map((g) => (g.sourceCalculationId === "Q2" ? { ...g, giftAmount: 2 * EOK } : g))),
);

describe("[NAV-1] 후보 순액 — echo와 대체식", () => {
  it("전제: B echo = 총액 200,000,000 · 비과세 0 · 인수 채무 100,000,000 · 순액 100,000,000", () => {
    const r = resultOf(B);
    expect([r.grossGiftValue, r.exemptAmount, r.debtAssumed, r.netCurrentGiftValue]).toEqual([2 * EOK, 0, 1 * EOK, 1 * EOK]);
  });

  it("증여 모드 후보 → 일반 행 giftAmount 100,000,000(수정 전 200,000,000) · 카드 총액은 그대로", () => {
    const c = filterPriorGiftCandidates([B], "2020-01-01", null, [], "father").candidates[0];
    expect(c.grossGiftValue).toBe(2 * EOK);
    expect(candidateToPriorGifts(c).map((g) => g.giftAmount)).toEqual([1 * EOK]);
  });

  it("상속 모드 후보 → 일반 행 giftAmount 100,000,000(수정 전 200,000,000)", () => {
    expect(inhRows([B], ["B"]).map((g) => g.giftAmount)).toEqual([1 * EOK]);
  });

  it("netCurrentGiftValue echo 없는 옛 이력: max(0, 총액 − 비과세 − 인수 채무)로 같은 값 · 채무 echo도 없으면 0", () => {
    const { netCurrentGiftValue: _n, ...noNet } = resultOf(B);
    void _n;
    const old = { ...B, id: "Bold", resultData: noNet } as unknown as CalculationRecord;
    expect(inhRows([old], ["Bold"]).map((g) => g.giftAmount)).toEqual([1 * EOK]);
    const plain = rec("P", gift("2016-01-01", "father", [cash("p", 2 * EOK)]));
    const { netCurrentGiftValue: _p, debtAssumed: _d, ...plainOld } = resultOf(plain);
    void _p;
    void _d;
    const plainOldRec = { ...plain, id: "Pold", resultData: plainOld } as unknown as CalculationRecord;
    expect(inhRows([plainOldRec], ["Pold"]).map((g) => g.giftAmount)).toEqual([2 * EOK]);
  });

  it("비과세(exemptAmount > 0) 옛 이력: 행 = 총액 − 비과세 · exemptAmount 없음 → result_missing(두 모드)", () => {
    const plain = rec("E", gift("2016-01-01", "father", [cash("e", 3 * EOK)]));
    const { netCurrentGiftValue: _n, exemptAmount: _e, ...rest } = resultOf(plain);
    void _n;
    void _e;
    const exempt = { ...plain, id: "Ex", resultData: { ...rest, exemptAmount: 50_000_000 } } as unknown as CalculationRecord;
    expect(inhRows([exempt], ["Ex"]).map((g) => g.giftAmount)).toEqual([250_000_000]);
    const missing = { ...plain, id: "Em", resultData: rest } as unknown as CalculationRecord;
    expect(filterPriorGiftCandidates([missing], "2020-01-01", null, [], "father").warnings.map((w) => w.reason)).toEqual(["result_missing"]);
    expect(filterInheritancePriorGiftCandidates([missing], DEATH, [], "male").warnings.map((w) => w.reason)).toEqual(["result_missing"]);
  });
});

describe("[NAV-2] 증여 모드 §47② 합산 — 결정세액", () => {
  it("G1 2회차(B → 2020 현금 2억): 합산 300,000,000 · ⑤ 250,000,000 · ⑦ 40,000,000 · 결정세액 33,950,000(수정 전 53,350,000)", () => {
    const r = giftCalc(gift("2020-01-01", "father", [cash("c", 2 * EOK)], giftRows([B], "2020-01-01", "father", ["B"])));
    expect(r).toEqual({ aggregated: 3 * EOK, taxBase: 250_000_000, computedTax: 40_000_000, credit58: 5_000_000, finalTax: 33_950_000 });
  });

  // §58·결정세액 기대값 교체(2026-12-11, RO2612 남은 별건 1): ⑤_prior 안분 83,333,333(§58 13,333,333 · 25,866,667) — 421·366·교재와 다름 —
  // 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11). Q2 신고 공제 5천만원을 탈락 Q1이 다 받아 Q2 순액 1억 그대로 →
  // 한도 40,000,000 × 1억/2.5억 = 16,000,000 · 결정세액 (40,000,000 − 16,000,000) × 97% = 23,280,000.
  it("G2 Q1~Q3(Q1 탈락 행 포함): 합산 300,000,000 · §58 16,000,000 · 결정세액 23,280,000(별건 2 수정 전 38,800,000)", () => {
    expect(resultOf(Q3).finalTax).toBe(23_280_000); // 저장된 Q3 이력 자체
    const g = giftCalc(gift("2025-03-01", "father", [cash("q3", 2 * EOK)], q3Rows()));
    expect(g).toEqual({ aggregated: 3 * EOK, taxBase: 250_000_000, computedTax: 40_000_000, credit58: 16_000_000, finalTax: 23_280_000 });
  });

  // 현행 동작 고정 — 엔진 문턱(gift-prior-aggregation.ts priorAggregatedValue 합계)은 행 giftAmount 기준이라 행 가액이 순액으로
  // 바뀌며 문턱 판정 기준도 순액(과세가액)이 됐다. §47② 문언은 「…받은 증여재산가액을 합친 금액이 1천만원 이상인 경우」(KoreanLaw MCP
  // 현행 2026.1.2. 시행본 확인)라 문턱을 순액으로 판정하는 근거는 확인 필요 — 법령상 정답으로 고정한 단언이 아니다.
  it("§47② 1천만원 문턱(현행 동작 고정 — 근거 확인 필요) — 총액 1,500만 ≥ 1천만이어도 순액 700만 < 1천만이면 합산하지 않는다 · 순액 1,000만은 합산", () => {
    const under = rec("U", gift("2016-01-01", "father", [apt(15_000_000, 8_000_000)]));
    const at = rec("T", gift("2016-01-01", "father", [apt(15_000_000, 5_000_000)]));
    const next = (r: CalculationRecord) =>
      giftCalc(gift("2020-01-01", "father", [cash("c", 2 * EOK)], giftRows([r], "2020-01-01", "father", [r.id]))).aggregated;
    expect(next(under)).toBe(2 * EOK); // 수정 전 215,000,000(총액 1,500만 합산)
    expect(next(at)).toBe(210_000_000); // 수정 전 215,000,000
  });
});

describe("[NAV-3] 상속 모드 §13 가산 — 결정세액", () => {
  it("I1 단건(B): 행 [100,000,000, 50,000,000, 5,000,000] · 토지 20억 결정세액 50,440,000(수정 전 58,200,000) · 배우자공제 1,260,000,000", () => {
    const rows = inhRows([B], ["B"]);
    expect(rowView(rows)).toEqual([[1 * EOK, 50_000_000, 5_000_000]]);
    const r = inheritance(rows, 20 * EOK);
    expect([r.taxBase, r.finalTax, r.spouseDeduction, r.v8]).toEqual([335_000_000, 50_440_000, 1_260_000_000, null]);
  });

  it("I4(Q1은 상속 10년 밖, 행 [Q2, Q3]): Q3 행 과세표준 150,000,000(서면4팀-916 값) · 결정세액 28,153,373 — 늘어나는 사례", () => {
    // 순액이 법령상 맞는 값(§47①·§13)인데도 결정세액이 늘어난다(수정 전 26,765,605 → +1,387,768): Q3 합산 ⑤가 2.5억(수정 전 3.5억)으로
    // 줄어 Q3 행 기납부(그 회차 산출세액)가 40,000,000 → 26,666,667, §28 증여세액공제가 53,406,593 → 43,975,904로 준다.
    // 수정 전에는 Q3 행 과세표준이 상한 200,000,000에 걸려 #4212 뺄셈 두 항의 기준이 어긋났다(fj 리뷰 지적 3 — 해소).
    expect(resultOf(Q3).taxBase).toBe(250_000_000); // 수정 전 350,000,000
    const rows = inhRows([Q1, Q2, Q3], ["Q2", "Q3"]);
    // Q3 행 기납부(산출세액 − §58 공제) 26,666,667 → 24,000,000(별건 1 — Q3 이력 §58 공제 13,333,333 → 16,000,000). §28 공제는 한도에 걸려 그대로.
    expect(rowView(rows)).toEqual([
      [1 * EOK, 1 * EOK, 20_000_000],
      [2 * EOK, 150_000_000, 24_000_000],
    ]);
    const r = inheritance(rows, 20 * EOK);
    expect([r.giftCredit, r.finalTax, r.v8]).toEqual([43_975_904, 28_153_373, null]);
  });

  it("K2-2 부·모 혼합 비율 분자 = 순액: 모 1억(2020) → 부 아파트 3억·채무 1억(2021) — 산출세액 × 2억/(2억+1억)", () => {
    const RM = rec("R_M", gift("2020-03-01", "mother", [cash("m", 1 * EOK)]));
    const RF = rec("R_F", gift("2021-03-01", "father", [apt(3 * EOK, 1 * EOK)], giftRows([RM], "2021-03-01", "father", ["R_M"])));
    const rf = resultOf(RF);
    expect([rf.grossGiftValue, rf.netCurrentGiftValue]).toEqual([3 * EOK, 2 * EOK]);
    const c = filterInheritancePriorGiftCandidates([RM, RF], DEATH, [], "male").candidates.find((x) => x.calculationId === "R_F")!;
    expect(c.parentMixApportioned).toBe(true);
    expect(c.roundComputedTax).toBe(Math.floor((rf.computedTax * 2) / 3)); // 수정 전 분자 총액 3억: × 3억/4억
    expect(c.roundComputedTax).not.toBe(Math.floor((rf.computedTax * 3) / 4));
  });
});

describe("[NAV-3b] 상한 = 순액 — 결정 J 3-1 「증여재산가액」(총액)에서 바뀜", () => {
  it("직전 행 giftTaxBase가 자기 회차분만인 부담부증여 이력: 합산 ⑤ − 앞 회차 몫(3.5억) > 순액 1억 → 행 과세표준 = 순액 · ⑧·⑫ 통과", () => {
    // 상한이 총액(3억)이면 행 과세표준 3억 > 행 가액 1억이 되어 ⑧·⑫ 「과세표준 > 증여재산가액」에 막힌다(UI 통과 ↔ 차단 모순).
    const Y = rec(
      "Y",
      gift("2021-03-01", "father", [apt(3 * EOK, 2 * EOK)], [
        { giftDate: "2018-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 0, giftTaxBase: 1 * EOK, computedTax: 10_000_000, donor: "father" } as PriorGift,
        { giftDate: "2016-03-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 0, giftTaxBase: 250_000_000, computedTax: 40_000_000, donor: "father" } as PriorGift,
      ]),
    );
    expect([resultOf(Y).taxBase, resultOf(Y).netCurrentGiftValue]).toEqual([450_000_000, 1 * EOK]);
    const rows = inhRows([Y], ["Y"]);
    expect(rows.map((g) => [g.giftAmount, g.giftTaxBase])).toEqual([[1 * EOK, 1 * EOK]]);
    expect(inheritance(rows, 20 * EOK).v8).toBeNull();
    const parsed = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify({
      decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: 20 * EOK }],
      debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [], preGiftsWithin10Years: rows, heirs: HEIRS,
      // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
      deductionInput: { heirs: HEIRS, spouseActualAmount: 20 * EOK, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
      creditInput: { priorGifts: rows, isFiledOnTime: true },
    })));
    const baseIssues = parsed.success ? [] : parsed.error.issues.map((i) => i.path.join(".")).filter((p) => p.endsWith("giftTaxBase"));
    expect(baseIssues).toEqual([]);
  });
});

describe("[NAV-4] 고치기 전 방식으로 저장된 뒤 회차 이력 — 후보 제외(사용자 결정 K2-1)", () => {
  it("전제: 옛 Q3 이력은 Q2 총액을 합산해 ⑤ 350,000,000으로 저장돼 있다", () => {
    expect(resultOf(Q3old).taxBase).toBe(350_000_000);
  });

  it("증여 모드: Q3old 제외(사유) · Q2·새 Q3는 후보", () => {
    const { candidates, warnings } = filterPriorGiftCandidates([Q2, Q3, Q3old], "2025-06-01", null, [], "father");
    expect(candidates.map((c) => c.calculationId).sort()).toEqual(["Q2", "Q3"]);
    expect(warnings).toEqual([{ calculationId: "Q3old", reason: "legacy_gross_prior_round", message: `Q3old: ${LEGACY_MSG}` }]);
  });

  it("상속 모드: Q3old 제외(사유) · 새 Q3는 후보", () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates([Q2, Q3, Q3old], DEATH, [], "male");
    expect(candidates.map((c) => c.calculationId).sort()).toEqual(["Q2", "Q3"]);
    expect(warnings).toEqual([{ calculationId: "Q3old", reason: "legacy_gross_prior_round", message: `Q3old: ${LEGACY_MSG}` }]);
  });

  it("한계: 출처 이력(Q2)이 목록에 없으면 가려낼 수 없다 · 채무 없는 앞 회차(총액 = 순액)는 제외하지 않는다", () => {
    expect(filterPriorGiftCandidates([Q3old], "2025-06-01", null, [], "father").candidates.map((c) => c.calculationId)).toEqual(["Q3old"]);
    const X1 = rec("X1", gift("2016-03-01", "father", [cash("x1", 3 * EOK)]));
    const X2 = rec("X2", gift("2021-03-01", "father", [cash("x2", 1 * EOK)], giftRows([X1], "2021-03-01", "father", ["X1"])));
    expect(filterInheritancePriorGiftCandidates([X1, X2], DEATH, [], "male").candidates.map((c) => c.calculationId).sort()).toEqual(["X1", "X2"]);
  });
});

describe("[NAV-4b] 옛 총액 행이 있어도 그 이력에서 §47② 합산된 앞 회차가 없으면 제외하지 않는다(리뷰 반영, 2026-12-11)", () => {
  // 조부 2016 아파트 2억·채무 1억 → 부 2020 현금 2억. 부 이력 입력에 조부 행을 옛 방식(총액 2억·출처 표시 유지)으로 넣었다.
  // 조부 행은 다른 증여자 그룹이라 부 이력 ⑤·⑦에 합산되지 않는다(엔진 matched 0건) — 수정 전에는 「옛 뒤 회차」로 빠졌다.
  const GB = rec("GB", gift("2016-01-01", "grandparent", [apt(2 * EOK, 1 * EOK)]));
  const gbRows = () => giftRows([GB], "2020-01-01", "grandparent", ["GB"]);
  const F = rec("F", gift("2020-01-01", "father", [cash("f", 2 * EOK)], gbRows().map((g) => ({ ...g, giftAmount: 2 * EOK }))));

  it("전제: 조부 행 총액이든 순액이든 없든 부 이력 ⑤ 150,000,000 · ⑦ 20,000,000 — 합산되지 않은 행", () => {
    expect([resultOf(F).taxBase, resultOf(F).computedTax]).toEqual([150_000_000, 20_000_000]);
    expect(gbRows().map((g) => [g.giftAmount, g.sourceCalculationId])).toEqual([[1 * EOK, "GB"]]);
    const fNone = giftCalc(gift("2020-01-01", "father", [cash("f", 2 * EOK)]));
    expect([fNone.taxBase, fNone.computedTax]).toEqual([150_000_000, 20_000_000]);
  });

  it("증여·상속 모드 모두 F 후보 유지(수정 전 legacy_gross_prior_round 제외)", () => {
    const g = filterPriorGiftCandidates([GB, F], "2024-01-01", null, [], "father");
    expect(g.candidates.map((c) => c.calculationId)).toContain("F");
    expect(g.warnings.map((w) => w.reason)).not.toContain("legacy_gross_prior_round");
    const i = filterInheritancePriorGiftCandidates([GB, F], DEATH, [], "male");
    expect(i.candidates.map((c) => c.calculationId)).toContain("F");
    expect(i.warnings.map((w) => w.reason)).not.toContain("legacy_gross_prior_round");
  });

  it("뮤테이션 가드: 합산된 앞 회차(부 행)가 있으면 합산 밖 조부 옛 총액 행도 ⑤를 바꾸므로 제외 유지(행 단위로 좁히지 않는다)", () => {
    // 조부 2016 아파트 1억·채무 9천만(순액 1천만) → 부 2018 현금 1억 → 부 2022 현금 2천만. 앞 회차 당시 미성년(doneeWasMinorAtGift).
    // 조부 행 가액이 §53 순차 공제 배분(priorUndeductedAmount — 합산 밖 회차 포함)에 들어가 2022 ⑤가 갈린다.
    const minor = (f: FormState) => ({ ...f, donorRelation: "lineal_ascendant_minor" }) as FormState;
    const GB3 = rec("GB3", minor(gift("2016-01-01", "grandparent", [apt(1 * EOK, 90_000_000)])));
    const F1 = rec("F1", minor(gift("2018-01-01", "father", [cash("f1", 1 * EOK)], giftRows([GB3], "2018-01-01", "grandparent", ["GB3"]))));
    const asMinor = (rows: PriorGift[]) => rows.map((g) => ({ ...g, doneeWasMinorAtGift: true }));
    const gbNet = asMinor(giftRows([GB3], "2022-01-01", "grandparent", ["GB3"]));
    const f1Row = asMinor(giftRows([GB3, F1], "2022-01-01", "father", ["F1"]));
    const gbGross = gbNet.map((g) => ({ ...g, giftAmount: 1 * EOK }));
    const at2022 = (rows: PriorGift[]) => giftCalc(gift("2022-01-01", "father", [cash("f2", 20_000_000)], rows)).taxBase;
    expect([at2022([...gbNet, ...f1Row]), at2022([...gbGross, ...f1Row])]).toEqual([90_000_000, 100_000_000]);
    const F2old = rec("F2old", gift("2022-01-01", "father", [cash("f2", 20_000_000)], [...gbGross, ...f1Row]));
    const { candidates, warnings } = filterPriorGiftCandidates([GB3, F1, F2old], "2024-01-01", null, [], "father");
    expect(candidates.map((c) => c.calculationId)).not.toContain("F2old");
    expect(warnings).toContainEqual({ calculationId: "F2old", reason: "legacy_gross_prior_round", message: `F2old: ${LEGACY_MSG}` });
  });
});

describe("[NAV-5] isAggregatedByLaterOtherParent 보조 일치 — 순액 OR 총액(채무 있는 이력)", () => {
  // 모 아파트 2억·채무 1억(2020) → 부 현금 1억(2021, 모 행 합산). 출처 표시가 지워진 행(직접 수정 등)이라 보조 일치로만 맞춘다.
  const M = rec("M", gift("2020-03-01", "mother", [apt(2 * EOK, 1 * EOK)]));
  const mRow = () =>
    giftRows([M], "2021-03-01", "father", ["M"]).map((g) => {
      const { sourceCalculationId: _s, ...rest } = g;
      void _s;
      return rest as PriorGift;
    });
  const notice = (fRows: PriorGift[]) => {
    const F = rec("F", gift("2021-03-01", "father", [cash("f", 1 * EOK)], fRows));
    return filterInheritancePriorGiftCandidates([M, F], DEATH, [], "female").candidates.find((c) => c.calculationId === "M")!.laterParentMixNotice;
  };

  it("새로 저장한 뒤 회차(행 가액 = 순액 100,000,000) → 안내", () => {
    expect(mRow().map((g) => g.giftAmount)).toEqual([1 * EOK]);
    expect(notice(mRow())).toBe(true);
  });

  it("고치기 전 저장한 뒤 회차(행 가액 = 총액 200,000,000) → 안내 유지", () => {
    expect(notice(mRow().map((g) => ({ ...g, giftAmount: 2 * EOK })))).toBe(true);
  });

  it("뒤 회차가 합산배제증여재산만이면 앞 증여를 가산하지 않았으므로(§47② 단서) 안내 없음", () => {
    const excluded = { ...cash("f", 1 * EOK), isAggregationExcludedGift: true, aggregationExcludedClass: "general" as const };
    const F = rec("F", gift("2021-03-01", "father", [excluded], mRow()));
    const c = filterInheritancePriorGiftCandidates([M, F], DEATH, [], "female").candidates.find((x) => x.calculationId === "M")!;
    expect(c.laterParentMixNotice).toBeUndefined();
  });

  it("대조: 가액이 둘 다 아니면 안내 없음", () => {
    expect(notice(mRow().map((g) => ({ ...g, giftAmount: 150_000_000 })))).toBeUndefined();
  });
});
