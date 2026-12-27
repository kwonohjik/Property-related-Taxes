/**
 * 양도소득세 순수 계산 엔진
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음.
 * 모든 세율 데이터는 TaxRatesMap으로 주입받아 순수 함수로 계산.
 *
 * P0-2 원칙: 세율 × 금액 곱셈은 반드시 applyRate() 사용.
 */
import { TRANSFER } from "./legal-codes";
import { appurtenantCardLaterLandNotice } from "./appurtenant-card-holding-start";
import { buildLossTransferTaxResult } from "./transfer-tax-loss-return";
import { buildNormalTransferTaxResult } from "./transfer-tax-normal-return";
import {
  appurtenantCardHouseSurcharge,
  appurtenantCardSurchargeNotice,
} from "./appurtenant-card-surcharge";
import { resolveSurchargeApplication, noRosterSurchargeFallbackNotice } from "./transfer-tax-surcharge-predicate";
import { crisisOriginNotice } from "./multi-house-surcharge-crisis-origin";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { runPreCalculationSteps, runSurchargeAndLandSteps } from "./transfer-tax-precalc";
// 공개 타입 — ./types/transfer.types 참조
import type {
  TransferTaxInput,
  TransferReduction,
  CalculationStep,
  TransferTaxResult,
} from "./types/transfer.types";
export type { TransferTaxInput, TransferReduction, CalculationStep, TransferTaxResult };
import { runRentalHousingExceptionStep, canEarlyReturnPrhp } from "./transfer-tax-rental-housing-step";
import { prhpUnappliedExemptionNotice } from "./transfer-tax-rental-housing-judge";
import { appurtenantCardPhrpOf } from "./appurtenant-card-phrp";
import { rentalNoticesForEarlyReturn } from "./transfer-tax-rental-housing-step";
import {
  RATE_SPECIAL_REDUCTION_IDS,
} from "./transfer-reductions/income-deduction-router";
import { reductionAcquisitionCauseOf } from "./transfer-reductions/new-99-acquisition-cause";
import { stripUnsold98GatedReductions } from "./transfer-tax-unsold98-gate";
import { assetContractDateForCause } from "./transfer-reductions/asset-contract-date";
import { runHouseCountExclusionStep, special15HoPendingNotice } from "./transfer-tax-house-exclusion-step";
import { mergeRentalCarveoutSurchargeNotice, withMergeRentalCarveout } from "./one-house/merge-rental-carveout";
import { runIncomeAndBaseSteps } from "./transfer-tax-income-steps";
import { runOneHouseJudgmentStep } from "./transfer-tax-one-house-judgment-step";
import { applyLthd982AndPushSteps } from "./transfer-tax-lthd-982-step";

import { calcTransferGain } from "./transfer-tax-helpers";
import { calcLongTermHoldingDeductionByNblPart, withNblPartNetShare } from "./transfer-tax-lthd-nbl-part";
import { withFbSliceGains } from "./family-business-lthd-slices";
import { FB_LTHD_LOSS_SLICE_NOTICE } from "./transfer-tax-lthd-fb-latter";
import { FB_LTHD_GAIN_CAP_SENTENCE } from "./transfer-tax-lthd-fb-latter";
import { cbMixedSignLthdNotice } from "./nbl-confirm-notices";
import { applyCommercialBuildingAndNblPart } from "./transfer-tax-commercial-nbl-part";
import { oneHouseJudgmentWarnings } from "./transfer-tax-one-house-warnings";
import { transferPenaltyNotices } from "./transfer-tax-penalty-format";
import { housingReductionExcessLandNotice } from "./transfer-reductions/excess-land-scope";
import { appurtenantLand2xNotice } from "./transfer-reductions/new-housing-appurtenant-land-2x";
import { meetsOneHouseHoldingResidence } from "./transfer-tax-exemption";
import { resolveLthdTable2OneHouseAxis } from "./lthd-table2-subject";
import { landOnlyRateInput } from "./land-only-owner-household";
import { landOnlyBuildingOwnerOtherHousehold, landOnlyNotOneHouseLand } from "./land-only-owner-household";
import {
  landOnlyMergeDateAppurtenantCardNotice,
  landOnlyOtherHouseholdAppurtenantCardNotice,
  landOnlyOtherHouseholdAppurtenantCardRateNotice,
} from "./land-only-appurtenant-card-notice";
import { LAND_ONLY_OTHER_HOUSEHOLD_SURCHARGE_NOTICE } from "./land-only-owner-household";
import { transferRateEraNotices, designatedAreaAddonNotice, redevelopmentRightCountOf } from "./transfer-tax-rate-era-notice";
import { landOnlyOtherHouseholdRateNotice } from "./land-only-owner-household";
import { landOnlyMergeDateAppliedNotice } from "./land-only-owner-household";
import { nblDeferralAreaNotice } from "./transfer-tax-nbl-deferral-notice";
import { handleMultiParcelBranch } from "./transfer-tax-multi-parcel-branch";
import { resolveSplitAwareTax, buildCalculatedTaxStep, hasHousingLandExemptExclusion } from "./transfer-tax-split-rate";
import { adoptedSplitReductionTiers } from "./transfer-tax-split-reduction-parts";
import { resolveFavorableTax } from "./transfer-tax-104-5-after-reduction";
import { singleAssetReductions } from "./transfer-tax-finalize";
import { resolveTaxableGain, buildGainFormula } from "./transfer-tax-taxable-gain";
import { isLaterAcquiredLandExemptExcluded, houseExtensionLandNotice, laterLandExemptNotice, expropriationLaterLandNotices, expropriationZoneNoticeFor, appurtenantExcessDeemNoticesFor, housingExcessUnseparatedNotice, highValueExcessFormulaNotice, housingExcessCapexNotice, housingExcessAcqContractNotice, housingExcessInheritedNotice } from "./transfer-tax-appurtenant-land";
import { buildingSec164ApportionNotice, houseLandSec164Notice, landBeforeBuildingAcquisitionRateNotice } from "./transfer-tax-appurtenant-land";
import { landRebuildNoticeOf } from "./transfer-tax-rebuild-notice";
import { buildExemptEarlyResult } from "./transfer-tax-finalize";
import { attachSplitCarryoverEcho } from "./transfer-tax-split-carryover";
import { isRedevelopmentActive } from "./transfer-tax-redevelopment";
import { runRedevelopmentBranch } from "./transfer-tax-redevelopment-branch";
import { burdenedGiftSurchargeSuspendedNotice } from "./burdened-gift-eligibility";
import { hasNoMergeRosterInputPath } from "./one-house/roster-input-path";
import type { TransferTaxAcquisitionOptions } from "./transfer-tax-acquisition-override";
export type { TransferTaxAcquisitionOptions } from "./transfer-tax-acquisition-override";
export { parseRatesFromMap } from "./transfer-tax-helpers";
import { calcTax } from "./transfer-tax-rate-calc";
import { surchargeClauseBeatenByShortTerm } from "./transfer-tax-rate-clause";
import { unsold98RateNotices } from "./transfer-tax-unsold98-rate-notice";
import { unsoldExcessLandRateNotice } from "./transfer-reductions/unsold-hybrid-p4";
import { unregisteredReductionNotice } from "./transfer-tax-reductions-calc";
import { selfFarmingRuleMissingNotice } from "./transfer-tax-reductions-calc";
import { resolveRentalArticle89Clause2Gate } from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import { convertedRentalRightConfirmNote } from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import { RENTAL_ARTICLE_89_2_GATE_REASON } from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import { withRentalUnitsCountedForLthd } from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import { RENTAL_ARTICLE_89_2_TABLE1_REASON } from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import { article89Clause2Notices } from "./transfer-tax-89-2-consequences";
import { surchargeDeclarationMatters } from "./transfer-tax-89-2-consequences";
import type { PreDeemedPurchaseDetail } from "./types/transfer-pre-deemed-purchase.types";
import { withAmendment2027Notices } from "./transfer-amendment-2027";
import { withLocalCrisisNotice } from "./transfer-tax-local-crisis-notice";
import { withReductionChoice } from "./transfer-reduction-choice";
import { MIXED_EXPROPRIATION_SURCHARGED_NOTICE } from "./surcharge-expropriation-5ho";
import { surchargeDateNotices } from "./transfer-tax-surcharge-date-notices";
export { calcTax };

