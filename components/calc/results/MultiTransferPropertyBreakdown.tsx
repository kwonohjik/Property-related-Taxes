"use client";

/**
 * 다건 합산 결과 — **건별 breakdown 아코디언** (자산 1건의 상세 펼침)
 *
 * `MultiTransferTaxResultView`에서 분리했다(2026-08-04, 805줄 → 정책 트리거 800 초과).
 * 아코디언 본체 + 전용 `DetailRow` + 신고서 어댑터 + 세율군 배지 상수가 한 단위다.
 *
 * ## 세율군 배지 — 부칙 §9270호 §14① 보조 표기
 *
 * 위기취득(2009.3.16~2012.12.31) 비사업용 토지는 +10%p가 배제되면 **해당 호 자체가
 * §104①1호**이므로 `rateGroup`이 `progressive`가 된다(PR#1020 `ff8d8232` ·
 * `legal-codes/surcharge-transition.ts:41` · 기획재정부 재산세제과-1422 ·
 * 서울행정법원 2024구단72950). 세율군으로는 정확하지만 배지만 보면 「비사업용 판정이
 * 안 됐다」로 읽히므로 `nblSurchargeExcluded` 보조 배지로 배제 사유를 함께 노출한다.
 * (자산 자체는 비사업용 토지이고 장특공제는 표1이 유지된다.)
 */

import { aggregateAcqModes, allEstimated } from "@/components/calc/results/transfer/split-acq-text";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { Badge } from "@/components/ui/badge";
import { expandToggleClass, expandToggleLabel } from "./shared/ExpandToggleButton";
import { cn } from "@/lib/utils";
import { withLthdPartSteps } from "@/components/calc/results/transfer/lthd-split-display";
import { assetTaxableGain, effectiveGrossGain } from "@/components/calc/results/transfer/exempt-gross-gain";
import type { PerPropertyBreakdown, RateGroup } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { FilingFormTable } from "@/components/calc/results/transfer/FilingFormTable";
import type { FilingFormTableProps } from "@/components/calc/results/transfer/FilingFormTable";
import { ReductionDetailCards } from "@/components/calc/results/transfer/ReductionDetailCards";
import { getRefDeterminedTax } from "@/components/calc/results/MultiTransferTaxSummaryCard";
import { reductionOverRefTaxNote } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { ValuationDetailCards } from "@/components/calc/results/transfer/ValuationDetailCards";
import { multiPieceFilingProps } from "@/components/calc/results/transfer/multi-piece-filing-props";
import { MultiRedevelopmentDetail } from "@/components/calc/results/transfer/MultiRedevelopmentDetail";
import { multiGainFormula, multiGainStep, multiProrationStep } from "@/components/calc/results/transfer/multi-gain-formula";
import { ParcelDisclosureList } from "@/components/calc/results/transfer/ParcelDisclosure";
import { BurdenedGiftDetailCard } from "@/components/calc/results/transfer/BurdenedGiftDetailCard";
import { isSaleSplitActual } from "@/components/calc/results/transfer/sale-split-unentered-notice";
import { isPhdApartment } from "@/components/calc/results/transfer/phd-housing-term";
import { nblExclusionBadgeText } from "@/components/calc/results/transfer/nbl-surcharge-exclusion-label";
import { bgOwnedPartOfResult } from "@/lib/calc/bg-owner-split-result";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { splitSurchargeBaseRate } from "@/components/calc/results/transfer/comparative-tax-display";
import { localIncomeTaxDetailEcho, localIncomeTaxOf, resolveLocalIncomeTax } from "@/lib/tax-engine/transfer-local-income-tax";
import { rhPartialBasis } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { filingNontaxableIncomeOf } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { filingTaxableGainOf } from "@/components/calc/results/transfer/DetailedStatementRhPartialFormulas";
import { findStepByLabel } from "@/components/calc/results/transfer/DetailedStatementLeaf";
import { findTransferStep } from "@/lib/tax-engine/transfer-step-key";
import { LTHD_NAMED_KEYS } from "@/lib/tax-engine/transfer-step-key";
import { nontaxableIncomeLabel } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/display-labels";
import { reductionEligibleIncome } from "@/components/calc/results/transfer/reduction-eligible-income";
import { reductionPartWiseOf } from "@/lib/tax-engine/reduction-part-wise";
import { reductionTypeLabelOf } from "@/lib/tax-engine/transfer-reduction-type-labels";
import type { RentalHousingExceptionResult } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/types";
import { Article89ExceptionBasisLine } from "@/components/calc/results/shared/Article89ExceptionBasisLine";
import { LandExclusionExemptBasisCard } from "@/components/calc/results/shared/LandExclusionExemptBasisCard";
import { nblCarryoverDeemedBeforeGift } from "@/lib/calc/nbl-carryover-deemed-before-gift";
import { SelfRebuildBasisNote } from "@/components/calc/results/shared/SelfRebuildBasisNote";


/**
 * PerPropertyBreakdown → TransferTaxResult 형태로 어댑팅 (FilingFormTable 호환).
 * 다건 합산 결과의 자산별 값을 신고서 양식 표 형식으로 표시하기 위함.
 * mixed-use·split detail은 다건 컨텍스트에서 사용되지 않으므로 undefined.
 */
