/**
 * 증여세 결과뷰 인쇄 선택 가용 id — GiftTaxResultView에서 분리(800줄 정책, U-05).
 *
 * 현재 결과뷰에 실제 렌더되는 leaf id (각 섹션 렌더 가드와 1:1 — 설계 §2.1).
 * estateItems는 결과뷰가 활성 모드로 정제한 목록(resolveActiveUnlistedValuation 뒤)이다 —
 * 간편평가 항목에 남은 V2는 이미 빠져 있어 「비상장주식 별지4 부표3」을 가용으로 잡지 않는다.
 */
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { GiftPrintSectionId } from "@/lib/print/gift-print-sections";
import { isSimpleModeUnlisted } from "@/lib/calc/unlisted-valuation-mode";
import { giftResultWarnings } from "@/lib/calc/gift-result-warnings";
import { isInstallmentEligible } from "@/lib/tax-engine/credits/installment-payment";
import { isInstallmentSplitEligible } from "@/lib/tax-engine/credits/installment-split";
import { hasBuildingStdReport } from "@/components/calc/results/BuildingStdPriceReportSection";
import { hasGiftTwoStreamDetail } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { isOrdinaryGiftStreamEmpty } from "@/lib/calc/gift-ordinary-stream-empty";
import { hasRcBesshiForm } from "@/lib/calc/gift-deemed-rc-form";
import { hasGiftBesshi6 } from "@/lib/calc/besshi-6-casualty-data";

export function buildGiftAvailablePrintIds({
  result,
  estateItems,
  priorGifts,
  transferTaxResults,
  transferTaxError,
  stockTransferTaxResults,
  simpleGiftResult,
  simultaneousResults,
  filingDeadline,
  installmentEnabled,
}: {
  result: GiftTaxResult;
  estateItems: EstateItem[];
  priorGifts: unknown[];
  transferTaxResults: TransferTaxResult[];
  transferTaxError?: string;
  stockTransferTaxResults: StockTransferResult[];
  simpleGiftResult?: GiftTaxResult;
  simultaneousResults?: GiftTaxResult[];
  /** 신고기한(연장 전) — 분납 신설(2001.1.1.) 전이면 분납 카드가 렌더되지 않는다(SplitPaymentCard와 같은 술어) */
  filingDeadline?: string;
  /** 연부연납 신청 — 2천만원 이하여도 대상이 아닌 이유 카드가 그려진다 */
  installmentEnabled?: boolean;
}): Set<GiftPrintSectionId> {
  const s = new Set<GiftPrintSectionId>();
  const items = estateItems ?? [];
  s.add("core-result");
  s.add("tax-summary");
  if (result.generationSkipSurchargeDetail || result.generationSkipProvisoApplied)
    s.add("gen-skip-surcharge");
  // 카드(TaxCreditBreakdownCard) 자체 술어와 같다 — 일반 증여분 공제. 합산배제분만 공제가 있으면
  // 결과 합계 totalTaxCredit은 0보다 커도 카드가 null이라 빈 섹션이 인쇄됐다(RO2612 view-gift-05).
  if (result.creditDetail.totalCredit > 0) s.add("tax-credit");
  if (priorGifts.length > 0) s.add("prior-gift");
  // 이관 항목뿐이면 일반 증여분 서식 금액이 전부 0원 — 인쇄 선택에서 뺀다(화면 hasFilingFormTable과 같은 술어)
  if (result.filingFormRows && result.filingFormRows.length > 0 && !isOrdinaryGiftStreamEmpty(items, result.priorGiftsNotAggregated ? 0 : priorGifts.length))
    s.add("filing-form-10");
  if (items.some((it) => it.businessOpportunityDetail?.form && !it.businessOpportunityDetail.settlement)) s.add("filing-form-10-4");
  // 렌더 가드(GiftTaxResultView의 rcItem)와 같은 술어 — 화면에 있는 서식만 인쇄 선택에 뜬다
  if (items.some(hasRcBesshiForm)) s.add("filing-form-10-3");
  if ([result, ...(simultaneousResults ?? [])].some(hasGiftBesshi6)) s.add("besshi-6-casualty");
  if (result.aggregationExcludedDetail) s.add("aggregation-excluded");
  if (result.valuationResults.length > 0) s.add("valuation-form");
  if (hasBuildingStdReport({ estateItems: items })) s.add("building-std-report");
  if (items.some((it) => it.unlistedStockValuationV2)) s.add("unlisted-stock-besshi");
  if (items.some(isSimpleModeUnlisted)) s.add("unlisted-stock-simple");
  if (
    items.some(
      (it) =>
        it.category === "listed_stock" &&
        (it.listedStockAvgPrice ?? 0) > 0 &&
        (it.listedStockShares ?? 0) > 0
    )
  )
    s.add("listed-stock-besshi");
  if (installmentEnabled || isInstallmentEligible(result.finalTax)) s.add("installment");
  if (isInstallmentSplitEligible(result.finalTax, filingDeadline)) s.add("split-payment");
  // 연대납세의무로 gross-up이 적용되지 않은 안내도 같은 섹션에 그린다(RO2612 print-wiring-04)
  if (result.donorPaidTaxGrossUp?.applied || result.donorPaidTaxGrossUp?.reasonNotApplied === "joint_liability")
    s.add("donor-paid-grossup");
  if (result.farmlandReductionDetail) s.add("farmland-reduction");
  if (giftResultWarnings(result).length > 0) s.add("warnings");
  // 부담부증여 양도세 계산 실패 배너도 같은 섹션에 그린다(RO2612 print-wiring-04)
  if (transferTaxResults.length > 0 || transferTaxError) s.add("burdened-transfer-tax");
  if (stockTransferTaxResults.length > 0) s.add("burdened-stock-transfer-tax");
  // 세부담 비교 카드 — 부동산 또는 주식 양도세가 1건 이상 있어야 노출
  if (
    simpleGiftResult != null &&
    (transferTaxResults.length > 0 || stockTransferTaxResults.length > 0) &&
    !transferTaxError
  )
    s.add("burdened-gift-comparison");
  // 동시증여 추가 건 별지 제10호서식 (⑦-c 지점)
  if (simultaneousResults && simultaneousResults.length > 0) {
    s.add("simultaneous-filing-10");
  }
  if (hasGiftTwoStreamDetail(result)) s.add("two-stream-detail");
  if (result.appliedLaws.length > 0) s.add("applied-laws");
  return s;
}
