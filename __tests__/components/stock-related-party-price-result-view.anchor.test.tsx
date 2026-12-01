/**
 * ⑦ 결과 화면 통합 — 가격 조정이 적용된 결과의 표시 일관성 (PR-6)
 *
 * 조정 «후» `result.transferPrice`가 화면의 «입력값 × 주식수» 등식·증권거래세 «양도가액 × 세율»에 섞이면 눈에 보이게 거짓이 된다.
 * 증권거래세는 조정 전 거래대가 기준이다(엔진 `contractTransferPrice`).
 */
import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";

vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

const BASE = {
  marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1e8, isLargestShareholderGroup: false,
  combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2025-12-31"),
  isQualifyingBlockShareholder: false, isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false,
  isSmallMediumEnterprise: false, isMidsizeEnterprise: false, isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false,
  acquisitionDate: new Date("2020-01-01"), transferDate: new Date("2026-06-01"), shareCount: 1000, totalIssuedShares: 1_000_000,
  acquisitionCause: "purchase", transferPriceMode: "actual", transferActualInputMode: "per_share", perShareTransferPrice: 500_000,
  acquisitionMode: "actual", acquisitionActualInputMode: "per_share", perShareAcquisitionPrice: 100_000,
  expenseMode: "actual", filingType: "preliminary", filingDate: new Date("2026-08-31"), isElectronicFiling: false,
  filingViolation: "none", isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
};

describe("가격 조정 결과 화면 — 숫자 등식이 거짓이 되지 않는다", () => {
  const r = calculateStockTransferTax({ ...BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" } as never) as unknown as StockTransferResult;
  const html = () =>
    render(<StockTransferTaxResultView result={r} shareCount={1000} transferActualInputMode="per_share" perShareTransferPrice={500_000} />).container.textContent ?? "";

  it("양도가액 산식 카드는 «1주당 단가 × 주식수 = 거래대가»(조정 전)로 등식을 맺는다", () => {
    const text = html();
    expect(text).toContain("1주당 양도가액 500,000 × 1,000주 = 500,000,000");
    expect(text).not.toContain("1주당 양도가액 500,000 × 1,000주 = 400,000,000");
  });
  it("조정 카드가 같이 보인다 — 「양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000」", () => {
    expect(html()).toContain("양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000");
  });
  it("증권거래세 카드의 «양도가액 × 세율»은 조정 전 거래대가(엔진 값 1,750,000과 맞는다)", () => {
    expect(r.securitiesTransactionTax?.totalTax ?? r.securitiesTransactionTax).toBeTruthy();
    const text = html();
    expect(text).toContain("양도가액 500,000,000 × 0.35%");
    expect(text).not.toContain("양도가액 400,000,000 × 0.35%");
  });
});
