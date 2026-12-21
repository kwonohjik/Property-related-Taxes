/**
 * 증여세 이력 불러오기 — 조특법 §30의5(창업자금)·§30의6(가업승계) 특례 이력 (RO2612 별건 3, 2026-12-10)
 *
 * 이력은 운영 경로로 만든다 — 폼 → ④ buildGiftTaxInput/buildSimultaneousGiftInputs → POST /api/calc/gift(⑫ Zod → route
 * calcGiftTaxWithDonorPaidTax·calcSimultaneousGifts) → 응답 result를 JSON 그대로 CalculationRecord.resultData에 담는다
 * (GiftTaxForm 자동 저장과 같은 모양 — inputData=폼, resultData=주 건 result).
 *
 * Pre-Do: 현행 변환(candidateToPriorGift — 특례 이력을 일반 행 1개로 만든다)과 올바른 행(특례 행 + 일반 행)의 결정세액.
 *   수정 전(origin/master d193a2cfc) 이력 경로 결정세액은 「현행」 열 — 증여 창업 5억 0 · 가업 30억 250,000,000 ·
 *   상속 이력 A 1,733,875,000 · 이력 B 1,772,380,591. 수정 후 candidateToPriorGifts는 「올바른 행」 열과 같다.
 *
 * 전제(확인 필요 — 이번 수정 범위 밖): 「사전 특례 행은 §47② 일반 합산에서 빠진다」(gift-prior-aggregation.ts). 조특법 §30의5⑪은
 * 「다른 증여재산 → 창업자금 과세가액」 한 방향만 정하고 반대 방향 근거는 찾지 못했다. 이 전제가 바뀌면 일반 본 증여(일반 3억)의
 * 기대값도 바뀐다.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { POST as GIFT } from "@/app/api/calc/gift/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { LEGACY_SPECIAL_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const EOK = 100_000_000;

const cash = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, ...extra }) as EstateItem;
const fbStock = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id,
    category: "unlisted_stock",
    name: id,
    marketValue: v,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: v },
    corporateTotalAssets: v,
    ...extra,
  }) as EstateItem;

/** 2018-06-01 부 → 자 창업자금 현금 10억(적격) */
const startup2018: FormState = {
  ...INITIAL_FORM,
  giftDate: "2018-06-01",
  donor: "father",
  specialTreatment: "startup",
  startupInvestmentCompleted: true,
  specialTreatmentDoneeAge: "35",
  specialTreatmentDonorAge: "65",
  giftItems: [cash("c", 10 * EOK)],
};
/** 2018-06-01 가업승계 주식 30억(영위 30년, 특례) + 현금 2억(일반 귀속) */
const fbMixed2018: FormState = {
  ...INITIAL_FORM,
  giftDate: "2018-06-01",
  donor: "father",
  specialTreatment: "family_business",
  familyBusinessYears: "30",
  specialTreatmentDoneeAge: "35",
  specialTreatmentDonorAge: "65",
  giftItems: [
    fbStock("s", 30 * EOK, { isSpecialTreatmentAsset: true }),
    cash("c2", 2 * EOK, { isSpecialTreatmentAsset: false }),
  ],
};

/** 운영 경로: ④ → POST /api/calc/gift → 응답 result (GiftTaxForm.tsx 단건·동시증여 body와 같은 모양) */
async function postGift(form: FormState): Promise<GiftTaxResult> {
  const inputs = buildSimultaneousGiftInputs(form);
  const body = inputs.length > 1 ? { ...inputs[0], simultaneousGiftForms: inputs.slice(1) } : inputs[0];
  const res = await GIFT(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  if (!json.success) throw new Error(JSON.stringify(json));
  return json.result as GiftTaxResult;
}

/** GiftTaxForm 자동 저장 모양(inputData=폼, resultData=주 건 result) */
async function historyRecord(id: string, form: FormState): Promise<CalculationRecord> {
  const result = await postGift(form);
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

function firstStepError(f: FormState): string | null {
  for (let s = 0; s <= 5; s++) {
    const e = validateStep(s, f);
    if (e) return e;
  }
  return null;
}
const giftZodOk = (f: FormState) =>
  giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f)))).success;