export function breakdownToFilingResult(b: PerPropertyBreakdown): TransferTaxResult {
  const totalPenalty = b.penaltyTax + b.filingDelayedPenaltyTax;
  /**
   * 🔴 종전에는 `b.refDeterminedTax`를 **가드 없이** 읽었다. 결과는 IndexedDB에 저장·복원되므로
   *   그 필드가 없던 시절의 이력을 불러오면 `undefined`가 그대로 흘러 자산별 신고서의
   *   「총결정세액」·「지방소득세 산출세액」·「지방세 결정세액」이 **`NaN`으로 렌더**됐다
   *   (`fmtCell`은 null·undefined·""·0만 거르고 NaN은 `formatKRW`로 넘긴다).
   *   같은 파일의 `resolveRefCalculatedTax`(:70-87)와 아코디언 본문(:136-139), 형제
   *   `MultiTransferTaxSummaryCard.getRefDeterminedTax`는 모두 가드를 갖고 있었다 —
   *   이 한 곳만 우회하고 있었다. 형제의 leaf를 그대로 재사용한다 (결과탭 코드리뷰 #104).
   */
  const determinedTax = getRefDeterminedTax(b);
  /**
   * 지방소득세에 더해지는 가산세는 **§114조의2분(`b.penaltyTax`)만**이다 — 그 근거는
   * 지방세법 §103의9②(환산·감정취득가액 × 0.5%)이고, 국기법 §47의2~§47의4
   * 신고불성실·납부지연분(`b.filingDelayedPenaltyTax`)은 §103의2 3호 열거에 없어 대상이 아니다.
   * 종전에는 `totalPenalty`를 넣어 자산별 지방세가 같은 화면의 합계 카드와 어긋났다.
   * 축 설명: `transfer/local-income-tax-display.ts`.
   */
  // 엔진(`transfer-tax-finalize.ts` STEP 10 · 집계 M-10)과 같은 단일 소스 — §103의9② 가산분은 따로 절사한다.
  const local =
    b.refLocalBasisTax === undefined
      ? { localIncomeTax: localIncomeTaxOf(determinedTax, [b.penaltyTax]), basisDelta: 0 }
      : resolveLocalIncomeTax({
          localBasisTax: b.refLocalBasisTax, determinedTax, reductionAmount: b.reductionAggregated, section114_2Penalties: [b.penaltyTax],
          localReducible: b.refLocalReducible ?? b.reductionAggregated,
        });
  const localIncomeTax = local.localIncomeTax;
  /**
   * §155⑳ 부분과세 자산(`rhPartialBasis` — 합산 신고서 자산 열과 같은 판정)은 단건 신고서 규약으로 적는다(R-c06-04 · 사용자 결정 2026-11-22 a) —
   * 단건 `buildRows`의 `isRH` 분기를 태운다: 비과세 양도차익 0 · 과세대상 = 전체 양도차익 · 양도소득금액 = 전체 양도차익 − 장특 ·
   * 비과세 양도소득금액 = `filingNontaxableIncomeOf`. 그 분기에서 `taxableGain`은 단건 엔진처럼 **과세대상 양도소득금액**(= `income`)이다.
   * 분기가 읽는 특례 결과 필드는 `applied`·`scenarioId`뿐이다(`appliedTable` 없음 = 종전 장특 분해 · 파트 열은 `splitDetail`이 없어 타지 않는다).
   */
  const rhBasis = rhPartialBasis(b);
  return {
    isExempt: b.isExempt,
    exemptReason: b.exemptReason,
    transferGain: b.transferGain,
    /**
     * 🔴 종전에는 이 셋을 하나도 싣지 않았다. 자산별 신고서(`buildRows`)는 비과세 자산의
     *   양도차익·취득가액을 `exemptGrossGain` echo로 역산하는데 그 값이 없으니
     *   **양도차익이 통째로 0**이 되고 취득가액이 양도가액으로 왜곡됐다 —
     *   같은 화면의 합계 신고서와 다른 숫자가 나왔다(결과탭 코드리뷰 #012·#020).
     *   엔진은 이미 실어 보내고 있었다(`transfer-tax-aggregate.ts:559-560·581`).
     */
    exemptGrossGain: b.exemptGrossGain,
    expenses: b.necessaryExpense,
    capitalExpenditureForDisplay: b.capitalExpenditureForDisplay,
    /**
     * 자본적지출이 취득가액 칸에 얹히는 **예외 축**(§97②2호 단서 swap · 이월과세 시나리오 A)의 판정 입력.
     * 단건 `buildRows`의 `capExInAcquisitionColumnOfResult`가 읽는다 — 없으면 이 두 축의 자산별 신고서가
     * 합산 서식(자산 열)과 **다른 칸**에 자본적지출을 싣는다. 표시 전용 echo다(세액 불변).
     */
    depreciationAmount: b.depreciationAmount,
    swapApplied: b.filingDisplay?.swapApplied,
    carryoverTaxationDetail: b.carryoverTaxationDetail,
    // 부담부증여 §159 echo — 자산별 신고서 머리의 「§159 채무비율 안분」 배지가 단건과 같게 읽는다(트랙 BG · 표시 전용).
    transferBurdenedGiftBreakdown: b.transferBurdenedGiftBreakdown,
    /*
     * 🔴 종전에는 `Math.max(0, b.transferGain)` — 12억 초과 고가주택에서 **안분 전** 값이라
     *   과세대상·양도소득금액이 부풀었다(#019). 같은 화면의 합산 서식은 정확히 역산하고
     *   있었으므로 두 표가 어긋났다. 이제 같은 leaf를 부른다.
     */
    taxableGain: rhBasis ? b.income : assetTaxableGain(b),
    ...(rhBasis
      ? {
          rentalHousingExceptionDetail: { applied: true, scenarioId: b.rentalHousingScenarioId } as RentalHousingExceptionResult,
          nontaxableGainAmount: filingNontaxableIncomeOf(b),
        }
      : {}),
    // 자산 echo(`splitDetail`·`filingDisplay`)에서 파생 — 종전 상수 `false`는 환산 자산도 실가로 읽혔다(G-4).
    // `estimatedBase`는 싣지 않으므로 신고서 환산 분기(`estimatedDisplay`)는 종전과 같이 비활성이다.
    usedEstimatedAcquisition: allEstimated(aggregateAcqModes([b], undefined)),
    longTermHoldingDeduction: b.longTermHoldingDeduction,
    longTermHoldingRate: 0,
    lthdStartDate: new Date(0), // multi 결과 변환 mock: 표시용, 실값 미사용
    basicDeduction: b.allocatedBasicDeduction,
    taxBase: b.taxBaseShare,
    appliedRate: b.appliedRate,
    /**
     * 신고서 ③ 세율구분 코드 입력 — 엔진이 정한 호와 표지(자산 echo)를 그대로 싣는다(계획서 multi-filing-rate-code-blank 트랙 A).
     * 종전에는 하나도 싣지 않아 단건 빌더(`buildRows` → `resolveFilingRateCode`)가 `rateClause` 없음으로 빈칸을 냈다 —
     * 같은 화면의 합산 신고서 자산 열(`FilingFormTableAggregateHelpers`)은 같은 echo로 코드를 적고 있었다.
     * 「입주권·분양권 산입 세대」는 자산 echo가 단건 결과에 `surchargeHouseholdHasCountedRight`를 부른 값이라 산입 수 1로 옮긴다(같은 술어).
     */
    rateClause: b.rateClause,
    specialRateBasis: b.specialRateBasis,
    nonBusinessLandShortTerm: b.nonBusinessLandShortTerm,
    surchargeShortTermClause: b.surchargeShortTermClause,
    surchargeReliefRate: b.surchargeReliefRate,
    surchargeCountedRightCount: b.surchargeHouseholdHasCountedRight ? 1 : undefined,
    nblSurchargeExcluded: b.nblSurchargeExcluded,
    nblSurchargeExcludedBy: b.nblSurchargeExcludedBy,
    // 파트별 세율(§104⑤) 자산의 파트 호 — 한 열 규칙으로 ③을 적는다(`FilingFormSplitRateCode.ts` · 트랙 B).
    splitPartRateClauses: b.splitPartRateClauses,
    progressiveDeduction: b.progressiveDeduction,
    calculatedTax: b.refCalculatedTax,
    isSurchargeSuspended: false,
    reductionAmount: b.reductionAggregated,
    reductionType: b.reductionType,
    reducibleIncome: b.reducibleIncome,
    // 영 §167의2② 반영 후 B — 자산별 신고서 ⑲가 합계 카드와 같은 수를 보이게(Q-3).
    // §155⑳ 부분과세 자산은 ⑲를 합산 신고서 자산 열과 같은 함수·인자(`income` 기준 · `FilingFormTableAggregateHelpers`)로 미리 정해 넘긴다.
    //   단건 `isRH` 분기도 이제 과세대상 양도소득금액(= 위 `taxableGain` = `income`)을 쓰므로 §77·§77의3은 미리 정하지 않아도 같은 값이다.
    eligibleIncomeAfterLoss: rhBasis
      ? reductionEligibleIncome(b.reductionType, b.income, b.reducibleIncome ?? 0, b.replacementLandDetail?.eligibleTransferIncome, b.eligibleIncomeAfterLoss, reductionPartWiseOf(b.reductionType, b)?.eligibleIncome)
      : b.eligibleIncomeAfterLoss,
    // 일부만 감면대상인 자산의 echo — 자산별 신고서 ⑲가 감면대상 파트·필지 소득만 싣게(R-c11-01). 표시 전용(세액 불변).
    publicExpropriationDetail: b.publicExpropriationDetail,
    replacementLandDetail: b.replacementLandDetail,
    gbDesignatedLandDetail: b.gbDesignatedLandDetail,
    /**
     * 🔴 종전에는 이 필드를 싣지 않았다. 신고서 ⑲ 「세액감면대상금액」은
     *   `reductionEligibleIncome(reductionTypeApplied, …)`으로 갈리는데(§77·§77의3은
     *   양도소득금액 전액 — 단 §77 5B는 `partWise.eligibleIncome` / §77의2는 대토분 echo / 그 외는 `reducibleIncome`),
     *   식별자가 없으면 **default 분기**로 떨어져 `reducibleIncome`이 실린다.
     *   §77 계열의 `reducibleIncome`은 **감면율이 이미 곱해진 값**이라 ⑲에 쓰면 안 된다
     *   (`reduction-eligible-income.ts` 주석이 명시). 실측(공익수용 9억): ⑲가
     *   420,000,000이어야 하는데 **63,000,000**이 실렸다 (결과탭 코드리뷰 #080).
     *   엔진은 이미 실어 보내고 있었다 — `transfer-tax-aggregate.ts:520·598`의
     *   `reductionType`이 곧 단건의 `reductionTypeApplied`다.
     */
    reductionTypeApplied: b.reductionType,
    /**
     * 🔴 종전에는 이 필드가 없어 `hasRedev`(:하단)가 **항상 false**였다 — 재개발 자산의
     *   §166 분할 열이 자산별 신고서에서 영영 렌더되지 않는 dead branch였다 (#080 ③).
     */
    redevelopmentDetail: b.redevelopmentDetail,
    determinedTax,
    penaltyTax: totalPenalty,
    penaltyBase: b.penaltyBase ?? 0,
    // 일체 주택 본인 신축 §114조의2(건물분) echo — 자산별 신고서 각주가 읽는다(Q-12 PR-3). 없으면 undefined.
    selfBuiltHousingPenalty: b.selfBuiltHousingPenalty,
    // `penaltyTax` 슬롯에 국기법분이 섞여 있으므로 지방소득세 산식용 §114조의2분을 따로 싣는다.
    localTaxPenalty: b.penaltyTax,
    // 농특세는 「감면 전 산출세액 − 감면 후 산출세액」의 20%라 **자산별로 나뉘지 않는다**
    // (집계 엔진도 합산-only로 낸다). 자산 열에 값을 만들어 넣으면 합계와 어긋난다.
    ruralSurtax: 0,
    localIncomeTax,
    ...localIncomeTaxDetailEcho(local),
    totalTax: determinedTax + totalPenalty + localIncomeTax,
    steps: withLthdPartSteps(b),
    ...(b.lthdName ? { lthdName: b.lthdName } : {}),
    ...(b.lthdAppliedTable ? { lthdAppliedTable: b.lthdAppliedTable } : {}),
  };
}

