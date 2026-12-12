/**
 * 주식 양도소득세 API 클라이언트 (14지점 ④⑬)
 *
 * 폼 상태(StockTransferFormData) → 엔진 input → POST /api/calc/stock-transfer
 *
 * 3중 패턴 강제:
 *   UI display fallback = API 변환 fallback = validate fallback (동일)
 *
 * 자동 안분 fallback 금지 (feedback_no_silent_apportion_fallback):
 *   미입력 필수 필드는 undefined → 엔진이 오류 반환.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { buildStockAggregateFilingPayload } from "./stock-preliminary-paid";
import { SYNTH_SINGLE_TRANSFER_ID } from "@/lib/stores/calc-wizard-stock-store";
import { adaptFlatToApiBody } from "@/lib/tax-engine/stock-transfer/post-listing-flat-adapter";
import { resolveListingClosingAvg } from "@/lib/tax-engine/stock-transfer/post-listing-flat-adapter";
import {
  adaptUnlistedFlatToApiBody,
  netIncomeSkipBySide,
} from "@/lib/tax-engine/stock-transfer/unlisted-flat-adapter";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { isTradingHaltMarketScopeViolation } from "@/lib/tax-engine/stock-transfer/trading-halt-market-scope";
import { usesUnlistedSupplementaryValuation } from "@/lib/tax-engine/stock-transfer/supplementary-valuation-market";
import { isListedStockMarket } from "@/lib/tax-engine/stock-transfer/listed-stock-market";
// §81④ 월할 가산 토글 효력 — ⑤ 노출·⑧ 필수와 같은 술어(U-16·U-16b)
import { isUnlistedSameBizYearToggleEffective } from "./stock-transfer-81-4-accrual";
import { isPostListingAccrualToggleEffective } from "./stock-transfer-81-4-accrual";
import { isMonthlyAccrual81InputEffective } from "./stock-transfer-81-4-accrual";

import {
  parseIntOrUndef,
  parseFloatOrUndef,
  parseIntOrZero,
} from "./stock-transfer-tax-api-parse";
import {
  isDonorConversionForm,
  appendCarryoverDonorBody,
  appendDonorConversionDenominator,
} from "./stock-transfer-tax-api-carryover";
import { appendPreDeemedBody, appendPreDeemedLotClause1Body } from "./stock-transfer-tax-api-pre-deemed";
import { appendAcquisitionAddBackBody } from "./stock-transfer-tax-api-add-backs";
import { appendSplitAcquisitionBody } from "./stock-transfer-tax-api-split-acq";
/**
 * 해외주식·국외전출세 빌더는 **도메인이 갈라져** 형제 파일로 나갔다(800줄 정책).
 * 진입점은 그대로 아래 `buildStockTransferApiBody`의 `marketType` 분기이며,
 * 기존 import 경로를 깨지 않도록 여기서 재수출한다.
 */
import {
  buildForeignStockApiBody,
  buildExitTaxApiBody,
} from "./stock-transfer-tax-api-foreign-exit";
import { isOtherAssetGroup } from "./stock-other-asset-scope";
import { isClause9Applicable } from "./stock-other-asset-scope";
// 취득측 전용 보충평가(매매사례·취득일 거래정지)의 「평가액 계산」 — ⑧과 같은 술어
import { isAcquisitionSideFullValuationForm } from "./stock-transfer-acq-side-valuation";
import { effectiveTransferActualInputMode } from "./stock-transfer-input-mode";
import { toEngineAcquisitionCause } from "./stock-acquisition-cause";
import { effectiveSingleAcquisitionCause } from "./stock-acquisition-cause";
import { effectiveAcquisitionActualInputMode } from "./stock-transfer-input-mode";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { appendFamilyBusinessBody } from "./stock-transfer-tax-api-family-business";
import { mapAcquisitionLotToBody } from "./stock-transfer-tax-api-acquisition-lot";

export { buildForeignStockApiBody, buildExitTaxApiBody };

// ============================================================
// ④ API 변환 — 폼 → fetch body (⑬ body spread 포함)
// ============================================================

