/**
 * 「민법상 상속인인가」 판정 통일 anchor (N-09·N-10·N-14·N-42·N-74·N-86 · 대법원 2020그42)
 *
 * 계획서: docs/00-pm/inheritance-statutory-heir-predicate.plan.md §4
 */
import { describe, expect, it } from "vitest";

import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";
import { deriveCohabitHouseStdPrice } from "@/lib/calc/inheritance-deduction-suggest";
import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import { deriveIsHeirFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { isLowerRankHeir } from "@/lib/calc/prior-gift-donee-derive";
import { nonPayerAllocationIssues } from "@/lib/calc/inheritance-required-inputs";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { heirStatusOf } from "@/lib/calc/heir-status";
import { resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import { nextRankHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { undividedWithoutHeirIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceDeductionInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const card = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id, relation, name: id, birthDate: "1980-01-01", gender: "male", ...over,
});
const spouse = card("배우자", "spouse", { birthDate: "1950-01-01" });
const child = card("자녀", "child");
const child2 = card("자녀2", "child");
const gaveUp = (h: Heir): Heir => ({ ...h, isHeir: false });
const mother = card("모", "lineal_ascendant", { birthDate: "1937-01-01" });
const sibling = card("형제", "sibling");
const grandchild = card("손자", "legatee", { isGenerationSkipBeneficiary: true, birthDate: "2000-01-01" });

const split = (o: Record<string, number>) => Object.entries(o).map(([heirId, amount]) => ({ heirId, amount }));
const item = (id: string, value: number, allocs?: Record<string, number>, over: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: value, ...(allocs ? { heirAllocations: split(allocs) } : {}), ...over }) as EstateItem;

function run(deathDate: string, heirs: Heir[], estateItems: EstateItem[], deduction: Partial<InheritanceDeductionInput> = {}) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs, ...deduction }, creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
}
const shareOf = (heirs: Heir[]) => {
  const l = computeLegalShares(heirs);
  return Object.fromEntries(l.shares.map((s) => [s.heirId, `${s.numerator}/${l.denominator}`]));
};
const ids = (heirs: Heir[]) => [...statutoryHeirIds(heirs)].sort();

