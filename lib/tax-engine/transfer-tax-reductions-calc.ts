/**
 * H-8: calcReductions — 감면 계산 (R-1 ~ R-5 + R-2-97, 조특법 §127⑦ 중복배제)
 *
 * transfer-tax-rate-calc.ts 800줄 정책 분리 (2026-06-11).
 * 외부 import 호환을 위해 transfer-tax-rate-calc.ts에서 re-export 유지.
 */

import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { reductionTypeLabelOf } from "./transfer-reduction-type-labels";
import { TRANSFER } from "./legal-codes/transfer";
/**
 * §90①의 `B`를 감면율별 조각으로 싣는다 — 소득 0인 조각은 버리고 **감면율 오름차순**으로 정렬.
 *
 * 정렬 순서가 곧 「소득세법」 §103②의 기본공제 흡수 순서다. §103②은 감면소득 **내부의**
 * 순서를 정하지 않지만, §77(현금·채권)·§77의2(현금·대토)의 단건 산식이 이미 **낮은 율부터**
 * 배정하고 있어 그 해석을 그대로 따른다 — 다건이 다른 순서를 쓰면 같은 사안의 세액이
 * 경로마다 갈린다.
 */
function reducibleBuckets(
  buckets: ReducibleIncomeBucket[],
): ReducibleIncomeBucket[] | undefined {
  const kept = buckets.filter((b) => b.income > 0);
  if (kept.length === 0) return undefined;
  return [...kept].sort((a, b) => a.rate - b.rate);
}

import type { ParsedRates } from "./transfer-tax-helpers";
import {
  calculatePublicRentalLandReduction,
  PUBLIC_RENTAL_LAND,
  PUBLIC_RENTAL_LAND_PRIOR,
  type PublicRentalLandResult,
} from "./public-rental-land-reduction";
import {
  type NewHousingReductionInput,
  type NewHousingReductionResult,
  determineNewHousingReduction,
} from "./new-housing-reduction";
import {
  type PublicExpropriationReductionResult,
  type ReductionAcquisitionDates,
  calculatePublicExpropriationReduction,
  NON_HEIR_BEQUEST_77_NOTE,
} from "./public-expropriation-reduction";
import type { ReductionPartsByType } from "./transfer-tax-parcel-reduction-parts";
import {
  type SelfFarmingReductionResult,
  calculateSelfFarmingReduction,
} from "./self-farming-reduction";
import { evaluateRental97TaxAmount } from "./transfer-reductions/rental-97-router";
import { isIncomeDeductionTrack } from "./transfer-reductions/income-deduction-router";
import { candidatesByChoice } from "./transfer-reduction-choice";
import { isWithin5YearsCheck } from "./transfer-reductions/new-99-3";
import { type UnsoldHybridResult } from "./transfer-reductions/unsold-hybrid";
import { evaluateAnyHybridTaxAmount } from "./transfer-reductions/unsold-hybrid-p3";
import { limitHybridTaxReduction } from "./public-expropriation-reduction";
import { excluded992LandStep } from "./transfer-reductions/excess-land-scope";
import type { Rental97Result } from "./transfer-reductions/types";
import type { NewHousingMatrixData } from "./schemas/rate-table.schema";
import type { TransferReduction } from "./types/transfer.types";
import type { ReducibleIncomeBucket } from "./types/transfer-result.types";
import { applyRentalGainShare } from "./transfer-reductions/rental-97-shared-helpers";
import {
  calculateGbDesignatedLandReduction,
  type GbDesignatedLandResult,
} from "./gb-designated-land-reduction";
import {
  calculateReplacementLandReduction,
  type ReplacementLandResult,
} from "./replacement-land-reduction";

