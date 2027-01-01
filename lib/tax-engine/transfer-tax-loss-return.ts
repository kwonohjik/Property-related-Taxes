/**
 * 양도차손(또는 양도차익 0) 조기반환 — 「소득세법」 §92③3호 총결정세액 조립.
 *
 * 산출세액이 0이어도 **가산세는 남는다**. §114조의2②(환산가액 적용)는 산출세액 없이도
 * 부과되고, 국세기본법 §47의2~§47의4는 「초과신고한 환급세액」·「납부하지 아니한 세액」이
 * base라 결정세액과 독립이다(조심 2012서2857 — 통산으로 세액이 소멸해도 그 이전의
 * 과소신고·미납분 가산세는 유지된다).
 *
 * 🔑 이 경로는 **비과세 판정이 없었던 것이 아니다** — §89①3호 해당 여부·§159 명세·
 *    중과 판정 결과를 정상 경로와 똑같이 실어야 한다. 빠뜨리면 §97의2②2호 자동 판정이
 *    「B는 1세대1주택이 아니다」로 오판해 이월과세를 잘못 배제한다.
 *
 * `transfer-tax.ts`에서 분리했다(파일 크기 정책). **동작은 그대로**다 —
 * 지역변수를 인자로 받는 것 외에 바뀐 것이 없다.
 */
import { applyRate } from "./tax-utils";
import { calculateBuildingPenalty, resolveExtensionPenaltyBase } from "./transfer-tax-building-penalty";
import { mayHaveFiledLocalOnlyRelief } from "./transfer-amendment-2027";
import { computeAmendment } from "./transfer-tax-amendment";
import { emitPenaltySteps } from "./transfer-tax-penalty-steps";
import { computeLocalIncomePenalty, localIncomePenaltySteps } from "./transfer-tax-local-income-penalty";
import { resolveLTHDStartDate } from "./transfer-tax-lthd-start";
import { buildTransferResultDetails } from "./transfer-tax-finalize";
import { resolveSplitBuildingPenaltyAxis } from "./transfer-tax-building-penalty";
import { resolveSelfBuiltHousingPenaltyAxis, selfBuiltHousingEchoOf } from "./transfer-tax-self-built-housing-penalty";
import { TRANSFER } from "./legal-codes/transfer";
import type { RateClause } from "./transfer-tax-rate-clause";
import type { SurchargeRateClause } from "./transfer-tax-rate-clause";
import { surchargeReliefEcho } from "./transfer-tax-rate-clause";
import { appliedConversionStdPrice } from "./transfer-tax-expropriation-valuation";
import type { SurchargeApplication } from "./transfer-tax-surcharge-predicate";
import type { CalculationStep, TransferTaxInput, TransferTaxResult } from "./types/transfer.types";