/**
 * 건별 신고서(단일 열)가 쓸 **양도가액 override**.
 *
 * 소유자 분리(토지만·건물만) 자산은 신고 단위 양도가액이 **소유 파트의 합**(`breakdown.transferPrice`)이다. 어댑터
 * (`breakdownToFilingResult`)가 `splitDetail`을 싣지 않아 표가 폼의 일괄 총액으로 취득가액을 역산하면
 * (양도가 − 양도차익 − 필요경비) 비소유 파트분이 취득가액에 섞인다(land_only 실측: 취득 425,000,000 · 정답 200,000,000).
 * 그 외 자산은 `undefined` — 종전처럼 폼 값과 지분 안분(`ownRatio`)을 그대로 쓴다.
 */
export function filingTransferPriceOverride(b: PerPropertyBreakdown): number | undefined {
  return b.splitDetail && b.splitDetail.selfOwns !== "both" ? b.transferPrice : undefined;
}

/**
 * 자산별 산출세액(참고) — 엔진이 다건 컨텍스트로 미리 계산한 `refCalculatedTax`.
 *
 * 🔴 **가드가 있어야 하는 이유**: 결과는 IndexedDB에 저장·복원된다. 옛 저장 결과·HMR 부분
 * 적용 등으로 이 필드가 없는 breakdown이 도달할 수 있고, 그대로 `.toLocaleString("ko-KR")`을 부르면
 * `TypeError`로 결과 페이지 전체가 죽는다. 없으면 「과세표준 기여분 × 세율 − 누진공제」으로
 * 인라인 재계산한다(NaN 차단).
 *
 * 아코디언(`PropertyBreakdownAccordion`)과 감면 재계산 표(`MultiTransferTaxResultView`)가
 * **같은 값**을 보여야 하므로 단일 소스로 둔다.
 */
