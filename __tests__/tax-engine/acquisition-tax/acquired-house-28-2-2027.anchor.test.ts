/**
 * 지방세법 시행령 §28의2 8호 라목·나목7)·19호 신설과 8호 단서 변경 anchor — 대통령령 제37060호(2027.1.1. 시행)
 * (계획: docs/00-pm/2027-amendment-gap-fix.plan.md B-2 · 부록 A2-1~A2-6)
 * 법인 · 비수도권 59㎡ 매매 5억(농특세 비과세) — 제외되면 1% 5,000,000 + 교육세 500,000, 아니면 12% 60,000,000.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { ACQUISITION_28_2 } from "../../../lib/tax-engine/legal-codes";

const calc = (d: string, acquiredHouseExclusion: string) =>
  calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "corporation", houseCountAfter: 1,
    isRegulatedArea: false, areaSqm: 59, isMetropolitanRegion: false, reportedPrice: 500_000_000,
    standardValue: 500_000_000, wholeHouseStandardValue: 500_000_000, contractDate: d, balancePaymentDate: d,
    acquiredHouseExclusion,
  } as AcquisitionTaxInput);
const clawback = (d: string, code: string) => calc(d, code).warnings.find((w) => w.includes("사후 요건")) ?? "";

describe("B-2 신설 코드 — 8호 라목·나목7)·19호 (2027.1.1. 이후 취득분)", () => {
  it("A2-1 8_ra 2027-06-01 → 본세 5,000,000 · 합계 5,500,000 · 사후 요건은 3년 멸실만", () => {
    const r = calc("2027-06-01", "8_ra");
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.totalTax).toBe(5_500_000);
    const c = clawback("2027-06-01", "8_ra");
    expect(c).toContain("3년이 지날 때까지 해당 주택을 멸실시키지 않음");
    expect(c).not.toContain("7년");
  });
  it("A2-2 19호(공항소음 매수청구) 2027-06-01 → 5,000,000 · 사후 요건 없음", () => {
    expect(calc("2027-06-01", "19").acquisitionTax).toBe(5_000_000);
    expect(clawback("2027-06-01", "19")).toBe("");
  });
  it("A2-6 8_na_7 2027-06-01 → 5,000,000 · 3년 멸실 · 7년 신축", () => {
    expect(calc("2027-06-01", "8_na_7").acquisitionTax).toBe(5_000_000);
    const c = clawback("2027-06-01", "8_na_7");
    expect(c).toContain("3년이 지날 때까지 멸실시키지 않거나 7년이 지날 때까지 주택을 신축하지 않음");
  });
  it("A2-3 2026-12-31 취득 → 12% · 「2027.1.1. 이후 취득분부터」 경고 / 2027-01-01 → 5,000,000", () => {
    for (const code of ["8_ra", "8_na_7", "19"]) {
      const before = calc("2026-12-31", code);
      expect(before.acquisitionTax).toBe(60_000_000);
      expect(before.warnings.some((w) => w.includes("2027.01.01. 이후 취득분부터") && w.includes(ACQUISITION_28_2.ADDENDA_37060))).toBe(true);
      expect(calc("2027-01-01", code).acquisitionTax).toBe(5_000_000);
    }
  });
});

describe("B-2 사후 요건 변경 — 부칙 §5①1호·2호", () => {
  it("A2-4 나목6) 판매 기한 7년 — 2021-04-27·2027-06-01 취득 모두", () => {
    for (const d of ["2021-04-27", "2027-06-01"]) {
      const c = clawback(d, "8_na_6");
      expect(c).toContain("7년이 지날 때까지 신축 주택을 판매");
      expect(c).not.toContain("5년");
    }
  });
  it("A2-5 가목 2027-06-01 — 3년 멸실만 · 주택건설사업 제외 안내", () => {
    const c = clawback("2027-06-01", "8_ga");
    expect(c).toContain("3년이 지날 때까지 해당 주택을 멸실시키지 않음");
    expect(c).not.toContain("7년");
  });
  it("A2-5 가목 2025-06-01 — 주택건설사업이 아니면 3년 멸실만(2호 소급), 주택건설사업이면 종전 3년·7년", () => {
    const c = clawback("2025-06-01", "8_ga");
    expect(c).toContain("주택건설사업이 아닌 공익사업: 정당한 사유 없이 취득일부터 3년이 지날 때까지 해당 주택을 멸실시키지 않음 ·");
    expect(c).toContain("주택건설사업: 정당한 사유 없이 취득일부터 3년이 지날 때까지 멸실시키지 않거나 7년");
  });
  it("가목 2023-12-31 취득은 종전에도 멸실 기한만이라 구분하지 않는다", () => {
    const c = clawback("2023-12-31", "8_ga");
    expect(c).toContain("3년이 지날 때까지 해당 주택을 멸실시키지 않음");
    expect(c).not.toContain("7년");
    expect(c).not.toContain("주택건설사업");
  });
});
