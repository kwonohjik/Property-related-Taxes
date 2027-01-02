/**
 * 주식 양도소득세 — 오케스트레이터
 *
 * calculateStockTransferTax(input): StockTransferResult
 *
 * 계산 파이프라인 (STEP 1~12):
 *   1. 과세대상 판정 + 비과세 조기 반환
 *   2. 취득가액 결정 (실가 / 환산 / 액면가)
 *   3. 양도가액 결정
 *   4. 필요경비 (실가 / 개산공제 §163⑥4)
 *   5. 양도소득금액 = 양도가 − 취득가 − 필요경비
 *   6. 기본공제 §103①
 *   7. 과세표준 (1원 미만 절사 §47②)
 *   8. 세율 적용 (§104①11 / §55)
 *   9. 산출세액 (10원 미만 절사 §47①)
 *  10. 가산세·세액공제
 *  11. 지방소득세 (10원 미만 절사 §47③)
 *  12. 최종 결과 조립
 *
 * 법령: 소득세법 2026.4.21. 시행
 */

import type { StockTransferInput, StockTransferResult, LotMatchingDetail } from "./types/stock-transfer.types";
import type { ForeignStockInput, ForeignStockResult } from "./types/foreign-stock.types";
import type { ExitTaxInput, ExitTaxResult } from "./types/exit-tax.types";
import { calculateForeignStockTaxResolved } from "./foreign-stock-resolved";
import { calculateExitTax } from "./exit-tax";
import { classifyStockTransfer } from "./stock-classification";
import { withFacilityStdPrice } from "./stock-facility-std-price";
import { facilityStdPriceEcho } from "./stock-facility-std-price";
import { isSection94_4Category } from "./stock-classification";
import { calcHoldingPeriod, calcBasicDeduction, floorTaxBase, floorTen, applyDeemedAcquisitionDate, buildAppliedThreshold, buildPriorAggregation, isSplitMode } from "./stock-transfer-helpers";
import { applyClause168_2 } from "./stock-transfer-helpers";
import { computeCross89Adjustment } from "../comparative-104-5-cross";
import { isSec104_5LatterClauseInForce } from "../data/sec104-5-latter-clause-era";
import { stockFilingPenaltyEraNotice } from "../data/filing-penalty-base-era";
import {
  electronicFilingCreditNotice,
  isElectronicFilingCreditApplicable,
} from "../data/electronic-filing-credit-scope";
import { stockRevisedFilingNotice } from "../data/revised-filing-notice";
import { NBL_HEAVY_CORP_CATEGORIES } from "./stock-rate-tables";
import { nblHeavyCorpBracketsFor } from "./stock-basic-progressive-era";
import { stockLocalBasisOf } from "./stock-local-basis";
import { applyStockTaxRate } from "./stock-transfer-rate-calc";
import { majorFlatRateOf, majorStockRateNotices } from "./stock-major-rate-era";
import { stockPreliminaryBasisEcho } from "./stock-late-filing";
import { finalizeStockTax } from "./stock-transfer-finalize";
import { stockLatePaymentPeriodNotice } from "./stock-transfer-finalize";
import { routeStockPenaltyNotices } from "./stock-filing-unit";
import { buildPr2Detail } from "./stock-transfer-pr2-detail";
import { resolvePreDeemedBasis } from "./stock-pre-deemed-acquisition";
import { isPreDeemedPurchase } from "./stock-pre-deemed-acquisition";
import { resolveStockExpenses } from "./stock-transfer-expenses";
import { prepareSplitLots, type SplitPrepared } from "./stock-transfer-split-prepare";
import { isShortTermRateSplit, resolveSplitRateResult } from "./lot-allocation-tax";
import { withCommonExpenseSplit } from "./stock-common-expense-split";
import { summarizeLotHolding } from "./lot-holding";
import { buildExemptResult } from "./stock-transfer-exempt-result";
import { applyExemptZeroing } from "./apply-exempt-zeroing";
import { calcSecuritiesTransactionTax } from "./securities-transaction-tax";
import { resolveStockCarryover } from "./stock-carryover-resolve";
import { stockCarryoverFigures } from "./stock-carryover-units";
import { buildCarryoverEcho } from "./stock-transfer-carryover-echo";
import { calculateStockFamilyBusiness } from "./stock-family-business";
import { resolveAcquisitionBasis } from "./stock-acquisition-basis";
import { resolveStockRelatedParty } from "./stock-related-party-adjust";
import { addStockAcquisitionDelta } from "./stock-related-party-adjust";
import { stockRelatedPartyExemptNotice } from "./stock-related-party-adjust";
import { resolveDeemedProfit453 } from "./stock-deemed-profit-45-3";
import { resolveTaxedGiftAdjustment } from "./stock-taxed-gift-163-10";
import { isAutoSection35Applied } from "./stock-taxed-gift-163-10";
import { stockTaxedGiftExemptNotice } from "./stock-taxed-gift-163-10";
import { resolveExitTaxReentry } from "./stock-exit-tax-reentry";
import { exitTaxReentryMessage } from "./stock-exit-tax-reentry";
import { activeSplitAcquisition } from "./stock-actual-acquisition";
import { buildSplitAcquisitionDetail } from "./stock-split-acquisition";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { STOCK_SHORT_TERM_RATE } from "@/lib/tax-engine/legal-codes/stock";
import { stockLossOffsetNotice } from "./loss-offset-notice";
import { withStockAmendment2027Notices } from "./stock-amendment-2027";

// ============================================================
// 메인 계산 함수
// ============================================================

/**
 * 해외주식 양도소득세 오버로드 (PR-4A)
 * marketType="foreign_stock" 시 foreign-stock.ts 엔진으로 위임
 */
export function calculateStockTransferTax(input: ForeignStockInput): ForeignStockResult;
/**
 * 국외전출세 오버로드 (PR-4B)
 * marketType="exit_tax" 시 exit-tax.ts 엔진으로 위임
 */
