/**
 * 자본조정(무상증자·형식감자) 환산 주식수 — 부동소수 절사 결함 anchor
 *
 * 계획: docs/00-pm/stock-acq-cost-97-163.plan.md §1
 * 근거: 양도소득세 집행기준 97-163-10 (무상감자 시 취득가액 — 감자 전 취득가액 전액이 남은 주식의 취득가액)
 *
 * 결함: `Math.floor(count * (1 - ratio))`는 `1 - 0.9 = 0.09999999999999998` 때문에
 *   10,000주 × 0.9 감자가 1,000주가 아니라 999주로 떨어진다(단가 50,000원 → 50,050원).
 *   lot(분할 매수) 경로는 이 주식수가 매칭·양도차익에 그대로 들어가 세액이 틀린다.
 *
 *   CAI-1: 집행기준 사례 — 단건 10,000주·감자 0.9 → 1,000주 · 50,000원
 *   CAI-2: 정수 % 1~99 × 주식수 5종 × 증자·감자 격자 — 정수식 floor(n×(100±k)/100)와 전수 일치
 *   CAI-3: lot 경로 500주 양도 — 취득가액 25,000,000, 정답(1,000주@50,000 lot)과 같은 세액
 *   CAI-4: lot 경로 1,000주 전량 양도 — 매칭 성공, 취득가액 50,000,000
 *   CAI-5: lot 경로 무상증자 13% 100주 → 113주
 *   CAI-6: 우연히 맞던 값(0.2·0.5)은 그대로
 */

import { describe, it, expect } from "vitest";
import { adjustShareCountAndCost } from "@/lib/tax-engine/stock-transfer/stock-capital-adjustments";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type {
  StockTransferInput,
  AcquisitionLot,
  TransferLot,
} from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { SYNTH_SINGLE_TRANSFER_ID } from "@/lib/stores/calc-wizard-stock-types";

type CapitalAdjustment = NonNullable<StockTransferInput["capitalAdjustments"]>[number];

const EVENT = new Date("2022-01-01");

function baseInput(overrides: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: 0.6,
    selfMarketCap: 2_000_000_000,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2024-12-31"),
    isSmallMediumEnterprise: true,
    isMidsizeEnterprise: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    isListedSmallShareholder: false,
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    acquisitionDate: new Date("2020-01-01"),
    transferDate: new Date("2025-07-01"),
    shareCount: 500,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "per_share",
    perShareTransferPrice: 80_000,
    acquisitionMode: "actual",
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "estimated",
    filingType: "preliminary",
    filingDate: new Date("2025-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...overrides,
  };
}

function synthTransfer(shareCount: number): TransferLot {
  return {
    id: SYNTH_SINGLE_TRANSFER_ID,
    transferDate: new Date("2025-07-01"),
    shareCount,
    perShareTransferPrice: 80_000,
  };
}

/** lot 1건 매수 → sellN주 양도 (특정 매칭). adj가 없으면 「정답 lot」 직접 입력 비교용. */
function runLot(lot: AcquisitionLot, sellN: number, adj?: CapitalAdjustment[]) {
  return calculateStockTransferTax(
    baseInput({
      shareCount: sellN,
      acquisitionLots: [lot],
      transferLots: [synthTransfer(sellN)],
      costAllocationMethod: "specific",
      specificMatchings: [
        { transferLotId: SYNTH_SINGLE_TRANSFER_ID, acquisitionLotId: lot.id!, shareCount: sellN },
      ],
      ...(adj ? { capitalAdjustments: adj } : {}),
    }),
  );
}

const diluted: AcquisitionLot = {
  id: "a",
  acquisitionDate: new Date("2020-01-01"),
  shareCount: 10_000,
  perShareAcquisitionPrice: 5_000, // 총취득원가 50,000,000
  acquisitionCause: "purchase",
};
/** 정답: 감자 후 1,000주 · 50,000원/주를 직접 입력한 lot */
const correct: AcquisitionLot = { ...diluted, shareCount: 1_000, perShareAcquisitionPrice: 50_000 };
const reduction09: CapitalAdjustment[] = [
  { type: "reduction_proportional", eventDate: EVENT, ratio: 0.9 },
];

