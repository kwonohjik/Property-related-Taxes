/**
 * 2026.12.22. 공포 개정세법 「개정 미반영」 고지 — 주식 계산기 (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * route 단건·다종목 응답의 `lawChangeNotices` 경계, 대상이 아닌 자산(장내 소액주주), 기타자산 · 국외주식의 별도 id(D-2), 화면 렌더, 세액 불변.
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import { StockAggregateSummaryCard } from "@/components/calc/results/StockAggregateSummaryCard";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const DOMESTIC = ["treasury_stock", "exit_tax_reentry"];
const ids = (r: J): string[] => (r.lawChangeNotices ?? []).map((n: J) => n.id);
const noticeLines = (c: HTMLElement) => Array.from(c.querySelectorAll("li")).filter((li) => /^\[(개정 미반영|확인 필요)\]/.test(li.textContent ?? ""));

async function calc(body: unknown): Promise<J> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.result;
}

/** 비상장 소액주주(20%) · 1,000주 · 양도 5억 · 취득 1억 */
const unlisted = (transferDate: string, over: Record<string, unknown> = {}) => ({
  marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1e8, isLargestShareholderGroup: false,
  combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: "2025-12-31", isQualifyingBlockShareholder: false,
  isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
  isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: "2020-01-01", transferDate,
  shareCount: 1000, totalIssuedShares: 1_000_000, acquisitionCause: "purchase", transferPriceMode: "actual", transferActualInputMode: "per_share",
  perShareTransferPrice: 500_000, acquisitionMode: "actual", perShareAcquisitionPrice: 100_000, acquiredBeforeListing: false,
  tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", filingType: "preliminary", filingDate: "2028-08-31",
  isElectronicFiling: false, filingViolation: "none", isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
  ...over,
});
/** §104①9호 — 부동산과다보유 법인(라목) + 비사업용 토지 50% 이상 */
const NBL_CORP = { marketType: "other_asset", isHeavyRealEstateForRate: true, nblRatioOfCorpAssets: 0.6 };
const foreign = (transferDate: string) => ({
  marketType: "foreign_stock", yearsResidentInKorea: 7, isListedForeignCorp: true, stockName: "Example Corp", countryCode: "US", shareCount: 100,
  transferDate, transferPriceMode: "per_share", perShareTransferPriceForeign: 2000, transferCurrencyCode: "USD", transferExchangeRate: 1500,
  acquisitionDate: "2026-01-05", acquisitionMode: "actual", perShareAcquisitionPriceForeign: 800, acquisitionCurrencyCode: "USD",
  acquisitionExchangeRate: 1250, capitalExpenditureForeign: 0, transferCostForeign: 0, hasForeignTax: false, foreignTaxMethod: "credit", isElectronicFiling: false,
});

describe("route 단건", () => {
  it("국내주식 — 2026-12-31 없음 → 2027-01-01 있음, 산출세액 79,500,000 불변", async () => {
    const before = await calc(unlisted("2026-12-31"));
    const after = await calc(unlisted("2027-01-01"));
    expect("lawChangeNotices" in before).toBe(false);
    expect(ids(after)).toEqual(DOMESTIC);
    expect([before.calculatedTax, after.calculatedTax]).toEqual([79_500_000, 79_500_000]);
  });
  it("9호 주식 — 2028-01-01부터 가산율 +20%p를 계산하므로 미반영 고지가 없다", async () => {
    const before = await calc(unlisted("2027-12-31", NBL_CORP));
    const after = await calc(unlisted("2028-01-01", NBL_CORP));
    expect(before.taxCategory).toBe("other_asset_heavy_re_nbl");
    expect(ids(before)).toEqual(["treasury_stock_other_asset", "exit_tax_reentry"]);
    expect(ids(after)).toEqual(["treasury_stock_other_asset", "exit_tax_reentry", "business_succession"]);
    // 과세표준 3억9,750만 × 50%(2027) − 25,940,000 / × 60%(2028) − 25,940,000
    expect([before.calculatedTax, after.calculatedTax]).toEqual([172_810_000, 212_560_000]);
  });
  it("장내 소액주주에는 없다 — 기타자산(1호 세율) · 국외주식은 국내용 id를 쓰지 않는다", async () => {
    const otherAsset = await calc(unlisted("2028-01-01", { ...NBL_CORP, nblRatioOfCorpAssets: 0.4 }));
    const inMarket = await calc(unlisted("2028-01-01", { marketType: "kospi", isOnMarketTransaction: true }));
    expect(otherAsset.taxCategory).toBe("other_asset_heavy_re");
    expect(inMarket.taxCategory).toBe("listed_non_major_in_market");
    expect("lawChangeNotices" in inMarket).toBe(false);
    expect(ids(otherAsset)).not.toContain("treasury_stock");
    expect(ids(await calc(foreign("2027-06-01")))).toEqual(["treasury_stock_foreign"]);
  });
});

describe("route 다종목", () => {
  const agg = (items: unknown[]) => calc({ items, deductionMode: "aggregate" });

  it("합산 결과에 같은 항목은 한 번 — 국외 종목은 국외용 id", async () => {
    const r = await agg([unlisted("2027-01-01"), unlisted("2027-02-01"), foreign("2027-03-01")]);
    expect(ids(r)).toEqual([...DOMESTIC, "treasury_stock_foreign"]);
    expect(r.items.map(ids)).toEqual([DOMESTIC, DOMESTIC, ["treasury_stock_foreign"]]);
  });
  it("2026년 합산에는 없고 국외만 합산에는 국외 고지만 있다", async () => {
    expect("lawChangeNotices" in (await agg([unlisted("2026-11-01"), unlisted("2026-12-31")]))).toBe(false);
    expect(ids(await agg([foreign("2027-02-01"), foreign("2027-03-01")]))).toEqual(["treasury_stock_foreign"]);
  });
  it("결과 화면은 합산 요약까지 함께 그려도 한 번 — 마지막 종목이 국외여도 나온다", async () => {
    const r = await agg([unlisted("2027-01-01"), foreign("2027-03-01")]);
    const { container } = render(
      <StockTransferTaxResultView
        result={r.items[1]}
        shareCount={100}
        aggregate={{ items: r.items, aggregated: r }}
        aggregateSummary={<StockAggregateSummaryCard aggregate={r} names={["A", "B"]} />}
      />,
    );
    expect(noticeLines(container)).toHaveLength(3); // 국내 2건 + 국외 자기주식 1건
  });
});

describe("화면 — 단건·부담부증여", () => {
  it("단건 과세 화면이 한 번 그리고 2026년에는 그리지 않는다", async () => {
    const show = async (d: string) => noticeLines(render(<StockTransferTaxResultView result={await calc(unlisted(d))} shareCount={1000} />).container);
    expect(await show("2027-01-01")).toHaveLength(2);
    cleanup();
    expect(await show("2026-12-31")).toHaveLength(0);
  });
  it("K-OTC 비과세 화면에도 나온다 — 발행법인 취득이면 의제배당 문제가 남는다", async () => {
    const r = await calc(unlisted("2027-01-01", { isKOTCTrading: true, isSmallMediumEnterprise: true, isListedSmallShareholder: true }));
    expect(r.taxCategory).toBe("kotc_sme_mid_exempt");
    expect(noticeLines(render(<StockTransferTaxResultView result={r} shareCount={1000} />).container)).toHaveLength(2);
  });
  it("부담부증여 카드는 자산이 여럿이어도 묶음에 한 번만 그린다", async () => {
    const r = await calc(unlisted("2027-01-01"));
    expect(noticeLines(render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[r, r]} />).container)).toHaveLength(2);
  });
});
