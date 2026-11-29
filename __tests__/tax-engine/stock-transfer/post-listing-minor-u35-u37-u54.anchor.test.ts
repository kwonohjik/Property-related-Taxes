/**
 * anchor: 비상장주식 리뷰 2026-11-28 minor — 취득 후 상장 환산(§165⑤) 엔진 3건.
 *
 * - U-35 비보정 경로도 정수 분수식 `floor(종가평균 × 취득일 평가 / 상장일 평가)` —
 *   종전 `floor(종가평균 × (취득일 평가 / 상장일 평가))` 부동소수 곱은 일부 입력에서 1원 과소.
 * - U-37 weightedBasis echo의 순손익·순자산 = 0 하한 적용 후 값(원값은 *Raw) — 표시 전용.
 * - U-54 listing_only에서 nested 결산서가 있으면 합성값(결손 0 포함), 없으면 flat.
 */

import { describe, it, expect } from "vitest";
import { calcPostListingConversion } from "@/lib/tax-engine/stock-transfer/stock-valuation-post-listing";
import { synthesizePostListingInput } from "@/lib/tax-engine/stock-transfer/post-listing-flat-adapter";
import type {
  NAYear,
  NIYear,
  StockTransferInput,
} from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

function conv(over: Partial<StockTransferInput>) {
  return calcPostListingConversion({
    transferDate: new Date("2023-02-26"),
    acquisitionDate: new Date("2004-07-01"),
    listingDate: new Date("2018-07-01"),
    acquiredBeforeListing: true,
    shareCount: 1_000,
    isHeavyRealEstateForValuation: false,
    ...over,
  } as StockTransferInput);
}

describe("U-35 — §165⑤ 1주당 취득기준시가 정수 분수식", () => {
  it("상장일 평가 1,000 · 취득일 평가 408 · 종가평균 5,000 → 2,040 (종전 2,039)", () => {
    const r = conv({
      listingDatePriceAvg1Month: 5_000,
      listingYearNetIncomePerShare: 1_000,
      listingYearNetAssetPerShare: 1_000,
      acquisitionYearNetIncomePerShare: 408,
      acquisitionYearNetAssetPerShare: 408,
    });
    expect(r.listingYearPerShareValue).toBe(1_000);
    expect(r.acquisitionYearPerShareValue).toBe(408);
    expect(r.monthlyAccrualApplied).toBe(false);
    expect(r.finalPerShareValue).toBe(2_040);
  });

  it("상장일 평가 10,000 · 취득일 평가 5,700 · 종가평균 100 → 57 (종전 56)", () => {
    const r = conv({
      listingDatePriceAvg1Month: 100,
      listingYearNetIncomePerShare: 10_000,
      listingYearNetAssetPerShare: 10_000,
      acquisitionYearNetIncomePerShare: 5_700,
      acquisitionYearNetAssetPerShare: 5_700,
    });
    expect(r.finalPerShareValue).toBe(57);
  });

  it("사례 48 (39,082 · 28,451 · 8,001) → 5,824 불변", () => {
    const r = conv({
      shareCount: 5_000,
      listingDatePriceAvg1Month: 8_001,
      listingYearNetIncomePerShare: 61_570,
      listingYearNetAssetPerShare: 5_352,
      acquisitionYearNetIncomePerShare: 44_520,
      acquisitionYearNetAssetPerShare: 4_348,
    });
    expect(r.listingYearPerShareValue).toBe(39_082);
    expect(r.acquisitionYearPerShareValue).toBe(28_451);
    expect(r.finalPerShareValue).toBe(5_824);
  });
});

