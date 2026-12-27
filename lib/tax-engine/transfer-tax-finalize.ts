/**
 * 양도소득세 — 산출세액 이후 단계 통합 (Finalize 모듈)
 *
 * STEP 7.5 §99의3 농어촌특별세 → STEP 8 감면세액 → STEP 9 결정세액 →
 * STEP 10.5 §114조의2 가산세 → STEP 10 지방소득세 → STEP 12 신고불성실·납부지연 →
 * STEP 11 총 납부세액
 *
 * 산출세액(`taxResult.calculatedTax`) 이후의 finalize 단계를 단일 함수로 묶어
 * `transfer-tax.ts` 800줄 정책 내 여유 확보.
 *
 * 부수효과: `steps` 배열에 9~12개 step push (가산세 합계·sub 항목 포함).
 */

import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "./transfer-reductions/mixed-use-computed-ids";
import { truncateToWon } from "./tax-utils";
import { localIncomeTaxDetailEcho, localIncomeTaxFormula, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import type { LocalIncomeTaxDetail } from "./transfer-local-income-tax";
import { applyReductionStatutoryCap } from "./transfer-tax-reduction-cap";
import { resolveTaxCreditRuralSurtax, HYBRID_ARTICLE } from "./transfer-tax-rural-surtax";
import { ruralSurtaxUnknownStep } from "./transfer-tax-rural-surtax";
import { selectActiveIncomeDeduction } from "./transfer-tax-income-deduction-details";
import { applyIncomeDeductionSurtax } from "./transfer-tax-income-deduction-details";
import { mergeHybridTaxDetail } from "./transfer-tax-income-deduction-details";
import type { IncomeDeductionDetails } from "./transfer-tax-income-deduction-details";
import { TRANSFER } from "./legal-codes";
import { calculateBuildingPenalty, calcReductions, resolveExtensionPenaltyBase } from "./transfer-tax-rate-calc";
import { resolveSplitBuildingPenaltyAxis } from "./transfer-tax-building-penalty";
import { resolveSelfBuiltHousingPenaltyAxis, selfBuiltHousingEchoOf } from "./transfer-tax-self-built-housing-penalty";
import { resolveSplitAwareTax } from "./transfer-tax-split-rate";
import { summarizeSplitGain } from "./transfer-tax-split-display";
import { attachSplitCarryoverEcho } from "./transfer-tax-split-carryover";
import type { SplitCarryoverDetail } from "./transfer-tax-split-carryover";
import { buildSplitReductionParts } from "./transfer-tax-split-reduction-parts";
import { reductionAcquisitionDatesOf, withAdoptedAcquisitionDates } from "./public-expropriation-reduction";
import {
  emitPenaltySteps,
  getReductionLegalBasis,
  buildMultiHouseSurchargeDetail,
  calcTransferGain,
  type ParsedRates,
  type CommercialBuildingStepResult,
} from "./transfer-tax-helpers";
import type { NonBusinessLandJudgment } from "./non-business-land";
import type { Pre1990LandValuationResult } from "./pre-1990-land-valuation";
import type { CarryoverTaxationDetail } from "./types/transfer-carryover.types";
import type { InheritedAcquisitionStepResult } from "./inheritance-acquisition-helpers";
import type {
  TransferTaxInput,
  CalculationStep,
  TransferTaxResult,
} from "./types/transfer.types";
import type { New993Result } from "./transfer-reductions/new-99-3";
import type { New99Result } from "./transfer-reductions/new-99";
import type { Unsold988Result } from "./transfer-reductions/unsold-98-8";
import type { UnsoldHybridResult } from "./transfer-reductions/unsold-hybrid";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import type { ReducibleIncomeBucket } from "./types/transfer-result.types";
import type { TransferTaxPenaltyResult } from "./transfer-tax-penalty";
import { mayHaveFiledWithRelief } from "./transfer-amendment-2027";
import { computeAmendment } from "./transfer-tax-amendment";
import {
  computeLocalIncomePenalty,
  localIncomePenaltySteps,
  localIncomePenaltyTotalSuffix,
  type LocalIncomePenaltyDetail,
} from "./transfer-tax-local-income-penalty";
import {
  computeRuralSurtaxDelayedPenalty,
  ruralSurtaxDelayedPenaltyStep,
  type RuralSurtaxDelayedPenaltyDetail,
} from "./transfer-tax-rural-surtax-penalty";
import { resolveLTHDStartDate } from "./transfer-tax-lthd-start"; // 로컬 사용(buildExemptEarlyResult) — 421행 re-export와 별개
import type { AmendmentDetail } from "./types/transfer-amendment.types";
import { ruralSurtaxDeductionBasis } from "./rural-surtax-basis";
import { appliedConversionStdPrice } from "./transfer-tax-expropriation-valuation";
import { showsSurchargeJudgment } from "./transfer-tax-surcharge-predicate";

// `resolveSplitBuildingPenaltyAxis`는 `transfer-tax-building-penalty.ts`로 옮겼다(손실 경로와 공유) — 종전 import 경로 보존용 재수출.
export { resolveSplitBuildingPenaltyAxis } from "./transfer-tax-building-penalty";

export interface FinalizeArgs {
  input: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  steps: CalculationStep[];
  /** STEP 7 산출세액 — split 자산은 `resolveSplitAwareTax`가 파트별 세율 판정(`splitPartDetail`)을 함께 싣는다. */
  taxResult: ReturnType<typeof resolveSplitAwareTax>;
  taxRateInput: TransferTaxInput;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  taxableGain: number;
  longTermHoldingDeduction: number;
  /** 기본공제 — 장기거주주택 초과분 포함 */
  basicDeduction: number;
  /** 그중 장기거주주택 초과분(§103① 단서)과, 소득금액 차감형 감면 전 소득으로 다시 구한 초과분 */
  longResidenceBasic: number;
  longResidenceBasicBeforeReduction: number;
  taxBase: number;
  estimatedBase?: number;
  /** 차감형 감면 전 양도소득금액 (산출세액 차감 비교 기준) */
  transferIncomeBefore993: number;
  /** 토지·건물 분리 결과 — 감면 전 산출세액 재계산도 파트별 세율을 따라야 한다(§104⑤ 이중 진실 방지) */
  splitDetailForRate?: TransferTaxResult["splitDetail"];
  new993PreliminaryResult?: New993Result;
  new99PreliminaryResult?: New99Result;
  unsold988PreliminaryResult?: Unsold988Result;
  /** 하이브리드 (P2 §98의7·§99의2 + P3 §98의3·§98의5·§98의6) — router 평가 결과 */
  unsold987PreliminaryResult?: UnsoldHybridResult;
  unsold992PreliminaryResult?: UnsoldHybridResult;
  unsold983PreliminaryResult?: UnsoldHybridResult;
  unsold985PreliminaryResult?: UnsoldHybridResult;
  unsold986PreliminaryResult?: UnsoldHybridResult;
  unsold982PreliminaryResult?: UnsoldHybridResult;
  unsold984PreliminaryResult?: UnsoldHybridResult;
  unsold98PreliminaryResult?: UnsoldHybridResult;
}

export interface FinalizeResult {
  // 농특세 (차감형 — §99의3·§99·§98의8 중 적용 1건)
  new993FinalResult?: New993Result;
  new99FinalResult?: New99Result;
  unsold988FinalResult?: Unsold988Result;
  // 하이브리드 (P2+P3) — 농특세 채움 후 최종 detail
  unsold987FinalResult?: UnsoldHybridResult;
  unsold992FinalResult?: UnsoldHybridResult;
  unsold983FinalResult?: UnsoldHybridResult;
  unsold985FinalResult?: UnsoldHybridResult;
  unsold986FinalResult?: UnsoldHybridResult;
  unsold982FinalResult?: UnsoldHybridResult;
  unsold984FinalResult?: UnsoldHybridResult;
  unsold98FinalResult?: UnsoldHybridResult;
  ruralSurtax993: number;
  /** 농특세 총액 = 993 + 하이브리드 + 세액감면형 (`TransferTaxResult.ruralSurtax` echo) */
  ruralSurtax: number;
  // 감면 (calcReductions return의 fan-out)
  reductionAmount: number;
  reductionType: ReturnType<typeof calcReductions>["reductionType"];
  reductionTypeApplied: ReturnType<typeof calcReductions>["reductionTypeApplied"];
  reducibleIncome?: number;
  aggregateReductionRate?: number;
  /** `reducibleIncome`이 이미 기본공제를 뺀 값인가 (§90①의 `B − C`) — 다건 M-8이 이중 차감을 피하는 축. */
  reducibleIncomeBuckets?: ReducibleIncomeBucket[];
  newHousingReductionDetail: TransferTaxResult["newHousingReductionDetail"];
  publicExpropriationDetail: TransferTaxResult["publicExpropriationDetail"];
  gbDesignatedLandDetail: TransferTaxResult["gbDesignatedLandDetail"];
  publicRentalLandDetail: TransferTaxResult["publicRentalLandDetail"];
  replacementLandDetail: TransferTaxResult["replacementLandDetail"];
  selfFarmingReductionDetail: TransferTaxResult["selfFarmingReductionDetail"];
  rental97TaxDetail: TransferTaxResult["rental97TaxDetail"];
  // 결정세액·가산세
  determinedTax: number;
  penaltyTax: number;
  penaltyBase: number;
  /** 일체 주택 본인 신축 — 가산세 base 를 건물분으로 구했을 때의 산정 내역 echo (`TransferTaxResult.selfBuiltHousingPenalty`) */
  selfBuiltHousingPenalty?: TransferTaxResult["selfBuiltHousingPenalty"];
  determinedTaxWithPenalty: number;
  // 지방소득세
  localIncomeTax: number;
  localIncomeTaxDetail?: LocalIncomeTaxDetail;
  // STEP 12 가산세
  penaltyDetail?: TransferTaxPenaltyResult;
  filingDelayedPenalty: number;
  totalAllPenalty: number;
  /** NH-38 — 농특세 미납분 납부지연가산세(소득세분과 별도 줄). 납부지연 입력·미납 농특세가 있을 때만 */
  ruralSurtaxDelayedPenalty?: RuralSurtaxDelayedPenaltyDetail;
  /** US-29 — 지방소득세 가산세(지방세기본법 §53~§55). 가산세 입력이 있을 때만 */
  localIncomePenalty?: LocalIncomePenaltyDetail;
  // 총 납부세액
  totalTax: number;
  // 수정신고 (input.amendment 제공 시)
  amendmentDetail?: AmendmentDetail;
}

/** STEP 8 감면세액 — 산출세액 하나에 대한 `calcReductions`. §104⑤ 감면 후 비교(`resolveTaxAfterReduction`)도 같은 인자로 부른다. */
export function singleAssetReductions(
  args: Pick<FinalizeArgs, "input" | "effectiveInput" | "parsedRates" | "taxableGain" | "longTermHoldingDeduction" | "basicDeduction" | "taxBase" | "splitDetailForRate">,
  taxResult: Pick<FinalizeArgs["taxResult"], "calculatedTax" | "splitPartDetail">,
) {
  const { input, parsedRates } = args;
  return calcReductions(
    taxResult.calculatedTax,
    // 겸용 토지 카드 — 차감형 감면은 STEP 4.6이 건물 취득일로 판정했다. 카드의 토지 취득일로 5년 이내 세액감면을 다시 판정하면 이중 혜택이 된다.
    input.reductionHouseAcquisitionDate ? input.reductions?.filter((r) => !MIXED_INCOME_DEDUCTION_COMPUTED_IDS.has(r.type)) : input.reductions,
    parsedRates.selfFarmingRules,
    input.newHousingDetails,
    parsedRates.newHousingMatrix,
    input.transferDate,
    // 양도소득금액 = 과세양도차익 − 장기보유특별공제 (§77 감면 소득 안분 기준)
    Math.max(0, args.taxableGain - args.longTermHoldingDeduction),
    args.basicDeduction,
    args.taxBase,
    input.acquisitionDate,
    input.standardPriceAtAcquisition,
    input.standardPriceAtTransfer,
    // Phase 2 (2026-06-11): §97의2·§97의5 시한 — 매매계약일 우선
    input.assetContractDate,
    input.isUnregistered,
    buildSplitReductionParts(withAdoptedAcquisitionDates(input, args.effectiveInput), args.splitDetailForRate, taxResult.splitPartDetail), // 5B — §77·§77의2·§77의3 취득 시기 토지·건물별 판정 · Q-F2c 감면 파트의 호
    reductionAcquisitionDatesOf(withAdoptedAcquisitionDates(input, args.effectiveInput)), // §77⑨·§77의3③ — 상속 = 피상속인 · 이월과세 적용 = 증여자 취득일(§77만)
    input.nonHeirBequest, // 수유자 — §69 피상속인 경작기간 미합산 · §77 불성립 고지
    undefined, // §97의5 감면대상 소득 — 이 경로는 합계 소득 그대로
    input.transferCause, // §77의2① 「시행자에게 양도」 요건의 대체값 (NBL2611-C11)
  );
}

/**
 * STEP 7.5 ~ STEP 11/12 통합 finalize.
 */
export function finalizeTransferTax(args: FinalizeArgs): FinalizeResult {
  const {
    input, effectiveInput, steps, taxResult, taxRateInput, parsedRates,
    multiHouseSurchargeResult,
    basicDeduction, estimatedBase,
    transferIncomeBefore993, splitDetailForRate, new993PreliminaryResult,
    new99PreliminaryResult, unsold988PreliminaryResult,
    unsold987PreliminaryResult, unsold992PreliminaryResult,
    unsold983PreliminaryResult, unsold985PreliminaryResult, unsold986PreliminaryResult,
    unsold982PreliminaryResult, unsold984PreliminaryResult, unsold98PreliminaryResult,
  } = args;

  // ── STEP 7.5: 차감형 감면(§99의3·§99·§98의8 + 하이브리드 5년 후) 농어촌특별세 — 2-pass 공통 ──
  // 농특세법 §2①1호 "소득공제" 해당 — 감면 전후 산출세액 차 × 20% (§99의3 선례 일반화, P1·P2)
  // 상세 확정은 §166 경로(`transfer-tax-redevelopment.ts`)와 같은 leaf다(`transfer-tax-income-deduction-details.ts`).
  // §98의2(특칙 전용)·§98 (세율 20% 특례)은 2-pass·STEP 8.7 비대상 — 그대로 echo, §98의4는 STEP 8.7
  let incomeDeductionDetails: IncomeDeductionDetails = {
    new993Detail: new993PreliminaryResult,
    new99Detail: new99PreliminaryResult,
    unsold988Detail: unsold988PreliminaryResult,
    unsold987Detail: unsold987PreliminaryResult,
    unsold992Detail: unsold992PreliminaryResult,
    unsold983Detail: unsold983PreliminaryResult,
    unsold985Detail: unsold985PreliminaryResult,
    unsold986Detail: unsold986PreliminaryResult,
    unsold982Detail: unsold982PreliminaryResult,
    unsold984Detail: unsold984PreliminaryResult,
    unsold98Detail: unsold98PreliminaryResult,
  };
  let ruralSurtax993 = 0;
  const activeIncomeDeduction = selectActiveIncomeDeduction(incomeDeductionDetails);
  if (activeIncomeDeduction) {
    const basicBefore993 = basicDeduction - args.longResidenceBasic + args.longResidenceBasicBeforeReduction;
    const taxBaseBefore993 = Math.max(0, transferIncomeBefore993 - basicBefore993);
    // 감면 전 산출세액도 STEP 7과 같은 경로로 구한다 — split 자산에서 여기만 자산 단위
    // 단일세율로 남으면 농특세 기초(감면액)가 과대·과소가 된다(이중 진실).
    const taxResultBefore993 = resolveSplitAwareTax({
      taxBase: taxBaseBefore993,
      transferIncome: transferIncomeBefore993,
      basicDeduction: basicBefore993,
      longResidenceBasic: args.longResidenceBasicBeforeReduction,
      splitDetail: splitDetailForRate,
      parsedRates,
      taxRateInput,
      multiHouseSurchargeResult,
    });
    const surtax = applyIncomeDeductionSurtax(incomeDeductionDetails, activeIncomeDeduction, {
      before: taxResultBefore993.calculatedTax,
      after: taxResult.calculatedTax,
    });
    incomeDeductionDetails = surtax.details;
    ruralSurtax993 = surtax.ruralSurtax;
    if (surtax.taxReduction > 0 && !activeIncomeDeduction.isExempt) {
      steps.push({
        label: `${activeIncomeDeduction.articleLabel} 농어촌특별세 (감면세액 × 20%)`,
        formula: `(감면 전 산출세액 ${taxResultBefore993.calculatedTax.toLocaleString("ko-KR")} − 감면 후 산출세액 ${taxResult.calculatedTax.toLocaleString("ko-KR")}) × 20% = ${ruralSurtax993.toLocaleString("ko-KR")}`,
        amount: ruralSurtax993,
        legalBasis: ruralSurtaxDeductionBasis(input.transferDate),
      });
    }
  }

  // ── STEP 8: 감면세액 ──
  const {
    reductionAmount,
    reductionType,
    reductionTypeApplied,
    reducibleIncome,
    aggregateReductionRate,
    reducibleIncomeBuckets,
    newHousingReductionDetail,
    publicExpropriationDetail,
    gbDesignatedLandDetail,
    publicRentalLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97TaxDetail,
    hybridTaxDetail,
  } = singleAssetReductions(args, taxResult);
  steps.push({
    label: "감면세액",
    formula: reductionType ? `${reductionType} 감면 ${reductionAmount.toLocaleString("ko-KR")}` : "감면 없음",
    amount: reductionAmount,
    // D1-12 — **id**를 넘긴다. `reductionType`은 화면 라벨이라 조회 키가 될 수 없다.
    legalBasis: getReductionLegalBasis(
      reductionTypeApplied,
      publicExpropriationDetail?.useLegacyRates,
    ),
  });

  // ── STEP 8.5: §133② 5년 누적 한도 — 과거 4개 과세연도 감면 이력 차감 ──
  // 규칙은 `transfer-tax-reduction-cap.ts` 단일 소스 — §155⑳ 특례 경로와 공용이다(F08).
  // aggregate 경로(2자산 이상·일반건물 dispatch)는 transfer-tax-aggregate.ts M-8에서
  // 동일 모듈(applyFiveYearLimits)로 별도 적용 — per-asset 입력에는 이력이 없어 이중 차감 없음.
  const cap = applyReductionStatutoryCap({
    reductionAmount,
    reductionTypeApplied,
    transferYear: input.transferDate.getUTCFullYear(),
    priorUsage: input.priorReductionUsage ?? [],
  });
  const cappedReductionAmount = cap.cappedAmount;
  if (cap.step) steps.push(cap.step);

  // ── STEP 8.7: 하이브리드(§98의7·§99의2) 5년 내 세액감면 농어촌특별세 — 감면세액 × 20% ──
  // 농특세법 §2①1호 "조특법에 따라 감면받는 세액". §98의3·§98의5(P3)는 농특세령 §4⑦1호 비과세 —
  // 본 2조문은 비과세 열거 없음 (plan §2-1). 판정·상세 합치기는 §166 경로와 같은 leaf다.
  const hybridSurtax = mergeHybridTaxDetail(incomeDeductionDetails, {
    reductionTypeApplied,
    cappedReductionAmount,
    hybridTaxDetail,
  });
  incomeDeductionDetails = hybridSurtax.details;
  const ruralSurtaxHybrid = hybridSurtax.ruralSurtax;
  if (hybridSurtax.applies && !hybridSurtax.isExempt) {
    steps.push({
      label: `${hybridSurtax.articleLabel} 농어촌특별세 (감면세액 × 20%)`,
      formula: `감면세액 ${cappedReductionAmount.toLocaleString("ko-KR")} × 20% = ${ruralSurtaxHybrid.toLocaleString("ko-KR")}`,
      amount: ruralSurtaxHybrid,
      legalBasis: TRANSFER.RURAL_SURTAX_REDUCTION,
    });
  }

  // ── STEP 9: 결정세액 = 산출세액 - 감면 (원 미만 절사) ──
  const determinedTax = truncateToWon(Math.max(0, taxResult.calculatedTax - cappedReductionAmount));
  steps.push({
    label: "결정세액",
    formula: `산출세액 ${taxResult.calculatedTax.toLocaleString("ko-KR")} - 감면 ${cappedReductionAmount.toLocaleString("ko-KR")} (원 미만 절사)`,
    amount: determinedTax,
    legalBasis: TRANSFER.FINAL_TAX,
  });

  // ── STEP 10.5: §114조의2 신축·증축 가산세 (step은 STEP 12에서 통합 emit) ──
  // penaltyBase: 환산취득가 모드 = estimatedBase 사용
  //   - useEstimatedAcquisition: true  → 단건 엔진 calcTransferGain() 결과 estimatedBase (FinalizeArgs)
  //   - usedEstimatedAcquisition: true → aggregate 경로(일반건물 등) — calcTransferGain 미경유.
  //     이때 estimatedBase(args)=0이므로 input.estimatedBase(카드에서 전달된 값)를 fallback.
  // 부담부증여 K-5 신축(§114조의2): step override가 effectiveInput에 usedEstimatedAcquisition·
  // estimatedBase(건물분 환산취득가)를 실어보냄 → 원본 input 외 effectiveInput도 penalty base 인식.
  const isEstimatedMode =
    input.useEstimatedAcquisition || input.usedEstimatedAcquisition || effectiveInput.usedEstimatedAcquisition;
  const effectiveEstimatedBase =
    estimatedBase ||
    (input.usedEstimatedAcquisition ? (input.estimatedBase ?? 0) : 0) ||
    (effectiveInput.usedEstimatedAcquisition ? (effectiveInput.estimatedBase ?? 0) : 0);
  // ⚠️ acquisitionMethod 판정은 **effectiveInput**을 본다(원본 input 아님).
  // 부담부증여는 §159 스텝이 acquisitionMethod를 정규화하는데(burdened-gift-step: "actual",
  // K-5는 "estimated"), 원본 input에는 UI가 숨긴 채 보존한 stale 산정방식(감정·매매사례)이 남아 있다.
  // input을 보면 K-5 + stale 감정가액에서 penalty base가 K-5 건물 환산취득가 대신
  // stale appraisalValue로 뒤바뀐다(실측: 2,500,000 → 45,000,000, 18배 과다).
  // 회귀 0 근거: 비-부담부에도 override가 1곳 있으나(transfer-tax-carryover.ts:261 — 환산+증여세 차감
  // 시나리오 A의 실가 전환에서 undefined), 발동 게이트인 calculateBuildingPenalty가 **이미**
  // effectiveInput.acquisitionMethod를 읽으므로(rate-calc.ts:58·63-66) 그 경로는 penaltyTax=0으로 수렴한다.
  // 즉 종전에는 "게이트는 effectiveInput / base는 raw input"으로 층위가 어긋나 있었고 이 변경이 그 불일치를 없앤다.
  // 🔴 **토지·건물 분리 자산은 「건물 파트」가 §114조의2의 축이다** (2026-08-13).
  //    `resolveSplitBuildingPenaltyAxis` 참조 — 게이트(산정방식)·base 둘 다 건물 파트에서 온다.
  //    일반건물 카드는 `input.penaltyAxis`로 같은 축을 직접 싣는다(Q-A5 — 건물 파트 감정가액).
  // 부담부증여 K-7(감정가액) 신축은 §159 스텝이 `effectiveInput.penaltyAxis`로 싣는다(원본 input에는 없다).
  const splitBuildingAxis = resolveSplitBuildingPenaltyAxis(splitDetailForRate, effectiveInput.penaltyDonorBuilt ? effectiveInput : input);
  // 일체 주택 본인 신축의 환산·감정은 «해당 건물»분이 base 다(Q-12) — `selfBuiltHousing` 이 있을 때만 동작하고 없으면 undefined 라 종전과 같다.
  //   손실 조기반환(`transfer-tax-loss-return.ts`)이 같은 순서로 읽는다(dual-truth 방지).
  const selfBuiltAxis = resolveSelfBuiltHousingPenaltyAxis(effectiveInput, splitDetailForRate != null);
  const splitPenaltyAxis = splitBuildingAxis ?? selfBuiltAxis ?? input.penaltyAxis ?? effectiveInput.penaltyAxis;
  let penaltyBase = splitPenaltyAxis
    ? splitPenaltyAxis.base
    : effectiveInput.acquisitionMethod === "appraisal"
      ? (effectiveInput.appraisalValue ?? 0)
      : (isEstimatedMode ? effectiveEstimatedBase : 0);
  // §114조의2① 통상(비-부담부) 증축: penalty base를 증축부분 환산취득가로 교체 (부담부는 step override가 effectiveInput.estimatedBase에 반영).
  // 손실 조기반환(transfer-tax.ts)과 동일 헬퍼 — single-source, dual-truth 방지.
  // 감정가액 증축은 base를 이미 정한 축(`splitPenaltyAxis` — 분리 취득의 건물 파트·일반건물 카드·부담부증여)이 **아닐 때만** 여기서 맡는다.
  //   분리 취득의 건물 파트 증축은 `resolveSplitBuildingPenaltyAxis`가 증축부분 base를 직접 낸다.
  //   분리 취득의 건물 파트 축은 증축부분 base까지 정했다 — 자산 전체 값(환산 분자·분모)으로 다시 덮지 않는다.
  if (!splitBuildingAxis) {
    penaltyBase = resolveExtensionPenaltyBase(
      input,
      penaltyBase,
      splitPenaltyAxis ? undefined : effectiveInput.acquisitionMethod,
    );
  }
  const penaltyResult = calculateBuildingPenalty(
    splitPenaltyAxis
      ? { ...effectiveInput, acquisitionMethod: splitPenaltyAxis.acquisitionMethod }
      : effectiveInput,
    penaltyBase,
  );
  const penaltyTax = penaltyResult?.penalty ?? 0;
  const determinedTaxWithPenalty = determinedTax + penaltyTax;
  const selfBuiltEcho = selfBuiltHousingEchoOf(selfBuiltAxis, penaltyTax);

  // ── STEP 10: 지방소득세 (결정세액 × 10% + §103의9② 가산분, 각각 원 미만 절사) ──
  // 🔴 G-29: 근거는 「지방세법」 §103②(과세표준) × §103의3(세율) − §103의4(감면)이다.
  //          §114조의2 가산세분은 §103의9②(감정·환산취득가액의 1천분의 5)로 **따로** 더한다 — 끝수도 따로.
  // 국세와 지방의 중과 가산율이 갈리는 양도(2027년 다주택 완화 등)는 「지방세법」 세율로 구한 값이 정본이다 — 같으면 종전 「× 10%」와 같은 값이다.
  const local = resolveLocalIncomeTax({
    localBasisTax: taxResult.local.calculatedTax, determinedTax, reductionAmount: cappedReductionAmount, section114_2Penalties: [penaltyTax],
  });
  const localIncomeTax = local.localIncomeTax;
  steps.push({
    label: "지방소득세",
    formula: localIncomeTaxFormula(local, determinedTax, penaltyTax),
    amount: localIncomeTax,
    legalBasis:
      penaltyTax > 0
        ? `${TRANSFER.LOCAL_INCOME_TAX} · ${TRANSFER.LOCAL_INCOME_TAX_CONVERTED_ADD}`
        : TRANSFER.LOCAL_INCOME_TAX,
  });

  // ── STEP 12: 신고불성실·납부지연 가산세 ──
  const { penaltyDetail, filingDelayedPenalty, totalAllPenalty } = emitPenaltySteps(
    input,
    steps,
    determinedTax,
    penaltyTax,
    penaltyBase,
    penaltyResult?.note,
  );

  // ── STEP 11: 총 납부세액 ──
  /**
   * ── STEP 8.8: 세액감면형 감면의 농어촌특별세 (감면세액 × 20%) ──────────────
   *
   * 「농어촌특별세법」 §5①1호가 **조특법 감면세액 × 20%**를 농특세로 정하는데, 종전에는
   * **차감형(§99의3)과 하이브리드(§98의7·§99의2 등)에만** 계산하고 §77·§77의2·§77의3·§97 시리즈
   * 에는 **아예 계산하지 않았다**(실측: §77 감면 67,700,250에 농특세 0).
   *
   * 비과세는 **열거주의**다 — 농특세령 §4①1호가 「§66부터 §70까지 … §77[**직접 경작한 토지**로
   * 한정] …」로 열거하므로, §69 자경농지는 무조건 비과세이고 §77은 조건부이며 그 밖의 조문
   * (§77의2·§77의3·§97 시리즈)은 **과세**다. 판정은 `transfer-tax-rural-surtax.ts` 단일 소스.
   *
   * ⚠️ 하이브리드는 **위 STEP 8.7이 이미 계산**했으므로 여기서 제외한다(이중 부과 방지).
   */
  let ruralSurtaxCredit = 0;
  if (
    reductionTypeApplied !== undefined &&
    HYBRID_ARTICLE[reductionTypeApplied] === undefined &&
    cappedReductionAmount > 0
  ) {
    const verdict = resolveTaxCreditRuralSurtax({
      reductionTypeApplied,
      reductionAmount: cappedReductionAmount,
      isSelfCultivatedExpropriatedLand: input.isSelfCultivatedExpropriatedLand,
    });
    ruralSurtaxCredit = verdict.surtax;
    if (verdict.surtax > 0) {
      steps.push({
        label: "농어촌특별세 (감면세액 × 20%)",
        formula: `감면세액 ${cappedReductionAmount.toLocaleString("ko-KR")} × 20% = ${verdict.surtax.toLocaleString("ko-KR")} — ${verdict.reason}`,
        amount: verdict.surtax,
        legalBasis: verdict.legalBasis,
      });
    } else if (verdict.verdict === "unknown") {
      // 침묵 금지 — 근거를 못 찾아 부과하지 않았다는 사실 자체를 남긴다.
      steps.push(ruralSurtaxUnknownStep(verdict));
    }
  }

  const ruralSurtaxTotal = ruralSurtax993 + ruralSurtaxHybrid + ruralSurtaxCredit;
  // NH-38 — 농특세 미납분 납부지연가산세(국세기본법 §2 1호 차목·§47의4①). 소득세 총결정세액·지방소득세 base 밖.
  const ruralSurtaxDelayedPenalty = computeRuralSurtaxDelayedPenalty(input.delayedPaymentDetails, ruralSurtaxTotal);
  const ruralPenalty = ruralSurtaxDelayedPenalty?.penalty ?? 0;
  if (ruralSurtaxDelayedPenalty) steps.push(ruralSurtaxDelayedPenaltyStep(ruralSurtaxDelayedPenalty));
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55). 지방 법정기한으로 따로 산정하며 localIncomeTax(본세)에는 넣지 않는다.
  const localIncomePenalty = computeLocalIncomePenalty(input.filingPenaltyDetails, penaltyDetail, {
    delayed: input.delayedPaymentDetails,
    own: { determinedTax, basisDelta: local.basisDelta },
  });
  if (localIncomePenalty) steps.push(...localIncomePenaltySteps(localIncomePenalty));
  const totalTax =
    determinedTaxWithPenalty + localIncomeTax + filingDelayedPenalty + ruralSurtaxTotal + ruralPenalty + (localIncomePenalty?.total ?? 0);
  steps.push({
    label: "총 납부세액",
    formula: `${totalAllPenalty > 0 ? "총결정세액" : "결정세액"} ${(determinedTax + totalAllPenalty).toLocaleString("ko-KR")} + 지방소득세 ${localIncomeTax.toLocaleString("ko-KR")}${ruralSurtaxTotal > 0 ? ` + 농특세 ${ruralSurtaxTotal.toLocaleString("ko-KR")}` : ""}${ruralPenalty > 0 ? ` + 농특세 납부지연가산세 ${ruralPenalty.toLocaleString("ko-KR")}` : ""}${localIncomePenaltyTotalSuffix(localIncomePenalty)}`,
    amount: totalTax,
    legalBasis: `${TRANSFER.FINAL_TAX} + ${TRANSFER.LOCAL_INCOME_TAX}`,
  });

  // ── STEP 12.5: 수정신고(경정) — 추가납부세액 + 선택적 가산세 (끝 append) ──
  // 당초 결정세액은 입력값, 수정 결정세액은 이번 run → 2-pass 불필요.
  const amendmentDetail = input.amendment
    ? computeAmendment(input.amendment, determinedTax, ruralSurtaxTotal, local.basisDelta, mayHaveFiledWithRelief([input]))
    : undefined;
  if (amendmentDetail) {
    for (const s of amendmentDetail.steps) steps.push({ ...s, sub: s.sub ?? true });
  }

  return {
    new993FinalResult: incomeDeductionDetails.new993Detail,
    new99FinalResult: incomeDeductionDetails.new99Detail,
    unsold988FinalResult: incomeDeductionDetails.unsold988Detail,
    unsold987FinalResult: incomeDeductionDetails.unsold987Detail,
    unsold992FinalResult: incomeDeductionDetails.unsold992Detail,
    unsold983FinalResult: incomeDeductionDetails.unsold983Detail,
    unsold985FinalResult: incomeDeductionDetails.unsold985Detail,
    unsold986FinalResult: incomeDeductionDetails.unsold986Detail,
    unsold982FinalResult: incomeDeductionDetails.unsold982Detail,
    unsold984FinalResult: incomeDeductionDetails.unsold984Detail,
    unsold98FinalResult: incomeDeductionDetails.unsold98Detail,
    ruralSurtax993,
    // [echo] 농특세 **총액**(993 + 하이브리드 + 세액감면형). 종전에는 세액감면형이
    // 어느 detail에도 실리지 않아 표시부가 재구성할 수 없었다 — `totalTax`에는 이미 들어 있다.
    ruralSurtax: ruralSurtaxTotal,
    // STEP 8.5 5년 한도 반영값 — 결과 표시(결정세액 산식)와 일관 유지
    reductionAmount: cappedReductionAmount,
    reductionType,
    reductionTypeApplied,
    reducibleIncome,
    aggregateReductionRate,
    reducibleIncomeBuckets,
    newHousingReductionDetail,
    publicExpropriationDetail,
    gbDesignatedLandDetail,
    publicRentalLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97TaxDetail,
    determinedTax,
    penaltyTax,
    penaltyBase,
    ...selfBuiltEcho,
    determinedTaxWithPenalty,
    localIncomeTax,
    ...localIncomeTaxDetailEcho(local),
    penaltyDetail,
    filingDelayedPenalty,
    totalAllPenalty,
    ...(ruralSurtaxDelayedPenalty ? { ruralSurtaxDelayedPenalty } : {}),
    ...(localIncomePenalty ? { localIncomePenalty } : {}),
    totalTax,
    amendmentDetail,
  };
}