const giftFinal = (f: FormState) => calcGiftTax(buildGiftTaxInput(f));

const curStartup5: FormState = { ...startup2018, giftDate: "2022-06-01", giftItems: [cash("n", 5 * EOK)] };
const curStartup10: FormState = { ...startup2018, giftDate: "2022-06-01", giftItems: [cash("n", 10 * EOK)] };
const curFb30: FormState = { ...fbMixed2018, giftDate: "2022-06-01", giftItems: [fbStock("s", 30 * EOK)] };
const curGeneral3: FormState = { ...INITIAL_FORM, giftDate: "2022-06-01", donor: "father", giftItems: [cash("g", 3 * EOK)] };

const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8001011234567" } as Heir;
const inheritanceInput = (death: string, gifts: PriorGift[]): InheritanceTaxInput => {
  const priors = normalizeInheritancePriorGifts(gifts); // ④ 상속 사전증여 정제본(엔진·결과 공용)
  return {
    decedentType: "resident",
    deathDate: death,
    estateItems: [cash("c", 50 * EOK)],
    heirs: [A],
    preGiftsWithin10Years: priors,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [A], deathDate: death },
    creditInput: { priorGifts: priors, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
};
const inhZodOk = (i: InheritanceTaxInput) => inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i))).success;

describe("[HSP] Pre-Do — 이력의 엔진 echo (운영 경로로 만든 이력)", () => {
  it("이력 A 순수 창업 10억: 일반 스트림 0 · 특례세액 5천만 · 한도 안 10억 · 적격", async () => {
    const r = (await historyRecord("hA", startup2018)).resultData as unknown as GiftTaxResult;
    expect([r.grossGiftValue, r.taxBase, r.computedTax, r.finalTax]).toEqual([0, 0, 0, 50_000_000]);
    expect([r.specialStreamTax, r.ordinaryStreamTax, r.specialStreamEligibleValue]).toEqual([50_000_000, 0, 10 * EOK]);
    expect([r.specialTreatmentType, r.specialTreatmentEligible]).toEqual(["startup", true]);
  });

  it("이력 B 혼합 가업 30억 + 일반 2억: 일반 2억(⑤1.5억·⑦2천만·일반 세액 1,900만) · 특례세액 2.5억 · finalTax 합계 2.69억", async () => {
    const r = (await historyRecord("hB", fbMixed2018)).resultData as unknown as GiftTaxResult;
    expect([r.grossGiftValue, r.taxBase, r.computedTax, r.finalTax]).toEqual([2 * EOK, 150_000_000, 20_000_000, 269_000_000]);
    expect([r.specialStreamTax, r.ordinaryStreamTax, r.specialStreamEligibleValue]).toEqual([250_000_000, 19_000_000, 30 * EOK]);
    // 일반 스트림 세액 echo = finalTax − 특례세액 (합산배제 스트림 없음)
    expect(r.ordinaryStreamTax).toBe(r.finalTax - (r.specialStreamTax ?? 0));
  });
});