describe("U-37 — weightedBasis echo = 0 하한 적용 후 값", () => {
  const common = {
    transferDate: new Date("2025-06-01"),
    listingDatePriceAvg1Month: 10_000,
    listingYearNetIncomePerShare: 20_000,
    listingYearNetAssetPerShare: 20_000,
  };

  it("순손익 −10,000 → 0: 0×3/5 + 10,000×2/5 = 4,000 (평가액은 80% 하한 8,000 불변)", () => {
    const r = conv({ ...common, acquisitionYearNetIncomePerShare: -10_000, acquisitionYearNetAssetPerShare: 10_000 });
    expect(r.weightedBasis?.acquisition).toEqual({
      netIncomeValue: 0,
      netAssetValue: 10_000,
      weightedRaw: 4_000,
      netIncomeValueRaw: -10_000,
    });
    expect(r.acquisitionYearPerShareValue).toBe(8_000);
    // 원값이 바뀌지 않은 쪽은 *Raw 키가 없다
    expect(r.weightedBasis?.listing).toEqual({ netIncomeValue: 20_000, netAssetValue: 20_000, weightedRaw: 20_000 });
  });

  it("순자산 −20,000 → 0 (2009.2.4. 이후 양도): 50,000×3/5 + 0×2/5 = 30,000", () => {
    const r = conv({ ...common, acquisitionYearNetIncomePerShare: 50_000, acquisitionYearNetAssetPerShare: -20_000 });
    expect(r.weightedBasis?.acquisition).toEqual({
      netIncomeValue: 50_000,
      netAssetValue: 0,
      weightedRaw: 30_000,
      netAssetValueRaw: -20_000,
    });
    expect(r.acquisitionYearPerShareValue).toBe(30_000);
  });

  it("2009.2.4. 전 양도는 순자산 0 하한이 없다 — echo도 음수 그대로, *Raw 없음", () => {
    const r = conv({
      ...common,
      transferDate: new Date("2008-06-01"),
      acquisitionYearNetIncomePerShare: 50_000,
      acquisitionYearNetAssetPerShare: -20_000,
    });
    expect(r.weightedBasis?.acquisition).toEqual({ netIncomeValue: 50_000, netAssetValue: -20_000, weightedRaw: 22_000 });
  });
});

describe("U-54 — listing_only 합성: nested 있으면 합성값(결손 0), 없으면 flat", () => {
  const niLoss: NIYear = { addA: [-1_000_000], subB: [], shareCount: 1_000, discountRate: 0.1 };
  const niAcq: NIYear = { addA: [0], subB: [], shareCount: 1_000, discountRate: 0.1 };
  const na = (assets: number): NAYear => ({
    assetTotalRow1: assets,
    assetAdd: [],
    assetSub: [],
    liabTotalRow8: 0,
    liabAdd: [],
    liabSub: [],
    goodwillRow19: 0,
    shareCount: 1_000,
  });

  it("결손 법인 상장연도 순손익 0 — 본문 flat 50,000으로 바뀌지 않는다(종전 50,000)", () => {
    const out = synthesizePostListingInput({
      transferDate: new Date("2023-02-26"),
      acquisitionDate: new Date("2004-07-01"),
      listingDate: new Date("2018-07-01"),
      isHeavyRealEstateForValuation: false,
      acquiredBeforeListing: true,
      listingDatePriceAvg1Month: 8_001,
      listingYearNetIncomePerShare: 50_000,
      listingYearNetAssetPerShare: 10_000,
      acquisitionYearNetIncomePerShare: 5_000,
      acquisitionYearNetAssetPerShare: 4_000,
      postListingDetail: {
        unlistedDetailMode: "listing_only",
        netIncome: { listing: niLoss, acquisition: niAcq },
        netAsset: { listing: na(10_000_000), acquisition: na(0) },
        monthlyAccrualToggle: false,
      },
    } as unknown as StockTransferInput);
    expect(out.listingYearNetIncomePerShare).toBe(0);
    expect(out.listingYearNetAssetPerShare).toBe(10_000);
    // closing 미제공 → flat 종가평균 유지(기존 동작)
    expect(out.listingDatePriceAvg1Month).toBe(8_001);
    // 상장일 평가 0×3/5 + 10,000×2/5 = 4,000 → 80% 하한 8,000 (종전 50,000·10,000 → 34,000)
    // 1주당 floor(8,001 × 4,600 / 8,000) = 4,600 (종전 floor(8,001 × 4,600 / 34,000) = 1,082)
    const r = calcPostListingConversion(out);
    expect(r.listingYearPerShareValue).toBe(8_000);
    expect(r.acquisitionYearPerShareValue).toBe(4_600);
    expect(r.finalPerShareValue).toBe(4_600);
  });
});