export function calculateStockTransferTax(input: ExitTaxInput): ExitTaxResult;
export function calculateStockTransferTax(input: StockTransferInput): StockTransferResult;
export function calculateStockTransferTax(
  input: StockTransferInput | ForeignStockInput | ExitTaxInput,
): StockTransferResult | ForeignStockResult | ExitTaxResult {
  // foreign_stock 분기 — PR-4A 독립 도메인
  if ((input as ForeignStockInput).marketType === "foreign_stock") {
    return calculateForeignStockTaxResolved(input as ForeignStockInput);
  }

  // exit_tax 분기 — PR-4B 독립 도메인
  if ((input as ExitTaxInput).marketType === "exit_tax") {
    return calculateExitTax(input as ExitTaxInput);
  }

  /**
   * §97의2① 이월과세 — 게이트 판정 + ②3호 비교(2-pass)를 **파이프라인 앞에서** 끝낸다.
   *
   * 단건도 다자산과 **같은 함수**를 탄다(dual-truth 방지). 종목이 하나면 「전체 결정세액」이
   * 곧 그 종목의 결정세액이라 결과가 자연히 일치한다(계획서 §6.3).
   *
   * ⚠️ `carryover_gift`가 아니면 `resolveStockCarryover`가 입력을 **그대로** 돌려주므로
   *    기존 경로는 한 톨도 바뀌지 않는다.
   */
  const run = (single: StockTransferInput): StockTransferResult => {
    const [resolved] = resolveStockCarryover(
      [single],
      (list) => calculateStockTransferTaxInternal(list[0]).finalTax,
      (i) => stockCarryoverFigures(calculateStockTransferTaxInternal(i)),
    );
    return withCommonExpenseSplit([calculateStockTransferTaxInternal(resolved)])[0];
  };
  // §97의2④ 가업상속공제 자산 — 의제 취득가액은 이월과세 해소 **앞**에서 확정한다(본문 강제 · `stock-family-business.ts`).
  // 회원권 기준시가 산식은 그보다도 앞이다 — 증여자 기준시가를 이월과세 비교가 읽는다.
  const single = withFacilityStdPrice(input as StockTransferInput);
  const result = calculateStockFamilyBusiness(single, run) ?? run(single);
  return withStockAmendment2027Notices((input as StockTransferInput).transferDate, result);
}

/**
 * 단건 내부 계산 — foreign/exit 라우팅 없이 일반 주식 파이프라인만 실행.
 * 다자산 합산 엔진(`stock-transfer-aggregate.ts`)이 종목별로 재사용.
 * @internal 외부(API·UI)는 오버로드된 `calculateStockTransferTax`를 사용.
 */
