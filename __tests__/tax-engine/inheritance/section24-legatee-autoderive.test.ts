/**
 * §24①1호 「선순위인 상속인이 아닌 자에게 유증등을 한 재산의 가액」 — 협의분할 배분에서 자동 도출.
 *
 * 강행규정이라 화면 칩(「상속외자 유증 §19·§24」) ON 여부와 무관하게 반영해야 한다
 * (memory feedback_toggle_gating_a_mandatory_statute). 종전: 칩 OFF → legateeAmountNonHeir 미전달 →
 * 한도 미차감 → 전 재산 유증 사례 과세표준 0.
 * 명시 입력(deductionInput.legateeAmountNonHeir)은 그대로 우선한다 — §24 3호 priorGiftDeductionTotal과 같은 패턴.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";
const CHILD: Heir = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true };
const GRANDCHILD: Heir = { id: "g1", relation: "legatee", name: "손자", birthDate: "2000-01-01", isHeir: false };
const CORP: Heir = { id: "corp", relation: "corporate", name: "(주)대한", isHeir: false, isForProfit: true };

function input(heirs: Heir[], allocs: { heirId: string; amount: number }[], legatee?: number): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [
      { id: "e1", category: "cash", name: "현금", marketValue: 500_000_000, heirAllocations: allocs },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: {
      heirs,
      deathDate: DEATH,
      ...(legatee !== undefined ? { legateeAmountNonHeir: legatee } : {}),
    },
    creditInput: { isFiledOnTime: true },
  };
}

describe("§24①1호 상속인 외 유증 — 미입력 시 협의분할에서 도출", () => {
  it("L-1 도출 헬퍼: 수유자·법인 배분 합, 상속인 배분 제외", () => {
    const item = (heirAllocations?: { heirId: string; amount: number }[]): EstateItem =>
      ({ id: "e", category: "cash", name: "현금", marketValue: 10, heirAllocations }) as EstateItem;
    const derived = (e: EstateItem, hs: Heir[]) => suggestSection24Amounts([e], hs, undefined, { deathDate: DEATH }).legatee.value;
    expect(
      derived(item([{ heirId: "c1", amount: 2 }, { heirId: "g1", amount: 3 }, { heirId: "corp", amount: 5 }]), [CHILD, GRANDCHILD, CORP]),
    ).toBe(8);
    expect(derived(item(), [CHILD])).toBe(0);
  });

  it("L-2 🔴 영리법인 전액 유증(교재 사례) — 미입력이어도 과세표준 495,000,000 (종전 0)", () => {
    const heirs = [CHILD, CORP];
    const r = calcInheritanceTax(input(heirs, [{ heirId: "corp", amount: 500_000_000 }]));
    expect(r.taxBase).toBe(495_000_000);
    expect(r.computedTax).toBe(89_000_000);
    expect(r.corporateExemption?.amount).toBe(89_000_000);
  });

  it("L-3 수유자(손자) 3억 + 자녀 2억 — 한도 4.95억 − 3억 = 1.95억 → 과세표준 3억", () => {
    const heirs = [CHILD, GRANDCHILD];
    const r = calcInheritanceTax(
      input(heirs, [
        { heirId: "c1", amount: 200_000_000 },
        { heirId: "g1", amount: 300_000_000 },
      ]),
    );
    expect(r.totalDeduction).toBe(195_000_000);
    expect(r.taxBase).toBe(300_000_000);
  });

  it("L-4 명시 입력이 우선 — 1억 입력 시 한도 3.95억 → 과세표준 1억", () => {
    const heirs = [CHILD, GRANDCHILD];
    const r = calcInheritanceTax(
      input(
        heirs,
        [
          { heirId: "c1", amount: 200_000_000 },
          { heirId: "g1", amount: 300_000_000 },
        ],
        100_000_000,
      ),
    );
    expect(r.taxBase).toBe(100_000_000);
  });

  it("L-5 회귀: 상속인만 배분 — 도출 0 · 일괄공제로 과세표준 0", () => {
    const r = calcInheritanceTax(input([CHILD], [{ heirId: "c1", amount: 500_000_000 }]));
    expect(r.taxBase).toBe(0);
  });
});
