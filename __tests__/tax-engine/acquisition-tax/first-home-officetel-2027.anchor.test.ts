/**
 * 생애최초 오피스텔 anchor — 지방세특례제한법 §36의3①·1호 라목 (법률 제22178호, 2027.1.1. 시행 · 부칙 제4조)
 * (계획: docs/00-pm/2027-amendment-gap-fix.plan.md B-4)
 * 손계산(2억): 취득세 4% 8,000,000 · 지방교육세 (4%−2%)×20% = 800,000 · 농특세 2% 치환 4,000,000×10% = 400,000
 * 오피스텔은 「주택법」 주택이 아니라 서민주택 비과세가 없고 감면분 농특세 20%가 붙는다(조심 2021지2081)
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const buy = (price: number, date: string, area: number | undefined, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: price,
    balancePaymentDate: date, areaSqm: area, isFirstHome: true, isOfficetelFirstHome: true,
    isMetropolitanRegion: false, ...x,
  } as AcquisitionTaxInput);
const notes = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" / ");

describe("§36의3 오피스텔 (2027.1.1. 이후)", () => {
  it("A4-1 40㎡ 2억 2027-03-02 → 감면 3,000,000 · 합계 6,500,000", () => {
    const r = buy(200_000_000, "2027-03-02", 40);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(6_500_000);
    expect(r.steps.some((s) => s.label === "생애최초 감면 (오피스텔 300만 한도)")).toBe(true);
    expect(notes(r)).toContain("조심 2021지2081");
  });

  it("A4-2 40㎡ 5,000만 → 면제 2,000,000 · 합계 400,000", () => {
    const r = buy(50_000_000, "2027-03-02", 40);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(400_000);
  });

  it("A4-3 84㎡ 3억 → 2호 200만 · 합계 12,000,000", () => {
    const r = buy(300_000_000, "2027-03-02", 84);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(12_000_000);
  });

  it("A4-4 시행일 전날 2026-12-31 → 감면 0 · 2027.1.1. 이후 안내 · 당일 2027-01-01은 감면", () => {
    const before = buy(200_000_000, "2026-12-31", 40);
    expect(before.reductionAmount).toBe(0);
    expect(before.totalTaxAfterReduction).toBe(9_200_000);
    expect(notes(before)).toContain("2027.1.1. 이후 취득분부터");
    expect(buy(200_000_000, "2027-01-01", 40).reductionAmount).toBe(3_000_000);
  });

  it("A4-5 60㎡ 비수도권 3억 → 300만 · 3억 1원 → 200만 · 수도권 6억 → 300만 · 60.01㎡ → 200만", () => {
    expect(buy(300_000_000, "2027-03-02", 60).reductionAmount).toBe(3_000_000);
    expect(buy(300_000_001, "2027-03-02", 60).reductionAmount).toBe(2_000_000);
    expect(buy(600_000_000, "2027-03-02", 60, { isMetropolitanRegion: true }).reductionAmount).toBe(3_000_000);
    expect(buy(200_000_000, "2027-03-02", 60.01).reductionAmount).toBe(2_000_000);
  });

  it("마목·바목은 오피스텔에도 적용 — 84㎡ 3억 40세 미만 · 인구감소지역 → 300만", () => {
    expect(buy(300_000_000, "2027-03-02", 84, { isUnder40FirstHome: true }).reductionAmount).toBe(3_000_000);
    expect(buy(300_000_000, "2027-03-02", 84, { isDepopulationAreaFirstHome: true }).reductionAmount).toBe(3_000_000);
  });

  it("지분 50% 40㎡ 지분가액 1억(전체 2억) → 한도 1,500,000", () => {
    // 취득세 4,000,000 − 1,500,000 · 교육 400,000 · 농특 (2,000,000−1,500,000)×10% = 50,000 · 감면분 300,000
    const r = buy(100_000_000, "2027-03-02", 40, { acquisitionOwnershipShare: 0.5 });
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.totalTaxAfterReduction).toBe(3_250_000);
  });

  it("12억 초과 → 감면 없음 · 오피스텔 표시가 없는 건물 → 감면 없음", () => {
    expect(buy(1_200_000_001, "2027-03-02", 40).reductionAmount).toBe(0);
    expect(buy(200_000_000, "2027-03-02", 40, { isOfficetelFirstHome: false }).reductionAmount).toBe(0);
  });
});