export interface ReductionsResult {
  reductionAmount: number;
  reductionType?: string;
  /** 적용된 감면의 내부 식별자 (합산 재계산·§133 한도 그룹핑용) */
  reductionTypeApplied?: string;
  /**
   * 감면대상 양도소득금액 (합산 재계산의 분자).
   * 편입일 부분감면 시 편입일 비율로 안분된 소득, 편입 없으면 전체 소득.
   */
  reducibleIncome?: number;
  /**
   * §90①의 C를 흡수시킬 감면대상소득 버킷 (감면율 오름차순).
   * 상세: `TransferTaxResult.reducibleIncomeBuckets`.
   */
  reducibleIncomeBuckets?: ReducibleIncomeBucket[];
  /**
   * 다건 합산 M-8이 `reducibleIncome`에 **추가로 곱해야 할** 감면율.
   *
   * M-8(`transfer-tax-aggregate-reduction-step.ts`)은 `reducibleIncome`을 「감면율이 이미
   * 반영된 감면대상소득」으로 전제하고 `calculatedTax × reducibleIncome / taxBase`를 그대로
   * 감면세액으로 쓴다. §77·§77의2·§77의3·§69는 그 전제를 지키지만, §97 계열·legacy 장기임대·
   * legacy 신축·하이브리드는 **별지84호 부표1 ⑲가 「감면율 前」 금액을 요구**하기 때문에
   * (부표1 작성방법 16번 — 감면율은 서식의 별도 칸) 감면율을 곱하지 않은 값을 넣는다.
   * 그래서 §97① 본문(50%)이 다건 경로에서 **정확히 2배** 감면됐다(코드리뷰 D8-01).
   *
   * 표시 계약(⑲·PDF·상세명세 — `components/calc/results/transfer/reduction-eligible-income.ts`)을
   * 깨지 않기 위해 `reducibleIncome`은 그대로 두고, 잔여 감면율만 여기로 운반한다.
   * 이미 감면율이 반영된 유형은 이 값을 설정하지 않는다(= 1로 취급).
   *
   * anchor: `__tests__/tax-engine/transfer/aggregate-reduction-rate-parity.anchor.test.ts`
   */
  aggregateReductionRate?: number;
}

/** §77·§77의3 불성립 사유 뒤에 수유자 고지를 붙인다(`NON_HEIR_BEQUEST_77_NOTE`). 성립이거나 수유자가 아니면 그대로다. */
function withNonHeirBequest77Note<T extends { isEligible: boolean; notEligibleReason?: string }>(
  result: T,
  nonHeirBequest: boolean | undefined,
): T {
  if (nonHeirBequest !== true || result.isEligible) return result;
  return {
    ...result,
    notEligibleReason: result.notEligibleReason
      ? `${result.notEligibleReason} — ${NON_HEIR_BEQUEST_77_NOTE}`
      : NON_HEIR_BEQUEST_77_NOTE,
  };
}

/**
 * 조특법 §129② — 「미등기양도자산에 대해서는 양도소득세의 비과세 및 **감면**에 관한 규정을
 * 적용하지 아니한다」(D15). 비과세 배제(소득세법 §91①)는 `checkExemption`이 맡는다.
 *
 * 감면은 두 트랙에 걸쳐 있다 — 세액감면형(`calcReductions`, 마지막 인자)과 차감형
 * (`resolveIncomeDeduction` 호출부 — `transfer-tax.ts` STEP 4.6·`transfer-tax-redevelopment.ts`).
 * 한쪽만 막으면 다른 트랙으로 새므로 둘 다 막고, 감면을 선택했을 때만 이 안내를 결과에 싣는다.
 */
export function unregisteredReductionNotice(input: {
  isUnregistered?: boolean;
  reductions?: ReadonlyArray<unknown>;
  newHousingDetails?: unknown;
}): string | undefined {
  if (!input.isUnregistered) return undefined;
  if (!((input.reductions?.length ?? 0) > 0 || input.newHousingDetails)) {
    return undefined;
  }
  return `미등기양도자산에는 양도소득세 감면을 적용하지 않습니다(${TRANSFER.REDUCTION_UNREGISTERED_EXCLUSION}) — 선택한 감면을 계산에서 제외했습니다.`;
}

/**
 * 자경농지 감면 규칙 행 부재 고지 (세액 불변) — 계획서 `docs/00-pm/self-farming-rule-row-missing.plan.md` Q-1 a.
 *
 * `tax_rates`의 `transfer:deduction:self_farming` 행은 운영 DB에도 effective 2023-01-01 **한 건뿐**이라 그 전 양도는
 * `selfFarmingRules`가 `undefined`다. 필수 규칙(누진·장특·기본공제·중과·1세대1주택)은 행이 없으면
 * `TaxRateNotFoundError`를 던지지만 이 규칙은 선택 항목이라, `calcReductions`의 자경농지 분기가 통째로 건너뛰어져
 * **감면 0원·경고 0건**이었다. 감면을 입력한 사용자에게 «계산하지 못했다»는 사실을 알린다 — 세액은 건드리지 않는다.
 *
 * 연혁 행 추가·조특법 §133 한도 연혁 정정은 이번 범위가 아니다(계획서 Q-1 b — 부칙 적용례 미확정).
 * 미등기양도는 감면 전부가 배제돼(§129②) `unregisteredReductionNotice`가 따로 안내하므로 여기서는 싣지 않는다.
 */
