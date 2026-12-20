/**
 * 집계표 *5 상속인등 상속세부담 비율 — 영리법인 유증분 칸
 *
 * 종전: 영리법인 칸은 언제나 빈칸 → 영리법인이 유증을 받으면 보이는 열의 합(예: 0.4987)과 합계 1.0000이 크게 달랐다.
 * 근거: 별지 9호 부표 5 작성방법 3 「⑤ = ④를 기준으로 상증령 §3①에 따른 비율에 따라 계산된 세액」 — 영리법인 유증분 ⑪
 *   (§3의2② 면제세액)은 배부대상 × 유증분 간접배부 ÷ 분모로 낸다(inheritance-allocation-corporate.ts). 그 비율을 *5에 싣는다.
 * 사전증여만 받은 영리법인은 분모에서 빠지므로(교재 표8 영리법인 칸 빈칸) 그대로 빈칸.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import type { InheritanceTaxInput, Heir, EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";
const GAP: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true };
const CORP: Heir = { id: "msa", relation: "corporate", name: "M사", isHeir: false, isForProfit: true, shareholders: [] };

const land = (id: string, value: number, allocs: { heirId: string; amount: number }[]): EstateItem => ({
  id,
  category: "real_estate_land",
  name: `토지${id}`,
  marketValue: value,
  heirAllocations: allocs,
});

function input(heirs: Heir[], estateItems: EstateItem[], gifts: PriorGift[] = []): InheritanceTaxInput {
  const legatee = estateItems
    .flatMap((i) => i.heirAllocations ?? [])
    .filter((a) => a.heirId === "msa")
    .reduce((s, a) => s + a.amount, 0);
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: legatee || undefined },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}

const s5Row = (r: ReturnType<typeof calcInheritanceTax>, heirs: Heir[]) =>
  buildSummaryTable(r, heirs).rows.find((x) => x.rowId === "row-s5-burdenRatio")!;

describe("*5 — 영리법인 유증분 비율", () => {
  it("BR-1 갑 10억 · 영리법인 유증 10억 → 영리법인 칸 = 유증분 간접배부 ÷ 분모 · 두 칸 합 ≈ 1", () => {
    const heirs = [GAP, CORP];
    const r = calcInheritanceTax(
      input(heirs, [land("e1", 2_000_000_000, [{ heirId: "gap", amount: 1_000_000_000 }, { heirId: "msa", amount: 1_000_000_000 }])]),
    );
    const alloc = r.heirAllocationResult!;
    const den = alloc.computedTaxShareDenominator;
    const corp = alloc.perHeir["msa"];
    expect(den).toBeGreaterThan(0);
    expect(corp.indirectTaxBaseShare).toBeGreaterThan(0);
    expect(corp.burdenRatio).toBe(Math.floor((corp.indirectTaxBaseShare / den) * 10000) / 10000);
    expect(corp.burdenRatio).toBeGreaterThan(0.4);
    const row = s5Row(r, heirs);
    expect(row.total).toBe(1);
    expect(row.perHeir["msa"]).toBe(corp.burdenRatio);
    const sum = (row.perHeir["gap"] ?? 0) + (row.perHeir["msa"] ?? 0);
    // 칸마다 4자리 절사 — 합계와의 차이는 칸 수 × 0.0001 미만
    expect(sum).toBeGreaterThan(1 - 0.0002);
    expect(sum).toBeLessThanOrEqual(1);
  });

  it("BR-2 영리법인 단독 유증(상속인 받은 재산 0) → 영리법인 칸 1.0000(비율 상한 100% — D-5)", () => {
    const heirs = [GAP, CORP];
    const r = calcInheritanceTax(input(heirs, [land("e1", 500_000_000, [{ heirId: "msa", amount: 500_000_000 }])]));
    expect(r.heirAllocationResult!.perHeir["msa"].burdenRatio).toBe(1);
    expect(s5Row(r, heirs).perHeir["msa"]).toBe(1);
  });

  it("BR-3 영리법인 사전증여만(유증 없음) → 영리법인 칸 빈칸 유지(분모에서 빠진 몫)", () => {
    const heirs = [GAP, CORP];
    const gift: PriorGift = {
      giftDate: "2024-05-21",
      giftAmount: 300_000_000,
      giftTaxPaid: 0,
      isHeir: false,
      beneficiaryType: "corporate",
      doneeId: "msa",
      corporateGiftComputedTax: 40_000_000,
    };
    const r = calcInheritanceTax(input(heirs, [land("e1", 2_000_000_000, [{ heirId: "gap", amount: 2_000_000_000 }])], [gift]));
    expect(r.heirAllocationResult!.perHeir["msa"].burdenRatio).toBeUndefined();
    expect(s5Row(r, heirs).perHeir["msa"]).toBeNull();
  });
});
