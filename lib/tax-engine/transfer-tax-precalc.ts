/**
 * 양도세 STEP 0 ~ 0.48 — **취득가액·입력 정규화 전처리**
 *
 * `transfer-tax.ts`가 853줄로 파일 크기 정책(트리거 800·착지 ≤700)을 넘겨 분리했다(CB-08).
 * 이 파일은 `calculateTransferTax`가 본 계산(STEP 0.5~11)에 들어가기 **전에** 입력을 확정하는
 * 단계들만 모은다 — 순서가 곧 규약이라 한 덩어리로 옮겼다:
 *
 *   STEP 0     세율 파싱
 *   STEP 0.4   1990.8.30. 이전 취득 토지 기준시가 환산 (소칙 §80)
 *   STEP 0.45  상속 부동산 취득가액 의제 (소령 §176조의2④·§163⑨)
 *   STEP 0.42  가업상속공제 §97의2④ 의제 취득가액 — **조기 반환**
 *   STEP 0.46  외부 취득가액 override
 *   STEP 0.47  동일조정기간 내 취득·양도 기준시가 환산 (소령 §164⑧·소칙 §80①~⑤)
 *   STEP 0.475 배우자등 이월과세 §97의2 (시나리오 A/B 비교·채택)
 *   STEP 0.48  부담부증여 §159
 *   + §99의4①·§98의9① 「그 주택 취득 전에 보유하던」 판정용 일반주택 취득일 (D4-05)
 *
 * 🔑 **옮긴 것은 위치뿐이다.** 단계 순서·술어·주석·조기 반환 지점 모두 그대로다.
 *   STEP 0.42는 이 함수 안에서 반환값을 낼 수 없으므로 `{ earlyReturn }`으로 되돌려
 *   호출부가 그대로 return한다 — 조기 반환이 하류 단계를 건너뛴다는 성질이 바뀌면
 *   안 되기 때문이다(memory `feedback_early_return_branch_skips_pipeline_stages`).
 *
 * ⚠️ `steps`·`warnings`는 호출부 배열을 그대로 받아 push한다(참조 전달). 복사본을 넘기면
 *   전처리 단계의 계산근거가 결과에서 조용히 사라진다.
 */

import { houseJudgmentView } from "./house-judgment-view";
import { calculatePre1990LandValuation } from "./pre-1990-land-valuation";
import type { Pre1990LandValuationResult } from "./pre-1990-land-valuation";
import {
  runInheritedAcquisitionStep,
  type InheritedAcquisitionStepResult,
} from "./inheritance-acquisition-helpers";
import { applyFamilyBusinessCgtStep } from "./transfer-tax-family-business";
import { resolveAcquisitionOverride } from "./transfer-tax-acquisition-override";
import type { TransferTaxAcquisitionOptions } from "./transfer-tax-acquisition-override";
import { runSameAdjustmentPeriodStep } from "./transfer-tax-same-period-step";
import { runPreDeemedPurchaseStep } from "./transfer-pre-deemed-purchase";
import type { PreDeemedPurchaseDetail } from "./types/transfer-pre-deemed-purchase.types";
import { calcCarryoverScenarios } from "./transfer-tax-carryover";
import { resolveHceGeneralHouseAcquisitionDate } from "./one-house/hce-general-house-acquisition-date";
import { donorBuiltPenaltyNotice } from "./transfer-tax-carryover-donor-display";
import { donorBuiltFactsOf } from "./transfer-tax-carryover-donor-penalty";
import {
  calcSplitCarryoverScenarios,
  splitCarryoverStepLines,
  type SplitCarryoverDetail,
} from "./transfer-tax-split-carryover";
import { pickRateBasisFacts } from "./transfer-rate-holding-basis";
import { runBurdenedGiftStep } from "./transfer-tax-burdened-gift-step";
import { resolveSurchargeExclusionByReduction } from "./transfer-reductions/income-deduction-router";
import { expropriation5hoStatus } from "./surcharge-expropriation-5ho";
import { reductionAcquisitionDatesOf } from "./public-expropriation-reduction";
import { withAdoptedAcquisitionDates } from "./public-expropriation-reduction";
import { expropriationLandAcquisitionDate } from "./public-expropriation-reduction";
import { withSurchargeExclusionRegime } from "./transfer-reductions/income-deduction-router";
import { buildSurchargeExclusionStep } from "./transfer-reductions/income-deduction-router";
import { isFallbackSurchargeCandidate } from "./transfer-tax-surcharge-predicate";
import { noRosterCountedRightCount } from "./transfer-tax-surcharge-predicate";
import { reductionAcquisitionCauseOf } from "./transfer-reductions/new-99-acquisition-cause";
import { redevMemberNewHouseOf } from "./transfer-reductions/new-99-redev-member";
import { isRedevelopmentActive } from "./redevelopment-dispatch";
import {
  runMultiHouseSurchargeStep,
  runNonBusinessLandStep,
  runCommercialAppurtenantLandStep,
} from "./transfer-tax-judgment-steps";
import { parseRatesFromMap } from "./transfer-tax-helpers";
import { TRANSFER } from "./legal-codes";
import { carryoverExclusionReasonLabel } from "./transfer-carryover-exclusion-labels";
import { assertSelfBuiltHousingInput } from "./transfer-tax-self-built-housing-penalty";
import { redevCalcSurchargeNotices } from "./transfer-tax-redev-surcharge-notices";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type {
  TransferTaxInput,
  TransferTaxResult,
  CalculationStep,
  CarryoverTaxationDetail,
} from "./types/transfer.types";
import type { TransferBurdenedGiftBreakdown } from "./types/transfer.types";

