/**
 * 부담부증여 증여세 요약 — 앞 회차 §53의2 혼인·출산 공제 재차감 (별지 제10호서식 부표 3 ⑨).
 *
 * 증여세 엔진(`calcGiftTax`)은 합산 대상 앞 회차의 `roundMarriageBirthDeduction`을 이번 증여재산공제에 다시 넣는다.
 * 부담부증여 경로(`burdened-gift-gift-tax.ts`)가 이 칸을 운반하지 않으면 R이 항상 0이라 과세표준이 그 몫만큼 부풀었다.
 *
 * 시료: 증여일(= 양도일) 2025-06-01 · 부 → 성년 자녀(직계존속) · 주택 평가 10억 · 채무 5억(무상이전분 5억).
 * 앞 회차 2024-03-01 1.5억(§53 5천만 + 혼인·출산 1억 공제 → 과세표준 0 · 산출세액 0).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";

const rates = makeMockRates();

type Prior = NonNullable<BurdenedGiftInfo["priorGiftsWithin10Years"]>[number];

function giftTaxOf(
  prior: Partial<Prior> & { giftDate: string },
  extra: Partial<BurdenedGiftInfo> = {},
  transferDate = "2025-06-01",
) {
  const info: BurdenedGiftInfo = {
    valuationMode: "sangjeungbeop_standard",
    lendingDepositTotal: 300_000_000,
    mortgageDebtAmount: 200_000_000,
    annualRentTotal: 0,
    landStdPriceAtTransfer: 0,
    buildingStdPriceAtTransfer: 1_000_000_000,
    landStdPriceAtAcquisition: 0,
    buildingStdPriceAtAcquisition: 500_000_000,
    priorGiftsWithin10Years: [{ giftAmount: 150_000_000, giftTaxPaid: 0, computedTax: 0, giftTaxBase: 0, ...prior }],
    ...extra,
  };
  const input = baseTransferInput({
    propertyType: "housing",
    transferDate: new Date(transferDate),
    acquisitionDate: new Date("2009-03-01"),
    transferPrice: 0,
    acquisitionPrice: 0,
    expenses: 0,
    useEstimatedAcquisition: false,
    transferType: "burdened_gift",
    acquisitionCause: "purchase",
    isOneHousehold: false,
    householdHousingCount: 0,
    burdenedGiftInfo: info,
  });
  return calculateTransferTax(input, rates).transferBurdenedGiftBreakdown!.giftTax!;
}

describe("부담부증여 × 앞 회차 §53의2 재차감 (부표 3 ⑨)", () => {
  it("BR-1 직계존속 · 2024 회차 칸 1억 → 과세표준이 칸 0일 때보다 정확히 1억 작다", () => {
    const zero = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 0 });
    const hundred = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 100_000_000 });
    expect(zero.taxBase - hundred.taxBase).toBe(100_000_000);
    expect(hundred.deduction - zero.deduction).toBe(100_000_000);
  });

  it("BR-2 칸 0·미입력은 종전과 같다(재차감 없음)", () => {
    const zero = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 0 });
    const none = giftTaxOf({ giftDate: "2024-03-01" });
    expect(none.taxBase).toBe(zero.taxBase);
    expect(none.computedTax).toBe(zero.computedTax);
    expect(none.finalTax).toBe(zero.finalTax);
  });

  it("BR-3 배우자 증여는 불변 — §53의2는 직계존속으로부터 받은 증여에만 있다", () => {
    const zero = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 0 }, { donorRelation: "spouse" });
    const hundred = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 100_000_000 }, { donorRelation: "spouse" });
    expect(hundred.taxBase).toBe(zero.taxBase);
    expect(hundred.deduction).toBe(zero.deduction);
  });

  it("BR-4 이번 증여가 2024.1.1. 전이면 불변 — §53의2 시행일 전", () => {
    const zero = giftTaxOf({ giftDate: "2022-03-01", roundMarriageBirthDeduction: 0 }, {}, "2023-06-01");
    const hundred = giftTaxOf({ giftDate: "2022-03-01", roundMarriageBirthDeduction: 100_000_000 }, {}, "2023-06-01");
    expect(hundred.taxBase).toBe(zero.taxBase);
    expect(hundred.deduction).toBe(zero.deduction);
  });

  it("BR-5 행 합계가 1억을 넘으면 엔진이 1억으로 자른다(⑧이 입력 단계에서 먼저 막는다)", () => {
    const one = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 100_000_000 });
    const over = giftTaxOf({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 150_000_000 });
    expect(over.taxBase).toBe(one.taxBase);
  });
});
