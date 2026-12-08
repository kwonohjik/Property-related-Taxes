/**
 * RO2612 view-stock-02 회귀 — 다종목 합산에서 과점주주(§94①4다) 종목의 영 §168② 차감이 빠지던 결함.
 *
 * 소득세법 시행령 §168②(2024.12.31. 신설): 「법 제104조제1항제1호를 적용할 때 법 제94조제1항제4호다목에
 * 따른 주식등의 양도소득산출세액에 대주주로서 납부하였거나 납부할 세액이 포함되어 있는 경우에는 이를
 * 차감하여 계산한 금액을 양도소득산출세액으로 한다.」
 *
 * 종전: `processOtherAssetItem`이 통산 후 세액을 다시 내면서 차감을 하지 않았다. 기타자산이 1건이면
 * §104⑤ 비교과세(2건 이상)가 서지 않아 총계 보정도 없으므로 차감이 통째로 사라졌다
 * (과점 1건 + 코스피 대주주 1건에서 차감액 29,200,000·지방세 2,920,000 과대).
 *
 * 기준: 단건 엔진(STEP 9)의 과점 종목 산출세액 = 합산 결과의 같은 종목 산출세액.
 */

import { describe, it, expect } from "vitest";
import {
  calculateStockTransferTax,
  calculateStockTransferTaxAggregate,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

function base(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted", isMajorShareholder: true, selfShareRatio: 0.7, selfMarketCap: 0,
    isLargestShareholderGroup: false, combinedShareRatio: 0, combinedMarketCap: 0,
    priorYearEndDate: new Date("2025-12-31"), isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: true, isMidsizeEnterprise: false, isListedSmallShareholder: false,
    isVentureCompany: false, isKOTCTrading: false, acquisitionDate: new Date("2003-02-17"),
    transferDate: new Date("2026-02-26"), shareCount: 70_000, totalIssuedShares: 100_000,
    acquisitionCause: "purchase", transferPriceMode: "actual", perShareTransferPrice: 30_000,
    acquisitionMode: "actual", perShareAcquisitionPrice: 15_000, acquiredBeforeListing: false,
    tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 5_000_000,
    filingType: "preliminary", filingDate: new Date("2026-04-30"), isElectronicFiling: false,
    filingViolation: "none", isFraudulent: false, isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0, ...o,
  } as StockTransferInput;
}

const GATE_PASS = {
  isQualifyingBlockShareholder: true,
  blockShareholderRealEstateRatio: 0.65,
  blockShareholderOwnershipRatio: 0.7,
  cumulativeTransferRatio: 0.7,
  aggregationFirstTransferDate: new Date("2023-06-20"),
} as const;

/** 과점주주(§94①4다) — 영 §168② 기납부세액 29,200,000 */
const blk = base({ marketType: "other_asset", ...GATE_PASS, priorMajorShareholderTax: 29_200_000 });
/** 코스피 대주주 1종목(주식 그룹) */
const lst = base({
  marketType: "kospi", selfShareRatio: 0.03, shareCount: 100, perShareTransferPrice: 500_000,
  perShareAcquisitionPrice: 100_000, actualExpenses: 0, transferDate: new Date("2026-03-02"),
  isSmallMediumEnterprise: false,
});

describe("view-stock-02 — 기타자산 1건 + 주식 합산에서 영 §168② 차감", () => {
  const sBlk = calculateStockTransferTax(blk);
  const sLst = calculateStockTransferTax(lst);

  it("전제: 단건 과점 종목은 차감한다 (403,185,000 − 29,200,000 = 373,985,000)", () => {
    expect(sBlk.clause168_2Credit).toEqual({
      grossCalculatedTax: 403_185_000,
      deducted: 29_200_000,
      localDeducted: 2_920_000,
    });
    expect(sBlk.calculatedTax).toBe(373_985_000);
    expect(sLst.calculatedTax).toBe(7_500_000);
  });

  for (const [name, order, blkIdx] of [
    ["과점 → 대주주", [blk, lst], 0],
    ["대주주 → 과점", [lst, blk], 1],
  ] as const) {
    it(`${name}: 합산의 과점 종목 산출세액 = 단건 · 총계 = 단건 합`, () => {
      const agg = calculateStockTransferTaxAggregate([...order]);
      expect(agg.otherAssetComparativeTax).toBeUndefined(); // 기타자산 1건 — §104⑤ 비교 없음
      const item = agg.items[blkIdx];
      expect(item.calculatedTax).toBe(373_985_000);
      expect(item.clause168_2Credit).toEqual(sBlk.clause168_2Credit);
      expect(item.localIncomeTax).toBe(sBlk.localIncomeTax);
      expect(agg.totalClause168_2Deducted).toBe(29_200_000);
      expect(agg.totalCalculatedTax).toBe(381_485_000);
      expect(agg.totalFinalTax).toBe(381_485_000);
      expect(agg.totalLocalIncomeTax).toBe(38_148_500);
    });
  }

  it("기납부세액 입력 유무로 총계가 정확히 차감액만큼 달라진다", () => {
    const noCredit = calculateStockTransferTaxAggregate([
      base({ marketType: "other_asset", ...GATE_PASS }),
      lst,
    ]);
    const withCredit = calculateStockTransferTaxAggregate([blk, lst]);
    expect(withCredit.totalCalculatedTax).toBe(noCredit.totalCalculatedTax - 29_200_000);
  });

  it("A-15 대조: 기타자산 2건(§104⑤ 비교) 경로의 총계는 그대로 — 차감이 두 번 빠지지 않는다", () => {
    const oa = (o: Partial<StockTransferInput> = {}) =>
      base({
        marketType: "other_asset", ...GATE_PASS, shareCount: 10_000, perShareTransferPrice: 50_000,
        perShareAcquisitionPrice: 20_000, actualExpenses: 0, ...o,
      });
    const noCredit = calculateStockTransferTaxAggregate([oa(), oa()]);
    const withCredit = calculateStockTransferTaxAggregate([oa({ priorMajorShareholderTax: 5_000_000 }), oa()]);
    expect(withCredit.otherAssetComparativeTax).toBeDefined();
    expect(withCredit.totalCalculatedTax).toBe(noCredit.totalCalculatedTax - 5_000_000);
  });
});
