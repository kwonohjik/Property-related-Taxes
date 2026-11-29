/**
 * @vitest-environment jsdom
 *
 * U-56 (표시만) — 취득 후 상장(§165⑤) 화면의 환원율 근거 표기 · 마크다운 별표 노출
 *
 *   - 환원율 10%의 근거는 「상속세 및 증여세법 시행규칙」 §17이다(소득세법 시행규칙 §81②가 위임).
 *     「상증령 §17」(시행령 — 배우자 상속재산 미분할 사유)으로 적지 않는다.
 *   - JSX 텍스트의 `**…**`는 React가 그대로 찍는다 → <strong>으로 강조한다.
 *
 * Review: docs/review/unlisted-stock-valuation-review-2026-11-28.md U-56
 */

import "fake-indexeddb/auto";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { PostListingDetailCard } from "@/components/calc/results/PostListingDetailCard";
import { PostListingFormulaPreview } from "@/components/calc/stock-transfer/PostListingFormulaPreview";
import { PostListingNetIncomeStatement } from "@/components/calc/stock-transfer/PostListingNetIncomeStatement";
import { createInitialStockFormData, type StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

const result = {
  acquiredBeforeListing: true,
  transferPrice: 44_753_000,
  acquisitionPrice: 26_064_147,
  estimatedBase: 5_824_000,
  estimatedDeduction: 58_240,
  usedEstimatedAcquisition: true,
  appliedRules: [],
  valuationDetail: {
    method: "post_listing_conversion",
    netAssetFloorApplied: false,
    finalPerShareValue: 5_824,
    conversionAcqStdPerShare: 5_824,
    conversionTransferStd: 10_000,
  },
  postListingDetail: {
    listingYearPerShareValue: 39_082,
    acquisitionYearPerShareValue: 28_451,
    conversionRatio: 0.72801,
    finalPerShareValue: 5_824,
    monthlyAccrualApplied: false,
    listingClosingAvg1Month: 8_001,
    appliedRules: [],
    warnings: [],
  },
} as unknown as StockTransferResult;

function formOf(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "상장후환산",
    marketType: "kosdaq",
    transferDate: "2024-06-01",
    acquisitionStdMode: "post_listing",
    unlistedDetailMode: "simple",
    listingDatePriceAvg1Month: "1000",
    listingYearNetIncomePerShare: "100",
    listingYearNetAssetPerShare: "200",
    acquisitionYearNetIncomePerShare: "30",
    acquisitionYearNetAssetPerShare: "40",
    shareCount: "10",
    ...o,
  };
}

describe("[U-56] 환원율 근거 = 상증법 시행규칙 §17 · 별표 노출 없음", () => {
  it("결과 카드 배지 「상증법 시행규칙 §17」 · 80% 하한 안내는 <strong> 강조", () => {
    const { container } = render(<PostListingDetailCard result={result} />);
    const text = container.textContent ?? "";
    expect(text).toContain("상증법 시행규칙 §17");
    expect(text).not.toContain("상증령 §17");
    expect(text).toContain("각 평가액에 개별로");
    expect(text).not.toContain("**");
    const strong = Array.from(container.querySelectorAll("strong")).map((el) => el.textContent);
    expect(strong).toContain("각 평가액에 개별로");
  });

  it("입력 미리보기 80% 하한 안내에 별표가 없다", () => {
    const { container } = render(<PostListingFormulaPreview form={formOf()} />);
    const text = container.textContent ?? "";
    expect(text).toContain("각 평가액에 개별로");
    expect(text).not.toContain("**");
  });

  it("순손익 계산서 제목 근거 「소득세법 시행규칙 §81② → 상증법 시행규칙 §17」", () => {
    const { container } = render(
      <PostListingNetIncomeStatement form={formOf()} onChange={vi.fn()} mode="full" />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("소득세법 시행규칙 §81② → 상증법 시행규칙 §17");
    expect(text).not.toContain("상증령 §17");
  });
});
