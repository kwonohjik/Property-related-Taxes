/**
 * 상속인 관계를 바꾸면 그 상속인을 수증자로 고른 사전증여 행도 다시 파생된다 (상증법 §13①1호·2호).
 *
 * 결함(2026-12-14 사전증여 mediator 리뷰 확정 1번): 수증자를 고른 뒤 1단계에서 상속인 관계를 자녀 → 수유자·법인으로 바꾸면
 * 행 편집 화면의 수증자 요약은 「비상속인 · 5년 합산」인데 store 행은 isHeir=true 그대로라 엔진이 10년으로 가산했다.
 * 2018-06-01 3억 증여 · 2026-05-21 상속개시 → 비상속인이면 5년 밖이라 가산 0이어야 한다.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, pruneOrphanHeirReferences, type FormState } from "@/components/calc/inheritance/shared";
import { changeHeirRelation } from "@/components/calc/HeirEditor";
import { syncPriorGiftsToHeirs } from "@/lib/calc/prior-gift-heir-sync";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const DEATH = "2026-05-21";
const C: Heir = { id: "c", name: "자녀C", relation: "child", birthDate: "1980-01-01" };
const X: Heir = { id: "x", name: "자녀X", relation: "child", birthDate: "1982-01-01" };

/** 수증자 X를 고른 직후 행 (handleDoneeSelect와 같은 파생값 + 자동 기납부) */
function selectedRow(overrides: Partial<PriorGift> = {}): PriorGift {
  const row: PriorGift = {
    giftDate: "2018-06-01",
    giftAmount: 300_000_000,
    giftTaxPaid: 0,
    doneeId: "x",
    isHeir: true,
    beneficiaryType: "heir",
    doneeRelation: "lineal_descendant",
    priorGiftTaxSource: "auto",
    ...overrides,
  };
  return { ...row, giftTaxPaid: overrides.giftTaxPaid ?? autoComputePriorGiftTaxInList([row], 0) };
}

function formWith(heirs: Heir[], gifts: PriorGift[]): FormState {
  return { ...INITIAL_FORM, deathDate: DEATH, heirs, priorGifts: gifts };
}

function engine(heirs: Heir[], gifts: PriorGift[]) {
  const input = {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
    heirs,
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
  return calcInheritanceTax(input);
}

describe("상속인 관계 변경 → 사전증여 행 재파생", () => {
  it("자녀 → 수유자: isHeir·beneficiaryType·doneeRelation이 바뀌고 엔진 가산이 0이 된다(§13①2호 5년 밖)", () => {
    const heirsAfter = [C, changeHeirRelation(X, "legatee")];
    const next = pruneOrphanHeirReferences({ ...formWith([C, X], [selectedRow()]), heirs: heirsAfter });
    const g = next.priorGifts[0];
    expect(g.isHeir).toBe(false);
    expect(g.beneficiaryType).toBe("legatee");
    expect(g.doneeRelation).toBeUndefined();
    expect(engine(heirsAfter, next.priorGifts).priorGiftAggregated).toBe(0);
  });

  it("자녀 → 법인: 영리법인 행으로 바뀌고 기납부 칸은 ⑩a로 옮겨진다", () => {
    const heirsAfter = [C, changeHeirRelation(X, "corporate")];
    const next = pruneOrphanHeirReferences({ ...formWith([C, X], [selectedRow()]), heirs: heirsAfter });
    const g = next.priorGifts[0];
    expect(g.isHeir).toBe(false);
    expect(g.beneficiaryType).toBe("corporate");
    expect(g.giftTaxPaid).toBe(0);
    expect(g.corporateGiftComputedTax).toBeGreaterThan(0);
    expect(engine(heirsAfter, next.priorGifts).priorGiftAggregated).toBe(0);
  });

  it("자녀 → 형제: §53 관계가 기타 친족(1천만)으로 바뀌고 자동 기납부도 다시 계산된다", () => {
    const before = selectedRow();
    const next = syncPriorGiftsToHeirs([before], [C, changeHeirRelation(X, "sibling")]);
    expect(next[0].doneeRelation).toBe("other_relative");
    // (3억 − 1천만) = 2.9억 → 1억×10% + 1.9억×20% = 48,000,000 (자녀 5천만 공제 때 40,000,000)
    expect(before.giftTaxPaid).toBe(40_000_000);
    expect(next[0].giftTaxPaid).toBe(48_000_000);
  });

  it("직접 친 기납부 증여세(manual)와 이력에서 불러온 값은 그대로 둔다", () => {
    const heirs = [C, changeHeirRelation(X, "sibling")];
    const manual = syncPriorGiftsToHeirs([selectedRow({ giftTaxPaid: 33_000_000, priorGiftTaxSource: "manual" })], heirs);
    expect(manual[0].doneeRelation).toBe("other_relative");
    expect(manual[0].giftTaxPaid).toBe(33_000_000);
    const hist = syncPriorGiftsToHeirs(
      [selectedRow({ giftTaxPaid: 39_000_000, priorGiftTaxSource: undefined, sourceCalculationId: "h1" })],
      heirs,
    );
    expect(hist[0].giftTaxPaid).toBe(39_000_000);
  });

  it("§53의2 게이트가 닫히면 혼인·출산 공제를 비운다(IG-064)", () => {
    const next = syncPriorGiftsToHeirs(
      [selectedRow({ giftDate: "2024-06-01", marriageBirthDeduction: 100_000_000 })],
      [C, changeHeirRelation(X, "legatee")],
    );
    expect(next[0].marriageBirthDeduction).toBeUndefined();
  });

  it("바뀐 것이 없으면 배열·행 객체를 그대로 돌려준다", () => {
    const gifts = [selectedRow()];
    expect(syncPriorGiftsToHeirs(gifts, [C, X])).toBe(gifts);
  });
});