export function calculateTransferTax(rawInput: TransferTaxInput, rates: TaxRatesMap, options?: TransferTaxAcquisitionOptions): TransferTaxResult {
  // STEP 0.471 영 §176조의2④ 비교 내역은 반환 경로(비과세·차손·다필지·§155⑳·정상)와 무관하게 여기 한 곳에서 싣는다.
  const echo: { preDeemedPurchaseDetail?: PreDeemedPurchaseDetail } = {};
  // §127⑦ — 겹치는 세액감면은 끝까지 계산한 세액으로 고른다.
  const core = (i: TransferTaxInput, e: typeof echo) =>
    withReductionChoice(
      i.reductions,
      (reductions) => calculateTransferTaxCore(reductions ? { ...i, reductions } : i, rates, options, e),
      (x) => x.determinedTax + x.localIncomeTax + (x.ruralSurtax ?? 0),
    );
  const noticed = withAmendment2027Notices(rawInput, core(rawInput, echo), (i) => core(i, {}));
  // SR1225-58 — 위기 취득 주택의 지방소득세 병기(Q-35). 집계의 자산 단위 호출은 집계가 신고 전체로 한 번 싣는다.
  const computed = withLocalCrisisNotice(noticed, rawInput, () => core({ ...rawInput, assumeLocalCrisisSurcharge: true }, {}), (x) => x.localIncomeTax, rawInput.skipBasicDeduction === true || rawInput.assumeLocalCrisisSurcharge === true);
  const r = withNotices(computed, transferPenaltyNotices(computed));
  return echo.preDeemedPurchaseDetail ? { ...r, preDeemedPurchaseDetail: echo.preDeemedPurchaseDetail } : r;
}

