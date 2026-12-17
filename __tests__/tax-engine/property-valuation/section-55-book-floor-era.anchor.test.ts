import { describe, it, expect } from "vitest";
import {
  hasSection55BookFloorRule,
  SECTION_55_BOOK_FLOOR_FROM,
} from "@/lib/tax-engine/property-valuation/section-55-book-floor-era";

/** P-11 — 상증령 §55① 후단 시행일 2004.1.1.(대통령령 제18177호 부칙 제2조) 경계 */
describe("§55① 후단 연혁 게이트 (PR-0b · P-11)", () => {
  it("[ERA-1] 2003-12-31 → 없음 · 2004-01-01 → 있음 · 날짜 모름 → 현행(있음)", () => {
    expect(SECTION_55_BOOK_FLOOR_FROM.toISOString()).toBe("2004-01-01T00:00:00.000Z");
    expect(hasSection55BookFloorRule(new Date("2003-12-31"))).toBe(false);
    expect(hasSection55BookFloorRule(new Date("2004-01-01"))).toBe(true);
    expect(hasSection55BookFloorRule(undefined)).toBe(true);
    expect(hasSection55BookFloorRule(new Date("invalid"))).toBe(true);
  });
});
