/**
 * §41의2 × §43② 소급 1년 합산 — 2020년 배당.
 *
 * 서면-2021-법령해석재산-4837 · 기준-2021-법령해석재산-0131 (2021.12.24.): 1년 이내 초과배당을 합산하는 경우
 * 구 §41의2②·③의 소득세 상당액은 **합산한 초과배당금액**에 규칙 §10의3의 율을 곱한다.
 * 법률 제16846호 부칙 §12: 2020.1.1. 전에 증여한 초과배당은 합산하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import type { ExcessDividendInput, ExcessDividendPriorGift } from "@/lib/tax-engine/gift-deemed/types";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

/** 최대주주 50%(배당 0) · 특수관계인 50% → 초과배당금액 = 실수령 ÷ 2 */
const shareholders = (excess: number) => [
  { id: "m", role: "major_shareholder" as const, ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
  { id: "r", role: "related_party" as const, ownershipRatio: { numer: 1, denom: 2 }, actualDividend: excess * 2 },
];

/** 1차 100억(2020.3.27.): 증여세 4,515,000,000 ≥ 소득세 상당액 4,164,600,000 → 과세 */
const first: ExcessDividendPriorGift = {
  giftDate: "2020-03-27",
  giftAmount: 10_000_000_000,
  giftTaxBase: 9_950_000_000,
  computedTax: 4_515_000_000,
  excessDividendCreditedIncomeTax: 4_164_600_000,
};

const run = (date: string, excess: number, prior: ExcessDividendPriorGift[], extra: Partial<ExcessDividendInput> = {}) =>
  calcExcessDividendGift({
    shareholders: shareholders(excess),
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext: { donorRelationship: "lineal_ascendant_adult", priorGifts: prior },
    ...extra,
  });

describe("§41의2 × §43② — 2020년 배당의 소득세 상당액은 합산 초과배당금액으로", () => {
  it("2차 50억: 합산 150억의 율표값 − 1차 공제액 = 2,100,000,000 · 납부 400,000,000", () => {
    const d = run("2020-08-28", 5_000_000_000, [first]).excessDividendDetail!;
    expect(d.incomeTaxEquivalent).toBe(2_100_000_000);
    expect(d.legacyCredit?.grossGiftTax).toBe(2_500_000_000);
    expect(d.legacyCredit?.finalTax).toBe(400_000_000);
    expect(d.annualAggregation).toEqual({
      priorCount: 1,
      priorDividendTotal: 10_000_000_000,
      combinedDividendAmount: 15_000_000_000,
      combinedIncomeTax: 6_264_600_000,
      priorCreditedIncomeTax: 4_164_600_000,
    });
  });

  it("해석 사례 금액: 합산 소득세 상당액 4,413,502,087", () => {
    const d = run("2020-08-28", 5_575_065_272, [
      { ...first, giftAmount: 5_017_558_745, excessDividendCreditedIncomeTax: 2_071_974_672 },
    ]).excessDividendDetail!;
    expect(d.annualAggregation?.combinedIncomeTax).toBe(4_413_502_087);
    expect(d.incomeTaxEquivalent).toBe(2_341_527_415);
  });

  it("대조: 초과배당 표시가 없는 사전증여는 합산하지 않는다", () => {
    const { excessDividendCreditedIncomeTax: _omit, ...plain } = first;
    const d = run("2020-08-28", 5_000_000_000, [plain]).excessDividendDetail!;
    expect(d.incomeTaxEquivalent).toBe(2_064_600_000);
    expect(d.legacyCredit?.finalTax).toBe(435_400_000);
    expect(d.annualAggregation).toBeUndefined();
  });

  it.each([
    ["부칙 §12 — 2019.12.31. 증여분", "2020-08-28", "2019-12-31"],
    ["1년 밖", "2021-01-01", "2019-12-31"],
    ["2021년 이후 배당은 합산하지 않는다", "2021-02-01", "2020-03-27"],
  ])("%s", (_label, date, priorDate) => {
    expect(run(date, 5_000_000_000, [{ ...first, giftDate: priorDate }]).excessDividendDetail!.annualAggregation).toBeUndefined();
  });

  it("경계: 2020.1.1. 증여분은 합산한다", () => {
    const r = run("2020-12-31", 5_000_000_000, [{ ...first, giftDate: "2020-01-01" }]);
    expect(r.excessDividendDetail!.annualAggregation?.priorCount).toBe(1);
  });

  it("율표(미확정)가 아닌 모드에는 합산하지 않는다", () => {
    const d = run("2020-08-28", 5_000_000_000, [first], { incomeTaxMode: "separate", separateIncomeTax: 1 }).excessDividendDetail!;
    expect(d.annualAggregation).toBeUndefined();
  });

  it("안내: 2020년은 과세 제외분 확인 필요 · 2021년 이후는 합산 안 함 · 2019년은 없음", () => {
    expect(run("2020-08-28", 5_000_000_000, []).excessDividendDetail!.annualAggregationNotice).toContain("과세되지 않은 초과배당");
    expect(run("2025-08-28", 5_000_000_000, []).excessDividendDetail!.annualAggregationNotice).toContain("합산하지 않았습니다");
    expect(run("2019-08-28", 5_000_000_000, []).excessDividendDetail!.annualAggregationNotice).toBeUndefined();
  });
});

const form = (patch: Partial<DeemedFormState> = {}, row: Record<string, unknown> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "excess_dividend",
  giftDate: "2020-08-28",
  edShareholders: [
    { id: "m", role: "major_shareholder", name: "부", ownershipRatioPctStr: "50", actualDividendStr: "0" },
    { id: "r", role: "related_party", name: "자", ownershipRatioPctStr: "50", actualDividendStr: "10,000,000,000" },
  ],
  edDonorRelationship: "lineal_ascendant_adult",
  edPriorGifts: [
    {
      id: "p1",
      giftDate: "2020-03-27",
      giftAmount: "10,000,000,000",
      giftTaxBase: "9,950,000,000",
      computedTax: "4,515,000,000",
      surcharge: "",
      isExcessDividend: true,
      creditedIncomeTax: "4,164,600,000",
      ...row,
    },
  ],
  ...patch,
});

