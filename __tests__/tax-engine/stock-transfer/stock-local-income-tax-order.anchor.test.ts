/**
 * 주식 양도소득 지방소득세 — 법문 계산 순서 anchor (RO2612 X-stock 5)
 *
 * 지방세법 §103의2(세액계산의 순서, KoreanLaw MCP 2026-12-08 현행):
 *   1. 과세표준(§103 — 소득세 과세표준과 동일)에 §103의3 세율 → 양도소득에 대한 개인지방소득세 **산출세액**
 *   2. 산출세액에서 §103의4(→ 지방세특례제한법)에 따라 감면되는 세액을 공제 → **결정세액**
 * 지방세특례제한법 §167의2①(소득세 세액공제·감면액의 100분의 10, §104의8 전자신고 제외) · §97③(국외자산 외국납부세액공제의 100분의 10).
 * 주식 지방세율(§103의3①11호·12호, ⑧)은 소득세율의 정확히 1/10이라 지방 산출세액 = floor(소득세 산출세액 × 10%)다.
 *
 * ⇒ 지방소득세 = floorTen( floor(소득세 산출세액 × 10%) − floor(소득세 공제액 × 10%) )
 *    종전 엔진은 floorTen((소득세 산출세액 − 공제액) × 10%) — 공제를 지방 세율 적용 «전»에 빼 끝수가 달랐다(최대 10원).
 *    공제액 10%의 원 미만 끝수는 법문에 규정이 없어 엔진 정수 규칙(세율 × 금액 직후 절사)을 따른다 — 확인 필요.
 */

import { describe, it, expect } from "vitest";
import { calculateForeignStockTax } from "@/lib/tax-engine/stock-transfer/foreign-stock";
import type { ForeignStockInput } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import { calcStockLocalIncomeTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-helpers";

const BASE: ForeignStockInput = {
  marketType: "foreign_stock", yearsResidentInKorea: 7, isListedForeignCorp: true, stockName: "X", countryCode: "US",
  shareCount: 1000, transferDate: new Date("2025-09-30"), transferPriceMode: "per_share", perShareTransferPriceForeign: 150,
  transferCurrencyCode: "USD", transferExchangeRate: 1350, acquisitionDate: new Date("2022-03-15"), acquisitionMode: "actual",
  perShareAcquisitionPriceForeign: 80, acquisitionCurrencyCode: "USD", acquisitionExchangeRate: 1200, capitalExpenditureForeign: 0,
  transferCostForeign: 200, transferCostExchangeRate: 1350, hasForeignTax: false, foreignTaxMethod: "credit", isElectronicFiling: false,
};

describe("calcStockLocalIncomeTax — 지방 산출세액 → 공제 → 10원 미만 절사", () => {
  it("공제 없음 — floor(산출 × 10%) 후 10원 절사(종전과 같다)", () => {
    expect(calcStockLocalIncomeTax(20_746_000)).toBe(2_074_600);
    expect(calcStockLocalIncomeTax(20_746_095)).toBe(2_074_600);
  });
  it("경계 — 산출 20,746,000 · 공제 2,005: 2,074,600 − 200 = 2,074,400 (종전 순서는 2,074,390)", () => {
    expect(calcStockLocalIncomeTax(20_746_000, 2_005)).toBe(2_074_400);
  });
  it("공제가 산출을 넘으면 0 (지방세법 §103의4 단서)", () => {
    expect(calcStockLocalIncomeTax(1_000, 50_000)).toBe(0);
  });
});

describe("국외주식 단건 — 외국납부세액공제 2,005원", () => {
  it("지방소득세 = floorTen(2,074,600 − 200) = 2,074,400", () => {
    // 1.4852 USD × 1,350 = 2,005.02 → 원화 2,005
    const r = calculateForeignStockTax({
      ...BASE, hasForeignTax: true, foreignTaxPaidForeign: 1.4852, foreignTaxCurrencyCode: "USD", foreignTaxExchangeRate: 1350,
    });
    expect(r.incomeTax).toBe(20_746_000);
    expect(r.foreignTaxCreditApplied).toBe(2_005);
    expect(r.localIncomeTax).toBe(2_074_400);
  });
});
