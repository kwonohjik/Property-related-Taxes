/**
 * 창업중소기업 감면(지특법 §58의3) 2027 개정 anchor — 법률 제22178호(2026.12.31.) · 부칙 제9조 · §177의2①
 * 창업 기한 2029.12.31. · 창업지·취득지 「수도권 외(수도권 내 인구감소지역 포함)」 · 취득지 인구감소지역 면제(①1호 단서, 창업중소기업만)
 */
import { describe, it, expect } from "vitest";
import { built, bought, su, SGG } from "./business-fixtures";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

/** 법인 건물 매매 10억 · 취득일(잔금일) 지정 — 산출세액 40,000,000 · 합계 46,000,000 */
const buy = (date: string, x: Partial<AcquisitionTaxInput>) =>
  bought("building", 1_000_000_000, { ...su(x), balancePaymentDate: date, registrationDate: date });

const NEW = { startupDate: "2027-01-04" } as const;
const OLD = { startupDate: "2022-03-01" } as const;

describe("§58의3① 2027 — 창업 기한·지역", () => {
  it("A5-1 강릉 창업 2027-01-04 · 강릉 취득 → 75% 30,000,000 · 합계 11,500,000", () => {
    const r = buy("2027-06-01", NEW);
    expect(r.reductionAmount).toBe(30_000_000);
    expect(r.totalTaxAfterReduction).toBe(11_500_000);
  });
  it("A5-3 2027 전 비수도권 창업 · 수원 취득 2027-02-01 → 감면 없음 46,000,000(부칙 §9①) · 2026-12-31 취득은 75%", () => {
    const r = buy("2027-02-01", { ...OLD, startupPropertyRegionCode: SGG.capital });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(46_000_000);
    expect(r.startupDetail?.ineligibleReasons.join(" ")).toContain("수도권 외의 지역에서 취득");
    expect(buy("2026-12-31", { ...OLD, startupPropertyRegionCode: SGG.capital }).reductionAmount).toBe(30_000_000);
    expect(buy("2027-01-01", { ...OLD, startupPropertyRegionCode: SGG.capital }).reductionAmount).toBe(0);
  });
  it("A5-4 과밀억제권역 밖 수도권 2026-12-31 창업 → 종전 규정(취득지 제한 없음) 75%", () => {
    const r = buy("2027-06-01", { startupDate: "2026-12-31", startupFoundedRegionCode: SGG.capital, startupPropertyRegionCode: SGG.capital });
    expect(r.reductionAmount).toBe(30_000_000);
    expect(r.totalTaxAfterReduction).toBe(11_500_000);
  });
  it("A5-5 수도권(인구감소지역 아님) 2027-01-04 창업 → 불성립(수도권 창업) · 연천(수도권 인구감소지역) 창업은 성립", () => {
    const r = buy("2027-06-01", { ...NEW, startupFoundedRegionCode: SGG.capital });
    expect(r.reductionAmount).toBe(0);
    expect(r.startupDetail?.ineligibleReasons.join(" ")).toContain("수도권 외의 지역에서 창업");
    expect(buy("2027-06-01", { ...NEW, startupFoundedRegionCode: SGG.capitalDecline }).reductionAmount).toBe(30_000_000);
  });
  it("A5-7 창업일 2029-12-31 성립 · 2030-01-01 기한 경과", () => {
    expect(buy("2030-01-15", { startupDate: "2029-12-31" }).startupDetail?.isEligible).toBe(true);
    const late = buy("2030-01-15", { startupDate: "2030-01-01" });
    expect(late.startupDetail?.isEligible).toBe(false);
    expect(late.startupDetail?.ineligibleReasons.join(" ")).toContain("2029.12.31.");
  });
  it("A5-6 창업벤처 2027-01-04 창업 → 75% (지역 요건·면제 없음 — 인구감소지역 취득도 75%)", () => {
    const venture = { ...NEW, startupKind: "startup_venture", ventureConfirmDate: "2027-02-01", startupVentureQualified: true, startupFoundedRegionCode: undefined, startupPropertyRegionCode: undefined } as const;
    expect(buy("2027-06-01", venture).totalTaxAfterReduction).toBe(11_500_000);
    expect(buy("2027-06-01", { ...venture, startupPropertyRegionCode: SGG.nonCapitalDecline }).reductionAmount).toBe(30_000_000);
  });
  it("지역 미입력 → 불성립 「입력 필요」(2027 이후 취득만)", () => {
    for (const k of ["startupFoundedRegionCode", "startupPropertyRegionCode"] as const) {
      const r = buy("2027-06-01", { ...NEW, [k]: undefined });
      expect(r.startupDetail?.ineligibleReasons.join(" "), k).toContain("입력 필요");
      expect(buy("2026-12-31", { ...OLD, [k]: undefined }).reductionAmount, k).toBe(30_000_000);
    }
  });
});

