/** `stock-review-medium-k.spec.ts` 시료 — 앱의 기본 폼에서 출발한다 */
import { createEmptyExitTaxHolding, createInitialStockFormData } from "../../lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "../../lib/stores/calc-wizard-stock-form";

/** 2026-09-01 출국 · 코스닥 10,000주 × (50,000 − 10,000) = 차익 4억 · 납부유예 + 옛 사유 */
export const EXIT_LEGACY_REASON_FORM: StockTransferFormData = {
  ...createInitialStockFormData(),
  marketType: "exit_tax",
  securityName: "전출 시료",
  etYearsResidentLast10: "10",
  etDepartureDate: "2026-09-01",
  etIsMajorShareholder: true,
  etHasFiledHoldingsReport: true,
  etDeferralRequested: true,
  etDeferralReason: "other_10yr",
  etHoldings: [
    {
      ...createEmptyExitTaxHolding(),
      id: "h1",
      stockName: "H1 코스닥",
      marketType: "kosdaq",
      shareCount: "10,000",
      acquisitionDate: "2015-01-02",
      perShareAcquisitionPrice: "10,000",
      departureDayValuationMode: "market_price",
      departureDayMarketPrice: "50,000",
    },
  ],
};

/** 비상장 대주주 · 1,000주 × (300,000 − 100,000) */
const DOMESTIC: StockTransferFormData = {
  ...createInitialStockFormData(),
  securityName: "비상장A",
  marketType: "unlisted",
  isMajorShareholder: true,
  selfShareRatio: "10",
  selfMarketCap: "10000000000",
  combinedShareRatio: "0",
  combinedMarketCap: "0",
  totalIssuedShares: "100000",
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2020-01-02",
  transferDate: "2026-06-15",
  shareCount: "1000",
  transferActualInputMode: "per_share",
  perShareTransferPrice: "300000",
  acquisitionMode: "actual",
  acquisitionActualInputMode: "per_share",
  perShareAcquisitionPrice: "100000",
  expenseMode: "actual",
  filingType: "final",
  filingDate: "2027-05-31",
};

/** 국외 500주 · 양도 200 USD × 1,350 = 135,000,000 · 취득 100 USD × 1,200 = 60,000,000 */
const FOREIGN: StockTransferFormData = {
  ...createInitialStockFormData(),
  securityName: "Example Corp",
  marketType: "foreign_stock",
  yearsResidentInKorea: "10",
  acquisitionDate: "2022-01-03",
  transferDate: "2026-06-16",
  shareCount: "500",
  perShareTransferPriceForeign: "200",
  transferExchangeRate: "1350",
  perShareAcquisitionPriceForeign: "100",
  acquisitionExchangeRate: "1200",
  filingType: "final",
  filingDate: "2027-05-31",
};

export const MULTI_DOMESTIC_AND_FOREIGN = { __multiStock: true, items: [DOMESTIC, FOREIGN] };
