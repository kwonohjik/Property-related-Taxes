/**
 * AF-03 — 지역 4감면(§75의5④·§33의3④·§16·§75의6)도 지방세특례제한법 §177(고급주택·고급오락장 등 감면 제외)을 따른다
 * (리뷰 docs/review/acquisition-reduction-followup-2026-12 · P-01·R-01). §16①·§75의6·§75의5④·§33의3④ 본문에 「제177조에도 불구하고」 없음.
 */
import { describe, it, expect } from "vitest";
import { built, house, pop, rural, unsold, vacant } from "./regional-housing-fixtures";

const LUX = { isLuxuryProperty: true, luxuryType: "luxury_housing" as const };

describe("AF-03 §177 — 사치성 재산은 지역 4감면 대상에서 제외", () => {
  it("인구감소지역(고성군) 10억 고급주택 2026-06-01 → 감면 0 · 납부 123,000,000", () => {
    const r = house(1_000_000_000, "2026-06-01", pop({ ...LUX, areaSqm: 350, standardValue: 950_000_000 }));
    expect(r.popDeclineDetail?.isEligible).toBe(false);
    expect(r.popDeclineDetail?.ineligibleReasons.join(" ")).toContain("지방세특례제한법 §177");
    expect(r.reductionAmount ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction ?? r.totalTax).toBe(123_000_000);
  });
  it("같은 조건 사치성 아님 → 인구감소지역 감면 성립(형제 대조)", () => {
    const r = house(1_000_000_000, "2026-06-01", pop({ areaSqm: 350 }));
    expect(r.popDeclineDetail?.isEligible).toBe(true);
  });
  it("지방 미분양 사치성 플래그 → 불성립 + §177 사유", () => {
    const r = house(600_000_000, "2026-06-01", unsold(LUX));
    expect(r.unsoldAptDetail?.isEligible).toBe(false);
    expect(r.unsoldAptDetail?.ineligibleReasons.join(" ")).toContain("지방세특례제한법 §177");
    expect(r.reductionAmount ?? 0).toBe(0);
  });
  it("§16 신축 140㎡ 고급주택 1억 → 감면 0 · 합계 11,960,000", () => {
    const r = built(100_000_000, "2026-04-01", { areaSqm: 140, isLuxuryProperty: true, ...rural() });
    expect(r.ruralHousingDetail?.isEligible).toBe(false);
    expect(r.ruralHousingDetail?.ineligibleReasons.join(" ")).toContain("지방세특례제한법 §177");
    expect(r.reductionAmount ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction ?? r.totalTax).toBe(11_960_000);
  });
  it("§75의6 빈집 철거 후 신축 고급주택 10억 → 감면 0 · 납부 119,600,000 (주택·건물 모두)", () => {
    for (const x of [{}, { propertyType: "building" as const, areaSqm: 300 }]) {
      const r = built(1_000_000_000, "2027-06-01", { areaSqm: 140, isLuxuryProperty: true, ...vacant(), ...x });
      expect(r.vacantHouseDetail?.isEligible).toBe(false);
      expect(r.vacantHouseDetail?.ineligibleReasons.join(" ")).toContain("지방세특례제한법 §177");
      expect(r.reductionAmount ?? 0).toBe(0);
      expect(r.totalTaxAfterReduction ?? r.totalTax).toBe(119_600_000);
    }
  });
});