export function buildStockTransferApiBody(form: StockTransferFormData): Record<string, unknown> {
  // ── PR-4A 해외주식 분기 (④⑬) ──
  if (form.marketType === "foreign_stock") {
    return buildForeignStockApiBody(form);
  }

  // ── PR-4B 국외전출세 분기 (④⑬) ──
  if (form.marketType === "exit_tax") {
    return buildExitTaxApiBody(form);
  }

  // 3중 패턴 default 적용 (UI/API/validate 동일)
  const acquisitionMode = form.acquisitionMode || "actual";
  const transferPriceMode = form.transferPriceMode || "actual";
  // 3중 패턴 default "purchase" — 유상증자·과세 무상주는 엔진에 「매매」로 보낸다(`stock-acquisition-cause.ts`)
  // 분할 모드는 단건 취득원인 칸이 화면에 없다(lot 이 정본) — 남은 단건 값은 싣지 않는다(⑧과 같은 leaf)
  const formAcquisitionCause = effectiveSingleAcquisitionCause(form);
  const acquisitionCause = toEngineAcquisitionCause(formAcquisitionCause);
  /** 이월과세 증여자 기준 환산 — 수증자 모드가 실가여도 A가 환산을 탄다(`stock-transfer-tax-api-carryover.ts`) */
  const isDonorConversion = isDonorConversionForm(form);
  const filingType = form.filingType || "preliminary";

  const body: Record<string, unknown> = {
    // ── 시장 분류 ──
    marketType: form.marketType || "unlisted",

    // ── 대주주 판정 ──
    // 폼은 % 단위 (예: "3" = 3%), 엔진은 decimal (0.03). 0.01을 곱해 정규화.
    isMajorShareholder: form.isMajorShareholder,
    selfShareRatio: (parseFloatOrUndef(form.selfShareRatio) ?? 0) * 0.01,
    selfMarketCap: parseIntOrZero(form.selfMarketCap),
    isLargestShareholderGroup: form.isLargestShareholderGroup,   // 3중 패턴
    combinedShareRatio: (parseFloatOrUndef(form.combinedShareRatio) ?? 0) * 0.01,
    combinedMarketCap: parseIntOrZero(form.combinedMarketCap),
    // 미입력 시 오늘 날짜로 채우지 않는다 — 대주주 임계는 시기별로 달라(코스피 시총
    // 2020-04~ 10억 / 2024-01~ 50억) 사건과 무관한 오늘을 쓰면 판정이 조용히 뒤집힌다.
    // 미입력은 validate가 차단하고, 양도일에서 도출한 제안값이 폼에 미리 채워진다.
    priorYearEndDate: form.priorYearEndDate,

    // ── §94①4 기타자산 ──
    isQualifyingBlockShareholder: form.isQualifyingBlockShareholder,
    isHeavyRealEstateForRate: form.isHeavyRealEstateForRate,
    isHeavyRealEstateForValuation: form.isHeavyRealEstateForValuation,

    // ── 회사 분류 ──
    isSmallMediumEnterprise: form.isSmallMediumEnterprise,
    isMidsizeEnterprise: form.isMidsizeEnterprise,
    isListedSmallShareholder: form.isListedSmallShareholder,
    isVentureCompany: form.isVentureCompany,        // 3중 패턴 default: false
    isKOTCTrading: form.isKOTCTrading,              // 3중 패턴 default: false
    isOnMarketTransaction: form.isOnMarketTransaction ?? true, // §94①3 가목 2) 반대해석 — 3중 패턴 default: true (store·normalize·Zod 일치. legacy 폼 undefined 방어)
    // F-15·F-16 (2026-05-19) — 대차주식·사모펀드 간접소유 자동 가산 (시행령 §157 2013.2.15.~)
    lentSharesCount: parseIntOrUndef(form.lentSharesCount) ?? 0,
    pefIndirectSharesCount: parseIntOrUndef(form.pefIndirectSharesCount) ?? 0,
    // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override
    judgmentDateOverride: form.judgmentDateOverride || undefined,
    judgmentBasis: form.judgmentBasis === "default" ? undefined : form.judgmentBasis,

    // ── 거래 일자·수량 ──
    acquisitionDate: form.acquisitionDate,
    transferDate: form.transferDate,
    shareCount: parseIntOrUndef(form.shareCount) ?? 1,
    totalIssuedShares: parseIntOrUndef(form.totalIssuedShares) ?? 1,

    // ── 보유기간 기산점 ──
    acquisitionCause,                               // 3중 패턴 default: "purchase"
  };

  // 폼 전용 원인은 따로 싣는다 — ⑫가 과세 무상주 규칙을 ⑧과 같은 술어로 강제한다(엔진 미매핑)
  if (formAcquisitionCause !== acquisitionCause) body.acquisitionCauseDetail = formAcquisitionCause;

  // 보조 일자 (취득원인별 조건부)
  if (acquisitionCause === "inheritance" && form.decedentAcquisitionDate) {
    body.decedentAcquisitionDate = form.decedentAcquisitionDate;
  }
  // §104②2 통산은 **이월과세(carryover_gift)에서만** 일어난다 — 단순 증여(gift)는 수증일 기산.
  if (acquisitionCause === "carryover_gift") appendCarryoverDonorBody(body, form);
  if (acquisitionCause === "merger_split" && form.preMergerAcquisitionDate) {
    body.preMergerAcquisitionDate = form.preMergerAcquisitionDate;
  }

  // §94①4 다목 요건 3종 + 합산창 — UI는 % 단위 입력, 엔진은 decimal(0.0~1.0) 수신 → ×0.01 변환
  //
  // 🔑 셋을 **한 곳에서** 변환한다. 흩어 두면 하나만 빠져도 tsc 가 못 잡고, 그 요건만
  //    조용히 미입력(=게이트 실패)이 된다.
  const cumRatioPercent = parseFloatOrUndef(form.cumulativeTransferRatio);
  if (cumRatioPercent !== undefined) body.cumulativeTransferRatio = cumRatioPercent * 0.01;
  const reRatioPercent = parseFloatOrUndef(form.blockShareholderRealEstateRatio);
  if (reRatioPercent !== undefined) body.blockShareholderRealEstateRatio = reRatioPercent * 0.01;
  const ownRatioPercent = parseFloatOrUndef(form.blockShareholderOwnershipRatio);
  if (ownRatioPercent !== undefined) body.blockShareholderOwnershipRatio = ownRatioPercent * 0.01;
  // 영 §158② 합산기간 최초 양도일 — ⑭ Route 가 `toOptionalDate` 로 Date 화한다.
  //   ⚠️ 여기서 string 그대로 보내고 Route 가 변환하지 않으면 `Date < string` 이 **silent false**
  //     가 되어 3년 창이 **항상 통과**한다(계획서 검토 F-13).
  if (form.aggregationFirstTransferDate) {
    body.aggregationFirstTransferDate = form.aggregationFirstTransferDate;
  }
  // 영 §168② 대주주 기납부세액 (원). 0 은 보내지 않는다(차감 없음과 같다).
  const priorMajorTax = parseIntOrZero(form.priorMajorShareholderTax);
  if (priorMajorTax > 0) body.priorMajorShareholderTax = priorMajorTax;
  /**
   * 영 §158② 기신고분 합산액 — **당회차 칸과 별개 축**이다. 엔진이 STEP 4.5 에서 더한다.
   *
   * 🔴 여기서 당회차 값과 **합치지 않는다**. 합쳐 보내면 결과 echo 의 `own*` 이 총액이 되어
   *    이력 재선택 때 이중합산이 되살아난다(계획서 D-5).
   * 0 은 보내지 않는다 — 형제 `priorMajorShareholderTax` 와 같은 규약.
   */
  const priorTransfer = parseIntOrZero(form.priorTransferPrice);
  if (priorTransfer > 0) body.priorTransferPrice = priorTransfer;
  const priorAcq = parseIntOrZero(form.priorAcquisitionPrice);
  if (priorAcq > 0) body.priorAcquisitionPrice = priorAcq;
  const priorExp = parseIntOrZero(form.priorExpenses);
  if (priorExp > 0) body.priorExpenses = priorExp;
  const priorShares = parseIntOrZero(form.priorShareCount);
  if (priorShares > 0) body.priorShareCount = priorShares;
  // 건수는 표시 전용이지만 **합산이 있을 때만** 의미가 있다 — 금액이 하나라도 있을 때 보낸다.
  if (priorTransfer + priorAcq + priorExp + priorShares > 0) {
    body.priorAggregationSourceCount = form.blockShareholderSourceIds.length;
  }
  // §104①9호 — UI는 %, 엔진은 0~1 소수(형제 필드와 같은 규약). 미입력이면 body에 넣지 않는다
  // = 9호 미해당(법 근거 없이 불리 적용 금지).
  const nblRatioPercent = parseFloatOrUndef(form.nblRatioOfCorpAssets);
  if (nblRatioPercent !== undefined) body.nblRatioOfCorpAssets = nblRatioPercent * 0.01;

  // ── 양도가액 ──
  body.transferPriceMode = transferPriceMode;         // 3중 패턴 default: "actual"
  if (transferPriceMode === "actual") {
    // 3중 패턴 default "total" — 분할 모드는 lot 단가가 정본이라 per_share 로 파생한다(D-4)
    const actualMode = effectiveTransferActualInputMode(form);
    body.transferActualInputMode = actualMode;
    if (actualMode === "total") {
      const total = parseIntOrUndef(form.transferTotalPrice);
      if (total !== undefined) body.transferTotalPrice = total;
    } else {
      const perShare = parseIntOrUndef(form.perShareTransferPrice);
      if (perShare !== undefined) body.perShareTransferPrice = perShare;
    }
  } else {
    // 교환 (exchange)
    const propVal = parseIntOrUndef(form.exchangePropertyValue);
    const debtVal = parseIntOrUndef(form.exchangeDebtRelief);
    const cashVal = parseIntOrUndef(form.exchangeCash);
    if (propVal !== undefined) body.exchangePropertyValue = propVal;
    if (debtVal !== undefined) body.exchangeDebtRelief = debtVal;
    if (cashVal !== undefined) body.exchangeCash = cashVal;
  }

  // ── 취득가액 ──
  body.acquisitionMode = acquisitionMode;             // 3중 패턴 default: "actual"
  if (acquisitionMode === "actual") {
    // 3중 패턴 default "per_share" — 분할 모드는 lot 단가가 정본이라 per_share 로 파생한다(D-4)
    const acqInputMode = effectiveAcquisitionActualInputMode(form);
    body.acquisitionActualInputMode = acqInputMode;   // ⑬ body spread 명시

    if (acqInputMode === "lots" && form.lotsMode === "single") {
      // ─────────────────────────────────────────────────────────────
      // lots-only 모드: 취득 lot 배열 + 합성 transferLot 1건 자동 생성
      // 엔진 변경 없음 — isSplitMode() 분기 그대로 사용
      // ─────────────────────────────────────────────────────────────
      body.costAllocationMethod = form.costAllocationMethod || "fifo";  // R-3 default
      body.acquisitionLots = form.acquisitionLots.map((lot) => mapAcquisitionLotToBody(lot, form));
      // 합성 transferLot — 폼 전역 단일 양도 정보로 1행 생성
      // ID prefix "__synth_single_transfer__" 로 사용자 입력 ID와 충돌 차단 (R-5)
      // total 모드 호환: transferActualInputMode === "total" 시 합계 → 1주당 단가 역산 (round)
      //   잔돈은 ±(shareCount-1)원 범위 (Math.round로 최소화). UI 안내 카드로 사전 고지.
      const syntheticShareCount = parseIntOrUndef(form.shareCount) ?? 0;
      const transferInputMode = form.transferActualInputMode || "total";
      const syntheticPerShareTransferPrice =
        transferInputMode === "total"
          ? syntheticShareCount > 0
            ? Math.round((parseIntOrUndef(form.transferTotalPrice) ?? 0) / syntheticShareCount)
            : 0
          : parseIntOrUndef(form.perShareTransferPrice) ?? 0;
      body.transferLots = [
        {
          id: SYNTH_SINGLE_TRANSFER_ID,
          transferDate: form.transferDate,
          shareCount: syntheticShareCount,
          perShareTransferPrice: syntheticPerShareTransferPrice,
        },
      ];
      // [A-1] 개별법(specific): 합성 단일 매도 lot에 대한 매수 lot별 배정 매핑.
      //   transferLotId는 합성 sentinel로 강제(폼 값 무시) — UI는 acquisitionLotId·shareCount만 입력.
      //   shareCount > 0 행만 전송. 합계 검증은 Zod isSplit 무결성 체크(매도=합성 1건)·validate가 담당.
      if ((form.costAllocationMethod || "fifo") === "specific") {
        body.specificMatchings = form.specificMatchings
          .map((m) => ({
            transferLotId: SYNTH_SINGLE_TRANSFER_ID,
            acquisitionLotId: m.acquisitionLotId,
            shareCount: parseIntOrUndef(m.shareCount) ?? 0,
          }))
          .filter((m) => m.shareCount > 0);
      }
      // ⑪ acquisitionDate fallback — 가장 오래된 lot 일자 (legacy 호환)
      const oldestLotDate = form.acquisitionLots
        .map((l) => l.acquisitionDate)
        .filter((d) => d && d.length > 0)
        .sort()[0];
      if (oldestLotDate && !body.acquisitionDate) {
        body.acquisitionDate = oldestLotDate;
      }
    } else if (acqInputMode === "total") {
      /**
       * ⑬ 취득가액 **합계 직접 입력** — 양도측 `transferTotalPrice`와 같은 규약으로
       * **역산 없이** 총액을 그대로 보낸다. `round(합계 ÷ 주식수)`로 1주당 단가를 만들어
       * 기존 필드에 태우면 ±(주식수−1)원 잔돈 오차가 새로 생긴다(lots 합성 경로가 그 예다).
       */
      const totalAcq = parseIntOrUndef(form.acquisitionTotalPrice);
      if (totalAcq !== undefined) body.acquisitionTotalPrice = totalAcq;
    } else {
      // per_share 모드 (기존)
      const perAcq = parseIntOrUndef(form.perShareAcquisitionPrice);
      if (perAcq !== undefined) body.perShareAcquisitionPrice = perAcq;
    }
  } else if (acquisitionMode === "estimated") {
    // 환산 — 상장 (1개월 종가평균)
    const transferAvg = parseIntOrUndef(form.transferDatePriceAvg1Month);
    if (transferAvg !== undefined) body.transferDatePriceAvg1Month = transferAvg;
    const acquisitionAvg = parseIntOrUndef(form.acquisitionDatePriceAvg1Month);
    if (acquisitionAvg !== undefined) body.acquisitionDatePriceAvg1Month = acquisitionAvg;
    // 환산 분모(영 §176의2②1호) 입력 방식 메타 (산식 영향 없음, UI mirror 패턴 식별용)
    if (form.transferStdInputMode) body.transferStdInputMode = form.transferStdInputMode;
    // ② §165⑤ 첫 항 입력 방식 메타 (산식 영향 없음 — 결과 배너 표시용).
    // 값 자체는 `listingDatePriceAvg1Month`가 이미 파생돼 실려 간다(resolveListingClosingAvg).
    if (form.listingStdInputMode) body.listingStdInputMode = form.listingStdInputMode;
    if (form.listingDate) body.listingDate = form.listingDate;
    /**
     * 🔴 **simple 모드에서는 여기가 §165⑤ 첫 항의 «유일한» 세팅 지점이다.**
     *
     * 아래 adapter 호출(:400)은 `listing_only`·`full`에만 게이트돼 있어 simple은 타지 않는다.
     * 종전에는 이 줄이 폼 필드를 그대로 읽었는데, ②의 daily 모드는 그 칸을 **비워 두는 것이
     * 정상**이라(값은 종가 표에서 파생) body에 아무것도 안 실렸고 엔진이 `undefined`를 받아
     * **취득가액이 조용히 0**이 됐다 — 화면 미리보기는 파생값을 보여주므로 갈렸다.
     * (실측: 같은 10,000에 direct 40,000,000 vs daily 0)
     *
     * ⇒ 읽는 쪽 «전부»가 `resolveListingClosingAvg`를 거쳐야 한다. 이 줄이 네 번째 호출처다.
     * anchor: `__tests__/calc/stock-listing-daily-banner.anchor.test.ts` LDB-5
     */
    let listingAvg: number | undefined;
    if (form.acquisitionStdMode === "post_listing") {
      const derived = resolveListingClosingAvg(form);
      // 0은 「자료 없음」이다(1개월 종가평균이 0일 수는 없다). 그때는 종전대로 undefined를
      // 흘려 엔진의 「입력값 없음」 경고를 살린다 — 0을 실으면 그 진단이 사라진다.
      listingAvg = derived > 0 ? derived : parseIntOrUndef(form.listingDatePriceAvg1Month);
    } else {
      listingAvg = parseIntOrUndef(form.listingDatePriceAvg1Month);
    }
    if (listingAvg !== undefined) body.listingDatePriceAvg1Month = listingAvg;

    // 환산 — 비상장 보충적 평가 (3시점)
    const tyNI = parseFloatOrUndef(form.transferYearNetIncomePerShare);
    const tyNA = parseFloatOrUndef(form.transferYearNetAssetPerShare);
    const lyNI = parseFloatOrUndef(form.listingYearNetIncomePerShare);
    const lyNA = parseFloatOrUndef(form.listingYearNetAssetPerShare);
    const ayNI = parseFloatOrUndef(form.acquisitionYearNetIncomePerShare);
    const ayNA = parseFloatOrUndef(form.acquisitionYearNetAssetPerShare);
    if (tyNI !== undefined) body.transferYearNetIncomePerShare = tyNI;
    if (tyNA !== undefined) body.transferYearNetAssetPerShare = tyNA;
    if (lyNI !== undefined) body.listingYearNetIncomePerShare = lyNI;
    if (lyNA !== undefined) body.listingYearNetAssetPerShare = lyNA;
    if (ayNI !== undefined) body.acquisitionYearNetIncomePerShare = ayNI;
    if (ayNA !== undefined) body.acquisitionYearNetAssetPerShare = ayNA;
    // 소칙 §81④ 1호 월할 가산 — 전전연도 평가(빈값 undefined → 엔진 C-4 방어) + 직전사업연도 월수
    // ⚠ parseAmount(빈값 0) 금지 — 0이면 엔진 C-4 차단 우회 + 오보정
    // 토글이 효력 있을 때만 싣는다 — 숨은 섹션의 잔존 월수가 ⑫ 범위 검사에 걸리지 않게(⑤·⑧과 같은 술어 · U-16)
    if (isMonthlyAccrual81InputEffective(form)) {
      const ppNI = parseFloatOrUndef(form.prePriorYearNetIncomePerShare);
      const ppNA = parseFloatOrUndef(form.prePriorYearNetAssetPerShare);
      if (ppNI !== undefined) body.prePriorYearNetIncomePerShare = ppNI;
      if (ppNA !== undefined) body.prePriorYearNetAssetPerShare = ppNA;
      const pbm = parseIntOrUndef(form.priorBizYearMonths);
      if (pbm !== undefined) body.priorBizYearMonths = pbm; // 미입력 시 엔진 ?? 12 fallback
    }
    // [B-4 §165⑨ 본체] 비상장 환산 양도·취득 기준시가 동일 동일사업연도 토글 (top-level bool)
    // 토글 카드가 사라진(평가액 상이·장부분실·갈래 밖) 켜진 값은 싣지 않는다 — ⑤·⑧과 같은 술어(U-16)
    body.unlistedSameBizYearToggle = isUnlistedSameBizYearToggleEffective(form);
  } else if (acquisitionMode === "sale_case") {
    const perAcq = parseIntOrUndef(form.perShareAcquisitionPrice);
    if (perAcq !== undefined) body.perShareAcquisitionPrice = perAcq;
    // R-1' 매매사례가액 — sale_case 모드 확장 (영§176의2③1호)
    const acqMS = parseIntOrUndef(form.acquisitionMarketSamplePrice);
    if (acqMS !== undefined) body.acquisitionMarketSamplePrice = acqMS;
    if (form.acquisitionMarketSampleDate) body.acquisitionMarketSampleDate = form.acquisitionMarketSampleDate;
  }

  // §97의2④ 가업상속공제 자산 의제 취득가액 — 술어 통과 시에만(잔존값 inert)
  appendFamilyBusinessBody(body, form);

  // 의제취득일 전 매수 — 영 §176의2④ ② 입력 (Z-1)
  appendPreDeemedBody(body, form);

  // [A-2] R-2 자본조정 — 단일·분할 공통 전송 (분할은 엔진이 lot별 희석 전처리). strip 조건 제거.
  if (form.capitalAdjustments && form.capitalAdjustments.length > 0) {
    body.capitalAdjustments = form.capitalAdjustments
      .filter((a) => a.eventDate && a.ratio)
      .map((a) => ({
        type: a.type,
        eventDate: a.eventDate,
        ratio: parseFloat(a.ratio),
        notes: a.notes || undefined,
      }));
  }

  /*
    ④ 산정 방식 enum → 엔진 boolean 3개로 «펼친다».

    폼은 배타적 4상태 하나만 들고 있고, 엔진 input은 종전대로 boolean 3개를 받는다.
    이 매핑이 **불가능한 조합을 만들 수 없다**는 것이 축 통합의 핵심 이득이다 —
    켜지는 boolean은 언제나 **0개 또는 1개**다(anchor MAP-5).

    ⚠️ ⑫ Zod의 조합 refine(`stock-transfer-tax-schema.ts:419·429`)은 **그대로 둔다.**
       UI가 못 만들 뿐 API 직접 호출은 여전히 만들 수 있다.
  */
  /**
   * 증여자 환산이면 분자 갈래(취득후상장·취득일 거래정지)는 분자가 덮어써져 의미가 없다 —
   * 화면도 분모 두 갈래(1개월 종가평균 / 양도일 거래정지)만 연다. 수증자 환산을 쓰던 때의
   * stale `acquisitionStdMode`가 갈래를 바꾸지 않도록 여기서 두 갈래로 좁힌다.
   */
  const stdMode = isDonorConversion
    ? form.acquisitionStdMode === "halt_transfer"
      ? "halt_transfer"
      : "monthly_avg"
    : form.acquisitionStdMode;
  /**
   * 거래정지 우회(영 §165③)는 **코스닥·코넥스 전용**이다 — 단일 정본 술어에 위임한다.
   *
   * 코스피에서 이 플래그가 서면 엔진이 §165④ 보충평가를 타 **세액이 갈린다**
   * (실측 5억 양도: 취득가액 200,000,000 → 204,166,666 / 196,000,000).
   * ⑤·⑧이 코스피에서 옵션을 막지만, **코스닥에서 halt 를 고른 뒤 코스피로 바꾸면
   * `acquisitionStdMode` 가 그대로 남는다** — 그 stale 값을 여기서 끊는다.
   */
  const haltAllowed = !isTradingHaltMarketScopeViolation(form.marketType);
  // 취득 후 상장(영 §165⑤·⑥)은 상장 3시장 전용 — 라디오와 같은 술어. 비상장으로 바꾼 뒤 남은 값은 무시(U-15)
  const postListingAllowed = isListedStockMarket(form.marketType);
  body.acquiredBeforeListing = postListingAllowed && stdMode === "post_listing";
  body.tradingHaltAtTransfer = haltAllowed && stdMode === "halt_transfer";
  body.tradingHaltAtAcquisition = haltAllowed && stdMode === "halt_acquisition";

  // [사례 49] 취득시 장부분실 액면가 + 양도시 §165④ 보충 평가 혼합
  // 활성 조건: (비상장·기타자산(usesUnlistedSupplementaryValuation) || 거래정지) + estimated + acqFaceValueOnly===true
  // [C-2] 거래정지(양도) 상장주식도 §165③→§165④ 비상장 보충평가 → 사례49 허용(silent strip 해소)
  if (
    (usesUnlistedSupplementaryValuation(form.marketType) || form.acquisitionStdMode === "halt_transfer") &&
    form.acquisitionMode === "estimated" &&
    form.acqFaceValueOnly === true &&
    form.acqFaceValuePerShare
  ) {
    body.acqFaceValueOnly = true;
    const faceVal = parseIntOrUndef(form.acqFaceValuePerShare);
    if (faceVal !== undefined && faceVal > 0) {
      body.acqFaceValuePerShare = faceVal;
    }
    // 취득연도 NI/NA는 body 미설정 (엔진이 액면가로 대체)
    delete (body as Record<string, unknown>).acquisitionYearNetIncomePerShare;
    delete (body as Record<string, unknown>).acquisitionYearNetAssetPerShare;
  }

  // [unlisted-direct-calc] 비상장 §165④ full 모드 — adapter로 4 필드 자동 합성
  // 활성 조건: (비상장·기타자산(usesUnlistedSupplementaryValuation) || 거래정지) + estimated 모드 + unlistedValuationMode === "full"
  // [C-2] 거래정지(양도) 상장주식도 비상장 보충평가 → full 결산서 허용(silent strip 해소)
  // [E-6] isNetAssetOnly === true 시 NI 호출 skip + body NI 미설정 (엔진이 isNetAssetOnly 시 NI 값 무시)
  // 취득측 전용 경로(매매사례·취득일 거래정지)는 결산서 **취득 열만** 화면에 있다 — 양도 열 값은 싣지 않는다.
  //   취득일 거래정지는 상장주식이라 위 시장 조건 밖이므로 술어로 따로 연다(안 열면 화면의 결산서가 body에 안 실린다).
  const acqSideFull = isAcquisitionSideFullValuationForm(form);
  if (
    ((usesUnlistedSupplementaryValuation(form.marketType) || form.acquisitionStdMode === "halt_transfer") &&
      form.unlistedValuationMode === "full") ||
    acqSideFull
  ) {
    const niSkip = netIncomeSkipBySide(form);
    const reduced = adaptUnlistedFlatToApiBody(form, niSkip);
    if (!acqSideFull) {
      if (!niSkip.transfer) body.transferYearNetIncomePerShare = reduced.transferNi;
      body.transferYearNetAssetPerShare = reduced.transferNa;
    }
    if (!niSkip.acquisition) body.acquisitionYearNetIncomePerShare = reduced.acqNi;
    body.acquisitionYearNetAssetPerShare = reduced.acqNa;
    // 74 신규 필드는 body 미포함 — Zod stripping/엔진 미도달 위험 0
  }

  /**
   * 매매사례가액 취득 — 개산공제 base = 취득당시 기준시가 (소득세법 §97②2호 본문 · 영 §163⑥4).
   * 비상장·기타자산 주식등의 기준시가는 §99①4 → 영 §165④ 보충평가라 취득연도 순손익·순자산이 필요하다.
   *
   * 🔴 **위 full 결산서 블록 «뒤»에 둔다.** 그 블록은 `acquisitionMode`를 보지 않아, 환산에서 full로 채운 뒤
   *    매매사례로 바꾸면 결산서 값이 `acquisitionYear*`를 덮는다. simple이면 여기서 지우고 simple 입력만
   *    다시 싣는다. 빈값은 undefined로 둔다 — 0이면 ⑫ 필수 게이트를 우회한다.
   * 🔑 이 블록이 sale_case simple 값의 **유일한 공급원**이다(위 sale_case 분기는 싣지 않는다) — 「평가액 계산」을
   *    고른 경우에만 건너뛰어 결산서 취득 열 값을 남긴다.
   */
  if (acquisitionMode === "sale_case" && !acqSideFull) {
    delete (body as Record<string, unknown>).acquisitionYearNetIncomePerShare;
    delete (body as Record<string, unknown>).acquisitionYearNetAssetPerShare;
    const smNI = parseFloatOrUndef(form.acquisitionYearNetIncomePerShare);
    const smNA = parseFloatOrUndef(form.acquisitionYearNetAssetPerShare);
    if (smNI !== undefined) body.acquisitionYearNetIncomePerShare = smNI;
    if (smNA !== undefined) body.acquisitionYearNetAssetPerShare = smNA;
  }

  // 증여자 기준 환산의 분모 — full 결산서 블록 «뒤»여야 한다(이유는 헬퍼 주석)
  if (isDonorConversion) appendDonorConversionDenominator(body, form);

  // Round 4 H-02 — full/listing_only 모드 시 adapter로 nested + 4 필드 자동 합성
  if (
    postListingAllowed &&
    form.acquisitionStdMode === "post_listing" &&
    (form.unlistedDetailMode === "listing_only" || form.unlistedDetailMode === "full")
  ) {
    const adapted = adaptFlatToApiBody({ ...form, monthlyAccrualToggle: isPostListingAccrualToggleEffective(form) }, true); // 숨은 토글(보유 12개월 초과) 미전송
    body.postListingDetail = adapted.postListingDetail;
    /**
     * 합성된 4 필드로 덮어쓰기 (UI 미리보기와 결과 일치 보장).
     *
     * ⚠️ **falsy가 아니라 `undefined`로 가른다.** 결손 법인은 결산서 순손익액이 0이라
     * `calcNetIncomePerShare`가 **0을 합성**하는데, `if (adapted.x)`로 거르면 그 0이
     * body에 실리지 않아 엔진이 `undefined`를 받고 환산 전체가 0으로 무너진다.
     * 사용자가 "0"을 타이핑하지 않아도 도달하는 경로다(§165④1 단서가 작동할 자리).
     */
    if (adapted.listingDatePriceAvg1Month !== undefined) body.listingDatePriceAvg1Month = adapted.listingDatePriceAvg1Month;
    if (adapted.listingYearNetIncomePerShare !== undefined) body.listingYearNetIncomePerShare = adapted.listingYearNetIncomePerShare;
    if (adapted.listingYearNetAssetPerShare !== undefined) body.listingYearNetAssetPerShare = adapted.listingYearNetAssetPerShare;
    if (adapted.acquisitionYearNetIncomePerShare !== undefined) body.acquisitionYearNetIncomePerShare = adapted.acquisitionYearNetIncomePerShare;
    if (adapted.acquisitionYearNetAssetPerShare !== undefined) body.acquisitionYearNetAssetPerShare = adapted.acquisitionYearNetAssetPerShare;
  } else if (
    acquisitionMode === "estimated" &&
    postListingAllowed &&
    form.acquisitionStdMode === "post_listing" &&
    isPostListingAccrualToggleEffective(form)
  ) {
    /**
     * U-16b — 간이 모드도 소칙 §81④1호 토글을 엔진에 닿게 한다. 엔진은 `postListingDetail.monthlyAccrualToggle`만
     * 읽는데 종전에는 결산서 모드에서만 실어, 간이 모드의 토글이 조용히 §81④2호(보정 없음)로 계산됐다.
     * `unlistedDetailMode: "simple"` = 결산 원자료 없음 — 엔진·합성·⑫ 간이 필수 검사가 «상세 모드 아님»으로 읽는다.
     */
    body.postListingDetail = { unlistedDetailMode: "simple", monthlyAccrualToggle: true };
  }

  // ── 장부분실 (§99①4 후단) ──
  // 엔진의 `bookLost`(양측 경로 `calcUnlistedValuation` 안 액면가 분기)는 **폼이 만들 수 없다**.
  // 장부분실 입력 경로는 `acqFaceValueOnly` 토글(§99①4 후단 — 취득기준시가만 액면가) 하나로
  // 일원화했고, 그 토글은 `body.acqFaceValueOnly`로 따로 실린다(:397).
  // 두 분기는 같은 규율을 같은 값으로 계산한다(실측 13/13 동일) — 남은 것은 엔진·⑫ Zod 뿐이라
  // API 직접 호출만 만들 수 있다.
  body.bookLost = false;

  // ── 순자산 단독 평가 사유 — 양도 당시 · 취득 당시 따로 (계획서 §14) ──
  if (form.netAssetOnlyReason) {
    body.netAssetOnlyReason = form.netAssetOnlyReason;
  }
  if (form.acquisitionNetAssetOnlyReason) {
    body.acquisitionNetAssetOnlyReason = form.acquisitionNetAssetOnlyReason;
  }
  // 취득 후 상장 분모(상장일 현재) 사유 — 그 칸은 §165⑤ 카드에만 있어 그 경로일 때만 싣는다(U-14)
  if (body.acquiredBeforeListing === true && form.listingNetAssetOnlyReason) {
    body.listingNetAssetOnlyReason = form.listingNetAssetOnlyReason;
  }

  // ── 필요경비 ──
  // 소령 §163⑥4 — expenseMode는 acquisitionMode에서 100% 자동 도출 (사용자 선택 폐지).
  //   실가(actual)   → "actual"  (실제 경비 입력)
  //   추계(estimated/sale_case) → "estimated" (개산공제 1% 자동)
  //   장부분실 액면가(§99①4 후단)는 estimated 하위 토글이라 이미 포함된다.
  const isEstimatedAcq =
    form.acquisitionMode === "estimated" || form.acquisitionMode === "sale_case";
  const resolvedExpenseMode: "actual" | "estimated" = isEstimatedAcq ? "estimated" : "actual";
  body.expenseMode = resolvedExpenseMode;
  // [B-2] actualExpenses는 expenseMode 무관 항상 전송 — 환산 모드에서도 §97②2호 단서 비교 입력
  //   (이전: actual일 때만 전송 → 환산 모드 실비 silent strip). sale_case는 엔진 게이트 미진입(무해).
  {
    const exp = parseIntOrUndef(form.actualExpenses);
    if (exp !== undefined) body.actualExpenses = exp;
  }

  // ── 신고 ──
  body.filingType = filingType;                                // 3중 패턴 default: "preliminary"
  body.filingDate = form.filingDate || new Date().toISOString().split("T")[0];
  body.isElectronicFiling = form.isElectronicFiling;          // default: false
  body.filingViolation = form.filingViolation || "none";      // 3중 패턴 default: "none" — 가산세 게이트
  body.isFraudulent = form.isFraudulent;                      // default: false
  body.isInternationalTransaction = form.isInternationalTransaction;  // default: false

  // 가산세 상세 — 0·빈값이면 body 에 넣지 않는다(엔진 default 와 같은 뜻이라 payload 를 늘리지 않는다)
  {
    // 「당초 신고세액」은 **과소신고에만** 있는 개념이다(무신고는 신고 자체가 없다).
    // UI 도 그 축에서만 노출하지만, stale 값이 payload 로 새면 base 를 줄여 가산세가
    // 과소산정되므로 ④ 에서도 막는다(3중 패턴).
    const originalFiled =
      form.filingViolation === "under_report" ? parseIntOrZero(form.originalFiledTax) : 0;
    if (originalFiled > 0) body.originalFiledTax = originalFiled;
    const priorPaid = parseIntOrZero(form.priorPaidTax);
    if (priorPaid > 0) body.priorPaidTax = priorPaid;
    const interest = parseIntOrZero(form.interestSurcharge);
    if (interest > 0) body.interestSurcharge = interest;
    // §47조의3①1호 가목 base — **빈 문자열이면 보내지 않는다**(미입력 = 전액 부정).
    // 0 은 「부정행위분이 없다」는 유효한 선언이므로 0도 보낸다.
    if (form.fraudulentPortion.trim() !== "") {
      body.fraudulentPortion = parseIntOrZero(form.fraudulentPortion);
    }
    const unpaid = parseIntOrZero(form.unpaidTax);
    if (unpaid > 0) body.unpaidTax = unpaid;
    if (form.paymentDeadline) body.paymentDeadline = form.paymentDeadline;
    if (form.actualPaymentDate) body.actualPaymentDate = form.actualPaymentDate;
  }

  // ── §103①1호 기본공제 그룹 ──
  //
  // 🔒 ⑤(Step3)와 **같은 leaf**로 게이트한다 — 주식 그룹(§103①2호)에서는 엔진이 이 값을
  //   보지 않으므로(`calcBasicDeduction`) 화면에 칸도 없다. 그런데 기타자산에서 값을 넣고
  //   시장유형을 되돌리면 폼에는 **stale 값이 남는다**(전환 patch가 없다 — `Step1.tsx:62`).
  //   게이트 없이 그대로 실으면 「화면에 없는 값이 body에 실리는」 상태가 된다.
  // ⚠️ Zod는 이 필드를 **required**로 받으므로(`stock-transfer-tax-schema.ts:345`) 키를 빼면
  //   400이 난다. 게이트가 닫히면 **0을 보낸다**(= 기소진 없음).
  body.realEstateGroupBasicDeductionUsed = isOtherAssetGroup(form)
    ? parseIntOrZero(form.realEstateGroupBasicDeductionUsed)  // default: 0
    : 0;
  // §104⑤ 크로스 조정 — 미입력이면 body에 넣지 않는다(= 조정 미적용).
  // §104①9호(영 §167의7 — 비사업용토지 50% 이상)가 아니면 엔진이 조정액을 만들지 않으므로
  // ⑤도 칸을 닫는다. 같은 술어로 전송도 막는다(optional이라 키를 빼면 된다).
  const crossC8 = isClause9Applicable(form) ? parseIntOrZero(form.crossClause8TaxBase) : 0;
  if (crossC8 > 0) body.crossClause8TaxBase = crossC8;

  // ── 분할 매수·분할 양도 (Plan v2.2) ──⑪⑫⑬
  if (form.lotsMode === "split") {
    body.costAllocationMethod = form.costAllocationMethod || "fifo";
    body.acquisitionLots = form.acquisitionLots.map((lot) => mapAcquisitionLotToBody(lot, form));
    body.transferLots = form.transferLots.map((lot) => ({
      id: lot.id,
      transferDate: lot.transferDate,
      shareCount: parseIntOrUndef(lot.shareCount) ?? 0,
      perShareTransferPrice: parseIntOrUndef(lot.perShareTransferPrice) ?? 0,
    }));
    if (form.costAllocationMethod === "specific") {
      body.specificMatchings = form.specificMatchings.map((m) => ({
        transferLotId: m.transferLotId,
        acquisitionLotId: m.acquisitionLotId,
        shareCount: parseIntOrUndef(m.shareCount) ?? 0,
      }));
    }

    // ⑪ acquisitionDate FIFO — 가장 오래된 매수·매도 lot 일자를 단건 필드에 싣는다
    //   (legacy calcHoldingPeriod / STT·대주주 임계 연도 호환). 폼-전역 값이 있어도 **덮어쓴다** —
    //   분할 모드에는 그 칸이 없어 남아 있다면 단건 시절의 stale 값이다(단건→분할 전환 잔존·저장 이력).
    //   종전 「비었을 때만」은 그 값을 그대로 실어 증권거래세율·대주주 임계·보유기간을 화면 밖 날짜로 쟀다.
    const oldestLotDate = form.acquisitionLots
      .map((l) => l.acquisitionDate)
      .filter((d) => d && d.length > 0)
      .sort()[0];
    if (oldestLotDate) {
      body.acquisitionDate = oldestLotDate;
    }
    const oldestTrnDate = effectiveTransferDate(form); // 화면·검증과 같은 leaf
    if (oldestTrnDate) {
      body.transferDate = oldestTrnDate;
    }
  }

  // 분할·다건 lot ① 비교 (영 §176의2④1호) — transferLots 가 만들어진 뒤
  appendPreDeemedLotClause1Body(body, form);

  appendSplitAcquisitionBody(body, form); // ⑬ 분할 취득 1주당 취득원가(영 §163①5호) — 취득가액 분기가 모두 실린 뒤
  appendAcquisitionAddBackBody(body, form); // ⑬ 취득가액 가산·차감(특수관계인 · §163⑩1호) — 구조 키가 모두 실린 뒤

  return body;
}

