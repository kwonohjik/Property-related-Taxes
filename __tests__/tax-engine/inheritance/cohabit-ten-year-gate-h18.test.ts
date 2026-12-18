/**
 * Anchor — H-18 §23의2①1호 동거주택 상속공제 10년 요건 차단
 *
 * §23의2①1호(mst 276123): 피상속인과 상속인이 상속개시일부터 소급 10년 이상(미성년 기간 제외) 계속
 *   동거. 종전: cohabitStartDate 입력 시 동거연수(meetsRequirement)를 echo·경고만 하고 공제는 전액
 *   적용(10년 미충족도 공제) → 과다공제.
 *
 * backward-compat: cohabitStartDate 미입력 시 판정 데이터가 없으므로 동거 선언을 믿는다(공제 적용).
 *   입력 시에만 10년 미충족 차단.
 *
 * 상속인별 요건 × 지분(cohabit-heir-share.test.ts) 도입 후: 공제는 동거주택 heirAllocations의
 *   「공제요건을 충족하는 상속인의 지분 상당액」에만 적용된다 → fixture에 동거주택 지정 + 장남 100% 분배를 둔다.
 *   10년 미달이면 장남 지분이 빠져 요건 충족 지분 0 → no_qualified_share.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

function baseInput(cohabitStart?: string, directAmount?: number): InheritanceTaxInput {
  const son: Heir = {
    id: "h-son",
    name: "장남",
    relation: "child",
    isCohabitant: true,
    cohabitStartDate: cohabitStart,
    birthDate: "1980-01-01",
  };
  const heirs = [{ id: "h-spouse", name: "배우자", relation: "spouse" } as Heir, son];
  return {
    decedentType: "resident",
    deathDate: "2024-03-01",
    estateItems: [
      {
        id: "e1",
        category: "real_estate_apartment",
        name: "동거주택",
        marketValue: 1_000_000_000,
        ...(directAmount ? {} : { isCohabitantHouse: true, heirAllocations: [{ heirId: "h-son", amount: 1_000_000_000 }] }),
      },
    ],
    heirs,
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: {
      heirs,
      spouseActualAmount: 0,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: directAmount ? 0 : 500_000_000,
      ...(directAmount ? { cohabitDirectAmount: directAmount } : {}),
      farmingAssetValue: 0,
      familyBusinessValue: 0,
    },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as InheritanceTaxInput;
}

const cohabit = (r: ReturnType<typeof calcInheritanceTax>) =>
  r.deductionDetail?.cohabitDeductionDetail;

describe("H-18 §23의2①1호 동거 10년 요건 차단", () => {
  it("[H18-OVER] 동거 14년(≥10년) → 동거주택공제 전액 적용 (5억)", () => {
    const r = calcInheritanceTax(baseInput("2010-01-01"));
    expect(cohabit(r)?.heirJudgments?.[0]?.cohabitYears?.effectiveYears).toBe(14);
    expect(cohabit(r)?.cappedDeduction).toBe(500_000_000);
    expect(cohabit(r)?.isExcluded).not.toBe(true);
  });

  it("[H18-UNDER] 동거 6년(<10년) → 공제 0 + 차단 사유·경고", () => {
    const r = calcInheritanceTax(baseInput("2018-01-01"));
    expect(cohabit(r)?.heirJudgments?.[0]?.cohabitYears?.effectiveYears).toBe(6);
    expect(cohabit(r)?.cappedDeduction).toBe(0);
    expect(cohabit(r)?.isExcluded).toBe(true);
    expect(cohabit(r)?.exclusionReason).toBe("no_qualified_share");
    expect((r.warnings ?? []).some((w) => w.includes("지분은 동거주택 상속공제에서 제외"))).toBe(true);
  });

  it("[H18-DIRECT] 직접 입력 7억 · 장남 6년 미달만 선언 → 0 (under_ten_years) + 경고", () => {
    const r = calcInheritanceTax(baseInput("2018-01-01", 700_000_000));
    expect(cohabit(r)?.cappedDeduction).toBe(0);
    expect(cohabit(r)?.exclusionReason).toBe("under_ten_years");
    expect((r.warnings ?? []).some((w) => w.includes("동거주택 상속공제를 적용하지 않"))).toBe(true);
  });

  it("[H18-BACKCOMPAT] cohabitStartDate 미입력(동거 선언만) → 선언 신뢰, 공제 적용", () => {
    const r = calcInheritanceTax(baseInput(undefined));
    expect(cohabit(r)?.heirJudgments?.[0]?.cohabitYears).toBeUndefined();
    expect(cohabit(r)?.heirJudgments?.[0]?.qualified).toBe(true);
    expect(cohabit(r)?.cappedDeduction).toBe(500_000_000);
    expect(cohabit(r)?.isExcluded).not.toBe(true);
  });
});