describe("§58의3①1호 단서 — 인구감소지역 취득 면제 · §177의2", () => {
  const decline = { startupPropertyRegionCode: SGG.nonCapitalDecline };
  it("A5-2 2022 창업 · 삼척 취득 2027-02-01 → 85% 34,000,000 · 합계 6,900,000", () => {
    const r = buy("2027-02-01", { ...OLD, ...decline });
    expect(r.reductionAmount).toBe(34_000_000);
    expect(r.localEducationTaxReduction).toBe(3_400_000);
    expect(r.totalTaxAfterReduction).toBe(6_900_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.startupDetail?.legalBasis.join(" ")).toContain("§177의2①");
    // 2026-12-31 취득은 단서 시행 전 — 75%
    expect(buy("2026-12-31", { ...OLD, ...decline }).reductionAmount).toBe(30_000_000);
    expect(buy("2027-01-01", { ...OLD, ...decline }).reductionAmount).toBe(34_000_000);
  });
  it("A5-8 과밀억제권역 밖 수도권 2026-12-31 창업 · 삼척 취득 → 면제(85%) + 확인 필요 고지(Q-3)", () => {
    const r = buy("2027-06-01", { startupDate: "2026-12-31", startupFoundedRegionCode: SGG.capital, ...decline });
    expect(r.totalTaxAfterReduction).toBe(6_900_000);
    expect(r.startupDetail?.warnings.join(" ")).toContain("확인 필요");
    expect(r.startupDetail?.warnings.join(" ")).toContain("부칙 제9조②");
  });
  it("광역시 자치구 인구감소지역(부산 서구)도 지특법 §2①5의2 인구감소지역 — 면제", () => {
    expect(buy("2027-02-01", { ...OLD, startupPropertyRegionCode: "26140" }).reductionAmount).toBe(34_000_000);
  });
  it("산출세액 200만원 이하 → 면제 유지(합산 0) · 합산 초과면 85% · 합산 미입력이면 입력 필요", () => {
    const small = (prior: number | undefined) =>
      bought("building", 50_000_000, { ...su({ ...OLD, ...decline }), balancePaymentDate: "2027-02-01", registrationDate: "2027-02-01", minTaxSameOwnerPriorTax: prior });
    // 산출세액 2,000,000(≤200만)
    expect(small(0).reductionAmount).toBe(2_000_000);
    expect(small(1).reductionAmount).toBe(1_700_000);
    expect(small(undefined).reductionAmount).toBe(0);
    expect(small(undefined).startupDetail?.ineligibleReasons.join(" ")).toContain("입력 필요");
  });
  it("신축 10억(원시취득 2.8%) 2027 인구감소지역 → 28,000,000 × 85% = 23,800,000", () => {
    const r = built(1_000_000_000, { ...su({ ...OLD, ...decline }), usageApprovalDate: "2027-02-01" });
    expect(r.reductionAmount).toBe(23_800_000);
  });
});