describe("[HSP] Pre-Do — 증여 모드(본 증여 2022-06-01) 현행 일반 행 vs 올바른 특례 행", () => {
  const correctA: PriorGift = {
    giftDate: "2018-06-01", isHeir: true, giftAmount: 10 * EOK, giftTaxPaid: 0, donor: "father",
    specialTreatmentType: "startup", priorSpecialTaxPaid: 50_000_000,
  };
  const correctB: PriorGift[] = [
    { giftDate: "2018-06-01", isHeir: true, giftAmount: 30 * EOK, giftTaxPaid: 0, donor: "father", specialTreatmentType: "family_business", priorSpecialTaxPaid: 250_000_000 },
    { giftDate: "2018-06-01", isHeir: true, giftAmount: 2 * EOK, giftTaxPaid: 19_000_000, giftTaxBase: 150_000_000, computedTax: 20_000_000, donor: "father" },
  ];

  it.each([
    ["창업 5억", curStartup5, 0, 50_000_000],
    ["가업 30억(§30의5⑭ 배제 → 일반)", curFb30, 250_000_000, 989_400_000],
    ["일반 3억(사전 특례 행 §47② 미합산 — 확인 필요 전제)", curGeneral3, 38_800_000, 38_800_000],
  ])("이력 A × %s: 현행 %d → 올바른 행 %d · ⑧·⑫ 모두 통과", async (_n, cur, before, after) => {
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hA", startup2018)], "2022-06-01", null, []);
    const current = { ...cur, priorGifts: [candidateToPriorGift(candidates[0])] };
    const correct = { ...cur, priorGifts: [correctA] };
    expect(giftFinal(current).finalTax).toBe(before);
    expect(giftFinal(correct).finalTax).toBe(after);
    for (const f of [current, correct]) {
      expect(firstStepError(f)).toBeNull();
      expect(giftZodOk(f)).toBe(true);
    }
  });

  it.each([
    ["가업 30억", curFb30, 250_000_000, 550_000_000],
    ["창업 10억(§30의6⑦ 배제 → 일반)", curStartup10, 50_000_000, 271_600_000],
    ["일반 3억", curGeneral3, 58_200_000, 58_200_000],
  ])("이력 B 혼합 × %s: 현행 %d → 두 행 분리 %d", async (_n, cur, before, after) => {
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hB", fbMixed2018)], "2022-06-01", null, []);
    expect(giftFinal({ ...cur, priorGifts: [candidateToPriorGift(candidates[0])] }).finalTax).toBe(before);
    expect(giftFinal({ ...cur, priorGifts: correctB }).finalTax).toBe(after);
  });
});

describe("[HSP] Pre-Do — 상속 모드(부 사망 2026-06-01, 현금 50억, 자녀 1명)", () => {
  it("이력 A: 현행 일반 행(수증자 선택) 1,733,875,000 → 올바른 특례 행 2,170,375,000", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates([await historyRecord("hA", startup2018)], "2026-06-01", []);
    const current = { ...candidateToPriorGift(candidates[0], { forInheritance: true }), doneeId: "a" };
    const correct: PriorGift = {
      giftDate: "2018-06-01", isHeir: true, doneeId: "a", doneeRelation: "lineal_descendant",
      giftAmount: 10 * EOK, giftTaxPaid: 50_000_000, donor: "father", specialTreatmentType: "startup",
    };
    expect(calcInheritanceTax(inheritanceInput("2026-06-01", [current])).finalTax).toBe(1_733_875_000);
    const i = inheritanceInput("2026-06-01", [correct]);
    expect(calcInheritanceTax(i).finalTax).toBe(2_170_375_000);
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(inhZodOk(i)).toBe(true);
  });

  // 「현행 일반 행」(별건 3 전 변환)의 기납부 증여세가 finalTax 269,000,000에서 그 회차 산출세액 20,000,000으로 바뀌어
  // 1,772,380,591 → 1,811,475,000 (상증법 §28① 괄호 — RO2612 별건 1, 2026-12-10). 「두 행 분리」 열은 직접 쓴 값이라 그대로.
  it("이력 B 혼합: 현행 일반 행 1,811,475,000 → 두 행 분리 3,024,945,000", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates([await historyRecord("hB", fbMixed2018)], "2026-06-01", []);
    const current = { ...candidateToPriorGift(candidates[0], { forInheritance: true }), doneeId: "a" };
    const split: PriorGift[] = [
      { giftDate: "2018-06-01", isHeir: true, doneeId: "a", doneeRelation: "lineal_descendant", giftAmount: 30 * EOK, giftTaxPaid: 250_000_000, donor: "father", specialTreatmentType: "family_business" },
      { ...current, giftTaxPaid: 19_000_000 },
    ];
    expect(calcInheritanceTax(inheritanceInput("2026-06-01", [current])).finalTax).toBe(1_811_475_000);
    expect(calcInheritanceTax(inheritanceInput("2026-06-01", split)).finalTax).toBe(3_024_945_000);
  });
});

