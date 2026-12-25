/**
 * 영농상속공제 — 자격 상속인·평가액 anchor (N-24·N-25·N-26·N-29)
 *
 * 계획서: docs/00-pm/inheritance-farming-deduction-high-fix.plan.md §1
 * 화면이 엔진에 보내는 값(`suggestFarmingAssetValue`)과 엔진 계산을 함께 본다 — 엔진은 영농재산가액을 다시 만들지 않는다.
 */
import { describe, expect, it } from "vitest";

import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";
import { evaluateFarmingForDeduction } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { FarmingHeirAssessment, FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const heirs: Heir[] = [
  { id: "a", relation: "child", name: "갑", birthDate: "1980-01-01" },
  { id: "b", relation: "child", name: "을", birthDate: "1982-01-01" },
];
const decedentOk: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: false,
  heirTwoYearFarming: false,
  heirResidenceMet: false,
};
const allOk: FarmingInheritanceInput = { ...decedentOk, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true };
const assess = (heirId: string, ok: boolean, over: Partial<FarmingHeirAssessment> = {}): FarmingHeirAssessment => ({
  heirId, heirIsAdult: ok, heirTwoYearFarming: ok, heirResidenceMet: ok, ...over,
});
const split = (o: Record<string, number>) => Object.entries(o).map(([heirId, amount]) => ({ heirId, amount }));
const farm = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "f", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 10 * E, ...over }) as EstateItem;
const cash = { id: "z", category: "cash", name: "현금", marketValue: 20 * E } as EstateItem;

function run(deathDate: string, estateItems: EstateItem[], farming: FarmingInheritanceInput, typed?: number) {
  const s = suggestFarmingAssetValue(estateItems, farming, deathDate, heirs);
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs,
    deductionInput: { heirs, farming, farmingAssetValue: typed ?? (s.value > 0 ? s.value : undefined) },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
  return { value: s.value, notes: s.notes ?? [], deduction: r.deductionDetail.farmingDeduction, detail: r.deductionDetail.farmingDetail, finalTax: r.finalTax };
}

describe("자격 충족 상속인 0명 (N-24)", () => {
  it("협의분할이 없어도 공제하지 않는다", () => {
    const r = run("2025-06-01", [farm(), cash], { ...allOk, qualifiedHeirIds: [] });
    expect(r).toMatchObject({ value: 0, deduction: 0, finalTax: 812_860_000 });
    expect(r.detail?.ineligibleReasons.join()).toContain("자격 충족 상속인 0명");
    expect(r.notes.some((n) => n.includes("법정상속분"))).toBe(false); // 자격자가 없는 것과 몫이 없는 것은 다르다
  });

  it("가액을 직접 입력해도 공제하지 않는다", () => {
    expect(run("2025-06-01", [farm(), cash], { ...allOk, qualifiedHeirIds: [] }, 10 * E).deduction).toBe(0);
  });

  it("상속인별 평가에서 모두 미충족이어도 같다", () => {
    const farming = { ...allOk, heirAssessments: [assess("a", false), assess("b", false)] };
    expect(run("2025-06-01", [farm(), cash], farming)).toMatchObject({ value: 0, deduction: 0, finalTax: 812_860_000 });
  });

});