export interface PreCalcResult {
  /** STEP 0.42 가업상속공제가 낸 결과 — 있으면 호출부가 그대로 return 한다 */
  earlyReturn?: TransferTaxResult;
  parsedRates: ReturnType<typeof parseRatesFromMap>;
  input: TransferTaxInput;
  workingInput: TransferTaxInput;
  pre1990LandResult?: Pre1990LandValuationResult;
  inheritedAcquisitionStep?: InheritedAcquisitionStepResult;
  carryoverDetail?: CarryoverTaxationDetail;
  /** STEP 0.476 주택 split 파트 이월과세 echo — 자산 단위 `carryoverDetail`과 **별개**다(의미 오염 방지). 결과 조립 시 `splitDetail`에 부착한다 */
  splitCarryover?: SplitCarryoverDetail;
  transferBurdenedGiftBreakdown?: TransferBurdenedGiftBreakdown;
  hceGeneralHouseAcquisitionDate: Date;
  /** STEP 0.471 영 §176조의2④ 비교 내역 — 호출부(`calculateTransferTax`)가 결과에 싣는다 */
  preDeemedPurchaseDetail?: PreDeemedPurchaseDetail;
}

export function runPreCalculationSteps(
  rawInput: TransferTaxInput,
  rates: TaxRatesMap,
  options: TransferTaxAcquisitionOptions | undefined,
  steps: CalculationStep[],
  warnings: string[],
  /** 재귀 주입 — STEP 0.42·0.475가 본 엔진을 다시 부른다 */
  calculateTransferTax: (
    rawInput: TransferTaxInput,
    rates: TaxRatesMap,
    options?: TransferTaxAcquisitionOptions,
  ) => TransferTaxResult,
): PreCalcResult {
  // STEP 0: 세율 파싱
  const parsedRates = parseRatesFromMap(rates);
  // 일체 주택 본인 신축 건물분 가산세 입력(Q-12) — 닿을 수 없는 조합은 조용히 무시하지 않고 막는다(없으면 no-op)
  assertSelfBuiltHousingInput(rawInput);

  // STEP 0.4: 1990.8.30. 이전 취득 토지 기준시가 환산 (pre1990Land 제공 시)
  // - 환산취득가 자동 활성화 + standardPriceAtAcquisition/Transfer 주입
  // - acquisitionPrice=0, acquisitionMethod="estimated" 강제
  // 이후 모든 다운스트림 로직이 이 조정된 입력값을 사용하도록 `input`으로 재바인딩.
  let pre1990LandResult: Pre1990LandValuationResult | undefined;
  let input: TransferTaxInput = rawInput;
  if (rawInput.pre1990Land) {
    pre1990LandResult = calculatePre1990LandValuation(rawInput.pre1990Land);
    input = {
      ...rawInput,
      acquisitionPrice: 0,
      useEstimatedAcquisition: true,
      standardPriceAtAcquisition: pre1990LandResult.standardPriceAtAcquisition,
      // standardPriceAtTransfer는 rawInput에서 유지 (form 입력값 — 양도시 기준시가 총액).
      // 서브엔진(pre-1990-land-valuation)은 더 이상 양도시 기준시가를 산출하지 않음.
      // rawInput.standardPriceAtTransfer = 상위 폼에서 사용자가 입력한 양도시 기준시가(㎡당 × 면적).
      acquisitionMethod: "estimated",
    };
    steps.push({
      label: "1990.8.30. 이전 취득 토지 기준시가 환산",
      formula: pre1990LandResult.breakdown.formula,
      amount: pre1990LandResult.standardPriceAtAcquisition,
      legalBasis: pre1990LandResult.breakdown.legalBasis,
    });
    steps.push({
      label: pre1990LandResult.caseLabel,
      formula:
        `취득기준시가 = ${pre1990LandResult.pricePerSqmAtAcquisition.toLocaleString("ko-KR")}/㎡ × ` +
        `${rawInput.pre1990Land.areaSqm.toLocaleString("ko-KR")}㎡ = ` +
        `${pre1990LandResult.standardPriceAtAcquisition.toLocaleString("ko-KR")}`,
      amount: pre1990LandResult.standardPriceAtAcquisition,
      sub: true,
    });
  }
  // STEP 0.45: 상속 부동산 취득가액 의제 (소령 §176조의2④·§163⑨)
  const inheritedStep = runInheritedAcquisitionStep(rawInput, input, pre1990LandResult);
  let inheritedAcquisitionStep: InheritedAcquisitionStepResult | undefined;
  if (inheritedStep) {
    inheritedAcquisitionStep = inheritedStep;
    input = inheritedStep.updatedInput;
    steps.push(inheritedStep.step);
  }
  // STEP 0.42: 가업상속공제 §97의2④ 의제 취득가액 — 조기 반환 (familyBusinessInheritance 없으면 no-op)
  const fbResult = applyFamilyBusinessCgtStep(rawInput, input, rates, calculateTransferTax, warnings);
  // 여기서는 함수 반환값이 다르므로 그대로 return할 수 없다 — 호출부가 return 하도록 싣는다.
  if (fbResult)
    return {
      earlyReturn: fbResult,
      parsedRates,
      input,
      workingInput: input,
      pre1990LandResult,
      inheritedAcquisitionStep,
      hceGeneralHouseAcquisitionDate: input.acquisitionDate,
    };
  // STEP 0.46: 외부 취득가액 override 적용 (options 없으면 no-op)
  input = resolveAcquisitionOverride(input, options);
  // STEP 0.47: 동일조정기간 내 취득·양도 → 양도당시 기준시가 환산 (소령 §164⑧·소칙 §80①~⑤).
  //   기준시가가 확정된 직후의 **단일 정규화 지점**이다 — 여기서 치환하면 환산취득가액·
  //   기준시가 과세·감면 안분·LTHD·중과 판정이 전부 자동으로 따라온다.
  //   sameAdjustmentPeriod 미제공이거나 요건 미충족이면 undefined → no-op(회귀 0).
  const samePeriodStep = runSameAdjustmentPeriodStep(input);
  if (samePeriodStep) {
    input = samePeriodStep.updatedInput;
    steps.push(samePeriodStep.step);
  }
  // STEP 0.471: 의제취득일(1985.1.1.) 전 «매수» — 영 §176조의2④ ①·② 비교 (preDeemedPurchase 없으면 no-op).
  //   기준시가가 확정된 뒤(0.4·0.47)라 ①이 본 계산과 같은 값이다.
  let preDeemedPurchaseDetail: PreDeemedPurchaseDetail | undefined;
  const preDeemedPurchaseStep = runPreDeemedPurchaseStep(input, options?.acquisitionOverride !== undefined);
  if (preDeemedPurchaseStep && !preDeemedPurchaseStep.applied) warnings.push(preDeemedPurchaseStep.warning);
  if (preDeemedPurchaseStep?.applied) {
    input = preDeemedPurchaseStep.updatedInput;
    steps.push(preDeemedPurchaseStep.step);
    preDeemedPurchaseDetail = preDeemedPurchaseStep.detail;
    if (preDeemedPurchaseStep.dropsEstimatedEcho) pre1990LandResult = undefined;
  }
  let workingInput = input;
  // STEP 0.476: 주택 split **파트** 이월과세 §97조의2① (토지·건물 파트 서브객체 없으면 skip, 재귀 입력은 서브객체를 비우므로 재진입 없음).
  //   🔑 0.475보다 **앞**에 둔다 — 자산 단위 `carryoverTaxation`과 파트 서브객체는 상호배제(R-1)인데, 0.475가 먼저 돌면 재귀 입력(A/B)이
  //   `carryoverTaxation`을 비운 채 파트 서브객체를 그대로 물고 가 leaf S3가 충돌을 못 본다. 이 위치에서는 raw `carryoverTaxation`이 보인다.
  //   서브객체가 없는 입력(대부분)은 `null`이라 0.475로 그대로 이어진다.
  let splitCarryover: SplitCarryoverDetail | undefined;
  const splitCarryoverResult = calcSplitCarryoverScenarios(workingInput, rates, calculateTransferTax);
  if (splitCarryoverResult) {
    splitCarryover = splitCarryoverResult.detail;
    workingInput = splitCarryoverResult.adoptedInput;
    for (const line of splitCarryoverStepLines(splitCarryoverResult.detail)) steps.push({ ...line, amount: 0 });
    // §114조의2 증여자 신축·증축(건물 파트) — 적용/미적용 안내를 경고 목록에도 싣는다(입력이 없으면 undefined)
    const splitDonorBuiltNotice = donorBuiltPenaltyNotice(splitCarryoverResult.detail.building?.donorBuiltPenalty);
    if (splitDonorBuiltNotice) warnings.push(splitDonorBuiltNotice);
    warnings.push(...(splitCarryoverResult.warnings ?? []));
  }
  // STEP 0.475: 배우자등 이월과세 §97조의2 (carryoverTaxation 없으면 skip, 재귀 시 자동 skip)
  let carryoverDetail: CarryoverTaxationDetail | undefined;
  if (rawInput.acquisitionCause === "carryover_gift" && rawInput.carryoverTaxation) {
    const carryoverResult = calcCarryoverScenarios(
      workingInput,
      rates,
      // calculateTransferTax를 주입 — 재귀 호출 시 carryoverTaxation=undefined이므로 무한 루프 없음
      calculateTransferTax,
      // ②3호 비교 결과 강제 — 다건 엔진(신고단위 비교)만 지정한다. 단건은 undefined.
      options?.carryoverScenarioOverride,
    );
    if (carryoverResult) {
      // [echo] 채택 시나리오가 실제로 쓴 §104② 기산 사실. **단건 세액 불변**(바로 아래에서
      // workingInput이 되는 그 입력을 되비출 뿐) — 소비자는 다건 엔진이다
      // (타입 주석 `CarryoverTaxationDetail.adoptedRateBasis` 참조).
      carryoverDetail = {
        ...carryoverResult.detail,
        adoptedRateBasis: pickRateBasisFacts(carryoverResult.adoptedInput),
      };
      // 채택 시나리오 입력으로 workingInput 교체 → 이후 STEP 0.5~11이 그대로 통과
      workingInput = carryoverResult.adoptedInput;
      // §114조의2 증여자 신축·증축 — 적용/미적용 안내를 경고 목록에도 싣는다(입력이 없으면 undefined)
      const donorBuiltNotice = donorBuiltPenaltyNotice(carryoverResult.detail.donorBuiltPenalty);
      if (donorBuiltNotice) warnings.push(donorBuiltNotice);
      // ②1호(수용) 판정의 확인 필요 고지 · D-53 — B 계산의 증여 세대 고지가 §97의2②2호 판단을 가르는 A 채택 비과세(이월과세 전용 문장)
      for (const w of carryoverResult.inheritedWarnings ?? []) if (!warnings.includes(w)) warnings.push(w);
      steps.push({
        label: "배우자등 이월과세 판정",
        formula: carryoverResult.detail.isEligible
          ? `Scenario A(결정세액 ${carryoverResult.detail.scenarioA.determinedTax.toLocaleString("ko-KR")}) vs B(${carryoverResult.detail.scenarioB.determinedTax.toLocaleString("ko-KR")}) → ${carryoverResult.detail.adoptedScenario} 채택${
              // 다건 신고에서는 판정이 **신고 전체 결정세액**(§92③2호)으로 이뤄진다.
              // 그 사실을 적지 않으면 위 두 금액만 보고 「작은 쪽이 채택됐다」는 오독이 생긴다.
              options?.carryoverScenarioOverride ? " (신고 전체 결정세액 비교 · §92③2호)" : ""
            }`
          : `이월과세 적용배제 (사유: ${carryoverExclusionReasonLabel(carryoverResult.detail.exclusionReason)})`,
        amount: 0,
        legalBasis: TRANSFER.CARRYOVER_TAXATION,
      });
    }
  }

  /**
   * STEP 0.48 부담부증여 §159 — 800줄 정책 분리 (P5): runBurdenedGiftStep
   *
   * 🔴 **§159의 입력 소스는 `rawInput`이 원칙이되, 이월과세가 교체했으면 그쪽이 정본이다**
   * (2026-08-10 D-7a). `runBurdenedGiftStep`은 §159 산정에 필요한 값을 첫 인자에서 읽는데,
   * 종전에는 그것이 항상 `rawInput`이라 STEP 0.475가 만든 **시나리오 A의 입력이 통째로
   * 무시**됐다 — 시나리오 A 내부 재귀 호출에서는 반영되는데 **채택 후 본 계산에서는 사라져**,
   * 「비교는 A로 이겨 놓고 세액은 B로 내는」 상태가 된다.
   *
   * 교체 대상 3개는 모두 §97의2①이 직접 정한 것이다:
   *   · `burdenedGiftInfo`      — 취득가액(1호) + 증여세 상당액(3호) 전달분
   *   · `capitalExpenditure`    — 당초 증여자 자본적지출 합산분(2호). K-4가 읽는다
   *   · `transferExpense`       — 위와 짝(§100② 성질별 안분에서 함께 쓰인다)
   *
   * 이월과세를 타지 않으면(`carryoverDetail` undefined) 종전과 **완전히 동일**하다.
   */
  const bgSourceInput: TransferTaxInput = carryoverDetail
    ? {
        ...rawInput,
        burdenedGiftInfo: workingInput.burdenedGiftInfo,
        capitalExpenditure: workingInput.capitalExpenditure,
        transferExpense: workingInput.transferExpense,
        // 부담부증여 × 이월과세 × 증여자 신축·증축(PR-4) — 채택(A) 입력의 «신축·증축» 사실을 §159 step 이 읽게 한다(K-5/K-7 가산세 base 를 step 이 만든다).
        ...(workingInput.penaltyDonorBuilt && rawInput.transferType === "burdened_gift" ? donorBuiltFactsOf(workingInput) : {}),
      }
    : rawInput;
  const bgStep = runBurdenedGiftStep(bgSourceInput, workingInput, steps, inheritedAcquisitionStep);
  const transferBurdenedGiftBreakdown = bgStep.breakdown;
  workingInput = bgStep.workingInput;
  warnings.push(...bgStep.notices);
  // 의제취득일 전 자산을 기준시가로 평가한 부담부증여(Q-25)는 3자 max를 쓰지 않는다 — 적용되지 않는 ①②③ 비교 단계·카드를 남기지 않는다.
  // 의제취득일 이후 §163⑨ 결과는 실지(K-4)에서만 A가 된다(`postDeemedAcquisitionOf`) — 담보 승 · 다른 산정방식이면 같은 이유로 지운다.
  const bgPostDeemedUnused =
    !!transferBurdenedGiftBreakdown && !inheritedAcquisitionStep?.bgPreDeemed &&
    !inheritedAcquisitionStep?.result.preDeemedBreakdown && transferBurdenedGiftBreakdown.acquisitionMethodUsed !== "actual";
  if ((transferBurdenedGiftBreakdown?.preDeemed?.basis === "deemed_std" || bgPostDeemedUnused) && inheritedAcquisitionStep) {
    const at = steps.indexOf(inheritedAcquisitionStep.step);
    if (at >= 0) steps.splice(at, 1);
    inheritedAcquisitionStep = undefined;
  }

  /**
   * §99의4①·§98의9①의 「그 주택 취득 **전에 보유하던** 다른 주택」 판정용 일반주택 취득일 (D4-05).
   *
   * 두 조문의 보유 주체는 **1세대**다. 이월과세(소득세법 §97의2①)는 취득가액만 의제하고
   * 취득시기를 의제하지 않으므로, 시나리오 A의 `workingInput.acquisitionDate`(증여자 취득일)로
   * 판정하면 안 된다 — STEP 0.45가 같은 이유로 이미 원본 `input`을 쓴다.
   *
   * 다만 증여자와 증여일부터 양도일까지 **계속 같은 세대**로 확인되면(배우자는 소득세법 §88 6호 기준 혼인 유지) 세대 보유 시작일이다 —
   * `one-house/gift-household-basis.ts`의 한 leaf가 정한다(결정 #33). 미확인은 양도자 본인의 취득일이다.
   */
  const hceGeneralHouseAcquisitionDate = resolveHceGeneralHouseAcquisitionDate(input);
  return {
    parsedRates,
    input,
    workingInput,
    pre1990LandResult,
    inheritedAcquisitionStep,
    carryoverDetail,
    splitCarryover,
    transferBurdenedGiftBreakdown,
    hceGeneralHouseAcquisitionDate,
    preDeemedPurchaseDetail,
  };
}


