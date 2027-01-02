/**
 * 주식 양도소득세 — Step 2 국내주식 전용 Validation (800줄 정책 분리)
 *
 * stock-transfer-tax-validate.ts에서 validateStep2 국내주식 본체를 추출.
 * 해외주식(foreign_stock)은 validate-foreign.ts로 분리됨.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import { BONUS_UNTAXED_BLOCK_MESSAGE } from "./stock-acquisition-cause";
import { BONUS_TAXED_ACTUAL_ONLY_MESSAGE } from "./stock-acquisition-cause";
import { isBonusTaxedEstimationBlocked } from "./stock-acquisition-cause";
import { effectiveSingleAcquisitionCause } from "./stock-acquisition-cause";
import { isBonusTaxedPreDeemedFaceValueMissing } from "./stock-acquisition-cause";
import { BONUS_TAXED_PRE_DEEMED_FACE_VALUE_REQUIRED_MESSAGE } from "./stock-acquisition-cause";
import { isDonorConversionForm } from "./stock-transfer-tax-api-carryover";
import { isPreDeemedPurchaseForm } from "./stock-transfer-section94-4-form";
import { validatePreDeemedLotClause1 } from "./stock-transfer-tax-validate-pre-deemed-lots";
import { validateStockFamilyBusiness, validateStockFamilyBusinessLots } from "./stock-transfer-tax-validate-family-business";
import { validateSplitAcquisition, validateSplitAcquisitionLots } from "./stock-transfer-tax-validate-split-acq";
import { isSplitAcqLotOn, isSplitAcqOn } from "./stock-split-acquisition-form";
import { validateStockRelatedParty } from "./stock-transfer-tax-validate-related-party";
import { checkHeldSharesForm } from "./stock-held-shares-check";
import { capitalAdjustmentRowErrors } from "./stock-capital-adjustment-check";
import { isLotsInStep2Form } from "./stock-transfer-input-mode";
import { invalidAllocationMessages } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { lotsOnlyOverAllocationMessage } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { lotsOnlyShortfallMessage } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { isBookLostAtAcquisitionForm } from "./stock-transfer-section94-4-form";
import { isBeforePpiSeries, PRE_DEEMED_PPI_RATIO_REQUIRED_MESSAGE } from "@/lib/tax-engine/stock-transfer/stock-pre-deemed-acquisition";
import { isPreDeemedLotBeforePpiSeries, PRE_DEEMED_LOT_BEFORE_PPI_MESSAGE } from "@/lib/tax-engine/stock-transfer/stock-pre-deemed-acquisition";
import { isSection94_4Form } from "./stock-transfer-section94-4-form";
import { resolveStockDeemedDateString } from "@/lib/tax-engine/stock-transfer/stock-deemed-acquisition-date";
import { isCarryoverExcludedBy94_2Form } from "./stock-transfer-section94-4-form";
import { toEngineAcquisitionCause } from "./stock-acquisition-cause";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import {
  isGiftLikeEstimationBlocked,
  GIFT_LIKE_ESTIMATION_BLOCKED_MESSAGE,
} from "@/lib/tax-engine/stock-transfer/gift-acquisition-163-9";
import { netIncomeSkipBySide } from "@/lib/tax-engine/stock-transfer/unlisted-flat-adapter";
import {
  isTradingHaltMarketScopeViolation,
  TRADING_HALT_MARKET_SCOPE_MESSAGE,
} from "@/lib/tax-engine/stock-transfer/trading-halt-market-scope";
// ② 종가평균 파생 단일 진실 — 미리보기·API 변환과 **같은 함수**를 쓴다.
// 여기서 다시 구현하면 「화면은 통과, 서버는 0」 같은 갈림이 생긴다.
import { resolveListingClosingAvg } from "@/lib/tax-engine/stock-transfer/post-listing-flat-adapter";
import { isListingClosingTableInput } from "@/lib/tax-engine/stock-transfer/post-listing-flat-adapter";
// 필수 키 집합은 ⑫(`stock-transfer-tax-refines.ts`)와 공용 술어 — 한쪽만 고치면 3중 패턴이 깨진다.
import {
  requiredUnlistedValuationKeys,
  missingLotCauseKeys,
  lotCauseMessage,
  misorderedCauseDate,
} from "./stock-transfer-required-inputs";
// 비상장 보충적 평가 검증군 + 공용 파서 — 800줄 정책 분리(동작 변경 없음)
import {
  isEmpty,
  parseF,
  parseI,
  validateUnlistedValuationFields,
  validateAcquisitionSideUnlistedFields,
  validateSection165_4Era,
  SIMPLE_FIELD_MESSAGE,
  validateTransferSupplementaryPositive,
} from "./stock-transfer-tax-validate-unlisted";
// §81④ 월할 가산 토글 효력 — ⑤ 노출·④ 전송과 같은 술어(U-16)
// 평가액 동일 판정(엔진 정본 `calcPostListingSideValue`)은 이 술어 파일이 맡는다 — 여기서 재구현하지 않는다
import { isPostListingAccrualToggleEffective } from "./stock-transfer-81-4-accrual";
import { isPriorBizYearMonthsOutOfRange } from "./stock-transfer-81-4-accrual";
import { PRIOR_BIZ_YEAR_MONTHS_RANGE_MESSAGE } from "./stock-transfer-81-4-accrual";
import { exitTaxReentryFormIssue } from "./stock-exit-tax-reentry-form";
import { deemedProfit453FormIssue } from "./stock-deemed-profit-45-3-form";
import { validateStockTaxedGift } from "./stock-taxed-gift-163-10-form";
import { pre1MonthClosingIssue } from "./stock-pre1-month-window";
import { isYearEndClosingMissing, POST_LISTING_YEAR_END_MISSING_MESSAGE } from "./stock-pre1-month-window";
import { isTransferHaltMode, usesAcqMonthlyAvg } from "./stock-acquisition-std-mode";



/** 저장한 일자별 종가의 구간·평균이 지금 기준과 어긋나면 알린다 (ST-14·16·19) — 판정은 `pre1MonthClosingIssue` */
function checkStoredClosingWindow(
  form: StockTransferFormData,
  axis: "transfer" | "acquisition",
  errors: StockValidationError[],
): void {
  const isAcq = axis === "acquisition";
  // 취득일 축의 표는 의제취득일 전 취득이면 의제취득일 구간을 그린다 — Step2와 같은 기준일
  const baseDate = isAcq
    ? resolveStockDeemedDateString(form.acquisitionDate, isSection94_4Form(form)).effectiveDate
    : form.transferDate;
  const daily = (isAcq ? form.acquisitionStdInputMode : form.transferStdInputMode) === "daily";
  const issue = pre1MonthClosingIssue(form, axis, baseDate, daily);
  if (issue) errors.push(issue);
}

