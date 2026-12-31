/**
 * Q-16 (N-21 · N-22) — 비거주자의 국내사업장 장부채무 (상증법 §14②3호)
 *
 * §14②3호: 「피상속인의 사망 당시 국내에 사업장이 있는 경우로서 그 사업장에 갖춰 두고 기록한 장부에 의하여 확인되는
 * 사업상의 공과금 및 채무」는 뺀다. 채무 항목에 표시한 것만 빼고, 표시 없는 금융·사적 채무는 종전대로 빼지 않는다.
 * 합계 칸에 적은 금액은 나눌 수 없어 빼지 않으며, 그 사실을 주의 사항으로 알린다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/inheritance/route";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { DebtItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

const HEIRS: Heir[] = [{ id: "c", name: "자녀", relation: "child", birthDate: "1975-03-03", gender: "male" }];
const to = (amount: number) => [{ heirId: "c", amount }];
const debts = (business: boolean): DebtItem[] => [
  {
    id: "d1",
    category: "financial",
    name: "사업자금 대출",
    amount: 100_000_000,
    heirAllocations: to(100_000_000),
    ...(business ? { isDomesticBusinessDebt: true } : {}),
  },
  { id: "d2", category: "personal", name: "개인 차용", amount: 50_000_000, heirAllocations: to(50_000_000) },
  { id: "d3", category: "tax", name: "공과금", amount: 2_000_000, heirAllocations: to(2_000_000) },
  { id: "d4", category: "funeral", name: "장례비", amount: 8_000_000, heirAllocations: to(8_000_000) },
];
const inputOf = (decedentType: "resident" | "non_resident", over: Partial<InheritanceTaxInput>): InheritanceTaxInput =>
  ({
    decedentType,
    deathDate: "2026-06-10",
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 1_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
    ...over,
  }) as unknown as InheritanceTaxInput;

describe("[Q-16] 비거주자 국내사업장 장부채무 §14②3호", () => {
  it("표시한 채무는 공과금과 함께 빼고, 표시 없는 채무·장례비는 빼지 않는다", () => {
    const r = calcInheritanceTax(inputOf("non_resident", { debtItems: debts(true) }));
    expect(r.deductedBeforeAggregation).toBe(102_000_000);
    expect(r.taxableEstateValue).toBe(898_000_000);
    expect(r.heirAllocationResult!.perHeir.c.debtShare).toBe(102_000_000);
    const step = r.breakdown.find((s) => s.amount === -102_000_000)!;
    expect(step.label).toContain("§14②1호·3호");
  });

  it("대조군 — 표시가 없으면 공과금만, 거주자는 표시와 관계없이 전부", () => {
    expect(calcInheritanceTax(inputOf("non_resident", { debtItems: debts(false) })).deductedBeforeAggregation).toBe(2_000_000);
    const marked = calcInheritanceTax(inputOf("resident", { debtItems: debts(true) }));
    const plain = calcInheritanceTax(inputOf("resident", { debtItems: debts(false) }));
    expect(marked.deductedBeforeAggregation).toBe(plain.deductedBeforeAggregation);
    expect(marked.finalTax).toBe(plain.finalTax);
  });

  it("Route — ⑫ Zod가 표시를 벗기지 않는다", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inputOf("non_resident", { debtItems: debts(true) })),
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).result.deductedBeforeAggregation).toBe(102_000_000);
  });

  it("부표 3 「가. 채무」에 표시한 채무만 싣는다", () => {
    const items = debts(true);
    const r = calcInheritanceTax(inputOf("non_resident", { debtItems: items }));
    expect(buildBuppyo3Data(r, items).debtRows.map((x) => [x.creditorName, x.amount])).toEqual([["사업자금 대출", 100_000_000]]);
  });

  it("합계 칸 금액은 빼지 않고 주의 사항으로 알린다 — 거주자에게는 알리지 않는다", () => {
    const nr = calcInheritanceTax(inputOf("non_resident", { debts: 80_000_000 }));
    expect(nr.deductedBeforeAggregation).toBe(0);
    expect(nr.warnings.filter((w) => w.includes("합계 칸")).join()).toContain("80,000,000원");
    expect(calcInheritanceTax(inputOf("resident", { debts: 80_000_000 })).warnings.join()).not.toContain("합계 칸");
  });

  it("⑥ 사이드바 — 비거주자는 엔진이 빼는 금액만", () => {
    const form = {
      ...INITIAL_FORM,
      deathDate: "2026-06-10",
      valuationDate: "2026-06-10",
      decedentType: "non_resident" as const,
      estateItems: inputOf("non_resident", {}).estateItems,
    };
    const s = computeInheritanceSummary({ ...form, debtItems: debts(true) }, null);
    expect([s.totalDebts, s.funeralApplied]).toEqual([102_000_000, 0]);
    const legacy = computeInheritanceSummary({ ...form, debtItems: undefined, debts: "80000000", funeralExpense: "8000000" }, null);
    expect([legacy.totalDebts, legacy.funeralApplied]).toEqual([0, 0]);
    const resident = computeInheritanceSummary({ ...form, decedentType: "resident", debtItems: debts(true) }, null);
    expect(resident.totalDebts).toBe(152_000_000);
  });
});