describe("자본조정 환산 주식수 — 정수 연산 (집행기준 97-163-10)", () => {
  it("CAI-1: 집행기준 사례 10,000주·50,000천원·감자 0.9 → 1,000주 · 50,000원", () => {
    const r = adjustShareCountAndCost(10_000, 50_000_000, [
      { type: "reduction_proportional", eventDate: new Date("2004-01-01"), ratio: 0.9 },
    ]);
    expect(r.adjustedShareCount).toBe(1_000);
    expect(r.adjustedPerShareCost).toBe(50_000);
    expect(r.baseTotalCost).toBe(50_000_000); // 총취득원가 불변
  });

  it("CAI-2: 정수 % 1~99 × 주식수 5종 × 증자·감자 — 정수식과 전수 일치", () => {
    const mismatches: string[] = [];
    for (const n of [100, 1_000, 10_000, 100_000, 5_000_000]) {
      for (let k = 1; k <= 99; k++) {
        const ratio = k / 100;
        const up = adjustShareCountAndCost(n, 1_000_000_000, [
          { type: "bonus_capital_reserve", eventDate: EVENT, ratio },
        ]).adjustedShareCount;
        const down = adjustShareCountAndCost(n, 1_000_000_000, [
          { type: "reduction_proportional", eventDate: EVENT, ratio },
        ]).adjustedShareCount;
        const upExpected = Math.floor((n * (100 + k)) / 100);
        const downExpected = Math.floor((n * (100 - k)) / 100);
        if (up !== upExpected) mismatches.push(`증자 n=${n} k=${k}: ${up} ≠ ${upExpected}`);
        if (down !== downExpected) mismatches.push(`감자 n=${n} k=${k}: ${down} ≠ ${downExpected}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("CAI-3: lot 경로 — 감자 0.9 후 500주 양도: 취득가액 25,000,000 · 정답 lot과 세액 동일", () => {
    const r = runLot(diluted, 500, reduction09);
    const expected = runLot(correct, 500);
    expect(r.acquisitionPrice).toBe(25_000_000);
    expect(r.calculatedTax).toBe(expected.calculatedTax);
    expect(r.finalTax).toBe(expected.finalTax);
  });

  it("CAI-4: lot 경로 — 감자 0.9 후 1,000주 전량 양도: 매칭 성공 · 취득가액 50,000,000", () => {
    const r = runLot(diluted, 1_000, reduction09);
    const expected = runLot(correct, 1_000);
    expect(r.acquisitionPrice).toBe(50_000_000);
    expect(r.calculatedTax).toBe(expected.calculatedTax);
    expect((r.warnings ?? []).filter((w) => /잔여|매칭|부족/.test(w))).toEqual([]);
  });

  it("CAI-5: lot 경로 — 무상증자(자본준비금) 13% 100주 → 113주", () => {
    const lot: AcquisitionLot = { ...diluted, shareCount: 100, perShareAcquisitionPrice: 10_000 };
    const r = runLot(lot, 113, [{ type: "bonus_capital_reserve", eventDate: EVENT, ratio: 0.13 }]);
    const detail = r.lotCapitalAdjustmentsDetail!;
    expect(detail.find((d) => d.lotId === "a")?.afterShares).toBe(113);
  });

  it("CAI-6: 기존에 맞던 값(감자 0.2·증자 0.5)은 그대로", () => {
    expect(
      adjustShareCountAndCost(1_000, 100_000_000, [
        { type: "reduction_proportional", eventDate: EVENT, ratio: 0.2 },
      ]).adjustedShareCount,
    ).toBe(800);
    expect(
      adjustShareCountAndCost(1_000, 100_000_000, [
        { type: "bonus_capital_reserve", eventDate: EVENT, ratio: 0.5 },
      ]).adjustedShareCount,
    ).toBe(1_500);
  });
});
