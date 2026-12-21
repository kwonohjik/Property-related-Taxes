/**
 * 인구감소지역·미분양·농어촌 주택개량·빈집 감면 시점 게이트(`acquisition-regional-housing-era.ts`) anchor — 계획 D-9 · §2.7
 */
import { describe, it, expect } from "vitest";
import {
  resolvePopDeclineRegime, resolveRuralHousingRegime, resolveUnsoldAptRange, resolveVacantHouseRange,
} from "../../../lib/tax-engine/acquisition-regional-housing-era";
import { isZodKeyKept } from "./regional-housing-zod-probe";

describe("시점 구간 경계", () => {
  it("§75의5 — 2024-12-31 범위 밖 · 2025-01-01 ③ · 2025-12-31 ③ · 2026-01-01 ④ · 2028-12-31 ④ · 2029-01-01 일몰", () => {
    const r = (d: string) => resolvePopDeclineRegime(d);
    expect(r("2024-12-31").outOfRange).toBe("before_start");
    expect([r("2025-01-01").outOfRange, r("2025-01-01").clause4]).toEqual([undefined, false]);
    expect([r("2025-12-31").outOfRange, r("2025-12-31").clause4]).toEqual([undefined, false]);
    expect([r("2026-01-01").outOfRange, r("2026-01-01").clause4]).toEqual([undefined, true]);
    expect(r("2028-12-31").outOfRange).toBeUndefined();
    expect(r("2029-01-01").outOfRange).toBe("sunset");
  });
  it("§33의3④ — 2025-12-30 범위 밖 · 12-31~2026-12-31 · 2027-01-01 일몰", () => {
    expect(resolveUnsoldAptRange("2025-12-30")).toBe("before_start");
    expect(resolveUnsoldAptRange("2025-12-31")).toBeUndefined();
    expect(resolveUnsoldAptRange("2026-12-31")).toBeUndefined();
    expect(resolveUnsoldAptRange("2027-01-01")).toBe("sunset");
  });
  it("§16 — 2018-12-31 범위 밖 · 2019~2021 거주 요건 · 2022~2027 현행 · 2028-01-01 일몰", () => {
    expect(resolveRuralHousingRegime("2018-12-31").outOfRange).toBe("before_start");
    expect(resolveRuralHousingRegime("2019-01-01")).toEqual({ outOfRange: undefined, residentRequired: true });
    expect(resolveRuralHousingRegime("2021-12-31").residentRequired).toBe(true);
    expect(resolveRuralHousingRegime("2022-01-01").residentRequired).toBe(false);
    expect(resolveRuralHousingRegime("2027-12-31").outOfRange).toBeUndefined();
    expect(resolveRuralHousingRegime("2028-01-01").outOfRange).toBe("sunset");
  });
});

describe("§75의6① 철거일부터 3년 (민법 §157 초일 불산입 — periodEndFromMonths)", () => {
  it("철거 2026-03-10 → 마지막 날 2029-03-10 · 가상 일몰 2030-12-31에서 2029-03-10 성립 / 2029-03-11 3년 초과", () => {
    expect(resolveVacantHouseRange("2026-03-10", "2029-03-10", "2030-12-31")).toEqual({ periodEnd: "2029-03-10" });
    expect(resolveVacantHouseRange("2026-03-10", "2029-03-11", "2030-12-31").failure).toBe("after_three_years");
  });
  it("현행 일몰 2028-12-31 — 2028-12-31 성립 · 2029-01-01 일몰", () => {
    expect(resolveVacantHouseRange("2026-03-10", "2028-12-31").failure).toBeUndefined();
    expect(resolveVacantHouseRange("2026-03-10", "2029-01-01").failure).toBe("sunset");
  });
  it("가장 이른 철거일 2026-01-01의 3년 끝은 2029-01-01 · 일몰이 먼저", () => {
    expect(resolveVacantHouseRange("2026-01-01", "2028-12-31").periodEnd).toBe("2029-01-01");
  });
  it("철거 2025-12-31 · 취득이 철거보다 앞섬", () => {
    expect(resolveVacantHouseRange("2025-12-31", "2027-01-01").failure).toBe("demolished_before_start");
    expect(resolveVacantHouseRange("2026-03-10", "2026-03-09").failure).toBe("acquired_before_demolition");
  });
});

describe("⑫ Zod — 신규 필드가 침묵 strip 되지 않는다", () => {
  it("스키마 통과 후에도 키가 남는다", () => {
    expect(isZodKeyKept()).toBe(true);
  });
});