describe("일부만 자격이고 협의분할이 없는 자산 — 자격자의 법정상속분만 (Q-1 사용자 결정 2026-12-25)", () => {
  const value = (items: EstateItem[], ids: string[], hs: Heir[], deathDate = "2025-06-01") =>
    suggestFarmingAssetValue(items, { ...allOk, qualifiedHeirIds: ids }, deathDate, hs);
  const spouse: Heir = { id: "s", relation: "spouse", name: "병", birthDate: "1950-01-01" };

  it("자녀 2명 중 갑만 자격 — 10억의 1/2 + 가정을 알린다", () => {
    const r = run("2025-06-01", [farm(), cash], { ...allOk, qualifiedHeirIds: ["a"] });
    expect(r).toMatchObject({ value: 5 * E, deduction: 5 * E, finalTax: 618_860_000 });
    expect(r.notes.some((n) => n.includes("법정상속분(1/2)"))).toBe(true);
  });

  it("상속인별 평가로 갑만 자격이어도 같다", () => {
    const farming = { ...decedentOk, heirAssessments: [assess("a", true), assess("b", false)] };
    expect(run("2025-06-01", [farm(), cash], farming)).toMatchObject({ value: 5 * E, finalTax: 618_860_000 });
  });

  it("배우자가 있으면 3 : 2 : 2 (민법 §1009②)", () => {
    expect(value([farm()], ["a"], [spouse, ...heirs]).value).toBe(285_714_285); // 10억 × 2/7
    expect(value([farm()], ["s", "a"], [spouse, ...heirs]).value).toBe(714_285_714); // 10억 × 5/7
  });

  it("상속을 포기한 사람과 수유자는 법정상속분이 없다 — 나누지 않은 자산은 0", () => {
    const renounced: Heir = { id: "c", relation: "child", name: "정", birthDate: "1984-01-01", isHeir: false };
    const r = value([farm()], ["c"], [...heirs, renounced]);
    expect(r.value).toBe(0);
    expect(r.notes?.some((n) => n.includes("법정상속분이 없어") && n.includes("0원으로 넣었습니다"))).toBe(true);
    expect(r.breakdown.join()).not.toContain("0/2");
  });

  it("비율은 약분해 적는다 — 자녀 4명 중 2명이면 1/2", () => {
    const more: Heir[] = ["c", "d"].map((id) => ({ id, relation: "child", name: id, birthDate: "1984-01-01" }));
    const r = value([farm()], ["a", "b"], [...heirs, ...more]);
    expect(r.value).toBe(5 * E);
    expect(r.notes?.some((n) => n.includes("법정상속분(1/2)"))).toBe(true);
  });

  it("상속인 모두가 자격이면 전액이고 안내를 내지 않는다", () => {
    const r = value([farm()], ["a", "b"], heirs);
    expect(r.value).toBe(10 * E);
    expect(r.notes?.some((n) => n.includes("법정상속분"))).toBeFalsy();
  });

  it("나눈 자산은 받은 금액, 나누지 않은 자산만 법정상속분", () => {
    const divided = farm({ id: "f2", name: "농지2", heirAllocations: split({ a: 3 * E, b: 7 * E }) });
    expect(value([divided, farm()], ["a"], heirs).value).toBe(8 * E); // 3억 + 10억 × 1/2
  });

  it("담보채무도 같은 비율로 뺀다 (2026.2.27. 이후)", () => {
    const mortgaged = farm({ mortgageAmount: 4 * E });
    expect(value([mortgaged], ["a"], heirs, "2026-06-01").value).toBe(3 * E); // (10억 − 4억) × 1/2
    expect(value([mortgaged], ["a"], heirs).value).toBe(5 * E);
  });

  it("영농법인 주식은 사업무관자산을 뺀 가액에 곱한다", () => {
    const stock = farm({
      category: "unlisted_stock", farmingCategory: "corporate_stock",
      corporateTotalAssets: 30 * E, corporateNonBusinessAssets: { nonBusinessLand: 12 * E },
    });
    // 법인 주식은 「법인 영농」 유형에서만 넣는다 (§16⑤2호)
    const corporate: FarmingInheritanceInput = { ...allOk, type: "corporate", qualifiedHeirIds: ["a"] };
    expect(suggestFarmingAssetValue([stock], corporate, "2025-06-01", heirs).value).toBe(3 * E); // 10억 × 18/30 × 1/2
  });
});

describe("상속인별 평가 (N-25)", () => {
  it("모두 자격이면 전액이고 법정상속분 안내를 내지 않는다", () => {
    const farming = { ...decedentOk, heirAssessments: [assess("a", true), assess("b", true)] };
    const r = run("2025-06-01", [farm(), cash], farming);
    expect(r.deduction).toBe(10 * E);
    expect(r.notes.some((n) => n.includes("법정상속분"))).toBe(false);
  });

  it("일괄 칸이 비어 있어도 충족한 상속인이 받은 5억을 공제한다", () => {
    const farming = { ...decedentOk, heirAssessments: [assess("a", true), assess("b", false)] };
    const r = run("2025-06-01", [farm({ heirAllocations: split({ a: 5 * E, b: 5 * E }) }), cash], farming);
    expect(r).toMatchObject({ value: 5 * E, deduction: 5 * E, finalTax: 618_860_000 });
    expect(r.detail).toMatchObject({ eligible: true, qualifiedHeirCount: 1, totalHeirCount: 2 });
  });

  it("농지 20억을 충족한 상속인이 전부 받으면 20억", () => {
    const farming = { ...decedentOk, heirAssessments: [assess("a", true), assess("b", false)] };
    const r = run("2026-06-10", [farm({ marketValue: 20 * E, heirAllocations: split({ a: 20 * E }) })], farming);
    expect(r).toMatchObject({ deduction: 20 * E, finalTax: 0 });
  });

  it("피상속인 요건은 상속인별 평가를 켜도 공통으로 본다", () => {
    const farming = { ...decedentOk, decedentEightYearFarming: false, heirAssessments: [assess("a", true)] };
    const r = evaluateFarmingForDeduction(farming, "2025-06-01");
    expect(r.eligible).toBe(false);
    expect(r.reasons).toEqual(["§16②1호가 — 피상속인 8년 직접 영농 종사 미충족"]);
  });

  it("일괄 3,700만원 칸은 피상속인 것 — 상속인별 값과 섞지 않는다", () => {
    const heirOnly = { ...decedentOk, heirAssessments: [assess("a", true), assess("b", true, { hasDisqualifyingIncome: true })] };
    expect(run("2025-06-01", [farm({ heirAllocations: split({ a: 5 * E, b: 5 * E }) }), cash], heirOnly).deduction).toBe(5 * E);
    const decedent = { ...heirOnly, hasDisqualifyingIncome: true };
    const r = run("2025-06-01", [farm({ heirAllocations: split({ a: 5 * E, b: 5 * E }) }), cash], decedent);
    expect(r).toMatchObject({ value: 0, deduction: 0 });
    expect(r.detail?.ineligibleReasons.join()).toContain("피상속인 사업소득금액+총급여 3,700만원");
  });

  it("자격자를 직접 지정하면 그 지정을 쓴다", () => {
    const farming = { ...decedentOk, heirAssessments: [assess("a", false), assess("b", false)], qualifiedHeirIds: ["b"] };
    const r = run("2025-06-01", [farm({ heirAllocations: split({ a: 7 * E, b: 3 * E }) }), cash], farming);
    expect(r).toMatchObject({ value: 3 * E, deduction: 3 * E });
    expect(r.detail?.qualifiedHeirCount).toBe(1); // 자동 도출 0명이 아니라 직접 지정한 1명
    expect(r.detail?.totalHeirCount).toBeUndefined(); // 평가 목록 밖의 상속인도 고를 수 있어 견주지 않는다
  });
});

