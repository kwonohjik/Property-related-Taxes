/**
 * 1원 과소 anchor — 6억 초과 9억 이하 주택 선형보간 세율(§11①8호 나목, 소수점 넷째자리 확정)에
 * 중과·특례 가감을 더한 합성 세율은 double로 정수 경계 바로 아래에 떨어진다
 * (0.0233 + 0.04 = 0.06329999…). `Math.floor(과세표준 × 세율)`은 1원 과소 — `applyRate()`로 계산한다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const base: Partial<AcquisitionTaxInput> = {
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  balancePaymentDate: "2024-06-01",
  houseCountAfter: 1,
  isRegulatedArea: false,
  areaSqm: 84,
};
const calc = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({ ...base, ...x } as AcquisitionTaxInput);
const METRO_CORP = {
  acquiredBy: "corporation",
  isMetropolitanCongestion: true,
  isWithin5YearsOfEstablishment: true,
} as const;

describe("합성 세율 × 과세표준 — 원 미만 절사가 정수 경계에서 1원 덜 자르지 않는다", () => {
  it("대도시 법인 8억 2020-03-02 (종전 §13② 괄호 2.33% + 4%) → 50,640,000", () => {
    const r = calc({ ...METRO_CORP, reportedPrice: 800_000_000, balancePaymentDate: "2020-03-02" });
    expect(r.appliedRate).toBeCloseTo(0.0633, 10);
    expect(r.acquisitionTax).toBe(50_640_000);
  });

  it("사치성 고급주택 6.4875억 (§13⑤ 1.33% + 8%) → 60,528,375", () => {
    const r = calc({ isLuxuryProperty: true, luxuryType: "luxury_housing", reportedPrice: 648_750_000 });
    expect(r.appliedRate).toBeCloseTo(0.0933, 10);
    expect(r.acquisitionTax).toBe(60_528_375);
  });

  // §13⑦ 단서가 홀로 남는 것은 §13의2가 없던 2020.8.12. 전 취득분이다 — 그 뒤 법인 주택 유상취득은
  //   §13의2③(12% + 8%p = 20%)이 함께 해당해 높은 세율(§16⑤)이 된다(`metro-corp-luxury-highest-rate.anchor.test.ts`).
  it("사치성 + 대도시 법인 6.0225억 2020-06-01 (§13⑦ 단서 1.02% + 12%) → 78,412,950", () => {
    const r = calc({ ...METRO_CORP, isLuxuryProperty: true, luxuryType: "luxury_housing", reportedPrice: 602_250_000, balancePaymentDate: "2020-06-01" });
    expect(r.appliedRate).toBeCloseTo(0.1302, 10);
    expect(r.acquisitionTax).toBe(78_412_950);
  });

  it("§15① 특례 7.5075억 (2.01% − 2%) → 75,075", () => {
    const r = calc({ specialRateType: "corp_merger", reportedPrice: 750_750_000 });
    expect(r.appliedRate).toBeCloseTo(0.0001, 10);
    expect(r.acquisitionTax).toBe(75_075);
  });

  it.each([
    [400_000_000, 25_320_000],
    [500_000_000, 31_650_000],
    [790_000_000, 50_007_000],
  ])("대도시 법인 부담부증여 8억 2020-03-02 · 채무 %s → 유상분 2.33% + 4% = %s", (enc, onerousTax) => {
    const r = calc({
      ...METRO_CORP,
      acquisitionCause: "burdened_gift",
      marketValue: 800_000_000,
      standardValue: 800_000_000,
      encumbrance: enc,
      giftorRelation: "other",
      contractDate: "2020-03-02",
    });
    expect(r.burdenedGiftBreakdown?.onerousRate).toBeCloseTo(0.0633, 10);
    expect(r.burdenedGiftBreakdown?.onerousTax).toBe(onerousTax);
  });
});