/**
 * 다건 자산별 신고서 양식 표의 props — 재개발 메타는 `property.form.assets[0]`에서 도출한다.
 * 상세명세서 「신고서 항목 주석」이 같은 props로 자산별 표의 주석을 모은다(`MultiTransferTaxResultView`).
 */
export function perPropertyFilingProps(breakdown: PerPropertyBreakdown, property?: PropertyItem, aggregated?: AggregateTransferResult): FilingFormTableProps {
  const filingResult = breakdownToFilingResult(breakdown);
  const assetForm = property?.form?.assets?.[0];
  return {
    result: filingResult,
    formData: property?.form,
    transferPriceOverride: filingTransferPriceOverride(breakdown),
    ...multiPieceFilingProps(breakdown, property?.form, aggregated),
    ...(filingResult.redevelopmentDetail
      ? {
          redevSubject: (assetForm?.redevSubject || (assetForm?.assetKind === "right_to_move_in" ? "right" : "apt")) as "right" | "apt",
          redevSettlementDirection: (assetForm?.redevSettlementDirection || "pay") as "pay" | "receive",
        }
      : {}),
  };
}

export function resolveRefCalculatedTax(b: PerPropertyBreakdown): number {
  if (typeof b.refCalculatedTax === "number") return b.refCalculatedTax;
  if (b.isExempt) return 0;
  /**
   * 🔴 **`surchargeRate`를 더하지 않는다** (2026-09-06 · UI 리뷰 `surcharge-rate-double-count`).
   * `appliedRate`가 이미 중과 포함 실효세율이다(`types/transfer-aggregate.types.ts:191`).
   * 여기는 **fallback 계산**이라 더하면 라벨이 아니라 **금액 자체가** 틀린다 —
   * 비사업용 토지에서 55% 대신 65%로 산출됐다.
   * 곱은 엔진 정상 경로와 같은 `applyRate` — double 곱 floor는 경계 아래로 1원 떨어진다(R-c05-02 형제).
   */
  return Math.max(
    0,
    applyRate(b.taxBaseShare ?? 0, b.appliedRate ?? 0) - (b.progressiveDeduction ?? 0),
  );
}

export function formatKRW(amount: number): string {
  if (amount === 0) return "0";
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("ko-KR");
  return amount < 0 ? `-${formatted}` : formatted;
}

/**
 * 건별 「기본공제 배분액」 산식 — 엔진 「기본공제」 STEP 산식을 그대로 쓴다(R-c01-09).
 * 배분 축 3종(양도일 순 §103②·첫 번째 자산·세율 높은 파트)이 모두 **순차 공제**라 「소득금액 비율안분」 고정 문구는 틀렸다.
 * STEP이 없는 옛 저장 결과는 undefined — 산식을 적지 않는다.
 */
export function basicDeductionStepFormula(result: Pick<AggregateTransferResult, "steps">): string | undefined {
  return findTransferStep(result.steps, "basic_deduction")?.formula;
}