export interface LossReturnArgs {
  /**
   * STEP 0.9+0.95 주택수 제외 상세 (§99의4·§98의9·보유 감면주택) — D4-08.
   * 산출세액이 0이어도 §99의4⑥ 3년 미보유 **추징 경고**는 남아야 한다
   * (`clawbackWarning`은 이 detail에만 존재해 다른 경로로 대체 노출되지 않는다).
   * 형제 경로 `buildExemptEarlyResult`는 처음부터 받고 있었고 이 경로만 빠져 있었다.
   */
  new994Detail?: TransferTaxResult["new994Detail"];
  unsold989Detail?: TransferTaxResult["unsold989Detail"];
  houseCountExclusionDetails: TransferTaxResult["houseCountExclusionDetails"];
  specialHouseExclusionDetail?: TransferTaxResult["specialHouseExclusionDetail"];
  input: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  estimatedBase: number;
  /**
   * [echo] 정상 반환(`transfer-tax-normal-return.ts`)이 싣는 양도차익 산출 표시값 — 표시 전용(세액 불변).
   * 빠뜨리면 신고서가 필요경비를 취득가액에 흡수하고 상세명세서 1단계가 환산 손실을 0 · 0 으로 찍는다(비과세 조기 반환 `transfer-tax-finalize.ts`가 먼저 겪은 사고).
   */
  gainEcho: {
    appliedExpenses: number;
    estimatedDeduction: number;
    swapApplied?: boolean;
    swapComparison?: TransferTaxResult["swapComparison"];
    expropriationValuationDetail?: TransferTaxResult["expropriationValuationDetail"];
    auctionValuationDetail?: TransferTaxResult["auctionValuationDetail"];
    housingExpropriationValuationDetail?: TransferTaxResult["housingExpropriationValuationDetail"];
    rawInput: TransferTaxInput;
  };
  steps: CalculationStep[];
  warnings: string[];
  transferGain: number;
  /**
   * 과세 양도차익(차손) — 다른 자산과 통산하는 몫. 1세대1주택 비과세·고가주택이면 차익 경로와 같은 `resolveTaxableGain`이 정한 값이다
   * (영 §160①의 「양도차익」에는 음수인 양도차손도 포함 — 조심2016부0323: 고가주택 차손은 기준금액 초과분만 통산). 없으면 `transferGain`.
   */
  taxableGain?: number;
  usedEstimated: boolean;
  /** [echo] §97③ 엔진이 취득가액에서 실제로 공제한 감가상각비 — 표시 전용(세액 불변). 비워 두면 집계 역산 필요경비가 `E − D`로 오염된다. */
  depreciationAmount?: number;
  exemptionResult: { isPartialExempt: boolean; exemptReason?: string; article89ExceptionApplied?: TransferTaxResult["article89ExceptionApplied"] };
  transferBurdenedGiftBreakdown: TransferTaxResult["transferBurdenedGiftBreakdown"];
  multiHouseSurchargeResult: Parameters<typeof buildTransferResultDetails>[0]["multiHouseSurchargeResult"];
  nonBusinessLandJudgment: Parameters<typeof buildTransferResultDetails>[0]["nonBusinessLandJudgment"];
  pre1990LandResult: Parameters<typeof buildTransferResultDetails>[0]["pre1990LandResult"];
  carryoverDetail: Parameters<typeof buildTransferResultDetails>[0]["carryoverDetail"];
  inheritedAcquisitionStep: Parameters<typeof buildTransferResultDetails>[0]["inheritedAcquisitionStep"];
  cbStep: Parameters<typeof buildTransferResultDetails>[0]["cbStep"];
  cbNblPart: Parameters<typeof buildTransferResultDetails>[0]["cbNblPart"];
  splitDetail: Parameters<typeof buildTransferResultDetails>[0]["splitDetail"];
  /**
   * 차손 자산의 **표시용** 세율·§104 호 (계획서 §10 결함 ③).
   * 세액은 전부 0이고 이 둘만 신고서 「세율」·「세율구분 코드」 열로 흘러간다.
   * 호출부(`transfer-tax.ts`)가 STEP 7과 같은 입력으로 `calcTax(0, …)`를 태워 만든다.
   */
  rateEcho?: { appliedRate: number; rateClause?: RateClause; rateSurchargeStatutoryExcluded?: boolean; surchargeShortTermClause?: SurchargeRateClause; surchargeReliefRate?: number; countedRightCount?: number };
  /** [echo] 이 자산에 푼 다주택 중과 판정 — 정상 반환과 같은 값. 짝 부수토지 카드가 `toHouseVerdict`로 받는다(차손 주택의 카드도 중과·장특 배제를 따른다). */
  surchargeEcho?: SurchargeApplication;
}

