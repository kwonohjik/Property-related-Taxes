/**
 * 주식 리뷰 ST-56 · ST-57 anchor 공용 시료.
 *
 * 국내 D : 비상장 대주주, 양도 300,000,000 − 취득 100,000,000 − 기본공제 2,500,000 = 197,500,000 × 20% = 39,500,000
 * 국외 F : (1,500 − 1,000) USD × 100주 × 1,000원 = 50,000,000 → 47,500,000 × 20% = 9,500,000
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

export function domForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "갑비상장",
    marketType: "unlisted",
    combinedShareRatio: "0", combinedMarketCap: "0",
    selfShareRatio: "30",
    selfMarketCap: "1000000000",
    priorYearEndDate: "2025-12-31",
    acquisitionDate: "2020-03-15",
    transferDate: "2026-02-20",
    shareCount: "10000",
    totalIssuedShares: "1000000",
    transferTotalPrice: "300000000",
    acquisitionTotalPrice: "100000000",
    filingViolation: "non_report",
    filingDate: "2026-09-01",
    ...o,
  };
}

export function foreignForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "Example Corp",
    marketType: "foreign_stock",
    yearsResidentInKorea: "7",
    isListedForeignCorp: true,
    fgCountryCode: "US",
    acquisitionDate: "2025-01-05",
    transferDate: "2026-03-02",
    shareCount: "100",
    perShareTransferPriceForeign: "1500",
    transferCurrencyCode: "USD",
    transferExchangeRate: "1000",
    perShareAcquisitionPriceForeign: "1000",
    acquisitionCurrencyCode: "USD",
    acquisitionExchangeRate: "1000",
    filingViolation: "non_report",
    filingDate: "2027-06-05",
    ...o,
  };
}

export async function postStock(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

/** `fetch`를 route POST 로 돌린다 — ④⑬ 호출 함수를 그대로 태우기 위한 stub */
export async function routeFetch(_url: unknown, init?: { body?: unknown }) {
  const { status, json } = await postStock(JSON.parse(String(init?.body)));
  return { ok: status === 200, status, json: async () => json } as unknown as Response;
}
