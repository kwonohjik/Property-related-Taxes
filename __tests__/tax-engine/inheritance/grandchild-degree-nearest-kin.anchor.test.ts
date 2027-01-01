/**
 * 자녀 전원 포기 — 손자녀(2촌)와 증손(3촌)이 함께 있으면 손자녀가 선순위(민법 §1000②). 증손과 똑같이 나누지 않는다.
 */
import { describe, expect, it } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  computeLegalShares,
  grandchildDegreeApplies,
  kinshipDegreeMissingIssue,
} from "@/lib/tax-engine/inheritance-legal-share";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const child = (id: string): Heir => ({ id, relation: "child", name: id, birthDate: "1975-01-01", isHeir: false });
const gk = (id: string, birthDate: string, degree?: 2 | 3, over: Partial<Heir> = {}): Heir => ({
  id, relation: "legatee", name: id, birthDate, isGenerationSkipBeneficiary: true,
  ...(degree ? { kinshipDegree: degree } : {}), ...over,
});
const base = [child("c1"), child("c2")];
const sharesOf = (heirs: Heir[]) => computeLegalShares(heirs).shares.map((s) => s.heirId);

describe("손자녀·증손 촌수", () => {
  it("손자녀가 있으면 증손은 상속인이 아니다", () => {
    expect(sharesOf([...base, gk("gc1", "1998-01-01", 2), gk("gc2", "1999-01-01", 2), gk("ggc", "2000-01-01", 3)])).toEqual(["gc1", "gc2"]);
  });

  it("손자녀가 모두 포기하면 증손이 상속한다", () => {
    expect(sharesOf([...base, gk("gc1", "1998-01-01", 2, { renounced: true }), gk("ggc", "2000-01-01", 3)])).toEqual(["ggc"]);
  });

  it("2장 이상인데 촌수가 비면 막는다 · 1장이거나 자녀가 상속하면 묻지 않는다", () => {
    const blank = [...base, gk("gc1", "1998-01-01"), gk("ggc", "2000-01-01")];
    expect(kinshipDegreeMissingIssue(blank)).toContain("세대생략 손자녀·증손이 2명 이상이면");
    expect(grandchildDegreeApplies(blank)).toBe(true);
    const one = [...base, gk("gc1", "1998-01-01")];
    expect(kinshipDegreeMissingIssue(one)).toBeNull();
    expect(grandchildDegreeApplies(one)).toBe(false);
    const living: Heir[] = [{ ...child("c1"), isHeir: true }, gk("gc1", "1998-01-01"), gk("ggc", "2000-01-01")];
    expect(kinshipDegreeMissingIssue(living)).toBeNull();
    expect(grandchildDegreeApplies(living)).toBe(false);
  });

  it("§27 40% — 미성년 손 3 + 증손 70억", () => {
    const heirs = [...base, gk("gc1", "2012-01-01", 2), gk("gc2", "2013-01-01", 2), gk("gc3", "2014-01-01", 2), gk("ggc", "2020-01-01", 3)];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2025-06-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0, debtItems: [],
      preGiftsWithin10Years: [], estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 7_000_000_000 }],
      heirs, deductionInput: { heirs }, creditInput: { isFiledOnTime: true, priorGifts: [] },
    } as unknown as Parameters<typeof calcInheritanceTax>[0]);
    expect(r.finalTax).toBe(4_124_924_999);
    expect(r.heirAllocationResult!.perHeir.ggc.computedTaxShare).toBe(0);
  });
});