export function buildLossTransferTaxResult({
  input,
  effectiveInput,
  estimatedBase,
  gainEcho,
  steps,
  warnings,
  transferGain,
  taxableGain = transferGain,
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
  new994Detail,
  unsold989Detail,
  houseCountExclusionDetails,
  specialHouseExclusionDetail,
  rateEcho,
  surchargeEcho,
}: LossReturnArgs): TransferTaxResult {
  // ⚠️ acquisitionMethod 판정은 effectiveInput 기준 — finalize.ts penaltyBase와 동일 이유·동일 근거
  // (부담부증여는 §159 스텝이 정규화하나 원본 input에는 UI가 보존한 stale 산정방식이 남는다).
  let pb0 = effectiveInput.acquisitionMethod === "appraisal"
    ? (effectiveInput.appraisalValue ?? 0)
    : ((input.useEstimatedAcquisition || effectiveInput.usedEstimatedAcquisition)
        ? (estimatedBase || effectiveInput.estimatedBase || 0)
        : 0);
  // §114조의2 판정 축 — 손실(산출세액 0)에도 적용된다(법 §114의2②). 정상 경로 finalize와 **같은 축을 같은 순서로** 읽는다(dual-truth 방지):
  //    ① 토지·건물 분리 자산의 건물 파트(증축이면 증축부분 base) ② 일반건물 카드 ③ 부담부증여 §159 스텝.
  //    🔴 종전엔 ①을 빠뜨려 분리 취득 건물 파트가 환산·감정이어도 손실이면 가산세가 0이었다(실측 — 2026-10-16).
  const splitBuildingAxis = resolveSplitBuildingPenaltyAxis(splitDetail, effectiveInput.penaltyDonorBuilt ? effectiveInput : input);
  //    ④ 일체 주택 본인 신축의 환산·감정은 «해당 건물»분(Q-12) — 없으면 undefined 라 종전과 같다.
  const selfBuiltAxis = resolveSelfBuiltHousingPenaltyAxis(effectiveInput, splitDetail != null);
  const penaltyAxis = splitBuildingAxis ?? selfBuiltAxis ?? input.penaltyAxis ?? effectiveInput.penaltyAxis;
  if (penaltyAxis) pb0 = penaltyAxis.base;
  // §114조의2① 손실(산출세액 0, ②) 경로도 증축부분 한정 base 적용 — 정상 경로 finalize와 동일 헬퍼(dual-truth 방지).
  //   분리 취득의 건물 파트 축은 증축부분 base까지 정했다 — 다시 덮지 않는다(finalize와 같다).
  if (!splitBuildingAxis) {
    pb0 = resolveExtensionPenaltyBase(input, pb0, penaltyAxis ? undefined : effectiveInput.acquisitionMethod);
  }
  const pr0 = calculateBuildingPenalty(
    penaltyAxis ? { ...effectiveInput, acquisitionMethod: penaltyAxis.acquisitionMethod } : effectiveInput,
    pb0,
  );
  const pt0 = pr0?.penalty ?? 0;
  const selfBuiltEcho = selfBuiltHousingEchoOf(selfBuiltAxis, pt0);
  const lit0 = pt0 > 0 ? applyRate(pt0, 0.1) : 0;
  if (pt0 > 0) {
    steps.push({ label: "지방소득세", formula: `${pt0.toLocaleString("ko-KR")} × 10%`, amount: lit0, legalBasis: TRANSFER.LOCAL_INCOME_TAX });
  }
  /**
   * 🔑 **양도차손 경로도 국세기본법 §47의2~§47의4 가산세를 싣는다** (2026-08-13 F33).
   *
   * 「소득세법」 §92③3호는 양도소득 **총결정세액**을 「양도소득 결정세액에 제114조의2,
   * 제115조 및 「국세기본법」 제47조의2부터 제47조의4까지에 따른 가산세를 더하여」 계산하도록
   * 정한다. 종전 조기반환은 §114조의2만 싣고 국기법 가산세를 **통째로 버렸다** —
   * `penaltyDetail`이 undefined가 되어 산출근거 표시까지 사라졌다.
   *
   * 결정세액이 0이어도 base가 양수일 수 있는 축이 둘 있다:
   *   · §47의3① — 「초과신고한 **환급세액**」(`filingPenaltyDetails.excessRefundAmount`)
   *   · §47의4①1·2호 — 「납부하지 아니한 세액」·「초과환급받은 세액」(`delayedPaymentDetails.unpaidTax`)
   * 순수 차손이고 초과환급·미납이 없으면 `calculateFilingPenalty`가 base 0으로 0을 반환하므로
   * 종전과 값이 같다(조심 2012서2857 — 통산으로 세액이 소멸해도 그 이전의 과소신고·미납분
   * 가산세는 유지된다. 예정신고·납부의무는 확정신고·납부의무와 별개의 독립적 의무).
   *
   * ⚠️ **지방소득세 base는 §114조의2분(pt0)만이다** — 정상 경로(`transfer-tax-finalize.ts`
   *    STEP 10)·다건 집계(`transfer-tax-aggregate.ts`)와 같은 축을 유지한다. 신고불성실·
   *    납부지연분을 base에 넣으면 「지방세 산출세액 ≠ result.localIncomeTax」 불일치가 생긴다.
   *
   * §114조의2 step은 `emitPenaltySteps`가 「환산가액적용가산세 (§114조의2)」로 통합 emit한다
   * (정상 경로와 동일) — 종전의 별도 「신축·증축 가산세」 push는 여기서 중복이 되므로 없앴다.
   */
  const { penaltyDetail: lossPenaltyDetail, filingDelayedPenalty: lossFilingDelayed } =
    emitPenaltySteps(input, steps, 0, pt0, pb0, pr0?.note);
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55). 초과환급·미납이 있는 차손 신고에서만 0보다 크다.
  const lossLocalPenalty = computeLocalIncomePenalty(input.filingPenaltyDetails, lossPenaltyDetail, {
    delayed: input.delayedPaymentDetails,
    own: { determinedTax: 0, basisDelta: 0 },
  });
  if (lossLocalPenalty) steps.push(...localIncomePenaltySteps(lossLocalPenalty));
  const lossTotalTax = pt0 + lit0 + lossFilingDelayed + (lossLocalPenalty?.total ?? 0);
  if (lossTotalTax > 0) {
    steps.push({
      label: "총 납부세액",
      formula: `가산세 합계 ${(pt0 + lossFilingDelayed).toLocaleString("ko-KR")} + 지방소득세 ${lit0.toLocaleString("ko-KR")}${lossLocalPenalty && lossLocalPenalty.total > 0 ? ` + 지방소득세 가산세 ${lossLocalPenalty.total.toLocaleString("ko-KR")}` : ""}`,
      amount: lossTotalTax,
      legalBasis: TRANSFER.BUILDING_PENALTY,
    });
  }
  return {
    // D4-08 — 주택수 제외 상세를 결과에 싣는다(§99의4⑥ 추징 경고 보존).
    ...(new994Detail ? { new994Detail } : {}),
    ...(unsold989Detail ? { unsold989Detail } : {}),
    ...(houseCountExclusionDetails ? { houseCountExclusionDetails } : {}),
    ...(specialHouseExclusionDetail ? { specialHouseExclusionDetail } : {}),
    isExempt: false,
    /**
     * 🔑 **양도차손 경로에도 §89①3호 해당 여부를 실어야 한다** (2026-08-10 D-8).
     *
     * 이 조기반환은 「양도차익 ≤ 0」이라 세액이 0인 것이지 **비과세 판정이 없었던 것이
     * 아니다**. 빠뜨리면 §97의2②2호 자동 판정이 「B는 1세대1주택이 아니다」로 오판해
     * **이월과세를 잘못 배제**한다(anchor OH-2가 이 누락을 잡았다).
     */
    isPartialExempt: exemptionResult.isPartialExempt,
    // [F1] 경정 결과 양도차손(산출세액 0) → 조기반환. refund면 전액환급(determinedTax=0).
    // US-28 — 농특세 인자(3번째)를 넘기지 않는 것이 정답: 이 조기반환은 감면 산출 전에 반환해 정정 후 농특세가 항상 0이다.
    //   당초 농특세가 있었다면 기본값 0으로 환급 줄이 나온다(anchor transfer.route.amendment-rural-surtax-exempt-loss.us28).
    amendmentDetail: input.amendment ? computeAmendment(input.amendment, 0, 0, 0, mayHaveFiledLocalOnlyRelief([input])) : undefined,
    exemptReason: exemptionResult.exemptReason,
    ...(exemptionResult.article89ExceptionApplied ? { article89ExceptionApplied: exemptionResult.article89ExceptionApplied } : {}),
    warnings: warnings.length > 0 ? warnings : undefined,
    transferGain: transferGain,
    taxableGain,
    usedEstimatedAcquisition: usedEstimated,
    ...(usedEstimated ? { estimatedBase, estimatedDeduction: gainEcho.estimatedDeduction } : {}),
    // 환산 기준시가 echo — 정상 반환과 같은 게이트(분리 취득이면 파트별 echo가 대신한다)
    ...(effectiveInput.useEstimatedAcquisition && !splitDetail
      ? { estimatedStdPriceAtAcquisition: effectiveInput.standardPriceAtAcquisition, estimatedStdPriceAtTransfer: appliedConversionStdPrice(effectiveInput.standardPriceAtTransfer, gainEcho) }
      : {}),
    expenses: gainEcho.appliedExpenses,
    swapApplied: gainEcho.swapApplied,
    swapComparison: gainEcho.swapComparison,
    expropriationValuationDetail: gainEcho.expropriationValuationDetail,
    auctionValuationDetail: gainEcho.auctionValuationDetail,
    housingExpropriationValuationDetail: gainEcho.housingExpropriationValuationDetail,
    capitalExpenditureForDisplay: gainEcho.rawInput.capitalExpenditure ?? 0,
    ...(depreciationAmount ? { depreciationAmount } : {}),
    longTermHoldingDeduction: 0,
    lthdStartDate: resolveLTHDStartDate(effectiveInput),
    longTermHoldingRate: 0,
    basicDeduction: 0,
    taxBase: 0,
    // 세액은 0이지만 **적용 세율·호는 존재한다** — 신고서 「세율구분 코드」 열의 유일한 소스다.
    // 빠뜨리면 미등기 차손 자산이 `-`로 표시돼 적용 여부를 화면에서 판별할 수 없다(위 `rateEcho`).
    appliedRate: rateEcho?.appliedRate ?? 0,
    ...(rateEcho?.rateClause ? { rateClause: rateEcho.rateClause } : {}),
    // R-c10-01 — §104⑦ 후단에서 단기세율이 이긴 중과 대상 주택: 정상 반환과 같은 echo(신고서 ③ «중과 대상 단기» 코드 · 세액 무영향).
    ...(rateEcho?.surchargeShortTermClause ? { surchargeShortTermClause: rateEcho.surchargeShortTermClause } : {}),
    ...surchargeReliefEcho(rateEcho ?? {}),
    // R-c10-04 — 중과 판정이 산입한 조합원입주권·분양권 수(차손 부수토지 카드는 짝 주택 판정에서 받는다 · 신고서 ③ 코드 표시 전용 · 세액 무영향).
    ...(rateEcho?.countedRightCount ? { surchargeCountedRightCount: rateEcho.countedRightCount } : {}),
    // 부칙 제9270호 §14① 위기취득 세율 배제 — 정상 반환(`transfer-tax-normal-return.ts`)과 같은 echo. 없으면 다건 분류가 원시 플래그로 중과 세율군을 붙인다.
    ...(rateEcho?.rateSurchargeStatutoryExcluded ? { rateSurchargeStatutoryExcluded: true } : {}),
    ...(surchargeEcho ? { surchargeEcho } : {}),
    progressiveDeduction: 0,
    calculatedTax: 0,
    isSurchargeSuspended: false,
    reductionAmount: 0,
    determinedTax: 0,
    penaltyTax: pt0,
    penaltyBase: pt0 > 0 ? pb0 : 0,
    ...selfBuiltEcho,
    localIncomeTax: lit0,
    // 국기법 §47의2~§47의4분(lossFilingDelayed)은 지방소득세 base에 넣지 않는다 — 위 주석 참조.
    penaltyDetail: lossPenaltyDetail,
    ...(lossLocalPenalty ? { localIncomePenalty: lossLocalPenalty } : {}),
    totalTax: lossTotalTax,
    steps,
    /**
     * 🔴 **양도차손 경로에도 §159 명세를 싣는다** (2026-08-10 D-7a).
     *
     * 종전에는 이 조기반환에만 빠져 있어, 부담부증여로 양도차익이 0 이하가 되면
     * 결과 화면이 **산출근거를 통째로 잃었다**. 이월과세 증여세 상당액 산입(§97의2①3호)은
     * 한도까지 채우면 양도차익이 정확히 0이 되므로 이 경로를 **정상적으로** 탄다.
     */
    transferBurdenedGiftBreakdown,
    // 다건 집계도 차손 자산을 이 경로에 태운 뒤 세율을 다시 구한다 —
    // 정상 경로와 같은 정밀 판정을 쓰도록 여기서도 echo한다 (F01).
    multiHouseSurchargeEvaluation: multiHouseSurchargeResult,
    // 명부 없는 fallback 감면주택 배제(US-38) — 같은 이유로 echo
    ...(effectiveInput.surchargeExcludedByReduction ? { surchargeExcludedByReduction: true } : {}),
    ...buildTransferResultDetails({
      asset: effectiveInput,
      multiHouseSurchargeResult,
      nonBusinessLandJudgment,
      pre1990LandResult,
      carryoverDetail,
      inheritedAcquisitionStep,
      cbStep,
      cbNblPart,
      splitDetail,
    }),
  };
}
