/**
 * 지특법 §73 대체취득 × 사치성 재산 — 인용 조문 anchor
 *
 * 대체취득 경로의 제외 근거는 특칙 §73②(「제1항에도 불구하고 「지방세법」 제13조제5항에 따른 과세대상을 취득하는 경우 … 취득세를 부과한다」),
 * 환매권 경로(§73③)는 §73②가 걸리지 않아 §177(감면 제외대상)이다. 환매권 경로는 성립·불성립 모두 legalBasis 첫 줄이 §73③이다.
 * 세액은 바뀌지 않는다 — 표시 인용만 고친다. 형제 감면의 §177 시점별(§93) 표기는 이 anchor의 범위 밖.
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { ACQUISITION, ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";

const LUX_HOUSING = { isLuxuryProperty: true, luxuryType: "luxury_housing" } as const;
const paid = (r: { totalTaxAfterReduction: number }) => r.totalTaxAfterReduction;

describe("§73 사치성 제외 인용", () => {
  it("(a) 2025-06-10 대체취득 + 고급주택 — 사유·legalBasis는 §73② · §177 아님 · 납부 50,500,000", () => {
    const r = replBuy(500_000_000, 500_000_000, "2025-06-10", { ...LUX_HOUSING });
    const d = r.replacementDetail!;
    expect(d.isEligible).toBe(false);
    expect(d.ineligibleReasons.join(" ")).toContain("지방세특례제한법 §73②");
    expect(d.ineligibleReasons.join(" ")).toContain(ACQUISITION.LUXURY_SURCHARGE_PROVISION);
    expect(d.ineligibleReasons.join(" ")).not.toContain("§177");
    expect(d.legalBasis).toEqual([ACQUISITION_REPLACEMENT.SECTION_73, ACQUISITION_REPLACEMENT.SECTION_73_2]);
    expect(d.legalBasis).not.toContain(ACQUISITION.REDUCTION_EXCLUDED_PROPERTY);
    expect(paid(r)).toBe(50_500_000);
  });
  it("(b) 2012-06-10 대체취득 + 고급주택 — 당시에는 §177이 없어 사유·legalBasis에 §177 없음 · 납부 50,500,000", () => {
    const r = replBuy(500_000_000, 500_000_000, "2012-06-10", {
      ...LUX_HOUSING, replacementStartDate: "2011-06-01", replacementBasisDate: "2011-12-01", replacementContractDate: "2012-02-01",
    });
    const d = r.replacementDetail!;
    expect(d.isEligible).toBe(false);
    expect(d.ineligibleReasons.join(" ")).not.toContain("§177");
    expect(d.legalBasis.join(" ")).not.toContain("§177");
    expect(paid(r)).toBe(50_500_000);
  });
  it("(c) 환매권 + 골프장 — 사유·legalBasis는 [§73③, §177] · §73②·§73① 없음 · 납부 53,600,000", () => {
    const r = replBuy(400_000_000, 0, "2025-06-10", { replacementPath: "repurchase", isLuxuryProperty: true, luxuryType: "golf_course", propertyType: "land" });
    const d = r.replacementDetail!;
    expect(d.isEligible).toBe(false);
    expect(d.ineligibleReasons.join(" ")).toContain("§177");
    expect(d.ineligibleReasons.join(" ")).not.toContain("§73②");
    expect(d.legalBasis).toEqual([ACQUISITION_REPLACEMENT.SECTION_73_3, ACQUISITION.REDUCTION_EXCLUDED_PROPERTY]);
    expect(paid(r)).toBe(53_600_000);
  });
  it("(d) 환매권 성립 — legalBasis 첫 줄이 §73③ · §73① 없음 · 감면 5,000,000 · 납부 0 그대로", () => {
    const r = replBuy(500_000_000, 0, "2025-06-10", { replacementPath: "repurchase" });
    const d = r.replacementDetail!;
    expect(d.isEligible).toBe(true);
    expect(d.legalBasis[0]).toBe(ACQUISITION_REPLACEMENT.SECTION_73_3);
    expect(d.legalBasis).not.toContain(ACQUISITION_REPLACEMENT.SECTION_73);
    expect(d.amount).toBe(5_000_000);
    expect(paid(r)).toBe(0);
  });
  it("(e) 형제 회귀 — 대체취득 성립 경로의 legalBasis는 §73①을 그대로 둔다", () => {
    const r = replBuy(500_000_000, 500_000_000, "2025-06-10", {});
    expect(r.replacementDetail!.legalBasis[0]).toBe(ACQUISITION_REPLACEMENT.SECTION_73);
  });
  it("(e2) 형제 회귀 — 부재부동산은 legalBasis [§73①, §73②, 영 §34②] 그대로 · 납부 6,500,000", () => {
    const r = replBuy(500_000_000, 500_000_000, "2025-06-10", { replacementAbsentee: "yes" });
    const d = r.replacementDetail!;
    expect(d.isEligible).toBe(false);
    expect(d.legalBasis).toEqual([ACQUISITION_REPLACEMENT.SECTION_73, ACQUISITION_REPLACEMENT.SECTION_73_2, ACQUISITION_REPLACEMENT.DECREE_34_2]);
    expect(paid(r)).toBe(6_500_000);
  });
});