// ─────────────────────────────────────────────────────────────
// 수정 후 — candidateToPriorGifts
// ─────────────────────────────────────────────────────────────

describe("[HSP] candidateToPriorGifts — 증여 모드", () => {
  it("이력 A: 특례 행 1개 {창업, 10억, 기납부 특례세액 5천만, giftTaxPaid 0} · 과세표준·산출세액 칸 없음", async () => {
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hA", startup2018)], "2022-06-01", null, []);
    expect(candidates[0].special).toEqual({
      // ordinaryStreamTax 필드 제거 — 일반 행 기납부는 후보 roundComputedTax(RO2612 별건 1, 2026-12-10)
      type: "startup", currentValue: 10 * EOK, taxPaid: 50_000_000,
      priorSpecialRowCount: 0, ordinaryOutsideWindow: false,
    });
    const rows = candidateToPriorGifts(candidates[0]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      giftDate: "2018-06-01", isHeir: true, donor: "father", giftAmount: 10 * EOK, giftTaxPaid: 0,
      specialTreatmentType: "startup", priorSpecialTaxPaid: 50_000_000, sourceCalculationId: "hA",
    });
    for (const k of ["giftTaxBase", "computedTax", "additionalGenerationSkipSurcharge", "wasGenerationSkip", "doneeId"] as const) {
      expect(rows[0][k]).toBeUndefined();
    }
  });

  it.each([
    ["창업 5억", curStartup5, 50_000_000],
    ["가업 30억(§30의5⑭ 배제 → 일반)", curFb30, 989_400_000],
    ["일반 3억", curGeneral3, 38_800_000],
  ])("이력 A × %s → %d (⑧·⑫ 통과)", async (_n, cur, expected) => {
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hA", startup2018)], "2022-06-01", null, []);
    const f = { ...cur, priorGifts: candidateToPriorGifts(candidates[0]) };
    expect(giftFinal(f).finalTax).toBe(expected);
    expect(firstStepError(f)).toBeNull();
    expect(giftZodOk(f)).toBe(true);
  });

  // 일반 행 기납부 = 그 회차 일반 스트림 산출세액 2천만(⑦ − §58 공제 0) — 종전 1,900만(일반 스트림 결정세액, 신고세액공제 차감 뒤).
  // 상증법 §28①·§58① 괄호 「증여 당시의 그 증여재산에 대한 증여세산출세액」 (RO2612 별건 1, 2026-12-10). 증여 모드는 표시만.
  it("이력 B 혼합: 특례 행 {가업, 30억, 2.5억} + 일반 행 {2억, ⑤1.5억, ⑦2천만, 기납부 2천만(일반 스트림 산출세액)}", async () => {
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hB", fbMixed2018)], "2022-06-01", null, []);
    const rows = candidateToPriorGifts(candidates[0]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ giftAmount: 30 * EOK, specialTreatmentType: "family_business", priorSpecialTaxPaid: 250_000_000, giftTaxPaid: 0 });
    expect(rows[1]).toMatchObject({ giftAmount: 2 * EOK, giftTaxBase: 150_000_000, computedTax: 20_000_000, giftTaxPaid: 20_000_000, sourceCalculationId: "hB" });
    expect(rows[1].specialTreatmentType).toBeUndefined();
  });

  it.each([
    ["가업 30억", curFb30, 550_000_000],
    ["창업 10억(§30의6⑦ 배제 → 일반)", curStartup10, 271_600_000],
    ["일반 3억", curGeneral3, 58_200_000],
  ])("이력 B 혼합 × %s → %d (⑧·⑫ 통과)", async (_n, cur, expected) => {
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hB", fbMixed2018)], "2022-06-01", null, []);
    const f = { ...cur, priorGifts: candidateToPriorGifts(candidates[0]) };
    expect(giftFinal(f).finalTax).toBe(expected);
    expect(firstStepError(f)).toBeNull();
    expect(giftZodOk(f)).toBe(true);
  });
});

