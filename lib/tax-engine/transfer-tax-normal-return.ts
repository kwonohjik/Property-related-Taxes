/**
 * 정상 경로(산출세액 있음) 결과 조립 — STEP 7.5 ~ 11/12.
 *
 * `finalizeTransferTax`(감면·가산세·지방소득세·경정)를 부르고 그 반환을 `TransferTaxResult`
 * 형태로 펼친다. 계산은 하지 않는다 — **조립만** 한다.
 *
 * `transfer-tax.ts`에서 분리했다(파일 크기 정책 · 800줄 초과). 양도차손 경로의
 * `transfer-tax-loss-return.ts`와 짝을 이룬다. **동작은 그대로**다 — 지역변수를
 * 인자로 받는 것 외에 바뀐 것이 없다.
 */
import { finalizeTransferTax, buildTransferResultDetails } from "./transfer-tax-finalize";
import { publicExpropriationPartWiseNotice } from "./public-expropriation-reduction";
import { parcelReductionNotices } from "./transfer-tax-parcel-reduction-parts";
import { resolveLTHDStartDate } from "./transfer-tax-lthd-start";
import { UNSOLD_98_FLAT_RATE } from "./transfer-reductions/unsold-98-constants";
import { surchargeClauseBeatenByShortTerm, surchargeReliefEcho } from "./transfer-tax-rate-clause";
import { splitPartRateClauses } from "./transfer-tax-split-part-rate-clause";
import { laterLandExclusionCause } from "./transfer-tax-appurtenant-land";
import { laterLandRejudgedFrom } from "./transfer-tax-appurtenant-land";
import { appliedConversionStdPrice } from "./transfer-tax-expropriation-valuation";
import type { SurchargeApplication } from "./transfer-tax-surcharge-predicate";
import type { CalculationStep, TransferTaxInput, TransferTaxResult } from "./types/transfer.types";

type FinalizeArgs = Parameters<typeof finalizeTransferTax>[0];
type ResultDetailArgs = Parameters<typeof buildTransferResultDetails>[0];

export interface NormalReturnArgs extends FinalizeArgs {
  /** 표시 전용 자본적지출 — 파생 전 **원본** 입력을 쓴다 */
  rawInput: TransferTaxInput;
  exemptionResult: { isExempt?: boolean; isPartialExempt: boolean; exemptReason?: string; article89ExceptionApplied?: TransferTaxResult["article89ExceptionApplied"] };
  warnings: string[];
  transferGain: number;
  usedEstimated: boolean;
  estimatedDeduction: number;
  appliedExpenses: number;
  longTermHoldingRate: number;
  swapApplied: boolean | undefined;
  swapComparison: TransferTaxResult["swapComparison"];
  depreciationAmount: number | undefined;
  expropriationValuationDetail: TransferTaxResult["expropriationValuationDetail"];
  auctionValuationDetail: TransferTaxResult["auctionValuationDetail"];
  housingExpropriationValuationDetail: TransferTaxResult["housingExpropriationValuationDetail"];
  nonBusinessLandJudgment: ResultDetailArgs["nonBusinessLandJudgment"];
  pre1990LandResult: ResultDetailArgs["pre1990LandResult"];
  carryoverDetail: ResultDetailArgs["carryoverDetail"];
  inheritedAcquisitionStep: ResultDetailArgs["inheritedAcquisitionStep"];
  cbStep: ResultDetailArgs["cbStep"];
  cbNblPart: ResultDetailArgs["cbNblPart"];
  nblPartLthd: ResultDetailArgs["nblPartLthd"];
  fbLthdDetail: ResultDetailArgs["fbLthdDetail"];
  rental97LthdDetail: TransferTaxResult["rental97LthdDetail"];
  usageConversionDetail: TransferTaxResult["usageConversionDetail"];
  lthdExclusionReason: TransferTaxResult["lthdExclusionReason"];
  lthdTable2OneHouseAxis: boolean;
  lthdAppliedTable: TransferTaxResult["lthdAppliedTable"];
  lthdTable: TransferTaxResult["lthdTable"];
  surchargeEcho: SurchargeApplication;
  new994Detail: TransferTaxResult["new994Detail"];
  unsold989Detail: TransferTaxResult["unsold989Detail"];
  houseCountExclusionDetails: TransferTaxResult["houseCountExclusionDetails"];
  specialHouseExclusionDetail: NonNullable<TransferTaxResult["specialHouseExclusionDetail"]>;
  transferBurdenedGiftBreakdown: TransferTaxResult["transferBurdenedGiftBreakdown"];
  steps: CalculationStep[];
  /** ⑳ 호별·거주 요건 불성립 판정(`applied: false`) — 결과 카드가 「적용 불가 + 미충족 사유」를 보이게 싣는다(V-7 · 세액 불변). */
  rentalHousingExceptionUnmetDetail?: TransferTaxResult["rentalHousingExceptionDetail"];
}

