/**
 * @vitest-environment jsdom
 *
 * anchor: 비상장주식 리뷰 2026-11-28 minor — 표시 항목(세액 불변).
 *
 *   U-34  취득일 거래정지 결과 산식 — 우변 = 가중평균, 80% 하한은 다음 줄 · 취득측 하한 echo · 비과세 정보용 분기 parity
 *   U-37  취득 후 상장 결과 카드 — 산식 변수값 = 0 하한 후 값 + «원값 → 0» 안내
 *   U-39  ⑤ 미리보기 결산서 모드 — 결손 법인 합성 0을 간이 잔존 값으로 바꾸지 않는다
 *   U-40  ⑤ 미리보기 — 1주당 × 주식수는 「취득 당시 기준시가 합계(개산공제 기준)」 (환산취득가 아님)
 *   U-55  ⑤ 안내 산식 — 2:3 반전·2007.2.27. 이전 max를 미리보기와 같게
 *   U-35  ⑤ 미리보기 1주당 = 엔진과 같은 정수 분수식
 */

import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calcPostListingConversion } from "@/lib/tax-engine/stock-transfer/stock-valuation-post-listing";
import { computeInformationalAcquisition } from "@/lib/tax-engine/stock-transfer/exempt-informational-acquisition";
import { EstimatedValuationBreakdown } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { PostListingDetailCard } from "@/components/calc/results/PostListingDetailCard";
import { PostListingFormulaPreview } from "@/components/calc/stock-transfer/PostListingFormulaPreview";
import { PostListingValuationCard } from "@/components/calc/stock-transfer/PostListingValuationCard";
import { UNLISTED_MESSAGES } from "@/lib/tax-engine/stock-transfer/unlisted-messages";
import { createInitialStockFormData, type StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type {
  StockTransferInput,
  StockTransferResult,
} from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

/** 코스닥 · 취득일 거래정지 · 취득연도 순손익 0 · 순자산 100,000 · 양도 종가평균 200,000 · 1,000주 × 200,000 */
function haltInput(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kosdaq",
    isMajorShareholder: false,
    selfShareRatio: 0,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    isVentureCompany: false,
    isKOTCTrading: false,
    isOnMarketTransaction: false,
    priorYearEndDate: new Date("2024-12-31"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    acquisitionDate: new Date("2018-01-01"),
    transferDate: new Date("2025-06-01"),
    shareCount: 1_000,
    totalIssuedShares: 10_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "per_share",
    perShareTransferPrice: 200_000,
    acquisitionMode: "estimated",
    transferDatePriceAvg1Month: 200_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    tradingHaltAtAcquisition: true,
    acquisitionYearNetIncomePerShare: 0,
    acquisitionYearNetAssetPerShare: 100_000,
    bookLost: false,
    expenseMode: "estimated",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: new Date("2025-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  };
}

describe("U-34 — 취득일 거래정지 결과 산식", () => {
  it("본체: 가중평균 40,000 → 80% 하한 80,000 두 줄 · 환산취득가 80,000,000 불변", () => {
    const r = calculateStockTransferTax(haltInput());
    expect(r.acquisitionPrice).toBe(80_000_000);
    expect(r.valuationDetail?.method).toBe("halt_acquisition_conversion");
    expect(r.valuationDetail?.weightedAvgPerShare).toBe(40_000);
    expect(r.valuationDetail?.conversionAcqStdPerShare).toBe(80_000);
    expect(r.valuationDetail?.acquisitionNetAssetFloorApplied).toBe(true);
    const text = render(<EstimatedValuationBreakdown result={r} />).container.textContent ?? "";
    expect(text).toContain("순자산가치 100,000 × 2");
    expect(text).toContain("5 = 40,000");
    expect(text).toContain("→ 순자산가치 100,000 × 80100 = 80,000");
    expect(text).toContain("소득세법 시행령 §165④1 단서");
  });

  it("비과세 정보용 분기(computeInformationalAcquisition)도 같은 echo — 종전에는 가중평균·변수값이 없었다", () => {
    const r = computeInformationalAcquisition(haltInput(), 200_000_000, undefined);
    expect(r.acquisitionPrice).toBe(80_000_000);
    expect(r.valuationDetail).toMatchObject({
      weightedAvgPerShare: 40_000,
      niPerShare: 0,
      naPerShare: 100_000,
      acquisitionNetAssetFloorApplied: true,
      section165_4Model: "weighted",
    });
  });

  it("순손익 −50,000 → 산식 변수값은 0 하한 후 0 (적힌 숫자로 계산하면 가중평균)", () => {
    const r = calculateStockTransferTax(
      haltInput({ acquisitionYearNetIncomePerShare: -50_000, acquisitionYearNetAssetPerShare: 100_000 }),
    );
    expect(r.valuationDetail?.niPerShare).toBe(0);
    expect(r.valuationDetail?.weightedAvgPerShare).toBe(40_000);
  });

  it("하한 미발동 — 하한 줄 없음 · 우변 = 가중평균 = 평가액", () => {
    const r = calculateStockTransferTax(haltInput({ acquisitionYearNetIncomePerShare: 100_000 }));
    expect(r.valuationDetail?.acquisitionNetAssetFloorApplied).toBe(false);
    const text = render(<EstimatedValuationBreakdown result={r} />).container.textContent ?? "";
    expect(text).toContain("5 = 100,000");
    expect(text).not.toContain("→ 순자산가치");
  });
});

describe("U-37 — 취득 후 상장 결과 카드 변수값", () => {
  it("취득연도 순손익 −10,000 → 「−10,000 → 0」 안내 + 산식 0×3/5 + 10,000×2/5 = 4,000", () => {
    const post = calcPostListingConversion({
      transferDate: new Date("2025-06-01"),
      acquisitionDate: new Date("2004-07-01"),
      listingDate: new Date("2018-07-01"),
      acquiredBeforeListing: true,
      shareCount: 1_000,
      listingDatePriceAvg1Month: 10_000,
      listingYearNetIncomePerShare: 20_000,
      listingYearNetAssetPerShare: 20_000,
      acquisitionYearNetIncomePerShare: -10_000,
      acquisitionYearNetAssetPerShare: 10_000,
      isHeavyRealEstateForValuation: false,
    } as StockTransferInput);
    const result = {
      acquiredBeforeListing: true,
      postListingDetail: post,
      transferPrice: 10_000_000,
      acquisitionPrice: 8_000_000,
      valuationDetail: { conversionAcqStdPerShare: post.finalPerShareValue, conversionTransferStd: 10_000 },
    } as unknown as StockTransferResult;
    const text = render(<PostListingDetailCard result={result} />).container.textContent ?? "";
    expect(text).toContain("순손익가치 -10,000 → 0 (상속세 및 증여세법 시행령 §56 ① 후단 준용)");
    expect(text).toContain("취득연도 1주당 가중평균 = 순손익가치 0 ×");
    expect(text).not.toContain("순손익가치 -10,000 ×");
  });
});

function postForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "환산법인",
    marketType: "kosdaq",
    acquisitionStdMode: "post_listing",
    transferDate: "2023-02-26",
    ...o,
  };
}

describe("U-39 — 미리보기 결산서 모드 · 결손 법인", () => {
  it("listing_only 상장연도 결손 → 순손익 0으로 [2] 8,000(80% 하한) · 간이 잔존 61,570 무시", () => {
    const form = postForm({
      unlistedDetailMode: "listing_only",
      listingPriceDates: ["2018-07-02"],
      listingPriceClosing: ["8001"],
      niAddRow1Listing: "-1000000",
      niShareCountListing: "1000",
      naAssetTotalRow1Listing: "10000000",
      naShareCountListing: "1000",
      listingYearNetIncomePerShare: "61570", // 간이 모드 잔존값
      acquisitionYearNetIncomePerShare: "5000",
      acquisitionYearNetAssetPerShare: "4000",
      shareCount: "100",
    });
    const text = render(<PostListingFormulaPreview form={form} />).container.textContent ?? "";
    expect(text).toContain("= 0×3/5 + 10,000×2/5 = 4,000");
    expect(text).toContain("→ 순자산가치 10,000 × 80% = 8,000");
    expect(text).not.toContain("61,570");
    // 취득연도 5,000×3/5 + 4,000×2/5 = 4,600 → floor(8,001 × 4,600 / 8,000) = 4,600
    expect(text).toContain("= 4,600");
  });

  // 리뷰 후속 — 「입력됨」 게이트로 음수 순손익이 [2]·[3]에 그려진다 ⇒ 결과 카드(U-37)처럼 0 하한 후 값 + «원값 → 0»
  it("simple 상장연도 순손익 −10,000 → [2] 0×3/5 + 10,000×2/5 = 4,000 → 80% 하한 8,000 · 원값 안내", () => {
    const form = postForm({
      unlistedDetailMode: "simple",
      listingDatePriceAvg1Month: "5000",
      listingYearNetIncomePerShare: "-10000",
      listingYearNetAssetPerShare: "10000",
      acquisitionYearNetIncomePerShare: "5000",
      acquisitionYearNetAssetPerShare: "4000",
    });
    const text = render(<PostListingFormulaPreview form={form} />).container.textContent ?? "";
    expect(text).toContain("순손익가치 -10,000 → 0 (상속세 및 증여세법 시행령 §56 ① 후단 준용)");
    expect(text).toContain("= 0×3/5 + 10,000×2/5 = 4,000");
    expect(text).toContain("→ 순자산가치 10,000 × 80% = 8,000");
    expect(text).not.toContain("-10,000×3/5");
    // 취득연도 4,600 → floor(5,000 × 4,600 / 8,000) = 2,875
    expect(text).toContain("= 2,875");
  });

  it("listing_only 취득연도 직접 입력 순손익 −5,000 → [3] 0×3/5 + 4,000×2/5 = 1,600 → 80% 하한 3,200", () => {
    const form = postForm({
      unlistedDetailMode: "listing_only",
      listingPriceDates: ["2018-07-02"],
      listingPriceClosing: ["8000"],
      niAddRow1Listing: "50000000",
      niShareCountListing: "1000",
      naAssetTotalRow1Listing: "10000000",
      naShareCountListing: "1000",
      acquisitionYearNetIncomePerShare: "-5000",
      acquisitionYearNetAssetPerShare: "4000",
    });
    const text = render(<PostListingFormulaPreview form={form} />).container.textContent ?? "";
    expect(text).toContain("순손익가치 -5,000 → 0 (상속세 및 증여세법 시행령 §56 ① 후단 준용)");
    expect(text).toContain("= 0×3/5 + 4,000×2/5 = 1,600");
    expect(text).toContain("→ 순자산가치 4,000 × 80% = 3,200");
    expect(text).not.toContain("-5,000×3/5");
  });

  it("양수 순손익은 원값 안내 줄이 없다", () => {
    const form = postForm({
      unlistedDetailMode: "simple",
      listingDatePriceAvg1Month: "5000",
      listingYearNetIncomePerShare: "1000",
      listingYearNetAssetPerShare: "1000",
      acquisitionYearNetIncomePerShare: "408",
      acquisitionYearNetAssetPerShare: "408",
    });
    const text = render(<PostListingFormulaPreview form={form} />).container.textContent ?? "";
    expect(text).not.toContain("후단 준용");
  });
});

describe("U-40·U-35 — 미리보기 [4]", () => {
  it("1주당 × 주식수 = 취득 당시 기준시가 합계(개산공제 기준) · 1주당은 정수 분수식 2,040", () => {
    const form = postForm({
      unlistedDetailMode: "simple",
      listingDatePriceAvg1Month: "5000",
      listingYearNetIncomePerShare: "1000",
      listingYearNetAssetPerShare: "1000",
      acquisitionYearNetIncomePerShare: "408",
      acquisitionYearNetAssetPerShare: "408",
      shareCount: "10",
    });
    const text = render(<PostListingFormulaPreview form={form} />).container.textContent ?? "";
    expect(text).toContain("= 2,040");
    expect(text).toContain("취득 당시 기준시가 합계 (개산공제 기준 — 소득세법 시행령 §163⑥4) = 2,040 × 10주 = 20,400");
    expect(text).not.toContain("취득가액 =");
    expect(text).not.toContain("총취득가");
  });
});

describe("U-55 — 안내 산식 ②", () => {
  it("2:3 반전 법인 → 순손익가치 × 2/5 + 순자산가치 × 3/5", () => {
    const { container } = render(
      <PostListingValuationCard form={postForm({ isHeavyRealEstateForRate: true })} onChange={vi.fn()} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("②1주당 평가 = 순손익가치 × 25 + 순자산가치 × 35");
  });

  it("일반 법인 → 3/5 · 2/5 (대조)", () => {
    const { container } = render(<PostListingValuationCard form={postForm()} onChange={vi.fn()} />);
    expect(container.textContent).toContain("②1주당 평가 = 순손익가치 × 35 + 순자산가치 × 25");
  });

  it("2007.2.27. 이전 양도 → 「중 큰 금액」 (가중치 분수 없음)", () => {
    const { container } = render(
      <PostListingValuationCard form={postForm({ transferDate: "2006-06-01" })} onChange={vi.fn()} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain(`②1주당 평가 = 순손익가치·순자산가치 중 큰 금액 (${UNLISTED_MESSAGES.MAX_MODEL_CAPTION})`);
    expect(text).not.toContain("②1주당 평가 = 순손익가치 ×");
  });
});
