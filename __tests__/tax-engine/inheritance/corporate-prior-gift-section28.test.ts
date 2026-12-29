/**
 * 사전증여 영리법인 — §3의2① 면제가 아니라 §28 증여세액공제 (시나리오 B 확정).
 *
 * 계획서: docs/00-pm/inheritance-corporate-prior-gift-section28.plan.md
 * 근거(KoreanLaw 2026-11-30): 상증법 §3의2①·②(특별연고자·수유자만) · §28①②
 *   · 상속증여세과-544(2013.9.3.) · 재산세과-7(2011.1.5.) · 서면4팀-662(2005.4.29.).
 *
 * ★ Pre-Do anchor — P-2(⑪ 없음)·P-3(§28① 단서)는 수정 전 실패를 확보한다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  InheritanceTaxInput,
  Heir,
  PriorGift,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-05-21";
const CHILD: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
const GRANDSON: Heir = { id: "g1", relation: "legatee", name: "손자", birthDate: "2000-01-01", isHeir: false };
const SH: ShareholderInfo[] = [
  { id: "c1", relation: "heir", heirRef: "c1", name: "자녀1", shareRatio: 0.6 },
  { id: "g1", relation: "lineal_descendant_of_heir", name: "손자", shareRatio: 0.2 },
];
const MSA: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: SH };

function corpGift(amount: number, giftTax: number): PriorGift {
  return {
    giftDate: "2024-05-21",
    giftAmount: amount,
    giftTaxPaid: 0,
    isHeir: false,
    beneficiaryType: "corporate",
    doneeId: "msa",
    corporateGiftComputedTax: giftTax,
  };
}

function input(
  heirs: Heir[],
  cash: number,
  allocs: { heirId: string; amount: number }[] | undefined,
  gifts: PriorGift[],
): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [
      { id: "e1", category: "cash", name: "현금", marketValue: cash, ...(allocs ? { heirAllocations: allocs } : {}) },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true },
  };
}

describe("사전증여 영리법인 §28 증여세액공제 — 과세가액 5억 초과", () => {
  // 현금 20억(자녀) + M사 사전증여 7억(증여세 산출세액 상당 150M)
  const r = calcInheritanceTax(input([CHILD, MSA], 2_000_000_000, undefined, [corpGift(700_000_000, 150_000_000)]));

  it("P-1 공제액 = Min(증여세 산출세액 상당액, §28② 전단 한도) — 금액 산식 유지", () => {
    expect(r.corporateExemption?.amount).toBe(150_000_000);
    expect(r.corporateExemption?.priorGiftCreditAmount).toBe(150_000_000);
  });

  it("P-2 🔴 부표 5·⑪ 지분상당액 없음 (§3의2②는 특별연고자·수유자만)", () => {
    expect(r.corporateExemption?.perCorporateBreakdown ?? []).toEqual([]);
    expect(r.corporateExemption?.priorGiftCreditByCorporate).toEqual({ msa: 150_000_000 });
  });

  it("P-1b breakdown 근거 조문 = §28 (§3의2 아님)", () => {
    const step = r.corporateExemption?.breakdown.find((s) => s.label.includes("영리법인 사전증여"));
    expect(step?.lawRef).toBe("상증법 §28");
  });
});

describe("사전증여 영리법인 §28① 단서 — 과세가액 5억 이하", () => {
  it("P-3 🔴 과세가액 ≤ 5억 + 상속인 외 유증으로 과세표준 > 0 → 영리법인 사전증여 공제 0", () => {
    // 현금 1.5억: 손자(수유자) 1억 · 자녀 0.5억 / M사 사전증여 3억(증여세 상당 5천만)
    // 과세가액 = 1.5억 − 장례 500만 + 3억 = 4.45억 ≤ 5억 → §24 한도 3.45억 → 과세표준 1억 · 산출세액 1천만
    const r = calcInheritanceTax(
      input(
        [CHILD, GRANDSON, MSA],
        150_000_000,
        [
          { heirId: "c1", amount: 50_000_000 },
          { heirId: "g1", amount: 100_000_000 },
        ],
        [corpGift(300_000_000, 50_000_000)],
      ),
    );
    expect(r.taxBase).toBe(100_000_000);
    expect(r.computedTax).toBe(10_000_000);
    expect(r.corporateExemption?.amount ?? 0).toBe(0);
    expect(r.finalTax).toBeGreaterThan(0);
  });
});