/**
 * `housingLandExemptExclusion` echo — 전액 비과세 대상(`isExempt`)인데 STEP 3 `applyHousingLandExclusions`가 부수토지를 실제로 뗐는가.
 * 그 함수는 분리 결과(`splitDetail`)가 있어야 돌고, 배율 초과분을 떼면 `nonBusinessLandPart`를 남긴다. G-3 게이트는 같은 술어
 * (`laterLandExclusionCause`)다. 토지만 본인 × G-3은 비과세로 남는 몫이 없어(건물은 본인 신고분이 아니고 토지는 전부 과세) 싣지 않는다.
 */
function landExclusionEcho(
  isExempt: boolean,
  effectiveInput: TransferTaxInput,
  splitDetail: NormalReturnArgs["splitDetailForRate"],
): Pick<TransferTaxResult, "housingLandExemptExclusion"> {
  if (!isExempt || !splitDetail) return {};
  const excessLand = splitDetail.nonBusinessLandPart !== undefined;
  const laterCause = laterLandExclusionCause(effectiveInput);
  const laterLand = laterCause !== null;
  const landOnly = effectiveInput.selfOwns === "land_only";
  const extensionLand = splitDetail.extensionLandPart !== undefined;
  const rejudgedFrom = laterCause === "residence" ? laterLandRejudgedFrom(effectiveInput) : undefined;
  if (!excessLand && !laterLand && !extensionLand) return {};
  if (landOnly && laterLand) return {};
  return {
    housingLandExemptExclusion: {
      excessLand,
      laterLand,
      // 원인 — 보유요건 미달은 키 없음(종전), 거주요건 미달만 싣는다
      ...(laterCause === "residence" ? { laterLandCause: laterCause } : {}),
      // 동일세대라 증여자·피상속인 취득일부터 다시 센 결론일 때만
      ...(rejudgedFrom ? { laterLandRejudgedFrom: rejudgedFrom } : {}),
      ...(landOnly ? { landOnly: true as const } : {}),
      ...(extensionLand ? { extensionLand: true as const } : {}),
    },
  };
}

