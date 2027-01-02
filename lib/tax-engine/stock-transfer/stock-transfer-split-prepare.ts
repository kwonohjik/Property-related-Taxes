/**
 * split(분할·다건 lot) 모드 사전 계산 — lot 매칭 전 단계 일괄 (stock-transfer-tax.ts 800줄 정책 분리)
 *
 * 순서(⑤⑥ 미리보기 `stock-split-preview.ts`·비과세 echo 도 이 함수를 부른다 — single-source):
 *   ⓪ 분할 취득원가(영 §163①5호) lot별 치환 → ① ctx 빌드(영 §176의2④1호) → ② 의제취득일 전 매수 lot ②(영 §176의2④2호) → ③ allocateLots(자본조정 커서 — 매도일마다 남은 주식만 환산)
 */

import { applyPreDeemedToLots } from "./stock-pre-deemed-acquisition";
import { buildPreDeemedLotClause1Context } from "./stock-pre-deemed-lot-clause1";
import { createLotCapitalCursor } from "./lot-capital-adjustments";
import { allocateLots } from "./lot-allocation";
import { withSaleTotal } from "./lot-sale-amount";
import { resolveSplitAcquisitionLots } from "./stock-split-acquisition-lots";
import { blockShareholderSplitNotices } from "./block-shareholder-split-notices";
import type { classifyStockTransfer } from "./stock-classification";
import type { LotMatchingDetail, StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

export interface SplitPrepared {
  lotMatchingDetail: LotMatchingDetail;
  lotCapitalAdjustmentsDetail?: StockTransferResult["lotCapitalAdjustmentsDetail"];
  /** ② 가 적용된 매수 lot echo (`preDeemedLotsDetail.lots`) */
  preDeemedLotDetails: ReturnType<typeof applyPreDeemedToLots>["details"];
  warnings: string[];
  appliedRules: StockTransferResult["appliedRules"];
  /** ⓪ 분할 취득원가가 적용된 매수 lot echo — 없으면 undefined */
  lotSplitAcquisitionDetails?: StockTransferResult["lotSplitAcquisitionDetails"];
}

export function prepareSplitLots(
  rawInput: StockTransferInput,
  /** 세율 축(sub-lot 30% 게이트)에만 쓴다 — 금액 미리보기는 null */
  classification: ReturnType<typeof classifyStockTransfer> | null,
  is94_4: boolean,
): SplitPrepared {
  // ⓪ 분할 취득원가(영 §163①5호) — 의제취득일·자본조정·매칭보다 앞서 lot 단가를 확정한다
  const splitLots = resolveSplitAcquisitionLots(rawInput.acquisitionLots!, rawInput.acquisitionMode);
  const input: StockTransferInput = splitLots.details.length > 0 ? { ...rawInput, acquisitionLots: splitLots.lots } : rawInput;
  const warnings: string[] = classification?.blockShareholderGate?.passed ? blockShareholderSplitNotices(input) : [];
  const appliedRules: StockTransferResult["appliedRules"] = [];
  const isMajorAndNonSME =
    !input.isSmallMediumEnterprise &&
    (classification?.taxCategory === "listed_major" || classification?.taxCategory === "unlisted_major");
  // 의제취득일 전 매수 lot — 영 §176의2④2호 ② (자본조정 환산보다 앞) + ① ctx(매도 lot 별 비교는 allocateLots)
  const clause1 = buildPreDeemedLotClause1Context(input, is94_4);
  const preDeemedLots = applyPreDeemedToLots(input.acquisitionLots!, input.marketType, is94_4, clause1.ctx !== undefined);
  warnings.push(...preDeemedLots.warnings, ...clause1.warnings);
  if (preDeemedLots.applied) appliedRules.push("의제취득일물가상승가산");
  else if (clause1.ctx) {
    warnings.push("① 비교를 골랐지만 의제취득일 전 매수 lot 이 없어 비교할 대상이 없습니다(소득세법 시행령 §176의2④).");
  }
  // 자본조정 — 매칭이 매도일 순으로 전진시키는 커서(발생일에 남아 있던 주식만 환산)
  const capital =
    input.capitalAdjustments && input.capitalAdjustments.length > 0
      ? createLotCapitalCursor(input.capitalAdjustments)
      : undefined;
  const lotMatchingDetail = allocateLots(
    preDeemedLots.lots,
    withSaleTotal(input), // 합계·교환 입력은 총액이 정본이다
    input.costAllocationMethod!,
    isMajorAndNonSME,
    input.isSmallMediumEnterprise,
    input.specificMatchings,
    preDeemedLots.applied ? clause1.ctx : undefined,
    capital,
  );
  const capitalResult = capital?.result();
  if (capitalResult) warnings.push(...capitalResult.warnings);
  if (input.costAllocationMethod === "specific") appliedRules.push("로트개별법");
  else if (input.costAllocationMethod === "fifo") appliedRules.push("로트선입선출");
  else if (input.costAllocationMethod === "moving_avg") appliedRules.push("로트이동평균");
  warnings.push(...lotMatchingDetail.warnings);

  return {
    lotMatchingDetail,
    lotCapitalAdjustmentsDetail: capitalResult?.perLotApplied,
    preDeemedLotDetails: preDeemedLots.details,
    warnings,
    appliedRules,
    ...(splitLots.details.length > 0 ? { lotSplitAcquisitionDetails: splitLots.details } : {}),
  };
}
