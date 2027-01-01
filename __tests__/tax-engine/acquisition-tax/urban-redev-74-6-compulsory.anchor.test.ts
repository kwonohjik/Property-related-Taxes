/**
 * 재개발 시행자의 협의·수용·매도청구 취득 감면(지특법 §74⑥ · 법률 제22178호 · 부칙 제12조)
 * 2027년 100% · 2028년 75% · 2029년 50% — 2026.8.13. 이후 관리처분계획 인가 사업 · 2027.1.1. 이후 취득. 감면분 농특세는 서민주택이 아니면 20%(영 §4④에 ⑥ 없음).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const common = {
  acquisitionCause: "purchase", acquiredBy: "corporation", houseCountAfter: 1, isRegulatedArea: false, isUrbanRedevReduction: true,
  urbanRedevProject: "redevelopment", urbanRedevClause: "developer_compulsory", urbanRedevPlanApprovalDate: "2025-05-01",
  urbanRedevMgmtPlanDate: "2026-09-01",
} as const;

/** 토지 5억 협의 취득 — 산출세액 20,000,000 · 교육세 2,000,000 · 농특 1,000,000 · 합계 23,000,000 */
const land = (date: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({ ...common, propertyType: "land", reportedPrice: 500_000_000, balancePaymentDate: date, registrationDate: date, ...x } as AcquisitionTaxInput);

describe("§74⑥ 연도별 감면율", () => {
  it("A6-1 2027 — 100% → §177의2 85% 17,000,000 · 감면분 농특 20% · 합계 6,850,000", () => {
    const r = land("2027-03-02");
    expect(r.reductionAmount).toBe(17_000_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(3_400_000);
    expect(r.totalTaxAfterReduction).toBe(6_850_000);
    expect(r.urbanRedevDetail?.minTaxApplied).toBe(true);
    expect(r.urbanRedevDetail?.legalBasis.join(" ")).toContain("§74⑥");
    expect(r.warnings.join(" ")).toContain("2년 이내에 착공");
    expect(r.warnings.join(" ")).not.toContain("5년 이내에 지방세법 §13⑤");
  });
  it("A6-2 2028 — 75% 15,000,000 · 합계 8,750,000", () => {
    const r = land("2028-03-02");
    expect(r.reductionAmount).toBe(15_000_000);
    expect(r.totalTaxAfterReduction).toBe(8_750_000);
  });
  it("A6-3 2029 — 50% 10,000,000 · 합계 13,500,000", () => {
    const r = land("2029-03-02");
    expect(r.reductionAmount).toBe(10_000_000);
    expect(r.totalTaxAfterReduction).toBe(13_500_000);
  });
  it("A6-6 경계 — 취득일별 감면액", () => {
    const at = (d: string) => land(d).reductionAmount;
    expect(at("2026-12-31")).toBe(10_000_000); // ⑤1호 50%
    expect(at("2027-01-01")).toBe(17_000_000);
    expect(at("2027-12-31")).toBe(17_000_000);
    expect(at("2028-01-01")).toBe(15_000_000);
    expect(at("2028-12-31")).toBe(15_000_000);
    expect(at("2029-01-01")).toBe(10_000_000);
    expect(at("2029-12-31")).toBe(10_000_000);
    expect(at("2030-01-01")).toBe(0);
  });
  it("A6-4 84㎡ 주택 5억 협의 취득 · 중과 제외 8호 나목 — 85% 4,250,000 · 감면분 농특 비과세 · 합계 825,000", () => {
    const r = calcAcquisitionTax({
      ...common, propertyType: "housing", areaSqm: 84, isMetropolitanRegion: true, reportedPrice: 500_000_000,
      balancePaymentDate: "2027-03-02", registrationDate: "2027-03-02", acquiredHouseExclusion: "8_na_1to4",
    } as AcquisitionTaxInput);
    expect(r.reductionAmount).toBe(4_250_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(825_000);
  });
});

describe("§74⑥ 적용 밖 — ⑤1호 판정 + 사유 안내", () => {
  it("A6-5 관리처분 인가 2026-08-12 → ⑤1호 50% · 합계 11,500,000 / 2026-08-13은 ⑥", () => {
    const r = land("2027-03-02", { urbanRedevMgmtPlanDate: "2026-08-12" });
    expect(r.reductionAmount).toBe(10_000_000);
    expect(r.totalTaxAfterReduction).toBe(11_500_000);
    expect(r.warnings.join(" ")).toContain("2026.8.13.");
    expect(land("2027-03-02", { urbanRedevMgmtPlanDate: "2026-08-13" }).reductionAmount).toBe(17_000_000);
  });
  it("관리처분 인가 2026-08-12 · 2029 취득 → ⑤ 기한 경과", () => {
    const r = land("2029-03-02", { urbanRedevMgmtPlanDate: "2026-08-12" });
    expect(r.reductionAmount).toBe(0);
    expect(r.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("2028.12.31.");
  });
  it("관리처분 인가일 미입력(2027 이후 취득) → 입력 필요", () => {
    for (const d of ["2027-03-02", "2029-03-02"]) {
      const r = land(d, { urbanRedevMgmtPlanDate: undefined });
      expect(r.reductionAmount, d).toBe(0);
      expect(r.urbanRedevDetail?.ineligibleReasons.join(" "), d).toContain("관리처분계획 인가일을 입력");
    }
  });
  it("V-3 2020.1.1. 전 사업시행계획 인가 — 계산은 대지조성 호와 같고 겹침 확인 필요만 고지", () => {
    for (const urbanRedevOldScopeType of [true, false]) {
      const x = { urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType } as const;
      const a = land("2027-03-02", x);
      const b = land("2027-03-02", { ...x, urbanRedevClause: "developer_site" });
      expect(a.reductionAmount).toBe(b.reductionAmount);
      expect(a.totalTaxAfterReduction).toBe(b.totalTaxAfterReduction);
      expect(a.warnings.join(" ")).toContain("부칙 제17조");
      expect(a.warnings.join(" ")).toContain("확인 필요");
    }
  });
  it("주거환경개선사업에는 ⑥이 없다", () => {
    const r = land("2027-03-02", { urbanRedevProject: "housing_improvement" });
    expect(r.reductionAmount).toBe(0);
    expect(r.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("재개발사업의 시행자");
  });
  it("산출세액 200만원 이하 — 2027 면제 유지 · 합산 미입력이면 입력 필요", () => {
    const small = (prior: number | undefined) => land("2027-03-02", { reportedPrice: 50_000_000, minTaxSameOwnerPriorTax: prior });
    expect(small(0).reductionAmount).toBe(2_000_000);
    expect(small(1).reductionAmount).toBe(1_700_000);
    expect(small(undefined).reductionAmount).toBe(0);
  });
});