export function calculateStockTransferTaxInternal(rawInput: StockTransferInput): StockTransferResult {
  const warnings: string[] = [];
  const appliedRules: StockTransferResult["appliedRules"] = [];
  // §118의17⑤ — 요건을 채우면 취득측이 「실지거래가액 = 출국 당시 양도가액」으로 바뀐 입력이 아래로 흐른다
  const { input, detail: exitTaxReentryDetail } = resolveExitTaxReentry(rawInput);
  if (exitTaxReentryDetail) warnings.push(exitTaxReentryMessage(exitTaxReentryDetail));
  if (exitTaxReentryDetail?.applied) appliedRules.push("§118의17⑤취득가액");

  // ──────────────────────────────────────────────────────────
  // STEP 1: 과세대상 판정
  // ──────────────────────────────────────────────────────────
  const classification = classifyStockTransfer(input);
  /** §94①4호(기타자산) — 의제취득일(영 §162⑦1호)·±3개월 기준일이 갈린다 */
  const is94_4 = isSection94_4Category(classification.taxCategory);

  // appliedRules 병합
  for (const rule of classification.appliedRules) {
    if (!appliedRules.includes(rule)) appliedRules.push(rule);
  }
  warnings.push(...classification.warnings);

  // 비과세 분기는 STEP 1~12 정상 실행 후 마지막에 finalTax·가산세만 0으로 zeroing.
  // (조기 반환 제거 — 사용자가 입력한 데이터로 산출세액·과세표준까지 모두 echo하기 위함.
  //  실 세액에 영향 없음 — applyExemptZeroing이 최종 분기에서 처리.)
  // 단, marketType이 unlisted/other_asset 등 STEP 2~11에서 안전 계산이 불가능한 K-OTC 비과세는
  // 기존 buildExemptResult 경로 유지하여 그래이스풀하게 처리.
  if (classification.isExempt &&
      (classification.exemptReason === "kotc_sme_mid" || classification.exemptReason === "kotc_venture")) {
    const exempt = buildExemptResult(input, classification);
    const exemptNotices = [
      stockRelatedPartyExemptNotice(input),
      input.deemedProfit453 !== undefined || input.deemedProfit453HeldShares !== undefined
        ? "비과세 대상이라 증여의제이익 가산(소득세법 시행령 §163⑩1호)은 계산에 반영하지 않았습니다"
        : undefined,
      stockTaxedGiftExemptNotice(input),
    ].filter((n): n is string => n !== undefined);
    return exemptNotices.length > 0 ? { ...exempt, warnings: [...exempt.warnings, ...exemptNotices] } : exempt;
  }

  // ──────────────────────────────────────────────────────────
  // split 모드 사전 계산 (lot 매칭 — STEP 2/3/5/8 분기에서 사용)
  // ──────────────────────────────────────────────────────────
  let lotMatchingDetail: LotMatchingDetail | undefined;
  let lotCapitalAdjustmentsDetail: StockTransferResult["lotCapitalAdjustmentsDetail"];
  let lotSplitAcquisitionDetails: SplitPrepared["lotSplitAcquisitionDetails"];
  let preDeemedLotDetails: SplitPrepared["preDeemedLotDetails"] = [];
  if (isSplitMode(input)) {
    // ① ctx → 의제취득일 전 매수 lot ② → 자본조정 희석 → 매칭 (`stock-transfer-split-prepare.ts` — ⑤⑥ 미리보기와 같은 순서)
    const split = prepareSplitLots(input, classification, is94_4);
    lotMatchingDetail = split.lotMatchingDetail;
    lotCapitalAdjustmentsDetail = split.lotCapitalAdjustmentsDetail;
    lotSplitAcquisitionDetails = split.lotSplitAcquisitionDetails;
    preDeemedLotDetails = split.preDeemedLotDetails;
    warnings.push(...split.warnings);
    appliedRules.push(...split.appliedRules);
  }

  // ──────────────────────────────────────────────────────────
  // STEP 2: 양도가액 결정 (취득가액 환산 계산을 위해 먼저 산출)
  // ──────────────────────────────────────────────────────────
  let transferPrice = 0;
  let transferPriceBreakdown: StockTransferResult["transferPriceBreakdown"];
  const { shareCount } = input;

  if (lotMatchingDetail) {
    // split 모드 — lot 합계 사용
    transferPrice = lotMatchingDetail.totalTransferPrice;
  } else if (input.transferPriceMode === "actual") {
    // 양도가액 = 양도 당시 실지거래가액 (소득세법 §96①). 매매사례가액으로 갈음하는 것은 §114⑦
    // 과세관청의 결정·경정(추계조사) 축이라 신고 단계에서 실가보다 앞서지 않는다.
    const actualMode = input.transferActualInputMode ?? "per_share";  // 3중 패턴 default
    if (actualMode === "total") {
      transferPrice = input.transferTotalPrice ?? 0;                  // 총액 직접 사용
    } else {
      transferPrice = (input.perShareTransferPrice ?? 0) * shareCount;
    }
  }
  if (input.transferPriceMode === "exchange") {
    // exchange — 부동산 + 채무면제 + 현금 (일자별 다건이면 lot 합계가 이미 이 총액이다)
    const property = input.exchangePropertyValue ?? 0;
    const debt = input.exchangeDebtRelief ?? 0;
    const cash = input.exchangeCash ?? 0;
    if (!lotMatchingDetail) transferPrice = property + debt + cash;
    transferPriceBreakdown = { property, debt, cash };
  }

  // STEP 2.5: 특수관계인 등 고가양도 가격 조정(소득세법 §96③) — 환산 분자·이후 모든 단계가 조정된 양도가액을 쓴다.
  //   증권거래세는 조정 전 거래대가 기준(`rpAdjust.contractTransferPrice`). 상대방 미지정이면 입력 그대로.
  const rpAdjust = resolveStockRelatedParty(input, transferPrice);
  transferPrice = rpAdjust.transferPrice;
  warnings.push(...rpAdjust.warnings);
  // 마커는 «실제로 가액이 바뀐» 경우에만(미적용·모름·요건 미충족은 고지만) — 배지는 `RuleBadges`가 조문 모달로 잇는다
  if (rpAdjust.echo?.sale?.applied) appliedRules.push("§96③양도가액조정");
  if (rpAdjust.echo?.purchase?.applied) appliedRules.push("§163⑩취득가액가산");

  // ──────────────────────────────────────────────────────────
  // STEP 3: 취득가액 결정 → `stock-acquisition-basis.ts` (800줄 정책 분할)
  //   acquisitionMode 4종 + 환산 5분기를 그 파일이 가른다. 여기서는 결과만 받는다.
  // ──────────────────────────────────────────────────────────
  // 의제취득일 전 매수는 영 §176의2④ 「① 의제취득일 현재 가액 vs ② 실가 + 생산자물가상승분」 중 큰 쪽(Z-1).
  // 해당 없으면 종전 그대로 — 필요경비(STEP 4)가 읽는 모드는 ② 채택 시 실가·실비로 바뀐다.
  // 취득측 가산(영 §163⑩)은 실지거래가액 취득가액에 더한다 — 범위(실가·매매)는 `resolveStockRelatedParty`가 보장한다.
  // 상증법 §45의3~§45의5 증여의제이익 중 양도분(영 §163⑩1호) — 범위 밖 입력은 여기서 막힌다
  const preDeemedPurchase = isPreDeemedPurchase({
    marketType: input.marketType,
    acquisitionCause: input.acquisitionCause,
    acquisitionDate: input.acquisitionDate,
    is94_4,
    isSplitOrLots: isSplitMode(input),
  });
  const deemedProfit453 = resolveDeemedProfit453(
    input,
    isSplitMode(input) || (input.acquisitionLots?.length ?? 0) > 0,
    preDeemedPurchase,
  );
  if (deemedProfit453.echo) appliedRules.push("§163⑩1호증여의제이익가산");
  const rawBasis = resolveAcquisitionBasis(input, transferPrice, lotMatchingDetail);
  // 분할 취득원가(영 §163①5호) — 단건 입력은 `stock-actual-acquisition.ts`가 1주당으로 치환한다. 여기서는 echo·규칙만(lot은 prepareSplitLots)
  const singleSplit = !lotMatchingDetail ? activeSplitAcquisition(input) : undefined;
  const splitAcquisitionDetail = singleSplit ? buildSplitAcquisitionDetail(singleSplit) : undefined;
  if (splitAcquisitionDetail || lotSplitAcquisitionDetails) appliedRules.push("§163①5호분할취득원가");
  const autoDelta = rpAdjust.acquisitionDelta + deemedProfit453.delta;
  // 과세받은 증여재산가액 가산·차감(영 §163⑩1호) — 음수 판정은 위 자동 가산까지 더한 취득가액 기준이다
  const taxedGift = resolveTaxedGiftAdjustment(input, {
    isPreDeemedPurchase: preDeemedPurchase,
    acquisitionBefore: rawBasis.acquisitionPrice + autoDelta,
    autoS35Applied: isAutoSection35Applied(rpAdjust.echo?.purchase, input.rpAcqCounterparty),
  });
  if (taxedGift.echo) appliedRules.push("§163⑩1호증여재산가액가감");
  const baseBasis = addStockAcquisitionDelta(rawBasis, autoDelta + taxedGift.delta);
  // §118의17⑤는 「제97조제1항에도 불구하고」 취득가액을 정한다 — 의제취득일 전 매수의 ①·② 비교를 다시 하지 않는다
  const preDeemed = exitTaxReentryDetail?.applied
    ? undefined
    : resolvePreDeemedBasis(input, is94_4, baseBasis, isSplitMode(input));
  const basis = preDeemed?.basis ?? baseBasis;
  const acquisitionMode = preDeemed?.acquisitionMode ?? input.acquisitionMode;
  appliedRules.push(...(preDeemed?.appliedRulesDelta ?? []));
  warnings.push(...(preDeemed?.warningsDelta ?? []));
  const {
    acquisitionPrice,
    usedEstimatedAcquisition,
    estimatedBase,
    estimatedDeduction,
    valuationDetail,
    postListingDetail,
  } = basis;
  // 분할 전과 **같은 순서**로 병합한다 (appliedRules는 중복 제거 없이 push되던 그대로).
  appliedRules.push(...basis.appliedRulesDelta);
  warnings.push(...basis.warningsDelta);

  // STEP 3.5 + 3.7: PR-2 detail (매매사례가액 + 자본조정) — sibling helper
  // [A-2 STEP1-1] split 모드는 자본조정이 lot 전처리에서 이미 반영됨 → buildPr2Detail 글로벌 display 제외(이중적용 차단)
  const pr2Input = isSplitMode(input)
    ? { ...input, capitalAdjustments: undefined }
    : input;
  const pr2 = buildPr2Detail(pr2Input, shareCount, acquisitionPrice, acquisitionMode, is94_4);
  const marketSampleDetail = pr2.marketSampleDetail;
  const capitalAdjustmentsDetail = pr2.capitalAdjustmentsDetail;
  warnings.push(...pr2.warningsDelta);

  // ──────────────────────────────────────────────────────────
  // STEP 4: 필요경비 → `stock-transfer-expenses.ts` (800줄 정책 분할)
  //   §97②2호 본문·단서 swap · 의제취득일 전 매수 lot ① 정산 · §97의2①2·3호를 그 파일이 가른다.
  // ──────────────────────────────────────────────────────────
  const shortTermSplitsRate = isShortTermRateSplit(classification.taxCategory, input.isSmallMediumEnterprise);
  const {
    expenses,
    swapApplied,
    swapComparison,
    lotSwapRemoved,
    lotDonorCapex,
    donorCapexDeducted,
    singleGiftTax,
    lotGiftTax,
    giftTaxCaps,
    lotMatchingDetail: settledLotDetail,
    lotClause1Settlement,
    preDeemedLotsDetail,
    appliedRulesDelta: expenseRulesDelta,
    warningsDelta: expenseWarningsDelta,
  } = resolveStockExpenses({
    input,
    is94_4,
    acquisitionPrice,
    acquisitionMode,
    expenseMode: preDeemed?.expenseMode ?? input.expenseMode,
    usedEstimatedAcquisition,
    estimatedDeduction,
    lotMatchingDetail,
    preDeemedLotDetails,
    holdingSplitsRate: shortTermSplitsRate,
  });
  lotMatchingDetail = settledLotDetail;
  appliedRules.push(...expenseRulesDelta);
  warnings.push(...expenseWarningsDelta);

  // §97의2① 채택 결과 echo·안내 → `stock-transfer-carryover-echo.ts` (800줄 정책 분할)
  const { carryoverDetail, warnings: carryoverWarnings } = buildCarryoverEcho(input, {
    lotDonorCapex,
    donorCapexDeducted,
    singleGiftTax,
    lotGiftTax,
    giftTaxCaps,
  }, lotMatchingDetail?.matched);
  warnings.push(...carryoverWarnings);

  /**
   * 영 §168② · §158② **공통 술어** — 「§94①4 **다목**으로 분류되고 비과세가 아닐 것」.
   *
   * 🔑 **STEP 4.5 합산과 STEP 9 차감이 «같은 변수»를 쓴다.** 손으로 두 번 적으면 한쪽만
   *    고쳐졌을 때 「합산은 했는데 차감은 안 한다」(또는 그 반대)가 되어 조용히 틀린다
   *    ([[feedback_shared_predicate_argument_parity]]).
   *
   * 🔴 술어는 **분류 결과**다 — 원시 토글이 아니다. `isQualifyingBlockShareholder` 를 쓰면
   *    「게이트 실패 + 라목 ON」에서 적용 조문이 `①4라` 인데도 붙는다. 라목 단독도
   *    `basicDeductionGroup` 이 `real_estate_and_other_asset` 이고 `isExempt` 가 false 라
   *    그 둘로는 **막지 못한다**. 영 §168② 이 열거하는 것은 「§94①4호 **다목**」뿐이다
   *    (§104①9호가 다목·라목 둘 다인 것과 대비 — 혼동 주의).
   */
  const isClause168_2Applicable =
    classification.appliedSection94 === "①4다" && !classification.isExempt;

  // ──────────────────────────────────────────────────────────
  // STEP 4.5: 영 §158②·§168② — 기신고분 합산
  //
  //   과점주주가 소급 3년 내에 여러 번에 걸쳐 양도하면 그 회차들을 **하나의 양도소득**으로
  //   묶어 산출세액을 낸다. 근거는 §158②(요건) + §168②의 전제 — 「다목 산출세액에
  //   대주주로서 납부한 세액이 **포함되어 있는**」 상태는 회차를 묶었을 때만 성립한다.
  //
  //   🔑 **여기가 seam인 이유**: 앞(STEP 2·3·4)은 전부 «당회차» 산정이다. 환산취득가액은
  //     당회차 양도가액 × (취득기준시가/양도기준시가)이고 개산공제도 당회차 취득기준시가
  //     기준이다. 기신고분은 그 회차에서 이미 자기 방식으로 확정된 값이므로 **뒤에서** 더해야
  //     한다. 앞에 두면 기신고분까지 환산·개산공제에 말려든다(anchor A-3).
  //
  //   🔑 §97의2①3호 증여세 한도(바로 위)도 **당회차 잔액** 기준이라 seam 앞에 둔다.
  // ──────────────────────────────────────────────────────────
  const ownTransferPrice = transferPrice;
  // 부분 swap 은 ① 환산 sub-lot 의 취득가액을 차감하지 않는다 — `swapApplied`(전체 제거 의미)는 재사용하지 않는다
  const ownAcquisitionPrice = acquisitionPrice - lotSwapRemoved;
  const ownExpenses = expenses;

  const priorAggregation = buildPriorAggregation(input, isClause168_2Applicable);
  if (priorAggregation) {
    appliedRules.push("§158②기신고합산");
    warnings.push(
      `${STOCK.ENFORCEMENT_DECREE_158_2_PRIOR_AGGREGATION} — 소급 3년 내 기신고 ` +
        `${priorAggregation.sourceCount}건을 합산했습니다. 양도가액·취득가액·필요경비는 ` +
        `기신고분과 당회차분의 합계입니다.`,
    );
  }

  const aggregatedTransferPrice = ownTransferPrice + (priorAggregation?.transferPrice ?? 0);
  const aggregatedAcquisitionPrice =
    ownAcquisitionPrice + (priorAggregation?.acquisitionPrice ?? 0);
  const aggregatedExpenses = ownExpenses + (priorAggregation?.expenses ?? 0);

  // ──────────────────────────────────────────────────────────
  // STEP 5: 양도소득금액
  //   [B-2] swap 시 가목(환산취득가+개산공제) 전체가 나목으로 대체 → 취득가액 차감 제외
  // ──────────────────────────────────────────────────────────
  /**
   * ⚠️ swap(§97②2호 단서)이 지우는 것은 **당회차 가목**이다 — 기신고분 취득가액까지 지우면
   *    이미 확정된 앞 회차의 필요경비가 사라진다. 그래서 swap 분기에서도 기신고분
   *    취득가액은 **남긴다**.
   */
  const rawTransferIncome = swapApplied
    ? aggregatedTransferPrice - (priorAggregation?.acquisitionPrice ?? 0) - aggregatedExpenses
    : aggregatedTransferPrice - aggregatedAcquisitionPrice - aggregatedExpenses;

  /**
   * 🔴 **크로스 §102② 통산 후 값 주입** — 부동산 ↔ 기타자산 합산 화면 전용(§5.2 축 3).
   * 주입되면 STEP 6 이후가 전부 그 값을 기준으로 돈다(기본공제·과세표준·세율·§104⑤ 버킷).
   * 미지정이면 위 산출값 그대로다.
   */
  const transferIncome = input.crossLossOffsetIncome ?? rawTransferIncome;

  /**
   * 🔑 **§102② 차손 안내** — 국외주식 축과 **같은 문장**을 쓴다(leaf 단일 소스).
   *
   * ⛔ **주식 그룹(§102①2호)에만** 붙인다. 기타자산(§94①4호)은 §102①**1호**라 통산 상대가
   *   부동산·기타자산이고, 이 문장을 그대로 쓰면 틀린 안내가 된다(anchor FN-7).
   *
   * 통산 «전» 값으로 판정한다 — 크로스 주입(`crossLossOffsetIncome`)은 이미 통산이
   * 끝난 값이라 그것으로 보면 「손실이 사라진 것」처럼 읽힌다.
   */
  if (rawTransferIncome < 0 && classification.basicDeductionGroup === "stock") {
    // ⚠️ 국내 `appliedRules`는 **마커 union**이라 조문 문자열이 들어가지 않는다 —
    //    설명 문장은 `warnings`에 싣는다(조문만 있는 줄은 싣지 않는다).
    //    국외(`foreign-stock.ts`)는 `appliedRules`가 자유 문자열이라 거기에 근거를 싣는다.
    //    문장 안에 §94①3호·§102②가 이미 들어 있어 근거는 화면에 그대로 보인다.
    warnings.push(stockLossOffsetNotice(rawTransferIncome));
  }

  // ──────────────────────────────────────────────────────────
  // STEP 6: 기본공제 §103①
  // ──────────────────────────────────────────────────────────
  const basicDeduction = calcBasicDeduction(
    transferIncome,
    classification.basicDeductionGroup,
    input.realEstateGroupBasicDeductionUsed,
  );

  // ──────────────────────────────────────────────────────────
  // STEP 7: 과세표준 (1원 미만 절사 §47②)
  // ──────────────────────────────────────────────────────────
  const taxBaseRaw = Math.max(0, transferIncome - basicDeduction);
  const taxBase = floorTaxBase(taxBaseRaw);

  // ──────────────────────────────────────────────────────────
  // STEP 8: 보유기간 + 세율 적용
  // ──────────────────────────────────────────────────────────

  // 의제취득일 처리 (영 §162⑦ — 주식 1986.1.1. · 기타자산 1985.1.1., 4호는 분류 결과로 판정)
  // 매수 건이 있으면 1단계 취득일·원인이 아니라 매칭된 매수 건이 보유기간을 정한다(`lot-holding.ts`)
  const lotHolding = lotMatchingDetail ? summarizeLotHolding(lotMatchingDetail.matched, is94_4) : undefined;
  const rawHoldingResult = calcHoldingPeriod(input);
  const { effectiveDate: holdingStartDate, isDeemedApplied } = applyDeemedAcquisitionDate(
    rawHoldingResult.startDate,
    is94_4,
  );
  if (lotHolding?.isDeemedApplied ?? isDeemedApplied) {
    appliedRules.push(is94_4 ? "의제취득일적용(기타자산)" : "의제취득일적용");
  }

  // 의제취득일 적용 시 보유기간 재계산
  const holdingResult = isDeemedApplied
    ? calcHoldingPeriod({ ...input, acquisitionDate: holdingStartDate })
    : rawHoldingResult;
  const holding = lotHolding ?? holdingResult;

  // 단기보유 판정 (비중소기업 대주주 1년 미만 → 30%)
  const isShortTermHolding =
    (lotHolding ? lotHolding.mix === "short" : holdingResult.isShortTerm) && shortTermSplitsRate;

  if (isShortTermHolding) appliedRules.push("단기30%");

  let rateResult: ReturnType<typeof applyStockTaxRate>;
  if (lotMatchingDetail) {
    // split 모드 — sub-lot별 안분 + 세율 적용 + 합산.
    // 🔑 세율·누진공제 echo 까지 정본(`resolveSplitRateResult`)이 만든다 — 다종목 집계 엔진과 공용(리뷰 #5·#28).
    const split = resolveSplitRateResult(
      taxBase,
      lotMatchingDetail,
      classification.taxCategory,
      input.isSmallMediumEnterprise,
      { transferDate: input.transferDate, clause1Settlement: lotClause1Settlement, basicDeduction, isExempt: classification.isExempt },
    );
    rateResult = split.rate;
    // 섞인 종목은 단기분이 순이익으로 남아 30%가 실제로 쓰였을 때만 적는다(혼합이면 세율 echo가 0, 단기분만 남으면 0.3)
    const mixedShortTaxed =
      lotHolding?.mix === "mixed" &&
      shortTermSplitsRate &&
      split.rate.calculatedTax > 0 &&
      (split.rate.appliedRate === 0 || split.rate.appliedRate === STOCK_SHORT_TERM_RATE);
    if (mixedShortTaxed) appliedRules.push("단기30%");
    if (split.mixedNote) warnings.push(split.mixedNote);
  } else {
    rateResult = applyStockTaxRate(
      taxBase,
      classification.taxCategory,
      input.isSmallMediumEnterprise,
      isShortTermHolding,
      input.transferDate,
      classification.isExempt, // 비과세 분기에서도 산식 echo
    );
  }

  // 대주주 세율 연혁(ST-10) — 과세표준이 0이면 세율 계산이 echo 를 주지 않아 분류에서 다시 고른다
  const { taxCategory: cat } = classification;
  const sme = input.isSmallMediumEnterprise;
  const majorFlatRate =
    taxBase > 0 ? rateResult.majorFlatRate : majorFlatRateOf(cat, input.transferDate, sme, isShortTermHolding);
  warnings.push(...majorStockRateNotices(cat, input.transferDate, sme));

  // ──────────────────────────────────────────────────────────
  // STEP 9: 산출세액 (10원 미만 절사 §47①)
  // ──────────────────────────────────────────────────────────
  const grossCalculatedTax = floorTen(rateResult.calculatedTax);

  /**
   * 영 §168② — 「법 §104①**1호**를 적용할 때 법 §94①4**다목**에 따른 주식등의 양도소득
   * 산출세액에 **대주주로서 납부하였거나 납부할 세액**이 포함되어 있는 경우에는 이를
   * **차감하여 계산한 금액을 양도소득산출세액으로 한다**」
   *
   * 🔑 **세액공제가 아니라 「산출세액」의 정의다.** 그래서 STEP 9 에서 반영해야 하류가
   *    전부 따라온다 — 결정세액(`finalize:227`) · 가산세 기준금액(국기법 §47조의3① 「과소신고한
   *    **납부세액**」) · 지방소득세(`finalize:245` `calculatedTax × 10%`).
   *
   * ✅ **Q-1 확정(사용자, 2026-09-12) — §104①9호에도 적용한다.** 조문 문언은 「제104조제1항
   *    **제1호**를 적용할 때」로 1호를 가리키지만, 「대주주로서 이미 낸 세액」은 9호(비사업용토지
   *    과다, 기본세율+10%p) 산출세액에도 **똑같이 포함**돼 있다. 빼지 않으면 그 부분을 두 번
   *    과세하게 되어 납세자에게 불리하다. ⚠️ **법문을 넘는 확장**이라 결과 카드에도 명시한다.
   *
   * 🔴 술어(`isClause168_2Applicable`)는 **STEP 4.5 에서 한 번 정의해 공유한다** — 합산과
   *    차감이 갈리지 않게 하기 위해서다. 술어를 왜 분류 결과로 잡는지는 그 정의부 주석 참조.
   */
  // 🔑 `floorTen` 재적용 포함 — 다종목 기타자산 패치(`processOtherAssetItem`)와 같은 함수.
  const { deducted: clause168_2Deducted, calculatedTax } = applyClause168_2(
    grossCalculatedTax,
    isClause168_2Applicable,
    input.priorMajorShareholderTax,
  );
  if (clause168_2Deducted > 0) {
    // 조문은 배지(`RULE_BADGE_LAW_MAP`)와 결과 행 「영 §168②」가 보여 준다 — 경고로 내지 않는다.
    appliedRules.push("§168②대주주기납부차감");
  }

  // ──────────────────────────────────────────────────────────
  // STEP 10~12: Finalize (가산세·공제·지방세)
  // ──────────────────────────────────────────────────────────
  const localBasis = stockLocalBasisOf({
    taxBase, taxCategory: classification.taxCategory, grossCalculatedTax, transferDate: input.transferDate,
    clause168_2Applicable: isClause168_2Applicable, priorMajorShareholderTax: input.priorMajorShareholderTax,
  });
  const finalizeResult = finalizeStockTax(calculatedTax, input, 0, localBasis?.calculatedTax);
  // 2015.7.1. 전 양도분은 종전 가산세 규정(산출세액 기준 등) — 현행 기준 계산임을 세액 불변으로 고지한다(V-18).
  // 직접 입력한 항목의 시기·기간 고지는 `manualPenalty` 안(자동 금액 쪽)에만 둔다.
  // 납부지연 기간 고지: 끝일을 개정 부칙이 정하지 않은 건(기한 2026.6.30. 이전 + 납부 2026.7.1. 이후) — 비과세는 가산세가 0이라 싣지 않는다
  const penaltyNotices = routeStockPenaltyNotices(finalizeResult.manualPenalty, {
    eraNotice: stockFilingPenaltyEraNotice({
      filingViolation: input.filingViolation,
      transferDate: input.transferDate,
      penalty: finalizeResult.manualPenalty?.filing?.autoAmount ?? finalizeResult.underReportPenalty,
    }),
    periodNotice: classification.isExempt ? undefined : stockLatePaymentPeriodNotice(input),
  });
  const { eraNotice: penaltyEraNotice, periodNotice: latePeriodNotice } = penaltyNotices;
  if (penaltyEraNotice) warnings.push(penaltyEraNotice);
  if (latePeriodNotice) warnings.push(latePeriodNotice);
  // 전자신고를 켰는데 공제 대상이 아니면(확정·수정신고 또는 2021-02-17 전 양도) 0원이 된 사실을 알린다(V-21) — 조용한 0 금지.
  const electronicCreditNotice = electronicFilingCreditNotice({
    isElectronicFiling: input.isElectronicFiling,
    applicable: isElectronicFilingCreditApplicable(input.filingType, input.transferDate),
  });
  if (electronicCreditNotice) warnings.push(electronicCreditNotice);
  // 수정신고는 추가납부세액·가산세 감면을 계산하지 않는다(V-14) — 세액 불변 고지.
  const revisedNotice = stockRevisedFilingNotice(input.filingType);
  if (revisedNotice) warnings.push(revisedNotice);

  // ──────────────────────────────────────────────────────────
  // STEP 12.5: 증권거래세 정보성 산출 (appended step)
  // 양도세와 별도 납부 의무 — 합산 금지 (정보성 echo)
  // applyExemptZeroing은 spread이므로 본 필드 자동 보존 (실측 확인)
  // ──────────────────────────────────────────────────────────
  // 🔴 **`ownTransferPrice`다** — 증권거래세는 「이번 거래」에만 부과된다(증권거래세법 §7).
  //   기신고분을 더한 총액을 넣으면 앞 회차에서 이미 낸 거래세를 다시 물린다.
  // 🔴 특수관계인 가격 조정이 있으면 **조정 전 거래대가**다(증권거래세법은 실제 양도가액이 과세표준 — 조정은 소득세 양도가액에만 쓴다).
  const stxResult = calcSecuritiesTransactionTax(input, rpAdjust.contractTransferPrice);

  // ──────────────────────────────────────────────────────────
  // §104⑤ 본문 후단 — 8호·9호 **동일 자산 의제** 조정액 (안내 전용)
  // ──────────────────────────────────────────────────────────
  // 부동산 엔진과 주식 엔진이 분리돼 §104⑤이 교차 조합을 아우르지 못한다. 사용자가 부동산
  // 결과에서 「§104①8호 버킷 과세표준」을 옮겨 적으면, 이 종목의 9호분과 **한 버킷으로 합산**
  // 했을 때 늘어나는 세액을 계산해 **안내**한다.
  // ⚠️ **세액에 반영하지 않는다** — §104⑤은 전체 산출세액을 하나로 정하므로 조정액에 귀속이 없다.
  //   여기서 `calculatedTax`에 더하면 **주식 신고서 금액이 틀어진다**(계획서 §5-B G-4).
  // ⚠️ §104⑤**1호 비교는 하지 않는다**(G-5) — 반대편 과세표준 합계·산출세액이 필요해 입력이
  //   4칸이 된다. 결과 카드가 그 한계를 문구로 알린다.
  // 후단은 2018.1.1. 양도분부터다 — 그 전 양도분은 8호·9호가 별개의 자산이라 조정액 자체가 없다.
  const cross1045Adjustment =
    NBL_HEAVY_CORP_CATEGORIES.has(classification.taxCategory) &&
    isSec104_5LatterClauseInForce(input.transferDate)
    ? computeCross89Adjustment({
        clause8TaxBase: input.crossClause8TaxBase ?? 0,
        clause9TaxBase: taxBase,
        nbl89Brackets: nblHeavyCorpBracketsFor(input.transferDate),
      })
    : undefined;

  // §104⑤ **크로스 조정용 호별 echo**(C-3a / 2b-3) — 조건 없이 항상 싣는다.
  //
  // `cross1045Adjustment`는 사용자가 `crossClause8TaxBase`를 **입력했을 때만** 생기는데,
  // 이력 기반 교차 합산은 **입력 없이 저장된 결과만 읽어** 두 엔진을 합친다.
  // ⇒ 「이 종목이 §104①1호인가 9호인가 + 그 과세표준·세액」을 무조건 노출한다.
  //
  // 🔒 **기타자산(§94①4호)이고 비과세가 아닐 때만** 값이 실린다 — 주식(§94①3호)은 §104⑤ 본문이
  //   열거하지 않아 대상이 아니고, 비과세는 aggregate `computeOtherAssetComparativeTax`가
  //   `!r.isExempt`로 거르는 것과 규약을 맞춘다.
  const isOtherAssetTarget =
    classification.basicDeductionGroup === "real_estate_and_other_asset" &&
    !classification.isExempt;
  const isClause9 = isOtherAssetTarget && NBL_HEAVY_CORP_CATEGORIES.has(classification.taxCategory);
  const isClause1 = isOtherAssetTarget && !isClause9;

  // ──────────────────────────────────────────────────────────
  // 결과 조립
  // ──────────────────────────────────────────────────────────
  const fullResult: StockTransferResult = {
    ...(cross1045Adjustment ? { cross1045Adjustment } : {}),
    ...(clause168_2Deducted > 0
      ? {
          clause168_2Credit: {
            grossCalculatedTax,
            deducted: clause168_2Deducted,
            // 지방 대응분 — §168② 이 아니라 **지방소득세 신고서 정산란**이 근거다(§92① 표가
            // §55① 의 정확히 1/10 이라 같은 수가 된다). 화면은 조문을 인용하지 않는다.
            localDeducted: floorTen(Math.floor(clause168_2Deducted * 0.1)),
          },
        }
      : {}),
    ...(classification.blockShareholderGate
      ? { blockShareholderGate: classification.blockShareholderGate }
      : {}),
    clause1BucketTaxBase: isClause1 ? taxBase : 0,
    clause1BucketTax: isClause1 ? calculatedTax : 0,
    clause9TaxBase: isClause9 ? taxBase : 0,
    clause9Tax: isClause9 ? calculatedTax : 0,
    taxCategory: classification.taxCategory,
    appliedSection94: classification.appliedSection94,
    section94_2Applied: classification.section94_2Applied,
    isExempt: false,
    exemptReason: undefined,

    // 이력 복원용 echo — 산식 미사용(영 §158② 기신고 합산이 이 값을 읽는다)
    shareCount,
    ...(priorAggregation ? { priorAggregation } : {}),
    transferPrice: aggregatedTransferPrice,
    ownTransferPrice,
    transferPriceBreakdown,

    acquisitionPrice: aggregatedAcquisitionPrice,
    ownAcquisitionPrice,
    acquisitionMode: input.acquisitionMode,
    usedEstimatedAcquisition,
    estimatedBase,
    estimatedDeduction,
    swapApplied,
    swapComparison,

    valuationDetail,
    ...facilityStdPriceEcho(input),
    marketSampleDetail,
    capitalAdjustmentsDetail,
    ...(preDeemed?.detail ? { preDeemedAcquisitionDetail: preDeemed.detail } : {}),
    ...(rpAdjust.echo ? { relatedPartyPriceAdjustment: rpAdjust.echo } : {}),
    ...(deemedProfit453.echo ? { deemedProfit453Addition: deemedProfit453.echo } : {}),
    ...(taxedGift.echo ? { taxedGiftAdjustmentDetail: taxedGift.echo } : {}),
    ...(splitAcquisitionDetail ? { splitAcquisitionDetail } : {}),
    ...(exitTaxReentryDetail ? { exitTaxReentryDetail } : {}),
    ...(lotSplitAcquisitionDetails ? { lotSplitAcquisitionDetails } : {}),
    ...(preDeemedLotsDetail ? { preDeemedLotsDetail } : {}),

    basicDeductionGroup: classification.basicDeductionGroup,

    expenses: aggregatedExpenses,
    ownExpenses,
    expenseMode: input.expenseMode,

    transferIncome,
    basicDeduction,
    taxBase,

    appliedRate: rateResult.appliedRate,
    progressiveDeduction: rateResult.progressiveDeduction,
    mixedRateDetail: rateResult.mixedRateDetail,
    calculatedTax,
    ...(majorFlatRate ? { majorFlatRate } : {}),
    ...stockPreliminaryBasisEcho(input),

    underReportPenalty: finalizeResult.underReportPenalty,
    latePaymentPenalty: finalizeResult.latePaymentPenalty,
    ...(finalizeResult.penaltyBase !== undefined ? { penaltyBase: finalizeResult.penaltyBase } : {}),
    ...(finalizeResult.fraudSplit ? { fraudSplit: finalizeResult.fraudSplit } : {}),
    ...finalizeResult.lateFilingEcho,
    ...(penaltyNotices.manualPenalty ? { manualPenalty: penaltyNotices.manualPenalty } : {}),
    electronicFilingCredit: finalizeResult.electronicFilingCredit,
    determinedTax: finalizeResult.determinedTax,

    finalTax: finalizeResult.finalTax,
    localIncomeTax: finalizeResult.localIncomeTax,
    ...(localBasis ? { localBasis } : {}),

    holdingPeriodMonths: holding.months,
    holdingPeriodDays: holding.days,
    isShortTermHolding,
    ...(lotHolding ? { lotHoldingMix: lotHolding.mix, lotHoldingSplitsRate: shortTermSplitsRate } : {}),

    lthdStartDate: null,

    appliedThreshold: buildAppliedThreshold(input, classification),

    warnings,
    appliedRules,
    lotMatchingDetail,
    carryoverDetail,
    lotCapitalAdjustmentsDetail,
    // Round 4 C-02·C-04: 취득 후 상장 환산 echo (UI 결과 카드 게이트용)
    acquiredBeforeListing: input.acquiredBeforeListing,
    postListingDetail,
    // STEP 12.5: 증권거래세 정보성 echo (설계 E5-ⓐ)
    securitiesTransactionTax: stxResult,
  };

  // 비과세 분기(listed_non_major_in_market) zero-out — 최종 세액·가산세만 0,
  // 중간 산식값(transferPrice·acquisitionPrice·taxBase·calculatedTax 등)은 echo
  if (classification.isExempt) {
    return applyExemptZeroing(fullResult, classification);
  }
  return fullResult;
}

// [GAP-B] buildExemptResult + calcTransferPriceSimple → stock-transfer-exempt-result.ts로 분리
//         800줄 정책 준수. import 후 그대로 호출.

// [D-1] 다자산 합산 엔진 → stock-transfer-aggregate.ts로 분리 (800줄 정책).
//       외부 import 경로 보존을 위해 re-export (import 무변경).
export {
  calculateStockTransferTaxAggregate,
  type StockTransferAggregateResult,
  type OtherAssetComparativeTax,
} from "./stock-transfer-aggregate";