/**
 * 오류 응답 → 화면 메시지. Zod `issues`가 있으면 **사유를 그대로** 보여준다.
 * 종전에는 `err.error`(「Validation failed」)만 던져 어디서 막혔는지 알 수 없는 막다른 오류였다
 * (계획서 `stock-split-lots-ui-bugfix.plan.md` D-4 부수 결함).
 */
export function formatStockApiError(
  err: { error?: string; issues?: { message?: string }[] },
  status: number,
): string {
  const messages = [
    ...new Set((err.issues ?? []).map((i) => i.message).filter((m): m is string => !!m)),
  ];
  if (messages.length > 0) return `입력값을 확인하세요: ${messages.join(" · ")}`;
  return err.error ?? `HTTP ${status}`;
}

// ============================================================
// ⑬ callStockTransferTaxAPI — POST /api/calc/stock-transfer
// ============================================================

export async function callStockTransferTaxAPI(
  form: StockTransferFormData,
  /**
   * 🔴 **크로스 §102② 통산 주입** — 부동산 ↔ 기타자산 합산 화면 전용(계획서 §5.2 축 3).
   * 폼에 두지 않는 이유: 사용자가 입력하는 값이 아니라 **다른 엔진의 계산 결과**다.
   * 폼 타입에 넣으면 저장·복원·validate 전 경로에 유령 필드가 생긴다.
   */
  opts: { crossLossOffsetIncome?: number } = {},
): Promise<StockTransferResult> {
  const body = buildStockTransferApiBody(form);
  // ⑬ body spread — TypeScript 미감지 구간. 누락 시 침묵 strip 된다.
  if (opts.crossLossOffsetIncome !== undefined) {
    body.crossLossOffsetIncome = opts.crossLossOffsetIncome;
  }

  const res = await fetch("/api/calc/stock-transfer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(formatStockApiError(err, res.status));
  }

  const data = await res.json();
  return data.result as StockTransferResult;
}

