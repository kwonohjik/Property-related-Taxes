/**
 * 주식 양도세 ④⑬ — 회원권(시설물이용권) 요청 본문.
 *
 * 회원권이 쓰는 값만 싣는다. 주식에서 회원권으로 바꾼 폼에 남은 대주주·비사업용 토지 비율·매수매도 건·가업상속
 * 값은 여기서 읽지 않으므로 전송되지 않는다(계획서 C16).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { appendCarryoverDonorBody } from "./stock-transfer-tax-api-carryover";
import { appendStockFilingBody } from "./stock-transfer-tax-api-filing";
import { facilityAcquisitionMode } from "./stock-facility-right-form";
import { facilityCause } from "./stock-facility-right-form";
import { facilityDonorMethod } from "./stock-facility-right-form";
import { buildFacilityStdPriceSource } from "./stock-facility-std-price-form";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";
import { parseIntOrZero } from "./stock-transfer-tax-api-parse";

export function buildFacilityRightApiBody(form: StockTransferFormData): Record<string, unknown> {
  const acquisitionMode = facilityAcquisitionMode(form);
  const acquisitionCause = facilityCause(form);
  const body: Record<string, unknown> = {
    marketType: "other_asset",
    otherAssetKind: form.otherAssetKind,
    // 스키마가 요구하는 주식 전용 값 — 회원권에는 해당이 없다
    isMajorShareholder: false,
    selfShareRatio: 0,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: form.transferDate,
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,

    acquisitionDate: form.acquisitionDate,
    transferDate: form.transferDate,
    shareCount: 1,
    totalIssuedShares: 1,
    acquisitionCause,

    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: parseIntOrUndef(form.transferTotalPrice),
    acquisitionMode,
    expenseMode: acquisitionMode === "actual" ? "actual" : "estimated",
    actualExpenses: acquisitionMode === "sale_case" ? 0 : parseIntOrZero(form.actualExpenses),
    realEstateGroupBasicDeductionUsed: parseIntOrZero(form.realEstateGroupBasicDeductionUsed),
  };

  if (acquisitionMode === "actual") {
    body.acquisitionActualInputMode = "total";
    body.acquisitionTotalPrice = parseIntOrUndef(form.acquisitionTotalPrice);
  } else {
    body.facilityStdPriceAtAcquisition = parseIntOrUndef(form.facilityStdPriceAtAcquisition);
  }
  if (acquisitionMode === "sale_case") {
    body.acquisitionMarketSamplePrice = parseIntOrUndef(form.acquisitionMarketSamplePrice);
    if (form.acquisitionMarketSampleDate) body.acquisitionMarketSampleDate = form.acquisitionMarketSampleDate;
  }

  if (acquisitionCause === "carryover_gift") {
    appendCarryoverDonorBody(body, { ...form, donorAcquisitionMethod: facilityDonorMethod(form) });
  } else if (acquisitionCause === "gift") {
    if (form.donorRelation) body.donorRelation = form.donorRelation;
    if (form.donorDeceased) body.donorDeceased = true;
  }
  const donorMethod = body.donorAcquisitionMethod;
  if (acquisitionMode === "estimated" || donorMethod === "estimated")
    body.facilityStdPriceAtTransfer = parseIntOrUndef(form.facilityStdPriceAtTransfer);
  if (acquisitionMode === "sale_case" || donorMethod === "sale_case")
    body.facilityEstimateBasis = form.facilityEstimateBasis || "sale_case"; // 3중 패턴 default

  // 산식으로 구하면 원재료만 보낸다 — 직접 입력 칸에 남은 값은 보내지 않는다(미완성이어도 보내 ⑧이 빠진 값을 짚게 한다)
  const source = buildFacilityStdPriceSource(form);
  if (source) {
    body.facilityStdPriceSource = source;
    delete body.facilityStdPriceAtAcquisition;
    delete body.donorAcquisitionStdPrice;
    if (source.method === "sale_price") delete body.facilityStdPriceAtTransfer;
  }

  appendStockFilingBody(body, form);
  return body;
}