describe("영농법인 주식의 사업무관자산 (N-26)", () => {
  const corporate: FarmingInheritanceInput = {
    ...allOk, type: "corporate", decedentCorporateMet: true, heirCorporateOfficer: true, qualifiedHeirIds: ["a"],
  };
  const stock = (allocs: Record<string, number>) =>
    ({
      id: "s", category: "unlisted_stock", name: "영농법인 주식", marketValue: 10 * E, farmingCategory: "corporate_stock",
      corporateTotalAssets: 30 * E, corporateNonBusinessAssets: { nonBusinessLand: 12 * E }, heirAllocations: split(allocs),
    }) as EstateItem;

  it("전부 받으면 10억 × (18 ÷ 30) = 6억", () => {
    expect(run("2025-06-01", [stock({ a: 10 * E }), cash], corporate)).toMatchObject({ value: 6 * E, deduction: 6 * E, finalTax: 580_060_000 });
  });

  it("절반만 받으면 3억", () => {
    expect(run("2025-06-01", [stock({ a: 5 * E, b: 5 * E }), cash], corporate).value).toBe(3 * E);
  });

  it("주식에서는 담보채무를 빼지 않는다 (§16⑤2호 — 1호만 뺀다)", () => {
    const pledged = { ...stock({ a: 10 * E }), mortgageAmount: 2 * E };
    expect(suggestFarmingAssetValue([pledged], corporate, "2026-06-01").value).toBe(6 * E);
  });
});

describe("담보채권이 기준시가보다 큰 농지 (N-29)", () => {
  const mortgaged = farm({ marketValue: undefined, standardPrice: 5 * E, mortgageAmount: 8 * E });

  it("상속재산에 넣은 8억을 영농재산가액으로 쓴다 (2026.2.27. 전 — 담보채무 차감 규정 없음)", () => {
    expect(run("2025-06-01", [mortgaged, cash], allOk)).toMatchObject({ value: 8 * E, deduction: 8 * E, finalTax: 424_860_000 });
  });

  it("담보채무는 자산마다 빼고 0에서 멈춘다 (2026.2.27. 이후)", () => {
    const other = farm({ id: "f2", name: "농지2" });
    expect(run("2026-06-01", [mortgaged, other, cash], allOk)).toMatchObject({ value: 10 * E, deduction: 10 * E, finalTax: 735_260_000 });
  });

  it("신용보증분을 뺀 담보채권만큼 뺀다 — 한 자산의 채무가 다른 자산을 줄이지 않는다", () => {
    // 농지1: max(5억, 8억 − 보증 4억) = 5억 − 4억 = 1억 · 농지2: 10억
    const items = [{ ...mortgaged, creditGuaranteeAmount: 4 * E }, farm({ id: "f2", name: "농지2" })];
    expect(suggestFarmingAssetValue(items, allOk, "2026-06-01").value).toBe(11 * E);
  });

  it("임대보증금도 평가액을 올린 만큼 뺀다 (2026.2.27. 이후 · 확인 필요 안내)", () => {
    const leased = farm({ marketValue: undefined, standardPrice: 5 * E, leaseDeposit: 8 * E });
    const after = suggestFarmingAssetValue([leased], allOk, "2026-06-01");
    expect(after.value).toBe(0);
    expect(after.notes?.some((n) => n.includes("임대보증금") && n.includes("확인 필요"))).toBe(true);
    expect(suggestFarmingAssetValue([leased], allOk, "2025-06-01").value).toBe(8 * E);
  });
});
