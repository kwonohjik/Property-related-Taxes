/**
 * anchor 공용 — 폼 → ④ body → ⑨~⑭ route handler → 엔진 (화면과 같은 경로)
 */
import { POST } from "@/app/api/calc/stock-transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

export async function post(body: unknown) {
  const req = new Request("http://localhost/api/calc/stock-transfer", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
  });
  // route.POST는 NextRequest 타입을 받지만 Request 시뮬레이션으로 충분
  const res = await POST(req as unknown as Parameters<typeof POST>[0]);
  const json = await res.json();
  if (res.status !== 200) throw new Error(`route ${res.status}: ${JSON.stringify(json)}`);
  return json.result;
}

/** 대주주·비중소 국내주식 단건 실가 폼 — 날짜·수량·가액은 케이스가 덮는다 */
export function majorForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "테스트종목",
    marketType: "unlisted",
    combinedShareRatio: "0", combinedMarketCap: "0",
    isMajorShareholder: true,
    isSmallMediumEnterprise: false,
    selfShareRatio: "10",
    selfMarketCap: "10000000000",
    totalIssuedShares: "100000",
    priorYearEndDate: "2025-12-31",
    transferPriceMode: "actual",
    transferActualInputMode: "per_share",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "per_share",
    expenseMode: "actual",
    actualExpenses: "0",
    filingType: "preliminary",
    filingDate: "2026-08-31",
    ...o,
  };
}