/** 정본은 leaf(`one-house/hce-general-house-acquisition-date.ts`) — 기존 호출부를 위해 다시 내보낸다(2026-11 리뷰 D-72). */
export { resolveHceGeneralHouseAcquisitionDate };

/**
 * STEP 0.45 ~ 0.62 — **중과·비사업용 판정 전처리**
 *
 * `runPreCalculationSteps`가 입력을 확정한 뒤, STEP 0.65(재개발 분기)·STEP 1(비과세) 앞에
 * 놓이는 판정들이다. 같은 이유(파일 크기 정책 · CB-08)로 함께 옮겼다.
 *
 *   STEP 0.45 차감형 감면주택 중과 배제 선판정 (소령 §167의3①5호·§167의10①2호)
 *   STEP 0.5  다주택 중과 판정
 *   STEP 0.6  비사업용 토지 판정
 *   STEP 0.62 상업용건물·오피스텔 부수토지 기준면적 초과분 (지령 §101①2호·§101②)
 *
 * 🔑 옮긴 것은 위치뿐이다. `effectiveInput`은 호출부에서 **후속 STEP이 재할당**하므로
 *   `let`으로 받아야 한다 — const로 받으면 STEP 0.35 환산 등이 막힌다.
 */
export function runSurchargeAndLandSteps(
  input: TransferTaxInput,
  workingInput: TransferTaxInput,
  parsedRates: ReturnType<typeof parseRatesFromMap>,
  steps: CalculationStep[],
  /** STEP 0.9와 같은 §99의4·§98의9 기준일 — 15호 ① 요소 주택 수가 비과세와 같은 값을 보게(E-14) */
  hceGeneralHouseAcquisitionDate?: Date,
  /** STEP 0.62 «판정하지 않은 사항» 고지를 싣는 호출부 배열(참조 push — NBL2611-V10-BX06). 생략하면 싣지 않는다. */
  warnings?: string[],
): {
  /** STEP 4.05 §98의2 특칙이 downstream에서 다시 읽는다 — 같은 신호를 두 번 만들지 않는다 */
  surchargeExclusionByReduction: ReturnType<typeof resolveSurchargeExclusionByReduction>;
  multiHouseSurchargeResult: ReturnType<typeof runMultiHouseSurchargeStep>;
  nonBusinessLandJudgment: ReturnType<typeof runNonBusinessLandStep>["nonBusinessLandJudgment"];
  effectiveInput: TransferTaxInput;
} {
  // §77 감면주택 판정(5호)의 취득일 — STEP 8 감면 계산과 같다. 이월과세를 적용한 계산이면 증여자 취득일이다(§77⑨).
  const dates77 = withAdoptedAcquisitionDates(input, workingInput);
  // STEP 0.45: 차감형 감면주택(§99의3·§99·§98의8)·§77 수용 감면주택 중과 배제 선판정 — 소령 §167의3①5호·§167의10①2호.
  // 적격 시 양도 주택에 isTaxSpecialExemption 주입 → 기존 중과 엔진 경로로 배제 (D-11 자동화).
  //
  // 입력은 원본 `input` 기준 — STEP 4.6 본판정(resolveIncomeDeduction(input, ...))과 동일하게 맞춘다.
  // 감면 요건의 "취득일·5년 보유"는 양도자가 그 주택을 실제 취득한 날 기준이다. 이월과세(소득세법
  // §97의2①)는 "양도차익 계산상 필요경비(취득가액)"만 증여자 취득 당시 금액으로 의제할 뿐 취득시기를
  // 의제하지 않으므로(보유기간 승계는 §95④·§104② 별도 명문, 감면 5년에는 미적용), workingInput의
  // 증여자 취득일(carryover.ts donorAcquisitionDate)로 감면을 판정하면 선판정·본판정이 어긋난다 (리뷰 M-2).
  const surchargeExclusionByReduction = resolveSurchargeExclusionByReduction(input.reductions, {
    transferDate: input.transferDate,
    acquisitionDate: input.reductionHouseAcquisitionDate ?? input.acquisitionDate,
    assetContractDate: input.assetContractDate,
    transferPrice: input.transferPrice,
    // 고가주택·소유자 분리 판정은 STEP 4.6 본판정(`runIncomeAndBaseSteps`)과 같은 값을 넘긴다 — 감면은 불성립인데 중과만 배제되는 어긋남 방지 (NH-10 · NH-08).
    // 증여가액은 STEP 0.48 이후에야 생기므로 `workingInput`에서 읽는다(소유자 분리 값은 둘이 같다).
    // 지분 양도의 고가주택 판정은 물건 전체 가액 — 본판정과 같은 `input.totalPropertyTransferPrice` (NH-26).
    totalPropertyTransferPrice: input.totalPropertyTransferPrice,
    burdenedGiftDenominator: workingInput.burdenedGiftDenominator,
    selfOwns: input.selfOwns,
    standardPriceAtTransfer: input.standardPriceAtTransfer,
    // 취득 원인 게이트 — STEP 4.6 차감·재개발 Step C.5와 같은 값. 상속·증여(지분 포함)·이월과세 증여로 받은 주택은
    // §99·§99의3 «감면되는 주택»이 아니라 소령 §167의3①5호 중과 배제도 없다 (NH-03 · NH-17 · NH-40 · L1c).
    acquisitionCause: reductionAcquisitionCauseOf(input),
    // 재개발 분기(Step C.5)만 승계조합원 사실을 읽는다 — 같은 분기 조건일 때만 넘긴다 (NH-16)
    isRedevSuccessorMember:
      isRedevelopmentActive(input.propertyType, input.redevelopment, input.isSuccessorRightToMoveIn) &&
      input.redevelopment?.isSuccessorMember === true,
    // 완공 아파트 조합원 갈래도 Step C.5와 같은 분기 조건일 때만 — 준공일 축 판정이 갈리지 않게 (NH-36)
    redevMemberNewHouse: isRedevelopmentActive(input.propertyType, input.redevelopment, input.isSuccessorRightToMoveIn)
      ? redevMemberNewHouseOf(input.redevelopment, input.acquisitionDate)
      : undefined,
    // 조특법 §129② — 미등기면 STEP 4.6이 감면을 막는다. 같은 게이트로 «감면되는 주택»도 아니다 (NH-58).
    isUnregistered: input.isUnregistered,
    // SR1225-60 — §77 세액감면. 취득일(`dates77`)·미등기·겹친 감면 선택은 STEP 8 감면 계산과 같은 값·같은 함수로 본다.
    expropriation5ho: expropriation5hoStatus(input.reductions, {
      transferDate: input.transferDate,
      acquisitionDates: [reductionAcquisitionDatesOf(dates77).section77, expropriationLandAcquisitionDate(dates77)],
      // 물건 전체 가액(`totalPropertyTransferPrice`)이 있으면 그 값과 견준다 — `ownershipRatio`가 없는 본문(API 직접 호출)도 같다.
      //   1세대1주택 단위 카드만 그 칸이 주택 + 부수토지 합계액으로 덮여 있어(`applyOneHouseUnitPrice`) 카드 자신의 양도가액을 쓴다.
      enteredTransferPrice: input.transferPriceApportioned
        ? undefined
        : input.oneHouseUnitPriced ? input.transferPrice : (input.totalPropertyTransferPrice ?? input.transferPrice),
      isUnregistered: input.isUnregistered,
    }),
  });

  // 겸용 토지 파트 카드의 §154①·§155 선판정(중과 배제)도 주택의 취득일로 본다(`house-judgment-view.ts`).
  const multiHouseSurchargeResult = runMultiHouseSurchargeStep(
    houseJudgmentView(workingInput),
    parsedRates,
    steps,
    surchargeExclusionByReduction,
    hceGeneralHouseAcquisitionDate,
  );
  // MHS2612-MS-20 · SR1225-38 — 재개발 중과 판정의 확인 필요 경고는 재개발 결과에 중과 카드가 없어 호출부 `warnings`(결과 `warnings`)로 싣는다(일반 경로는 닿지 않는다).
  if (warnings && workingInput.propertyType === "redevelopment_apt") {
    const notices = redevCalcSurchargeNotices(workingInput, multiHouseSurchargeResult, (alt) =>
      runMultiHouseSurchargeStep(alt, parsedRates, [], surchargeExclusionByReduction, hceGeneralHouseAcquisitionDate),
    );
    for (const n of notices) if (!warnings.includes(n)) warnings.push(n);
  }

  /**
   * 명부 없는 fallback — 정밀 경로는 양도 주택 행에 감면주택 표지를 주입해 중과를 닫는다(`runMultiHouseSurchargeStep`).
   * 행이 없으면 그 주입이 닿지 않아 §98 계열 적격 주택에 중과세율과 장특 0이 함께 붙었다(리뷰 US-38 · 실측 2주택 247,016,000 ↔ 99,913,000).
   * 파생 입력 표지로 fallback 술어(`resolveSurchargeApplication`)가 두 축을 함께 닫게 하고, 같은 배제 단계를 남긴다.
   */
  const fallbackExcludedByReduction =
    !multiHouseSurchargeResult && surchargeExclusionByReduction.excluded && isFallbackSurchargeCandidate(workingInput);
  // 명부가 없으면 세대 구성은 입력 주택 수 + 함께 보낸 산입 권리 수다(`noRosterCountedRightCount` — 2026-11-23 전에는 권리를 세지 않았다).
  //   주택만이면 3주택 이상 §167의3① 직접, 2주택 §167의10①2호 준용(US-85) · 권리가 있으면 `surchargeExclusionBasis`가 §167의4·§167의11로 가른다.
  if (fallbackExcludedByReduction) {
    steps.push(buildSurchargeExclusionStep(withSurchargeExclusionRegime(
      surchargeExclusionByReduction,
      {
        countedRightCount: noRosterCountedRightCount(workingInput.presaleRights, workingInput.undatedRightCount), // SR1225-36
        effectiveHouseCount: workingInput.householdHousingCount + noRosterCountedRightCount(workingInput.presaleRights, workingInput.undatedRightCount),
      },
    )));
  }

  // eslint-disable-next-line prefer-const -- effectiveInput은 후속 STEP에서 파생 입력으로 재할당
  let { nonBusinessLandJudgment, effectiveInput } = runNonBusinessLandStep(
    fallbackExcludedByReduction ? { ...workingInput, surchargeExcludedByReduction: true } : workingInput,
    parsedRates,
    steps,
  );

  // STEP 0.62: 상업용건물·오피스텔 부수토지 기준면적 초과분 비사업용 판정
  // (「지방세법 시행령」 §101①2호·§101②). commercialAppurtenantLand 미제공 시 no-op.
  // STEP 0.35(:249 CB 환산)보다 **먼저** 실행되지만, 그 STEP이 spread로 재구성하므로
  // 여기서 주입한 isNonBusinessLand·nonBusinessLandAreaRatio는 보존된다.
  effectiveInput = runCommercialAppurtenantLandStep(effectiveInput, steps, warnings);
  return {
    surchargeExclusionByReduction,
    multiHouseSurchargeResult,
    nonBusinessLandJudgment,
    effectiveInput,
  };
}