// LTHD/세율 보유기간 기산일 결정(사례 35·48)은 transfer-tax-lthd-start.ts로 이동했다
// (리뷰 Low #8 — rate-calc ↔ finalize 순환 import 해소). 하위 호환을 위해 re-export 유지.
export { resolveLTHDStartDate, getEffectiveAcquisitionDate } from "./transfer-tax-lthd-start";

/**
 * 결과 detail 필드 공통 빌더 — 조기 반환(비과세·손실)과 정상 반환의 detail 누락 방지.
 *
 * 각 detail은 해당 STEP 변수가 존재할 때만 채운다. 조기 반환 시점에 아직
 * 선언되지 않은 변수(cbStep·splitDetail 등)는 호출측에서 ctx에 생략하면 undefined로 처리된다.
 */
export function buildTransferResultDetails(ctx: {
  /** 양도 자산 — 권리 양도면 중과 판정 상세 · 유예 근거를 싣지 않는다(SR1225-37) */
  asset: Parameters<typeof showsSurchargeJudgment>[0];
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  nonBusinessLandJudgment?: NonBusinessLandJudgment;
  pre1990LandResult?: Pre1990LandValuationResult;
  carryoverDetail?: CarryoverTaxationDetail;
  inheritedAcquisitionStep?: InheritedAcquisitionStepResult;
  cbStep?: CommercialBuildingStepResult;
  /** 상가 부수토지 초과분 토지·건물 파트 echo(NBL2611-V5-BX01) */
  cbNblPart?: TransferTaxResult["commercialNblPart"];
  /** 부분 비사업용 파트별 장특 echo(NBL2611-V5-G1) */
  nblPartLthd?: TransferTaxResult["nblPartLthd"];
  /** 가업상속공제 §95④ 후단 부분별 장특 echo */
  fbLthdDetail?: TransferTaxResult["fbLthdDetail"];
  splitDetail?: TransferTaxResult["splitDetail"];
}): Pick<
  TransferTaxResult,
  | "multiHouseSurchargeDetail"
  | "nonBusinessLandJudgmentDetail"
  | "pre1990LandValuationDetail"
  | "carryoverTaxationDetail"
  | "inheritedAcquisitionDetail"
  | "inheritedHouseValuationDetail"
  | "commercialBuildingValuationDetail"
  | "commercialNblPart"
  | "nblPartLthd"
  | "fbLthdDetail"
  | "splitDetail"
  | "preHousingDisclosureDetail"
  | "surchargeSuspensionBasis"
  | "surchargeSuspensionDeadline"
  | "surchargeSuspensionClause"
  | "surchargeJudgmentShown"
