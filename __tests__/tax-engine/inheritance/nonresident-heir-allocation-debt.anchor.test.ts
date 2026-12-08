/**
 * 비거주자 피상속인 — 상속인별 배부의 채무·장례비 = §14② 공제 인정분만 (RO2612 view-inheritance-03)
 *
 * 법령(KoreanLaw MCP, 상속세 및 증여세법 시행 20260102):
 *  §14② 비거주자의 사망으로 상속이 개시되는 경우 빼는 것 —
 *    1. 해당 상속재산에 관한 공과금
 *    2. 해당 상속재산을 목적으로 하는 … 저당권 … 으로 담보된 채무
 *    3. 국내 사업장 장부로 확인되는 사업상의 공과금 및 채무
 *  → 장례비용(§14①2호)·무담보 일반채무는 빼지 않는다.
 *
 * 결함: 과세가액 단계(STEP 3)는 비거주자의 무담보 채무를 빼지 않는데, 상속인별 배부(calcHeirAllocation)에는
 *   input.debtItems를 거르지 않고 넘겨 perHeir.debtShare·집계표 ㉡·④·⑪·⑮가 한 상속인에게 쏠렸다.
 *   불변식 Σ perHeir.debtShare == deductedBeforeAggregation 이 깨진다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  Heir,
  InheritanceTaxInput,
  DebtItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS: Heir[] = [
  { id: "s", relation: "spouse" },
  { id: "c", relation: "child" },
];

const DEBTS: DebtItem[] = [
  { id: "d1", category: "personal", name: "사적채무", amount: 100_000_000, heirAllocations: [{ heirId: "c", amount: 100_000_000 }] },
  { id: "d2", category: "tax", name: "공과금", amount: 2_000_000, heirAllocations: [{ heirId: "c", amount: 2_000_000 }] },
  { id: "d3", category: "funeral", name: "장례비", amount: 8_000_000, heirAllocations: [{ heirId: "c", amount: 8_000_000 }] },
];

function makeInput(
  decedentType: "resident" | "non_resident",
  debtItems: DebtItem[],
): InheritanceTaxInput {
  return {
    decedentType,
    deathDate: "2024-03-01",
    estateItems: [
      {
        id: "e1",
        category: "real_estate_land",
        name: "국내 토지",
        marketValue: 3_000_000_000,
        heirAllocations: [
          { heirId: "s", amount: 1_500_000_000 },
          { heirId: "c", amount: 1_500_000_000 },
        ],
      },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems,
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS },
    creditInput: { priorGifts: [], isFiledOnTime: true },
    isGenerationSkip: false,
  };
}

function sumDebtShare(r: ReturnType<typeof calcInheritanceTax>): number {
  return Object.values(r.heirAllocationResult?.perHeir ?? {}).reduce((s, h) => s + h.debtShare, 0);
}

describe("비거주자 상속인별 배부 — §14② 공제 인정분만 배부 (view-inheritance-03)", () => {
  const nr = calcInheritanceTax(makeInput("non_resident", DEBTS));
  // 대조군: 공제되지 않는 사적채무·장례비를 처음부터 넣지 않은 비거주자
  const nrControl = calcInheritanceTax(makeInput("non_resident", [DEBTS[1]]));

  it("과세가액 차감 = 공과금 200만뿐 (§14②1호)", () => {
    expect(nr.deductedBeforeAggregation).toBe(2_000_000);
  });

  it("불변식: Σ perHeir.debtShare == deductedBeforeAggregation", () => {
    expect(sumDebtShare(nr)).toBe(nr.deductedBeforeAggregation);
    const c = nr.heirAllocationResult!.perHeir.c;
    expect(c.debtPrincipalShare ?? 0).toBe(0);
    expect(c.funeralShare ?? 0).toBe(0);
    expect(c.publicChargeShare).toBe(2_000_000);
  });

  it("상속인별 결정세액 = 공제 안 되는 채무를 넣지 않은 대조군과 같다", () => {
    expect(nr.finalTax).toBe(nrControl.finalTax);
    for (const id of ["s", "c"]) {
      expect(nr.heirAllocationResult!.perHeir[id].finalTax).toBe(
        nrControl.heirAllocationResult!.perHeir[id].finalTax,
      );
      expect(nr.heirAllocationResult!.perHeir[id].taxableValueShare).toBe(
        nrControl.heirAllocationResult!.perHeir[id].taxableValueShare,
      );
    }
  });

  it("거주자는 그대로 — 사적채무·장례비 배부 유지", () => {
    const r = calcInheritanceTax(makeInput("resident", DEBTS));
    // 장례비 800만(§9② 식대 하한 500만 이상) + 공과금 200만 + 사적채무 1억
    expect(r.deductedBeforeAggregation).toBe(110_000_000);
    expect(sumDebtShare(r)).toBe(r.deductedBeforeAggregation);
    expect(r.heirAllocationResult!.perHeir.c.debtPrincipalShare).toBe(100_000_000);
  });
});
