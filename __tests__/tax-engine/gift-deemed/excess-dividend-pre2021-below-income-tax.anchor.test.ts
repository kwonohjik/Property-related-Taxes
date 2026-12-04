/**
 * §41의2③(2020.12.22. 개정 전) — 「초과배당금액에 대한 증여세액이 초과배당금액에 대한 소득세 상당액보다
 * 적은 경우에는 제1항을 적용하지 아니한다」 (2016.1.1. 시행본 MST 177183 · 2019.1.1. 시행본 MST 206310).
 * 2020.12.22. 부칙(법률 제17654호) §6: 시행(2021.1.1.) 전 증여분은 종전 규정.
 *
 * 종전 엔진은 공제액을 min(소득세 상당액, 산출세액)으로 잡아 세액만 0으로 만들고
 * 과세(applied)·10년 합산 대상으로 남겼다.
 */
import { describe, it, expect } from "vitest";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import type { ExcessDividendInput } from "@/lib/tax-engine/gift-deemed/types";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

/** 최대주주 50%(배당 0) · 특수관계인 50%(실수령) → 초과배당금액 = 실수령 ÷ 2 */
const run = (date: string, actualDividend: number, extra: Partial<ExcessDividendInput> = {}) =>
  calcExcessDividendGift({
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend },
    ],
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext: { donorRelationship: "lineal_ascendant_adult" },
    ...extra,
  });

describe("구법 §41의2③ — 증여세액 < 소득세 상당액이면 제1항 미적용", () => {
  // 초과배당 4억: 소득세 상당액(6구간) 134,600,000 > 증여세 (4억−5천만)×20%−1천만 = 60,000,000
  it("2019 배당 4억 → 과세 제외 · 증여재산가액 0 · §47② 합산배제", () => {
    const r = run("2019-06-01", 800_000_000);
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("소득세 상당액보다 적어");
    expect(r.excessDividendDetail?.isAggregationExcluded).toBe(true);
    expect(r.excessDividendDetail?.legacyCredit?.isBelowIncomeTax).toBe(true);
    expect(r.excessDividendDetail?.legacyCredit?.grossGiftTax).toBe(60_000_000);
    expect(r.excessDividendDetail?.incomeTaxEquivalent).toBe(134_600_000);
  });

  // 초과배당 100억: 소득세 상당액 4,164,600,000 < 증여세 99.5억×50%−4.6억 = 4,515,000,000
  it("2019 배당 100억 → 증여세가 더 커서 과세 유지, 공제 후 350,400,000", () => {
    const r = run("2019-06-01", 20_000_000_000);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(10_000_000_000);
    expect(r.excessDividendDetail?.isAggregationExcluded).toBe(false);
    expect(r.excessDividendDetail?.legacyCredit?.isBelowIncomeTax).toBe(false);
    expect(r.excessDividendDetail?.legacyCredit?.finalTax).toBe(350_400_000);
  });

  // 초과배당 56.2억: 증여세 55.7억×50%−4.6억 = 2,325,000,000 = 율표 174,600,000 + 51.2억×42%
  it.each([
    [11_240_000_000, 2_325_000_000, true],
    [11_239_999_800, 2_324_999_950, false],
  ])("경계: 실수령 %i → 증여세 %i · applied %s (「적은 경우」만 제외, 같으면 적용)", (dividend, gift, applied) => {
    const r = run("2019-06-01", dividend);
    expect(r.excessDividendDetail?.legacyCredit?.grossGiftTax).toBe(gift);
    expect(r.applied).toBe(applied);
  });

  it("시기 경계: 2020-12-31은 구법 제외, 2021-01-01은 현행(과세표준 차감)으로 과세", () => {
    expect(run("2020-12-31", 800_000_000).applied).toBe(false);
    const cur = run("2021-01-01", 800_000_000);
    expect(cur.applied).toBe(true);
    expect(cur.deemedGiftValue).toBe(400_000_000 - 134_600_000);
  });
});

describe("구법 배당은 증여자 관계 필수 — ⑧·⑫ 동일 게이트", () => {
  const rows = (targetForProfit = false) => [
    { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
    { id: "r", role: "related_party", name: "을", ownershipRatioPctStr: "50", actualDividendStr: "800000000", isForProfitCorp: targetForProfit },
  ];
  const form = (giftDate: string, patch: Record<string, unknown> = {}) =>
    ({ ...INITIAL_DEEMED, type: "excess_dividend", giftDate, edShareholders: rows(), ...patch }) as DeemedFormState;
  const body = (dividendDate: string, patch: Record<string, unknown> = {}, forProfit = false) => ({
    type: "excess_dividend",
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 8e8, ...(forProfit && { isForProfitCorp: true }) },
    ],
    dividendDate,
    incomeTaxMode: "undetermined",
    ...patch,
  });

  it("⑧ 2020-12-31 관계 미선택 → 차단, 선택하면 통과", () => {
    expect(validateDeemedInput(form("2020-12-31"))).toContain("증여자와의 관계");
    expect(validateDeemedInput(form("2020-12-31", { edDonorRelationship: "lineal_ascendant_adult" }))).toBeNull();
  });
  it("⑧ 2021-01-01은 관계 미선택 허용 · 계산 대상이 영리법인이면 구법도 허용", () => {
    expect(validateDeemedInput(form("2021-01-01"))).toBeNull();
    expect(validateDeemedInput(form("2020-12-31", { edShareholders: rows(true) }))).toBeNull();
  });
  it("⑫ 같은 격자", () => {
    expect(deemedGiftInputSchema.safeParse(body("2020-12-31")).success).toBe(false);
    expect(deemedGiftInputSchema.safeParse(body("2020-12-31", { giftTaxContext: { donorRelationship: "lineal_ascendant_adult" } })).success).toBe(true);
    expect(deemedGiftInputSchema.safeParse(body("2021-01-01")).success).toBe(true);
    expect(deemedGiftInputSchema.safeParse(body("2020-12-31", {}, true)).success).toBe(true);
  });
});
