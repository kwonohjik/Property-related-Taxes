/**
 * 별지 제1호서식 부표 1 — 가업상속재산명세서 어댑터
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §3
 * 값: 교재 「박세경 신고서 작성 사례」 — ② 600,000,000 · ③ 2,000,000,000 · 사업무관 733,200,000 · ⑥ 63.34% · 공제 직접 380,000,000
 */
import { describe, it, expect } from "vitest";
import { buildBesshi1Buppyo1Data } from "@/lib/calc/besshi-1-buppyo-1-data";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-02-10";
const HEIRS: Heir[] = [{ id: "c1", relation: "child", name: "일", birthDate: "1973-01-01", isHeir: true }];
const stock = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "st", category: "unlisted_stock", name: "법인", marketValue: 600_000_000,
  familyBusinessCategory: "corporate_stock", heirAllocations: [{ heirId: "c1", amount: 600_000_000 }], ...extra,
});

function build(items: EstateItem[], direct: number) {
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: items, preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, deathDate: DEATH, familyBusinessDirectAmount: direct, familyBusinessYears: 18 },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
  return buildBesshi1Buppyo1Data(result, items, undefined, DEATH);
}

describe("별지 1호 부표 1", () => {
  it("법인가업 — ②~⑦은 작성방법대로, ⑪은 직접 입력한 공제액 + 주석", () => {
    const d = build(
      [stock({ corporateTotalAssets: 2_000_000_000, corporateNonBusinessAssets: { nonBusinessLand: 500_000_000, nonOperatingFinancial: 233_200_000 } })],
      380_000_000,
    )!;
    expect(d.corporate).toMatchObject({
      stockValue: 600_000_000, totalAssets: 2_000_000_000, nonBusinessTotal: 733_200_000,
      businessAssets: 1_266_800_000, ratio: "63.34%", target: 380_040_000,
    });
    expect(d.limit).toEqual({ operatingYears: 18, target: 380_040_000, cap: 30_000_000_000, deduction: 380_000_000 });
    expect(d.notes.join()).toContain("380,040,000원");
    expect(d.individual).toBeNull();
  });

  it("총자산을 넣지 않으면 ③~⑦은 빈칸", () => {
    const d = build([stock()], 380_000_000)!;
    expect(d.corporate).toMatchObject({ stockValue: 600_000_000, totalAssets: null, target: null, ratio: "" });
  });

  it("개인가업 — 자산 종류별 금액·담보채무·대상금액", () => {
    const d = build(
      [{ id: "l", category: "real_estate_land", name: "토지", marketValue: 500_000_000, familyBusinessCategory: "business_real_estate",
         leaseDeposit: 100_000_000, heirAllocations: [{ heirId: "c1", amount: 500_000_000 }] } as EstateItem],
      400_000_000,
    )!;
    expect(d.corporate).toBeNull();
    expect(d.individual!.rows[0].kind).toBe("토지");
    expect(d.individual!.rows[0].debt).toBe(100_000_000);
    expect(d.individual!.total).toBe(d.individual!.rows[0].value - 100_000_000);
  });

  it("가업상속공제가 없으면 서식이 없다", () => {
    expect(build([stock()], 0)).toBeNull();
  });
});