describe("[HSP] candidateToPriorGifts — 상속 모드(사망 2026-06-01)", () => {
  it("이력 A: 특례 행 {giftTaxPaid 5천만(§30의5⑩), 직계비속, 수증자 비움} → 불러온 직후 ⑧·⑫가 수증자 선택을 요구", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates([await historyRecord("hA", startup2018)], "2026-06-01", []);
    const rows = candidateToPriorGifts(candidates[0], { forInheritance: true });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ giftAmount: 10 * EOK, giftTaxPaid: 50_000_000, specialTreatmentType: "startup", doneeRelation: "lineal_descendant" });
    expect(rows[0].priorSpecialTaxPaid).toBeUndefined();
    expect(rows[0].doneeId).toBeUndefined();
    const before = inheritanceInput("2026-06-01", rows);
    expect(validateInheritanceTaxInput(before)).toMatch(/^사전증여 1: .*수증자를 선택하세요\.$/);
    const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(before)));
    expect(z.success ? [] : z.error.issues.map((x) => x.path.join("."))).toEqual(
      expect.arrayContaining(["preGiftsWithin10Years.0.doneeId", "creditInput.priorGifts.0.doneeId"]),
    );
    // 수증자 a를 고른 뒤 — 이력 행 기납부 증여세는 그대로(자동값과 같은 값)
    const after = inheritanceInput("2026-06-01", rows.map((g) => ({ ...g, doneeId: "a" })));
    expect(validateInheritanceTaxInput(after)).toBeNull();
    expect(inhZodOk(after)).toBe(true);
    expect(calcInheritanceTax(after).finalTax).toBe(2_170_375_000);
  });

  // 일반 행 1,900만(일반 스트림 결정세액) → 2천만(일반 스트림 산출세액, 상증법 §28① 괄호) — 3,024,945,000 → 3,023,975,000
  // (RO2612 별건 1, 2026-12-10). 특례 행 2.5억(조특법 §30의5⑩·⑪ — 특례세액에는 신고세액공제가 없다)은 그대로.
  it("이력 B 혼합: 특례 행 2.5억 + 일반 행 2천만 → 3,023,975,000", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates([await historyRecord("hB", fbMixed2018)], "2026-06-01", []);
    const rows = candidateToPriorGifts(candidates[0], { forInheritance: true }).map((g) => ({ ...g, doneeId: "a" }));
    expect(rows.map((g) => [g.giftAmount, g.giftTaxPaid, g.specialTreatmentType])).toEqual([
      [30 * EOK, 250_000_000, "family_business"],
      [2 * EOK, 20_000_000, undefined],
    ]);
    const i = inheritanceInput("2026-06-01", rows);
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(inhZodOk(i)).toBe(true);
    expect(calcInheritanceTax(i).finalTax).toBe(3_023_975_000);
  });
});

