/**
 * @vitest-environment jsdom
 *
 * 취득 후 상장(소령 §165⑤) 표시 4건 — 2026-12-23 문제 풀이에서 발견
 *
 *   PD-1  결과 카드의 환산취득가 근거 = 소득세법 시행령 §176의2②1호 (§163⑨는 상속·증여 평가액 조항)
 *   PD-2  결과 카드의 입력 방식 배지는 입력 화면 선택지와 같은 한국어
 *   PD-3  적용 조문이 «경고»로 새지 않는다 — 카드가 이미 보여 준다. 진짜 경고는 남는다
 *   PD-4  상장일이 휴장일이면 알린다 — 날짜를 자동으로 옮기지는 않는다(§165⑤에 그런 규정이 없다)
 *   PD-5  종가 표 기간 안내 = 실제 표(상장일 ~ 1개월이 되는 날, 양쪽 포함)
 */
import "fake-indexeddb/auto";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { PostListingDetailCard } from "@/components/calc/results/PostListingDetailCard";
import { PostListingValuationCard } from "@/components/calc/stock-transfer/PostListingValuationCard";
import { PostListingClosingPriceTable, autoFillDates } from "@/components/calc/stock-transfer/PostListingClosingPriceTable";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

afterEach(cleanup);

function run(over: Partial<StockTransferInput> = {}) {
  return calculateStockTransferTax({
    marketType: "kosdaq", isMajorShareholder: true, selfShareRatio: 0.02, selfMarketCap: 0,
    isLargestShareholderGroup: false, combinedShareRatio: 0, combinedMarketCap: 0,
    isVentureCompany: false, isKOTCTrading: false, priorYearEndDate: new Date("2025-12-31"),
    isQualifyingBlockShareholder: false, isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: true, isMidsizeEnterprise: false, isListedSmallShareholder: false,
    acquisitionDate: new Date("2004-07-01"), transferDate: new Date("2026-02-26"),
    shareCount: 5_000, totalIssuedShares: 1_253_600, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 8_950,
    acquisitionMode: "estimated", transferDatePriceAvg1Month: 8_659, transferStdInputMode: "daily",
    listingDate: new Date("2009-08-23"), listingDatePriceAvg1Month: 8_001, acquiredBeforeListing: true,
    tradingHaltAtTransfer: false,
    listingYearNetIncomePerShare: 61_570, listingYearNetAssetPerShare: 5_352,
    acquisitionYearNetIncomePerShare: 44_520, acquisitionYearNetAssetPerShare: 4_348,
    bookLost: false, expenseMode: "estimated", filingType: "preliminary", filingDate: new Date("2026-08-31"),
    isElectronicFiling: false, filingViolation: "none", isFraudulent: false, isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput);
}

function formOf(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    marketType: "kosdaq", acquisitionStdMode: "post_listing", unlistedDetailMode: "simple",
    transferDate: "2026-02-26", listingDate: "2009-08-23", ...o,
  } as StockTransferFormData;
}
const cardText = (o: Partial<StockTransferFormData> = {}) =>
  render(<PostListingValuationCard form={formOf(o)} onChange={vi.fn()} />).container.textContent ?? "";

describe("PD — 취득 후 상장 표시", () => {
  it("PD-0: 세액은 그대로다", () => {
    const r = run();
    expect(r.acquisitionPrice).toBe(30_098_625);
    expect(r.calculatedTax).toBe(2_372_030);
    expect(r.localIncomeTax).toBe(237_200);
  });

  it("PD-1: 환산취득가 근거는 §176의2②1호 — §163⑨로 적지 않는다", () => {
    const { container } = render(<PostListingDetailCard result={run()} />);
    const t = container.textContent ?? "";
    expect(t).toContain("소득세법 시행령 §176의2②1호");
    expect(t).toContain("양도일 이전 1개월 종가 일자별 입력 모드"); // 배너 문구까지 검사 범위에 든다
    expect(t).not.toContain("163⑨");
  });

  it.each([
    [undefined, "평가액 직접 입력"],
    ["listing_only", "상장연도만 재무제표"],
    ["full", "재무제표로 계산"],
  ])("PD-2: 입력 방식 배지 %s → %s", (mode, label) => {
    const r = run();
    const post = { ...r.postListingDetail!, detail: mode ? ({ mode } as never) : undefined };
    const { container } = render(<PostListingDetailCard result={{ ...r, postListingDetail: post }} />);
    expect(container.textContent).toContain(label);
    expect(container.textContent).not.toMatch(/\bmode\b/i);
  });

  it("PD-3: 정상 입력이면 경고가 없다 — 80% 하한이 걸려도 조문만 있는 경고는 없다", () => {
    expect(run().warnings).toEqual([]);
    const floored = run({ acquisitionYearNetIncomePerShare: 100 });
    expect(floored.warnings).toEqual([]);
    // 경고에서 뺀 조문의 내용은 카드 산식에 남아 있다
    const text = render(<PostListingDetailCard result={floored} />).container.textContent ?? "";
    expect(text).toContain("가중평균이 순자산가치의 80%에 미달 — 소득세법 시행령 §165④1 단서");
  });

  it("PD-3b: 진짜 경고는 그대로 전달된다", () => {
    expect(run({ transferDatePriceAvg1Month: 0 }).warnings.join(" ")).toContain("종가평균이 0 이하");
    // 상장연도 평가 = 취득연도 평가 → §81④ 안내
    const same = run({ acquisitionYearNetIncomePerShare: 61_570, acquisitionYearNetAssetPerShare: 5_352 });
    expect(same.warnings.join(" ")).toContain("§81④");
  });

  it("PD-4: 상장일이 일요일이면 알리고, 날짜는 옮기지 않는다", () => {
    const t = cardText();
    expect(t).toContain("2009-08-23은 일요일이라 종가가 없습니다");
    expect(autoFillDates("2009-08-23")[0]).toBe("2009-08-23");
  });

  it("PD-4b: 거래일·12월 29일·미입력에는 알리지 않는다", () => {
    for (const listingDate of ["2009-08-21", "2009-12-29", ""]) {
      expect(cardText({ listingDate })).not.toContain("종가가 없습니다");
      cleanup();
    }
  });

  it("PD-4c: 평일 휴장일(2026-02-17 설날)도 알린다", () => {
    expect(cardText({ listingDate: "2026-02-17" })).toContain("2026-02-17은 휴장일이라 종가가 없습니다");
  });

  it("PD-5: 종가 표 기간 안내가 실제 표와 같다", () => {
    expect(autoFillDates("2009-08-21").at(-1)).toBe("2009-09-21");
    const t = render(<PostListingClosingPriceTable form={formOf({ listingDate: "" })} onChange={vi.fn()} />).container.textContent ?? "";
    expect(t).toContain("상장일부터 1개월이 되는 날까지");
    expect(t).not.toContain("전일까지");
    cleanup();
    expect(cardText()).not.toContain("32셀"); // 기간 길이는 달마다 다르다
  });
});