describe("판정 규칙", () => {
  it("앞 순위가 있으면 뒤 순위 카드는 상속인이 아니다", () => {
    expect(ids([spouse, sibling])).toEqual(["배우자"]);
    expect(ids([child, mother])).toEqual(["자녀"]);
    expect(ids([spouse, child, mother, sibling, card("사촌", "other", { isHeir: true })])).toEqual(["배우자", "자녀"]);
    expect(ids([mother, sibling])).toEqual(["모"]);
    expect(ids([sibling])).toEqual(["형제"]);
  });

  it("상속포기자는 상속인이다 (상증법 §2 4호) — 포기하지 않았어도 상속인이 아니었을 사람은 아니다", () => {
    expect(ids([spouse, gaveUp(child), child2])).toEqual(["배우자", "자녀", "자녀2"]);
    expect(ids([gaveUp(spouse), child])).toEqual(["배우자", "자녀"]);
    expect(ids([child, gaveUp(mother)])).toEqual(["자녀"]);
    expect(ids([gaveUp(child), gaveUp(mother), sibling])).toEqual(["모", "자녀", "형제"]); // 1·2순위가 차례로 포기
  });

  it("배우자 + 자녀 전원 포기 → 배우자 단독 (대법원 2020그42) — 직계존속·손자녀가 있어도 같다", () => {
    expect(shareOf([spouse, gaveUp(child), gaveUp(child2), mother, grandchild])).toEqual({ 배우자: "1/1" });
    expect(shareOf([spouse, gaveUp(child), child2])).toEqual({ 배우자: "3/5", 자녀2: "2/5" });
  });

  it("배우자가 없거나 함께 포기하면 손자녀가 1순위로 상속한다 (민법 §1000②)", () => {
    const g2 = { ...grandchild, id: "손녀" };
    expect(shareOf([gaveUp(child), grandchild, g2, mother])).toEqual({ 손자: "1/2", 손녀: "1/2" });
    expect(shareOf([gaveUp(spouse), gaveUp(child), grandchild])).toEqual({ 손자: "1/1" });
    expect(shareOf([child, grandchild])).toEqual({ 자녀: "1/1" });
    expect(shareOf([gaveUp(child), mother])).toEqual({ 모: "1/1" });
  });

  it("사망한 자녀의 대습 그룹이 있으면 자녀 전원 포기가 아니다", () => {
    const sub = card("대습", "other", { isHeir: false, substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant" });
    expect(shareOf([spouse, gaveUp(child), sub, mother])).toEqual({ 배우자: "3/5", 대습: "2/5" });
  });

  it("대습상속을 켠 손자녀 수유자 카드는 상속인이다 (법정상속분은 계산하지 못한다)", () => {
    const g = { ...grandchild, isSubstituteInheritance: true };
    expect(ids([child, g])).toEqual(["손자", "자녀"]);
    expect(shareOf([child, g])).toEqual({ 자녀: "1/1" });
  });

  it("포기로 상속인이 된 사람 (§24①2호)", () => {
    expect([...nextRankHeirIds([gaveUp(child), mother])]).toEqual(["모"]);
    expect([...nextRankHeirIds([gaveUp(child), child2])]).toEqual([]);
    expect([...nextRankHeirIds([spouse, gaveUp(child)])]).toEqual([]);
    expect([...nextRankHeirIds([mother])]).toEqual([]);
  });
});

describe("상속공제", () => {
  it("배우자 + 형제자매 — 배우자 단독이라 일괄공제가 없다 (§21②)", () => {
    expect(run("2025-06-01", [spouse, sibling], [item("현금", 60 * E)]).finalTax).toBe(929_260_000);
  });

  it("자녀 + 형제자매 유증 6억 — §24①1호로 뺀다", () => {
    const r = run("2026-06-01", [child, sibling], [item("가", 3 * E, { 자녀: 3 * E }), item("나", 6 * E, { 형제: 6 * E })]);
    expect(r.finalTax).toBe(116_400_000);
    expect(suggestSection24Amounts([item("나", 6 * E, { 형제: 6 * E })], [child, sibling]).legatee.value).toBe(6 * E);
  });

  it("자녀 6명 + 모(1937년생) 카드 — 연로자공제 없음(동거가족으로 넣어야 한다)", () => {
    const kids = Array.from({ length: 6 }, (_, i) => card(`자녀${i}`, "child"));
    expect(run("2025-06-01", [...kids, mother], [item("현금", 30 * E)]).finalTax).toBe(812_860_000);
    const dep = { id: "d", relation: "lineal_ascendant" as const, name: "모", birthDate: "1937-01-01" };
    expect(run("2025-06-01", [...kids, mother], [item("현금", 30 * E)], { cohabitantDependents: [dep] }).finalTax).toBe(793_460_000);
  });

  it("배우자 20억·자녀 10억·모 유증 20억 — 모를 수유자로 넣은 것과 같다 (§19 B)", () => {
    const items = [item("가", 20 * E, { 배우자: 20 * E }), item("나", 10 * E, { 자녀: 10 * E }), item("다", 20 * E, { 모: 20 * E })];
    const r = run("2026-06-10", [spouse, child, child2, mother], items);
    expect(r.finalTax).toBe(1_110_303_571);
    const asLegatee = run("2026-06-10", [spouse, child, child2, { ...mother, relation: "legatee" }], items);
    expect(asLegatee.finalTax).toBe(r.finalTax);
    // 상속인이 아닌 사람에게 배분하면 막고 수유자로 바꾸게 한다(사용자 결정 2026-12-25) — 바꾼 카드의 배부 합은 결정세액이다
    expect(nonPayerAllocationIssues({ heirs: [spouse, child, child2, mother], estateItems: items })).toHaveLength(1);
    const per = Object.values(asLegatee.heirAllocationResult?.perHeir ?? {});
    expect(per.reduce((s, h) => s + h.finalTax, 0)).toBe(asLegatee.finalTax);
  });

  it("배우자 + 며느리(장애인) — 비상속인은 장애인공제 대상이 아니다 (§20①4호)", () => {
    const inLaw = card("며느리", "other", { isHeir: false, isDisabled: true, gender: "female", birthDate: "1985-01-01" });
    expect(run("2025-06-01", [spouse, inLaw], [item("현금", 60 * E)]).finalTax).toBe(929_260_000);
  });

  it("상속포기한 자녀는 §21②에서 상속인으로 센다 — 일괄공제 유지 (재삼46014-2305)", () => {
    expect(run("2025-06-01", [spouse, gaveUp(child)], [item("현금", 60 * E)]).finalTax).toBe(812_860_000);
  });
});

describe("동거주택공제 (§23의2) — 손자녀", () => {
  const house = (to: string) =>
    item("주택", 6 * E, { [to]: 6 * E }, { category: "real_estate_apartment", isCohabitantHouse: true });
  const live = { isCohabitant: true, cohabitStartDate: "2010-01-01", birthDate: "1985-01-01" };
  const deduct = (heirs: Heir[]) =>
    run("2025-06-01", heirs, [house("손자"), item("현금", 30 * E)], { cohabitHouseStdPrice: 6 * E }).deductionDetail.cohabitationDeduction;

  it("자녀가 살아 있으면 상속인이 아니라 0", () => {
    expect(deduct([child, { ...grandchild, ...live }])).toBe(0);
  });
  it("대습상속인이면 6억", () => {
    expect(deduct([child, { ...grandchild, ...live, isSubstituteInheritance: true }])).toBe(6 * E);
  });
  it("자녀 전원이 포기해 상속인이 된 손자녀도 6억", () => {
    expect(deduct([gaveUp(child), { ...grandchild, ...live }])).toBe(6 * E);
  });
});

describe("반박 검증에서 나온 것 (2026-12-25)", () => {
  const gift = (doneeId: string) => ({
    giftDate: "2023-03-01", giftAmount: 5 * E, giftTaxBase: 4.5 * E, giftTaxPaid: 80_000_000, doneeId, isHeir: false,
    beneficiaryType: "legatee" as const, doneeRelation: "lineal_descendant" as const,
  });
  const withGift = (heirs: Heir[], estateItems: EstateItem[]) =>
    calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-10", estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      preGiftsWithin10Years: [gift("모")], heirs, deductionInput: { heirs },
      creditInput: { isFiledOnTime: true, priorGifts: [gift("모")] },
    } as unknown as InheritanceTaxInput);

  it("상속인이 아닌 직계존속은 상속포기를 켜도 납세의무자가 아니다 — §27 분모와 결정세액이 같다", () => {
    const items = [item("가", 15 * E, { 자녀: 15 * E }), item("나", 5 * E, { 손자: 5 * E })];
    const off = withGift([child, grandchild, mother], items);
    const on = withGift([child, grandchild, gaveUp(mother)], items);
    expect(on.generationSkipSurcharge).toBe(off.generationSkipSurcharge);
    expect(on.finalTax).toBe(off.finalTax);
    expect(on.heirAllocationResult?.perHeir["모"]?.finalTax).toBe(0);
  });

  it("추정상속재산도 다음 순위가 받은 재산이다 — §24 2호에 들어가 공제가 남지 않는다 (§15①)", () => {
    const heirs = [gaveUp(child), mother];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-10", estateItems: [item("현금", 10 * E)], funeralExpense: 0,
      funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [], heirs, deductionInput: { heirs },
      presumedItems: [{ id: "p", category: "deposit", amountWithin1Y: 6 * E, amountWithin2Y: 0, verifiedUseAmount: 0 }],
      creditInput: { isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    const limit = r.deductionDetail.deductionLimitDetail!;
    expect(limit.taxableEstateValue).toBe(1_475_000_000); // 10억 + 가산 4.8억 − 장례비 5백만
    expect(limit.heirWaiverAmount).toBe(1_475_000_000);
    expect(limit.limitedDeduction).toBe(0);
  });

  it("상속인이 아니게 된 손자녀의 동거 표시만 남아 있으면 4단계가 동거 상속인이 없다고 알린다", () => {
    const house = item("주택", 6 * E, { 손자: 6 * E }, { category: "real_estate_apartment", isCohabitantHouse: true });
    const g = { ...grandchild, isCohabitant: true, cohabitStartDate: "2010-01-01" };
    expect(deriveCohabitHouseStdPrice([house], [child, g], "2025-06-01").notes?.join()).toContain("동거로 표시된 자녀 상속인이 없습니다");
    expect(deriveCohabitHouseStdPrice([house], [gaveUp(child), g], "2025-06-01").notes).toBeUndefined();
  });

  it("부표 2 — 상속인이 된 손자녀의 시트는 재산구분 A11 · 관계 「손자녀」", () => {
    const heirs = [gaveUp(child), grandchild];
    const items = [item("현금", 10 * E, { 손자: 10 * E })];
    const sheet = buildBuppyo2Data(run("2026-06-10", heirs, items), heirs, items, []).find((d) => d.heirId === "손자")!;
    expect(sheet.sectionA.relation).toBe("손자녀");
    expect(sheet.itemRows.map((r) => r.kindCode)).toEqual(["A11"]);
  });

  it("원래 순위를 고르지 않은 대습상속인뿐이면 순위를 고르라고 알린다", () => {
    const sub = card("대습", "other", { isHeir: false, substituteGroupId: "g" });
    expect(undividedWithoutHeirIssue([item("현금", E)], [sub])).toContain("원래 상속순위");
  });
});

describe("가업·영농·사전증여", () => {
  it("가업상속인 후보는 상속인만 (N-74)", () => {
    expect(resolveFamilyBusinessHeirId([child, grandchild], undefined)).toBe("자녀");
    expect(resolveFamilyBusinessHeirId([spouse, sibling], undefined)).toBe("배우자");
  });

  it("수유자가 받은 영농자산은 빼고, 자격자를 정하지 않아도 같다 (N-86)", () => {
    const farm = item("농지", 10 * E, { 자녀: 5 * E, 손자: 5 * E }, { category: "real_estate_land", farmingCategory: "farmland" });
    const farming = {
      type: "personal" as const, decedentEightYearFarming: true, decedentResidenceMet: true,
      heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true,
    };
    const heirs = [child, grandchild];
    expect(suggestFarmingAssetValue([farm], farming, "2025-06-01", heirs).value).toBe(5 * E);
    expect(suggestFarmingAssetValue([farm], { ...farming, qualifiedHeirIds: ["자녀", "손자"] }, "2025-06-01", heirs).value).toBe(5 * E);
  });

  it("뒤 순위 친족에게 한 사전증여는 5년 (§13①2호)", () => {
    expect(deriveIsHeirFromHeir(mother, [child, mother])).toBe(false);
    expect(deriveIsHeirFromHeir(mother, [mother])).toBe(true);
    expect(deriveIsHeirFromHeir(gaveUp(child), [spouse, gaveUp(child)])).toBe(true);
  });
});

describe("1단계 안내", () => {
  it("지위가 카드 종류와 다를 때만 알린다", () => {
    expect(isLowerRankHeir(sibling, [spouse, sibling])).toBe(true);
    expect(isLowerRankHeir(gaveUp(mother), [child, gaveUp(mother)])).toBe(true); // 포기를 켜도 상속인이 아니다
    expect(heirStatusOf(gaveUp(mother), [child, gaveUp(mother)])).toBeNull();
    expect(isLowerRankHeir(gaveUp(child), [spouse, gaveUp(child)])).toBe(false);
    expect(heirStatusOf(spouse, [spouse, sibling])).toBeNull();
    expect(heirStatusOf(gaveUp(child), [spouse, gaveUp(child)])).toEqual({ badge: "상속포기" });
    // 배우자가 없고 자녀가 모두 포기 — 손자녀를 어떻게 넣는지 · 포기한 자녀가 있는데 남은 「자녀」 카드 — 손자녀일 수 있다
    expect(heirStatusOf(gaveUp(child), [gaveUp(child)])).toEqual({ badge: "상속포기", notice: expect.stringContaining("「세대생략 할증 대상」을 켜세요") });
    const second = card("손자를 자녀로", "child");
    expect(heirStatusOf(second, [gaveUp(child), second])).toEqual({ notice: expect.stringContaining("손자녀이면 「관계 변경」에서 수유자로") });
    expect(heirStatusOf(gaveUp(child), [gaveUp(child), second])).toEqual({ badge: "상속포기" });
    expect(heirStatusOf(second, [spouse, gaveUp(child), second])).toBeNull();
    expect(heirStatusOf(second, [child, second])).toBeNull();
    expect(heirStatusOf(grandchild, [child, grandchild])).toBeNull();
    expect(heirStatusOf(grandchild, [gaveUp(child), grandchild])).toMatchObject({ badge: "상속인" });
    expect(heirStatusOf(card("며느리", "other", { isHeir: false }), [child])).toBeNull();
    // 「기타」 상속인은 손자녀일 수 있다 — 그러면 할증이 빠진다
    const cousin = card("사촌", "other", { isHeir: true });
    for (const heirs of [[gaveUp(child), cousin], [cousin]])
      expect(heirStatusOf(cousin, heirs)).toEqual({ notice: expect.stringContaining("손자녀를 이 카드로 넣으면 세대생략 할증(상증법 §27)이 빠집니다") });
    expect(heirStatusOf(cousin, [child, cousin])).toBeNull();
    const nephew = card("조카", "other", { substituteGroupId: "g", substituteForRelation: "sibling", substituteRole: "descendant" });
    expect(heirStatusOf(nephew, [gaveUp(child), nephew])).toBeNull();
  });
});