function calculateTransferTaxCore(
  rawInput: TransferTaxInput,
  rates: TaxRatesMap,
  options: TransferTaxAcquisitionOptions | undefined,
  echo: { preDeemedPurchaseDetail?: PreDeemedPurchaseDetail },
): TransferTaxResult {
  const steps: CalculationStep[] = [];
  const warnings: string[] = []; // F-2: 케이스 12 등 비차단 안내

  // STEP 0 ~ 0.48: 취득가액·입력 정규화 전처리 — 별도 파일로 분리 (800줄 정책, CB-08).
  //   순서가 곧 규약이라 한 덩어리로 옮겼다. `steps`·`warnings`는 참조로 넘겨 그대로 push된다.
  // US-44: §98 시리즈 6조문 × 조합원 경로·분양권 — ⑤⑧ 게이트를 거치지 않은 입력(API 직접 호출·옛 이력) 방어.
  //   감면주택 중과 배제(STEP 0.45)도 감면 선택을 근거로 하므로 모든 STEP보다 먼저 걷어 낸다.
  //   US-07: 상속·증여·이월과세 증여 취득도 같은 자리에서 걷어 낸다(실제 취득 원인 — `reductionAcquisitionCauseOf`).
  const assetGate = stripUnsold98GatedReductions(rawInput);
  const gatedReductionsInput = assetGate.notices.length > 0 ? { ...rawInput, reductions: assetGate.reductions ?? [] } : rawInput;
  // V-11 — 상속 자산은 매매계약일을 읽지 않는다(직접 API·옛 이력 방어 · ⑤④와 같은 leaf).
  const gatedInput =
    rawInput.assetContractDate && !assetContractDateForCause(reductionAcquisitionCauseOf(rawInput), rawInput.assetContractDate)
      ? { ...gatedReductionsInput, assetContractDate: undefined }
      : gatedReductionsInput;
  warnings.push(...assetGate.notices);
  const pre = runPreCalculationSteps(withMergeRentalCarveout(gatedInput), rates, options, steps, warnings, calculateTransferTax);
  echo.preDeemedPurchaseDetail = pre.preDeemedPurchaseDetail;
  if (pre.earlyReturn) return withNotices(pre.earlyReturn, assetGate.notices);
  const {
    parsedRates,
    input,
    pre1990LandResult,
    inheritedAcquisitionStep,
    carryoverDetail,
    transferBurdenedGiftBreakdown,
    hceGeneralHouseAcquisitionDate,
  } = pre;
  const workingInput = pre.workingInput;

  // 조특법 §129② — 미등기면 감면 전부 미적용(D15). 계산은 감면 진입점(`calcReductions`·STEP 4.6)이
  // 막고, 결과 안내는 여기서 한 번만 싣는다.
  const unregisteredNotice = unregisteredReductionNotice(input);
  if (unregisteredNotice) warnings.push(unregisteredNotice);
  // 자경농지 규칙 행이 양도일에 없으면 감면이 조용히 0이 된다 — 세액 불변 고지(계획서 self-farming-rule-row-missing Q-1 a).
  const selfFarmingMissingNotice = selfFarmingRuleMissingNotice({
    isUnregistered: input.isUnregistered,
    reductions: input.reductions,
    selfFarmingRules: parsedRates.selfFarmingRules,
  });
  if (selfFarmingMissingNotice) warnings.push(selfFarmingMissingNotice);
  // 조기반환 경로(다필지)는 이 `warnings`를 싣지 않는다 — 안내만 덧붙인다.
  // (§155⑳ 경로는 미등기면 특례 자체가 적용 불가라(§91① — F-8) 일반 경로로 온다.)
  // 비사업용 토지 8호 유예 기간인데 지정지역 여부 미선언 — 8호 중과가 **실제로 적용된 결과**에서만 고지한다(단기세율이 이기면 유예 여부가 세액을 바꾸지 않는다).
  const nblDeferralNoticeOf = (r: Pick<TransferTaxResult, "surchargeType">, inp: TransferTaxInput): string | undefined =>
    r.surchargeType === "non_business_land" ? nblDeferralAreaNotice(inp) : undefined;
  // 배율 초과 부수토지 분리 파트(`splitDetail.nonBusinessLandPart`)도 비사업용 토지다 — 자산 단위 `isNonBusinessLand`가 꺼진 주택이라도 고지 대상에 든다.
  // 일반 경로(STEP 7 뒤)와 §155⑳ 특례 조기 반환(STEP 2.5)이 같은 입력으로 고지를 판정한다.
  const nblNoticeInputOf = (inp: TransferTaxInput, sd: TransferTaxResult["splitDetail"]): TransferTaxInput =>
    sd?.nonBusinessLandPart && !sd.nonBusinessLandPart.deemedBusiness ? { ...inp, isNonBusinessLand: true } : inp;
  const withUnregisteredNotice = (r: TransferTaxResult, inp: TransferTaxInput): TransferTaxResult => {
    // SR1225-112 — §155⑳ 특례 조기 반환도 일반 경로와 같은 지정지역 가산 미반영 고지(전액 비과세 · 차손이면 세율이 쓰이지 않아 싣지 않는다).
    const addon = r.isExempt || r.transferGain <= 0 ? undefined : designatedAreaAddonNotice({ transferDate: inp.transferDate, isHouse: inp.propertyType === "housing", houseAndRightCount: inp.householdHousingCount + redevelopmentRightCountOf(inp.presaleRights) });
    const extra = [unregisteredNotice, selfFarmingMissingNotice, nblDeferralNoticeOf(r, inp), addon].filter((n): n is string => !!n);
    return withNotices(r, [...assetGate.notices, ...extra]);
  };


  // STEP 0.45~0.62: 중과·비사업용 판정 전처리 — 별도 파일로 분리 (800줄 정책, CB-08)
  const surchargeAndLand = runSurchargeAndLandSteps(
    input,
    workingInput,
    parsedRates,
    steps,
    hceGeneralHouseAcquisitionDate,
    warnings,
  );
  const { surchargeExclusionByReduction, multiHouseSurchargeResult, nonBusinessLandJudgment } =
    surchargeAndLand;
  // effectiveInput만 후속 STEP(0.35 환산 등)에서 파생 입력으로 재할당된다.
  let effectiveInput = surchargeAndLand.effectiveInput;

  // STEP 0.65: 재개발/재건축 분기 — 시행령 §166. STEP 1: 비과세 판단
  if (
    isRedevelopmentActive(
      effectiveInput.propertyType,
      effectiveInput.redevelopment,
      // 승계조합원 입주권은 §166①의 「조합에 기존건물을 제공하고 취득한 조합원」이 아니다 —
      // 일반 분기(§97①1호 가목)로 내려보낸다. 근거는 `redevelopment-dispatch.ts` 주석.
      effectiveInput.isSuccessorRightToMoveIn,
    )
  ) {
    return runRedevelopmentBranch({
      input,
      effectiveInput,
      options,
      parsedRates,
      steps,
      warnings,
      multiHouseSurchargeResult, expropriation5ho: surchargeExclusionByReduction.expropriation5ho,
      carryoverDetail,
      inheritedAcquisitionStep,
      transferBurdenedGiftBreakdown,
      hceGeneralHouseAcquisitionDate: hceGeneralHouseAcquisitionDate,
    });
  }

  // STEP 0.9 + 0.95: 주택수 제외(§99의4·§98의9·보유 감면주택·상속주택) → 비과세 판정용 유효 주택수 산정.
  // 800줄 정책 분리 — runHouseCountExclusionStep (transfer-tax-house-exclusion-step.ts).
  const {
    exemptionJudgeInput: judgeInputBeforeRental,
    new994Detail,
    unsold989Detail,
    houseCountExclusionDetails,
    specialHouseExclusionDetail,
  } = runHouseCountExclusionStep(effectiveInput, steps, hceGeneralHouseAcquisitionDate);
  // Q-16 (a) — §98 감면주택을 15호·13호에 드는 것으로 본 계산에는 해석 미확정 고지를 붙인다(세액 불변, 리뷰 US-52).
  const special15HoNotice = special15HoPendingNotice(specialHouseExclusionDetail);
  if (special15HoNotice) warnings.push(special15HoNotice);
  // STEP 0.96 + STEP 1: 임대 전제 되돌림 → 공유 판정 엔진 → 임대·토지 세대 고지 — transfer-tax-one-house-judgment-step.ts (800줄 정책 분리).
  const { exemptionJudgeInput, exemptionResult, prhpUnmet, rentalOverlapNotice } = runOneHouseJudgmentStep({
    judgeInputBeforeRental,
    effectiveInput,
    parsedRates,
    generalHouseAcquisitionDate: hceGeneralHouseAcquisitionDate,
    warnings,
  });

  // §89② 고지 · 판정 보류 · 지구 미선언 · 재기산 · 미충족 특례 · 합가 「모름」 · 귀농 사후관리 · 중첩 의제 — 완공APT 경로와 공용 leaf.
  warnings.push(
    ...oneHouseJudgmentWarnings(exemptionResult, {
      input,
      judgeInput: exemptionJudgeInput,
      surchargeApplicable: multiHouseSurchargeResult?.surchargeApplicable,
      lthdOnlyExcluded: multiHouseSurchargeResult?.rateSurchargeStatutoryExcluded === true && !multiHouseSurchargeResult.isSurchargeSuspended,
      oneHouseRules: parsedRates.oneHouseSpecialRules,
    }),
  );

  // STEP 1a: 전액 비과세 조기 반환. §155⑳ B는 억제(→STEP 2.5 §161 안분 — 불성립이어도 영 §154⑩) · A 불성립은 임대주택을 센 판정이 정본(F-1).
  // G-2·G-3: 부수토지 중 배율 초과분(비사업용 토지)·보유 2년 미만분은 비과세 대상이 아니다 —
  //      조기 반환하면 과세할 토지분이 사라지므로 정상 경로로 흘려 STEP 3에서 분리한다(§5.2·§5.4).
  if (exemptionResult.isExempt && canEarlyReturnPrhp(effectiveInput) && !hasHousingLandExemptExclusion(effectiveInput)) {
    steps.push({
      label: "1세대1주택 비과세",
      formula: exemptionResult.exemptReason ?? "비과세",
      amount: 0,
      legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
    });
    warnings.push(
      ...rentalNoticesForEarlyReturn(effectiveInput, prhpUnmet, rentalOverlapNotice),
      ...expropriationLaterLandNotices(effectiveInput),
      ...[housingExcessUnseparatedNotice(effectiveInput, undefined, true)].filter((n): n is string => !!n),
    ); // §155㉑·㉒ + OH-40 판정 보류 · 5A 고지 · #17 초과분 미분리 고지
    return buildExemptEarlyResult({
      input,
      effectiveInput,
      steps,
      exemptReason: exemptionResult.exemptReason,
      article89ExceptionApplied: exemptionResult.article89ExceptionApplied,
      new994Detail,
      unsold989Detail,
      houseCountExclusionDetails,
      specialHouseExclusionDetail:
        specialHouseExclusionDetail.entries.length > 0 ? specialHouseExclusionDetail : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
      multiHouseSurchargeResult,
      nonBusinessLandJudgment,
      pre1990LandResult,
      carryoverDetail, splitCarryover: pre.splitCarryover,
      inheritedAcquisitionStep,
      transferBurdenedGiftBreakdown,
    });
  }

  // STEP 0.35: 상업용건물·오피스텔 환산취득가 (소령 §164⑥ + §176조의2②2호 + §164⑨ 수용 특례).
  // 성공 시 effectiveInput을 실가 경로로 교체 (helpers로 추출 — 800줄 정책).
  const cbApplied = applyCommercialBuildingAndNblPart(effectiveInput, inheritedAcquisitionStep?.result.preDeemedBreakdown?.selectedMethod === "converted", steps);
  effectiveInput = cbApplied.effectiveInput;
  const { cbStep, nblPart: cbNblPart } = cbApplied;
  const cbMixedSignNotice = cbMixedSignLthdNotice(cbNblPart); // NBL2611-V5-G1 — 토지분·건물분 부호가 다른 상가의 파트 장특 한계 고지(세액 불변)
  if (cbMixedSignNotice) warnings.push(cbMixedSignNotice);

  // STEP 1.5: 다필지 분리 계산 (환지·합병 등)
  const mpBranchResult = handleMultiParcelBranch(
    { rawInput, effectiveInput, input, parsedRates, multiHouseSurchargeResult, pre1990LandResult, carryoverDetail, nonBusinessLandJudgment, options },
    steps,
  );
  if (mpBranchResult) return withUnregisteredNotice(mpBranchResult, effectiveInput);
  // STEP 2: 양도차익 계산
  const { gain: rawGain, usedEstimated, estimatedBase, estimatedDeduction, expenses: appliedExpenses, splitDetail: gainSplitDetail, swapApplied: gainSwapApplied, swapComparison: gainSwapComparison, depreciationAmount, expropriationValuationDetail: gainExprDetail, auctionValuationDetail, housingExpropriationValuationDetail } = calcTransferGain(effectiveInput);
  // 주택 split 파트 이월과세(STEP 0.476) echo — 결과 조립 경로 전부가 이 변수를 쓴다(입력에 숨은 필드를 싣지 않는다).
  const splitDetail = attachSplitCarryoverEcho(gainSplitDetail, pre.splitCarryover);
  // 상가(CB) swap은 STEP 0.35 재구성 지점(단건 엔진 밖)에서 판정 → cbStep에서 result로 승격.
  // (calcTransferGain은 CB를 실가 모드로 보므로 swapApplied를 내지 않는다.)
  const swapApplied = gainSwapApplied || cbStep?.swapApplied;
  const swapComparison = gainSwapComparison ?? cbStep?.swapComparison;
  // 상가(CB) 경로는 STEP 0.35에서 useEstimatedAcquisition=false로 교체돼 calcTransferGain이
  // 특례 detail을 내지 않는다 → cbStep의 산출근거를 result로 승격(§164⑨ CB 배선, D16).
  const expropriationValuationDetail = gainExprDetail ?? cbStep?.expropriationValuationDetail;
  // 소유자 분리: 본인 신고분 양도차익만 추출 (파트 양도가액 안분은 `resolveTransferPriceSplit` — 안분 시 소령 §166⑥)
  // splitDetail이 있고 selfOwns !== "both" 이면 본인 소유 파트의 gain만 사용
  const selfOwns = effectiveInput.selfOwns ?? "both";
  const ownerRawGain = splitDetail && selfOwns !== "both"
    ? (selfOwns === "building_only" ? splitDetail.building.gain : splitDetail.land.gain)
    : rawGain;

  /**
   * STEP 2a: 양도차익은 **차손(음수)을 그대로 싣는다** (2026-09-16).
   *
   * 🔴 종전에는 `Math.max(0, ownerRawGain)`으로 바닥 처리했다(집계만 플래그로 면제).
   *   그 결과 신고서 양식이 취득가액을 「양도가액 − 양도차익 − 필요경비」로 **역산**해
   *   **취득가액 = 양도가액**이라는 값을 만들어냈다 — 사용자가 입력한 금액과 무관하다
   *   (실측: 양도 100,000,000 / 취득 120,000,000 → 취득가액 행이 100,000,000).
   *   같은 자리에서 산식은 「100,000,000 − 120,000,000」이라 적고 금액은 0이라
   *   **산식과 금액이 어긋나** 있었다.
   *
   * 「소득세법」 §102②는 「**양도차손이 발생한 자산이 있는 경우**에는 ... 그 양도차손을
   * 공제한다」로 차손의 존재를 전제한다. §95①(양도소득금액 = 양도차익 − 장특공제)도
   * 차익 단계에 바닥을 두지 않는다.
   *
   * ⚠️ **0 바닥은 사라진 것이 아니라 제자리로 갔다** — 과세표준·양도소득금액 단계
   *   (`:567` `transferIncomeBefore993`, §92)가 담당한다. 아래 `transferGain <= 0`
   *   조기반환이 음수를 흡수해 `taxBase: 0` · `calculatedTax: 0`을 내므로 **세액은 불변**이다
   *   (vitest 전건 21,482건에서 세액 단언 실패 0건).
   *
   * 계획서: `docs/00-pm/transfer-single-loss-gain-preservation.plan.md`
   * anchor: `single-loss-gain-preservation.predo.anchor.test.ts`
   */
  const transferGain = ownerRawGain;
  // 양도차익 산출근거 — 파생 입력(effectiveInput) 기준 통일. 경비는 실제 적용 필요경비(appliedExpenses).
  // (원본 input 기준 시 CB 환산은 취득가·개산공제가 0, §97② swap은 개산공제가 실제 경비와 어긋나 산식 불일치.)
  const gainFormula = buildGainFormula({
    swapApplied,
    useEstimatedAcquisition: effectiveInput.useEstimatedAcquisition,
    transferPrice: effectiveInput.transferPrice,
    acquisitionPrice: effectiveInput.acquisitionPrice,
    estimatedBase,
    appliedExpenses,
    depreciation: depreciationAmount,
    splitDetail,
  });
  if (selfOwns !== "both" && splitDetail) {
    const selfLabel = selfOwns === "building_only" ? "건물" : "토지";
    steps.push({
      label: `본인 신고분: ${selfLabel}`,
      formula: splitDetail.landOnlyBuildingNotSold ? `계약 총액 ${input.transferPrice.toLocaleString("ko-KR")} 전부를 토지 양도가액으로 봄 — 건물은 이번 양도 아님` : `일괄양도가액 ${input.transferPrice.toLocaleString("ko-KR")} 중 ${selfLabel} 분만 신고 — 나머지는 타인 소유`, // 「아니오」(SR1225-140)
      amount: transferGain,
      legalBasis: TRANSFER.TRANSFER_GAIN,
    });
  }
  steps.push({
    label: "양도차익 계산",
    formula: gainFormula,
    amount: transferGain,
    legalBasis: TRANSFER.TRANSFER_GAIN,
  });

  // 양도 손실(또는 0): 가산세는 §114조의2 ②에 따라 산출세액 없어도 부과.
  // 차손(음수)도 이 분기가 흡수한다 — 단건·집계 동일.
  // 결과 조립은 `transfer-tax-loss-return.ts` (파일 크기 정책 분리 — 동작 무변경).
  // 고가주택 차손 — 영 §160①의 「양도차익」에는 음수인 양도차손도 포함된다(조심2016부0323 — 기준금액 초과분만 다른 자산에서 공제).
  //   1세대1주택 비과세·고가 판정이 난 차손 자산은 차익 경로와 같은 과세 양도차익(기준금액 초과분 안분 · 배율 초과분·나중 취득 토지분 전액)만
  //   다건 통산에 넘긴다(사용자 결정 Q-1 「과세분만 통산」). 종전에는 차손 전액이었다(15억 · 차손 1억 → 다른 자산에서 1억 공제).
  //   자산 전체는 차손이어도 과세분이 양수일 수 있다(비과세 건물 차손 + 비사업용 배율 초과분 이익 — 비과세분 차손은 통산하지 않는다, 상속증여세과-209).
  //   그때는 조기 반환하지 않고 정상 경로가 같은 값으로 과세한다(아래 STEP 3이 다시 계산해 산출근거를 싣는다).
  const lossSteps: CalculationStep[] = [];
  const lossTaxableGain =
    transferGain < 0 && (exemptionResult.isExempt || exemptionResult.isPartialExempt)
      ? resolveTaxableGain({
          effectiveInput,
          splitDetail,
          transferGain,
          isExempt: exemptionResult.isExempt,
          isPartialExempt: exemptionResult.isPartialExempt,
          steps: lossSteps,
        })
      : transferGain;
  if (transferGain <= 0 && lossTaxableGain <= 0) {
    steps.push(...lossSteps);
    return buildLossTransferTaxResult({
      input,
      effectiveInput,
      estimatedBase,
      // [echo] 표시 전용 — 정상 반환(`transfer-tax-normal-return.ts`)과 같은 값. 손실이어도 신고서·명세서·특례 카드가 읽는다.
      gainEcho: { appliedExpenses, estimatedDeduction, swapApplied, swapComparison, expropriationValuationDetail, auctionValuationDetail, housingExpropriationValuationDetail, rawInput },
      steps,
      warnings,
      taxableGain: lossTaxableGain,
      // D4-08 — 비과세 조기반환(`buildExemptEarlyResult`)은 처음부터 넘기고 있었는데
      //   차손 경로만 빠져 있었다. 산출세액이 0이어도 §99의4⑥ 추징 경고는 남아야 한다.
      new994Detail,
      unsold989Detail,
      houseCountExclusionDetails,
      specialHouseExclusionDetail:
        specialHouseExclusionDetail.entries.length > 0 ? specialHouseExclusionDetail : undefined,
      transferGain,
      usedEstimated,
      depreciationAmount,
      exemptionResult,
      transferBurdenedGiftBreakdown,
      multiHouseSurchargeResult,
      nonBusinessLandJudgment,
      pre1990LandResult,
      carryoverDetail,
      inheritedAcquisitionStep,
      cbStep,
      cbNblPart,
      splitDetail,
      /**
       * 🔴 **차손 자산도 세율·호를 싣는다** — 그러지 않으면 미등기 적용 여부를 **눈으로 확인할 수 없다**.
       *
       * 미등기의 효과 넷이 차손 + 실거래가 자산에서는 **전부 관측 불가**다:
       *   70% 단일세율(§104①10호) → 세액 0이라 세율 미표시 · 장특 배제(§95②) → 차손이라 어차피 0
       *   기본공제 배제(§103①) → 합산 단계에서만 · 개산공제 0.3%(§163⑥4) → 환산취득가 모드 전용
       * 그래서 신고서의 **「세율구분 코드」 열이 `-`** 가 되어, 토글이 켜져 있는지 화면에서
       * 판별할 방법이 사라진다(사용자 제보 — 계획서 §10 결함 ③).
       *
       * 세액은 바뀌지 않는다 — `calculatedTax`·`taxBase`·`determinedTax`는 전부 0 그대로이고
       * 실어 보내는 것은 **표시 축뿐**이다(vitest 21,490건 회귀 0).
       *
       * ⚠️ **정상 경로(STEP 7)와 같은 입력을 쓴다** — `selfOwns === "land_only"`면 세율 판정
       *   기산일이 토지 취득일이다(소령 §166⑥). 여기만 `effectiveInput`을 그대로 쓰면 같은
       *   자산이 차익일 때와 차손일 때 다른 호를 표시한다.
       *   (STEP 7의 나머지 두 특칙 `forceFlatRate20`·`suppressShortTermRate`는 **소득공제형
       *    감면**이 전제라 양도소득금액이 0 이하인 이 경로에서는 성립하지 않는다.)
       */
      // 짝 부수토지 카드가 받는 중과 판정(`toHouseVerdict`) — 정상 반환과 같은 echo. 짝 주택이 차손이어도 «주택(이에 딸린 토지를 포함한다)»의 중과·장특 배제(§104⑦·§95②)는 카드에 그대로 걸린다.
      surchargeEcho: resolveSurchargeApplication(effectiveInput, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules),
      rateEcho: (() => {
        const tr = calcTax(0, parsedRates, landOnlyRateInput(effectiveInput), multiHouseSurchargeResult);
        // 위기취득 세율 배제 표지 — 정상 반환과 같은 술어(다건 세율군 분류가 읽는다 · 계획서 `surcharge-oos-remaining.plan.md` C)
        const { rateSurchargeStatutoryExcluded, countedRightCount } = resolveSurchargeApplication(effectiveInput, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules);
        // R-c10-01 — 정상 반환과 같은 echo. 과세표준 0이면 단기·중과 세액이 0 대 0이라 단기 호가 이기고 §104⑦ 호는 후보에만 남는다.
        return { appliedRate: tr.appliedRate, rateClause: tr.rateClause, rateSurchargeStatutoryExcluded, surchargeShortTermClause: surchargeClauseBeatenByShortTerm(tr), countedRightCount, surchargeReliefRate: tr.surchargeReliefRate };
      })(),
    });
  }

  // STEP 2.5: 장기임대주택 보유자 거주주택 비과세 특례 (소령 §155⑳ + §161)
  // gain 계산 완료 후 실행. applied=true 시 특례 결과로 즉시 반환(STEP 3 이후 생략),
  // false 시 미적용 사유만 steps에 기록하고 일반 경로 계속. (구현: transfer-tax-rental-housing-step.ts)
  // V-3′ — 다른 세대 주택의 부수토지는 이 세대의 거주주택이 아니다(§155⑳ 「1세대가」) — 특례 없이 일반 경로(STEP 1이 비과세를 거뒀다).
  const rheUnmet: { detail?: TransferTaxResult["rentalHousingExceptionDetail"] } = {}; // ⑳ 불성립 판정 출구(V-7)
  // 장특 표 축의 주택 수 — ⑳을 §89②로 막으면 임대주택을 센다(Q-9). 짝 주택이 임대주택을 세어 표1이면(⑳ 불성립 포함) 부수토지 카드도 1주택 축을 닫는다.
  let lthdHouseInput =
    effectiveInput.oneHouseUnitRole === "appurtenant_land" && effectiveInput.appurtenantHouseVerdict?.houseTable1ByRentalUnits === true
      ? { ...exemptionJudgeInput, householdHousingCount: Math.max(exemptionJudgeInput.householdHousingCount, 2) }
      : exemptionJudgeInput;
  const rheCommon = {
    input, transferGain, usedEstimated, depreciationAmount, appliedExpenses, estimatedBase, estimatedDeduction, parsedRates, multiHouseSurchargeResult, splitDetail, steps,
    inheritedAcquisitionStep, generalHouseAcquisitionDate: hceGeneralHouseAcquisitionDate, new994Detail, unsold989Detail, houseCountExclusionDetails,
    specialHouseExclusionDetail: specialHouseExclusionDetail.entries.length > 0 ? specialHouseExclusionDetail : undefined,
  };
  // 함께 양도 부수토지 카드 — 짝 주택이 ⑳ B(직전거주주택보유주택)면 같은 §161 안분을 따른다(사용자 결정 2026-12-23 A · `appurtenant-card-phrp.ts`).
  const phrpCard = appurtenantCardPhrpOf(effectiveInput, transferGain);
  const phrpCardResult = phrpCard && runRentalHousingExceptionStep({ ...rheCommon, effectiveInput: phrpCard.stepInput, appurtenantCardPhrp: phrpCard.card });
  if (phrpCardResult) return withUnregisteredNotice(phrpCardResult, nblNoticeInputOf(effectiveInput, phrpCardResult.splitDetail));
  if (effectiveInput.rentalHousingException?.applyException && !landOnlyNotOneHouseLand(effectiveInput)) { // SR1225-140 — 건물을 함께 양도하지 않은 부수토지도 ⑳을 건너뛴다
    // N-01 — ⑳도 §89②를 넘지 못한다. 명부 「장기임대」 행이 있으면 그 행을 뺀 입력으로 다시 판정한다(판정 메뉴 단계 6.55와 같은 입력).
    const article89Clause2Gate = resolveRentalArticle89Clause2Gate({ judgeInput: exemptionJudgeInput, exemptionResult, parsedRates });
    const rheResult = runRentalHousingExceptionStep({
      ...rheCommon,
      article89Clause2Gate,
      unmetOut: rheUnmet,
      effectiveInput,
      // 다른 특례 비과세가 서면 세대 구성 「확인 필요」(⑳ 겹침 해석 미확보)는 결론을 가르지 않는다(composition-revoke Q-3).
      otherExemptionStands: exemptionResult.isExempt || exemptionResult.isPartialExempt,
      otherExemptReason: exemptionResult.exemptReason,
    });
    // 특례 경로의 배율 초과 파트도 8호 유예 «지정지역 확인 필요» 고지를 일반 경로와 같이 받는다(F-2). 미등기 고지는 이 경로에 없다(위 주석 — 미등기면 특례 부적용).
    if (rheResult) return withUnregisteredNotice(rheResult, nblNoticeInputOf(effectiveInput, rheResult.splitDetail));
    // ⑳을 §89②로 막았으면(다른 게이트 — 미등기 등 — 가 아니라 이 게이트가 막았을 때만) 그 판정의 §89② 고지를 일반 경로 경고에 싣는다(STEP 1이 같은 판정이면 이미 실린 문장은 되풀이하지 않는다).
    if (rheUnmet.detail?.eligibility.gateFailReasons?.includes(RENTAL_ARTICLE_89_2_GATE_REASON)) {
      const gateNotices = article89Clause2Notices(article89Clause2Gate.clause2, false, effectiveInput.transferDate, {
        coreWouldPass: article89Clause2Gate.coreWouldPass,
        surchargeDeclarationMatters: surchargeDeclarationMatters(input.transferDate, multiHouseSurchargeResult?.surchargeApplicable),
      });
      const converted = convertedRentalRightConfirmNote(article89Clause2Gate.clause2, article89Clause2Gate.coreWouldPass, effectiveInput);
      warnings.push(...[...gateNotices, ...(converted ? [converted] : [])].filter((n) => !warnings.includes(n)));
      lthdHouseInput = withRentalUnitsCountedForLthd(exemptionJudgeInput); // Q-9 — 표1 통일(사용자 결정 2026-12-23)
      const gd = rheUnmet.detail;
      if (lthdHouseInput.householdHousingCount > 1)
        rheUnmet.detail = { ...gd, eligibility: { ...gd.eligibility, gateFailReasons: [...(gd.eligibility.gateFailReasons ?? []), RENTAL_ARTICLE_89_2_TABLE1_REASON] } };
    }
    // B + applied=false: 특례 부존재면 임대주택 주택수 산입으로 "1채" 전제 무효 가능 — 침묵 비과세 소급 금지.
    const prhpNotice = prhpUnappliedExemptionNotice(effectiveInput, exemptionResult, prhpUnmet);
    if (prhpNotice) warnings.push(prhpNotice);
  }

  // STEP 3: 과세 양도차익 (12억 초과분 안분 — 부분과세인 경우)
  // 우선순위: burdenedGiftDenominator (부담부증여 — 해석 B) > totalPropertyTransferPrice (지분) > transferPrice (단독)
  // F-1 (2026-05-12): effectiveInput 사용 — STEP 0.48 burdenedGiftDenominator 오버라이드 반영.
  const taxableGain = resolveTaxableGain({
    effectiveInput,
    splitDetail,
    transferGain,
    isExempt: exemptionResult.isExempt,
    isPartialExempt: exemptionResult.isPartialExempt,
    steps,
  });
  // T-7(D1-3) 나중 취득 상속 토지분 비과세 제외 · 5A 나중 취득 토지에 수용 단서 적용 — 고지(세액 불변).
  const laterInheritedNotice = laterLandExemptNotice(effectiveInput, splitDetail, exemptionResult.isExempt || exemptionResult.isPartialExempt);
  if (laterInheritedNotice) warnings.push(laterInheritedNotice);
  // G5-6 — 수용 양도(2025-11-28 이후)의 부수토지 배율 용도지역 기준일(사업인정 고시일 전날) 고지(세액 불변).
  // #17 — 배율 초과를 분리하지 못한 조합의 «초과분 미분리» 고지 · 분리 경로가 쓰지 않은 자산 단위 자본적지출 고지(세액 불변).
  warnings.push(...appurtenantExcessDeemNoticesFor(effectiveInput), ...[expropriationZoneNoticeFor(effectiveInput), housingExcessUnseparatedNotice(effectiveInput, splitDetail, exemptionResult.isExempt || exemptionResult.isPartialExempt, !!carryoverDetail && effectiveInput.transferType !== "burdened_gift"), houseExtensionLandNotice(effectiveInput, splitDetail, exemptionResult.isExempt || exemptionResult.isPartialExempt), highValueExcessFormulaNotice(splitDetail, exemptionResult.isPartialExempt, effectiveInput.transferDate, isLaterAcquiredLandExemptExcluded(effectiveInput)), housingExcessCapexNotice(effectiveInput, splitDetail), housingExcessAcqContractNotice(splitDetail), housingExcessInheritedNotice(effectiveInput, splitDetail)].filter((n): n is string => !!n));

  // 중과세 여부 판단 (장기보유공제·세액 결정에 공통 사용)
  // houses[] 제공 시: determineMultiHouseSurcharge 결과 사용
  // 미제공 시: householdHousingCount + isRegulatedArea 플래그 기반 (하위 호환)
  // 입력 참조는 effectiveInput으로 통일 — 최종 파생 입력(carryover·부담부·NBL·상업용 반영).
  // 현재 8필드(propertyType·지역·주택수·1주택·거주·기본공제)는 파생 STEP이 불변이라 동치이나,
  // 향후 파생 STEP이 주택수·지역을 바꿔도 silent 오류가 없도록 effectiveInput 고정.
  // 술어는 `transfer-tax-surcharge-predicate.ts` **단일 소스**다 — 종전에는 이 자리와
  // `calcTax`(rate-calc)에 같은 판정이 복제돼 있었고, 두 복제본 모두 `redevelopment_apt`를
  // 빠뜨려 재개발 신축주택에 중과가 통째로 미적용됐다(§104⑦·영 §167의3①12의2).
  const surchargeArgs = {
    propertyType: effectiveInput.propertyType,
    isRegulatedArea: effectiveInput.isRegulatedArea,
    householdHousingCount: effectiveInput.householdHousingCount,
    presaleRights: effectiveInput.presaleRights, // fallback 전용 — 명부 없이 보낸 권리를 주택 수에 더한다
    undatedRightCount: effectiveInput.undatedRightCount, // SR1225-36 — 개수만 받은 권리(fallback 전용)
    transferDate: input.transferDate,
    // 리터럴이라 반사실 플래그·소유 사실·fallback 사실을 명시 전달한다 — 빠지면 장특 축만 중과로 남는다(MH-P9).
    forceNoMultiHouseSurcharge: effectiveInput.forceNoMultiHouseSurcharge,
    selfOwns: effectiveInput.selfOwns,
    buildingOwnerSameHousehold: effectiveInput.buildingOwnerSameHousehold,
    oneHouseUnitRole: effectiveInput.oneHouseUnitRole,
    appurtenantHouseVerdict: effectiveInput.appurtenantHouseVerdict,
    acquisitionDate: effectiveInput.acquisitionDate, surchargeExcludedByReduction: effectiveInput.surchargeExcludedByReduction, // fallback 전용 — US-08 위기취득 · US-38 감면주택
    // fallback 전용 — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10): 같은 세대원 증여·상속 사실. 빠지면 경위가 없는 것으로 읽혀 특례가 남는다.
    acquisitionCause: effectiveInput.acquisitionCause, decedentSameHouseholdBeforeInheritance: effectiveInput.decedentSameHouseholdBeforeInheritance, giftHouseholdBasis: effectiveInput.giftHouseholdBasis, giftDonorHouseholdAtGift: effectiveInput.giftDonorHouseholdAtGift,
    // MHS2612-MS-20 — 재개발 완공APT는 `:183`이 먼저 반환해 닿지 않는다. 3중 패턴을 눈에 보이게 두 칸을 방어적으로 더한다(빠지면 본문 취득일로 센다).
    redevelopment: effectiveInput.redevelopment, carryoverHoldingStartDate: effectiveInput.carryoverHoldingStartDate,
    filedFrom2027: effectiveInput.filedFrom2027, surchargeReliefHouse: effectiveInput.surchargeReliefHouse, // §104⑧ 완화 대상 답
  };
  const surchargeApplication = resolveSurchargeApplication(surchargeArgs, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules);
  const { isSurchargeCase, isSuspended: suspendedResult } = surchargeApplication;
  // 토지만 본인 × 다른 세대 — 그 조건을 뺀 판정이 중과였을 때만 배제 사실을 고지한다.
  if (landOnlyBuildingOwnerOtherHousehold(effectiveInput) && resolveSurchargeApplication({ ...surchargeArgs, selfOwns: undefined }, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules).isSurchargeApplied) warnings.push(LAND_ONLY_OTHER_HOUSEHOLD_SURCHARGE_NOTICE);
  for (const n of [landOnlyOtherHouseholdRateNotice(effectiveInput), landOnlyMergeDateAppliedNotice(effectiveInput), landOnlyOtherHouseholdAppurtenantCardNotice(effectiveInput), landOnlyMergeDateAppurtenantCardNotice(effectiveInput), landOnlyOtherHouseholdAppurtenantCardRateNotice(effectiveInput), appurtenantCardSurchargeNotice(effectiveInput), appurtenantCardLaterLandNotice(effectiveInput)]) if (n) warnings.push(n);
  // 명부 없이 원시 플래그로 중과를 건 경우 — 다른 주택이 각 호에 해당하면 결론이 바뀔 수 있다(확인 필요).
  const surchargeFallbackNotice = noRosterSurchargeFallbackNotice({
    houses: effectiveInput.houses, rosterInputUnavailable: hasNoMergeRosterInputPath(effectiveInput), rosterOnPrimaryAsset: effectiveInput.rosterOnPrimaryAsset, // SR1225-79
    householdHousingCount: effectiveInput.householdHousingCount,
    presaleRights: effectiveInput.presaleRights,
    undatedRightCount: effectiveInput.undatedRightCount, // SR1225-36
    acquisitionCause: effectiveInput.acquisitionCause, acquisitionDate: effectiveInput.acquisitionDate, transferDate: effectiveInput.transferDate, // SR1225-88
    multiHouseSurchargeResult,
    // 부수토지 카드는 짝 주택의 판정을 따른 것이라 «목록 없이 원시 플래그로 걸었다»는 고지는 주 카드 몫이다(같은 문안 중복 방지).
    isSurchargeApplied: isSurchargeCase && !suspendedResult && !appurtenantCardHouseSurcharge(effectiveInput),
  });
  if (surchargeFallbackNotice) warnings.push(surchargeFallbackNotice);
  // SR1225-60 — §77 혼합 보상이라 5호로 잇지 않은 채 중과가 남았다(명부 유무 공통 · 부수토지 카드는 주 카드 몫)
  if (surchargeExclusionByReduction.expropriation5ho === "mixed" && isSurchargeCase && !suspendedResult && !appurtenantCardHouseSurcharge(effectiveInput)) warnings.push(MIXED_EXPROPRIATION_SURCHARGED_NOTICE);
  // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) — 정밀 경로는 `determineMultiHouseSurcharge`가 이미 같은 문장을 `warnings`에 실었다(여기서 다시 싣지 않는다).
  if (!multiHouseSurchargeResult && surchargeApplication.crisisOriginBar && surchargeApplication.isRateSurchargeApplied) {
    warnings.push(crisisOriginNotice(surchargeApplication.crisisOriginBar));
  }
  warnings.push(...surchargeDateNotices(effectiveInput, { isSurchargeCase, isSuspended: suspendedResult })); // SR1225-51 · 94 — 토지 · 건물 날짜 · 원조합원 블록(세액 불변)
  if (effectiveInput.mergeRentalCarveout && surchargeApplication.isRateSurchargeApplied) {
    warnings.push(
      mergeRentalCarveoutSurchargeNotice(
        effectiveInput,
        multiHouseSurchargeResult?.effectiveHouseCount ?? effectiveInput.householdHousingCount,
        !!parsedRates.oneHouseSpecialRules && meetsOneHouseHoldingResidence(effectiveInput, parsedRates.oneHouseSpecialRules.one_house_exemption),
      ),
    );
  }
  // 부담부증여 × 다주택 중과 — 한시 배제가 실제로 적용된 결과에서만 고지한다(1h-G1-11)
  if (transferBurdenedGiftBreakdown && effectiveInput.propertyType === "housing" && isSurchargeCase && suspendedResult) {
    warnings.push(burdenedGiftSurchargeSuspendedNotice(surchargeApplication, effectiveInput.transferDate, multiHouseSurchargeResult?.surchargeSuspensionBasis));
  }

  // STEP 4: 장기보유특별공제 (장기임대 특례율 포함 — §97의3·§97의4는 L-2' 블록)
  // §99의4 eligible 시 exemptionJudgeInput(유효 주택수) 전달 — 표2 판정도 §89①3호 의제 체인
  // (소령 §159의4 "그 밖의 규정에 따라 1세대 1주택으로 보는 주택 포함"). 중과 isSurchargeCase는 원본(R-D).
  /**
   * 「소득세법 시행령」 §159의4 표2 대상 축 — **§155 각 항 의제를 포함한 「1주택」** (2026-08-13 F10).
   *
   * `runHouseCountExclusionStep`이 §99의4·§98의9·감면주택·§155②③ 상속주택을 이미 주택수에서
   * 차감하지만, §155①(일시적 2주택)·④⑤(합가)·⑦(농어촌)·⑧(수도권 밖 부득이)은 주택수를 깎지 않고
   * `checkExemption` 내부 분기로만 판정한다. 그래서 12억 초과 고가주택 과세분에 표1(최대 30%)이
   * 적용됐다(실측: 표1 16% 총세액 23,633,500 ↔ 표2 64% 총세액 5,838,642).
   *
   * 술어는 **`checkExemption`의 판정 결과 하나**다 — 주택수를 깎는 방식은 `checkExemption`이
   * `householdHousingCount === 2`로 의제 분기를 게이팅하므로 의제 판정 자체를 도달 불가로 만든다.
   * 표2 **대상** 축에만 쓰고 중과·12억 안분 축은 불변이다.
   */
  const deemedOneHouseBy155 = exemptionResult.deemedOneHouseBy155 === true;
  // NBL2611-V5-G1 — 장특 판정 입력의 비사업용 사실은 STEP 0.35(상가 비사업용 파트) 이후 값이다(STEP 0.9 입력은 그 전 값). 부분 비사업용 자산은 파트별 장특.
  // §95④ 후단 — 의제 재귀(`imputedTerms`)에만 부분별 양도차익을 싣는다(`withFbSliceGains`). 그 밖의 입력은 같은 객체.
  // 전제(`FbSlicePremise`): 양도차익에 실제로 쓰인 취득가액 = 의제 취득가액이고 양도가액이 물건 전체일 때만 슬라이스 — 부담부증여·지분·추계 모드는 종전 비례 경로.
  //   취득가액 근거: 일반 단건은 `calcTransferGain(effectiveInput)`이 `input.acquisitionPrice`를 쓴다(transfer-tax-helpers.ts:391). 토지·건물 split은 파트 취득가액 합.
  const fbSlicePremise = {
    acquisitionUsed: usedEstimated ? undefined : splitDetail ? splitDetail.land.acquisitionPrice + splitDetail.building.acquisitionPrice : effectiveInput.acquisitionPrice,
    ownershipRatio: effectiveInput.ownershipRatio,
    transferPrice: effectiveInput.transferPrice,
    totalPropertyTransferPrice: effectiveInput.totalPropertyTransferPrice,
  };
  const lthdInput = withFbSliceGains({ ...lthdHouseInput, isNonBusinessLand: effectiveInput.isNonBusinessLand, nonBusinessLandAreaRatio: effectiveInput.nonBusinessLandAreaRatio, nonBusinessLandPartShare: effectiveInput.nonBusinessLandPartShare }, transferGain, depreciationAmount, fbSlicePremise);
  // eslint-disable-next-line prefer-const -- deduction·rate는 STEP 4.05 §98의2 특칙에서 재할당
  let { deduction: longTermHoldingDeduction, rate: longTermHoldingRate, holdingPeriod, rental97LthdDetail, usageConversionDetail, exclusionReason: lthdExclusionReason, fbLthdFormula, fbLthdDetail, appurtenantTable1Applied, appurtenantLthdNotice, landHoldingResidenceCap, nblPartLthd } =
    calcLongTermHoldingDeductionByNblPart(taxableGain, lthdInput, isSurchargeCase, suspendedResult, splitDetail, deemedOneHouseBy155);
  if (fbLthdDetail?.lossSlice) warnings.push(fbLthdDetail.cappedToGain ? `${FB_LTHD_LOSS_SLICE_NOTICE} ${FB_LTHD_GAIN_CAP_SENTENCE}` : FB_LTHD_LOSS_SLICE_NOTICE);
  // §154⑧3호: 표2 "대상 판정"용 통산 거주연수 (동일세대 상속 통산 반영) — rate calc와 동일 exemptionJudgeInput.
  // 거주분 공제율 표시는 실거주(residenceYearsForStep) 유지 — 대상판정/공제율 분리 (rate↔display drift 방지).
  // STEP 4.05(§98의2 특칙 재할당) · 장특 step 생성 · OH-31 표2 연혁 미지원 고지 — transfer-tax-lthd-982-step.ts (800줄 정책 분리).
  const lthd982 = applyLthd982AndPushSteps({
    steps,
    warnings,
    taxableGain,
    exemptionJudgeInput: lthdHouseInput, // 표 축·표시·§98의2 특칙이 STEP 4와 같은 주택 수를 본다(Q-9)
    effectiveInput,
    surchargeExclusionAppliedId: surchargeExclusionByReduction.appliedId,
    deemedOneHouseBy155,
    isHighValuePartial: exemptionResult.isPartialExempt,
    holdingPeriod,
    longTermHoldingDeduction,
    longTermHoldingRate,
    lthdExclusionReason,
    usageConversionDetail,
    fbLthdFormula,
    fbLthdDetail,
    appurtenantTable1Applied,
    appurtenantLthdNotice,
    landHoldingResidenceCap,
    splitDetail,
    rental97LthdDetail,
    nblPartLthd,
  });
  longTermHoldingDeduction = lthd982.longTermHoldingDeduction;
  longTermHoldingRate = lthd982.longTermHoldingRate;
  rental97LthdDetail = lthd982.rental97LthdDetail; // §98의2가 §97의3 공제액을 대체했으면 엔진 공제액과 맞춘 사본

  // STEP 4.5~6: 양도소득금액 · 차감형 감면 · 기본공제 · 과세표준 — transfer-tax-income-steps.ts (800줄 정책 분리).
  const taxRateInputBase = withNblPartNetShare(landOnlyRateInput(effectiveInput), nblPartLthd);
  const { transferIncome, incomeDeduction, new993PreliminaryResult, basicDeduction, taxBase, transferIncomeBefore993, longResidenceBasic, longResidenceBasicBeforeReduction, longResidenceDeduction } =
    runIncomeAndBaseSteps({
      input, effectiveInput, parsedRates, taxableGain, longTermHoldingDeduction, steps, lthd982Echo: lthd982.lthd982Echo,
      isHousingExempt: exemptionResult.isExempt, splitDetail, taxRateInput: taxRateInputBase,
    });

  // STEP 7: 산출세액
  // selfOwns="land_only" 시 단기/장기 세율 판정은 토지 취득일 기준 (소령 §166⑥)
  // P3 특칙: §98의3④·§98의5③·§98의6③ — 적격 시 단기세율(§104①2·3호) 배제 (세율 §104①1호 강제)
  // 겸용 배율 초과 토지 카드(`incomeDeductionShare`)는 주택이 아니라 세율 특칙이 닿지 않는다 — 소득금액 차감만 받는다.
  const rateSpecialActive =
    input.incomeDeductionShare === undefined &&
    incomeDeduction.eligibleId !== undefined &&
    RATE_SPECIAL_REDUCTION_IDS.includes(incomeDeduction.eligibleId);
  // P5: §98①1호 — 세율 20% 단일 강제 (§104① 불구)
  const flatRate20Active = incomeDeduction.eligibleId === "unsold_98";
  const taxRateInput = flatRate20Active
    ? { ...taxRateInputBase, forceFlatRate20: true }
    : rateSpecialActive
      ? { ...taxRateInputBase, suppressShortTermRate: true, suppressShortTermRateBy: incomeDeduction.eligibleId as TransferTaxInput["suppressShortTermRateBy"] }
      : taxRateInputBase;
  // 토지·건물 취득일이 다른 split 자산은 파트별 세율 + §104⑤ 비교과세 (transfer-tax-split-rate.ts)
  const partReductionTiers = adoptedSplitReductionTiers(input, effectiveInput, splitDetail); // §103② — 감면 제외 파트에 기본공제 먼저
  const resolveTax = (choice: Parameters<Parameters<typeof resolveFavorableTax>[2]>[0]) => resolveSplitAwareTax({
    taxBase, transferIncome, basicDeduction, longResidenceBasic, splitDetail, parsedRates, taxRateInput, multiHouseSurchargeResult, partReductionTiers, ...choice,
  });
  // 토지·건물의 감면이 갈리는 자산만 감면 후 비교가 답을 바꾼다 — 나머지는 두 호의 감면이 산출세액에 비례해 감면 전 순서와 같다.
  const taxResult = partReductionTiers
    ? resolveFavorableTax(input, partReductionTiers.land > 0 && partReductionTiers.building > 0 ? [{}, { reducedTiersDescending: true }] : [{}], resolveTax, (tax) =>
        singleAssetReductions({ input, effectiveInput, parsedRates, taxableGain, longTermHoldingDeduction, basicDeduction, taxBase, splitDetailForRate: splitDetail }, tax)).tax
    : resolveTax({});
  if (splitDetail) splitDetail.partRateBasisApplied = taxResult.partRateBasisApplied; // D1-3 「세율 기산일」 표시 게이트
  if (rateSpecialActive && taxResult.splitPartDetail?.chosen === "per_asset") warnings.push(unsoldExcessLandRateNotice(incomeDeduction.eligibleId!));
  // §98①1호 — 중과 우선(Q-11 (b)) 또는 기본세율 비교(Q-10 (b)) 고지. 비교값은 같은 경로·같은 과세표준에서 20% 강제만 뺀 산출세액이다.
  warnings.push(...unsold98RateNotices({
    flatRate20Active, taxRateInput, multiHouseSurchargeResult, surchargeSpecialRules: parsedRates.surchargeSpecialRules, flatRateTax: taxResult.calculatedTax,
    generalRateTax: () => resolveSplitAwareTax({ taxBase, transferIncome, basicDeduction, longResidenceBasic, splitDetail, parsedRates, taxRateInput: taxRateInputBase, multiHouseSurchargeResult, partReductionTiers }).calculatedTax,
  }));
  // NH-22 — §99·§99의3 딸린 토지가 연면적의 2배를 확정적으로 넘으면 확인 필요 고지(세액 불변 — 안분 방법이 법령에 없다).
  const land2xNotice = appurtenantLand2xNotice(input.reductions, incomeDeduction.appliedId);
  if (land2xNotice) warnings.push(land2xNotice);
  // §98의3·5·6·7·8·§99의2 × 배율 초과 부수토지 — 감면 대상에 넣었거나(확인 안내) 뺀(§99의2 감면대상기존주택) 사실.
  const excessLandNotice = housingReductionExcessLandNotice({ eligibleId: incomeDeduction.eligibleId, input, splitDetail });
  if (excessLandNotice) warnings.push(excessLandNotice);
  // US-10·US-11·Q-30 (b) — 세율표·표1 연혁 미지원 고지(세액 불변). 장특은 실제 공제가 걸렸을 때만.
  warnings.push(...transferRateEraNotices({
    transferDate: effectiveInput.transferDate,
    propertyType: effectiveInput.propertyType,
    householdHousingCount: effectiveInput.householdHousingCount,
    redevelopmentRightCount: (effectiveInput.presaleRights ?? []).filter((r) => r.type === "redevelopment_right").length,
    hasLongTermDeduction: longTermHoldingDeduction > 0,
  }));
  const nblDeferralNotice = nblDeferralNoticeOf(taxResult, nblNoticeInputOf(effectiveInput, splitDetail));
  if (nblDeferralNotice) warnings.push(nblDeferralNotice);
  // D2(계획서 §12 D2-Q1) — 건물 상속·증여 전에 취득한 토지의 세율 기산이 건물 취득일로 정해져 구간이 갈린 사실 고지(세액 불변).
  const landBeforeBuildingNotice = landBeforeBuildingAcquisitionRateNotice(effectiveInput, splitDetail);
  if (landBeforeBuildingNotice) warnings.push(landBeforeBuildingNotice);
  // D2-4(계획서 §13 Q-D24-1) — 건물 취득가액 단서 2호 비교(영 §164⑦ 건물 몫 안분)가 돈 경우의 방법·한계 고지(세액 불변).
  // D1-H(계획서 transfer-house-land-163-9-2.plan.md) — 주택 부수토지 단서 2호 비교의 방법·한계 또는 비교하지 않은 사실(세액 불변).
  // 해석 (5) 구주택 멸실·신축 통산 — 파트별 세율 판정을 거쳤으면 두 구간·합산 개월과 확인 필요, 자산 단위 세율로 후퇴했으면 반영되지 않았다는 확인 필요(세액 불변).
  const rebuildNotice = landRebuildNoticeOf(effectiveInput, splitDetail);
  for (const n of [buildingSec164ApportionNotice(splitDetail), houseLandSec164Notice(effectiveInput, splitDetail), rebuildNotice]) if (n) warnings.push(n);
  steps.push(buildCalculatedTaxStep(taxResult, taxBase));

  // STEP 7.5 ~ 11/12: 산출세액 이후 단계 + 결과 조립 (transfer-tax-normal-return.ts)
  const result = buildNormalTransferTaxResult({
    longResidenceBasicBeforeReduction, longResidenceBasic,
    rentalHousingExceptionUnmetDetail: rheUnmet.detail,
    input,
    effectiveInput,
    rawInput,
    steps,
    taxResult,
    taxRateInput,
    parsedRates,
    multiHouseSurchargeResult,
    taxableGain,
    longTermHoldingDeduction,
    longTermHoldingRate,
    basicDeduction,
    taxBase,
    estimatedBase,
    transferIncomeBefore993,
    splitDetailForRate: splitDetail,
    new993PreliminaryResult,
    new99PreliminaryResult: incomeDeduction.new99Detail,
    unsold988PreliminaryResult: incomeDeduction.unsold988Detail,
    unsold987PreliminaryResult: incomeDeduction.unsold987Detail,
    unsold992PreliminaryResult: incomeDeduction.unsold992Detail,
    unsold983PreliminaryResult: incomeDeduction.unsold983Detail,
    unsold985PreliminaryResult: incomeDeduction.unsold985Detail,
    unsold986PreliminaryResult: incomeDeduction.unsold986Detail,
    unsold982PreliminaryResult: incomeDeduction.unsold982Detail,
    unsold984PreliminaryResult: incomeDeduction.unsold984Detail,
    unsold98PreliminaryResult: incomeDeduction.unsold98Detail,
    exemptionResult,
    warnings,
    transferGain,
    usedEstimated,
    estimatedDeduction,
    appliedExpenses,
    swapApplied,
    swapComparison,
    depreciationAmount,
    expropriationValuationDetail,
    auctionValuationDetail,
    housingExpropriationValuationDetail,
    nonBusinessLandJudgment,
    pre1990LandResult,
    carryoverDetail,
    inheritedAcquisitionStep,
    cbStep,
    cbNblPart,
    rental97LthdDetail,
    usageConversionDetail,
    lthdExclusionReason,
    nblPartLthd,
    fbLthdDetail,
    // 짝 부수토지 카드가 받는 표2 「1주택」 축 echo(S08-5 — `toHouseVerdict`) — L-3 게이트와 같은 술어.
    lthdTable2OneHouseAxis: resolveLthdTable2OneHouseAxis(lthdHouseInput, deemedOneHouseBy155),
    surchargeEcho: surchargeApplication,
    new994Detail,
    unsold989Detail,
    houseCountExclusionDetails,
    specialHouseExclusionDetail,
    transferBurdenedGiftBreakdown,
  });
  return longResidenceDeduction ? { ...result, longResidenceDeduction } : result;
}

/** 결과에 고지를 덧붙인다 — 이미 실린 문구는 다시 싣지 않는다. */
function withNotices(r: TransferTaxResult, notices: readonly string[]): TransferTaxResult {
  const fresh = notices.filter((n) => !(r.warnings ?? []).includes(n));
  return fresh.length > 0 ? { ...r, warnings: [...(r.warnings ?? []), ...fresh] } : r;
}
