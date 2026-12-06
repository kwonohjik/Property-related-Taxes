/**
 * 양도세 부담부증여 — 상증법 §61⑤ 임대평가 환산율(상증칙 §15의2)이 증여일(= 양도일)을 따른다.
 *   2009.4.22. 이전 증여 100분의 18 · 2009.4.23. 이후 100분의 12(제74호 부칙 제2조 「이 규칙 시행 후 … 증여받는 분부터」).
 *   양도세는 2009.3.16. 이후 양도만 계산하므로 18%는 2009.3.16.~4.22. 증여분에만 쓰인다.
 *
 * 시료(기준시가 평가 · 주택): 양도시 기준시가 3억 · 임대보증금 2억 · 연 임대료 3,600만 · 담보채무 없음.
 *   12% — 임대평가 2억 + 3,600만 ÷ 12% = 5억 → 증여가액 C = 5억 · 채무비율 2억/5억 = 0.4
 *   18% — 임대평가 2억 + 3,600만 ÷ 18% = 4억 → 증여가액 C = 4억 · 채무비율 2억/4억 = 0.5
 */
import { describe, it, expect } from "vitest";
import { computeSangjeungbeopValuation } from "@/lib/tax-engine/burdened-gift-valuation";
import { assertBurdenedGiftEligible } from "@/lib/tax-engine/burdened-gift-eligibility";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { companionBurdenedGiftValuations } from "@/lib/calc/transfer-tax-api-burdened-gift";
import { bgBundleWinnersMixed } from "@/lib/calc/burdened-gift-bundle-winner";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";

const rates = makeMockRates();

const info: BurdenedGiftInfo = {
  valuationMode: "sangjeungbeop_standard",
  lendingDepositTotal: 200_000_000,
  mortgageDebtAmount: 0,
  annualRentTotal: 36_000_000,
  landStdPriceAtTransfer: 0,
  buildingStdPriceAtTransfer: 300_000_000,
  landStdPriceAtAcquisition: 0,
  buildingStdPriceAtAcquisition: 100_000_000,
};

describe("computeSangjeungbeopValuation — 증여일별 임대평가 율", () => {
  it("2009.4.22. 증여 → 18%: 임대평가 400,000,000 · 승자 임대", () => {
    const v = computeSangjeungbeopValuation(0, 300_000_000, info, new Date("2009-04-22"));
    expect(v.rental).toBe(400_000_000);
    expect(v.max).toBe(400_000_000);
    expect(v.selectedMode).toBe("rental");
  });

  it("2009.4.23. 증여 → 12%: 임대평가 500,000,000", () => {
    expect(computeSangjeungbeopValuation(0, 300_000_000, info, new Date("2009-04-23")).max).toBe(500_000_000);
  });

  it("날짜 없음 → 현행 12% (문자열 날짜도 같은 판정)", () => {
    expect(computeSangjeungbeopValuation(0, 300_000_000, info).max).toBe(500_000_000);
    expect(computeSangjeungbeopValuation(0, 300_000_000, info, "2009-04-01").max).toBe(400_000_000);
  });

  it("18% 시기에 기준시가가 임대평가보다 크면 보충적평가 승 — 기준시가 4.5억", () => {
    const v = computeSangjeungbeopValuation(0, 450_000_000, info, "2009-04-01");
    expect(v.selectedMode).toBe("supplementary");
    expect(v.max).toBe(450_000_000);
  });
});

describe("calculateTransferTax — 엔진이 양도일을 증여일로 실어 채무비율이 바뀐다", () => {
  const run = (transferDate: string) =>
    calculateTransferTax(
      baseTransferInput({
        propertyType: "housing",
        transferDate: new Date(transferDate),
        acquisitionDate: new Date("2000-03-01"),
        transferPrice: 0,
        acquisitionPrice: 0,
        expenses: 0,
        transferType: "burdened_gift",
        acquisitionCause: "purchase",
        isOneHousehold: false,
        householdHousingCount: 2,
        burdenedGiftInfo: info,
      }),
      rates,
    ).transferBurdenedGiftBreakdown!;

  it("2009.4.1. 증여 — 증여가액 400,000,000 · 채무비율 0.5 · 취득가액 1억 × 0.5", () => {
    const b = run("2009-04-01");
    expect(b.giftValuation.max).toBe(400_000_000);
    expect(b.debtRatio).toBe(0.5);
    expect(b.perAsset.building.acquisitionPrice).toBe(50_000_000);
  });

  it("2009.4.23. 증여 — 증여가액 500,000,000 · 채무비율 0.4 · 취득가액 1억 × 0.4", () => {
    const b = run("2009-04-23");
    expect(b.giftValuation.max).toBe(500_000_000);
    expect(b.debtRatio).toBe(0.4);
    expect(b.perAsset.building.acquisitionPrice).toBe(40_000_000);
  });
});

describe("초과부담부 검사(assertBurdenedGiftEligible) — 같은 율", () => {
  // 채무 4.5억(보증금 2억 + 담보채무 2.5억 · 채권최고액 1억 → 담보평가 3억): 12% C 5억 통과 · 18% C 4억 초과
  const heavy: BurdenedGiftInfo = { ...info, mortgageDebtAmount: 250_000_000, mortgageSetAmount: 100_000_000 };
  it("2009.4.23. 증여 → 통과", () => {
    expect(() => assertBurdenedGiftEligible({ propertyType: "housing", info: heavy, giftDate: new Date("2009-04-23") })).not.toThrow();
  });
  it("2009.4.1. 증여 → 채무 450,000,000 > 증여가액 400,000,000 차단", () => {
    expect(() => assertBurdenedGiftEligible({ propertyType: "housing", info: heavy, giftDate: new Date("2009-04-01") })).toThrow(/400,000,000/);
  });
});

describe("④·⑧·⑫ 컴패니언 평가 — 화면·스키마도 같은 율", () => {
  const plain = { ...info, annualRentTotal: 0, lendingDepositTotal: 0, mortgageDebtAmount: 100_000_000 };
  // 자산 1: 기준시가 4.5억 — 12%면 임대 5억 승, 18%면 보충 4.5억 승 / 자산 2: 보충 승
  const rented = { ...info, buildingStdPriceAtTransfer: 450_000_000 };

  it("companionBurdenedGiftValuations — 2009-04-01 18% · 미지정 12%", () => {
    const payload = [rented as never];
    expect(companionBurdenedGiftValuations(payload, [1], "2009-04-01")[0]).toEqual({ value: 450_000_000, selectedMode: "supplementary" });
    expect(companionBurdenedGiftValuations(payload, [1])[0]).toEqual({ value: 500_000_000, selectedMode: "rental" });
  });

  it("묶음 승자 혼합 판정(⑫ bgBundleWinnersMixed) — 18% 시기는 둘 다 보충 승이라 막지 않는다", () => {
    const entries = [{ info: rented, ratio: 1 }, { info: plain, ratio: 1 }];
    expect(bgBundleWinnersMixed(entries, "2009-04-22")).toBe(false);
    expect(bgBundleWinnersMixed(entries, "2009-04-23")).toBe(true);
  });
});