describe("[HSP] 기간 창 — 창업=증여·상속 기간 무관 · 가업=상속만 기간 무관 (사용자 결정 3-2)", () => {
  it("상속 사망 2029-06-01(이력 A 2018 — 10년 밖): 수정 전 exceed_10y → 특례 행만 후보 · 2,170,375,000(§30의5⑨)", async () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates([await historyRecord("hA", startup2018)], "2029-06-01", []);
    expect(warnings).toEqual([]);
    expect(candidates[0].special?.ordinaryOutsideWindow).toBe(true);
    const rows = candidateToPriorGifts(candidates[0], { forInheritance: true }).map((g) => ({ ...g, doneeId: "a" }));
    expect(rows).toHaveLength(1);
    expect(calcInheritanceTax(inheritanceInput("2029-06-01", rows)).finalTax).toBe(2_170_375_000);
  });

  it("상속 10년 밖 혼합 가업 이력: 특례 행만(일반 2억은 옮기지 않음)", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates([await historyRecord("hB", fbMixed2018)], "2029-06-01", []);
    const rows = candidateToPriorGifts(candidates[0], { forInheritance: true });
    expect(rows.map((g) => [g.giftAmount, g.specialTreatmentType])).toEqual([[30 * EOK, "family_business"]]);
  });

  it("증여 모드 본 증여 2030-01-01: 창업 이력 = 특례 행만 후보 · 가업 이력 = 제외 목록 special_outside_window", async () => {
    const records = [await historyRecord("hA", startup2018), await historyRecord("hB", fbMixed2018)];
    const { candidates, warnings } = filterPriorGiftCandidates(records, "2030-01-01", null, []);
    expect(candidates.map((c) => c.calculationId)).toEqual(["hA"]);
    expect(candidateToPriorGifts(candidates[0]).map((g) => [g.giftAmount, g.specialTreatmentType])).toEqual([[10 * EOK, "startup"]]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ calculationId: "hB", reason: "special_outside_window" });
    expect(warnings[0].message).toBe(
      "hB: 기간 밖 가업승계 특례 (2018-06-01) — 이번 증여가 창업자금 특례면 중복 배제 판정을 위해 직접 입력하세요(조특법 §30의6⑦ 중복 배제)",
    );
  });

  it("일반 이력(특례 미선택)은 종전대로 기간 밖 exceed_10y", async () => {
    const gen = { ...curGeneral3, giftDate: "2018-06-01" };
    const { candidates, warnings } = filterPriorGiftCandidates([await historyRecord("hG", gen)], "2030-01-01", null, []);
    expect(candidates).toEqual([]);
    expect(warnings.map((w) => w.reason)).toEqual(["exceed_10y"]);
  });
});

