import { describe, it, expect } from "vitest";
import {
  COMPREHENSIVE_MIN_SUPPORTED_YEAR,
  getComprehensiveSelectableYears,
} from "@/lib/tax-engine/data/comprehensive-historical";

describe("종부세 과세연도 선택지 — 최초 지원연도 ~ 현재연도 전부", () => {
  it("2026: 2021~2026", () => {
    expect(getComprehensiveSelectableYears(2026)).toEqual([2021, 2022, 2023, 2024, 2025, 2026]);
  });

  it("2027: 2026이 빠지지 않는다(2021~2027)", () => {
    expect(getComprehensiveSelectableYears(2027)).toEqual([2021, 2022, 2023, 2024, 2025, 2026, 2027]);
  });

  it("2025 이하 현재연도라도 최초 지원연도는 남는다", () => {
    expect(getComprehensiveSelectableYears(2025)).toEqual([2021, 2022, 2023, 2024, 2025]);
    expect(getComprehensiveSelectableYears(2020)).toEqual([COMPREHENSIVE_MIN_SUPPORTED_YEAR]);
  });
});
