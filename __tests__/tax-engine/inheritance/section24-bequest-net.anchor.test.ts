/**
 * §24 1호·2호·§19① B — 과세가액 상당액 anchor (N-07·N-08·N-42·N-43·N-99·N-130)
 *
 * 계획서: docs/00-pm/inheritance-statutory-heir-predicate.plan.md §5
 */
import { describe, expect, it } from "vitest";

import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import { undividedWithoutHeirIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { DebtItem, EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const card = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id, relation, name: id, birthDate: "1980-01-01", ...over,
});
const spouse = card("배우자", "spouse", { birthDate: "1950-01-01" });
const child = card("자녀", "child");
const renounced = card("자녀", "child", { isHeir: false });
const nephew = card("조카", "legatee", { legateeKinship: "other_relative" });
const grandchild = card("손자", "legatee", { isGenerationSkipBeneficiary: true });
const foundation = card("재단", "corporate", { isForProfit: false });
const mother = card("모", "lineal_ascendant", { birthDate: "1937-01-01" });

const split = (o: Record<string, number>) => Object.entries(o).map(([heirId, amount]) => ({ heirId, amount }));
const item = (id: string, to?: Record<string, number>, value = 0): EstateItem =>
  ({
    id, category: "cash", name: id,
    marketValue: to ? Object.values(to).reduce((a, b) => a + b, 0) : value,
    ...(to ? { heirAllocations: split(to) } : {}),
  }) as EstateItem;
const debt = (to: Record<string, number>, category: DebtItem["category"] = "financial"): DebtItem =>
  ({ id: `d-${category}`, category, name: "채무", amount: Object.values(to).reduce((a, b) => a + b, 0), heirAllocations: split(to) }) as DebtItem;
const donated = (to: Record<string, number>) => {
  const amount = Object.values(to).reduce((a, b) => a + b, 0);
  return { ruleId: "inh_public_interest", claimedAmount: amount, heirAllocations: split(to) };
};

function run(deathDate: string, heirs: Heir[], estateItems: EstateItem[], over: Partial<InheritanceTaxInput> = {}, deduction = {}) {
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs, ...deduction }, creditInput: { isFiledOnTime: true }, ...over,
  } as InheritanceTaxInput);
  const limit = r.deductionDetail.deductionLimitDetail!;
  return { finalTax: r.finalTax, limit, warnings: r.warnings ?? [], spouse: r.deductionDetail.spouseDeduction };
}

describe("채무를 떠안은 수유자 (N-08 · 재산세과-3553)", () => {
  it("유증 4억 − 인수 채무 3억 = 1억만 뺀다", () => {
    const items = [item("가", { 조카: 4 * E }), item("나", { 자녀: 6 * E })];
    const r = run("2026-06-01", [child, nephew], items, { debtItems: [debt({ 조카: 3 * E })] });
    expect(r.limit).toMatchObject({ legateeAmountNonHeir: 1 * E, ceiling: 595_000_000 });
    expect(r.finalTax).toBe(28_130_000);
    expect(suggestSection24Amounts(items, [child, nephew], [debt({ 조카: 3 * E })], { deathDate: "2026-06-01" }).legatee.value).toBe(1 * E);
  });

  it("배우자공제 한도의 B항도 같은 금액 + 「확인 필요」 고지 (사용자 결정)", () => {
    const items = [item("가", { 조카: 20 * E }), item("나", { 배우자: 20 * E }), item("다", { 자녀: 10 * E })];
    const r = run("2026-06-01", [spouse, child, card("자녀2", "child"), nephew], items, { debtItems: [debt({ 조카: 15 * E })] });
    expect(r.spouse).toBe(1_285_714_285); // (50 − 15 − 5)억 × 3/7
    expect(r.finalTax).toBe(508_002_857);
    expect(r.warnings.some((w) => w.includes("§19①은 직접 다룬 해석례를 찾지 못했습니다(확인 필요)"))).toBe(true);
  });

  it("맡은 장례비는 종합한도에서만 뺀다 — 배우자 한도의 A항은 장례비를 빼지 않는다", () => {
    const items = [item("가", { 조카: 4 * E }), item("나", { 배우자: 6 * E })];
    const r = run("2026-06-01", [spouse, child, nephew], items, { debtItems: [debt({ 조카: 10_000_000 }, "funeral")] });
    expect(r.limit.legateeAmountNonHeir).toBe(390_000_000);
    expect(r.warnings.some((w) => w.includes("확인 필요") && w.includes("§19①은"))).toBe(false);
  });

  it("떠안은 채무가 받은 재산보다 크면 0에서 멈춘다", () => {
    const items = [item("가", { 조카: 1 * E }), item("나", { 자녀: 9 * E })];
    expect(run("2026-06-01", [child, nephew], items, { debtItems: [debt({ 조카: 3 * E })] }).limit.legateeAmountNonHeir).toBe(0);
  });
});

