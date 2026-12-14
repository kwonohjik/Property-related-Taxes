/**
 * 1997.1.1.~2000.12.31. 상속개시 × 영리법인 수증 사전증여 — ⑧·⑫ 같은 술어로 차단 (RO2612 별건 5, 사용자 결정 2026-12-09)
 *
 * 그 시기 증여세액공제 한도는 구 상증법 §28② 재산가액 비율이다. 영리법인 수증분 공제·면제(현행 §3의2② 산식)를 그 체계와
 * 어떻게 맞출지 확인되지 않아 계산하지 않는다. 2001.1.1. 이후 개시·상속인 수증·§13 합산기간 밖 회차는 막지 않는다.
 */
import { describe, expect, it } from "vitest";
import { inheritancePre2001CorporateDoneeGift } from "@/lib/calc/inheritance-required-inputs";
import { PRE_2001_CORPORATE_DONEE_GIFT_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const corpGift = (giftDate: string): PriorGift => ({
  giftDate,
  isHeir: false,
  beneficiaryType: "corporate",
  giftAmount: 300_000_000,
  giftTaxPaid: 0,
});
const heirGift = (giftDate: string): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 300_000_000,
  giftTaxPaid: 44_000_000,
});

function input(deathDate: string, gifts: PriorGift[]): InheritanceTaxInput {
  const child = { id: "c1", name: "자녀", relation: "child", residentNumber: "6001011234567" } as Heir;
  return {
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
    heirs: [child],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [child], deathDate },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
}

const zodMessages = (i: InheritanceTaxInput) => {
  const z = inheritanceTaxInputSchema.safeParse(i);
  return z.success ? [] : z.error.issues.map((x) => x.message);
};

describe("술어", () => {
  // 1998.12.31. 이전 증여분의 비상속인 합산기간은 종전 3년(법률 제5582호 부칙 ④) — 2000-12-31 개시면 1997-12-31부터
  it("1999 개시 + 영리법인 1997 수증(§13 종전 3년 안) → 차단", () => {
    expect(inheritancePre2001CorporateDoneeGift("1999-06-01", [corpGift("1997-06-01")])).toBe(true);
    expect(inheritancePre2001CorporateDoneeGift("2000-12-31", [corpGift("1998-06-01")])).toBe(true);
    expect(inheritancePre2001CorporateDoneeGift("2000-12-31", [corpGift("1997-06-01")])).toBe(false);
  });
  it("2001-01-01 개시 · 상속인 수증뿐 · 합산기간 밖 회차 · 증여 없음 → 통과", () => {
    expect(inheritancePre2001CorporateDoneeGift("2001-01-01", [corpGift("1997-06-01")])).toBe(false);
    expect(inheritancePre2001CorporateDoneeGift("1999-06-01", [heirGift("1997-06-01")])).toBe(false);
    expect(inheritancePre2001CorporateDoneeGift("1999-06-01", [corpGift("1993-06-01")])).toBe(false);
    expect(inheritancePre2001CorporateDoneeGift("1999-06-01", [])).toBe(false);
  });
});

describe("⑧ validateInheritanceTaxInput ↔ ⑫ inheritanceTaxInputSchema 짝", () => {
  it("1999 개시 + 영리법인 수증 — ⑧·⑫ 모두 같은 메시지로 막는다", () => {
    const i = input("1999-06-01", [corpGift("1997-06-01")]);
    expect(validateInheritanceTaxInput(i)).toBe(PRE_2001_CORPORATE_DONEE_GIFT_MESSAGE);
    expect(zodMessages(i)).toContain(PRE_2001_CORPORATE_DONEE_GIFT_MESSAGE);
  });
  it("2001-01-01 개시 + 영리법인 수증 · 1999 개시 + 상속인 수증 — ⑧·⑫ 모두 이 메시지로 막지 않는다", () => {
    for (const i of [input("2001-01-01", [corpGift("1997-06-01")]), input("1999-06-01", [heirGift("1997-06-01")])]) {
      expect(validateInheritanceTaxInput(i)).not.toBe(PRE_2001_CORPORATE_DONEE_GIFT_MESSAGE);
      expect(zodMessages(i)).not.toContain(PRE_2001_CORPORATE_DONEE_GIFT_MESSAGE);
    }
  });
  it("1999 개시 + 상속인 수증 — ⑧ 통과(null)·⑫ 성공 (엔진 재산가액 비율 경로로 계산)", () => {
    const i = input("1999-06-01", [heirGift("1997-06-01")]);
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(zodMessages(i)).toEqual([]);
  });
});