/**
 * 환산 분모 — 양도일 이전 1개월 종가평균 (§99①3 · 영 §176의2②1호).
 * 수증자 환산(`estimated`)과 이월과세 증여자 환산이 **같은 검증**을 쓴다(분모는 이월과세와 무관).
 */
function validateTransferStdAvg(form: StockTransferFormData, errors: StockValidationError[]): void {
  const transferAvg = parseI(form.transferDatePriceAvg1Month);
  // S3: `transferStdInputMode`는 **더 이상 축 전용이 아니다** — 「양도 당시 기준시가」
  //   블록이 4갈래 위에 항상 있어 어느 모드에서도 되돌릴 수 있다(F-10 dead-end 구조 해소).
  //   anchor: __tests__/calc/stock-std-input-mode-axis.anchor.test.ts
  const mode = form.transferStdInputMode || "direct";
  checkStoredClosingWindow(form, "transfer", errors);
  if (mode === "direct") {
    if (isEmpty(form.transferDatePriceAvg1Month) || transferAvg <= 0) {
      errors.push({
        field: "transferDatePriceAvg1Month",
        message: `양도일 이전 1개월 종가 평균을 직접 입력하세요 (환산취득가액 분모 — ${STOCK.ENFORCEMENT_DECREE_176_2_2_1_CONVERSION} · '일자별 입력' 모드 사용 가능)`,
        severity: "error",
      });
    }
  } else {
    const hasAnyClose = form.transferPriceClosing?.some((s) => !isEmpty(s) && parseI(s) > 0);
    if (!hasAnyClose) {
      errors.push({
        field: "transferPriceClosing",
        message: `일자별 입력 모드: 양도일 이전 1개월 거래일 종가를 1셀 이상 입력하세요 (환산취득가액 분모 자동 산정용 — ${STOCK.ENFORCEMENT_DECREE_176_2_2_1_CONVERSION})`,
        severity: "error",
      });
    }
    if (transferAvg <= 0) {
      errors.push({
        field: "transferDatePriceAvg1Month",
        message: "일자별 입력에서 자동 평균 산정 실패 — 종가 값을 확인하세요",
        severity: "error",
      });
    }
  }
}

/**
 * 양도측 보충평가(§165④)만 필수인 두 갈래 — 양도일만 거래정지 · 이월과세 증여자 환산의 분모.
 */
function pushTransferSideUnlistedErrors(
  form: StockTransferFormData,
  errors: StockValidationError[],
  purpose: string,
): void {
  for (const key of requiredUnlistedValuationKeys({
    scope: "transfer",
    niSkip: netIncomeSkipBySide(form),
    acqFaceValueOnly: false,
  })) {
    if (key === "acqFaceValuePerShare") continue;
    if (isEmpty(form[key])) {
      errors.push({ field: key, message: `${SIMPLE_FIELD_MESSAGE[key]} — ${purpose}`, severity: "error" });
    }
  }
}

/**
 * Step 2 국내주식 검증 본체 — 양도가액·취득가액·환산 입력
 * (해외주식 분기는 호출 전 제거됨)
 */