// ============================================================
// ⑬ callStockTransferTaxAggregateAPI — 다종목 합산 POST
// ============================================================

/**
 * 여러 종목을 **한 신고**로 합산 계산한다 (`{ items, deductionMode: "aggregate" }`).
 *
 * ## 왜 합산이어야 하는가 (종목별 단건 호출과 다른 점)
 *
 * · **§103①2호** — 기본공제 250만원이 주식 그룹 **연 1회**다. 종목별로 따로 호출하면
 *   종목마다 250만원을 받아 과소과세가 된다.
 * · **§102②** — 양도차손 통산이 종목 간에 일어난다. 따로 호출하면 손실이 버려진다.
 * · **§118의6①1호** — 국외 종목의 외국납부세액 공제한도 `A × B / C`는 C(그 과세기간
 *   국외자산 전체의 양도소득금액)를 알아야 한다. 단건에서는 계산 자체가 불가능하다.
 *
 * 별지 제84호서식 작성요령 7번도 「주식은 … **국내ㆍ국외주식 양도소득금액 통산액**에서
 * 연 250만원을 공제」로 같은 말을 한다.
 *
 * ⚠️ **국외전출세(`exit_tax`)는 이 경로에 넣지 않는다** — 별도 과세 트랙이고 route도 분기가
 *    다르다. 호출자가 걸러야 한다(`assertNoExitTaxItem`).
 */
