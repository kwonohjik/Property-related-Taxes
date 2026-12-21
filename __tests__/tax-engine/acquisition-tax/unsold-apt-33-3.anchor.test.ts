/**
 * 지방 준공 후 미분양 아파트 감면(지특법 §33의3④⑤) anchor — 계획 §8 U-1~U-6
 * 취득세 25% 경감 · 조례 추가 합산 한도 없음 · 감면분 농특세는 85㎡ 이하라 비과세 · 교육세 Q-3 (a)
 */
import { describe, it, expect } from "vitest";
import { house, unsold, SGG } from "./regional-housing-fixtures";

describe("§33의3④ — 금액 (U-1·U-2·U-6)", () => {
  it("U-1 분양 4억 84㎡ 비수도권 · 2026-06-01 → 취득세 1,000,000 · 교육세 100,000 → 3,300,000", () => {
    const r = house(400_000_000, "2026-06-01", unsold());
    expect(r.totalTax).toBe(4_400_000);
    expect(r.reductionType).toBe("unsold_apt");
    expect(r.reductionAmount).toBe(1_000_000);
    expect(r.localEducationTaxReduction).toBe(100_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(3_300_000);
  });
  it("U-2 6억(1%) 정확히 → 1,500,000 · 150,000 → 4,950,000", () => {
    const r = house(600_000_000, "2026-06-01", unsold());
    expect(r.totalTax).toBe(6_600_000);
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.totalTaxAfterReduction).toBe(4_950_000);
    expect(house(600_001_000, "2026-06-01", unsold()).unsoldAptDetail?.isEligible).toBe(false);
  });
  it("U-6 U-1 + 조례 25% → 2,000,000 · 200,000 → 2,200,000 (⑤ 합산 한도 없음)", () => {
    const r = house(400_000_000, "2026-06-01", unsold({ unsoldAptOrdinanceRate: 0.25 }));
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.localEducationTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(2_200_000);
    expect(r.unsoldAptDetail?.capApplied).toBe(false);
  });
});

describe("§33의3④ — 요건·시점 (U-3~U-5)", () => {
  it("U-3 전용 85㎡ 성립 / 85.01㎡ 불성립 / 면적 미입력은 입력 필요", () => {
    expect(house(400_000_000, "2026-06-01", unsold({ areaSqm: 85 })).reductionAmount).toBe(1_000_000);
    expect(house(400_000_000, "2026-06-01", unsold({ areaSqm: 85.01 })).unsoldAptDetail?.isEligible).toBe(false);
    const none = house(400_000_000, "2026-06-01", unsold({ areaSqm: undefined }));
    expect(none.unsoldAptDetail?.ineligibleReasons.join(" ")).toContain("전용면적");
  });
  it("U-4 취득일 2025-12-30 불성립 / 2025-12-31 성립 / 2026-12-31 성립 / 2027-01-01 불성립", () => {
    const ok = (d: string) => house(400_000_000, d, unsold()).unsoldAptDetail?.isEligible;
    expect([ok("2025-12-30"), ok("2025-12-31"), ok("2026-12-31"), ok("2027-01-01")]).toEqual([false, true, true, false]);
  });
  it("U-5 수도권 · 법인 불성립 / 확인 토글 하나라도 꺼지면 불성립", () => {
    expect(house(400_000_000, "2026-06-01", unsold({ regionCode: SGG.capital })).unsoldAptDetail?.isEligible).toBe(false);
    expect(house(400_000_000, "2026-06-01", unsold({ acquiredBy: "corporation" })).unsoldAptDetail?.isEligible).toBe(false);
    expect(house(400_000_000, "2026-06-01", unsold({ unsoldAptOccupiedUnderYear: false })).unsoldAptDetail?.isEligible).toBe(false);
    expect(house(400_000_000, "2026-06-01", unsold({ unsoldAptFirstFromBuilder: undefined })).unsoldAptDetail?.ineligibleReasons.join(" ")).toContain("확인 필요");
  });
});
