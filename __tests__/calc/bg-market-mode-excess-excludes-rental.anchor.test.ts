/**
 * 부담부증여 초과부담부(B/C > 1) 검사 — 시가 모드는 임대평가(상증법 §61⑤)를 증여가액 C에 넣지 않는다.
 *
 * 시가로 평가한 경우 C = «시가와 담보평가(§66) 중 큰 값»이다. 임대료 환산가액은 §61①~④ 보충적 평가액과만 비교한다.
 * 평가 함수(`computeSangjeungbeopValuation` rentalEligible)·⑧은 이미 그랬고, 엔진 진입 게이트(`assertBurdenedGiftEligible`)만
 * 임대평가를 넣어 API 직접 호출에서 채무비율 3.5억/3억 = 1.1667로 계산을 진행했다(⑧이 막는 화면 경로에서는 도달하지 않음).
 *
 * 시료(주택 · 양도일 2024.5.1.): 시가 3억 · 임대보증금 2억 · 담보채무 1.5억(채권최고액 5천만) · 연 임대료 3,600만
 *   B = 2억 + 1.5억 = 3.5억 / 담보평가 = 2억 + min(5천만, 1.5억) = 2.5억 / 임대평가 = 2억 + 3,600만 ÷ 12% = 5억
 *   시가 모드 C = Max(3억, 2.5억) = 3억 → B > C 차단 · 기준시가 모드(기준시가 2.8억) C = Max(2.8억, 2.5억, 5억) = 5억 → 통과
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { assertBurdenedGiftEligible } from "@/lib/tax-engine/burdened-gift-eligibility";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { allIssues } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

const MARKET: BurdenedGiftInfo = {
  valuationMode: "sangjeungbeop_market",
  marketValueAtTransfer: 300_000_000,
  lendingDepositTotal: 200_000_000,
  mortgageDebtAmount: 150_000_000,
  mortgageSetAmount: 50_000_000,
  annualRentTotal: 36_000_000,
  acquisitionMethod: "actual",
  actualAcquisitionTotal: 150_000_000,
  landStdPriceAtTransfer: 0,
  buildingStdPriceAtTransfer: 280_000_000,
  landStdPriceAtAcquisition: 0,
  buildingStdPriceAtAcquisition: 100_000_000,
};
const STANDARD: BurdenedGiftInfo = { ...MARKET, valuationMode: "sangjeungbeop_standard", marketValueAtTransfer: undefined };

describe("엔진 진입 게이트 — 시가 모드는 임대평가 제외", () => {
  it("시가 모드: C = Max(시가 3억, 담보 2.5억) = 3억 < B 3.5억 → 「증여가액(C=300,000,000원)」으로 차단", () => {
    expect(() => assertBurdenedGiftEligible({ propertyType: "housing", info: MARKET, giftDate: "2024-05-01" })).toThrow(
      /채무액\(B=350,000,000원\)이 증여가액\(C=300,000,000원\)/,
    );
  });

  it("기준시가 모드: 임대평가 5억이 C → 통과 (보충적 평가와의 비교는 그대로)", () => {
    expect(() => assertBurdenedGiftEligible({ propertyType: "housing", info: STANDARD, giftDate: "2024-05-01" })).not.toThrow();
  });

  it("시가 모드라도 시가가 채무보다 크면 통과 — 시가 4억", () => {
    expect(() =>
      assertBurdenedGiftEligible({ propertyType: "housing", info: { ...MARKET, marketValueAtTransfer: 400_000_000 }, giftDate: "2024-05-01" }),
    ).not.toThrow();
  });

  it("calculateTransferTax(API 직접 호출 경로) — 채무비율 > 1로 계산하지 않고 EXCESS_BURDENED_GIFT", () => {
    expect(() =>
      calculateTransferTax(
        baseTransferInput({
          propertyType: "housing",
          transferDate: new Date("2024-05-01"),
          acquisitionDate: new Date("2015-03-01"),
          transferPrice: 0,
          acquisitionPrice: 0,
          expenses: 0,
          transferType: "burdened_gift",
          acquisitionCause: "purchase",
          isOneHousehold: false,
          householdHousingCount: 2,
          burdenedGiftInfo: MARKET,
        }),
        makeMockRates(),
      ),
    ).toThrow(/EXCESS_BURDENED_GIFT/);
  });
});

describe("⑧ 화면 검증 — 엔진과 같은 C(3억)로 막는다", () => {
  const asset: Partial<AssetForm> & Record<string, unknown> = {
    addressJibun: "서울 강남구 테스트동 1-1",
    assetKind: "housing",
    transferType: "burdened_gift",
    bgDonorRelation: "lineal_descendant",
    bgValuationMode: "sangjeungbeop_market",
    bgMarketValueAtTransfer: "300000000",
    bgAcquisitionMethod: "actual",
    bgActualAcquisitionTotal: "150000000",
    acquisitionCause: "purchase",
    acquisitionDate: "2015-03-01",
    standardPriceAtTransfer: "280000000",
    standardPriceAtAcq: "100000000",
    bgLendingDepositTotal: "200000000",
    bgMortgageDebtAmount: "150000000",
    bgMortgageSetAmount: "50000000",
    bgAnnualRentTotal: "36000000",
  };
  const form = Object.assign(createDefaultTransferFormData(), {
    transferDate: "2024-05-01",
    filingDate: "2024-07-31",
    totalTransferExpense: "0",
    householdHousingCount: "2",
    isOneHousehold: false,
    assets: [{ ...makeDefaultAsset(1), ...asset } as AssetForm],
  }) as TransferFormData;

  it("「채무액(350,000,000원)이 증여가액(300,000,000원)을 초과」", () => {
    expect(allIssues(form).some((i) => i.message.includes("채무액(350,000,000원)이 증여가액(300,000,000원)"))).toBe(true);
  });
});