const priorsOf = (f: DeemedFormState) => {
  const input = buildDeemedGiftInput(f);
  return input.type === "excess_dividend" ? input.giftTaxContext?.priorGifts : undefined;
};

describe("④⑧⑫ — 입력 배선", () => {
  it("④ 대상 시기의 표시 행만 공제액을 싣는다", () => {
    expect(priorsOf(form())?.[0]?.excessDividendCreditedIncomeTax).toBe(4_164_600_000);
    expect(priorsOf(form({}, { isExcessDividend: false }))?.[0]?.excessDividendCreditedIncomeTax).toBeUndefined();
    // 배당일을 2021년 이후로 바꾸면 남은 표시는 싣지 않는다
    expect(priorsOf(form({ giftDate: "2021-02-01", edSettlementMode: true, edActualIncomeTax: "0" }))?.[0]?.excessDividendCreditedIncomeTax).toBeUndefined();
  });

  it("⑫ 필드가 Zod를 통과해도 남는다", () => {
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(form()))));
    expect(parsed.type === "excess_dividend" && parsed.giftTaxContext?.priorGifts?.[0]?.excessDividendCreditedIncomeTax).toBe(4_164_600_000);
  });

  it.each([
    ["공제액 공란", {}, { creditedIncomeTax: "" }, "공제한 소득세 상당액"],
    ["공제액 > 초과배당금액", {}, { creditedIncomeTax: "10,000,000,001" }, "클 수 없습니다"],
    ["분리과세 모드", { edIncomeTaxMode: "separate", edSeparateTaxAmount: "1" }, {}, "율표"],
  ])("⑧ %s → 차단", (_label, patch, row, message) => {
    expect(validateDeemedInput(form(patch as Partial<DeemedFormState>, row))).toContain(message);
  });

  it("⑧ 정상 입력은 통과", () => {
    expect(validateDeemedInput(form())).toBeNull();
  });

  it("⑫ 공제액이 있는데 분리과세면 거부", () => {
    const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form())));
    body.incomeTaxMode = "separate";
    body.separateIncomeTax = 1;
    expect(deemedGiftInputSchema.safeParse(body).success).toBe(false);
  });

  it("마법사 이관 소득세 상당액 = 이번 회차분 2,100,000,000", () => {
    const f = form();
    const result = calcExcessDividendGift(buildDeemedGiftInput(f) as unknown as ExcessDividendInput);
    expect(buildGiftWizardPrefill(f, result).giftItems?.[0]?.excessDividendIncomeTaxCredit?.amount).toBe(2_100_000_000);
  });
});
