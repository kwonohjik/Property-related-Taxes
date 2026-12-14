/**
 * 대도시 법인(§13②) + 고급주택(§13⑤) — §13⑦ 단서와 §13의2③이 함께 해당하면 높은 세율(§16⑤)
 *
 * - §13⑦ 단서: §13②와 §13⑤가 동시 적용되는 §11①8호 주택 → 「해당 세율」 + 중과기준세율×600%(12%p).
 * - §13의2③: §13의2①(법인 주택 유상취득 12%)·②(조정 3억↑ 증여 12%)와 §13⑤가 동시 적용 → 그 세율 + 8%p = 20%.
 * - §16⑤: 같은 취득물건에 둘 이상의 세율이 해당되면 그중 높은 세율.
 *
 * 종전 엔진은 §13⑦을 먼저 골라 대도시 법인 고급주택 10억이 15%(1.5억) — 비대도시 법인(§13의2③ 20%, 2억)보다
 * 낮은 역전이었다(2020.8.12. 개정으로 §13② 주택 세율이 §13의2①1호로 바뀌었는데 §13⑦ 단서는 그대로).
 * §13의2가 없던 2020.8.12. 전 취득분은 §13⑦ 단서 그대로다. §13⑦ 단서는 §11①8호(유상거래) 주택만이라
 * §13의2②가 해당하지 않는 비조정 증여는 §13⑦ 본문(3.5%×3 + 4%p = 14.5%)이다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const BASE: Partial<AcquisitionTaxInput> = {
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "corporation",
  reportedPrice: 1_000_000_000,
  houseCountAfter: 1,
  isRegulatedArea: false,
  isLuxuryProperty: true,
  luxuryType: "luxury_housing",
  balancePaymentDate: "2026-11-01",
};
const calc = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({ ...BASE, ...x } as AcquisitionTaxInput);

describe("대도시 법인 고급주택 — §13⑦ vs §13의2③ 높은 세율(§16⑤)", () => {
  it("대도시 법인 고급주택 매매 10억 → 20% = 200,000,000 · 부가세도 비대도시 법인과 같다", () => {
    const metro = calc({ isCorpMetroSurcharge: true });
    const nonMetro = calc({});
    expect(metro.appliedRate).toBe(0.2);
    expect(metro.acquisitionTax).toBe(200_000_000);
    expect(metro.localEducationTax).toBe(4_000_000);
    expect(metro.ruralSpecialTax).toBe(18_000_000);
    expect(metro.legalBasis).toContain(ACQUISITION.RATE_APPLICATION_HIGHEST);
    // 역전 해소 — 대도시가 비대도시보다 낮지 않다(같은 §13의2③ 세율)
    expect(nonMetro.acquisitionTax).toBe(200_000_000);
    expect(metro.localEducationTax).toBe(nonMetro.localEducationTax);
    expect(metro.ruralSpecialTax).toBe(nonMetro.ruralSpecialTax);
  });

  it("대도시 법인 고급주택 매매 5억(§13⑦ 단서였다면 1% + 12%p = 13%) → 20% = 100,000,000", () => {
    const r = calc({ isCorpMetroSurcharge: true, reportedPrice: 500_000_000 });
    expect(r.appliedRate).toBe(0.2);
    expect(r.acquisitionTax).toBe(100_000_000);
  });

  it("대도시 법인 조정지역 고급주택 증여 10억(§13의2② 12%) → 20% = 200,000,000", () => {
    const r = calc({
      isCorpMetroSurcharge: true,
      acquisitionCause: "gift",
      reportedPrice: 0,
      standardValue: 1_000_000_000,
      isRegulatedArea: true,
      giftRelation: "other",
    });
    expect(r.appliedRate).toBe(0.2);
    expect(r.acquisitionTax).toBe(200_000_000);
  });

  it("대도시 법인 비조정 고급주택 증여 10억 — §13의2② 미해당 · §11①8호 아님 → §13⑦ 본문 3.5%×3 + 4%p = 14.5%", () => {
    const r = calc({
      isCorpMetroSurcharge: true,
      acquisitionCause: "gift",
      reportedPrice: 0,
      standardValue: 1_000_000_000,
      giftRelation: "other",
    });
    expect(r.appliedRate).toBeCloseTo(0.145, 10);
    expect(r.acquisitionTax).toBe(145_000_000);
    // §13⑦ 본문 → §151①1가: 본문액 (3.5% − 2%) × 10억 × 20% = 3,000,000 × 300% = 9,000,000
    expect(r.localEducationTax).toBe(9_000_000);
    expect(r.legalBasis).not.toContain(ACQUISITION.RATE_APPLICATION_HIGHEST);
  });

  it("2020.8.12. 전 취득(§13의2 없음) — §13⑦ 단서 3% + 12%p = 15% 유지", () => {
    const r = calc({ isCorpMetroSurcharge: true, balancePaymentDate: "2020-06-01" });
    expect(r.appliedRate).toBe(0.15);
    expect(r.acquisitionTax).toBe(150_000_000);
  });

  it("대도시 법인 사치성 토지 — §13의2는 주택만 → §13⑦ 본문 4%×3 + 4%p = 16% 유지", () => {
    const r = calc({ isCorpMetroSurcharge: true, propertyType: "land", houseCountAfter: 0 });
    expect(r.appliedRate).toBe(0.16);
    expect(r.acquisitionTax).toBe(160_000_000);
  });
});
