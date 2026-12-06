/**
 * 신탁수익권 §61①2호나 — 첫 수익 지급일(n의 기점) anchor.
 * KoreanLaw 상증령 §61①2호나 본문(2026-12-06): n = 평가기준일부터 수익시기까지의 연수.
 * 1년 미만 버림: 국세청 재삼46014-3077(1997.12.31.) 「1년미만의 기간은 경과연수에 포함되지 아니」 —
 *   현행 §62 유기정기금 경과연수 질의에도 같은 회신을 참고로 제시(서면-2019-상속증여-0012, 상속증여세과-247, 2019.3.20.).
 * 교재 p.557 사례(평가기준일=첫 지급일 2026.1.3., 만기 2028.1.3., 3회) 수익권 197,183,628.
 */
import { describe, it, expect } from "vitest";
import { evaluateTrustBenefit } from "@/lib/tax-engine/property-valuation";
import { injectTrustBenefitRemainingYears } from "@/lib/calc/estate-item-valuation";
import { trustScheduleIssue } from "@/lib/calc/estate-item-trust-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

// 원본 8억·수익률 10%·원천징수 15.4% → 세후 연수익 67,680,000
function income(over: Partial<EstateItem>): EstateItem {
  return {
    id: "t1",
    category: "trust_benefit",
    name: "신탁수익권",
    trustAssets: [{ kind: "simple", value: 800_000_000 }],
    trustBeneficiaryType: "diff_income",
    trustYieldRateNumer: 10,
    trustYieldRateDenom: 100,
    trustWithholdingRateNumer: 154,
    trustWithholdingRateDenom: 1000,
    ...over,
  } as EstateItem;
}

const value = (item: EstateItem, v: string) =>
  evaluateTrustBenefit(injectTrustBenefitRemainingYears(item, v)).valuatedAmount;

describe("§61①2호나 첫 수익 지급일 — 할인 기점", () => {
  it("TFI-1 교재 p.557: 평가기준일=첫 지급일, 만기일 포함 3회 → 197,183,628 (n=0,1,2)", () => {
    const item = income({ trustFirstIncomeDate: "2026-01-03", trustIncomeMaturityDate: "2028-01-03" });
    const injected = injectTrustBenefitRemainingYears(item, "2026-01-03");
    expect(injected.trustRemainingYears).toBe(3);
    expect(injected.trustFirstIncomeYears).toBe(0);
    expect(value(item, "2026-01-03")).toBe(197_183_628);
  });

  it("TFI-2 첫 지급일이 1년 뒤 → n=1,2,3 → 191,440,415 (65,708,737+63,794,891+61,936,787)", () => {
    const item = income({ trustFirstIncomeDate: "2027-01-03", trustIncomeMaturityDate: "2029-01-03" });
    expect(value(item, "2026-01-03")).toBe(191_440_415);
  });

  it("TFI-3 1년 미만은 버림 — 평가기준일 2026.3.1.·첫 지급 2027.1.3.(10개월) → n=0부터", () => {
    const item = income({ trustFirstIncomeDate: "2027-01-03", trustIncomeMaturityDate: "2029-01-03" });
    expect(injectTrustBenefitRemainingYears(item, "2026-03-01").trustFirstIncomeYears).toBe(0);
    expect(value(item, "2026-03-01")).toBe(197_183_628);
  });

  it("TFI-4 원본권 = 신탁재산 − 수익권(n=1부터) = 608,559,585", () => {
    const item = income({
      trustBeneficiaryType: "diff_principal",
      trustFirstIncomeDate: "2027-01-03",
      trustIncomeMaturityDate: "2029-01-03",
    });
    expect(value(item, "2026-01-03")).toBe(800_000_000 - 191_440_415);
  });

  it("TFI-5 수익시기 미정(무기)은 첫 지급일을 쓰지 않는다 — 20회 n=0부터", () => {
    const item = income({ trustAnnuityType: "perpetual", trustFirstIncomeDate: "2027-01-03" });
    const injected = injectTrustBenefitRemainingYears(item, "2026-01-03");
    expect(injected.trustRemainingYears).toBe(20);
    expect(injected.trustFirstIncomeYears).toBeUndefined();
  });
});

describe("§61①2호나 첫 수익 지급일 — ⑧·⑫ 공용 술어", () => {
  const V = "2026-01-03";
  const issue = (item: EstateItem) => trustScheduleIssue(item) ?? trustDateIssue(item, V);
  it("V-1 수익권·유기에서 미입력 → 차단", () => {
    expect(issue(income({ trustIncomeMaturityDate: "2028-01-03" }))?.field).toBe("trustFirstIncomeDate");
  });
  it("V-2 평가기준일보다 빠름 → 차단", () => {
    expect(issue(income({ trustFirstIncomeDate: "2025-12-31", trustIncomeMaturityDate: "2028-01-03" }))?.message).toMatch(/평가기준일/);
  });
  it("V-3 만기일보다 늦음 → 차단", () => {
    expect(issue(income({ trustFirstIncomeDate: "2029-01-03", trustIncomeMaturityDate: "2028-01-03" }))?.message).toMatch(/만기일/);
  });
  it("V-4 동일수익자·수익시기 미정(무기)은 묻지 않는다", () => {
    expect(issue(income({ trustBeneficiaryType: "same" }))).toBeUndefined();
    expect(issue(income({ trustAnnuityType: "perpetual" }))).toBeUndefined();
  });
  it("V-5 정상 입력 → 통과", () => {
    expect(issue(income({ trustFirstIncomeDate: V, trustIncomeMaturityDate: "2028-01-03" }))).toBeUndefined();
  });
  it("⑫ estateItemSchema가 첫 지급일·합성 연수를 벗겨내지 않는다", () => {
    const parsed = estateItemSchema.parse({
      ...income({ trustFirstIncomeDate: "2027-01-03", trustIncomeMaturityDate: "2029-01-03" }),
      trustRemainingYears: 3,
      trustFirstIncomeYears: 1,
      trustValuationDate: "2026-01-03",
    }) as Record<string, unknown>;
    expect(parsed.trustFirstIncomeDate).toBe("2027-01-03");
    expect(parsed.trustFirstIncomeYears).toBe(1);
    expect(parsed.trustValuationDate).toBe("2026-01-03");
  });
});
