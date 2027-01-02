/**
 * 생애최초 40세 미만 300만원 한도 anchor — 지방세특례제한법 §36의3①1호 바목 (법률 제22178호, 2027.1.1. 시행 · 부칙 제4조)
 * (계획: docs/00-pm/2027-amendment-gap-fix.plan.md B-3)
 * 손계산: 취득세 = 취득가액 × 1% (6억 이하 1주택), 지방교육세 = 취득세의 1/10, 84㎡ 이하 농특세 0.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const buy = (price: number, date: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: price,
    balancePaymentDate: date, houseCountAfter: 1, isRegulatedArea: false, areaSqm: 84, isFirstHome: true,
    isMetropolitanRegion: false, ...x,
  } as AcquisitionTaxInput);
const u40 = { isUnder40FirstHome: true } as Partial<AcquisitionTaxInput>;
const notes = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" / ");
const UNDER40_LABEL = "생애최초 감면 (40세 미만 300만 한도)";

describe("§36의3①1호 바목 — 40세 미만 300만원", () => {
  it("A3-1 비수도권 59㎡ 2.8억 2027-03-02 → 산출 2,800,000 면제 · 합계 0", () => {
    const r = buy(280_000_000, "2027-03-02", { ...u40, areaSqm: 59 });
    expect(r.reductionAmount).toBe(2_800_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });

  it("A3-2 수도권 84㎡ 4억 2027-01-01(시행일) → 감면 3,000,000 · 합계 1,400,000", () => {
    const r = buy(400_000_000, "2027-01-01", { ...u40, isMetropolitanRegion: true });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(1_400_000);
    expect(r.steps.some((s) => s.label === UNDER40_LABEL)).toBe(true);
    expect(notes(r)).toContain("§36의3①1호 바목");
  });

  it("A3-3 같은 입력 2026-12-31(시행일 전날) → 합계 2,400,000 · 2027.1.1. 이후 안내", () => {
    const r = buy(400_000_000, "2026-12-31", { ...u40, isMetropolitanRegion: true });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_400_000);
    expect(notes(r)).toContain("2027.1.1. 이후");
  });

  it("A3-4 조정대상지역 3주택 5억 2027-03-02 → §13의2 배제 · 감면 3,000,000 · 합계 2,500,000", () => {
    const r = buy(500_000_000, "2027-03-02", { ...u40, houseCountAfter: 3, isRegulatedArea: true });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_500_000);
  });

  it("A3-5 지분 50% · 지분가액 2억 → 한도 1,500,000 · 합계 700,000", () => {
    const r = buy(200_000_000, "2027-03-02", { ...u40, acquisitionOwnershipShare: 0.5 });
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.totalTaxAfterReduction).toBe(700_000);
    expect(notes(r)).toContain("확인 필요");
  });

  it("A3-6 40세 이상 · 인구감소지역 3.5억 2027-03-02 → 300만 · 850,000 · 근거 마목", () => {
    const r = buy(350_000_000, "2027-03-02", {
      isDepopulationAreaFirstHome: true, isSmallHouseFirstHome: true, areaSqm: 84,
    } as Partial<AcquisitionTaxInput>);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(850_000);
    expect(notes(r)).toContain("§36의3①1호 마목");
    expect(notes(r)).not.toContain("§36의3①1호 라목");
  });

  it("A3-6 전날 — 2026-12-31 인구감소지역은 라목 표기", () => {
    const r = buy(350_000_000, "2026-12-31", {
      isDepopulationAreaFirstHome: true, isSmallHouseFirstHome: true, areaSqm: 84,
    } as Partial<AcquisitionTaxInput>);
    expect(r.totalTaxAfterReduction).toBe(850_000);
    expect(notes(r)).toContain("§36의3①1호 라목");
  });

  it("40세 미만을 켜지 않으면 2027년도 200만원", () => {
    expect(buy(400_000_000, "2027-03-02").reductionAmount).toBe(2_000_000);
  });
});
