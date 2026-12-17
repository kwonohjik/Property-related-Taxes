/**
 * G-5 집계 세부담상한 Min × 혼재(일부 주택만 재산세 부과세액 직접입력) — 귀속 ≤2023
 *
 * 직접입력 주택은 고지서 금액(= 법 §9③ 「부과된 세액」, 상한 적용 후) 그대로 쓰고, **자동 산출 주택분에만**
 * 직전연도 재산세상당액 × 105/110/130% 상한을 건다. 직전연도 상당액은 주택별로 계산돼
 * (`previousYearEquivalent.detail.propertyTaxBreakdown`) 자동분만 따로 합칠 수 있다 — 대응은 직전 공시 배열
 * 길이가 당해 주택 수와 같을 때만 알 수 있다(`restrictPriorAutoToIncluded`). 다르면 종전처럼 경고.
 * 상한율 구간 = 자동 주택들의 감면후 공시 합(전부 자동이면 종전 집계 Min과 같은 값).
 *
 * 기대값은 손계산(주택 재산세: 과표 3억 초과 ×0.4%−63만 · 1.5억~3억 19.5만+0.25% · FMR 60%) — 엔진 출력 복사 아님.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "../../lib/tax-engine/types/comprehensive.types";

const MIXED_WARNING = "재산세 부과세액을 직접 입력한 주택은 고지서 금액을 그대로 쓰고";
const g1 = { propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" };
const g2 = { propertyId: "p2", assessedValue: 1_000_000_000, exclusionType: "none" };
const prior = (values: number[], rates?: number[]) => ({
  assessedValue: values.reduce((a, b) => a + b, 0),
  isOneHouseOwner: false,
  priorHouseValues: values,
  priorHouseReductionRates: rates ?? values.map(() => 0),
  priorHouseOwnershipRatios: values.map(() => 1),
  taxableHouseCount: values.length,
});
const run = (properties: object[], previousYearAuto: object, year = 2022) =>
  calculateComprehensiveTax({
    assessmentYear: year,
    isOneHouseOwner: false,
    properties,
    previousYearAuto,
  } as unknown as ComprehensiveTaxInput);

describe("G-5 Min 혼재 — 자동분에만 상한 (2022)", () => {
  it("M-1 p1 직접 5,000,000 · p2 자동(공시 10억, 직전 7억): 자동분 1,770,000 → 상한 1,365,000(=1,050,000×130%)", () => {
    const r = run([{ ...g1, propertyTaxAmount: 5_000_000 }, g2], prior([1_100_000_000, 700_000_000]));
    expect(r.properties.find((p) => p.propertyId === "p1")?.propertyTax).toBe(5_000_000);
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(6_365_000); // 5,000,000 + min(1,770,000, 1,365,000)
    expect(r.propertyTaxCredit.creditAmount).toBe(3_242_950);
    expect(r.determinedHousingTax).toBe(7_437_050);
    expect(r.propertyTaxCredit.mixedDirectAuto).toEqual({
      directTotal: 5_000_000,
      autoTotal: 1_770_000,
      cap: { priorEquiv: 1_050_000, capPct: 130, capAmount: 1_365_000 },
    });
    expect(r.propertyTaxCredit.priorPropertyTaxCapPct).toBeNull(); // 집계 「세부담 상한액」 행은 그대로 숨김
    expect(r.warnings.some((w) => w.includes(MIXED_WARNING))).toBe(false);
  });

  it("M-2 상한율 구간은 자동 주택들의 공시 합 — 자동 p2 5억(110%) · 직접 p1 15억이 130%로 밀어올리지 않는다", () => {
    // p2 5억 → 과표 3억 → 195,000+0.25%×1.5억 = 570,000. 직전 4억 → 과표 2.4억 → 195,000+0.25%×0.9억 = 420,000.
    // 자동분 구간 5억 → 110% → 462,000 (전체 20억 기준이면 130% → 546,000 — 아니어야 한다).
    const r = run(
      [{ ...g1, propertyTaxAmount: 5_000_000 }, { ...g2, assessedValue: 500_000_000 }],
      prior([1_100_000_000, 400_000_000]),
    );
    expect(r.propertyTaxCredit.mixedDirectAuto?.autoTotal).toBe(570_000);
    expect(r.propertyTaxCredit.mixedDirectAuto?.cap).toEqual({ priorEquiv: 420_000, capPct: 110, capAmount: 462_000 });
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(5_462_000);
  });

  it("M-3 자동 주택 감면 50% — 당해·직전 모두 감면 후로 비교, 구간은 감면후 공시(5억 → 110%)", () => {
    // 자동 p2 10억 감면 50%: 부과 1,770,000×0.5 = 885,000. 직전 7억 감면 50%: 1,050,000×0.5 = 525,000 → ×110% = 577,500.
    const r = run(
      [{ ...g1, propertyTaxAmount: 5_000_000 }, { ...g2, reductionRate: 0.5 }],
      prior([1_100_000_000, 700_000_000], [0, 0.5]),
    );
    expect(r.propertyTaxCredit.mixedDirectAuto?.autoTotal).toBe(885_000);
    expect(r.propertyTaxCredit.mixedDirectAuto?.cap).toEqual({ priorEquiv: 525_000, capPct: 110, capAmount: 577_500 });
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(5_577_500);
  });

  it("M-4 상한이 안 물리는 자동분(부과 ≤ 상한) — ⓐ 불변, 상한 행 echo는 남는다", () => {
    // 자동 p2 공시 10억(1,770,000)인데 직전 9억(1,530,000×130% = 1,989,000) → 상한이 더 큼
    const r = run([{ ...g1, propertyTaxAmount: 5_000_000 }, g2], prior([1_100_000_000, 900_000_000]));
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(6_770_000);
    expect(r.propertyTaxCredit.mixedDirectAuto?.cap).toEqual({ priorEquiv: 1_530_000, capPct: 130, capAmount: 1_989_000 });
  });

  it("M-5 직전 공시 배열 길이 ≠ 주택 수 — 대응을 알 수 없어 종전대로(상한 없음 + 경고), cap 없음", () => {
    const r = run([{ ...g1, propertyTaxAmount: 5_000_000 }, g2], prior([1_800_000_000]));
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(6_770_000);
    expect(r.propertyTaxCredit.mixedDirectAuto).toEqual({ directTotal: 5_000_000, autoTotal: 1_770_000 });
    expect(r.warnings.filter((w) => w.includes(MIXED_WARNING))).toHaveLength(1);
  });

  it("M-6 전부 직접·전부 자동은 혼재 echo 없음(종전 불변)", () => {
    const allDirect = run(
      [{ ...g1, propertyTaxAmount: 5_000_000 }, { ...g2, propertyTaxAmount: 3_000_000 }],
      prior([1_100_000_000, 700_000_000]),
    );
    expect(allDirect.propertyTaxCredit.totalPropertyTax).toBe(8_000_000);
    expect(allDirect.propertyTaxCredit.mixedDirectAuto).toBeUndefined();
    const allAuto = run([g1, g2], prior([1_100_000_000, 700_000_000]));
    expect(allAuto.propertyTaxCredit.mixedDirectAuto).toBeUndefined();
    expect(allAuto.propertyTaxCredit.priorPropertyTaxCapPct).toBe(130);
    expect(allAuto.propertyTaxCredit.totalPropertyTax).toBe(3_978_000);
  });

  it("M-7 2024 귀속(집계 Min 없음)은 혼재여도 echo·경고 없음", () => {
    const r = run([{ ...g1, propertyTaxAmount: 5_000_000 }, g2], prior([1_100_000_000, 700_000_000]), 2024);
    expect(r.propertyTaxCredit.mixedDirectAuto).toBeUndefined();
    expect(r.warnings.some((w) => w.includes(MIXED_WARNING))).toBe(false);
  });
});