export function validateStep2Domestic(form: StockTransferFormData): StockValidationError[] {
  const errors: StockValidationError[] = [];

  // 3중 패턴 fallback
  const transferPriceMode = form.transferPriceMode || "actual";
  const acquisitionMode = form.acquisitionMode || "actual";
  const lotsMode = form.lotsMode || "single";

  // 국외전출세를 납부한 주식(§118의17⑤) — 카드가 보이고 켜졌을 때만. 분할은 아래에서 조기 반환하므로 그 앞에서 본다(분할이면 «지원 안 함» 사유)
  const reentryIssue = exitTaxReentryFormIssue(form);
  if (reentryIssue) errors.push({ ...reentryIssue, severity: "error" });

  // 분할 모드 호환성 (Plan v2.2 — UI 사전 차단 외 이중 검증)
  if (lotsMode === "split") {
    // [A-2] split + 자본조정 차단 제거 — lot별 희석 전처리로 지원.
    if (acquisitionMode !== "actual") {
      errors.push({
        field: "acquisitionMode",
        message: "분할 모드에서는 취득가 산정방법으로 실가만 지원합니다",
        severity: "error",
      });
    }
    if (transferPriceMode === "exchange") {
      errors.push({
        field: "transferPriceMode",
        message: "분할 모드에서는 양도가액 모드로 교환을 지원하지 않습니다",
        severity: "error",
      });
    }
    // 의제취득일 전 매수 lot ① 비교(영 §176의2④1호) — 분할은 여기서 조기 반환하므로 그 앞에서 부른다
    errors.push(...validatePreDeemedLotClause1(form));
    // 마지막 매도 뒤의 자본조정은 이 양도에 반영하지 않는다 — 조용히 빠뜨리지 않고 행을 지우게 한다(⑫와 같은 판정)
    const lastSaleDate = (form.transferLots || []).map((l) => l.transferDate).sort().at(-1);
    (form.capitalAdjustments || []).forEach((adj, idx) => {
      // 카드가 이 단계에도 있다 — 여기서 추가한 빈 행은 여기서 막는다(1단계와 같은 검사)
      errors.push(...capitalAdjustmentRowErrors(adj, idx));
      if (lastSaleDate && adj.eventDate > lastSaleDate) {
        errors.push({
          field: `capitalAdjustments[${idx}].eventDate`,
          message: `자본조정 #${idx + 1}: 발생일이 마지막 매도일 이후입니다 — 본 양도 산정에 미반영`,
          severity: "error",
        });
      }
    });
    return errors;
  }

  // ── 양도가액 (single 모드) ──
  if (transferPriceMode === "actual") {
    const actualMode = form.transferActualInputMode || "total";
    if (actualMode === "total") {
      if (isEmpty(form.transferTotalPrice) || parseI(form.transferTotalPrice) <= 0) {
        errors.push({ field: "transferTotalPrice", message: "양도가액 합계를 입력하세요", severity: "error" });
      }
    } else {
      if (isEmpty(form.perShareTransferPrice) || parseI(form.perShareTransferPrice) <= 0) {
        errors.push({ field: "perShareTransferPrice", message: "1주당 양도가액을 입력하세요", severity: "error" });
      }
    }
  } else if (transferPriceMode === "exchange") {
    const prop = parseI(form.exchangePropertyValue);
    const debt = parseI(form.exchangeDebtRelief);
    const cash = parseI(form.exchangeCash);
    if (prop <= 0 && debt <= 0 && cash <= 0) {
      errors.push({
        field: "exchange",
        message: "교환 양도가액: 부동산 가액·채무면제액·현금 중 1개 이상 양수로 입력하세요",
        severity: "error",
      });
    }
  }

  // ── 취득가액 ──
  if (acquisitionMode === "actual") {
    const acqInputMode = form.acquisitionActualInputMode || "per_share";
    if (acqInputMode === "lots") {
      if (!form.acquisitionLots || form.acquisitionLots.length === 0) {
        errors.push({
          field: "acquisitionLots",
          message: "취득가액 다건 입력 모드: 매수 lot을 1행 이상 입력하세요",
          severity: "error",
        });
      } else {
        form.acquisitionLots.forEach((lot, i) => {
          if (isEmpty(lot.acquisitionDate)) {
            errors.push({ field: `acquisitionLots[${i}].acquisitionDate`, message: `매수 lot #${i + 1}의 취득일을 입력하세요`, severity: "error" });
          }
          if (parseI(lot.shareCount) <= 0) {
            errors.push({ field: `acquisitionLots[${i}].shareCount`, message: `매수 lot #${i + 1}의 주식수는 0보다 커야 합니다`, severity: "error" });
          }
          // 분할 취득(영 §163①5호) lot은 폼 단가 칸이 아니라 산출값을 본다 — `validateSplitAcquisitionLots`
          if (!isSplitAcqLotOn(form, lot) && parseI(lot.perShareAcquisitionPrice) <= 0) {
            errors.push({ field: `acquisitionLots[${i}].perShareAcquisitionPrice`, message: `매수 lot #${i + 1}의 1주당 단가는 0보다 커야 합니다`, severity: "error" });
          }
          /**
           * 취득원인 보조 입력 — 분할(step1)·⑫와 **공용 술어**.
           * 🔴 2026-09-30(B18) 종전엔 상속·합병만 봤다. 이 모드도 같은 lot 카드(`AcquisitionLotCard`)라
           *    이월과세를 고를 수 있는데 관계·증여자 취득일·증여세 짝을 요구하지 않아, 비우면 엔진이
           *    관계를 배우자로(2,620,000), 증여자 취득일 없이 가액만 승계하고 세율은 단기(3,930,000)로 갔다.
           */
          // 의제배당 비과세 무상주는 매수 건이 아니다 — 분할(step1)과 같은 차단
          if (lot.acquisitionCause === "bonus_untaxed") {
            errors.push({ field: `acquisitionLots[${i}].acquisitionCause`, message: `매수 lot #${i + 1}: ${BONUS_UNTAXED_BLOCK_MESSAGE}`, severity: "error" });
          }
          // 의제취득일 전 매수 lot 의 ②(영 §176의2④2호)는 PPI 계열(1965.01~) 밖이면 산정할 수 없다 — ⑫·엔진과 공용 술어
          if (isPreDeemedLotBeforePpiSeries({ acquisitionCause: toEngineAcquisitionCause(lot.acquisitionCause), acquisitionDate: lot.acquisitionDate }, form.marketType, isSection94_4Form(form))) {
            errors.push({ field: `acquisitionLots[${i}].acquisitionDate`, message: `매수 lot #${i + 1}: ${PRE_DEEMED_LOT_BEFORE_PPI_MESSAGE}`, severity: "error" });
          }
          // §94② 제4호 자산은 증여자 칸이 없다 — 분할(step1)·④·⑫와 같은 술어
          const donorInputCause = lot.acquisitionCause === "carryover_gift" && isCarryoverExcludedBy94_2Form(form) ? "purchase" : lot.acquisitionCause;
          for (const key of missingLotCauseKeys(
            donorInputCause,
            (k) => !isEmpty(lot[k]),
            (k) => parseI(lot[k] ?? "") > 0,
          )) {
            errors.push({ field: `acquisitionLots[${i}].${key}`, message: lotCauseMessage(key, i), severity: "error" });
          }
          const late = misorderedCauseDate(donorInputCause, lot);
          if (late) {
            errors.push({ field: `acquisitionLots[${i}].${late.key}`, message: `매수 lot #${i + 1}: ${late.message}`, severity: "error" });
          }
        });
        // 의제취득일 전 매수 lot ① 비교(영 §176의2④1호) — ⑫ refine 과 같은 검사 함수
        errors.push(...validatePreDeemedLotClause1(form));
        // §97의2④ 가업상속 lot — 술어를 통과한 상속 lot만(분할은 같은 검사를 Step1이 부른다)
        errors.push(...validateStockFamilyBusinessLots(form));
        // 분할로 취득한 주식의 1주당 취득원가(영 §163①5호) lot — 분할(step1)과 같은 검사
        errors.push(...validateSplitAcquisitionLots(form));
        // 자본조정이 있으면 증자분까지 파는 것이 정상이라 날짜별 보유 수량(엔진과 같은 커서)으로 본다 — 분할(step1)·⑫와 같은 leaf
        const hasCapitalAdj = !!(form.capitalAdjustments && form.capitalAdjustments.length > 0);
        const totalAcqLots = form.acquisitionLots.reduce((s, l) => s + parseI(l.shareCount), 0);
        const transferShareCount = parseI(form.shareCount);
        if (transferShareCount > totalAcqLots && !hasCapitalAdj) {
          errors.push({
            field: "acquisitionLots",
            message: `양도 주식수(${transferShareCount})가 매수 lot 합계(${totalAcqLots})를 초과합니다. 매수 lot을 추가하거나 양도 주식수를 줄이세요.`,
            severity: "error",
          });
        }
        const held = checkHeldSharesForm(form);
        for (const message of invalidAllocationMessages(held.invalidAllocations, form.acquisitionLots, false)) {
          errors.push({ field: "specificMatchings", message, severity: "error" });
        }
        if (hasCapitalAdj) {
          for (const s of held.shortfalls) {
            errors.push({ field: "shareCount", message: lotsOnlyShortfallMessage(transferShareCount, s.heldShares), severity: "error" });
          }
          for (const o of held.overAllocations) {
            const i = form.acquisitionLots.findIndex((l) => l.id === o.acquisitionLotId);
            errors.push({ field: "specificMatchings", message: lotsOnlyOverAllocationMessage(i, o), severity: "error" });
          }
        }
      }
      // [A-1] 개별법(specific): 합성 단일 매도에 대한 매수 lot별 배정 합계 = 양도 주식수
      if (form.costAllocationMethod === "specific") {
        // 자본조정이 있으면 배정 수량은 매도 시점 주식수다 — 매수 건별 대조는 위 보유 수량 검사가 한다
        const hasCapitalAdj = !!(form.capitalAdjustments && form.capitalAdjustments.length > 0);
        const transferShareCount = parseI(form.shareCount);
        const matchSum = form.specificMatchings.reduce((s, m) => s + parseI(m.shareCount), 0);
        /**
         * ⚠️ 여기에는 자본조정 면제를 걸지 않는다 — **양변이 모두 희석 후 단위**다.
         * 배정 수량도 양도 주식수도 매도 시점의 주식이라 희석과 무관하고,
         * 부족분은 그대로 양도가액을 깎는다(엔진 합계가 matched에서 나온다 — 소득세법 §96①).
         * 단위가 갈리는 것은 **매수 lot 보유 수량과 대조하는 아래 검사**뿐이라 면제도 거기만 남긴다.
         */
        if (matchSum !== transferShareCount) {
          errors.push({
            field: "specificMatchings",
            message: `개별법: 매수 lot별 배정 합계(${matchSum})가 양도 주식수(${transferShareCount})와 일치해야 합니다`,
            severity: "error",
          });
        }
        // 매수 lot별 배정 ≤ lot 보유 수량
        if (!hasCapitalAdj) {
          (form.acquisitionLots || []).forEach((lot) => {
            const alloc = form.specificMatchings
              .filter((m) => m.acquisitionLotId === lot.id)
              .reduce((s, m) => s + parseI(m.shareCount), 0);
            if (alloc > parseI(lot.shareCount)) {
              errors.push({
                field: "specificMatchings",
                message: `개별법: 매수 lot에 배정한 수량(${alloc})이 해당 lot 보유 수량(${parseI(lot.shareCount)})을 초과합니다`,
                severity: "error",
              });
            }
          });
        }
      }
    } else if (isSplitAcqOn(form)) {
      // 분할 취득(영 §163①5호) — 1주당 산출이 정본이라 합계·1주당 입력 칸을 요구하지 않는다(엔진도 두 칸을 무시한다). 값 검사는 `validateSplitAcquisition`
    } else if (acqInputMode === "total") {
      // ⑧ 합계 직접 입력 — 양도측(`transferTotalPrice`)과 같은 강도로 본다.
      if (isEmpty(form.acquisitionTotalPrice) || parseI(form.acquisitionTotalPrice) <= 0) {
        errors.push({ field: "acquisitionTotalPrice", message: "취득가액 합계를 입력하세요", severity: "error" });
      }
    } else {
      if (isEmpty(form.perShareAcquisitionPrice) || parseI(form.perShareAcquisitionPrice) < 0) {
        errors.push({ field: "perShareAcquisitionPrice", message: "1주당 취득가액을 입력하세요", severity: "error" });
      }
    }
    // §97의2④ 가업상속공제 자산 — 술어를 통과한 폼(국내·상속·실가·단건)만 검증한다(잔존값 inert)
    errors.push(...validateStockFamilyBusiness(form));
    // 분할로 취득한 주식의 1주당 취득원가(영 §163①5호) — 술어(국내·합병분할·실가·단건)를 통과하고 켜졌을 때만, 엔진·⑫와 같은 판정
    errors.push(...validateSplitAcquisition(form));
    // §45의3~§45의5 증여의제이익 가산(영 §163⑩1호) — 카드가 보이고 켜졌을 때만, 엔진과 같은 판정
    const dp453 = deemedProfit453FormIssue(form);
    if (dp453) errors.push({ field: dp453.path, message: dp453.message, severity: "error" });
    // 과세받은 증여재산가액 가산·차감(영 §163⑩1호) — 카드가 보이고 켜졌을 때만, ⑫·엔진과 같은 판정
    errors.push(...validateStockTaxedGift(form));
  } else if (acquisitionMode === "estimated") {
    const isListed = ["kospi", "kosdaq", "konex"].includes(form.marketType);
    if (isListed) {
      // G-6: 양도일 거래정지 시 분모(1개월 종가평균)는 법령상 무효·엔진 미사용 → 검증 면제
      const stdMode = form.acquisitionStdMode;
      /**
       * 거래정지 우회(영 §165③)는 **코스닥·코넥스 전용**이다 — 단일 정본 술어에 위임한다.
       * 코스피는 거래정지 중이어도 법 §99①3(1개월 종가평균) 그대로다.
       *
       * ⑤가 코스피에서 두 옵션을 `disabled` 로 막지만, 시장을 코스닥→코스피로 바꾸면
       * `acquisitionStdMode` 가 stale 로 남아 화면상 선택이 유지된다. ⑧이 그것을 차단한다
       * (④도 같은 술어로 플래그를 끊는다 — 3중 패턴).
       */
      if (
        (isTransferHaltMode(stdMode) || stdMode === "halt_acquisition") &&
        isTradingHaltMarketScopeViolation(form.marketType)
      ) {
        errors.push({
          field: "acquisitionStdMode",
          message: TRADING_HALT_MARKET_SCOPE_MESSAGE,
          severity: "error",
        });
      }
      if (!isTransferHaltMode(stdMode)) {
        validateTransferStdAvg(form, errors);
      }

      // C-6: 거래정지 우회(§165③) — 취득 후 상장이 아니면 비상장 보충 평가 필수 (자동 fallback 금지)
      // [C-2] 공유 헬퍼 — simple/full/사례49+§165⑨ 전체 모드 검증(simpleOnly 해제로 거래정지도 전체 노출)
      if (stdMode === "halt_transfer") {
        validateUnlistedValuationFields(form, errors);
      }
      // 양도일만 거래정지 — 양도 당시 보충평가만(취득 당시는 아래 종가평균 블록 · ⑫와 같은 키 집합)
      if (stdMode === "halt_transfer_only") {
        pushTransferSideUnlistedErrors(form, errors, "양도 당시 기준시가 보충평가");
        // Q-4b 분모 0 차단 — ⑫와 같은 조건. 이 갈래는 ④가 simple 값만 싣는다.
        validateTransferSupplementaryPositive(form, errors, netIncomeSkipBySide(form).transfer, "simple");
      }
      // [C-1] 취득일 거래정지 — 취득측 보충 평가 필수 (양도정지 ON이면 C-6이 양·취 모두 커버 — 중복 방지)
      if (stdMode === "halt_acquisition") {
        validateAcquisitionSideUnlistedFields(form, errors);
      }
      if (usesAcqMonthlyAvg(stdMode)) {
        // [C-1] 취득정지 시 분자(취득일 종가평균)는 법령상 무효·엔진 미사용 → 필수 면제 (G-6 패턴 mirror)
        //
        // 입력 축 direct|daily — 분모 축(`transferStdInputMode`, :302)과 **같은 형태**다.
        // ⚠️ UI가 두 조건으로 열면 ⑧도 두 조건 다 봐야 한다: daily에서 단일 칸을 요구하면
        //    표만 채운 사용자가 «막다른 길»에 갇힌다(memory `feedback_ui_gate_two_conditions_downstream_one`).
        const acqInputMode = form.acquisitionStdInputMode || "direct";
        checkStoredClosingWindow(form, "acquisition", errors);
        if (acqInputMode === "direct") {
          if (isEmpty(form.acquisitionDatePriceAvg1Month) || parseI(form.acquisitionDatePriceAvg1Month) <= 0) {
            errors.push({
              field: "acquisitionDatePriceAvg1Month",
              message:
                `취득일 이전 1개월 종가 평균을 입력하세요 (환산취득가액 분자 — ${STOCK.ENFORCEMENT_DECREE_176_2_2_1_CONVERSION} · '일자별 입력' 모드 사용 가능)`,
              severity: "error",
            });
          }
        } else {
          const hasAnyClose = form.acquisitionPriceClosing?.some(
            (s) => !isEmpty(s) && parseI(s) > 0,
          );
          if (!hasAnyClose) {
            errors.push({
              field: "acquisitionPriceClosing",
              message:
                `일자별 입력 모드: 취득일 이전 1개월 거래일 종가를 1셀 이상 입력하세요 (환산취득가액 분자 자동 산정용 — ${STOCK.ENFORCEMENT_DECREE_176_2_2_1_CONVERSION})`,
              severity: "error",
            });
          }
          if (parseI(form.acquisitionDatePriceAvg1Month) <= 0) {
            errors.push({
              field: "acquisitionDatePriceAvg1Month",
              message: "일자별 입력에서 자동 평균 산정 실패 — 종가 값을 확인하세요",
              severity: "error",
            });
          }
        }
      }
      if (stdMode === "post_listing") {
        const detailMode = form.unlistedDetailMode || "simple";
        // §165④3 사유가 있는 쪽은 순자산가치 단독 — 순손익 입력을 요구하지 않는다(엔진 `calcPostListingSideValue` · ⑫ 같은 규칙, U-14)
        const listingNaOnly = !!form.listingNetAssetOnlyReason;
        const acqNaOnly = !!form.acquisitionNetAssetOnlyReason;
        if (isEmpty(form.listingDate)) {
          errors.push({ field: "listingDate", message: "상장일을 입력하세요 (소령 §165⑤)", severity: "error" });
        }
        /*
          🔄 **S3에서 제거** — 종전에는 여기서 두 «불가 조합»을 차단했다:
            G-5     양도일 거래정지 × 취득 후 상장 (§165⑤ 전제 ↔ 상증령 §52의2③ 제외)
            C-1 M-4 취득일 거래정지 × 취득 후 상장 (취득 당시 비상장이면 개념 불성립)

          `acquisitionStdMode`가 배타적 5상태라 그 조합을 **표현할 수 없다**. 여기 남겨 두면
          도달 불가 코드가 된다(계획서 Q-2 3안).

          ⚠️ **⑫ Zod의 같은 refine은 남아 있다** — UI가 못 만들 뿐 API 직접 호출은
             만들 수 있다(`stock-transfer-tax-schema.ts:419·429`).
             그 차단은 `__tests__/calc/stock-conversion-branch-matrix.anchor.test.ts`
             MTX-XA'·XB'가 지킨다.
        */
        if (detailMode === "simple") {
          // ② 입력 축 — direct(단일 숫자) | daily(종가 표). ①(`transferStdInputMode`, :302)과 같은 형태.
          // ⚠️ daily에서 단일 숫자를 요구하면 **입력 UI 없이 차단되는 dead-end**가 된다
          //    (그 모드에서는 그 칸이 화면에 없다).
          const listingStdMode = form.listingStdInputMode || "direct";
          if (listingStdMode === "direct") {
            if (isEmpty(form.listingDatePriceAvg1Month)) {
              errors.push({
                field: "listingDatePriceAvg1Month",
                message: "상장일 이후 1개월 종가평균을 입력하세요 (소령 §165⑤ 계산식 첫 항 — '일자별 입력' 모드 사용 가능)",
                severity: "error",
              });
            }
          } else {
            const hasAnyClose = form.listingPriceClosing?.some((s) => !isEmpty(s) && parseI(s) > 0);
            if (!hasAnyClose) {
              errors.push({
                field: "listingPriceClosing",
                message: "일자별 입력 모드: 상장일 이후 1개월 거래일 종가를 1셀 이상 입력하세요 (소령 §165⑤ 계산식 첫 항 자동 산정용)",
                severity: "error",
              });
            } else if (resolveListingClosingAvg(form) <= 0) {
              errors.push({
                field: "listingPriceClosing",
                message: "일자별 입력에서 자동 평균 산정 실패 — 종가 값을 확인하세요",
                severity: "error",
              });
            }
          }

          // 간이 모드 «안»의 하위 축 — 결과값 직접 입력 ↔ 순액에서 계산.
          //
          // 🔴 모드를 갈라야 한다. amounts 모드에서 파생 4필드만 검사하면
          //    「원천값은 다 넣었는데 주식수 오타로 파생이 0 → 입력칸은 찼는데 차단」이 되고,
          //    원천값을 아예 안 보면 「빈 값으로 통과」한다.
          //    (같은 형태의 direct/daily 분기가 위 transferStdInputMode에 이미 있다 — :302)
          const valueMode = form.simpleValueInputMode || "direct";
          if (valueMode === "amounts") {
            // 원천 3필드는 필수. **영업권은 선택**이다 — 해당 없는 법인이 다수다.
            const axes = [
              {
                label: "상장연도",
                naOnly: listingNaOnly,
                ni: { field: "listingYearNetIncomeAmount", value: form.listingYearNetIncomeAmount },
                sc: { field: "listingYearShareCount", value: form.listingYearShareCount },
                na: { field: "listingYearNetAssetAmount", value: form.listingYearNetAssetAmount },
                derivedNi: form.listingYearNetIncomePerShare,
                derivedNa: form.listingYearNetAssetPerShare,
              },
              {
                label: "취득연도",
                naOnly: acqNaOnly,
                ni: { field: "acquisitionYearNetIncomeAmount", value: form.acquisitionYearNetIncomeAmount },
                sc: { field: "acquisitionYearShareCount", value: form.acquisitionYearShareCount },
                na: { field: "acquisitionYearNetAssetAmount", value: form.acquisitionYearNetAssetAmount },
                derivedNi: form.acquisitionYearNetIncomePerShare,
                derivedNa: form.acquisitionYearNetAssetPerShare,
              },
            ] as const;
            for (const ax of axes) {
              if (!ax.naOnly && isEmpty(ax.ni.value)) errors.push({ field: ax.ni.field, message: `${ax.label} 순손익액을 입력하세요 (§165④1 가목)`, severity: "error" });
              if (isEmpty(ax.sc.value) || parseI(ax.sc.value) <= 0) errors.push({ field: ax.sc.field, message: `${ax.label} 발행주식총수를 입력하세요 (1주당 가치의 분모)`, severity: "error" });
              if (isEmpty(ax.na.value)) errors.push({ field: ax.na.field, message: `${ax.label} 순자산가액(영업권 포함 전)을 입력하세요 (§165④1 나목)`, severity: "error" });
              // 원천값이 다 찼는데 파생이 비어 있으면 산정이 실패한 것이다 — 조용히 넘기지 않는다.
              if (!ax.naOnly && !isEmpty(ax.ni.value) && !isEmpty(ax.sc.value) && isEmpty(ax.derivedNi)) {
                errors.push({ field: ax.ni.field, message: `${ax.label} 1주당 순손익가치 자동 산정 실패 — 순손익액·발행주식총수를 확인하세요`, severity: "error" });
              }
              if (!isEmpty(ax.na.value) && !isEmpty(ax.sc.value) && isEmpty(ax.derivedNa)) {
                errors.push({ field: ax.na.field, message: `${ax.label} 1주당 순자산가치 자동 산정 실패 — 순자산가액·발행주식총수를 확인하세요`, severity: "error" });
              }
            }
          } else {
            if (!listingNaOnly && isEmpty(form.listingYearNetIncomePerShare)) errors.push({ field: "listingYearNetIncomePerShare", message: "상장연도 1주당 순손익가치를 입력하세요", severity: "error" });
            if (isEmpty(form.listingYearNetAssetPerShare)) errors.push({ field: "listingYearNetAssetPerShare", message: "상장연도 1주당 순자산가치를 입력하세요", severity: "error" });
            if (!acqNaOnly && isEmpty(form.acquisitionYearNetIncomePerShare)) errors.push({ field: "acquisitionYearNetIncomePerShare", message: "취득연도 1주당 순손익가치를 입력하세요", severity: "error" });
            if (isEmpty(form.acquisitionYearNetAssetPerShare)) errors.push({ field: "acquisitionYearNetAssetPerShare", message: "취득연도 1주당 순자산가치를 입력하세요", severity: "error" });
          }
        } else {
          const hasClosingData = form.listingPriceClosing.some((s) => !isEmpty(s));
          if (!hasClosingData) {
            errors.push({ field: "listingPriceClosing", message: "상장일 이후 1개월 종가를 1셀 이상 입력하세요", severity: "error" });
          }
          if (!listingNaOnly && isEmpty(form.niShareCountListing)) errors.push({ field: "niShareCountListing", message: "상장연도 사업연도말 주식수를 입력하세요", severity: "error" });
          if (isEmpty(form.naAssetTotalRow1Listing)) errors.push({ field: "naAssetTotalRow1Listing", message: "상장연도 자산총계를 입력하세요", severity: "error" });
          if (isEmpty(form.naLiabTotalRow8Listing)) errors.push({ field: "naLiabTotalRow8Listing", message: "상장연도 부채총계를 입력하세요", severity: "error" });
          if (isEmpty(form.naShareCountListing)) errors.push({ field: "naShareCountListing", message: "상장연도 순자산 주식수를 입력하세요", severity: "error" });
          if (detailMode === "listing_only") {
            if (!acqNaOnly && isEmpty(form.acquisitionYearNetIncomePerShare)) errors.push({ field: "acquisitionYearNetIncomePerShare", message: "취득연도 1주당 순손익가치를 직접 입력하세요", severity: "error" });
            if (isEmpty(form.acquisitionYearNetAssetPerShare)) errors.push({ field: "acquisitionYearNetAssetPerShare", message: "취득연도 1주당 순자산가치를 직접 입력하세요", severity: "error" });
          } else {
            if (!acqNaOnly && isEmpty(form.niShareCountAcq)) errors.push({ field: "niShareCountAcq", message: "취득연도 사업연도말 주식수를 입력하세요", severity: "error" });
            if (isEmpty(form.naAssetTotalRow1Acq)) errors.push({ field: "naAssetTotalRow1Acq", message: "취득연도 자산총계를 입력하세요", severity: "error" });
            if (isEmpty(form.naLiabTotalRow8Acq)) errors.push({ field: "naLiabTotalRow8Acq", message: "취득연도 부채총계를 입력하세요", severity: "error" });
            if (isEmpty(form.naShareCountAcq)) errors.push({ field: "naShareCountAcq", message: "취득연도 순자산 주식수를 입력하세요", severity: "error" });
          }
        }

        // 2027-01-02 전의 키움 조회는 12-29·30 종가를 버렸다(Q-21) — 저장 자료에 남은 빈칸을 알린다
        if (isYearEndClosingMissing(form.listingPriceDates ?? [], form.listingPriceClosing ?? [])) {
          const daily = detailMode !== "simple" || (form.listingStdInputMode || "direct") === "daily";
          errors.push({
            field: daily ? "listingPriceClosing" : "listingDatePriceAvg1Month",
            message: POST_LISTING_YEAR_END_MISSING_MESSAGE,
            severity: "warning",
          });
        }

        // 소칙 §81④ 1호 월할 가산 — 토글 ON 시 (C-4 차단)
        // 간이 모드에서 평가액이 달라 토글 카드가 사라졌으면(⑤와 같은 술어) 켜 둔 값은 효력이 없다 — 막지 않는다(U-16).
        // 종전의 「평가액이 달라 … 토글을 해제하세요」 경고는 숨은 토글을 가리켰다 — 이제 그 상태는 이 분기에 오지 않는다.
        if (isPostListingAccrualToggleEffective(form)) {
          // C-4: 전전사업연도 평가 필수 (자동 fallback 금지 — 미입력 시 차단)
          if (!listingNaOnly && isEmpty(form.prePriorYearNetIncomePerShare)) {
            errors.push({ field: "prePriorYearNetIncomePerShare", message: "전전사업연도 1주당 순손익가치를 입력하세요 (소칙 §81④ 1호 월할 가산)", severity: "error" });
          }
          if (isEmpty(form.prePriorYearNetAssetPerShare)) {
            errors.push({ field: "prePriorYearNetAssetPerShare", message: "전전사업연도 1주당 순자산가치를 입력하세요 (소칙 §81④ 1호 월할 가산)", severity: "error" });
          }
          // ⑫ 범위(1~12)와 같은 검사 — 없으면 보이는 월수 칸의 13이 ⑧ 통과 · 서버 400이 된다
          if (isPriorBizYearMonthsOutOfRange(form)) {
            errors.push({ field: "priorBizYearMonths", message: PRIOR_BIZ_YEAR_MONTHS_RANGE_MESSAGE, severity: "error" });
          }
        }

        // [B-5] 증자·합병 기간 조정 (상증령 §52의2②) — hasIncrease ON 시 발생일 필수. 자동 fallback 금지(미입력 차단).
        // 게이트는 ⑤가 종가 표·증자 섹션을 그리는 술어와 같다 — 결산서 모드 + 간이 모드의 일자별 입력(U-36).
        // 간이+직접 입력은 섹션이 숨어 잔존 토글을 쓰지 않으므로(resolveListingClosingAvg) 막지 않는다.
        if (form.listingPriceHasIncrease && isListingClosingTableInput(form)) {
          if (isEmpty(form.listingPriceIncreaseDate)) {
            errors.push({ field: "listingPriceIncreaseDate", message: "증자·합병 발생일을 입력하세요 (상증령 §52의2② 기간 조정)", severity: "error" });
          }
        }
      }
    } else {
      // 비상장 보충적 평가 — [C-2] 공유 헬퍼(거래정지 우회 C-6과 dual-truth 방지)
      validateUnlistedValuationFields(form, errors);
    }
  } else if (acquisitionMode === "sale_case") {
    const isListed = ["kospi", "kosdaq", "konex"].includes(form.marketType);
    if (isListed) {
      errors.push({
        field: "acquisitionMode",
        message: "매매사례가액은 비상장주식에만 적용 가능합니다 (상장주식 선택 불가)",
        severity: "error",
      });
    }
    // 🔴 2026-09-30(B11) 종전엔 여기서 `perShareAcquisitionPrice`를 무조건 요구했다. 그런데 이 모드의
    //    화면(`MarketSampleBlock`)에는 그 칸이 없어 「1주당 취득 매매사례가액」만 채운 사용자가 막혔다
    //    (숨은 칸 요구 = 막다른 길). 필수 규칙은 아래 R-1' 사례가액 하나다.
  }

  validateSection165_4Era(form, acquisitionMode, errors);

  // ── R-1' 매매사례가액 (영§176의2③1호) ──
  if (acquisitionMode === "sale_case") {
    const isListed = ["kospi", "kosdaq", "konex"].includes(form.marketType);
    if (isListed) {
      errors.push({
        field: "acquisitionMode",
        message: "매매사례가액 모드는 비상장·기타자산 전용입니다 (영§176의2③1호 단서 — 주권상장법인 주식등 제외)",
        severity: "error",
      });
    }
    // 이 화면에는 「1주당 취득가액」 칸이 없다 — 숨은 값으로 대신하지 않는다(ST-29)
    if (parseI(form.acquisitionMarketSamplePrice) <= 0) {
      errors.push({
        field: "acquisitionMarketSamplePrice",
        message: "취득 매매사례 1주당 가액을 입력하세요 (소득세법 시행령 §176의2③1호)",
        severity: "error",
      });
    }
    // 개산공제 base = 취득당시 기준시가 (소득세법 §97②2호 본문 · 영 §163⑥4) — 비상장·기타자산 주식등은
    // §99①4 → 영 §165④ 보충평가라 취득연도 순손익·순자산이 필요하다. 이 칸이 없으면 필요경비가 0이 된다.
    if (!isListed) {
      validateAcquisitionSideUnlistedFields(form, errors, "매매사례가액 개산공제 기준시가 — 소령 §163⑥4·§165④");
    }
  }

  // ── 영 §176의2④2호 — 1965.01 이전 취득의 ②는 PPI 계열 밖이라 직접 입력 배율이 필요하다 (Z-1) ──
  // ⑫(`stock-transfer-tax-refines.ts`)와 같은 조건 — ②가 산정되는 입력일 때만(실가 모드 항상 · 환산·매매사례는 실가 동시 입력 시).
  if (
    isPreDeemedPurchaseForm(form) &&
    isBeforePpiSeries(form.acquisitionDate) &&
    (acquisitionMode === "actual" || parseF(form.preDeemedActualPricePerShare) > 0) &&
    !(parseF(form.preDeemedPpiRatio) > 0)
  ) {
    errors.push({ field: "preDeemedPpiRatio", message: PRE_DEEMED_PPI_RATIO_REQUIRED_MESSAGE, severity: "error" });
  }

  // ── 영 §163⑨ — 증여·상속 취득가액은 평가액(실지거래가액 의제) → 매매사례 불가 · 환산은 장부분실일 때만 (국심2007중1761) ──
  // ⑫(`stock-transfer-tax-refines.ts`)·복원 마이그레이션·엔진 B·⑤와 같은 술어.
  if (isGiftLikeEstimationBlocked(effectiveSingleAcquisitionCause(form), acquisitionMode, isBookLostAtAcquisitionForm(form))) {
    errors.push({ field: "acquisitionMode", message: GIFT_LIKE_ESTIMATION_BLOCKED_MESSAGE, severity: "error" });
  }

  // ── 과세 무상주 — 취득가액은 액면가액(법정)이라 실가 모드만 (소령 §27①1호 가목) ──
  // ⑤ 라디오·③ 복원과 같은 술어. ⑫는 원인을 모른다(④가 「매매」로 매핑) — 여기가 실질 관문이다.
  const preDeemed = isPreDeemedPurchaseForm(form);
  if (isBonusTaxedEstimationBlocked(effectiveSingleAcquisitionCause(form), acquisitionMode, preDeemed)) {
    errors.push({ field: "acquisitionMode", message: BONUS_TAXED_ACTUAL_ONLY_MESSAGE, severity: "error" });
  }
  // 의제취득일 전 과세 무상주 — 추계 모드면 ②의 액면가액 필수 (영 §176의2④ 「많은 것」 비교)
  if (isBonusTaxedPreDeemedFaceValueMissing(effectiveSingleAcquisitionCause(form), acquisitionMode, preDeemed, form.preDeemedActualPricePerShare)) {
    errors.push({ field: "preDeemedActualPricePerShare", message: BONUS_TAXED_PRE_DEEMED_FACE_VALUE_REQUIRED_MESSAGE, severity: "error" });
  }

  // ── 이월과세 증여자 기준 환산의 분모 (§97의2①1호 → §97①1호 나목) ──
  // 분모가 비면 A 취득가액이 0 → A 세액이 커져 ②3호가 A를 «채택»한다 — 조용한 과대과세라 오류로 막는다
  // (증여자 값 누락은 Phase 3 정책대로 step1 경고 — 계획서 §7.1).
  if (isDonorConversionForm(form)) {
    const listed = ["kospi", "kosdaq", "konex"].includes(form.marketType);
    const haltAtTransfer =
      isTransferHaltMode(form.acquisitionStdMode) && !isTradingHaltMarketScopeViolation(form.marketType);
    if (listed && !haltAtTransfer) {
      validateTransferStdAvg(form, errors);
    } else {
      pushTransferSideUnlistedErrors(form, errors, "이월과세 증여자 기준 환산의 분모(양도 당시 기준시가)");
    }
  }

  // ── R-2 자본조정 ──
  if (form.capitalAdjustments && form.capitalAdjustments.length > 0) {
    // 분할은 위에서 먼저 반환한다 — 여기는 단건·일자별 다건이다
    // 일자별 다건은 매수 건이 정본이다 — 1단계 취득일은 계산에 쓰이지 않는다
    const isLotsOnly = isLotsInStep2Form(form);
    const acqDateStr = isLotsOnly
      ? ((form.acquisitionLots || []).map((l) => l.acquisitionDate).filter((d) => !isEmpty(d)).sort()[0] ?? "")
      : form.acquisitionDate;
    const trnDateStr = form.transferDate;
    form.capitalAdjustments.forEach((adj, idx) => {
      errors.push(...capitalAdjustmentRowErrors(adj, idx));
      if (adj.type.startsWith("bonus_") && parseF(adj.ratio) > 10) {
        errors.push({ field: `capitalAdjustments[${idx}].ratio`, message: `자본조정 #${idx + 1}: 무상증자 배정비율 10 초과 — 입력 확인 권장`, severity: "warning" });
      }
      if (!isEmpty(adj.eventDate)) {
        if (!isEmpty(acqDateStr) && adj.eventDate <= acqDateStr) {
          errors.push({ field: `capitalAdjustments[${idx}].eventDate`, message: `자본조정 #${idx + 1}: ${isLotsOnly ? "발생일이 가장 이른 매수일 이전입니다 — 반영할 주식이 없습니다" : "발생일이 취득일 이전입니다 — 종전 보유자에게만 영향"}`, severity: "error" });
        }
        if (!isEmpty(trnDateStr) && adj.eventDate > trnDateStr) {
          errors.push({ field: `capitalAdjustments[${idx}].eventDate`, message: `자본조정 #${idx + 1}: 발생일이 양도일 이후입니다 — 본 양도 산정에 미반영`, severity: "error" });
        }
      }
    });
  }

  // 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③·시행령 §163⑩) — ⑫·엔진과 같은 평가 함수
  errors.push(...validateStockRelatedParty(form));

  return errors;
}
