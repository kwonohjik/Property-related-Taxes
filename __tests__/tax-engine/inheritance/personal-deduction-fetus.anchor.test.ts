/**
 * 태아 인적공제 — 엔진 (상증법 §20①1호 「자녀(태아를 포함한다)」 · 2호 「상속인(배우자는 제외한다) 및 동거가족 중 미성년자(태아를 포함한다)」)
 */
import { describe, it, expect } from "vitest";
import { calcPersonalDeductions } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import { resolveMinorBeneficiary } from "@/lib/tax-engine/inheritance-gift-common";
import { isCohabitDeductionEligibleRelation } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business-autoderive";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = "2025-06-01";
const KID: Heir = { id: "k", relation: "child", birthDate: "1990-01-01" };

describe("자녀공제는 자녀만", () => {
  it("A6 — 자녀를 갈음한 대습 태아: 자녀공제 없음 · 미성년 19년", () => {
    const sub: Heir = {
      id: "g", relation: "other", isFetus: true,
      substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "descendant",
    };
    const r = calcPersonalDeductions([KID, sub], D);
    expect([r.detail.childCount, r.minorDeduction]).toEqual([1, 190_000_000]);
    expect(r.detail.minorPerHeir).toEqual([expect.objectContaining({ heirId: "g", remainingYears: 19, isFetus: true })]);
    expect(r.breakdown.some((s) => s.label.includes("(태아)"))).toBe(true);
  });

  it("태아는 장애인공제를 세지 않는다 (성별·기대여명 없음)", () => {
    const r = calcPersonalDeductions([KID, { id: "f", relation: "child", isFetus: true, isDisabled: true }], D);
    expect([r.childDeduction, r.minorDeduction, r.disabledDeduction]).toEqual([100_000_000, 190_000_000, 0]);
  });
});

describe("태아의 다른 판정", () => {
  const fetus: Heir = { id: "f", relation: "child", isFetus: true };
  it("§27 미성년 — 수동 지정보다 앞선다", () => {
    expect(resolveMinorBeneficiary({ ...fetus, isMinorOverride: false }, D)).toBe(true);
  });
  it("§23의2 동거주택공제 대상 아님", () => {
    expect(isCohabitDeductionEligibleRelation(fetus, D)).toBe(false);
  });
  it("가업상속인 자동 선택에서 제외 (18세 이상 요건)", () => {
    expect(resolveFamilyBusinessHeirId([fetus, KID], undefined)).toBe("k");
  });
});
