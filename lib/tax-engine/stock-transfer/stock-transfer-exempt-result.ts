/**
 * stock-transfer-exempt-result — K-OTC 비과세 분기 result 조립 헬퍼.
 *
 * [GAP-B] stock-transfer-tax.ts 800줄 정책 분리.
 * buildExemptResult + calcTransferPriceSimple 두 함수를 본 파일로 추출.
 * orchestrator(stock-transfer-tax.ts)는 import하여 그대로 사용.
 */

import type {
  StockTransferInput,
  StockTransferResult,
  LotMatchingDetail,
} from "./types/stock-transfer.types";
import { classifyStockTransfer } from "./stock-classification";
import { stockPreliminaryBasisEcho } from "./stock-late-filing";
import { isSection94_4Category } from "./stock-classification";
import {
  buildAppliedThreshold,
  calcHoldingPeriod,
  applyDeemedAcquisitionDate,
} from "./stock-transfer-helpers";
import { summarizeLotHolding } from "./lot-holding";
import { prepareSplitLots } from "./stock-transfer-split-prepare";
import { activeSplitAcquisition } from "./stock-actual-acquisition";
import { buildSplitAcquisitionDetail } from "./stock-split-acquisition";
import { computeInformationalAcquisition } from "./exempt-informational-acquisition";
import { calcSecuritiesTransactionTax } from "./securities-transaction-tax";
import { STOCK_MANUAL_PENALTY_EXEMPT_NOTICE } from "./stock-filing-unit";

/** 분할 모드 활성 여부 — 비과세 분기에서도 lot 검산용 echo가 필요 */
function isSplitMode(input: StockTransferInput): boolean {
  return !!(
    input.acquisitionLots &&
    input.acquisitionLots.length > 0 &&
    input.transferLots &&
    input.transferLots.length > 0 &&
    input.costAllocationMethod
  );
}

/**
 * 비과세 분기 단순 양도가 산출 — actual(per_share|total) | exchange.
 * 비과세더라도 사용자가 입력한 데이터로 정보용 echo 시 필요.
 */
export function calcTransferPriceSimple(input: StockTransferInput): number {
  if (input.transferPriceMode === "actual") {
    const actualMode = input.transferActualInputMode ?? "per_share";
    if (actualMode === "total") return input.transferTotalPrice ?? 0;
    return (input.perShareTransferPrice ?? 0) * input.shareCount;
  }
  return (
    (input.exchangePropertyValue ?? 0) +
    (input.exchangeDebtRelief ?? 0) +
    (input.exchangeCash ?? 0)
  );
}

/**
 * K-OTC 비과세 (§94①3 나목 단서 등) 결과 조립.
 * 실제 세액은 0이지만 사용자가 입력한 데이터로 취득가액·평가 상세를 정보용으로 echo.
 */