describe("[HSP] 역산식 — 회차·한도·불성립·옛 형식·동시증여", () => {
  const round2Prior: PriorGift = {
    giftDate: "2018-06-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 0, donor: "father",
    specialTreatmentType: "startup", priorSpecialTaxPaid: 0,
  };
  const round2: FormState = { ...startup2018, giftDate: "2020-06-01", giftItems: [cash("b", 4 * EOK)], priorGifts: [round2Prior] };

  it("2회차 이력(앞 창업 행 3억): 특례 금액 = 한도 안 7억 − 3억 = 4억 · 기납부 = 그 회차 특례세액 2천만 · 앞 특례 행 1개 표시", async () => {
    const rec = await historyRecord("h2", round2);
    expect((rec.resultData as unknown as GiftTaxResult).specialStreamEligibleValue).toBe(7 * EOK);
    const { candidates } = filterPriorGiftCandidates([rec], "2022-06-01", null, []);
    expect(candidates[0].special).toMatchObject({ currentValue: 4 * EOK, taxPaid: 20_000_000, priorSpecialRowCount: 1 });
    expect(candidateToPriorGifts(candidates[0]).map((g) => g.giftAmount)).toEqual([4 * EOK]);
  });

  it("한도 초과 이력(2018 창업 40억, 그 시기 한도 30억): 특례 행 30억 · 일반 행 = 초과분 10억(엔진 일반 스트림)", async () => {
    const over = { ...startup2018, giftItems: [cash("o", 40 * EOK)] };
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hO", over)], "2022-06-01", null, []);
    const rows = candidateToPriorGifts(candidates[0]);
    expect(rows.map((g) => [g.giftAmount, g.specialTreatmentType])).toEqual([[30 * EOK, "startup"], [10 * EOK, undefined]]);
    const r = (await historyRecord("hO", over)).resultData as unknown as GiftTaxResult;
    expect(rows[0].priorSpecialTaxPaid).toBe(r.specialStreamTax);
    // 일반 행 기납부 = 일반 스트림 산출세액(⑦ − §58 공제) — 종전 r.ordinaryStreamTax(결정세액) (RO2612 별건 1, 2026-12-10)
    expect(rows[1].giftTaxPaid).toBe(r.computedTax - r.creditDetail.giftTaxCredit);
    expect(rows[1].giftTaxPaid).not.toBe(r.ordinaryStreamTax);
  });

  it("앞 회차만으로 한도가 찬 이력: 특례 금액 0 → 특례 행 없이 일반 행만(0원 특례 행이 중복 배제를 오발동시키지 않게)", async () => {
    const full: FormState = {
      ...startup2018, giftDate: "2020-06-01", giftItems: [cash("f", 5 * EOK)],
      // 이번 회차 한도 30억(2018 · 고용 꺼짐)을 앞 회차가 채운다 — 앞 회차도 고용 꺼짐이라 30억까지만 특례 행으로 둘 수 있다
      //   (2026-12-22 사전증여 창업 행 고용 토글 — 종전 50억은 행 한도 30억 초과로 ⑫에 막힌다)
      priorGifts: [{ ...round2Prior, giftAmount: 30 * EOK }],
    };
    const { candidates } = filterPriorGiftCandidates([await historyRecord("hF", full)], "2022-06-01", null, []);
    expect(candidates[0].special?.currentValue).toBe(0);
    const rows = candidateToPriorGifts(candidates[0]);
    expect(rows.map((g) => [g.giftAmount, g.specialTreatmentType])).toEqual([[5 * EOK, undefined]]);
  });

  // 기납부 = 그 회차 산출세액(⑦ − §58 공제) — 종전 finalTax (상증법 §28①·§58① 괄호, RO2612 별건 1, 2026-12-10)
  it("불성립 이력(창업자금 투자 미완료 §30의5④): special 없음 · 일반 행 1개 · 기납부 = 그 회차 산출세액", async () => {
    const inel = { ...startup2018, startupInvestmentCompleted: false };
    const rec = await historyRecord("hI", inel);
    const r = rec.resultData as unknown as GiftTaxResult;
    expect(r.specialTreatmentEligible).toBe(false);
    const { candidates } = filterPriorGiftCandidates([rec], "2022-06-01", null, []);
    expect(candidates[0].special).toBeUndefined();
    expect(candidateToPriorGifts(candidates[0])).toEqual([candidateToPriorGift(candidates[0])]);
    expect(candidateToPriorGifts(candidates[0])[0]).toMatchObject({
      giftAmount: 10 * EOK,
      giftTaxPaid: r.computedTax - r.creditDetail.giftTaxCredit,
    });
  });

  it.each([
    ["적격 여부 echo 없음", "specialTreatmentEligible"],
    ["한도 안 과세가액 echo 없음", "specialStreamEligibleValue"],
  ] as const)("옛 형식(%s): 증여·상속 모두 후보에서 빼고 사유 legacy_special", async (_n, key) => {
    const rec = await historyRecord("hL", startup2018);
    delete (rec.resultData as Record<string, unknown>)[key];
    const g = filterPriorGiftCandidates([rec], "2022-06-01", null, []);
    const i = filterInheritancePriorGiftCandidates([rec], "2026-06-01", []);
    for (const { candidates, warnings } of [g, i]) {
      expect(candidates).toEqual([]);
      expect(warnings).toEqual([{ calculationId: "hL", reason: "legacy_special", message: `hL: ${LEGACY_SPECIAL_HISTORY_MESSAGE}` }]);
    }
  });

  it("동시증여 주 건이 특례인 이력(calcSimultaneousGifts): 단건과 같은 특례 행 · 추가 건 표시만", async () => {
    const { simultaneousGiftForms: _s, ...sub } = { ...INITIAL_FORM, donor: "other" as const, giftItems: [cash("x", 1 * EOK)] };
    const sim: FormState = { ...startup2018, simultaneousGiftForms: [sub] };
    const rec = await historyRecord("hS", sim);
    const { candidates } = filterPriorGiftCandidates([rec], "2022-06-01", null, []);
    expect(candidates[0].hasSimultaneousGifts).toBe(true);
    expect(candidates[0].special).toMatchObject({ type: "startup", currentValue: 10 * EOK, taxPaid: 50_000_000 });
    expect(candidateToPriorGifts(candidates[0]).map((g) => [g.giftAmount, g.priorSpecialTaxPaid])).toEqual([[10 * EOK, 50_000_000]]);
  });
});