export function buildNormalTransferTaxResult(args: NormalReturnArgs): TransferTaxResult {
  const {
    effectiveInput,
    rawInput,
    steps,
    taxResult,
    multiHouseSurchargeResult,
    taxableGain,
    longTermHoldingDeduction,
    longTermHoldingRate,
    basicDeduction,
    taxBase,
    estimatedBase,
    splitDetailForRate,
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
    nblPartLthd,
    fbLthdDetail,
    rental97LthdDetail,
    usageConversionDetail,
    lthdExclusionReason,
    lthdTable2OneHouseAxis,
    lthdAppliedTable,
    lthdTable,
    surchargeEcho,
    new994Detail,
    unsold989Detail,
    houseCountExclusionDetails,
    specialHouseExclusionDetail,
    transferBurdenedGiftBreakdown,
    rentalHousingExceptionUnmetDetail,
  } = args;
  // STEP 7.5 ~ 11/12: 산출세액 이후 단계 통합 (transfer-tax-finalize.ts)
  const finalize = finalizeTransferTax(args);
  // 5B — §77 「소급 2년 이전 취득」 요건을 토지·건물 파트별로 판정해 감면대상을 한 파트로 한정했으면 확인 필요 고지.
  const partWiseNotice = publicExpropriationPartWiseNotice(finalize.publicExpropriationDetail);
  if (partWiseNotice) warnings.push(partWiseNotice);
  warnings.push(...parcelReductionNotices(finalize, finalize.reductionTypeApplied)); // §77의2·§77의3 — 토지·건물별 판정
  const {
    new993FinalResult,
    new99FinalResult,
    unsold988FinalResult,
    unsold987FinalResult,
    unsold992FinalResult,
    unsold983FinalResult,
    unsold985FinalResult,
    unsold986FinalResult,
    unsold982FinalResult,
    unsold984FinalResult,
    unsold98FinalResult,
    reductionAmount,
    reductionType,
    reductionTypeApplied,
    reducibleIncome,
    aggregateReductionRate,
    reducibleIncomeBuckets,
    newHousingReductionDetail,
    publicExpropriationDetail,
    // §77의3·§77의2 — finalize가 필수로 돌려주는데 종전에는 이 두 키만 구조분해에서 빠져
    // 결과에 실리지 않았다(TransferTaxResult가 optional이라 TS가 못 잡는다). 그 결과
    // 상세 카드·다건 breakdown·별지84호 부표 1 ⑲가 모두 undefined를 받았다.
    gbDesignatedLandDetail,
    publicRentalLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97TaxDetail,
    determinedTax,
    penaltyTax,
    penaltyBase,
    selfBuiltHousingPenalty,
    localIncomeTax,
    localIncomeTaxDetail,
    penaltyDetail,
    // 농특세 총액 — 구조분해에서 빠뜨리면 조용히 소실된다(위 §77의3·§77의2와 같은 사고).
    ruralSurtax,
    ruralSurtaxDelayedPenalty,
    localIncomePenalty,
    totalTax,
    amendmentDetail,
  } = finalize;
  return {
    isExempt: false,
    // §89①3호 각 목에는 해당하나 12억 초과분만 과세되는 상태(고가주택). D-8 ②2호 판정이 읽는다.
    isPartialExempt: exemptionResult.isPartialExempt,
    // 전액 비과세 대상인데 부수토지 제외(G-2·G-3)·PHD로 조기반환하지 않은 경우 — §97의2②2호 판정(split 파트 이월과세)이 읽는다.
    ...(exemptionResult.isExempt ? { isExemptCore: true as const } : {}),
    ...landExclusionEcho(exemptionResult.isExempt === true, effectiveInput, splitDetailForRate),
    exemptReason: exemptionResult.exemptReason,
    ...(exemptionResult.article89ExceptionApplied ? { article89ExceptionApplied: exemptionResult.article89ExceptionApplied } : {}),
    warnings: warnings.length > 0 ? warnings : undefined,
    transferGain,
    taxableGain,
    usedEstimatedAcquisition: usedEstimated,
    estimatedBase: usedEstimated ? estimatedBase : undefined,
    estimatedDeduction: usedEstimated ? estimatedDeduction : undefined,
    estimatedStdPriceAtAcquisition: effectiveInput.useEstimatedAcquisition && !splitDetailForRate ? effectiveInput.standardPriceAtAcquisition : undefined,
    estimatedStdPriceAtTransfer: effectiveInput.useEstimatedAcquisition && !splitDetailForRate ? appliedConversionStdPrice(effectiveInput.standardPriceAtTransfer, args) : undefined,
    expenses: appliedExpenses,
    swapApplied,
    swapComparison,
    depreciationAmount,
    expropriationValuationDetail,
    auctionValuationDetail,
    housingExpropriationValuationDetail,
    capitalExpenditureForDisplay: rawInput.capitalExpenditure ?? 0,
    longTermHoldingDeduction,
    longTermHoldingRate,
    // 부분 비사업용 파트별 장특이면 대표 보유기간·공제율은 «그 밖의 파트» 것이다(비사업용 파트의 2016.1.1. 기산은 echo `nblPartLthd`가 말한다).
    lthdStartDate: resolveLTHDStartDate(nblPartLthd ? { ...effectiveInput, isNonBusinessLand: false } : effectiveInput),
    basicDeduction,
    taxBase,
    appliedRate: taxResult.appliedRate,
    progressiveDeduction: taxResult.progressiveDeduction,
    calculatedTax: taxResult.calculatedTax,
    surchargeType: taxResult.surchargeType,
    surchargeRate: taxResult.surchargeRate,
    isSurchargeSuspended: taxResult.surchargeSuspended,
    // 정밀 판정이 없으면 fallback 술어의 같은 판정(부칙 제9270호 §14① — US-08) — 다건 §104⑤ 그룹 분류가 읽는다.
    rateSurchargeStatutoryExcluded: multiHouseSurchargeResult?.rateSurchargeStatutoryExcluded ?? surchargeEcho.rateSurchargeStatutoryExcluded,
    // 취득 경위(같은 세대원 증여·상속 · 상가 원조합원)가 위기취득 세율 배제를 막았다는 echo(집행기준 104-0-9·10 · 세액 불변)
    ...(surchargeEcho.crisisOriginBar ? { crisisOriginBar: surchargeEcho.crisisOriginBar } : {}),
    ...(effectiveInput.surchargeExcludedByReduction ? { surchargeExcludedByReduction: true } : {}),
    // 조특법 세율 특칙(§98①1호 20% · §98의3④·§98의5③·§98의6③) 주입 echo — 다건 집계가 그룹 세액에서 되살린다(리뷰 US-39)
    // 20%는 중과(§104⑦)가 우선(Q-11 b)이라 실제로 20%가 적용된 경우에만 싣는다.
    ...(args.taxRateInput.forceFlatRate20 && taxResult.appliedRate === UNSOLD_98_FLAT_RATE && !taxResult.surchargeRate && taxResult.progressiveDeduction === 0
      ? { rateSpecialInjected: { kind: "flat_rate_20" as const } }
      : args.taxRateInput.suppressShortTermRate
        ? { rateSpecialInjected: { kind: "suppress_short_term" as const, by: args.taxRateInput.suppressShortTermRateBy } }
        : {}),
    // houses[] 정밀 판정 원본 echo — 다건 집계가 자산별 세액을 다시 구할 때 **같은 판정**을
    // 쓰도록 그대로 싣는다(표시용 multiHouseSurchargeDetail에는 surchargeApplicable·
    // surchargeType·isSurchargeSuspended가 없어 재사용할 수 없다). 세액 로직 불변 — F01.
    multiHouseSurchargeEvaluation: multiHouseSurchargeResult,
    nblSurchargeExcluded: taxResult.nblSurchargeExcluded,
    nblSurchargeExcludedBy: taxResult.nblSurchargeExcludedBy,
    /**
     * 엔진이 실제로 적용한 §104① 호(「승자」) — 신고서 ③ 세율구분 코드의 단일 소스.
     *
     * 표시 쪽에서 자산종류·보유기간·중과유형으로 호를 **다시 유도하면 이중 진실**이 된다.
     * §104① 후단·§104⑦ 후단 비교의 승자는 엔진만 알기 때문이다.
     */
    rateClause: taxResult.rateClause,
    ...(taxResult.specialRateBasis ? { specialRateBasis: taxResult.specialRateBasis } : {}),
    ...(taxResult.nonBusinessLandShortTerm ? { nonBusinessLandShortTerm: true } : {}),
    // R-c10-01 — §104⑦ 후단에서 단기세율이 이긴 중과 대상 주택: 신고서 ③ 코드가 «중과 대상 단기»(1-82·1-84 등)로 적도록 후보 호를 싣는다(세액 무영향).
    ...withSurchargeShortTermClause(taxResult),
    // 파트별 세율(§104⑤) 자산의 파트 호 — 신고서 ③ 파트 열·합계 열 표시 전용(세액 무영향). `rateClause`는 위 그대로다(그룹 키).
    ...withSplitPartRateClauses(taxResult.splitPartDetail),
    shortTermNote: taxResult.shortTermNote,
    reductionAmount,
    reductionType,
    reductionTypeApplied,
    reducibleIncome,
    aggregateReductionRate,
    reducibleIncomeBuckets,
    determinedTax,
    penaltyTax,
    penaltyBase,
    ...(selfBuiltHousingPenalty ? { selfBuiltHousingPenalty } : {}),
    localIncomeTax,
    ...(localIncomeTaxDetail ? { localIncomeTaxDetail } : {}),
    ruralSurtax,
    ...(ruralSurtaxDelayedPenalty ? { ruralSurtaxDelayedPenalty } : {}),
    ...(localIncomePenalty ? { localIncomePenalty } : {}),
    totalTax,
    steps,
    ...buildTransferResultDetails({
      asset: effectiveInput,
      multiHouseSurchargeResult,
      nonBusinessLandJudgment,
      pre1990LandResult,
      carryoverDetail,
      inheritedAcquisitionStep,
      cbStep,
      cbNblPart,
      nblPartLthd,
      fbLthdDetail,
      splitDetail: splitDetailForRate,
    }),
    newHousingReductionDetail,
    publicExpropriationDetail,
    gbDesignatedLandDetail,
    publicRentalLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97LthdDetail,
    usageConversionDetail,
    lthdExclusionReason,
    lthdTable2OneHouseAxis,
    lthdAppliedTable,
    ...(lthdTable ? { lthdTable } : {}),
    surchargeEcho,
    rental97TaxDetail,
    new994Detail,
    unsold989Detail,
    houseCountExclusionDetails,
    penaltyDetail,
    amendmentDetail,
    new993Detail: new993FinalResult,
    new99Detail: new99FinalResult,
    unsold988Detail: unsold988FinalResult,
    unsold987Detail: unsold987FinalResult,
    unsold992Detail: unsold992FinalResult,
    unsold983Detail: unsold983FinalResult,
    unsold985Detail: unsold985FinalResult,
    unsold986Detail: unsold986FinalResult,
    unsold982Detail: unsold982FinalResult,
    unsold984Detail: unsold984FinalResult,
    unsold98Detail: unsold98FinalResult,
    specialHouseExclusionDetail:
      specialHouseExclusionDetail.entries.length > 0 ? specialHouseExclusionDetail : undefined,
    transferBurdenedGiftBreakdown,
    ...(rentalHousingExceptionUnmetDetail ? { rentalHousingExceptionDetail: rentalHousingExceptionUnmetDetail } : {}),
  };
}

/** `surchargeShortTermClause` echo — 값이 있을 때만 싣는다(없으면 키 자체를 두지 않는다). */
function withSplitPartRateClauses(d: Parameters<typeof splitPartRateClauses>[0]) {
  const c = splitPartRateClauses(d);
  return c ? { splitPartRateClauses: c } : {};
}

function withSurchargeShortTermClause(t: Parameters<typeof surchargeClauseBeatenByShortTerm>[0] & { surchargeReliefRate?: number }) {
  const c = surchargeClauseBeatenByShortTerm(t);
  return { ...(c ? { surchargeShortTermClause: c } : {}), ...surchargeReliefEcho(t) };
}
