/**
 * anchor: 취득세 형제 리뷰 2026-12-07 — AQ-1 · AQ-2
 *
 * AQ-1 자경농지(지방세특례제한법 §6) 면적 한도 초과 — 본세 감면은 한도 면적 비율로 줄이는데(지특령 §3②3호 「초과부분만을
 *      경감대상에서 제외」) 지방교육세 감면(지방세법 §151①1호 다목1))은 전체 × 50%였다. 같은 비율을 교육세에도 적용한다.
 * AQ-2 지방교육세 본문 경로(사치성·§15① 특례)의 표준세율 본세를 `Math.floor(taxBase × 선형보간 세율)`로 구해 1원 과소였다
 *      (1b960fcf3 «1원 과소 — applyRate»의 형제 경로). 기대값은 BigInt로 독립 산출한다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const farmland = (farmlandArea: number) =>
  calcAcquisitionTax({
    propertyType: "land_farmland",
    acquiredBy: "individual",
    acquisitionCause: "purchase",
    reportedPrice: 300_000_000,
    balancePaymentDate: "2024-03-01",
    isSelfCultivatedFarmer: true,
    farmlandOutsideUrbanArea: true,
    nonFarmIncomeBelowLimit: true,
    existingFarmlandArea: 0,
    farmingYears: 5,
    farmlandArea,
    farmlandLocationDistance: 10,
    residesInSameOrAdjacentJurisdiction: true,
  } as unknown as AcquisitionTaxInput);

describe("AQ-1 자경농지 면적 한도 초과 — 지방교육세 감면도 경감대상 비율만", () => {
  it("60,000㎡(한도 30,000㎡) — 본세 감면 2,250,000 · 교육세 감면 150,000 · 납부 7,200,000", () => {
    const r = farmland(60_000);
    expect(r.acquisitionTax).toBe(9_000_000);
    expect(r.localEducationTax).toBe(600_000);
    expect(r.reductionAmount).toBe(2_250_000);
    expect(r.localEducationTaxReduction).toBe(150_000); // 600,000 × 30,000/60,000 × 50%
    expect(r.totalTaxAfterReduction).toBe(7_200_000);
  });

  it("계산 과정 문구 — 본세·교육세 모두 경감대상 비율을 말한다", () => {
    const steps = farmland(60_000).steps.map((s) => `${s.label}: ${s.formula}`);
    expect(steps.find((s) => s.startsWith("자경농지 감면"))).toContain("경감대상(30,000㎡를 취득 면적 60,000㎡로 나눈 비율)");
    expect(steps.find((s) => s.startsWith("지방교육세 감면"))).toContain("경감대상(30,000㎡를 취득 면적 60,000㎡로 나눈 비율) 300,000 × 취득세 감면율 50% = 150,000");
  });

  it("짝 — 한도 이내(20,000㎡)는 종전대로 교육세 전체 × 50%", () => {
    const r = farmland(20_000);
    expect(r.reductionAmount).toBe(4_500_000);
    expect(r.localEducationTaxReduction).toBe(300_000);
    expect(r.totalTaxAfterReduction).toBe(4_800_000);
    expect(r.steps.find((s) => s.label === "지방교육세 감면")?.formula).toBe("지방교육세 600,000 × 취득세 감면율 50% = 300,000");
  });
});

/** 선형보간 세율(소수 넷째 자리 반올림) × 과세표준 — BigInt 독립 산출 */
function linearStandardTax(value: number): bigint {
  const v = BigInt(value);
  const rate4 = ((v * 2n - 900_000_000n) * 10_000n + 15_000_000_000n) / 30_000_000_000n;
  return (v * rate4) / 10_000n;
}

const housing = (o: Partial<AcquisitionTaxInput> & Record<string, unknown>) =>
  calcAcquisitionTax({ propertyType: "housing", acquiredBy: "individual", houseCountAfter: 1, acquisitionCause: "purchase", ...o } as AcquisitionTaxInput);

describe("AQ-2 지방교육세 본문 경로 — 선형보간 표준세율 본세 1원 과소", () => {
  it("환매(§15①1호) 623,250,000원 — 722,970 (종전 722,969)", () => {
    const r = housing({ reportedPrice: 623_250_000, balancePaymentDate: "2024-03-01", specialRateType: "redemption", areaSqm: 100 });
    expect(r.localEducationTax).toBe(722_970);
  });

  it("고급주택(사치성) 2022 매수 623,250,000원 — 722,970", () => {
    const r = housing({ reportedPrice: 623_250_000, balancePaymentDate: "2022-05-01", isLuxuryProperty: true, luxuryType: "luxury_housing", areaSqm: 200 });
    expect(r.localEducationTax).toBe(722_970);
  });

  it("격자 — 6억~9억 1만원 단위 환매 전건: 교육세 = floor(BigInt 표준 본세 × 50% × 20%)", () => {
    const bad: number[] = [];
    for (let v = 600_010_000; v < 900_000_000; v += 10_000) {
      const r = housing({ reportedPrice: v, balancePaymentDate: "2024-03-01", specialRateType: "redemption", areaSqm: 100 });
      const expected = Number(linearStandardTax(v) / 10n); // × 50% × 20% = ÷ 10
      if (r.localEducationTax !== expected) bad.push(v);
    }
    expect(bad).toEqual([]);
  });
});
