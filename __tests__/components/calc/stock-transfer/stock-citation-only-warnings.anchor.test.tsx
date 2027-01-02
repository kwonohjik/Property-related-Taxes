/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 — 조문·내부 표시만 있는 경고 제거 (비상장 보충평가 · 거래정지 · 매매사례 개산공제)
 *
 *   CW-1  정상 입력이면 어느 경로에서도 경고가 없다 · 세액은 수정 전 실측값 그대로
 *   CW-2  설명 문장인 경고는 그대로 전달된다
 *   CW-3  경고에만 있던 평가 방법(반전·순자산 단독·큰 금액)은 환산취득가 카드의 안내 줄로 남는다
 *   CW-4  매매사례 — 개산공제 기준의 평가 방법은 매매사례 카드가 보여 준다
 *   CW-5  증여 부담부 카드 — 환산 산식 카드가 없으므로 80% 하한까지 여기서 보여 준다(취득 후 상장 포함)
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { EstimatedValuationBreakdown } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";

afterEach(cleanup);

type Over = Partial<StockTransferInput>;
const run = (over: Over = {}) =>
  calculateStockTransferTax({
    marketType: "unlisted", isMajorShareholder: true, selfShareRatio: 0.1, selfMarketCap: 0,
    isLargestShareholderGroup: false, combinedShareRatio: 0, combinedMarketCap: 0,
    isVentureCompany: false, isKOTCTrading: false, priorYearEndDate: new Date("2025-12-31"),
    isQualifyingBlockShareholder: false, isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: true, isMidsizeEnterprise: false, isListedSmallShareholder: false,
    acquisitionDate: new Date("2015-07-01"), transferDate: new Date("2026-02-26"),
    shareCount: 1_000, totalIssuedShares: 10_000, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 20_000, acquisitionMode: "estimated",
    acquiredBeforeListing: false, tradingHaltAtTransfer: false,
    transferYearNetIncomePerShare: 12_000, transferYearNetAssetPerShare: 9_000,
    acquisitionYearNetIncomePerShare: 6_000, acquisitionYearNetAssetPerShare: 5_000,
    bookLost: false, expenseMode: "estimated", filingType: "preliminary", filingDate: new Date("2026-08-31"),
    isElectronicFiling: false, filingViolation: "none", isFraudulent: false, isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput);

const LISTED: Over = { marketType: "kosdaq", transferDatePriceAvg1Month: 10_000 };
const SALE_CASE: Over = {
  acquisitionMode: "sale_case", acquisitionMarketSamplePrice: 7_000, acquisitionMarketSampleDate: new Date("2015-07-10"),
};
const REVERSED_FLOORED: Over = { isHeavyRealEstateForValuation: true, acquisitionYearNetIncomePerShare: 10 };
const PRE_2007: Over = {
  transferDate: new Date("2006-02-26"), acquisitionDate: new Date("2003-07-01"), filingDate: new Date("2006-05-31"),
};
const GA = "liquidation_or_owner_death" as const;
const NA = "no_business_or_short_or_closed" as const;
const REVERSAL_LINE = "순손익가치와 순자산가치를 2 대 3으로 가중평균 (소득세법 시행령 §165④1 괄호)";

const breakdown = (over: Over) => render(<EstimatedValuationBreakdown result={run(over)} />).container.textContent ?? "";

describe("CW-1: 정상 입력이면 경고가 없다 · 세액 불변", () => {
  it.each<[string, Over, number]>([
    ["비상장 가중평균", {}, 1_414_720],
    ["비상장 가중치 반전", { isHeavyRealEstateForValuation: true }, 1_371_550],
    ["비상장 80% 하한", { transferYearNetIncomePerShare: 100, acquisitionYearNetIncomePerShare: 100 }, 1_269_770],
    ["비상장 순자산 단독 양측", { netAssetOnlyReason: GA, acquisitionNetAssetOnlyReason: GA }, 1_267_770],
    ["비상장 순자산 단독 취득만", { acquisitionNetAssetOnlyReason: NA }, 1_638_140],
    // 2015.12.31. 이전 중소기업 대주주 10% 단일세율(ST-10) — 과세표준 7,440,000
    ["비상장 2007.2.27. 이전", PRE_2007, 744_000],
    ["취득시 장부분실 액면가", { acqFaceValueOnly: true, acqFaceValuePerShare: 5_000 }, 1_638_140],
    ["양도일 거래정지", { ...LISTED, tradingHaltAtTransfer: true }, 1_414_720],
    ["취득일 거래정지", { ...LISTED, tradingHaltAtAcquisition: true }, 1_248_800],
    ["취득일 거래정지 반전·하한", { ...LISTED, ...REVERSED_FLOORED, tradingHaltAtAcquisition: true }, 1_892_000],
    ["매매사례", SALE_CASE, 2_088_800],
    ["매매사례 반전·하한", { ...SALE_CASE, ...REVERSED_FLOORED }, 2_092_000],
  ])("%s", (_name, over, tax) => {
    const r = run(over);
    expect(r.warnings).toEqual([]);
    expect(r.calculatedTax).toBe(tax);
  });
});

describe("CW-2: 설명 문장인 경고는 남는다", () => {
  it("비상장 — 취득·양도 기준시가 0", () => {
    const w = run({ acquisitionYearNetIncomePerShare: 0, acquisitionYearNetAssetPerShare: 0 }).warnings.join(" ");
    expect(w).toContain("취득기준시가 또는 양도기준시가가 0입니다");
  });
  it("취득일 거래정지 — 종가평균 0", () => {
    const w = run({ ...LISTED, tradingHaltAtAcquisition: true, transferDatePriceAvg1Month: 0 }).warnings.join(" ");
    expect(w).toContain("종가평균이 0 이하");
  });
});

describe("CW-3: 환산취득가 카드의 평가 방법 줄", () => {
  it("가중치 반전", () => expect(breakdown({ isHeavyRealEstateForValuation: true })).toContain(REVERSAL_LINE));
  it("취득 당시만 순자산 단독", () => {
    const t = breakdown({ acquisitionNetAssetOnlyReason: NA });
    expect(t).toContain("취득 당시 평가 = 순자산가치 단독 (소득세법 시행령 §165④3 나목)");
    expect(t).not.toContain("양도 당시 평가 =");
  });
  it("양측 순자산 단독이면 반전 줄은 없다", () => {
    const t = breakdown({ netAssetOnlyReason: GA, acquisitionNetAssetOnlyReason: GA, isHeavyRealEstateForValuation: true });
    expect(t).toContain("양도 당시 평가 = 순자산가치 단독");
    expect(t).toContain("취득 당시 평가 = 순자산가치 단독");
    expect(t).not.toContain("2 대 3");
  });
  it("2007.2.27. 이전 양도 — 큰 금액", () =>
    expect(breakdown(PRE_2007)).toContain("평가액 = 순손익가치·순자산가치 중 큰 금액"));
  it("보통 가중평균이면 줄이 없다", () => {
    const t = breakdown({});
    expect(t).not.toMatch(/2 대 3|순자산가치 단독|큰 금액/);
  });
  it("거래정지 — 경고에서 뺀 §165③ 근거는 카드에 남아 있다", () => {
    expect(breakdown({ ...LISTED, tradingHaltAtAcquisition: true })).toContain("취득일 거래정지·관리종목 — 소령 §165③");
    cleanup();
    expect(breakdown({ ...LISTED, tradingHaltAtTransfer: true })).toContain("양도일 거래정지·관리종목 — 소령 §165③");
  });
  it("80% 하한 줄은 한 번씩만 나온다", () => {
    const t = breakdown({ transferYearNetIncomePerShare: 100, acquisitionYearNetIncomePerShare: 100 });
    expect(t.match(/80% 하한 발동/g)).toHaveLength(2);
    expect(t).not.toContain("80% 하한 적용 (");
  });
});

describe("CW-4: 매매사례 카드", () => {
  const view = (over: Over) =>
    render(<StockTransferTaxResultView result={run(over)} shareCount={1_000} />);
  it("개산공제 기준의 반전·하한을 보여 준다", () => {
    view({ ...SALE_CASE, ...REVERSED_FLOORED });
    const t = screen.getByTestId("market-sample-basis-lines").textContent ?? "";
    expect(t).toContain(REVERSAL_LINE);
    expect(t).toContain("80% 하한 적용 (취득 당시)");
  });
  it("보통 가중평균이면 줄이 없고 조문만 있는 경고도 없다", () => {
    const { container } = view(SALE_CASE);
    expect(screen.queryByTestId("market-sample-basis-lines")).toBeNull();
    expect(container.textContent).not.toMatch(/⚠ 소득세법 시행령 §\S+/);
    expect(container.textContent).toContain("개산공제) — 법 §97②2호 본문·영 §163⑥4");
    expect(container.textContent).not.toContain("§165③");
  });
});

describe("CW-5: 증여 부담부 카드", () => {
  const lines = (over: Over) => {
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[run(over)]} />);
    return screen.queryAllByTestId("burdened-stock-valuation-basis").map((e) => e.textContent ?? "");
  };
  it("비상장 80% 하한 — 양도·취득", () => {
    const l = lines({ transferYearNetIncomePerShare: 100, acquisitionYearNetIncomePerShare: 100 });
    expect(l).toHaveLength(2);
    expect(l[0]).toContain("80% 하한 적용 (양도 당시)");
    expect(l[1]).toContain("80% 하한 적용 (취득 당시)");
  });
  it("취득 후 상장 — 취득일 현재 순자산 단독", () => {
    const l = lines({
      marketType: "kosdaq", acquisitionDate: new Date("2004-07-01"), listingDate: new Date("2009-08-21"),
      acquiredBeforeListing: true, transferDatePriceAvg1Month: 8_659, listingDatePriceAvg1Month: 8_001,
      listingYearNetIncomePerShare: 61_570, listingYearNetAssetPerShare: 5_352,
      acquisitionYearNetIncomePerShare: 44_520, acquisitionYearNetAssetPerShare: 4_348,
      acquisitionNetAssetOnlyReason: NA,
    });
    expect(l).toEqual(["취득일 현재 평가 = 순자산가치 단독 (소득세법 시행령 §165④3 나목)"]);
  });
  it("실지취득가액이면 줄이 없다", () => {
    expect(lines({ acquisitionMode: "actual", perShareAcquisitionPrice: 5_000 })).toEqual([]);
  });
});