export async function callStockTransferTaxAggregateAPI(
  forms: StockTransferFormData[],
): Promise<StockTransferAggregateResult> {
  assertNoExitTaxItem(forms);

  const body = {
    items: forms.map((f) => buildStockTransferApiBody(f)),
    deductionMode: "aggregate" as const,
    // ⑬ §111③ 확정신고 기납부세액 — **신고 단위**라 items 밖에 싣는다.
    //    켜도 되는지의 판정(확정신고·2건 이상·국내 종목 존재)은 leaf가 든다.
    ...buildStockAggregateFilingPayload(forms),
  };

  const res = await fetch("/api/calc/stock-transfer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(formatStockApiError(err, res.status));
  }

  const data = await res.json();
  return data.result as StockTransferAggregateResult;
}

/**
 * 국외전출세 종목이 합산 배열에 섞이는 것을 **조용히 통과시키지 않는다**.
 *
 * route의 if-체인은 `items`를 **먼저** 보므로(`route.ts:78`), exit_tax를 items에 넣으면
 * 국외전출세 분기(:100)에 도달하지 못한 채 aggregate로 흘러간다 —
 * [[feedback_route_if_chain_order_swallows_branches]].
 */
function assertNoExitTaxItem(forms: StockTransferFormData[]): void {
  const idx = forms.findIndex((f) => f.marketType === "exit_tax");
  if (idx >= 0) {
    throw new Error(
      `국외전출세(${idx + 1}번째 종목)는 다종목 합산 대상이 아닙니다 — ` +
        "§118의10④ 별도 기본공제 그룹이며 과세 트랙이 다릅니다.",
    );
  }
}