export function selfFarmingRuleMissingNotice(input: {
  isUnregistered?: boolean;
  reductions?: ReadonlyArray<{ type: string }>;
  selfFarmingRules?: unknown;
}): string | undefined {
  if (input.isUnregistered) return undefined;
  if (input.selfFarmingRules) return undefined;
  if (!input.reductions?.some((r) => r.type === "self_farming")) return undefined;
  return (
    `자경농지 감면(${TRANSFER.REDUCTION_SELF_FARMING})을 선택했지만 양도일에 적용할 자경농지 감면 규칙이 세율표에 없어 ` +
    `감면을 계산하지 못했습니다 — 감면 0원으로 계산한 결과입니다. 양도일 시점의 ${TRANSFER.REDUCTION_SELF_FARMING}·` +
    `${TRANSFER.REDUCTION_ANNUAL_LIMIT}을 직접 확인하세요(확인 필요).`
  );
}

export function calcReductions(
  calculatedTax: number,
  reductions: TransferReduction[],
  selfFarmingRules: ParsedRates["selfFarmingRules"] | undefined,
  newHousingDetails?: NewHousingReductionInput,
  newHousingMatrix?: NewHousingMatrixData,
  transferDate?: Date,
  transferIncome?: number,
  basicDeduction?: number,
  taxBase?: number,
  // NEW: 자경농지 편입일 부분감면을 위한 주 자산 취득일·기준시가 3점값 전파
  acquisitionDate?: Date,
  standardPriceAtAcquisition?: number,
  standardPriceAtTransfer?: number,
  // Phase 2 (2026-06-11): §97의2·§97의5 시한 판정용 매매계약일 (자산-수준 assetContractDate)
  assetContractDate?: Date,
  /** 조특법 §129② — 미등기양도자산이면 감면 전부 미적용 (D15) */
  isUnregistered?: boolean,
  /** §77·§77의2·§77의3 취득 시기 판정 입력 — 토지·건물 분리 자산(`buildSplitReductionParts`) · 다필지(`buildParcelReductionParts`) */
  reductionParts?: ReductionPartsByType,
  /**
   * §77·§77의2·§77의3의 취득일 — 상속·이월과세 의제가 감면마다 다르다(`reductionAcquisitionDatesOf`).
   * 미제공이면 `acquisitionDate`. 자경농지 등 다른 감면은 계속 `acquisitionDate`를 쓴다.
   */
  expropriationDates?: Partial<ReductionAcquisitionDates>,
  /**
   * 상속인이 아닌 수유자(유증·사인증여) — §69 피상속인 경작기간을 합산하지 않는다(조특령 §66⑪·⑫ · 조심2021구1132).
   * §77·§77의3의 피상속인 취득일 소급은 `expropriationDates`를 만드는 쪽이 이미 뺐다 — 여기서는 불성립 사유에 고지만 붙인다.
   */
  nonHeirBequest?: boolean,
  /**
   * §97의5 감면대상 소득(「소득세법」 §90①의 B)의 기준 — **임대주택분** 양도소득금액.
   * 겸용주택(`transfer-tax-mixed-use-totals.ts`)은 `transferIncome`이 주택분·상가분·비사업용토지분
   * 합계라 주택분만 넘긴다. 미제공이면 `transferIncome` 전체.
   */
  rental975ReducibleBaseIncome?: number,
  /**
   * 입력 최상위 양도원인 — §77의2① 「해당 공익사업의 시행자에게 양도」 요건의 **대체값**이다(`replacement-land-reduction.ts`).
   * 감면 행의 `transferCause`(④가 자산-수준 값을 싣는다)가 우선이고, 행에 없을 때만 이 값을 쓴다 — 직접 API는 최상위 `transferCause`를 싣기 때문이다.
   * 둘 다 없으면 «모름»이라 불성립 + 확인 필요(NBL2611-C11).
   */
  transferCause?: "general" | "public_expropriation",
): ReductionsResult & {
  newHousingReductionDetail?: NewHousingReductionResult;
  publicExpropriationDetail?: PublicExpropriationReductionResult;
  gbDesignatedLandDetail?: GbDesignatedLandResult;
  publicRentalLandDetail?: PublicRentalLandResult;
  replacementLandDetail?: ReplacementLandResult;
  selfFarmingReductionDetail?: SelfFarmingReductionResult;
  rental97TaxDetail?: Rental97Result;
  hybridTaxDetail?: UnsoldHybridResult;
} {
  // 조특법 §129② — 레거시 `newHousingDetails`도 이 함수 안에서 소비되므로 함께 닫힌다.
  if (isUnregistered) return { reductionAmount: 0 };
  if (reductions.length === 0 && !newHousingDetails) {
    return { reductionAmount: 0 };
  }

  // 조특법 §127⑦ 감면 중복 배제: 1건만 적용 — 무엇을 쓸지는 진입부가 세액 합계로 고른다(`transfer-reduction-choice.ts`)
  interface ReductionCandidate {
    amount: number;
    type: string;
    /** 이 후보를 낸 감면 행의 유형 — 결과 id(`type`)와 다를 수 있다(자경 3종 · §97의10 종전 규정) */
    source?: string;
    /** 감면대상 양도소득금액 (합산 재계산용 분자, 편입 부분감면 시 비율 적용 후) */
    reducibleIncome?: number;
    /**
     * §90①의 C를 흡수시킬 감면대상소득 버킷 (감면율 오름차순).
     * 자체 산식에서 기본공제를 배정·차감하는 §77·§77의2·§77의3만 싣는다 —
     * 그 세 유형은 `reducibleIncome`에 감면율까지 박아 두어 M-8이 B·E를 복원할 수 없다.
     * 상세: `TransferTaxResult.reducibleIncomeBuckets`.
     */
    reducibleIncomeBuckets?: ReducibleIncomeBucket[];
  /**
   * 다건 합산 M-8이 `reducibleIncome`에 **추가로 곱해야 할** 감면율.
   *
   * M-8(`transfer-tax-aggregate-reduction-step.ts`)은 `reducibleIncome`을 「감면율이 이미
   * 반영된 감면대상소득」으로 전제하고 `calculatedTax × reducibleIncome / taxBase`를 그대로
   * 감면세액으로 쓴다. §77·§77의2·§77의3·§69는 그 전제를 지키지만, §97 계열·legacy 장기임대·
   * legacy 신축·하이브리드는 **별지84호 부표1 ⑲가 「감면율 前」 금액을 요구**하기 때문에
   * (부표1 작성방법 16번 — 감면율은 서식의 별도 칸) 감면율을 곱하지 않은 값을 넣는다.
   * 그래서 §97① 본문(50%)이 다건 경로에서 **정확히 2배** 감면됐다(코드리뷰 D8-01).
   *
   * 표시 계약(⑲·PDF·상세명세 — `components/calc/results/transfer/reduction-eligible-income.ts`)을
   * 깨지 않기 위해 `reducibleIncome`은 그대로 두고, 잔여 감면율만 여기로 운반한다.
   * 이미 감면율이 반영된 유형은 이 값을 설정하지 않는다(= 1로 취급).
   *
   * anchor: `__tests__/tax-engine/transfer/aggregate-reduction-rate-parity.anchor.test.ts`
   */
  aggregateReductionRate?: number;
  }
  const candidates: ReductionCandidate[] = [];
  let newHousingReductionDetail: NewHousingReductionResult | undefined;
  let publicExpropriationDetail: PublicExpropriationReductionResult | undefined;
  let gbDesignatedLandDetail: GbDesignatedLandResult | undefined;
  let publicRentalLandDetail: PublicRentalLandResult | undefined;
  let replacementLandDetail: ReplacementLandResult | undefined;
  let selfFarmingReductionDetail: SelfFarmingReductionResult | undefined;

  // R-2-97: 장기임대 §97 시리즈 세액감면 (§97 본문/단서·§97의2·§97의5) — Phase 2 (2026-06-11)
  // §127⑦ 중복배제: candidates max 패턴 합류. §97의3·§97의4(장특 계열)는 STEP 4에서 별도 처리.
  let rental97TaxDetail: Rental97Result | undefined;
  if (transferDate) {
    const rental97Result = evaluateRental97TaxAmount(reductions, {
      transferDate,
      acquisitionDate,
      contractDate: assetContractDate,
      stdPriceAtAcquisition: standardPriceAtAcquisition,
      stdPriceAtTransfer: standardPriceAtTransfer,
      calculatedTax,
      // §97의5 — 「소득세법」 §90① 감면세액 산식 (B − C) ÷ D
      transferIncome,
      basicDeduction,
      taxBase,
      reducibleBaseIncome: rental975ReducibleBaseIncome,
    });
    if (rental97Result) {
      rental97TaxDetail = rental97Result;
      if (
        rental97Result.isEligible &&
        rental97Result.effectCategory === "tax_amount" &&
        rental97Result.reductionAmount > 0
      ) {
        // §97의5①은 「임대기간 중 발생한 양도소득」이 감면 대상이므로 안분비율을 곱한다.
        // §97 본문·단서·§97의2는 rentalGainRatio가 1이라 자동으로 전액이 된다.
      // ⑲ 세액감면대상금액(별지84호 부표 1) = 「§90① 세액감면방식 적용 시 양도자산의 감면소득금액」.
      // **감면율은 서식의 별도 칸**(부표 1 작성방법 16번)이므로 여기에는 감면율을 곱하지 않는다.
        candidates.push({
          amount: rental97Result.reductionAmount,
          type: rental97Result.id,
          // ⑲ 감면대상 소득 = §90①의 B — §97의5가 §90① 산식을 탔으면 그 B(겸용은 주택분 한정)
          reducibleIncome:
            "section90" in rental97Result && rental97Result.section90
              ? rental97Result.section90.reducibleIncome
              : transferIncome === undefined
                ? undefined
                : applyRentalGainShare(transferIncome, rental97Result),
          aggregateReductionRate: rental97Result.reductionRate,
        });
      }
    }
  }

  // P2·P3 (2026-06-12): §98의3·§98의5·§98의6·§98의7·§99의2 하이브리드 5년 내 세액감면 — §127⑦ max 합류.
  // 5년 후 차감 경로는 STEP 4.6 income-deduction-router가 담당 (이중 혜택 없음 —
  // evaluator가 effectCategory로 단일 경로 보장).
  let hybridTaxDetail: UnsoldHybridResult | undefined;
  if (transferDate) {
    const hybridResult = evaluateAnyHybridTaxAmount(reductions, {
      transferDate,
      acquisitionDate,
      assetContractDate,
      calculatedTax,
    });
    if (hybridResult) {
      // §99의2 감면대상기존주택 — 배율 초과 토지를 뺀 감면소득으로 「소득세법」 §90① 산식을 쓴다(조특령 §99의2③·④)
      const only992 = hybridResult.id === "unsold_99_2" ? reductionParts?.byType.unsold_99_2 : undefined;
      let eligible992: number | undefined;
      if (only992 && hybridResult.reductionAmount > 0 && transferIncome !== undefined && basicDeduction !== undefined && taxBase !== undefined) {
        const limited = limitHybridTaxReduction(hybridResult.taxReductionRate, only992, { calculatedTax, transferIncome, basicDeduction, taxBase });
        hybridResult.reductionAmount = limited.amount;
        eligible992 = limited.eligibleIncome;
        hybridResult.excludedLandIncome = transferIncome - limited.eligibleIncome;
        hybridResult.reductionFormula = limited.formula;
        hybridResult.formulaSteps.unshift(excluded992LandStep(hybridResult.excludedLandIncome));
        if (limited.partWise) hybridResult.partWise = limited.partWise;
      }
      hybridTaxDetail = hybridResult;
      if (
        hybridResult.isEligible &&
        hybridResult.effectCategory === "tax_amount" &&
        hybridResult.reductionAmount > 0
      ) {
      // ⑲ 세액감면대상금액(별지84호 부표 1) = 「§90① 세액감면방식 적용 시 양도자산의 감면소득금액」.
      // **감면율은 서식의 별도 칸**(부표 1 작성방법 16번)이므로 여기에는 감면율을 곱하지 않는다.
        candidates.push({
          amount: hybridResult.reductionAmount,
          type: hybridResult.id,
          reducibleIncome: eligible992 ?? transferIncome,
          aggregateReductionRate: hybridResult.taxReductionRate,
        });
      }
    }
  }

  // R-3-V2: 신축/미분양 정밀 엔진 (legacy 경로)
  //
  // 🔴 **§127⑦ 트랙 교차 배제** (코드리뷰 D3-03).
  //   이 legacy 매처는 §99·§99의3까지 「산출세액 × 일수비율」 **세액감면**으로 계산하는데,
  //   두 조문의 정본은 소득차감형(§90② — 조특령 §99①·§99의3② 기준시가 안분)이고
  //   `transfer-reductions/new-99.ts`·`new-99-3.ts`가 이미 구현하고 있다.
  //   `reductions[]`에 정본 조문이 선택돼 있는데 여기서 또 세액감면 후보를 밀면
  //   차감형과 세액감면형이 **동시 적용**돼 §127⑦을 우회한다(D10-01과 같은 결함 클래스).
  //
  //   ⚠️ `newHousingDetails`는 `reductions[]` 밖의 **별도 파라미터**라 ⑧ validate의
  //     트랙 교차 차단이 보지 못한다 — 그래서 엔진에서 막는다.
  //     (⑤ 클라이언트에 `newHousingDetails` 생성처가 0건이라 현재는 direct-API 전용 경로다.)
  const hasIncomeDeductionSelected =
    transferDate !== undefined &&
    acquisitionDate !== undefined &&
    reductions.some((r) =>
      isIncomeDeductionTrack(r.type, isWithin5YearsCheck(acquisitionDate, transferDate)),
    );
  if (newHousingDetails && !hasIncomeDeductionSelected) {
    const detailsWithTax: NewHousingReductionInput = { ...newHousingDetails, calculatedTax };
    const newHousingResult = determineNewHousingReduction(detailsWithTax, newHousingMatrix);
    newHousingReductionDetail = newHousingResult;
    if (newHousingResult.isEligible && newHousingResult.reductionAmount > 0) {
      // ⑲ 세액감면대상금액(별지84호 부표 1) = 「§90① 세액감면방식 적용 시 양도자산의 감면소득금액」.
      // **감면율은 서식의 별도 칸**(부표 1 작성방법 16번)이므로 여기에는 감면율을 곱하지 않는다.
      candidates.push({
        amount: newHousingResult.reductionAmount,
        type: "new_housing",
        reducibleIncome: transferIncome,
        aggregateReductionRate: newHousingResult.reductionRate,
      });
    }
  }

  const partsByType = reductionParts?.byType;
  // R-5: 공익사업용 토지 수용 감면 (조특법 §77)
  for (const reduction of reductions) {
    if (reduction.type !== "public_expropriation") continue;
    if (!transferDate || transferIncome === undefined || basicDeduction === undefined || taxBase === undefined) continue;
    const result = calculatePublicExpropriationReduction({
      cashCompensation: reduction.cashCompensation,
      bondCompensation: reduction.bondCompensation,
      bondHoldingYears: reduction.bondHoldingYears ?? null,
      businessApprovalDate: reduction.businessApprovalDate,
      acquisitionDate: expropriationDates?.section77 ?? acquisitionDate, // §77① '고시일 소급 2년 이전 취득' 요건 (상속 = 피상속인 · 이월과세 적용 = 증여자 취득일, §77⑨)
      transferDate,
      calculatedTax,
      transferIncome,
      basicDeduction,
      taxBase,
      parts: partsByType?.public_expropriation,
    });
    publicExpropriationDetail = withNonHeirBequest77Note(result, nonHeirBequest);
    if (result.isEligible && result.reductionAmount > 0) {
      candidates.push({
        amount: result.reductionAmount,
        type: "public_expropriation",
        reducibleIncome: result.breakdown.reducibleIncome,
        // 현금분·채권분은 **서로 다른 율**이다 — 평균율로는 §90①의 `(B − C) × E`가 복원되지 않는다.
        reducibleIncomeBuckets: reducibleBuckets([
          { income: result.breakdown.cashIncome, rate: result.breakdown.cashRate },
          { income: result.breakdown.bondIncome, rate: result.breakdown.bondRate },
        ]),
      });
    }
  }

  // R-6: 개발제한구역 매수대상 토지 감면 (조특법 §77의3)
  for (const reduction of reductions) {
    if (reduction.type !== "gb_designated_land") continue;
    if (!transferDate || transferIncome === undefined || basicDeduction === undefined || taxBase === undefined) continue;
    const gbAcquisitionDate = expropriationDates?.inherited ?? acquisitionDate; // 상속 = 피상속인 취득일(§77의3③)
    if (!gbAcquisitionDate) continue;
    const result = calculateGbDesignatedLandReduction({
      branch: reduction.branch,
      acquisitionDate: gbAcquisitionDate,
      designationDate: reduction.designationDate,
      triggerDate: reduction.triggerDate,
      releasedDate: reduction.releasedDate,
      freeEconZone: reduction.freeEconZone,
      residedFromAcqToTrigger: reduction.residedFromAcqToTrigger,
      transferDate,
      calculatedTax,
      transferIncome,
      basicDeduction,
      taxBase,
      parcelSlices: partsByType?.gb_designated_land,
    });
    gbDesignatedLandDetail = withNonHeirBequest77Note(result, nonHeirBequest);
    if (result.isEligible && result.reductionAmount > 0) {
      candidates.push({
        amount: result.reductionAmount,
        type: "gb_designated_land",
        reducibleIncome: result.reducibleIncome,
        // 양도소득금액 전액이 단일 율의 감면대상이다(§77의3 — 1호 40% / 2호 25%). 다필지는 필지마다 율이 갈릴 수 있다.
        reducibleIncomeBuckets: reducibleBuckets(result.partWise?.parcels?.tiers?.map(({ income, rate }) => ({ income, rate })) ?? [{ income: transferIncome, rate: result.reductionRate }]),
      });
    }
  }

  // R-6b: 공공매입임대주택 건설용 토지 감면 (조특법 §97의10)
  for (const reduction of reductions) {
    if (reduction.type !== "public_rental_land") continue;
    if (!transferDate || transferIncome === undefined || basicDeduction === undefined || taxBase === undefined) continue;
    const result = calculatePublicRentalLandReduction({ ...reduction, transferDate, calculatedTax, transferIncome, basicDeduction, taxBase });
    publicRentalLandDetail = result;
    if (result.isEligible && result.reductionAmount > 0) {
      candidates.push({
        amount: result.reductionAmount,
        type: result.rule === "amended" ? PUBLIC_RENTAL_LAND : PUBLIC_RENTAL_LAND_PRIOR,
        source: reduction.type,
        reducibleIncome: result.reducibleIncome,
        reducibleIncomeBuckets: reducibleBuckets([{ income: transferIncome, rate: result.reductionRate }]),
      });
    }
  }

  // R-7: 대토보상 과세특례 (조특법 §77의2, 40% 세액감면 모드)
  for (const reduction of reductions) {
    if (reduction.type !== "replacement_land_comp") continue;
    if (!transferDate || transferIncome === undefined || basicDeduction === undefined || taxBase === undefined) continue;
    const result = calculateReplacementLandReduction({
      cashCompensation: reduction.cashCompensation,
      replacementLandComp: reduction.replacementLandComp,
      businessApprovalDate: reduction.businessApprovalDate,
      // §77의2① 「시행자에게 양도」 — 수용·협의매수만 성립(NBL2611-C11). 행 값(④) > 입력 최상위 값(직접 API)
      transferCause: reduction.transferCause ?? transferCause,
      acquisitionDate: expropriationDates?.own ?? acquisitionDate, // §77의2① '고시일 소급 2년 이전 취득' 요건 — §77의2에는 §77⑨ 같은 상속·이월과세 의제 규정이 없다
      transferDate,
      calculatedTax,
      transferIncome,
      basicDeduction,
      taxBase,
      parts: partsByType?.replacement_land_comp,
    });
    replacementLandDetail = result;
    if (result.isEligible && result.reductionAmount > 0) {
      candidates.push({
        amount: result.reductionAmount,
        type: "replacement_land_comp",
        reducibleIncome: result.reducibleIncome,
        // 현금보상분은 **감면대상 자체가 아니다** — 버킷에 싣지 않으면 M-8이 비감면소득으로 보아
        // §103②대로 기본공제를 그쪽에서 먼저 흡수한다(단건 산식의 `basicDeductionOnCash`와 동형).
        reducibleIncomeBuckets: reducibleBuckets([
          { income: result.eligibleTransferIncome ?? 0, rate: result.reductionRate },
        ]),
      });
    }
  }

  // R-1~R-4: 하위 호환 단순 감면 (신규 UI 미생성 — 2026-04-25 이전 폼-전역 구버전
  // sessionStorage 마이그레이션 전용. §97 시리즈는 STEP 4 + R-2-97 evaluator가 처리.
  // 후속 정리: docs/00-pm/transfer-rental-followup.plan.md §R-4)
  const v2Types = new Set(candidates.map((c) => c.type));
  for (const reduction of reductions) {
    if (v2Types.has(reduction.type)) continue;
    if (reduction.type === "unsold_housing" && v2Types.has("new_housing")) continue;

    let amount = 0;
    let candidateType: string = reduction.type;
    let candidateReducibleIncome: number | undefined;

    if (reduction.type === "self_farming" && selfFarmingRules) {
      // 조특법 §69 자경농지 감면 + 조특령 §66 ⑪ 1호 피상속인 경작기간 합산
      // + 조특령 §66④1호(3년 배제)·§66⑦(부분감면) 주거·상업·공업지역 편입
      const minYears = selfFarmingRules.conditions.minFarmingYears;
      const own = reduction.farmingYears;
      const needsDecedent = own < minYears;
      const decedent = reduction.decedentFarmingYears ?? 0;

      // 편입일·기준시가·과세표준 등 재계산에 필요한 입력이 모두 있으면 신규 엔진 경로 사용.
      // (일반 STEP 8 및 STEP 1.5 다필지 경로는 모두 해당 입력을 제공하도록 transfer-tax.ts 에서 보장한다.)
      const canUseNewEngine =
        transferDate !== undefined &&
        transferIncome !== undefined &&
        taxBase !== undefined &&
        acquisitionDate !== undefined;

      if (canUseNewEngine) {
        const sfResult = calculateSelfFarmingReduction({
          transferIncome: transferIncome!,
          farmingYears: own,
          decedentFarmingYears: decedent > 0 ? decedent : undefined,
          heirContinuedFarming1Year: reduction.heirContinuedFarming1Year,
          meetsDecedentAggregationAlt: reduction.meetsDecedentAggregationAlt,
          nonHeirBequest,
          disqualifiedTaxPeriodsSelf: reduction.disqualifiedTaxPeriodsSelf,
          disqualifiedTaxPeriodsDecedent: reduction.disqualifiedTaxPeriodsDecedent,
          minFarmingYears: minYears,
          acquisitionDate: acquisitionDate!,
          transferDate: transferDate!,
          incorporationDate: reduction.incorporationDate,
          incorporationZoneType: reduction.incorporationZoneType,
          incorporationLocationType: reduction.incorporationLocationType,
          hasIncorporationProvisoException: reduction.hasIncorporationProvisoException,
          // 편입 부분감면 기준시가: reduction 전용 입력 우선(실지 모드), 없으면 자산-수준(환산 모드) fallback
          standardPriceAtAcquisition: reduction.standardPriceAtAcquisition ?? standardPriceAtAcquisition,
          standardPriceAtIncorporation: reduction.standardPriceAtIncorporation,
          standardPriceAtTransfer: reduction.standardPriceAtTransfer ?? standardPriceAtTransfer,
        });
        selfFarmingReductionDetail = sfResult;

        if (sfResult.qualifies && sfResult.reducibleIncome > 0 && taxBase! > 0) {
          // 감면세액 = 산출세액 × (감면대상소득 / 과세표준), 조특법 §133 한도 1억원.
          const rawAmount = safeMultiplyThenDivide(
            calculatedTax,
            sfResult.reducibleIncome,
            taxBase!,
          );
          amount = Math.min(rawAmount, selfFarmingRules.maxAmount);
          candidateReducibleIncome = sfResult.reducibleIncome;

          if (sfResult.partialReductionApplied) {
            candidateType = "self_farming_incorp";
          } else if (needsDecedent && decedent > 0) {
            candidateType = "self_farming_inherited";
          }
        }
      } else {
        // 레거시 경로 — 파라미터 부족 시 기존 단순 계산 유지 (하위 호환).
        // §66⑪·⑫ 합산 요건과 §66⑭ 결격 차감은 신규 엔진과 동일 규약으로 맞춘다 (D7-09·D7-10).
        const canAggregate =
          nonHeirBequest !== true &&
          (reduction.heirContinuedFarming1Year === true ||
            reduction.meetsDecedentAggregationAlt === true);
        const ownEff = Math.max(0, own - (reduction.disqualifiedTaxPeriodsSelf ?? 0));
        const decedentEff = canAggregate
          ? Math.max(0, decedent - (reduction.disqualifiedTaxPeriodsDecedent ?? 0))
          : 0;
        const effective = needsDecedent ? ownEff + decedentEff : ownEff;
        if (effective >= minYears) {
          amount = Math.min(
            applyRate(calculatedTax, selfFarmingRules.maxRate),
            selfFarmingRules.maxAmount,
          );
          if (needsDecedent && decedent > 0) {
            candidateType = "self_farming_inherited";
          }
        }
      }
    } else if (reduction.type === "new_housing") {
      const rate = reduction.region === "metropolitan" ? 0.5 : 1.0;
      amount = applyRate(calculatedTax, rate);
    } else if (reduction.type === "unsold_housing") {
      amount = calculatedTax;
    }
    if (amount > 0) {
      candidates.push({
        amount,
        type: candidateType,
        source: reduction.type,
        reducibleIncome: candidateReducibleIncome,
      });
    }
  }

  // §127⑦ — 진입부(`transfer-reduction-choice.ts`)가 감면을 고정했으면 그 후보만, 아니면 한도 전 감면세액이 큰 것.
  const best = candidatesByChoice(candidates, reductions).reduce<ReductionCandidate>(
    (a, b) => (a.amount >= b.amount ? a : b),
    { amount: 0, type: "" },
  );
  const reductionAmount = Math.min(best.amount, calculatedTax);
  const reductionTypeDisplay = best.type ? reductionTypeLabelOf(best.type) : undefined;

  return {
    reductionAmount,
    reductionType: reductionTypeDisplay,
    reductionTypeApplied: best.type || undefined,
    reducibleIncome: best.amount > 0 ? best.reducibleIncome : undefined,
    aggregateReductionRate: best.amount > 0 ? best.aggregateReductionRate : undefined,
    reducibleIncomeBuckets: best.amount > 0 ? best.reducibleIncomeBuckets : undefined,
    newHousingReductionDetail,
    publicExpropriationDetail,
    gbDesignatedLandDetail,
    publicRentalLandDetail,
    replacementLandDetail,
    selfFarmingReductionDetail,
    rental97TaxDetail,
    hybridTaxDetail,
  };
}