describe("공익법인에 유증한 불산입 재산 (N-07 · 제도46014-10995)", () => {
  it("과세가액에 없는 재산을 다시 빼지 않는다", () => {
    const items = [item("가", { 재단: 4 * E }), item("나", { 자녀: 6 * E })];
    const r = run("2026-06-01", [child, foundation], items, { exemptions: [donated({ 재단: 4 * E })] as never });
    expect(r.limit).toMatchObject({ legateeAmountNonHeir: 0, ceiling: 595_000_000 });
    expect(r.finalTax).toBe(9_215_000);
  });
});

describe("상속포기로 다음 순위가 받은 재산 (§24 2호 · N-42)", () => {
  it("자녀 전원 포기 → 직계존속이 받은 재산을 자동으로 뺀다", () => {
    const r = run("2026-06-01", [renounced, mother], [item("가", undefined, 10 * E)]);
    expect(r.limit).toMatchObject({ legateeAmountNonHeir: 0, heirWaiverAmount: 995_000_000, ceiling: 0 });
  });

  it("직접 입력한 2호가 손자녀 수유자 몫이면 1호에서 다시 빼지 않는다", () => {
    const heirs = [spouse, renounced, grandchild];
    const items = [item("가", { 배우자: 6 * E }), item("나", { 손자: 4 * E })];
    const typed = run("2026-06-01", heirs, items, {}, { heirWaiverAmount: 4 * E });
    expect(typed.limit).toMatchObject({ legateeAmountNonHeir: 0, heirWaiverAmount: 4 * E, ceiling: 595_000_000 });
    const blank = run("2026-06-01", heirs, items);
    expect(blank.limit).toMatchObject({ legateeAmountNonHeir: 4 * E, heirWaiverAmount: 0, ceiling: 595_000_000 });
    expect(typed.finalTax).toBe(blank.finalTax);
  });

  it("2호를 상속인이 받았으면 제3자 유증은 그대로 뺀다", () => {
    const items = [item("가", { 모: 10 * E }), item("나", { 손자: 3 * E })];
    expect(run("2026-06-01", [mother, grandchild], items, {}, { heirWaiverAmount: 10 * E }).limit.legateeAmountNonHeir).toBe(3 * E);
  });
});

describe("§24 3호", () => {
  const gift = { giftDate: "2022-01-01", giftAmount: 10 * E, giftTaxPaid: 0, doneeId: "자녀", isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant" };
  it("공제 합계 0은 0원이다 (N-43 · 사용자 결정)", () => {
    const at = (deduction: object) =>
      run("2026-06-01", [child], [item("가", undefined, 6 * E)], { preGiftsWithin10Years: [gift] as never }, deduction).limit;
    expect(at({ priorGiftDeductionTotal: 0 }).ceiling).toBe(595_000_000);
    expect(at({}).ceiling).toBe(645_000_000);
  });
  it("과세가액 5억 이하면 단서로 빼지 않았다고 표시한다 (N-130)", () => {
    const small = { ...gift, giftAmount: 1 * E };
    const at = (value: number) =>
      run("2026-06-01", [child], [item("가", undefined, value)], { preGiftsWithin10Years: [small] as never }).limit;
    expect(at(3 * E)).toMatchObject({ netPriorGiftDeducted: 0, priorGiftSkippedByProviso: true });
    expect(at(6 * E).priorGiftSkippedByProviso).toBeUndefined();
  });
});

describe("상속인이 없는 구성 (N-99)", () => {
  it("받는 사람을 고르지 않은 재산이 있으면 막는다", () => {
    expect(undividedWithoutHeirIssue([item("토지", undefined, E)], [nephew])).toContain("「토지」");
    expect(undividedWithoutHeirIssue([item("토지", { 조카: E })], [nephew])).toBeNull();
    expect(undividedWithoutHeirIssue([item("토지", undefined, E)], [child, nephew])).toBeNull();
    expect(undividedWithoutHeirIssue([item("토지", undefined, E)], [])).toBeNull(); // 상속인 0명은 다른 오류가 알린다
  });
});
