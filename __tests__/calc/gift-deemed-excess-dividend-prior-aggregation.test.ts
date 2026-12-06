/**
 * 구 §41의2③(2020.12.22. 개정 전) 비교 증여세의 §47② 10년 합산 — 대법원 2024.3.12. 2022두32931,
 * 서면-2016-법령해석재산-6076(2017.6.30.) · 서면-2017-상속증여-2493(2017.9.26., 사실관계 anchor).
 * 비교 증여세 = 합산 산출세액(§57 할증 포함) − §58 기납부세액공제.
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

/** 초과배당 2,100만원(14% → 소득세 상당액 2,940,000), 부 → 성년 자녀 */
function form(patch: Partial<Form> = {}): Form {
  return {
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate: "2019-03-25",
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "자녀", ownershipRatioPctStr: "50", actualDividendStr: "42000000" },
    ] as Form["edShareholders"],
    edDonorRelationship: "lineal_ascendant_adult",
    ...patch,
  } as Form;
}

/** 초과배당 100억 — 과세분이 있어야 마법사로 넘어간다 */
const BIG = [
  { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
  { id: "r", role: "related_party", name: "자녀", ownershipRatioPctStr: "50", actualDividendStr: "20000000000" },
] as Form["edShareholders"];

const PRIOR = {
  id: "p1",
  giftDate: "2015-05-01",
  giftAmount: "230000000",
  giftTaxBase: "180000000",
  computedTax: "26000000",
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

function wizard(f: Form) {
  const prefill = buildGiftWizardPrefill(f, run(f));
  const restored = JSON.parse(JSON.stringify(prefill));
  const wf = { ...INITIAL_FORM, ...restored };
  return { prefill: restored, tax: calcGiftTax(buildGiftTaxInput(wf)) };
}

describe("구 §41의2③ 비교 증여세 — 10년 합산", () => {
  it("합산 전: 공제를 이미 다 쓴 2,100,000 < 소득세 2,940,000 → 과세 제외", () => {
    const r = run(form({ edPriorDeductionApplied: "50000000" }));
    expect(r.excessDividendDetail!.legacyCredit!.grossGiftTax).toBe(2_100_000);
    expect(r.applied).toBe(false);
  });

  it("2493 사실관계: 합산 산출 30,200,000 − 기납부 26,000,000 = 4,200,000 ≥ 2,940,000 → 과세", () => {
    const r = run(form({ edPriorGifts: [PRIOR] }));
    const legacy = r.excessDividendDetail!.legacyCredit!;
    expect(legacy.priorAggregation).toEqual({
      priorGiftValue: 230_000_000,
      aggregatedTaxBase: 201_000_000,
      aggregatedTax: 30_200_000,
      priorTaxCredit: 26_000_000,
    });
    expect(legacy.grossGiftTax).toBe(4_200_000);
    expect(legacy.legacyCreditAmount).toBe(2_940_000);
    expect(legacy.finalTax).toBe(1_260_000);
    expect(r.applied).toBe(true);
  });

  it("10년 밖 사전증여는 합산하지 않는다", () => {
    const r = run(form({ edPriorDeductionApplied: "50000000", edPriorGifts: [{ ...PRIOR, giftDate: "2009-03-24" }] }));
    expect(r.excessDividendDetail!.legacyCredit!.grossGiftTax).toBe(2_100_000);
    expect(r.excessDividendDetail!.legacyCredit!.priorAggregation!.priorGiftValue).toBe(0);
  });

  it("세대생략(조부) — §57 할증이 합산 비교세액에 반영된다", () => {
    const r = run(form({ edIsGenerationSkip: true, edPriorGifts: [{ ...PRIOR, surcharge: "7800000" }] }));
    // 합산 30,200,000 + 할증(9,060,000 − 7,800,000) − 기납부 26,000,000
    expect(r.excessDividendDetail!.legacyCredit!.grossGiftTax).toBe(5_460_000);
  });

  it("2021년 이후 배당에는 남은 사전증여 입력을 보내지 않는다", () => {
    const f = form({ giftDate: "2022-03-25", edPriorGifts: [PRIOR] });
    const input = buildDeemedGiftInput(f) as { giftTaxContext?: { priorGifts?: unknown } };
    expect(input.giftTaxContext?.priorGifts).toBeUndefined();
  });

  it.each([
    ["증여일", { giftDate: "" }],
    ["배당일 이후", { giftDate: "2019-04-01" }],
    ["증여재산가액", { giftAmount: "" }],
    ["과세표준", { giftTaxBase: "" }],
    ["산출세액", { computedTax: "" }],
    ["과세표준 0인데 산출세액", { giftTaxBase: "0" }],
  ])("⑧ 차단 — %s", (_label, patch) => {
    expect(validateDeemedInput(form({ edPriorGifts: [{ ...PRIOR, ...patch }] }))).toContain("사전증여 1");
  });

  it("⑧ §53 후단 — 합산에서 빠지는 1천만원 미만 사전증여는 기적용 공제 공란을 막는다(0은 통과)", () => {
    const small = { ...PRIOR, giftAmount: "9000000", giftTaxBase: "0", computedTax: "0" };
    expect(validateDeemedInput(form({ edPriorGifts: [small] }))).toContain("§53");
    expect(validateDeemedInput(form({ edPriorGifts: [small], edPriorDeductionApplied: "0" }))).toBeNull();
    const { tax } = wizard(form({ edPriorGifts: [small], edPriorDeductionApplied: "9000000", edShareholders: BIG }));
    expect(tax.totalDeduction).toBe(41_000_000);
  });

  it("⑧ 차단 — 세대생략이면 당시 할증세액 필수", () => {
    expect(validateDeemedInput(form({ edIsGenerationSkip: true, edPriorGifts: [PRIOR] }))).toContain("할증");
  });

  it.each([
    ["배당일 이후", {}, { giftDate: "2019-04-01" }],
    ["과세표준 0인데 산출세액", {}, { giftTaxBase: 0 }],
    ["세대생략 할증세액 누락", { isGenerationSkip: true }, {}],
  ])("⑫ 거부 — %s", (_label, context, row) => {
    const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form({ edPriorGifts: [PRIOR] }))));
    Object.assign(body.giftTaxContext, context);
    Object.assign(body.giftTaxContext.priorGifts[0], row);
    expect(deemedGiftInputSchema.safeParse(body).success).toBe(false);
  });

  it("마법사 이관 — 사전증여·증여자를 함께 넘겨 같은 비교세액으로 계산한다", () => {
    const { prefill, tax } = wizard(form({ edPriorGifts: [PRIOR] }));
    expect(prefill.donor).toBe("father");
    expect(prefill.donorRelation).toBe("lineal_ascendant_adult");
    expect(prefill.priorGifts).toHaveLength(1);
    expect(tax.computedTax).toBe(30_200_000);
    expect(tax.creditDetail.giftTaxCredit).toBe(26_000_000);
    expect(tax.creditDetail.excessDividendIncomeTaxCredit).toBe(2_940_000);
    // 잔액 1,260,000 − §69 3% 37,800
    expect(tax.finalTax).toBe(1_222_200);
  });

  it("마법사에서 §58 차감 후 세액이 소득세 상당액보다 적으면 0원 + 과세 제외 안내", () => {
    const f = form({ edPriorGifts: [PRIOR] });
    const prefill = JSON.parse(JSON.stringify(buildGiftWizardPrefill(f, run(f))));
    prefill.giftItems[0].excessDividendIncomeTaxCredit.amount = 5_000_000; // 산출 30,200,000 ≥ 5,000,000 > 4,200,000
    const tax = calcGiftTax(buildGiftTaxInput({ ...INITIAL_FORM, ...prefill }));
    expect(tax.finalTax).toBe(0);
    expect(tax.warnings.join(" ")).toContain("과세 대상이 아닙니다");
  });

  // ED-1(2026-12-06) — 기사용 공제 칸은 관계만 고르면 보인다. 사전증여 행이 없어도 마법사로 넘겨야 §53 한도를 다시 주지 않는다.
  it("마법사 이관 — 사전증여 행 없이 기사용 공제만 있어도 증여자·기사용 공제를 넘긴다", () => {
    const f = form({ edShareholders: BIG, edPriorDeductionApplied: "50000000" });
    const legacy = run(f).excessDividendDetail!.legacyCredit!;
    const { prefill, tax } = wizard(f);
    expect(prefill.donor).toBe("father");
    expect(prefill.donorRelation).toBe("lineal_ascendant_adult");
    expect(prefill.priorUsedDeduction).toBe("50000000");
    expect(prefill.priorGifts).toBeUndefined();
    expect(tax.totalDeduction).toBe(0);
    // 증여의제 화면 비교세액과 같은 산출세액 — 종전 4,515,000,000(공제 5천만 재적용)
    expect(tax.computedTax).toBe(legacy.grossGiftTax);
    expect(tax.computedTax).toBe(4_540_000_000);
    // (4,540,000,000 − 소득세 상당액 4,164,600,000) × 97% — 종전 339,888,000
    expect(tax.finalTax).toBe(364_138_000);
  });

  it("마법사 이관 — 관계를 고르지 않았으면 증여자를 비워 마법사에서 고르게 한다(종전과 같음)", () => {
    const { prefill } = wizard(form({ giftDate: "2022-03-25", edShareholders: BIG, edDonorRelationship: undefined }));
    expect(prefill.donor).toBe("");
    expect(prefill.priorUsedDeduction).toBeUndefined();
  });
});