export function buildExemptResult(
  input: StockTransferInput,
  classification: ReturnType<typeof classifyStockTransfer>,
): StockTransferResult {
  // 비과세 분기에서도 split 모드면 lotMatchingDetail 검산용 echo — 정상 경로와 같은 헬퍼(single-source · 계획서 Q-10)
  const split = isSplitMode(input)
    ? prepareSplitLots(input, null, isSection94_4Category(classification.taxCategory))
    : undefined;
  const lotMatchingDetail: LotMatchingDetail | undefined = split?.lotMatchingDetail;
  const lotSplitAcquisitionDetails = split?.lotSplitAcquisitionDetails ?? [];

  // 비과세더라도 사용자가 입력한 데이터로 취득가액·평가 상세를 정보용으로 계산해 echo (실 세액은 0 유지)
  const transferPrice = calcTransferPriceSimple(input);
  const info = computeInformationalAcquisition(input, transferPrice, lotMatchingDetail);
  // 분할 취득원가(영 §163①5호) echo — 정상 경로(`stock-transfer-tax.ts`)와 같은 게이트. 비과세라도 입력한 취득가액 근거는 남긴다
  const singleSplit = !lotMatchingDetail ? activeSplitAcquisition(input) : undefined;
  const splitAcquisitionDetail = singleSplit ? buildSplitAcquisitionDetail(singleSplit) : undefined;

  /**
   * 보유기간도 정보용으로 산정한다 — 세액에는 쓰이지 않지만 **별지 제84호서식 「05. 보유기간」**이
   * 비과세 뷰에서도 렌더된다. 종전에는 `0` 하드코딩이라 신고서에 「0개월」이 인쇄됐다.
   * 형제 비과세 경로(`applyExemptZeroing`)는 spread라 전부 보존한다 — 같은 비과세인데
   * 두 경로가 비대칭이었다. 정상 경로와 **같은 헬퍼**를 쓴다(의제취득일 영 §162⑦ 포함).
   */
  // 매수 건이 있으면 매칭된 매수 건이 보유기간을 정한다(정상 경로와 같은 leaf)
  const lotHolding = lotMatchingDetail
    ? summarizeLotHolding(lotMatchingDetail.matched, isSection94_4Category(classification.taxCategory))
    : undefined;
  const rawHolding = calcHoldingPeriod(input);
  const { effectiveDate: holdingStartDate, isDeemedApplied } = applyDeemedAcquisitionDate(
    rawHolding.startDate,
    isSection94_4Category(classification.taxCategory),
  );
  const holding = isDeemedApplied
    ? calcHoldingPeriod({ ...input, acquisitionDate: holdingStartDate })
    : rawHolding;

  return {
    ...stockPreliminaryBasisEcho(input),
    taxCategory: classification.taxCategory,
    appliedSection94: classification.appliedSection94,
    section94_2Applied: classification.section94_2Applied,
    isExempt: true,
    exemptReason: classification.exemptReason,
    // §104⑤ 크로스 조정용 호별 echo — **비과세는 전부 0**이다(aggregate
    // `computeOtherAssetComparativeTax`가 `!r.isExempt`로 거르는 것과 같은 규약).
    clause1BucketTaxBase: 0,
    clause1BucketTax: 0,
    clause9TaxBase: 0,
    clause9Tax: 0,

    // 이력 복원용 echo — 비과세라도 「몇 주를 팔았는가」는 그대로 남긴다
    shareCount: input.shareCount,
    transferPrice,
    // 비과세는 영 §158② 합산 대상이 **아니다**(합산 술어가 `!isExempt`를 요구한다) —
    // own* 은 합산 전후가 같다.
    ownTransferPrice: transferPrice,
    transferPriceBreakdown: undefined,

    acquisitionPrice: info.acquisitionPrice,
    ownAcquisitionPrice: info.acquisitionPrice,
    acquisitionMode: input.acquisitionMode,
    usedEstimatedAcquisition: info.usedEstimatedAcquisition,
    estimatedBase: info.estimatedBase,
    estimatedDeduction: undefined,

    valuationDetail: info.valuationDetail,
    // §165⑤ 환산 상세 — `:71`에서 실제로 계산해 취득가액에 쓰고도 버려지고 있었다.
    // 결과뷰 `PostListingDetailCard` 게이트가 `acquiredBeforeListing`만 채워진 채
    // 절반만 충족해 환산 산식 카드가 통째로 사라졌다.
    postListingDetail: info.postListingDetail,

    basicDeductionGroup: classification.basicDeductionGroup,

    expenses: 0,
    ownExpenses: 0,
    expenseMode: input.expenseMode,

    transferIncome: 0,
    basicDeduction: 0,
    taxBase: 0,

    appliedRate: 0,
    progressiveDeduction: undefined,
    calculatedTax: 0,

    underReportPenalty: 0,
    latePaymentPenalty: 0,
    electronicFilingCredit: 0,

    finalTax: 0,
    localIncomeTax: 0,

    holdingPeriodMonths: (lotHolding ?? holding).months,
    holdingPeriodDays: (lotHolding ?? holding).days,
    ...(lotHolding ? { lotHoldingMix: lotHolding.mix } : {}),
    // 단기 30%는 세율 축이라 비과세에서는 항상 false다 — 표시용 보유기간과는 별개.
    isShortTermHolding: false,

    lthdStartDate: null,

    appliedThreshold: buildAppliedThreshold(input, classification),

    warnings:
      input.manualFilingPenalty !== undefined || input.manualLatePaymentPenalty !== undefined
        ? [...classification.warnings, STOCK_MANUAL_PENALTY_EXEMPT_NOTICE]
        : classification.warnings,
    appliedRules:
      splitAcquisitionDetail || lotSplitAcquisitionDetails.length > 0
        ? [...classification.appliedRules, "§163①5호분할취득원가" as const]
        : classification.appliedRules,
    ...(splitAcquisitionDetail ? { splitAcquisitionDetail } : {}),
    ...(lotSplitAcquisitionDetails.length > 0 ? { lotSplitAcquisitionDetails } : {}),
    ...(split?.lotCapitalAdjustmentsDetail ? { lotCapitalAdjustmentsDetail: split.lotCapitalAdjustmentsDetail } : {}),
    // Round 4 C-02: 비과세 분기에서도 echo (UI 결과 카드 게이트 일관성)
    acquiredBeforeListing: input.acquiredBeforeListing,
    // E5-ⓑ: K-OTC 비과세 조기 반환 경로에도 증권거래세 echo (설계 STX-11)
    // ⚠️ spread 없는 명시 매핑 — TS 미감지, grep 자가점검 필수
    securitiesTransactionTax: calcSecuritiesTransactionTax(input, transferPrice),
  };
}