> {
  const surcharge = showsSurchargeJudgment(ctx.asset) ? ctx.multiHouseSurchargeResult : undefined;
  return {
    multiHouseSurchargeDetail: surcharge ? buildMultiHouseSurchargeDetail(surcharge) : undefined,
    surchargeJudgmentShown: surcharge ? true : undefined, // SR1225-130 — 결과 PDF 판정 근거 줄의 게이트
    // ⑦ echo — 중과 유예 근거 목(가/나/다)·양도기한 (§167의3①12의2 나·다목 UI 표시용)
    surchargeSuspensionBasis: surcharge?.surchargeSuspensionBasis,
    surchargeSuspensionDeadline: surcharge?.surchargeSuspensionDeadline,
    surchargeSuspensionClause: surcharge?.surchargeSuspensionClause,
    nonBusinessLandJudgmentDetail: ctx.nonBusinessLandJudgment,
    pre1990LandValuationDetail: ctx.pre1990LandResult,
    carryoverTaxationDetail: ctx.carryoverDetail,
    inheritedAcquisitionDetail: ctx.inheritedAcquisitionStep?.result,
    inheritedHouseValuationDetail: ctx.inheritedAcquisitionStep?.houseValuationResult,
    commercialBuildingValuationDetail: ctx.cbStep?.detail,
    commercialNblPart: ctx.cbNblPart,
    nblPartLthd: ctx.nblPartLthd,
    fbLthdDetail: ctx.fbLthdDetail,
    splitDetail: ctx.splitDetail ?? undefined,
    preHousingDisclosureDetail: ctx.splitDetail?.preHousingDisclosureDetail,
  };
}

