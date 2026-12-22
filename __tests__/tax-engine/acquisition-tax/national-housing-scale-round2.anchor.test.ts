/**
 * AF-22 (X-02) — 같은 「85제곱미터 이하」를 미분양 요건(§33의3④4호)은 round2 뒤로, 국민주택 규모(6호·감면분 농특세)는 원값으로
 * 판정해 85.004㎡에서 「요건 충족 + 국민주택 초과」가 함께 나오던 것을 round2(루트 CLAUDE.md 면적 규칙)로 통일한다.
 */
import { describe, it, expect } from "vitest";
import { house, unsold } from "./regional-housing-fixtures";
import { isNationalHousingScale } from "../../../lib/tax-engine/acquisition-tax-rate";

describe("AF-22 국민주택 규모 판정은 round2 뒤 비교", () => {
  it("미분양 3억 2026-06-01 85.004㎡ → 85㎡와 같은 납부 2,475,000(6호·감면분 농특세 0)", () => {
    const at85 = house(300_000_000, "2026-06-01", unsold({ areaSqm: 85 }));
    const r = house(300_000_000, "2026-06-01", unsold({ areaSqm: 85.004 }));
    expect(at85.totalTaxAfterReduction).toBe(2_475_000);
    expect(r.unsoldAptDetail?.isEligible).toBe(true);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(2_475_000);
  });
  it("감면 없는 매매 85.004㎡ → 6호 0 / 85.01㎡ → 6호 부과(형제)", () => {
    expect(house(300_000_000, "2026-06-01", { areaSqm: 85.004 }).ruralSpecialTax).toBe(0);
    expect(house(300_000_000, "2026-06-01", { areaSqm: 85.01 }).ruralSpecialTax).toBe(600_000);
  });
  it("isNationalHousingScale 경계 — 85.004 이하 · 85.01 초과 · 읍·면 100.004 이하 · 면적 미입력 false", () => {
    expect(isNationalHousingScale({ propertyType: "housing", areaSqm: 85.004 })).toBe(true);
    expect(isNationalHousingScale({ propertyType: "housing", areaSqm: 85.01 })).toBe(false);
    expect(isNationalHousingScale({ propertyType: "housing", areaSqm: 100.004, isRuralRegion: true })).toBe(true);
    expect(isNationalHousingScale({ propertyType: "housing", areaSqm: 100.01, isRuralRegion: true })).toBe(false);
    expect(isNationalHousingScale({ propertyType: "housing" })).toBe(false);
    expect(isNationalHousingScale({ propertyType: "building", areaSqm: 50 })).toBe(false);
  });
});
