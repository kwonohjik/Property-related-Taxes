/**
 * STEP 2.5 헬퍼 — 장기임대주택 보유자 거주주택 비과세 특례 (소령 §155⑳ + §161)
 *
 * transfer-tax.ts의 800줄 제한 준수를 위해 분리. 순수 함수 (DB 호출 없음).
 *
 * applied=true 시 TransferTaxResult를 반환(호출측이 즉시 return) — STEP 3 이후를 건너뜀.
 * applied=false 시 steps에 미적용 사유만 기록하고 null 반환(호출측 일반 경로 계속).
 *
 * 법령 근거: 소득세법 시행령 §155⑳ + §161
 */

import { calculateHoldingPeriod, truncateToWon } from "./tax-utils";
import { localIncomeTaxDetailEcho, localIncomeTaxFormula, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import { TRANSFER_RENTAL_HOUSING } from "./legal-codes/transfer";
import { TRANSFER } from "./legal-codes/transfer";
import { calculateRentalHousingException } from "./transfer-tax/rental-housing-exception";
import type { EligibilityResult, RentalHousingExceptionInput } from "./transfer-tax/rental-housing-exception";
import {
  rentalHousingBasisOf,
  rentalHousingBasisShort,
} from "./transfer-tax/rental-housing-exception/display-labels";
import { resolveHighValueHouseThreshold, resolveHighValuePriceCheck } from "./one-house/threshold";
import { qualifiesWinWinRental } from "./transfer-tax-exemption-requirements";
import {
  buildEligibilityContext,
  rentalResidenceConsolidationText,
  rentalUnmetReasonText,
} from "./transfer-tax-rental-housing-judge";
import type {
  TransferTaxInput,
  CalculationStep,
  TransferTaxResult,
} from "./types/transfer.types";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { RentalHousingExceptionResult } from "./transfer-tax/rental-housing-exception/types";
import { buildGateUnmetDetail, withGateUnmet } from "./transfer-tax/rental-housing-exception/gate-unmet";
import {
  RENTAL_ARTICLE_89_2_GATE_REASON,
  type RentalArticle89Clause2Gate,
} from "./transfer-tax/rental-housing-exception/article-89-2-gate";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import { calcTaxWithLocal } from "./transfer-tax-rate-calc";
import type { ParsedRates } from "./transfer-tax-helpers";
import { emitPenaltySteps } from "./transfer-tax-helpers";
import { buildMultiHouseSurchargeDetail } from "./transfer-tax-helpers";
import { resolveLTHDStartDate } from "./transfer-tax-finalize";
import { mayHaveFiledWithRelief } from "./transfer-amendment-2027";
import { computeAmendment } from "./transfer-tax-amendment";
import { computeRuralSurtaxDelayedPenalty, ruralSurtaxDelayedPenaltyStep } from "./transfer-tax-rural-surtax-penalty";
import {
  computeLocalIncomePenalty,
  localIncomePenaltySteps,
} from "./transfer-tax-local-income-penalty";
import { resolveRentalResidenceComposition } from "./transfer-tax-rental-residence-composition";
import { splitAppurtenantExcess, splitLaterAcquiredLand, buildRentalPartRateDetail, toNonBusinessLandPart, resolveClause5Tax, buildRentalHighValueExcessRuling } from "./transfer-tax-rental-housing-nbl-split";
import { resolveSplitAwareTax } from "./transfer-tax-split-rate";
import { applyRentalHousingReductions } from "./transfer-tax-rental-housing-reductions";
import { RENTAL_HOUSING_INCOME_DEDUCTION_ORDER_NOTICE, finalizeRentalHousingIncomeDeduction, resolveRentalHousingIncomeDeduction } from "./transfer-tax-rental-housing-income-deduction";
import { buildRentalLthdParts } from "./transfer-tax-rental-housing-lthd-parts";
import { rentalLandHoldingResidence } from "./transfer-tax-rental-housing-lthd-parts";
import { pushRentalLthdDisplaySteps } from "./transfer-tax-rental-housing-lthd-parts";
import { resolveExemptionRequirementResidenceMonths } from "./one-house/residence-months";
import { resolveRateResidenceMonths, spouseResidenceBlankTextOf, spouseResidenceEchoOf, withSpouseResidenceIfLived } from "./one-house/spouse-carryover-residence";
import {
  rentalResidenceProvisoLabel,
  rentalResidenceProvisoNotice,
  rentalResidenceRequirementHoldYears,
} from "./one-house/rental-residence-holding-proviso";
import { landRebuildNoticeOf } from "./transfer-tax-rebuild-notice";
import { landOnlyRateInput } from "./land-only-owner-household";
import { landOnlyAppurtenantHouseYears } from "./land-only-owner-household";
import { resolveSurchargeApplication } from "./transfer-tax-surcharge-predicate";
import { showsSurchargeJudgment } from "./transfer-tax-surcharge-predicate";
import { qualifiesRentalResidenceDeeming } from "./transfer-tax-surcharge-house-set";
import { RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE } from "./transfer-tax-rental-housing-step-notices";
import { buildRentalSpecialNotices } from "./transfer-tax-rental-housing-step-notices";
import { pushRentalTaxStageSteps } from "./transfer-tax-rental-housing-step-notices";
import { isMultiHouseLthdExclusionEra } from "./data/lthd-multi-house-exclusion-era";
import { surchargeClauseBeatenByShortTerm, surchargeReliefEcho } from "./transfer-tax-rate-clause";
import { splitPartRateClauses } from "./transfer-tax-split-part-rate-clause";
import type { AppurtenantCardPhrp } from "./appurtenant-card-phrp";

// 요건 판정·조기반환 게이트는 800줄 정책으로 분리 — 기존 import 경로 호환 재export.
export {
  isPrhpScenarioB,
  judgeRentalHousingEligibility,
  buildRentalPeriodPendingNotice,
  rentalNoticesForEarlyReturn,
  canEarlyReturnPrhp,
} from "./transfer-tax-rental-housing-judge";

export interface RentalHousingStepArgs {
  /** carryover 등 보정 완료된 유효 입력 */
  effectiveInput: TransferTaxInput;
  /** 원본 입력 (가산세 입력 filingPenaltyDetails/delayedPaymentDetails 참조용) */
  input: TransferTaxInput;
  /** 양도차익 (STEP 2 결과) */
  transferGain: number;
  /** 환산취득가 사용 여부 */
  usedEstimated: boolean;
  /** [echo] §97③ 엔진이 취득가액에서 실제로 공제한 감가상각비 — 표시 전용(세액 불변). */
  depreciationAmount?: number;
  /** [echo] 엔진이 실제 적용한 필요경비(자본적지출+양도비 / 환산이면 개산공제) — 표시 전용(세액 불변). */
  appliedExpenses: number;
  /** 환산취득가 (분리 표기용) */
  estimatedBase: number;
  /** 개산공제 (분리 표기용) */
  estimatedDeduction: number;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  /**
   * 토지·건물 분리 계산 결과 (STEP 2). 주택 부수토지 **배율 초과분**을 비사업용 토지로
   * 분리(§104의3①5호)하려면 토지분 양도차익이 필요하다 — 없으면 분리하지 않는다.
   */
  splitDetail?: SplitGainResult;
  /** 계산 단계 배열 (push 부수효과) */
  steps: CalculationStep[];
  /**
   * §163⑨ 상속·증여 취득가액 의제 판정 결과 (STEP 0.45) — A19(2026-09-02).
   * 이 step은 조기반환이라 `finalizeTransferTax:604-605`를 타지 않는다. 넘겨받지 않으면
   * `inheritedAcquisitionDetail`·`inheritedHouseValuationDetail` 두 필드가 함께 사라져
   * `ReductionDetailCards`가 통째로 렌더되지 않는다. 세액 불변(표시 전용).
   */
  inheritedAcquisitionStep?: {
    result?: TransferTaxResult["inheritedAcquisitionDetail"];
    houseValuationResult?: TransferTaxResult["inheritedHouseValuationDetail"];
  };
  /** §99의4·§98의9 「취득 전 보유 주택」 판정 기준일 — STEP 0.9와 같은 값(세대 구성 판정의 조특법 제외용) */
  generalHouseAcquisitionDate?: Date;
  /** 판정 엔진이 다른 특례로 비과세·부분 비과세를 냈는가 — 그러면 세대 구성 「확인 필요」를 싣지 않는다(결론을 가르지 않는다 · composition-revoke Q-3) */
  otherExemptionStands?: boolean;
  /** 그 다른 특례의 비과세 사유 — ⑳ 불성립 B를 영 §154⑩으로 안분할 때 고지·전액 비과세 사유에 쓴다 */
  otherExemptReason?: string;
  /** N-01 — ⑳ 경로의 §89② 판정(`resolveRentalArticle89Clause2Gate`). `excluded`면 특례를 적용하지 않고 일반 경로로 넘긴다. */
  article89Clause2Gate?: RentalArticle89Clause2Gate;
  /**
   * [echo] STEP 0.9 보유 감면주택 주택수 제외(§89①3호 의제) 판정 — `SpecialHouseExclusionDetailCard`가 읽는다.
   * 이 step은 조기반환이라 넘겨받지 않으면 단건·다건 결과 화면에서 카드가 사라진다(`inheritedAcquisitionStep`과
   * 같은 이유). 세액 불변(표시 전용).
   */
  specialHouseExclusionDetail?: TransferTaxResult["specialHouseExclusionDetail"];
  /** [echo] STEP 0.9 §99의4·§98의9 주택수 제외 판정 — `New994DetailCard`·`Unsold989DetailCard`가 읽는다(위와 같은 이유 · 세액 불변). */
  new994Detail?: TransferTaxResult["new994Detail"];
  unsold989Detail?: TransferTaxResult["unsold989Detail"];
  houseCountExclusionDetails?: TransferTaxResult["houseCountExclusionDetails"];
  /**
   * 호별·거주 요건 불성립으로 이 step이 `null`(일반 경로 계속)을 돌려줄 때 그 판정(`applied: false`)을 담는 출구.
   * `null`은 「적용 안 함」만 알려서, 불성립 사유가 접힌 계산 과정(`steps`)에만 남고 결과 카드가 없었다(V-7) —
   * 호출부가 이 값을 최종 결과의 `rentalHousingExceptionDetail`로 싣는다. 세액 불변(표시 전용).
   */
  unmetOut?: { detail?: RentalHousingExceptionResult };
  /**
   * 함께 양도 부수토지 카드가 짝 주택의 ⑳ B(§161 안분)를 따를 때(`appurtenant-card-phrp.ts` · 사용자 결정 2026-12-23 A) — 짝 주택이 이미 지난
   * 세대 구성·§89② 게이트를 다시 보지 않고 요건 판정은 짝 주택의 것을 쓴다. 장특 파트는 카드 자신의 보유·거주다.
   */
  appurtenantCardPhrp?: AppurtenantCardPhrp;
}

/**
 * §155⑳ 특례가 쓰는 **12억 고가주택 판정·안분 분모**(`calculateRentalHousingException`의 `S`).
 *
 * 이 저장소의 12억 분모 정본은 「물건 전체 양도가액」이다 —
 * `calcOneHouseProration`(`transfer-tax-helpers.ts`) · `resolveTaxableGain`(`transfer-tax-taxable-gain.ts`) ·
 * `checkExemption`(`transfer-tax-exemption.ts`)이 모두 같은 축을 쓴다. 지분 모드는 `transferPrice`에
 * **본인 지분 안분액**을 싣고 총 물건가는 `totalPropertyTransferPrice`로 따로 전달한다
 * (`lib/calc/transfer-tax-api.ts` 지분 분기).
 *
 * 종전에는 이 경로만 `transferPrice`를 그대로 봐서, 총 20억 물건의 1/2 지분(본인 10억)이
 * 12억 이하로 판정돼 RH-A1(전액 비과세)로 빠졌다 — 일반 경로는 같은 입력에서 부분과세였다.
 *
 * 부담부증여(`burdenedGiftDenominator` — 소령 §159 해석 B: 분모 = 증여가액 C)도 정본 체인
 * `resolveHighValuePriceCheck`(`one-house/threshold.ts`)의 1순위로 위임한다. 「소득세법 시행령」 §155⑳은
 * 거주주택을 「1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용」하므로 12억 판정·안분 분모는
 * 일반 1세대1주택 경로(`calcOneHouseProration`)와 같은 C여야 한다. 종전에는 이 경로만 `transferPrice`(= §159
 * 채무 안분 양도가액 B)를 봐서, 증여 15억·채무 3억 거주주택이 RH-A1 전액 비과세로 빠졌다(1h-G1-1).
 */
function resolveHighValueDenominator(effectiveInput: TransferTaxInput): number {
  return resolveHighValuePriceCheck(effectiveInput);
}

/**
 * STEP 2.5: 장기임대주택 거주주택 비과세 특례 처리.
 * gain 계산 완료 후 호출. 호출측은 `if (effectiveInput.rentalHousingException?.applyException)` 가드 후 호출.
 */
/**
 * D-2 — 다주택 중과가 붙는 주택은 장기보유특별공제 대상에서 빠진다(소득세법 §95② 괄호 「제104조제7항 각 호에 따른 자산은 제외」).
 * 일반 경로는 L-1(`transfer-tax-lthd.ts`)이 같은 조건으로 배제한다. 계획서 `docs/00-pm/rental-155-20-review-fixes.plan.md` PR-2.
 */
export const RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE =
  "다주택 중과세율을 적용하는 주택이라 장기보유특별공제를 적용하지 않았습니다(소득세법 §95② — 제104조제7항 각 호에 따른 자산은 공제 대상에서 제외).";

export function runRentalHousingExceptionStep(
  args: RentalHousingStepArgs,
): TransferTaxResult | null {
  const {
    effectiveInput, input, transferGain, usedEstimated, depreciationAmount, appliedExpenses,
    estimatedBase, estimatedDeduction, parsedRates, multiHouseSurchargeResult, splitDetail, steps,
    inheritedAcquisitionStep, generalHouseAcquisitionDate, specialHouseExclusionDetail,
    new994Detail, unsold989Detail, houseCountExclusionDetails,
  } = args;

  /**
   * 소득세법 §91① — 미등기양도자산에는 「이 법 또는 이 법 외의 법률 중 양도소득에 대한 소득세의
   * **비과세**에 관한 규정」을 적용하지 않는다. §155⑳(거주주택 비과세 특례)도 비과세 규정이다.
   *
   * 🔴 F-8(2026-09-19): 일반 경로의 §91① 게이트는 `checkExemption` 진입부에만 있어, 이 특례 경로는
   *    미등기여도 그대로 적용됐다(15억 거주주택 25,179,000 vs 법령 308,000,000 · 10억은 전액 비과세 0 — mock 세율).
   *    적용 불가로 돌려 일반 과세 경로(미등기 70%·장특·기본공제 배제)로 넘긴다.
   */
  if (effectiveInput.isUnregistered) {
    if (args.unmetOut) args.unmetOut.detail = buildGateUnmetDetail(effectiveInput.rentalHousingException!, ["미등기양도자산에는 비과세 규정을 적용하지 않습니다 (소득세법 §91①)."]);
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 적용 불가",
      formula: "미등기양도자산에는 비과세 규정을 적용하지 않습니다",
      amount: 0,
      legalBasis: TRANSFER.EXEMPTION_UNREGISTERED_EXCLUSION,
    });
    return null;
  }

  /**
   * S06-2 — **1세대 게이트**. 「소득세법 시행령」 §155⑳ 본문의 주체는 「…그 밖의 1주택을 국내에 소유하고 있는 **1세대가**」이고
   * 효과는 「제154조제1항을 적용한다」다 — §154①도 「1세대가 양도일 현재 국내에 1주택을 보유」를 요건으로 한다(MST 290841).
   * 1세대가 아니면 ⑳도 §154①도 적용할 수 없어 일반 경로로 돌린다(`checkExemption`의 `!isOneHousehold` 즉시 과세와 같은 결론 —
   * 설계서 OH-16b). 종전에는 이 게이트가 없어 같은 입력을 판정 메뉴는 과세, 계산기는 전액 비과세(표2까지)로 답했다.
   * ⑤ 거주기간 카드(③)는 게이트하지 않는다 — 1세대 OFF에서 그 카드가 거주기간의 유일한 입력 경로다.
   */
  if (!effectiveInput.isOneHousehold) {
    if (args.unmetOut) args.unmetOut.detail = buildGateUnmetDetail(effectiveInput.rentalHousingException!, ["1세대 요건을 충족하지 않습니다 — 장기임대주택 거주주택 특례는 1세대가 거주주택을 양도하는 경우에 적용합니다."]);
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 적용 불가",
      formula: "1세대 요건을 충족하지 않아 적용하지 않습니다 — 장기임대주택 거주주택 특례는 1세대가 거주주택을 양도하는 경우에 적용합니다",
      amount: 0,
      legalBasis: TRANSFER_RENTAL_HOUSING.PIT_RD_155_20,
    });
    return null;
  }

  /**
   * E-14h — 「장기임대주택 … 과 **그 밖의 1주택**」. 종전에는 세대 구성을 보지 않아 거주 + 임대 + 다른 일반주택
   * (특례 불성립)에도 특례를 적용했다. 중과 배제 ① 요소와 **같은 판정**이다(`resolveRentalResidenceComposition`).
   * 판정 보류(`undetermined` — 명부 없음 · 그 밖의 주택 0채)는 종전 동작(적용)을 유지한다. 명부 없이 「그 밖의 주택」
   * 1채의 특례 해당 여부를 모르거나, 다른 특례와의 겹침을 인정한 해석이 확인되지 않으면(§155③·⑦1·2호 · §99의2·
   * §99의4 외 조특법 제외) 불성립으로 계산한다(사용자 결정 2026-10-04 — 「확인 필요」는 아래 `rhe`가 나머지
   * 요건을 모두 충족해 그것이 결론을 가를 때만).
   */
  const composition = resolveRentalResidenceComposition(effectiveInput, parsedRates, generalHouseAcquisitionDate);

  const holdPeriod = calculateHoldingPeriod(effectiveInput.acquisitionDate, effectiveInput.transferDate);
  // 장기보유특별공제 보유 연수 — 본인 보유(취득일부터). 아래 요건 보유 연수(단서 반영)와 섞지 않는다.
  const holdYears = holdPeriod.years;
  // §155⑳ 요건 판정의 거주주택 보유 연수 — §154① 단서 1호·2호가목·3호가 보유 2년을 풀면 2년(판정 함수와 같은 leaf).
  const requirementHoldYears = rentalResidenceRequirementHoldYears(effectiveInput);
  // 표2 공제율의 거주분 — 본인 거주(상속개시일·증여일부터 · 배우자 이월과세를 적용하면 증여 전 거주 포함). 아래 요건 판정 개월과 섞지 않는다.
  const liveYears = Math.floor(resolveRateResidenceMonths(effectiveInput) / 12);
  // §155⑳1호 「거주기간 2년」 요건 — 증여·상속 전 동일세대로 거주한 기간을 통산한다(별건 ⑥ · `judgeRentalHousingEligibility`와 같은 leaf).
  const requirementResidenceMonths = resolveExemptionRequirementResidenceMonths(effectiveInput);
  // 배율 초과 부수토지는 §154①(→§154⑦)의 「이에 딸린 토지」가 아니므로 §155⑳ 의제 대상 밖이다.
  // 특례 계산에 넣기 **전에** 떼어내야 12억 안분·표2 장특이 그 부분에 잘못 미치지 않는다
  // (일반 경로 `applyHousingLandExclusions`의 ①→② 순서와 같다). 단 고가주택(A2)이면 «나머지»를 다시 안분하지 않고 재산세제과-915 회신 방식
  // (아래 `rulingFacts` — 전체 부수토지 안분값에서 초과분을 한 번만 뺀다)으로 과세 양도차익을 만든다.
  const nbl = splitAppurtenantExcess(effectiveInput, splitDetail);
  // 나중 취득 부수토지가 보유요건에 못 미치는 경우(G-3)도 같다 — §155⑳은 주택 수만 의제하고 비과세 범위는 §154①이 정하므로, 일반 경로
  // (`applyHousingLandExclusions`)와 같은 술어(`isLaterAcquiredLandExemptExcluded`)로 그 토지분을 특례 대상 주택분에서 떼어 전액 과세한다.
  // B(직전거주주택보유주택)도 같다 — 그 토지분을 떼고 나머지에만 §161 기준시가 안분을 적용한다(1주택 코드 리뷰 별건 ⑦ · 사용자 결정 2026-10-19
  // 「일반 경로와 맞춰 토지분 제외」 · 근거 집행기준 89-154-20 「주택 및 그에 딸린 토지를 각각 2년 이상 보유」). §161과 결합한 정면 해석은 없어 아래에서 확인 필요를 고지한다.
  const laterLand = splitLaterAcquiredLand(effectiveInput, splitDetail, nbl?.gain ?? 0);
  const housingGain = laterLand ? laterLand.housingGain : transferGain - (nbl?.gain ?? 0);
  // 고가주택(A2) + 배율 초과 — 단일 주택과 같은 재산세제과-915 회신 방식(초과분을 안분 전에 떼어낸 «나머지»를 다시 안분하면 초과분이 이중으로 빠진다).
  // A 시나리오만이다 — B(§161 안분)와의 결합은 근거가 없어 종전 계산을 유지하고 아래에서 고지한다.
  // 나중 취득 부수토지가 보유요건에 못 미치는 경우(G-3)는 토지분 전체가 비과세 대상이 아니라 회신 방식(기준면적 이내 토지분 안분)을 쓰지 않는다 —
  // 일반 경로(`applyHousingLandExclusions`)와 같다. 그 토지분은 위에서 주택분 밖으로 떼어냈다.
  // 함께 양도 단위의 다른 카드(배율 초과 카드 · 다른 한도 내 카드)가 있어 합산 엔진이 몫을 실은 경우 — 자기 초과분이 없어도 회신 방식을 쓴다(일반 경로 `unitShare`와 같다).
  const unitShare =
    effectiveInput.highValueExcessShare !== undefined && effectiveInput.highValueExcessShare !== 0 ? effectiveInput.highValueExcessShare : undefined;
  const rulingGateOpen =
    (!!nbl || unitShare !== undefined) && !laterLand && !!splitDetail && effectiveInput.rentalHousingException!.scenario === "A" &&
    resolveHighValueDenominator(effectiveInput) > resolveHighValueHouseThreshold(effectiveInput.transferDate);
  const rulingFacts = rulingGateOpen ? buildRentalHighValueExcessRuling(effectiveInput, splitDetail!, nbl?.gain ?? 0, unitShare) : undefined;
  // 장기보유특별공제는 토지·건물 **파트별 보유연수**로 구한다(§95④ — 일반 경로 split 분기와 같은 규칙). 분리 취득이 아니면 종전 단일 보유연수.
  // 토지를 건물보다 나중에 취득했으면 토지 파트 거주분 공제율의 거주 연수는 토지 보유기간 중 거주다(일반 경로 split 분기와 같은 leaf).
  const landRes = rentalLandHoldingResidence(effectiveInput, splitDetail);
  const card = args.appurtenantCardPhrp;
  const lthdParts = card?.lthdParts ?? buildRentalLthdParts({
    splitDetail, nonBusinessGain: nbl?.gain ?? 0, laterLandExcluded: !!laterLand, housingGain,
    houseYearsOverride: splitDetail ? landOnlyAppurtenantHouseYears(effectiveInput, splitDetail.building.holdingYears) : undefined,
    landLiveYears: landRes.landLiveYears,
  });
  /**
   * D-2 — 다주택 중과 대상이면 장기보유특별공제를 배제한다(소득세법 §95② 괄호 · 일반 경로 L-1 `transfer-tax-lthd.ts`와 같은 조건).
   * 아래 세액 `calcTax(…, effectiveInput, multiHouseSurchargeResult)`가 중과를 정하는 것과 **같은 술어·같은 입력**으로 미리 구한다.
   * MHS2612-MS-18 — 시나리오와 무관하다(종전 B만). A는 2021.2.17. 이후 양도에서 13호·구 14호(현행 15호)로 중과가 배제돼 `isSurchargeCase`가 false다 —
   * 그 전 양도는 A도 중과 대상이라 장특을 배제한다.
   * 판정 보류 갈래(`composition.status === "undetermined"` — 명부 없음 · 세대 주택 수 < 1 + 카드 호수 입력 모순으로 원시 플래그가 A에 중과를 붙이는
   * 입력 · `transfer.route.unknown-unfavorable-interp-axes`; 단 R4 ① 열기 관례(세대 1 · 카드 ≥ 1호)는 중과 쪽이 의제를 성립으로 읽으니 게이트도 연다)는 A에서 D-2대로 종전 값(장특 적용)을 유지한다(P05-O1 (a)). B는 종전대로 게이트하지 않는다.
   */
  const surchargeForLthd = resolveSurchargeApplication(effectiveInput, multiHouseSurchargeResult, parsedRates.surchargeSpecialRules);
  const lthdSurchargeGateOpen =
    effectiveInput.rentalHousingException!.scenario === "B" || composition.status !== "undetermined" ||
    // MHS2612-MS-12 R4 ① 열기(명부 없음 · 세대 1 · 카드) — 중과 주택 집합이 의제를 성립으로 읽으므로 장특 배제도 같은 술어를 쓴다(입력 모양이 세액을 가르지 않게).
    qualifiesRentalResidenceDeeming(effectiveInput, parsedRates, generalHouseAcquisitionDate);
  const lthdExcludedBySurcharge =
    lthdSurchargeGateOpen &&
    surchargeForLthd.isSurchargeCase && !surchargeForLthd.isSuspended && isMultiHouseLthdExclusionEra(effectiveInput.transferDate);
  /**
   * 짝 부수토지 카드에 넘길 중과 판정(`surchargeEcho` → `toHouseVerdict` `houseSurcharge`) — 이 주택이 **실제로** 받은 판정이어야 한다.
   * 판정 보류(P05-O1 (a))로 위에서 장특 배제를 열지 않았으면 장특 축(`isSurchargeCase`)을 닫는다 — 세율 축(`isRateSurchargeApplied`)은 그대로.
   * 그대로 넘기면 카드만 장특이 빠져 묶음이 단건보다 커졌다(2020.8.3. 11억+4억 판정 보류: 89,276,000 · 단건 15억 72,380,000).
   */
  const houseSurchargeEcho = lthdSurchargeGateOpen
    ? surchargeForLthd
    : { ...surchargeForLthd, isSurchargeCase: false, isSurchargeApplied: false };
  // 위기 취득(부칙 §14① — 세율만 기본세율)이면 「중과세율을 적용하는 주택」이라는 문구가 사실과 맞지 않아 상수를 가른다.
  const surchargeLthdNotice = lthdExcludedBySurcharge
    ? surchargeForLthd.rateSurchargeStatutoryExcluded
      ? RENTAL_SURCHARGE_LTHD_EXCLUDED_CRISIS_ACQ_NOTICE
      : RENTAL_SURCHARGE_LTHD_EXCLUDED_NOTICE
    : undefined;
  const calcRhe = (rhInput: RentalHousingExceptionInput, eligibilityOverride?: EligibilityResult) => calculateRentalHousingException(
    rhInput,
    housingGain,
    resolveHighValueDenominator(effectiveInput),
    holdYears,
    liveYears,
    requirementHoldYears,    // 거주주택 보유연수 — 요건 판정용(단서 반영). 4번째 인자(장특)는 본인 보유
    Math.floor(requirementResidenceMonths / 12),    // 거주주택 거주연수 — 요건 판정용 통산값 (B의 1호 거주요건은 context의 등록 이후 거주기간 — OH-15)
    // OH-13 — 고가주택 기준은 양도일 기준(2021-12-07 이전 9억). 12억 고정 금지.
    resolveHighValueHouseThreshold(effectiveInput.transferDate),
    // §155의3① — 상생임대주택이면 §155⑳1호 거주요건 면제(법문이 이 호를 명시 열거한다).
    qualifiesWinWinRental(effectiveInput),
    buildEligibilityContext(effectiveInput),
    effectiveInput.transferDate,
    rulingFacts,
    lthdParts,
    eligibilityOverride,
    lthdExcludedBySurcharge,
  );
  let rhe = calcRhe(effectiveInput.rentalHousingException!, card?.eligibility);
  /**
   * 영 §154⑩ — ⑳이 불성립(호별·거주 · 세대 구성)인 B(직전거주주택보유주택)가 다른 특례(일시적 2주택 등)로 1세대1주택이 되면,
   * §154⑩이 「제1항에 따른 1세대 1주택」에 걸어 직전거주주택 양도일 후 기간분만 비과세한다(§161① 안분 — 1호 등록 사실은 B 선언에 들어 있다).
   * 거주요건은 그 특례를 낸 판정이 §154①로 이미 봤다 — ⑳1호는 보지 않는다(재산세제과-1081 · 서면-2023-법규재산-0426).
   * 계획서 `rental-155-20-b-154-10-and-q4.plan.md` Q-1 (a)·Q-2 (b). 종전(F-1 #2513 · D12 #2519)에는 안분 없이 전액 비과세였다.
   */
  const phrp154_10 =
    effectiveInput.rentalHousingException!.scenario === "B" && args.otherExemptionStands
      ? () =>
          calcRhe(
            { ...effectiveInput.rentalHousingException!, rentalUnits: [] },
            { passed: true, failReasons: [], residenceFailReasons: [], laws: [TRANSFER_RENTAL_HOUSING.PIT_RD_154_10] },
          )
      : undefined;

  // 근거 조문은 판정이 정한 `eligibility.laws`를 따른다 — §154⑩ 표준 경로(B · 0호)는 §155⑳ 본문이 성립하지 않는다(S06-13).
  let rheBasis = rentalHousingBasisOf(rhe.eligibility.laws);
  let rheBasisShort = rentalHousingBasisShort(rheBasis);
  /** ⑳ 불성립 사유 — 있으면 아래에서 §154⑩ 안분(`phrp154_10`)으로 넘어간다 */
  let phrpUnmetReason: string | undefined;

  if (!card && composition.status === "exceeded") {
    if (args.unmetOut) args.unmetOut.detail = withGateUnmet(rhe, composition.reason);
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 적용 불가",
      formula: composition.reason,
      amount: 0,
      legalBasis: rheBasis,
    });
    if (composition.confirmNotice && rhe.applied && !args.otherExemptionStands) {
      steps.push({
        label: "장기임대주택 거주주택 비과세 특례 — 확인 필요",
        formula: composition.confirmNotice,
        amount: 0,
        legalBasis: rheBasis,
      });
    }
    if (!phrp154_10) return null;
    phrpUnmetReason = composition.reason;
  }

  // 별건 ⑥ — 통산한 거주 개월을 결과에 남긴다(정면 회신이 있어 확인 필요 고지는 내지 않는다 — 사용자 결정 2026-10-19 Q-1).
  // 전액 비과세 조기반환(`rentalNoticesForEarlyReturn`)과 같은 문장이다.
  const consolidationText = rentalResidenceConsolidationText(effectiveInput);
  if (consolidationText) {
    steps.push({ label: "거주주택 거주기간 — 동일세대 거주 통산", formula: consolidationText, amount: 0, legalBasis: rheBasis });
  }

  // applied=false: 미적용 사유를 steps에 기록하여 결과 화면에서 노출 (침묵 실패 차단)
  if (!phrpUnmetReason && !rhe.applied) {
    const reasonText = rentalUnmetReasonText(rhe.eligibility);
    if (args.unmetOut) args.unmetOut.detail = rhe;
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 적용 불가",
      formula: reasonText,
      amount: 0,
      legalBasis: rheBasis,
    });
    // 판정 보류·확인 필요 고지(예: ⑪3호 인가·지정일 모름으로 양도기한 경과)는 미적용 경로에서도 보여야 한다 —
    // 적용 경로에서만 `warnings`에 실리면 「모름」 때문에 불리하게 계산된 사실이 가려진다.
    if (rhe.eligibility.notices?.length) {
      steps.push({
        label: "장기임대주택 거주주택 비과세 특례 — 확인 필요",
        formula: rhe.eligibility.notices.join(" · "),
        amount: 0,
        legalBasis: rheBasis,
      });
    }
    if (!phrp154_10) return null;
    phrpUnmetReason = reasonText;
  }

  /**
   * N-01 — **§89② 게이트**. ⑳은 「1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용」하는 의제라 조합원입주권·분양권을 함께
   * 보유한 세대의 §89② 배제를 넘지 못한다(`article-89-2-gate.ts` 머리 주석). ⑳ 요건(세대 구성·호별·거주)이 **선 뒤에만** 본다 — 불성립이면
   * 위에서 그 사유로 이미 돌아갔고, §89② 배제가 ⑳ 불성립(임대주택 산입)의 결과일 뿐인 사안에 §89② 사유를 덮어쓰지 않는다.
   * 배제면 특례 없이 일반 경로로 돌린다 — 일반 경로는 STEP 1의 §89② 판정·고지를 그대로 낸다(판정 메뉴 단계 6.55와 같은 결론).
   * `undetermined`는 STEP 1과 같이 종전 동작(적용)을 유지한다.
   */
  if (!phrpUnmetReason && args.article89Clause2Gate?.clause2?.status === "excluded") {
    if (args.unmetOut) args.unmetOut.detail = withGateUnmet(rhe, RENTAL_ARTICLE_89_2_GATE_REASON);
    steps.push({
      label: "장기임대주택 거주주택 비과세 특례 — 적용 불가",
      formula: RENTAL_ARTICLE_89_2_GATE_REASON,
      amount: 0,
      legalBasis: TRANSFER.RIGHT_HOLDING_EXCLUSION,
    });
    return null;
  }

  let phrp154_10Notice: string | undefined;
  if (phrpUnmetReason) {
    rhe = phrp154_10!();
    // §161 기준시가 입력이 부실하면 안분할 수 없다 — 종전대로 일반 경로(판정 비과세 + 미적용 고지)로 둔다.
    if (!rhe.applied) return null;
    rheBasis = rentalHousingBasisOf(rhe.eligibility.laws);
    rheBasisShort = rentalHousingBasisShort(rheBasis);
    phrp154_10Notice =
      `장기임대주택 거주주택 특례(${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20})는 적용하지 않았습니다 — ${phrpUnmetReason.replace(/\.\s*$/, "")}. ` +
      `다른 특례(「${args.otherExemptReason ?? "1세대1주택 비과세"}」)에 따라 1세대1주택이 되지만 이 주택은 직전거주주택보유주택이라 ` +
      `${TRANSFER_RENTAL_HOUSING.PIT_RD_154_10}에 따라 직전거주주택 양도일 후 기간분만 비과세로 계산했습니다(${TRANSFER_RENTAL_HOUSING.PIT_RD_161_1} 안분).`;
    steps.push({ label: "직전거주주택보유주택 — 영 §154⑩ 안분", formula: phrp154_10Notice, amount: 0, legalBasis: rheBasis });
  }

  // §154① 단서가 보유 2년을 풀어 ⑳이 선 경우 — 근거 표기 + 확인 필요 고지(Q-R2 (a)). ⑳ 불성립 → §154⑩ 안분 경로는 ⑳을 적용하지 않았다.
  // §154⑩ 단독 경로(V-R3 (a))는 판정이 근거 표기를 돌려주고 고지는 `eligibility.notices`로 싣는다.
  const provisoLabel = phrpUnmetReason || card ? undefined : rentalResidenceProvisoLabel(effectiveInput) ?? rhe.eligibility.provisoLabel;
  const provisoNotice = phrpUnmetReason || card ? undefined : rentalResidenceProvisoNotice(effectiveInput);

  // ── 특례 적용: taxableGain을 특례 결과로 대체하고 최종 결과 반환 ──
  // 고지 6종과 그에 딸린 steps는 `transfer-tax-rental-housing-step-notices.ts`(분리 — 기능 변경 0).
  const {
    appurtenantLthdNotice, periodPendingNotice, table2ReadingNotice, highValueExcessNotice, laterLandNotice, laterLandPhrpNotice,
  } = buildRentalSpecialNotices({
    effectiveInput, rhe, splitDetail, nbl, laterLand, holdYears, landCap: landRes.landCap, rheBasis, rheBasisShort, provisoLabel, steps,
  });
  // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 이 조기반환 경로가 기본공제를
  //   연 한도(250만) **전액**으로 고정해 `annualBasicDeductionUsed`(같은 해 기사용분)를
  //   무시했다. 같은 해 다른 양도에서 이미 공제받았어도 250만원을 다시 전액 공제해
  //   과세표준·세액이 과소했다.
  //   소득세법 §103①은 기본공제를 **소득별로 해당 과세기간에 각각 연 250만원** 한도로
  //   규정하므로 잔여 = max(0, 연한도 − 기사용분)이다. 공제액은 과세대상 양도소득금액도
  //   넘을 수 없다(min).
  const rheBasicDeductionRemaining = Math.max(
    0,
    parsedRates.basicDeductionRules.annualLimit - (effectiveInput.annualBasicDeductionUsed ?? 0),
  );
  // 과세 대상 양도소득금액 = 특례 적용 후 **주택분** + 분리된 **배율 초과 비사업용 토지분** + 비과세에서 뗀 **나중 취득 토지분(G-3)**.
  const laterLandIncome = laterLand?.income ?? 0;
  // NH-37 · Q-19 — 조특법 §99·§99의3 양도소득금액 차감(고가주택 안분·장특·§161 반영 후 주택분에서). 기본공제는 일반 경로처럼 차감 전 소득 기준이다.
  const incomeDeduction = resolveRentalHousingIncomeDeduction({ input, effectiveInput, housingIncome: rhe.taxableGain, steps });
  const housingTaxableGain = rhe.taxableGain - incomeDeduction.applied;
  const totalTaxableIncomeBeforeDeduction = rhe.taxableGain + (nbl?.income ?? 0) + laterLandIncome;
  // 다건 집계는 이 경로도 `skipBasicDeduction: true`로 부른다 — 기본공제는 집계가 소득세법 §103②대로 신고 단위에서 배분한다(일반 경로 `transfer-tax-income-steps.ts`와 같다).
  //   종전에는 여기서 250만원을 또 빼 §77 등 감면 상세가 기본공제를 쓴 것으로 보였다(basicDeductionOnCash 2,500,000).
  const rheBasicDeduction = effectiveInput.skipBasicDeduction ? 0 : Math.min(rheBasicDeductionRemaining, Math.max(0, totalTaxableIncomeBeforeDeduction));
  const taxAtHousingIncome = (housingIncome: number) => {
    const totalIncome = housingIncome + (nbl?.income ?? 0) + laterLandIncome;
    const taxBase = truncateToWon(Math.max(0, totalIncome - rheBasicDeduction));
    // G-3 토지분이 빠졌으면 일반 경로와 같은 파트별 세율 + §104⑤ 비교과세(`resolveSplitAwareTax`) — 나중 취득 토지분(2년 미만 단기)과 건물분의 §104② 기산일이 다르다.
    // 배율 초과분만 분리됐으면 §104⑤ 비교과세(`resolveClause5Tax`), 아니면 종전 자산 단위 단일 세율(회귀 0).
    const laterLandTaxAt = laterLand
      ? resolveSplitAwareTax({
          taxBase,
          transferIncome: totalIncome,
          basicDeduction: rheBasicDeduction,
          splitDetail: buildRentalPartRateDetail(splitDetail!, { housingIncome, laterLand, nonBusinessLandPart: nbl ? toNonBusinessLandPart(nbl) : undefined }),
          parsedRates,
          // 토지만 본인은 일반 경로 STEP 7처럼 토지 취득일로 세율을 판정한다 — 파트 시드는 토지만 본인 + 초과분 없음에서 닫혀 자산 단위로 떨어진다.
          taxRateInput: landOnlyRateInput(effectiveInput),
          multiHouseSurchargeResult,
        })
      : undefined;
    const taxResult =
      laterLandTaxAt ??
      (nbl
        ? resolveClause5Tax({
            housingIncome,
            nbl,
            basicDeduction: rheBasicDeduction,
            taxBase,
            input: effectiveInput,
            parsedRates,
            multiHouseSurchargeResult,
          })
        : calcTaxWithLocal(taxBase, parsedRates, effectiveInput, multiHouseSurchargeResult));
    return { totalIncome, taxBase, taxResult, laterLandTaxAt };
  };
  const {
    totalIncome: totalTaxableIncome, taxBase: rheTaxBase, taxResult: rheTaxResult, laterLandTaxAt: laterLandTax,
  } = taxAtHousingIncome(housingTaxableGain);
  const taxBeforeDeduction = incomeDeduction.applied > 0 ? taxAtHousingIncome(rhe.taxableGain).taxResult.calculatedTax : undefined;
  const { prhpSurchargeNotice, gain95Applied, nontaxableGainAmount } = pushRentalTaxStageSteps({
    effectiveInput, rhe, splitDetail, nbl, laterLand, laterLandTax, rheTaxResult, rheTaxBase, rheBasis, surchargeLthdNotice, steps,
  });
  // 주택분 장특(종전 산식 — 표1 기준 · 분모만 배율 초과분 제외분으로 바뀐다) + 비사토분 표1 장특.
  // 실제 적용한 장특표 기준(A=표2 · B=표1 — `gain95Applied`). 표1 고정이면 A2의 신고서·명세서가 52%가 아닌 20%를 찍는다(S06-8).
  const rheLongTermDeduction =
    (gain95Applied > 0 ? housingGain - gain95Applied : 0) + (nbl?.longTermDeduction ?? 0) + (laterLand?.longTermDeduction ?? 0);
  // [표시 전용 · 세액 불변] 장특 표지 step — B는 보유 sub-step(표1), A는 본 step + 보유·거주 sub-step(표2). 규약은 헬퍼 주석.
  pushRentalLthdDisplaySteps(steps, {
    appliedTable: rhe.appliedTable,
    total: rheLongTermDeduction,
    table1Extra: (nbl?.longTermDeduction ?? 0) + (laterLand?.longTermDeduction ?? 0),
    housingGain,
    holdYears,
    liveYears,
    transferDate: effectiveInput.transferDate,
    partsSplit: rhe.formulaTrace.partsLthd ? splitDetail : undefined,
  });

  const {
    reductionResult, rheReductionAmount, rheSurtaxVerdict, reductionNotice, lthdNotice,
  } = applyRentalHousingReductions({
    input, effectiveInput, parsedRates, steps, calculatedTax: rheTaxResult.calculatedTax, totalTaxableIncome, rheBasicDeduction, rheTaxBase,
    // §97의5 B — 주택분(배율 이내 부수토지 포함) + 나중 취득 부수토지분. 배율 초과 비사업용 토지분 제외.
    housingIncome: housingTaxableGain + laterLandIncome,
  });
  // NH-37 — §99·§99의3 농특세(감면 전후 산출세액 차 × 20%) · 감면 상세 echo
  const deductionFinal = finalizeRentalHousingIncomeDeduction({
    deduction: incomeDeduction, taxBefore: taxBeforeDeduction, taxAfter: rheTaxResult.calculatedTax, transferDate: effectiveInput.transferDate, steps,
  });
  const ruralSurtaxTotal = rheSurtaxVerdict.surtax + deductionFinal.ruralSurtax;
  const deductionOrderNotice = incomeDeduction.applied > 0 ? RENTAL_HOUSING_INCOME_DEDUCTION_ORDER_NOTICE : undefined;

  // L-2 (2026-06-03): 특례 경로는 finalizeTransferTax를 거치지 않으므로
  // 신고불성실·납부지연 가산세를 emitPenaltySteps로 직접 반영 (미입력 시 no-op).
  const rheDeterminedTax = Math.max(0, rheTaxResult.calculatedTax - rheReductionAmount);
  const rheLocal = resolveLocalIncomeTax({ localBasisTax: rheTaxResult.local.calculatedTax, determinedTax: rheDeterminedTax, reductionAmount: rheReductionAmount });
  const rheLocalIncomeTax = rheLocal.localIncomeTax;
  // 이 경로는 지방소득세 단계를 싣지 않는다 — 소득세의 10%와 갈릴 때만 근거를 남긴다.
  if (rheLocal.detail) steps.push({ label: "지방소득세", formula: localIncomeTaxFormula(rheLocal, rheDeterminedTax), amount: rheLocalIncomeTax, legalBasis: TRANSFER.LOCAL_INCOME_TAX });
  const { penaltyDetail, filingDelayedPenalty } = emitPenaltySteps(
    input,
    steps,
    rheDeterminedTax,
    0,
    0,
    undefined,
  );

  // 수정신고(경정) — 이 경로도 finalize STEP 12.5·재개발 Step H.5와 **동형**이어야 한다.
  // 특례가 적용되면 `finalizeTransferTax`를 거치지 않으므로 종전에는 `input.amendment`가 있어도
  // `amendmentDetail`이 undefined로 반환돼 결과 화면에서 추가납부세액이 통째로 사라졌다
  // (양도차손 조기반환이 `transfer-tax.ts:371`에서 같은 이유로 이 필드를 명시적으로 싣는다).
  // 인자 축은 finalize와 동일한 「감면 전 결정세액」 — 이 경로는 감면이 없어 산출세액과 같다.
  // `amendmentDetail`은 totalTax에 반영되지 않는 echo이므로 세액은 불변이다.
  const amendmentDetail = input.amendment
    ? computeAmendment(input.amendment, rheDeterminedTax, ruralSurtaxTotal, rheLocal.basisDelta, mayHaveFiledWithRelief([input]))
    : undefined;
  if (amendmentDetail) {
    for (const s of amendmentDetail.steps) steps.push({ ...s, sub: s.sub ?? true });
  }
  // NH-38 — 농특세 미납분 납부지연가산세(정상 경로 finalize와 같은 leaf · 소득세분과 별도 줄)
  const ruralSurtaxDelayedPenalty = computeRuralSurtaxDelayedPenalty(input.delayedPaymentDetails, ruralSurtaxTotal);
  if (ruralSurtaxDelayedPenalty) steps.push(ruralSurtaxDelayedPenaltyStep(ruralSurtaxDelayedPenalty));
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55) — 정상 경로 finalize와 같은 leaf
  const localIncomePenalty = computeLocalIncomePenalty(input.filingPenaltyDetails, penaltyDetail, {
    delayed: input.delayedPaymentDetails,
    own: { determinedTax: rheDeterminedTax, basisDelta: rheLocal.basisDelta },
  });
  if (localIncomePenalty) steps.push(...localIncomePenaltySteps(localIncomePenalty));

  // 전액 비과세인가 — 과세분이 0이어도 함께 양도 단위 몫(재산세제과-915)을 받은 12억 초과 고가주택(RH-A2)은 부분과세다(일반 경로가 `isPartialExempt`로 두는 것과 같다).
  // 몫 반영 뒤 0이 됐다고 「비과세」로 두면 짝 부수토지 카드까지 비과세·양도차익 0으로 표시됐다(세액은 같음).
  const fullyExempt = totalTaxableIncomeBeforeDeduction === 0 && !(unitShare !== undefined && rhe.scenarioId === "RH-A2");
  // 해석 (5) 구주택 멸실·신축 통산 — 이 경로는 파트별 세율 판정을 거치지 않으므로(`partRateBasisApplied !== true`) 통산이 세율에 반영되지 않았다는 확인 필요를 낸다(세액 불변).
  const rebuildNotice = landRebuildNoticeOf(effectiveInput, splitDetail) ?? undefined;
  // 배우자 이월과세 — 「증여 전 동일세대 거주기간」이 미답이고 전부 거주했다고 가정하면 과세표준이 준다(일반 경로와 같은 고지 — B의 보고 공제액은 표1 몫이라 과세표준으로 비교한다). 부수토지 카드는 짝 주택이 미적용이라 고지하지 않은 때만이다.
  const lived = fullyExempt ? undefined : withSpouseResidenceIfLived(effectiveInput);
  const livedResult = lived && runRentalHousingExceptionStep({
    ...args, effectiveInput: lived, steps: [], unmetOut: undefined,
    ...(card?.livedLthdParts ? { appurtenantCardPhrp: { ...card, lthdParts: card.livedLthdParts, livedLthdParts: undefined } } : {}),
    splitDetail: splitDetail && { ...splitDetail, land: { ...splitDetail.land }, building: { ...splitDetail.building } },
  });
  const spouseBlankNotice =
    livedResult && livedResult.taxBase < rheTaxBase
      ? spouseResidenceBlankTextOf(effectiveInput)
      : undefined;
  const spouseResidence = spouseResidenceEchoOf(effectiveInput, "building");
  return {
    amendmentDetail,
    // A19: §163⑨ 근거 2장 — 정상 경로 `transfer-tax-finalize.ts:604-605`와 동형.
    ...(inheritedAcquisitionStep?.result
      ? { inheritedAcquisitionDetail: inheritedAcquisitionStep.result }
      : {}),
    ...(inheritedAcquisitionStep?.houseValuationResult
      ? { inheritedHouseValuationDetail: inheritedAcquisitionStep.houseValuationResult }
      : {}),
    ...(specialHouseExclusionDetail ? { specialHouseExclusionDetail } : {}),
    ...(new994Detail ? { new994Detail } : {}),
    ...(unsold989Detail ? { unsold989Detail } : {}),
    ...(houseCountExclusionDetails ? { houseCountExclusionDetails } : {}),
    // 결과 화면 상단 경고 — steps를 펼치지 않아도 보이게 한다(F08).
    ...(card || phrp154_10Notice || provisoNotice || reductionNotice || deductionOrderNotice || lthdNotice || rebuildNotice || appurtenantLthdNotice || periodPendingNotice || table2ReadingNotice || prhpSurchargeNotice || surchargeLthdNotice || highValueExcessNotice || laterLandNotice || laterLandPhrpNotice || spouseBlankNotice || rhe.eligibility.notices?.length
      ? {
          warnings: card
            // 부수토지 카드 — 카드 고지만(짝 주택이 이미 낸 판정·중과 장특 배제·B 중과 문장은 주택 문구라 싣지 않는다 · `appurtenant-card-phrp.ts`).
            ? [card.notice, ...card.cardNotices, reductionNotice, deductionOrderNotice, lthdNotice, periodPendingNotice, table2ReadingNotice, highValueExcessNotice, laterLandNotice, rebuildNotice, spouseBlankNotice]
              .filter((x): x is string => x !== undefined)
            : [
            phrp154_10Notice,
            provisoNotice,
            reductionNotice,
            deductionOrderNotice,
            lthdNotice,
            appurtenantLthdNotice,
            periodPendingNotice,
            table2ReadingNotice,
            prhpSurchargeNotice,
            surchargeLthdNotice,
            highValueExcessNotice,
            laterLandNotice,
            laterLandPhrpNotice,
            rebuildNotice,
            spouseBlankNotice,
            // OH-40·§7-5 판정 보류·확인 필요 고지 — 결론은 바꾸지 않는다.
            ...(rhe.eligibility.notices ?? []),
          ].filter((x): x is string => x !== undefined),
        }
      : {}),
    // 배율 초과분이 남아 있으면 자산 전체가 비과세된 것이 아니다(그 부분은 전액 과세된다).
    isExempt: fullyExempt,
    exemptReason:
      fullyExempt
        ? card ? "주택부수토지 — 1세대1주택 비과세" : phrp154_10Notice ? args.otherExemptReason : `장기임대주택 보유자 거주주택 비과세 (§155⑳${provisoLabel ? ` · ${provisoLabel}` : ""})`
        : undefined,
    transferGain,
    /**
     * [echo] 표시 전용 — 세액 불변. 이 경로는 `finalizeTransferTax`·`buildNormalReturn`을 거치지 않아 종전에는 세 키를 싣지 않았다.
     *  - `exemptGrossGain`: 전액 비과세(`isExempt`)면 소비처가 `isExempt ? exemptGrossGain ?? 0 : transferGain`으로 gross를 읽는다
     *    (`exempt-gross-gain.ts`). 없으면 「전체 양도차익」 0 · 취득가액 = 양도가액 전액으로 찍혔다(실측 10억 → 1,000,000,000, 정답 300,000,000).
     *  - `expenses`·`capitalExpenditureForDisplay`: 없으면 양도비가 0으로 찍히고 취득가액에 흡수됐다(양도비 20,000,000 → 취득가액 320,000,000).
     *    일반 경로(`transfer-tax-normal-return.ts`)와 같은 필드다. 부분과세(고가주택)에서도 마찬가지였다.
     */
    ...(fullyExempt ? { exemptGrossGain: Math.max(0, transferGain) } : {}),
    expenses: appliedExpenses,
    capitalExpenditureForDisplay: input.capitalExpenditure ?? 0,
    taxableGain: totalTaxableIncomeBeforeDeduction,
    splitDetail,
    usedEstimatedAcquisition: usedEstimated,
    // 환산취득가·개산공제 분리 표기를 위해 result에 명시 (FilingFormTable 환산 분기 진입 조건)
    estimatedBase: usedEstimated ? estimatedBase : undefined,
    estimatedDeduction: usedEstimated ? estimatedDeduction : undefined,
    ...(depreciationAmount ? { depreciationAmount } : {}),
    longTermHoldingDeduction: rheLongTermDeduction,
    // 장기보유공제율 — 0 강제 시 결과 카드에 "0%"로 잘못 표시되므로 실제 공제율 산출
    longTermHoldingRate: transferGain > 0 && gain95Applied > 0 ? rheLongTermDeduction / transferGain : 0,
    lthdStartDate: resolveLTHDStartDate(effectiveInput),
    nontaxableGainAmount,
    basicDeduction: rhe.taxableGain + laterLandIncome > 0 ? rheBasicDeduction : 0,
    taxBase: rheTaxBase,
    appliedRate: rheTaxResult.appliedRate,
    progressiveDeduction: rheTaxResult.progressiveDeduction,
    calculatedTax: rheTaxResult.calculatedTax,
    /**
     * 엔진이 실제로 적용한 §104① 호 — 일반 경로(`transfer-tax-normal-return.ts`)와 같은 echo. 세액 불변.
     * 없으면 다건 §102② 차손 통산의 「같은 세율」 축(`lossOffsetRateKey`)이 이 주택을 `solo:`(호 불명)로 떼어, 같은 누진표 자산의 차손을
     * 먼저 받지 못했다(영 §167의2①1호 — 함께 양도 부수토지 이익·차손 혼합 묶음: ⑳ 2,422,840 · ⑳ 없음 2,649,428). 신고서 ③ 세율구분 코드도 「-」였다.
     * 전액 비과세(`fullyExempt`)면 싣지 않는다 — 일반 경로 비과세 결과도 호가 없어 ③이 빈칸이다(과세표준 0의 `calcTax`가 1호를 돌려줘 「1-10」이 찍혔다).
     */
    ...(fullyExempt
      ? {}
      : (() => {
          const c = surchargeClauseBeatenByShortTerm(rheTaxResult);
          return { rateClause: rheTaxResult.rateClause, ...(c ? { surchargeShortTermClause: c } : {}), ...surchargeReliefEcho(rheTaxResult) };
        })()),
    ...(() => {
      const c = splitPartRateClauses(laterLandTax?.splitPartDetail);
      return c ? { splitPartRateClauses: c } : {};
    })(),
    /**
     * E-14g — 중과 판정 echo. 다건 집계는 자산별 세액을 `calcTax`로 다시 구하면서 이 판정을 넘기고
     * (`transfer-tax-aggregate-group-tax.ts` `assetTaxOf`), 없으면 원시 플래그(주택 수 ≥ 2 · 조정지역)로
     * 중과를 되살린다(`classifyRateGroup` F01). 종전에는 이 경로만 싣지 않아 단건이 15호로 배제한 중과가
     * 다건에서 살아났다(실측 단건 102,086,600 · 다건 167,360,600). 일반 경로(`transfer-tax-normal-return.ts`)와
     * 같은 필드다 — 세액 불변(echo).
     */
    surchargeType: rheTaxResult.surchargeType,
    surchargeRate: rheTaxResult.surchargeRate,
    isSurchargeSuspended: rheTaxResult.surchargeSuspended,
    // 비사업용 토지(배율 초과 파트) 8호 중과 배제 사유 echo — 일반 경로(`transfer-tax-normal-return.ts`)와 같은 필드(F-2). 세액 불변.
    nblSurchargeExcluded: rheTaxResult.nblSurchargeExcluded,
    nblSurchargeExcludedBy: rheTaxResult.nblSurchargeExcludedBy,
    rateSurchargeStatutoryExcluded: multiHouseSurchargeResult?.rateSurchargeStatutoryExcluded ?? surchargeForLthd.rateSurchargeStatutoryExcluded, ...(surchargeForLthd.crisisOriginBar ? { crisisOriginBar: surchargeForLthd.crisisOriginBar } : {}), ...(effectiveInput.surchargeExcludedByReduction ? { surchargeExcludedByReduction: true } : {}),
    multiHouseSurchargeEvaluation: multiHouseSurchargeResult,
    // 짝 부수토지 카드가 받는 중과 판정(`toHouseVerdict` → `houseSurcharge`) — 정상·차손 반환과 같은 echo. 없으면 2021.2.17. 전 양도(A도 중과)에서
    // 카드만 중과·장특 배제(§104⑦·§95② 괄호 「주택(이에 딸린 토지를 포함한다)」) 없이 계산됐다. 이 결과의 세액은 불변.
    surchargeEcho: houseSurchargeEcho,
    // MHS2612-MS-12 — 특례 결과에도 계산기 중과 카드(주택 수·카드 임대 호 출처)가 그려지도록 상세를 싣는다. 일반 경로(`transfer-tax-finalize.ts`)와 같은 조건 · 세액 불변.
    multiHouseSurchargeDetail: multiHouseSurchargeResult ? buildMultiHouseSurchargeDetail(multiHouseSurchargeResult) : undefined,
    surchargeJudgmentShown: multiHouseSurchargeResult && showsSurchargeJudgment(effectiveInput) ? true : undefined, // SR1225-130 — 결과 PDF 판정 근거 줄의 게이트
    /**
     * 감면 fan-out — **다건(aggregate) 전파**까지 포함한다(F08).
     *
     * `transfer-tax-aggregate.ts` M-8은 `reductionTypeApplied`·`reducibleIncome`을 보고
     * 유형별로 합산해 §133 한도를 다시 적용한다. 종전처럼 0을 반환하면 다건 신고에서
     * 이 자산의 감면만 **조용히 사라진다** — 단건에서 고쳐도 다건에서 되살아나는 결함이 된다.
     */
    reductionAmount: rheReductionAmount,
    reductionType: reductionResult.reductionType,
    reductionTypeApplied: reductionResult.reductionTypeApplied,
    reducibleIncome: reductionResult.reducibleIncome,
    // 소득세법 §90①의 B(감면율 전)·E — 없으면 다건 M-8이 율이 곱해진 `reducibleIncome`을 B로 합성해(율 1) 감면 주택에 감면 외 소득이 있는 것처럼 보고
    //   §103② 기본공제를 그 주택에 붙였다(실측 15억 거주주택 §77 현금 + 토지 3억: 감면 4,608,201 → 일반 경로와 같은 4,719,942).
    reducibleIncomeBuckets: reductionResult.reducibleIncomeBuckets,
    aggregateReductionRate: reductionResult.aggregateReductionRate,
    publicExpropriationDetail: reductionResult.publicExpropriationDetail,
    gbDesignatedLandDetail: reductionResult.gbDesignatedLandDetail,
    replacementLandDetail: reductionResult.replacementLandDetail,
    selfFarmingReductionDetail: reductionResult.selfFarmingReductionDetail,
    rental97TaxDetail: reductionResult.rental97TaxDetail,
    determinedTax: rheDeterminedTax,
    penaltyTax: 0,
    penaltyBase: 0,
    localIncomeTax: rheLocalIncomeTax,
    ...localIncomeTaxDetailEcho(rheLocal),
    /**
     * [echo] 농특세 — 종전에는 `totalTax`에만 넣고 이 키를 빠뜨렸다 (D10-03).
     *
     * 이 경로는 `transfer-tax.ts`에서 조기반환해 echo를 채우는 `finalizeTransferTax`를
     * 건너뛴다. 그래서 소비층(`reduction-eligible-income.ts`의 `resolveRuralSurtax` ·
     * `ResultPdfDocument.tsx`)이 `undefined`를 보고 **차감형 detail 합(=0)** 으로 떨어졌고,
     * 이 경로는 차감형을 애초에 계산하지 않으므로 항상 0이었다 —
     * 결과 카드·신고서·PDF의 농특세 칸이 0인데 총 납부세액에는 포함돼 「항목 합 ≠ 총액」이 됐다.
     * 형제 경로 `transfer-tax-redevelopment.ts`가 같은 결함을 이미 고쳤다.
     */
    ruralSurtax: ruralSurtaxTotal,
    ...(incomeDeduction.evaluated ? deductionFinal.details : {}),
    ...(ruralSurtaxDelayedPenalty ? { ruralSurtaxDelayedPenalty } : {}),
    ...(localIncomePenalty ? { localIncomePenalty } : {}),
    totalTax:
      rheDeterminedTax + rheLocalIncomeTax + filingDelayedPenalty + ruralSurtaxTotal + (ruralSurtaxDelayedPenalty?.penalty ?? 0) + (localIncomePenalty?.total ?? 0),
    steps,
    rentalHousingExceptionDetail: card
      ? { ...rhe, followsHouseVerdict: true }
      : effectiveInput.giftHouseholdBasis?.residenceFromSpouseAcquisition
        ? { ...rhe, spouseCarryoverApplied: true, ...(spouseResidence ? { spouseResidence } : {}) }
        : rhe,
    penaltyDetail,
  };
}