/**
 * STEP 1a 전액 비과세 조기반환 결과 조립 (transfer-tax.ts에서 격리 — 800줄 정책).
 * finalize 미경유 경로이므로 amendmentDetail(refund 전액환급 F1)·detail 카드를 여기서 부착.
 * detail 3종은 TransferTaxResult 인덱스 타입으로 참조(underlying 타입 import 불필요).
 */
export function buildExemptEarlyResult(p: {
  input: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  steps: CalculationStep[];
  exemptReason: TransferTaxResult["exemptReason"];
  article89ExceptionApplied?: TransferTaxResult["article89ExceptionApplied"];
  new994Detail: TransferTaxResult["new994Detail"];
  unsold989Detail: TransferTaxResult["unsold989Detail"];
  houseCountExclusionDetails: TransferTaxResult["houseCountExclusionDetails"];
  specialHouseExclusionDetail: TransferTaxResult["specialHouseExclusionDetail"];
  warnings: TransferTaxResult["warnings"];
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  nonBusinessLandJudgment?: NonBusinessLandJudgment;
  pre1990LandResult?: Pre1990LandValuationResult;
  carryoverDetail?: CarryoverTaxationDetail;
  /** 주택 split 파트 이월과세(STEP 0.476) 판정 — 비과세여도 파트별 적용·배제(§97의2②2호·②3호)를 결과에 싣는다 */
  splitCarryover?: SplitCarryoverDetail;
  inheritedAcquisitionStep?: InheritedAcquisitionStepResult;
  /** STEP 0.48 §159 명세 — 비과세여도 증여세·평가 명세는 그대로 보여야 한다(정상·차손·재개발 경로와 같다) */
  transferBurdenedGiftBreakdown?: TransferTaxResult["transferBurdenedGiftBreakdown"];
}): TransferTaxResult {
  // [echo] 표시 전용 gross 양도차익 + 환산 내역 — 세액 로직·transferGain(0) 불변. 순수함수 calcTransferGain 1회 호출.
  // 환산 echo 미노출 시 신고서가 실가 역산 분기로 추락해 취득가액에 개산공제가 합산 표시됨(분리표시 정책 위반).
  const grossForEcho = calcTransferGain(p.effectiveInput);
  /**
   * 소유자 분리(`selfOwns ≠ both`)의 gross는 **본인 소유 파트의 양도차익**이다 — 비과세가 아닌 경로의 `ownerRawGain`
   * (`transfer-tax.ts` STEP 2)과 같은 축이다. 종전에는 양 파트 gross를 실어, 같은 결과의 취득가액·필요경비
   * echo(소유 파트만)와 짝이 안 맞았다(land_only 실측: gross 673,500,000 · 소유 파트 550,000,000).
   * 🔒 **표시 전용** — 이 값은 비과세 판정·세액·12억 안분 어디에도 쓰이지 않는다(`exemptGrossGain` 소비처 전수 확인).
   */
  const ownedGrossGain =
    grossForEcho.splitDetail && grossForEcho.splitDetail.selfOwns && grossForEcho.splitDetail.selfOwns !== "both"
      ? summarizeSplitGain(grossForEcho.splitDetail).gain
      : grossForEcho.gain;
  return {
    isExempt: true,
    // [F1] 경정 결과 비과세 → refund면 전액환급 산출(determinedTax=0)
    // US-28 — 농특세 인자(3번째)를 넘기지 않는 것이 정답: 이 조기반환은 감면 산출 전에 반환해 정정 후 농특세가 항상 0이다.
    //   당초 농특세가 있었다면 기본값 0으로 환급 줄이 나온다(anchor transfer.route.amendment-rural-surtax-exempt-loss.us28).
    amendmentDetail: p.input.amendment ? computeAmendment(p.input.amendment, 0, 0, 0, mayHaveFiledWithRelief([p.input])) : undefined,
    exemptReason: p.exemptReason,
    ...(p.article89ExceptionApplied ? { article89ExceptionApplied: p.article89ExceptionApplied } : {}),
    new994Detail: p.new994Detail,
    unsold989Detail: p.unsold989Detail,
    houseCountExclusionDetails: p.houseCountExclusionDetails,
    specialHouseExclusionDetail: p.specialHouseExclusionDetail,
    warnings: p.warnings,
    transferGain: 0,
    // 0 바닥을 두지 않는다 — 비과세 × 양도차손에서 gross가 0으로 눌리면 표시부 역산(「취득가액 = 양도가액 − gross − 필요경비」)이
    // 취득가액을 양도가액으로 덮었다(입력 700,000,000 → 신고서 500,000,000). 표시 전용이라 세액 불변
    // (계획서 `docs/00-pm/exempt-loss-gross-gain-display.plan.md` Q-1 a · 선례 #1642).
    exemptGrossGain: ownedGrossGain,
    /**
     * [echo] 표시 전용 — 세액 불변.
     *
     * 🔴 종전에는 이 둘을 싣지 않아 **신고서가 필요경비를 취득가액에 흡수**했다.
     *   표시부는 「취득가액 = 양도가액 − gross차익 − 필요경비」로 역산하는데,
     *   `expenses`가 undefined면 0으로 떨어져 그만큼 취득가액이 부풀었다
     *   (실측: 경비 20,000,000 · 취득가액 400,000,000 → **420,000,000**으로 표시).
     *   같은 조기반환 경로가 `exemptGrossGain`을 놓쳐 한 번 겪은 사고와 같은 층위다
     *   (memory `feedback_early_return_branch_skips_pipeline_stages`).
     *
     * 값은 정상 경로(`transfer-tax-normal-return.ts:138·144`)와 같은 축이다 —
     * `expenses`는 `calcTransferGain`이 실제로 적용한 필요경비, `capitalExpenditureForDisplay`는
     * 원시 입력의 자본적지출.
     */
    expenses: grossForEcho.expenses,
    capitalExpenditureForDisplay: p.input.capitalExpenditure ?? 0,
    /**
     * [echo] §97②2호 **단서** 채택 여부와 비교 실적 — 표시 전용, 세액 불변(비과세는 0).
     *
     * 🔴 종전에는 이 둘을 싣지 않아 **비과세 + 환산 + 단서**에서 표시가 두 번 틀렸다
     *   (실측 2026-09-15 · 양도 400,000,000 · 환산 200,000,000 · 개산공제 4,500,000 ·
     *    자본적지출 230,000,000):
     *   · 신고서가 환산 분기로 떨어져 취득가액 200,000,000 · 필요경비 4,500,000
     *     ⇒ 400,000,000 − 200,000,000 − 4,500,000 = 195,500,000 ≠ gross 170,000,000
     *   · 결과뷰의 §97②2호 안내 카드(`TransferTaxResultView.tsx:468`)가 **뜨지 않아**
     *     비과세 사용자에게는 단서 적용 사실 자체가 화면에서 사라졌다.
     *
     * 바로 위 `expenses`·`exemptGrossGain`이 같은 경로에서 같은 이유로 이미 두 번 추가됐다
     * (memory `feedback_early_return_branch_skips_pipeline_stages`).
     */
    swapApplied: grossForEcho.swapApplied,
    swapComparison: grossForEcho.swapComparison,
    // [echo] §97③ 감가상각비 — 비과세 조기반환도 정상 경로와 같은 축으로 싣는다(표시 전용).
    depreciationAmount: grossForEcho.depreciationAmount,
    taxableGain: 0,
    /**
     * [echo] 부담부증여 §159 명세 — 표시 전용, 세액 불변(비과세는 0).
     *
     * 🔴 종전에는 싣지 않아 1세대1주택 전액 비과세 부담부증여의 결과 화면에서 「부담부증여 평가 명세」·증여세·증여세 신고서 양식이
     *   통째로 사라졌고(실측 증여세 77,600,000), 묶음은 카드별 명세가 안 생겨 첫 지분 값이 남았다
     *   (계획서 `bg-exempt-early-return-statement.plan.md` §1·§2). 재개발 경로가 같은 이유로 고친 선례: `transfer-tax-redevelopment.ts` D-4.
     */
    transferBurdenedGiftBreakdown: p.transferBurdenedGiftBreakdown,
    // 정상·양도차손 경로와 같은 축 — 감정가액·매매사례가액도 추계다(개산공제 §163⑥). 환산 플래그만 실으면 명세서가 「실제 거래가액」으로,
    // 집계가 취득가액 0 · 필요경비 = 감정가액 + 개산공제로 표시했다(계획서 `exempt-presumed-acq-flag.plan.md`). 표시 전용 — 세액 0 불변.
    usedEstimatedAcquisition: grossForEcho.usedEstimated,
    ...(grossForEcho.usedEstimated
      ? { estimatedBase: grossForEcho.estimatedBase, estimatedDeduction: grossForEcho.estimatedDeduction }
      : {}),
    /**
     * [echo] 환산 기준시가 + 영 §164⑨ 특례 상세 3종 — 표시 전용, 세액 불변(비과세는 0).
     *
     * 🔴 종전에는 싣지 않아 **환산 + 수용/공매 전액 비과세** 건에서 §164⑨ 산출근거 카드와 환산 기준시가 표시가 화면에서 사라졌다
     *   (금액 칸은 `estimatedBase`·`expenses`로 정확했다). 정상 경로(`transfer-tax-normal-return.ts`)·양도차손 경로
     *   (`transfer-tax-loss-return.ts`)와 같은 조건·같은 값이다 — 계획서 `early-return-branches-echo-audit.plan.md` F-2.
     */
    ...(p.effectiveInput.useEstimatedAcquisition && !grossForEcho.splitDetail
      ? {
          estimatedStdPriceAtAcquisition: p.effectiveInput.standardPriceAtAcquisition,
          estimatedStdPriceAtTransfer: appliedConversionStdPrice(p.effectiveInput.standardPriceAtTransfer, grossForEcho),
        }
      : {}),
    expropriationValuationDetail: grossForEcho.expropriationValuationDetail,
    auctionValuationDetail: grossForEcho.auctionValuationDetail,
    housingExpropriationValuationDetail: grossForEcho.housingExpropriationValuationDetail,
    longTermHoldingDeduction: 0,
    longTermHoldingRate: 0,
    lthdStartDate: resolveLTHDStartDate(p.effectiveInput),
    basicDeduction: 0,
    taxBase: 0,
    appliedRate: 0,
    progressiveDeduction: 0,
    calculatedTax: 0,
    isSurchargeSuspended: false,
    reductionAmount: 0,
    determinedTax: 0,
    penaltyTax: 0,
    penaltyBase: 0,
    localIncomeTax: 0,
    totalTax: 0,
    steps: p.steps,
    ...buildTransferResultDetails({
      asset: p.effectiveInput,
      multiHouseSurchargeResult: p.multiHouseSurchargeResult,
      nonBusinessLandJudgment: p.nonBusinessLandJudgment,
      pre1990LandResult: p.pre1990LandResult,
      carryoverDetail: p.carryoverDetail,
      inheritedAcquisitionStep: p.inheritedAcquisitionStep,
      // [echo] 토지·건물 별개 취득(split) 파트 정본 — 없으면 신고서·명세서·다건 집계가 `양도가 − gross차익 − expenses` 역산으로 떨어져
      // 개산공제가 취득가액에 섞이고(다건은 취득 0 · 필요경비 = 취득합 + 개산공제) 결과 카드가 사라진다(표시 전용 — 세액 불변).
      // ⚠️ `buildTransferResultDetails`가 `splitDetail: undefined`를 펼치므로 이 인자로 넘겨야 한다(직접 필드는 덮어써진다).
      splitDetail: attachSplitCarryoverEcho(grossForEcho.splitDetail, p.splitCarryover),
    }),
  };
}

