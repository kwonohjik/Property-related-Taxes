/**
 * D-2 — 주식 양도의 2027·2028·2032년 개정 고지(세액 불변).
 *  · 국외 · 기타자산 주식의 자기주식 취득(소득세법 §17②1호의2 · §94①3호 후단) — 확인 필요
 *  · 기업승계 주식 감면(조특법 §30의8① · 2028~2030년 양도)
 *  · 국외전출세 재입국 취득가액(§118의17⑤): 기타자산(다·라목) 2027.1.1.~ · 국외주식 2032.1.2.~
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { ForeignStockResultCard } from "@/components/calc/results/ForeignStockResultCard";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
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

const GEN_CORP = { marketType: "other_asset", isHeavyRealEstateForRate: true, nblRatioOfCorpAssets: 0.4 };
/** 비상장 대주주(중소기업) — 1,000주 · 1주 양도 1,000,000 · 취득 400,000 */
const major = (d: string) =>
  unlisted(d, { isMajorShareholder: true, selfShareRatio: 0.5, combinedShareRatio: 0.5, isLargestShareholderGroup: true, isSmallMediumEnterprise: true, perShareTransferPrice: 1_000_000, perShareAcquisitionPrice: 400_000 });

describe("N2-1 국외주식 단건", () => {
  it("2026-12-31 없음 · 2027-01-01 자기주식 확인 필요, 세액 불변", async () => {
    const before = await calc(foreign("2026-12-31"));
    const after = await calc(foreign("2027-01-01"));
    expect("lawChangeNotices" in before).toBe(false);
    expect(ids(after)).toEqual(["treasury_stock_foreign"]);
    expect(after.determinedTax).toBe(before.determinedTax);
    const text = after.lawChangeNotices[0];
    expect(text.tag).toBe("확인 필요");
    expect(text.text).not.toContain("매수청구권");
  });
  it("결과 화면에 한 번 그린다", async () => {
    const r = await calc(foreign("2027-06-01"));
    expect(noticeLines(render(<ForeignStockResultCard result={r} stockName="Example" />).container)).toHaveLength(1);
  });
  it("납세의무 없음(5년 미만 거주)에는 싣지 않는다", async () => {
    const r = await calc({ ...foreign("2027-06-01"), yearsResidentInKorea: 3 });
    expect(r.taxCategory).toBe("not_liable");
    expect("lawChangeNotices" in r).toBe(false);
  });
  it("N2-4 재입국 — 2032-01-01 없음 · 2032-01-02부터 «반영하지 않습니다»", async () => {
    expect(ids(await calc(foreign("2032-01-01")))).toEqual(["treasury_stock_foreign"]);
    const r = await calc(foreign("2032-01-02"));
    expect(ids(r)).toEqual(["treasury_stock_foreign", "exit_tax_reentry_foreign"]);
    expect(r.lawChangeNotices[1].text).toContain("반영하지 않습니다");
  });
});

describe("N2-2 기타자산 주식", () => {
  it("2026-12-31 없음 · 2027-12-31 자기주식 + 재입국 · 2028-01-01 기업승계 추가 · 9호 +20%p", async () => {
    const [y26, y27, y28] = [await calc(unlisted("2026-12-31", NBL_CORP)), await calc(unlisted("2027-12-31", NBL_CORP)), await calc(unlisted("2028-01-01", NBL_CORP))];
    expect("lawChangeNotices" in y26).toBe(false);
    expect(ids(y27)).toEqual(["treasury_stock_other_asset", "exit_tax_reentry"]);
    expect(ids(y28)).toEqual(["treasury_stock_other_asset", "exit_tax_reentry", "business_succession"]);
    // 과세표준 3억9,750만 × 60% − 25,940,000 = 212,560,000(2028)
    expect([y28.calculatedTax, y27.calculatedTax]).toEqual([212_560_000, y26.calculatedTax]);
  });
  it("1호 세율 기타자산도 같다(비사업용 고지 없음)", async () => {
    const r = await calc(unlisted("2028-01-01", GEN_CORP));
    expect(r.taxCategory).toBe("other_asset_heavy_re");
    expect(ids(r)).toEqual(["treasury_stock_other_asset", "exit_tax_reentry", "business_succession"]);
  });
});

describe("N2-3 기업승계 — 비상장 대주주", () => {
  it.each([
    ["2027-12-31", false], ["2028-01-01", true], ["2030-12-31", true], ["2031-01-01", false],
  ])("%s → %s, 산출세액 134,375,000 불변", async (d, shown) => {
    const r = await calc(major(d));
    expect(r.taxCategory).toBe("unlisted_major");
    expect(ids(r).includes("business_succession")).toBe(shown);
    expect(r.calculatedTax).toBe(134_375_000);
  });
  it("소액주주 · 양도차손에는 싣지 않는다", async () => {
    expect(ids(await calc(unlisted("2028-06-01")))).not.toContain("business_succession");
    expect(ids(await calc({ ...major("2028-06-01"), perShareAcquisitionPrice: 1_200_000 }))).not.toContain("business_succession");
  });
});

describe("다종목 — 국내 · 국외 고지가 서로를 지우지 않는다", () => {
  it("국내 + 국외", async () => {
    const r = await calc({ items: [unlisted("2027-01-01"), foreign("2027-03-01")], deductionMode: "aggregate" });
    expect(ids(r)).toEqual(["treasury_stock", "exit_tax_reentry", "treasury_stock_foreign"]);
  });
});
