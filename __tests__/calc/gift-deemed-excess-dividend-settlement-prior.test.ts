/**
 * 현행(2021~) §41의2② 정산 — 당초·정산 증여세에도 §47② 10년 합산(§41의2는 §47① 합산배제 목록에 없다)과
 * 조부모 증여의 §57 세대생략 할증이 적용된다.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { buildDeemedGiftInput, buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";

type Form = typeof INITIAL_DEEMED;

/** 2025 초과배당 2억(율표 소득세 56,060,000), 실제 소득세 70,000,000, 부 → 성년 자녀 */
function form(patch: Partial<Form> = {}): Form {
  return {
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate: "2025-06-30",
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "자녀", ownershipRatioPctStr: "50", actualDividendStr: "400000000" },
    ] as Form["edShareholders"],
    edDonorRelationship: "lineal_ascendant_adult",
    edSettlementMode: true,
    edActualIncomeTax: "70000000",
    ...patch,
  } as Form;
}

const PRIOR = {
  id: "p1",
  giftDate: "2020-05-01",
  giftAmount: "150000000",
  giftTaxBase: "100000000",
  computedTax: "10000000",
  surcharge: "",
};

function run(f: Form) {
  expect(validateDeemedInput(f)).toBeNull();
  const parsed = deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
  expect(parsed.success).toBe(true);
  const result = calcDeemedGift(parsed.data as never);
  if (result.type !== "excess_dividend") throw new Error("type");
  return result;
}

describe("현행 §41의2② 정산 — 10년 합산·세대생략", () => {
  it("사전증여 없음 — 종전 값 유지", () => {
    expect(run(form()).excessDividendDetail!.settlement).toEqual({
      initialGiftTax: 9_112_180,
      settlementGiftTax: 7_760_000,
      settlementDue: -1_352_180,
      isRefund: true,
    });
  });

  it("10년 합산 — 당초·정산 모두 합산 산출세액 − §58", () => {
    expect(run(form({ edPriorGifts: [PRIOR] })).excessDividendDetail!.settlement).toEqual({
      initialGiftTax: 27_924_360, // (38,788,000 − 10,000,000) × 97%
      settlementGiftTax: 25_220_000, // (36,000,000 − 10,000,000) × 97%
      settlementDue: -2_704_360,
      isRefund: true,
      priorAggregation: {
        priorGiftValue: 150_000_000,
        initialAggregatedTax: 38_788_000,
        initialPriorTaxCredit: 10_000_000,
        settlementAggregatedTax: 36_000_000,
        settlementPriorTaxCredit: 10_000_000,
      },
    });
  });

  it("세대생략(조부) — 사전증여 없이도 §57 30% 할증", () => {
    const s = run(form({ edIsGenerationSkip: true })).excessDividendDetail!.settlement!;
    expect(s.initialGiftTax).toBe(11_845_834); // (9,394,000 + 2,818,200) × 97%
    expect(s.settlementGiftTax).toBe(10_088_000); // 10,400,000 × 97%
  });

  it("세대생략 + 사전증여 — 당시 할증세액을 차감한다", () => {
    const s = run(form({ edIsGenerationSkip: true, edPriorGifts: [{ ...PRIOR, surcharge: "3000000" }] }))
      .excessDividendDetail!.settlement!;
    // 38,788,000 + (11,636,400 − 3,000,000) − 10,000,000 = 37,424,400 → × 97%
    expect(s.initialGiftTax).toBe(36_301_668);
  });

  it("정산을 끄면 남은 사전증여 행을 보내지도 검증하지도 않는다", () => {
    const f = form({ edSettlementMode: false, edPriorGifts: [{ ...PRIOR, giftDate: "" }] });
    expect(validateDeemedInput(f)).toBeNull();
    const input = buildDeemedGiftInput(f) as { giftTaxContext?: { priorGifts?: unknown } };
    expect(input.giftTaxContext?.priorGifts).toBeUndefined();
  });

  it("정산 모드에서는 사전증여 행을 검증한다", () => {
    expect(validateDeemedInput(form({ edPriorGifts: [{ ...PRIOR, computedTax: "" }] }))).toContain("사전증여 1");
  });

  it("마법사 이관 — 마법사 결정세액이 당초 증여세와 같다", () => {
    const f = form({ edPriorGifts: [PRIOR] });
    const result = run(f);
    const prefill = JSON.parse(JSON.stringify(buildGiftWizardPrefill(f, result)));
    expect(prefill.donor).toBe("father");
    const tax = calcGiftTax(buildGiftTaxInput({ ...INITIAL_FORM, ...prefill }));
    expect(tax.finalTax).toBe(result.excessDividendDetail!.settlement!.initialGiftTax);
  });
});