export const RATE_GROUP_LABELS: Record<RateGroup, string> = {
  progressive: "일반 누진",
  short_term: "단기보유",
  multi_house_surcharge: "다주택 중과",
  non_business_land: "비사업용 토지",
  unregistered: "미등기",
};

export const RATE_GROUP_COLORS: Record<RateGroup, string> = {
  progressive: "bg-blue-100 text-blue-800",
  short_term: "bg-orange-100 text-orange-800",
  multi_house_surcharge: "bg-red-100 text-red-800",
  non_business_land: "bg-purple-100 text-purple-800",
  unregistered: "bg-gray-100 text-gray-800",
};

// ─── 건별 breakdown 아코디언 ─────────────────────────────────

export function PropertyBreakdownAccordion({
  breakdown,
  property,
  aggregated,
  hideRefTax = false,
  basicDeductionFormula,
}: {
  breakdown: PerPropertyBreakdown;
  property?: PropertyItem;
  /** 합산 결과 — 폼 1건이 여러 행으로 나뉜 조각의 건별 신고서가 형제 행·이월과세 취득일을 읽는다(`multi-piece-filing-props.ts`). */
  aggregated?: AggregateTransferResult;
  /** 「기본공제 배분액」 산식 — 호출부가 `basicDeductionStepFormula(result)`로 넘긴다(엔진 배분 축 그대로). */
  basicDeductionFormula?: string;
  /**
   * «산출세액 (참고)»·«결정세액 (참고)» 행을 숨긴다 — 일반건물이 쪼갠 계산 파트(토지·건물) 카드용.
   * 파트별 참고 세액은 합이 합계와 맞지 않아 신고서 건별 열·PDF와 같이 싣지 않는다(`transfer/gb-part-card.ts`).
   * «감면세액»은 파트 배분 감면의 합이 합산 감면과 같아 그대로 둔다. 호출부(`MultiGbAssetGroup`)가 그룹 단위로 정한다.
   */
  hideRefTax?: boolean;
}) {
  const [open, setOpen] = useState(false);

  // 단건 엔진 steps에서 항목별 formula 조회
  const getStep = (labelKeyword: string) =>
    breakdown.steps.find((s) => s.label.includes(labelKeyword));

  const gainStep = multiGainStep(breakdown.steps);
  const lthdStep = findTransferStep(breakdown.steps, LTHD_NAMED_KEYS);
  const reductionStep = getStep("감면세액");
  /**
   * 🔑 고가주택 안분 후 과세대상 양도차익 (OH-62) — `grossGain`은 **안분 전** 전체 차익이고
   *    `income`은 안분 후 차익에서 장특공제를 뺀 값이다. 그 사이 행이 없으면 「양도소득금액 =
   *    양도차익 − 장특공제」 산식이 화면에서 성립하지 않는다. 역산은 신고서 어댑터와 같은 leaf다(#019).
   *    기준금액은 엔진 STEP 라벨(`과세 양도차익 (9억 초과분)` 등)을 그대로 쓴다 — 12억 리터럴 금지.
   *    §155⑳ 부분과세 자산(`rhPartialBasis`)은 아래 자산별 신고서·PDF 자산별 표와 같은 단건 규약이다(R-c06-04) — 과세대상 = 전체 양도차익이라
   *    이 행이 없고, 양도소득금액은 비과세 양도소득금액 차감 전(`income` + 그 몫)이며 그 몫은 아래 「비과세 양도소득금액」 행에서 뺀다.
   */
  // 재개발·재건축의 `transferGain`은 이미 안분 후 값이라(15억 1주택: 200,000,000 ↔ 전체 1,000,000,000) 신고서와 같은 leaf로 전체 차익을 읽는다.
  const grossGain = effectiveGrossGain(breakdown);
  const taxableGain = filingTaxableGainOf(breakdown);
  const nontaxableIncome = filingNontaxableIncomeOf(breakdown);
  const nontaxableStep = nontaxableIncome > 0 ? findStepByLabel(breakdown.steps, "비과세 양도소득금액") : undefined;
  const hasProration = !breakdown.isExempt && taxableGain !== grossGain;
  const prorationStep = multiProrationStep(breakdown.steps, taxableGain);
  const incomeBase = hasProration ? taxableGain : grossGain;

  // 자산별 산출세액·결정세액(참고) — 엔진이 다건 컨텍스트로 미리 계산한 값 사용.
  // 자산이 1건일 때 합산 산출세액과 일치. §104⑤2호를 채택한 신고에서 누진 세율을 쓰는 군에 같은 군 자산이 2건 이상이면 자산별 합 ≠ 합산 산출세액이라 "(참고)" 표기(1호를 채택한 신고는 1호 산출세액의 몫이라 합이 같다).
  // 옛 데이터·HMR 부분 적용 등 누락 시 fallback은 `resolveRefCalculatedTax`가 담당(단일 소스).
  // 🔴 중과는 `appliedRate`에 이미 들어 있다 — 더하면 이중 계상이다(위 `resolveRefCalculatedTax` 주석).
  const effectiveRate = breakdown.appliedRate ?? 0;
  const refCalculatedTax = resolveRefCalculatedTax(breakdown);
  const splitBaseRate = splitSurchargeBaseRate(breakdown.taxBaseShare, effectiveRate, breakdown.surchargeRate, breakdown.progressiveDeduction, refCalculatedTax);
  const refDeterminedTax =
    typeof breakdown.refDeterminedTax === "number"
      ? breakdown.refDeterminedTax
      : Math.max(0, refCalculatedTax - (breakdown.reductionAggregated ?? breakdown.reductionAmount ?? 0));

  return (
    <Card>
      <div
        className="flex items-center justify-between p-4 cursor-pointer"
        onClick={() => setOpen((o) => !o)}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-medium">{breakdown.propertyLabel}</span>
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-micro font-medium",
              RATE_GROUP_COLORS[breakdown.rateGroup],
            )}
          >
            {RATE_GROUP_LABELS[breakdown.rateGroup]}
          </span>
          {/*
            부칙 §9270호 §14①(2009.3.16~2012.12.31 취득) 중과배제 — 보조 배지.
            이 경우 세율 그룹은 「일반 누진」이 맞지만(중과세율 배제 → §104①1호 기본세율.
            `legal-codes/surcharge-transition.ts:41` · 기획재정부 재산세제과-1422 ·
            서울행정법원 2024구단72950), 자산 자체는 여전히 비사업용 토지다
            (장특공제는 표1이 유지된다). 배지만 보면 「비사업용 판정이 안 됐다」로
            읽히므로 배제 사유를 함께 노출한다.
          */}
          {breakdown.nblSurchargeExcluded && (
            <Badge variant="secondary" className="text-xs">
              {nblExclusionBadgeText(breakdown.nblSurchargeExcludedBy)}
            </Badge>
          )}
          {breakdown.isExempt && (
            <Badge variant="secondary" className="text-xs">
              비과세
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm font-medium font-mono tabular-nums whitespace-nowrap">
            {breakdown.isExempt ? "0" : formatKRW(breakdown.taxBaseShare)}
          </span>
          <span className={expandToggleClass("slate")}>{expandToggleLabel(open)}</span>
        </div>
      </div>

      {/*
        인쇄 펼침은 **CSS-only**가 저장소 표준이다(skill `print-only-css-toggle`).
        종전에는 조건부 언마운트(접히면 DOM에서 제거)라, 접힌 채로 인쇄하면 이 안의
        자산별 신고서 양식·감면 상세·평가 상세가 **통째로 빠졌다** — 기본값이 접힘이라
        아무것도 누르지 않고 인쇄하면 항상 그랬다.
        토글 버튼은 `expandToggleClass`가 이미 `print:hidden`을 포함한다.
      */}
      <CardContent className={cn("pt-0 border-t", open ? "block" : "hidden print:block")}>
          {breakdown.isExempt ? (
            <div className="py-4 text-sm text-muted-foreground text-center">
              <p>{breakdown.exemptReason ?? "비과세 대상"}</p>
              {/* §89② 예외(§156의2·§156의3) 근거 — 사유 문구는 본체 특례만 말한다(단건 결과와 같은 줄). */}
              <Article89ExceptionBasisLine applied={breakdown.article89ExceptionApplied} className="mt-1" />
              <SelfRebuildBasisNote steps={breakdown.steps} className="py-2.5 text-left" />
            </div>
          ) : (
            <div className="py-3 space-y-0 text-sm divide-y divide-border/50">
              <SelfRebuildBasisNote steps={breakdown.steps} className="py-2.5 text-left" />

              {/* 양도차익 */}
              <DetailRow
                label="양도차익"
                formula={multiGainFormula(breakdown, gainStep?.formula)}
                legalBasis={gainStep?.legalBasis}
                value={grossGain}
              />

              {/* 과세대상 양도차익 — 고가주택 안분 후 (OH-62) */}
              {hasProration && (
                <DetailRow
                  label={prorationStep?.label ?? "과세대상 양도차익 (비과세분 제외 후)"}
                  formula={prorationStep?.formula}
                  legalBasis={prorationStep?.legalBasis}
                  value={taxableGain}
                />
              )}

              {/* 부수토지 비과세 제외(G-2·G-3) 자산은 비과세 사유 카드(§89② 근거 줄 포함) · 그 밖은 §89② 예외(§156의2·§156의3) 근거 줄만 —
                  고가주택 부분 비과세·차손 자산(전액 비과세는 위 분기 · 단건 PartialExemptBasisCard와 같은 줄) */}
              {breakdown.housingLandExemptExclusion ? (
                <div className="py-2">
                  <LandExclusionExemptBasisCard result={breakdown} />
                </div>
              ) : (
                <Article89ExceptionBasisLine applied={breakdown.article89ExceptionApplied} className="py-2 text-xs text-emerald-700 dark:text-emerald-400" />
              )}

              {/* 장기보유특별공제 */}
              {breakdown.longTermHoldingDeduction > 0 && (
                <DetailRow
                  label={breakdown.lthdName ?? "장기보유특별공제"}
                  formula={lthdStep?.formula}
                  legalBasis={lthdStep?.legalBasis}
                  value={-breakdown.longTermHoldingDeduction}
                />
              )}

              {/* 양도소득금액 */}
              <DetailRow
                label="양도소득금액"
                formula={
                  breakdown.longTermHoldingDeduction > 0
                    ? `${formatKRW(incomeBase)} - ${formatKRW(breakdown.longTermHoldingDeduction)}`
                    : undefined
                }
                value={breakdown.income + nontaxableIncome}
              />

              {/* 차손 통산 */}
              {breakdown.lossOffsetFromSameGroup > 0 && (
                <DetailRow
                  label="차손 통산 (동일그룹)"
                  formula="같은 세율군 내 손익 통산 (소득세법 §102②)"
                  value={-breakdown.lossOffsetFromSameGroup}
                />
              )}
              {breakdown.lossOffsetFromOtherGroup > 0 && (
                <DetailRow
                  label="차손 통산 (타군안분)"
                  formula="타 세율군 잔여 차손 비율안분 (시행령 §167의2)"
                  value={-breakdown.lossOffsetFromOtherGroup}
                />
              )}

              {/* 비과세 양도소득금액 — §155⑳ 부분과세 자산만(단건 규약 · PDF 자산별 표와 같은 순서 · R-c06-04) */}
              {nontaxableIncome > 0 && (
                <DetailRow
                  label={nontaxableIncomeLabel(breakdown.rentalHousingScenarioId)}
                  formula={nontaxableStep?.formula}
                  legalBasis={nontaxableStep?.legalBasis}
                  value={-nontaxableIncome}
                />
              )}

              {/* 통산 후 소득금액 */}
              {(breakdown.lossOffsetFromSameGroup > 0 || breakdown.lossOffsetFromOtherGroup > 0) && (
                <DetailRow
                  label="통산 후 소득금액"
                  value={breakdown.incomeAfterOffset}
                />
              )}

              {/* 기본공제 배분액 */}
              {breakdown.allocatedBasicDeduction > 0 && (
                <DetailRow
                  label="기본공제 배분액"
                  formula={basicDeductionFormula}
                  value={-breakdown.allocatedBasicDeduction}
                />
              )}

              {/* 과세표준 기여분 — 다건 컨텍스트 수식 직접 생성 */}
              <DetailRow
                label="과세표준 기여분"
                formula={
                  breakdown.allocatedBasicDeduction > 0
                    ? `통산후 소득 ${formatKRW(breakdown.incomeAfterOffset)} - 기본공제 배분 ${formatKRW(breakdown.allocatedBasicDeduction)}`
                    : `통산후 소득 ${formatKRW(breakdown.incomeAfterOffset)}`
                }
                legalBasis="소득세법 §92"
                value={breakdown.taxBaseShare}
                highlight
              />

              {/* 산출세액 참고 — 자산별 과세표준 기여분 × 자산 세율 - 누진 차감.
                  단, 토지·건물 분리취득이나 한 필지 중 일부만 비사업용인 자산은 **파트별**로
                  세율이 갈리므로(§104⑤) 그 자산의 파트 내역을 그대로 싣는다. 그 경우
                  「기여분 × 세율」 산식은 성립하지 않는다(계획서 §4.12). */}
              {!hideRefTax && !breakdown.isExempt && breakdown.taxBaseShare > 0 && (
                <DetailRow
                  label="산출세액 (참고)"
                  formula={
                    breakdown.refCalculatedTaxNote ??
                    (splitBaseRate !== undefined
                      ? `(과세표준 기여분 ${formatKRW(breakdown.taxBaseShare)} × 기본세율 ${(splitBaseRate * 100).toFixed(0)}% − 누진공제 ${formatKRW(breakdown.progressiveDeduction)}) + 과세표준 기여분 ${formatKRW(breakdown.taxBaseShare)} × 중과 가산 ${((breakdown.surchargeRate ?? 0) * 100).toFixed(0)}%`
                      : breakdown.progressiveDeduction > 0
                      ? `과세표준 기여분 ${formatKRW(breakdown.taxBaseShare)} × 세율 ${(effectiveRate * 100).toFixed(0)}%${breakdown.surchargeRate ? ` (중과 ${(breakdown.surchargeRate * 100).toFixed(0)}%p 포함)` : ""} − 누진공제 ${formatKRW(breakdown.progressiveDeduction)}`
                      : `과세표준 기여분 ${formatKRW(breakdown.taxBaseShare)} × 세율 ${(effectiveRate * 100).toFixed(0)}%`)
                  }
                  legalBasis="소득세법 §104"
                  value={refCalculatedTax}
                  muted
                />
              )}

              {/* 감면세액 */}
              {breakdown.reductionAggregated > 0 && (
                <DetailRow
                  label="감면세액"
                  // 단건 엔진 단계 문구의 금액은 기본공제 전 소득 기준이라 재계산 표의 「건별 단독감면」과 다르다 — 값(배분액)과 다르면 금액 없이 유형과 배분액만 적는다.
                  formula={
                    breakdown.reductionAggregated !== breakdown.reductionAmount
                      ? `${breakdown.reductionType ? reductionTypeLabelOf(breakdown.reductionType) : "감면"} — 합산 재계산 후 배분 ${formatKRW(breakdown.reductionAggregated)}`
                      : reductionStep?.formula
                  }
                  legalBasis={reductionStep?.legalBasis}
                  value={-breakdown.reductionAggregated}
                />
              )}

              {/* 결정세액 참고 — 산출세액(참고) - 감면세액으로 직접 재계산 */}
              {!hideRefTax && !breakdown.isExempt && breakdown.taxBaseShare > 0 && (
                <DetailRow
                  label="결정세액 (참고)"
                  formula={
                    reductionOverRefTaxNote(refCalculatedTax, breakdown.reductionAggregated, breakdown.reductionAmount) ??
                    (breakdown.reductionAggregated > 0
                      ? `산출세액 ${formatKRW(refCalculatedTax)} - 감면 ${formatKRW(breakdown.reductionAggregated)}`
                      : `산출세액 ${formatKRW(refCalculatedTax)}`)
                  }
                  legalBasis="소득세법 §92③2호"
                  value={refDeterminedTax}
                  muted
                />
              )}

              {/* 가산세 — 자산별 §114조의2 환산가액적용가산세 */}
              {breakdown.penaltyTax > 0 && (
                <DetailRow
                  label="환산가액적용가산세"
                  legalBasis="소득세법 §114조의2"
                  value={breakdown.penaltyTax}
                />
              )}

              {/* 가산세 — 자산별 신고불성실/납부지연 */}
              {breakdown.filingDelayedPenaltyTax > 0 && (
                <DetailRow
                  label="신고불성실·납부지연 가산세"
                  /* §47의5는 「원천징수 등 납부지연가산세」라 거주자의 양도소득세 자진신고에
                     적용되지 않는다. 같은 신고를 단건 신고서 표는 §47의2~§47의4로 설명한다(#030). */
                  legalBasis="국세기본법 §47의2~§47의4"
                  value={breakdown.filingDelayedPenaltyTax}
                />
              )}
            </div>
          )}

          {/*
            감면·평가·판정 산출근거 — 단건·일괄과 **같은 공용 컴포넌트**를 재사용한다.

            종전에는 §77·§77의2·§77의3 3종만 인라인 렌더해, 엔진이 `pickReductionDetails`·
            `pickValuationDetails`(`transfer-tax-aggregate.ts`)로 자산별 breakdown에 실어 보낸
            나머지 산출근거(비사업용 토지 정밀판정·다주택 중과 상세·§69 자경농지·§155⑳ 등)가
            화면에서 버려졌다. 세액에는 영향이 없는 표시 갭이었다.

            ⚠️ **다건 전용 렌더러를 새로 만들지 않는다** — 소스 동기화 가드
            (`__tests__/api/transfer.route.bundled-swallows-special.test.ts`)가 공용 컴포넌트
            파일만 검사하므로, 별도 목록을 두면 같은 침묵 누락이 재발한다.

            `aggregatedContext`는 §77 계열 카드에서 ⑤ 감면세액·capping을 숨긴다 —
            다건의 최종 감면세액은 조특법 §133 합산 재계산 카드가 낸다.
            금액 prop은 자산별 **참고값**(`refCalculatedTax`·`taxBaseShare`)이다.
          */}
          <ReductionDetailCards
            result={breakdown}
            calculatedTax={refCalculatedTax}
            taxBase={breakdown.taxBaseShare}
            longTermHoldingDeduction={breakdown.longTermHoldingDeduction}
            aggregatedContext
            appliedReductionType={breakdown.reductionType}
            incomeDeductionApplied={breakdown.isExempt ? undefined : breakdown.incomeDeductionReducible}
            // 명부는 건마다 따로다 — 엔진 detail의 행 id(`houseId`)도 그 건의 명부를 가리킨다(#1954 ⑬ 건별 전송).
            houses={property?.form?.houses}
          />
          <ValuationDetailCards
            result={breakdown}
            transferPrice={breakdown.transferPrice}
            transferGain={breakdown.transferGain}
            longTermDeduction={breakdown.longTermHoldingDeduction}
            taxableIncome={breakdown.incomeAfterOffset}
            assetKind={property?.form?.assets?.[0]?.assetKind}
            isExempt={breakdown.isExempt}
            {...(property?.form?.assets?.[0]?.saleSplitExemptionNote
              ? { exemptionNote: property.form.assets[0].saleSplitExemptionNote }
              : {})}
            {...(isSaleSplitActual(property?.form?.assets?.[0]) ? { saleSplitActual: true } : {})}
            phdApartment={isPhdApartment(property?.form?.assets?.[0])}
            nblCarryoverDeemed={nblCarryoverDeemedBeforeGift(property?.form?.assets?.[0])}
            {...(bgOwnedPartOfResult(breakdown) ? { bgOwnerSplit: true } : {})}
            houses={property?.form?.houses}
            transferDate={property?.form?.transferDate}
          />
          <MultiRedevelopmentDetail breakdown={breakdown} property={property} />
          {breakdown.parcelDetails && (
            <div className="mt-3">
              <ParcelDisclosureList parcels={breakdown.parcelDetails} lthdName={breakdown.lthdName} />
            </div>
          )}
          {/* 부담부증여 §159·증여세 명세 — 단건(`SingleDetailCards`)과 같은 카드. 연간 합산은 자산마다 다른 증여라 자산 행에 그린다(트랙 BG · Q-3 a).
              경고 배너는 합산 결과 화면이 한 번 그리므로 넘기지 않는다. */}
          {breakdown.transferBurdenedGiftBreakdown && (
            <div className="mt-3">
              <BurdenedGiftDetailCard
                breakdown={breakdown.transferBurdenedGiftBreakdown}
                propertyType={property?.form?.assets?.[0]?.assetKind}
                ownerPart={bgOwnedPartOfResult(breakdown)}
                redevSuccessorExpense={breakdown.redevelopmentDetail?.successorMemberDetail?.burdenedGiftExpense}
              />
            </div>
          )}

          {/* 신고서 양식 표 — 자산별 (PR-F2: printScoped 버튼 제거, 패널 per-property로 통일) */}
          <div className="mt-2">
            <FilingFormTable {...perPropertyFilingProps(breakdown, property, aggregated)} />
          </div>
      </CardContent>
    </Card>
  );
}

// ─── 상세 행 — 수식 포함 ──────────────────────────────────────

function DetailRow({
  label,
  formula,
  legalBasis,
  value,
  highlight,
  muted,
}: {
  label: string;
  formula?: string;
  legalBasis?: string;
  value: number;
  highlight?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 py-2.5",
        highlight && "font-semibold",
        muted && "opacity-60",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", highlight ? "font-semibold" : "text-muted-foreground")}>
          {label}
        </p>
        {formula && (
          <p className="text-xs text-muted-foreground mt-0.5 break-words"><FormulaText value={formula} /></p>
        )}
        {legalBasis && (
          <p className="text-micro text-muted-foreground mt-0.5">{legalBasis}</p>
        )}
      </div>
      <span
        className={cn(
          "text-sm font-mono tabular-nums whitespace-nowrap shrink-0",
          value < 0 ? "text-red-700 dark:text-red-400" : highlight ? "" : "text-foreground",
        )}
      >
        {formatKRW(value)}
      </span>
    </div>
  );
}
