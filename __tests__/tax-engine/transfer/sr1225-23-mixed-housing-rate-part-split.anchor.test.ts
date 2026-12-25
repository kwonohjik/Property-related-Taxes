/**
 * SR1225-23 — 주택분 세율 파트가 토지·건물 둘로 갈렸을 때 «주택 파트가 하나»를 전제하던 자리: 소득금액 차감 · 가르는 조건.
 */
import { describe, expect, it } from "vitest";
import { shouldSplitHousingRateParts, type MixedUseRatePart } from "@/lib/tax-engine/transfer-tax-mixed-use-clause2";
import { applyHousingIncomeDeduction } from "@/lib/tax-engine/transfer-tax-mixed-use-income-deduction";

const BRACKETS = [
  { min: 0, max: 14_000_000, rate: 0.06, deduction: 0 },
  { min: 14_000_001, max: 50_000_000, rate: 0.15, deduction: 1_260_000 },
  { min: 50_000_001, max: 88_000_000, rate: 0.24, deduction: 5_760_000 },
  { min: 88_000_001, max: 150_000_000, rate: 0.35, deduction: 15_440_000 },
  { min: 150_000_001, max: 300_000_000, rate: 0.38, deduction: 19_940_000 },
  { min: 300_000_001, max: 500_000_000, rate: 0.4, deduction: 25_940_000 },
  { min: 500_000_001, max: 1_000_000_000, rate: 0.42, deduction: 35_940_000 },
  { min: 1_000_000_001, max: null, rate: 0.45, deduction: 65_940_000 },
];
const part = (kind: MixedUseRatePart["kind"], income: number, holdingYears: number, surchargeAddon?: number): MixedUseRatePart =>
  ({ kind, income, holdingYears, ...(surchargeAddon !== undefined ? { surchargeAddon } : {}) });
const split = (land: [number, number], building: [number, number], addon?: number) =>
  shouldSplitHousingRateParts(part("housing_land", ...land, addon), part("housing_building", ...building, addon), BRACKETS);

describe("SR1225-23 가르는 조건 — 확정 세율이 다를 때만", () => {
  it("토지 단기세율 · 건물 누진이면 가른다", () => {
    expect(split([300_000_000, 1], [300_000_000, 20])).toBe(true);
  });
  it("보유기간 구간이 같으면 가르지 않는다(누진 구간만 다른 경우 포함)", () => {
    expect(split([900_000_000, 3], [100_000_000, 20])).toBe(false);
    expect(split([900_000_000, 3], [100_000_000, 20], 0.2)).toBe(false);
  });
  it("3주택 중과(+30%p)로 두 파트가 같은 세율이면 가르지 않고, 누진 구간이 다르면 가른다", () => {
    expect(split([600_000_000, 1], [700_000_000, 20], 0.3)).toBe(false); // 둘 다 42% + 30%p
    expect(split([600_000_000, 1], [400_000_000, 20], 0.3)).toBe(true);
  });
  it("토지 차손 — 소득 합이 0 이하여도 가른다(합이 0원을 지나는 순간 건물 세율이 바뀌면 세액이 끊긴다)", () => {
    expect(split([-100_000_000, 0], [300_000_000, 20])).toBe(true);
    expect(split([-300_000_000, 0], [300_000_000, 20])).toBe(true);
  });
});

describe("SR1225-23 주택분 소득금액 차감 — 두 파트에서 한 번만", () => {
  const run = (parts: MixedUseRatePart[], reducible: number) =>
    applyHousingIncomeDeduction({ reducible, housingBeforeOffset: 1_000_000_001, housingAfterOffset: 1_000_000_001, rateParts: parts });
  const COMM = part("commercial_land", 50_000_000, 20);

  it("소득 비율로 나누고 합은 차감액과 같다 · 상가 파트는 그대로", () => {
    const r = run([part("housing_land", 300_000_000, 1), part("housing_building", 700_000_001, 20), COMM], 100_000_000);
    expect(r.applied).toBe(100_000_000);
    const [land, building, comm] = r.rateParts!;
    expect(land.income).toBe(300_000_000 - 29_999_999);
    expect(land.income + building.income).toBe(900_000_001);
    expect(comm.income).toBe(50_000_000);
  });
  it("파트가 하나면 종전과 같다 · 전액 차감이면 두 파트 모두 0", () => {
    expect(run([part("housing", 1_000_000_001, 1), COMM], 100_000_000).rateParts![0].income).toBe(900_000_001);
    expect(run([part("housing_land", 300_000_000, 1), part("housing_building", 700_000_001, 20)], 1_000_000_001).rateParts!.map((p) => p.income)).toEqual([0, 0]);
  });
});
