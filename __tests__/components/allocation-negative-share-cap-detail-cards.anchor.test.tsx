/**
 * 결과 화면 — 가목 음수 0 처리(사용자 결정 2026-12-26) 뒤 ⑫ⓑ 산식: 상한이 걸린 분자와 금액이 맞아야 한다
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { AllocationBreakdownSection } from "@/components/calc/results/allocation-breakdown/AllocationBreakdownSection";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const SP = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-01-01" } as Heir;
const A = { id: "a", relation: "child", name: "자녀a", birthDate: "1975-01-01" } as Heir;
const B = { id: "b", relation: "child", name: "자녀b", birthDate: "1977-01-01" } as Heir;

describe("감정평가수수료로 가목 −500만 — a의 증여 과세표준 9.5억 > 과세표준상당액 9.45억", () => {
  it("⑫ⓑ 분자는 과세표준상당액까지 — 「직접배부 950,000,000」을 분자로 적지 않는다", () => {
    const heirs = [SP, A, B];
    const gifts = [{
      isHeir: true, giftDate: "2021-06-01", doneeId: "a", doneeRelation: "lineal_descendant",
      giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000,
    }] as PriorGift[];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      estateItems: [{
        id: "land", category: "real_estate_land", name: "토지", appraisedValue: 500_000_000,
        valuationMethod: "appraisal", heirAllocations: [{ heirId: "s", amount: 500_000_000 }],
      } as EstateItem],
      preGiftsWithin10Years: gifts, heirs, appraisalFee: { realEstateAppraisalFee: 5_000_000 },
      deductionInput: { heirs, deathDate: "2026-06-01", spouseActualAmount: 500_000_000 },
      creditInput: { priorGifts: gifts, isFiledOnTime: true },
    } as InheritanceTaxInput);
    render(<AllocationBreakdownSection result={r} heirs={heirs} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const credit = screen.getByTestId("calc-basis-card-heir-credit").textContent ?? "";
    expect(credit).toContain("과세표준상당액 945,000,000 (직접배부 950,000,000 · 100% 상한)");
    expect(credit).not.toContain("직접배부 950,000,000과세표준상당액");
  });
});

describe("0원으로 본 사람이 증여를 받은 경우", () => {
  it("⑫ⓑ 분모 0 분수 대신 「0원으로 봐 한도 0」", () => {
    const heirs = [SP, A, B];
    const gift = (doneeId: string, giftAmount: number, giftTaxPaid: number) =>
      ({ isHeir: true, giftDate: "2021-06-01", doneeId, doneeRelation: "lineal_descendant", giftAmount, giftTaxPaid }) as PriorGift;
    const gifts = [gift("a", 1_000_000_000, 225_000_000), gift("b", 51_000_000, 100_000)];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-01", funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      estateItems: [{
        id: "land", category: "real_estate_land", name: "토지", appraisedValue: 500_000_000,
        valuationMethod: "appraisal",
        heirAllocations: [{ heirId: "s", amount: 200_000_000 }, { heirId: "b", amount: 300_000_000 }],
      } as EstateItem],
      preGiftsWithin10Years: gifts, heirs, appraisalFee: { realEstateAppraisalFee: 5_000_000 },
      deductionInput: { heirs, deathDate: "2026-06-01", spouseActualAmount: 200_000_000 },
      creditInput: { priorGifts: gifts, isFiledOnTime: true },
    } as InheritanceTaxInput);
    const b = r.heirAllocationResult!.perHeir.b;
    expect(r.heirAllocationResult!.clampedTaxBaseShareByHeir?.b).toBeGreaterThan(0);
    expect(b.taxBaseShare).toBe(0);
    render(<AllocationBreakdownSection result={r} heirs={heirs} />);
    fireEvent.click(screen.getByTestId("allocation-breakdown-toggle"));
    const credit = screen.getByTestId("calc-basis-card-heir-credit").textContent ?? "";
    expect(credit).toContain("과세표준상당액이 음수라 0원으로 봐 한도 0 (직접배부 1,000,000)");
    expect(credit).not.toContain("과세표준상당액 0자녀");
  });
});
