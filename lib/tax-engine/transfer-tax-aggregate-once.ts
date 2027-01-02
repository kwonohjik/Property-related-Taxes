/**
 * 양도소득세 다건 집계 — **이월과세 시나리오 배정 1개**에 대한 신고 전체 계산 1회.
 *
 * 공개 진입점(`transfer-tax-aggregate.ts`의 `calculateTransferTaxAggregate`)이 §97의2②3호를
 * 신고단위 결정세액으로 판정하려고 이 함수를 배정마다 부른다. 800줄 정책으로 진입점과 나눴다
 * (계획서 `docs/00-pm/gb-bg-carryover-share-bundled.plan.md` §4.2 PR-0).
 *
 * 순수 함수. DB 직접 호출 없음.
 */

import { TOTAL_BURDEN_TIE_NOTICE } from "./transfer-tax-104-5-after-reduction";
import { buildBundleBurdenedGiftWhole } from "./transfer-tax-aggregate-burdened-gift";
import { withCardAcquisitions } from "./transfer-tax-aggregate-burdened-gift";
import type { CalculationStep } from "./transfer-tax";
import { mayHaveFiledLocalOnlyRelief } from "./transfer-amendment-2027";
import { computeAmendment } from "./transfer-tax-amendment";
import { resolveUnpaidTax } from "./transfer-tax-unpaid-tax";
import { computeRuralSurtaxDelayedPenalty, ruralSurtaxDelayedPenaltyStep } from "./transfer-tax-rural-surtax-penalty";
import { computeLocalIncomePenalty, localIncomePenaltySteps } from "./transfer-tax-local-income-penalty";
import {
  calculateTransferTaxPenalty,
  formatDelayedPaymentFormula,
  formatFilingPenaltyFormula,
} from "./transfer-tax-penalty";
import {
  aggregateReductions,
  allocateAggregateReductions,
  choose104_5AfterReduction,
  computeAggregateTaxCreditRuralSurtax,
} from "./transfer-tax-aggregate-reduction-step";
import type { CarryoverScenarioOverrides } from "./transfer-tax-aggregate-carryover-scope";
import { buildAssetRecords } from "./transfer-tax-aggregate-asset-records";
import {
  expandSplitBasicUnits,
  foldBasicUnitAllocation,
  pickBasicUnitOrder,
  type BasicDeductionUnits,
} from "./transfer-tax-aggregate-basic-units";
import { taxBeforeIncomeDeduction } from "./transfer-tax-aggregate-rural-baseline";
import { beatsTieScore, tieScoreOf } from "./transfer-tax-aggregate-tie-score";
import { computeSettlement } from "./transfer-tax-settlement";
import { TRANSFER } from "./legal-codes";
import { applyRate } from "./tax-utils";
import { localIncomeTaxDetailEcho, localIncomeTaxFormula, localReducibleAmount, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import {
  validateInput,
  offsetLosses,
  allocateBasicDeduction,
  allocateBasicDeductionAcrossParts,
  sameDayTieGroups,
  sameDayReducibleRateGroups,
  tieSearchTruncated,
  parsedRatesOnce,
  sameDayReducibleRatesDiffer,
  type TieCandidate,
  type AssetRecord,
} from "./transfer-tax-aggregate-helpers";
// picker 6종 + 세율군 1-pass 집계 — 800줄 정책 분리(Phase A-0)
import {
  incomeDeductionReducibleOf,
  ruralSurtaxExemptReducibleOf,
  computeGroupsAndComparison,
} from "./transfer-tax-aggregate-pickers";
import { reducibleIncomeOf, bucketsOfRecord } from "./transfer-tax-aggregate-reduction-step";
import { buildPropertyBreakdowns } from "./transfer-tax-aggregate-property-breakdown";
import { lossOffsetRateBasisNotice } from "./transfer-tax-aggregate-loss-key-notice";
import { withFilingReductionChoice } from "./transfer-reduction-choice";
import { netLossOnReducibleUnit, reducibleAfterLossOf, reducibleShiftOf } from "./transfer-tax-aggregate-reducible-loss-share";

import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { RatesByTransferDate } from "./transfer-tax-item-rates";
// transfer-tax-penalty 직접 호출 없음 — 자산별 가산세는 단건 엔진이 처리, aggregate는 합산만 수행.

import type {
  TransferTaxItemInput,
  AggregateTransferInput,
  AggregateTransferResult,
} from "./types/transfer-aggregate.types";
import { ruralSurtaxDeductionBasis } from "./rural-surtax-basis";
import { basicDeductionFormula } from "./long-residence-basic-deduction";
import { aggregateLawChangeNotices, reductionBasicWithCap, withLongResidenceExcess } from "./transfer-tax-aggregate-long-residence";
import { filedAnswersDifferNotice, SURCHARGE_RELIEF_RATE_SPLIT_NOTICE } from "./transfer-surcharge-relief";
import { SURCHARGE_ERA_RATE_SPLIT_NOTICE } from "./transfer-surcharge-relief";
import { rateSplitNoticeAfterComparison } from "./transfer-surcharge-relief";
import { RELIEF_RATE_APPLIED_SENTENCE } from "./data/amendment-2027-notice";
import { RELIEF_RATE_COMPARED_GENERAL_SENTENCE } from "./data/amendment-2027-notice";
import { RELIEF_RATE_COMPARED_GENERAL_AFTER_REDUCTION_SENTENCE } from "./data/amendment-2027-notice";

/**
 * 기본공제 배분 전략 → 화면 라벨.
 * 산식 문자열에 내부 enum 값(`MAX_BENEFIT` …)이 그대로 나가던 것을 막는다
 * (memory `feedback_no_internal_id_in_result`). 표시 전용 — 세액 불변.
 */
const BASIC_DEDUCTION_ALLOCATION_LABEL: Record<
  "FIRST" | "EARLIEST_TRANSFER" | "PARTS_HIGHEST_RATE",
  string
> = {
  FIRST: "첫 번째 자산",
  EARLIEST_TRANSFER: "감면 외 소득 → 양도일이 빠른 자산 (소득세법 §103②)",
  PARTS_HIGHEST_RATE: "세율이 높은 파트",
};

/**
 * 집계 1회 계산 — **주어진 이월과세 시나리오 assignment 하에서** 신고 전체를 계산한다.
 *
 * 공개 진입점은 `transfer-tax-aggregate.ts`의 `calculateTransferTaxAggregate`다. 그쪽이 §97의2②3호를
 * **신고단위 결정세액**으로 판정하기 위해 이 함수를 여러 번 부른다.
 */
export function computeAggregateOnce(
  input: AggregateTransferInput,
  rates: TaxRatesMap,
  carryoverOverrides: CarryoverScenarioOverrides,
  ratesByTransferDate: RatesByTransferDate | undefined,
  /** 차손 통산 고지의 내부 재계산만 준다 — 자산 행 순서대로 통산 키를 바꿔 신고 전체를 다시 계산한다. */
  lossKeys?: readonly Pick<AssetRecord, "lossOffsetRateKey" | "lossParts">[],
  /** 감면을 고르기 전 카드 — 통산 순서를 바꾼 재계산은 §127⑦ 선택도 다시 한다(그 순서를 읽는 납세자가 고를 감면). */
  beforeReductionChoice: readonly TransferTaxItemInput[] = input.properties,
): AggregateTransferResult {
  const warnings: string[] = [];
  const steps: CalculationStep[] = [];

  // M-0: 검증
  validateInput(input);

  // M-0.5: 축 B·함께 양도 × 부담부증여 — 물건 전체 §159 1회(표시 전용). 근거·의제취득일 전 카드 처리는 분리 파일 주석.
  const burdenedGiftWhole = buildBundleBurdenedGiftWhole(input);

  // 800줄 분리 — M-1(건별 단건 엔진 호출)+M-2(세율군 분류)는
  //   `transfer-tax-aggregate-asset-records.ts` 로 이동했다. in 1 · out 1 이라 하류 참조가
  //   하나도 바뀌지 않는다([[feedback_800line_split_playbook]] 「거대 단일 함수는 구조분해」).
  const assetRecords = buildAssetRecords(input, rates, carryoverOverrides, warnings, ratesByTransferDate);
  lossKeys?.forEach((k, i) => Object.assign(assetRecords[i], { lossOffsetRateKey: k.lossOffsetRateKey, lossParts: k.lossParts }));

  // M-3: §102② 차손 통산
  const {
    lossOffsetTable,
    lossOffsetFromSame,
    lossOffsetFromOther,
    incomeAfterOffset,
    partIncomeAfterOffset,
    unusedLoss,
  } = offsetLosses(assetRecords, input.crossLossOffsetExternal);
  // 파트 단위로 통산한 split 자산은 파트별 통산 후 소득을 세액 단계의 파트 안분 가중치로 넘긴다(Q-F3a).
  partIncomeAfterOffset.forEach((w, i) => {
    if (w) assetRecords[i].lossPartIncomeAfterOffset = w;
  });
  // 영 §167의2② — 세액감면형(§90①)의 B도 받은 차손 중 감면소득 몫만큼 줄인다. 이하 단계는 전부 이 B′를 읽는다.
  reducibleAfterLossOf(assetRecords, { incomeAfterOffset, partIncomeAfterOffset }).forEach((v, i) => {
    assetRecords[i].reducibleAfterLoss = v;
  });

  // income-deduction 감면(§99의3·§99·§98의8·하이브리드 5년후) — 세액 계산용 "감면후 income" 분리.
  // incomeAfterOffset(pre-감면)는 양도소득금액 표시·차손통산·농특세 감면前 기준으로 보존.
  //
  // 시행령 §167의2② — 자산이 통산받은 양도차손은 순양도소득금액:감면소득금액 비율로 안분하고,
  // 감면소득금액을 감면분 차손만큼 축소한 값을 법 §90 감면소득금액으로 본다. (차손 미수령이면 축소 0.)
  const incomeDeductionReducible = assetRecords.map((r, i) => {
    const reducible = incomeDeductionReducibleOf(r.result);
    if (reducible <= 0) return 0;
    // 분모는 통산 前 양도소득금액(감면소득금액 포함). 감면분 흡수 차손은 절사(순분이 잔여 흡수) — 세액감면형과 같은 leaf.
    //   차손은 다건 순차손(받은 차손 − 다른 자산에 넘긴 파트 차손)이다 — 세액감면형 B′와 같은 단위(`netLossOnReducibleUnit`).
    return reducible - reducibleShiftOf(netLossOnReducibleUnit(r, incomeAfterOffset[i], partIncomeAfterOffset[i]), reducible);
  });
  const taxableAfterReduction = incomeAfterOffset.map((v, i) =>
    Math.max(0, v - incomeDeductionReducible[i]),
  );
  const hasIncomeDeduction = incomeDeductionReducible.some((v) => v > 0);

  steps.push({
    label: "양도차손 통산 (§102② · 시행령 §167의2)",
    formula: `그룹 내 통산 + 타군 비례 안분 (잔여 차손 ${unusedLoss.toLocaleString("ko-KR")} 소멸, 이월 불인정)`,
    amount: lossOffsetTable.reduce((s, r) => s + r.amount, 0),
    legalBasis: TRANSFER.LOSS_OFFSET,
  });

  // M-4: 기본공제 배분 (미등기·exempt 제외)
  const parsedRates = parsedRatesOnce(rates);
  const annualLimit = parsedRates.basicDeductionRules.annualLimit;
  const availableThisCalc = Math.max(0, annualLimit - input.annualBasicDeductionUsed);

  /** 기본공제 배분 대상 행 — `incomes`는 배분 기준 소득(세액 계산은 감면 후, 농특세 감면 전 세액은 감면 전: NH-72). */
  const eligibleRowsFor = (incomes: number[]) => assetRecords
    .map((r, idx) => ({
      idx,
      rateGroup: r.rateGroup,
      income: incomes[idx],
      isExempt: r.result.isExempt,
      transferDate: r.item.transferDate,
      /**
       * §90①의 **B — 감면대상 양도소득금액**(세액감면형). §103② 1단계가 이 부분을
       * **뒤로 미룬다**(감면 외에서 먼저 공제). 감면액 산식 쪽과 **같은 leaf**를 쓴다 —
       * 두 곳이 B를 따로 유도하면 표시와 세액이 갈린다.
       * 소득공제형(§90②)은 이미 `taxableAfterReduction`에서 빠져 있다.
       */
      reducibleIncome: reducibleIncomeOf(r),
      /** 감면율별 조각 — 같은 날 감면소득은 감면율 낮은 것부터(부동산거래관리과-0893). 감면액 산식과 같은 leaf. */
      reducibleBuckets: bucketsOfRecord(r),
      /** 한계세율 — `PARTS_HIGHEST_RATE` 축과 §103② 동순위 기본 순서(`tieRank` 없을 때)에 쓴다. */
      rate: r.result.appliedRate,
    }))
    .filter((r) => !r.isExempt && r.rateGroup !== "unregistered" && r.income > 0);
  const eligibleForBasic = eligibleRowsFor(taxableAfterReduction);

  /**
   * 배분 축은 **둘**이고 함수도 둘이다 — 한 함수가 겸용하면 다건 기본값이 법정 순서가 아닌 채로
   * 굳는다(2026-09-16 실측: 「높은 세율 우선」이 `rateGroup` 우선순위로 정렬해 40% 자산이
   * 72% 자산보다 앞섰다 — 880,000원 과대).
   *   · 자산 간 → §103② 법정 순서 (기본값)
   *   · 한 물건의 파트 간 → 한계세율 (일반건물 카드 — 양도일이 같아 §103②가 성립하지 않는다)
   */
  const allocationAxis = input.basicDeductionAllocation ?? "EARLIEST_TRANSFER";
  /**
   * §103② 배분 행 — split 자산은 파트로 펼친다(F-B, `transfer-tax-aggregate-basic-units.ts`). 함께 양도(`sameDayEqualTaxOrder`)도 같다 —
   * 펼치지 않으면 같은 자산이 단건 · 다건과 다른 순서로 공제된다. 입력 순서(`FIRST`)는 자산은 입력 순 그대로이고 한 자산 안의 파트끼리만
   * 유리한 순서를 고른다. 일반건물 카드 파트 축만 자산 한 행 그대로다.
   */
  const unitsOf = (rows: typeof eligibleForBasic): BasicDeductionUnits =>
    allocationAxis === "PARTS_HIGHEST_RATE" ? { eligible: rows, partOf: new Map() } : expandSplitBasicUnits(assetRecords, rows);
  /**
   * §103②이 침묵하는 **같은 날 양도** 묶음 — 재일46014-1685 「납세자에게 유리하다고 판단되는 양도자산의
   * 양도소득금액에서부터」. 무엇이 유리한지는 신고 전체 세액으로만 판정되므로 아래 `finishWith`를 후보 순서마다
   * 돌려 고른다(계획서 `transfer-basic-deduction-same-day-tie.plan.md` D-1).
   * 같은 날 감면율이 다른 감면소득(`reducibleGroups`) — 0893 순서(감면율 낮은 것부터)가 조특법 §133 한도 때문에 불리할 수 있어
   * 자산 블록 순서를 0893 뒤의 후보로 함께 평가한다(계획서 `transfer-basic-deduction-133-cap-order.plan.md`).
   */
  // 감면 전 산출세액(농특세) — 비과세분(§98의3·§98의5 ruralSurtaxExempt)만 그대로 둔 소득(§167의2② 축소 후 감면소득)으로 구한다.
  const surtaxBaseline = incomeAfterOffset.map((v, i) =>
    Math.max(0, v - (ruralSurtaxExemptReducibleOf(assetRecords[i].result) > 0 ? incomeDeductionReducible[i] : 0)),
  );
  /** `shape` — 행 모양(파트 · 자산). 감면 전 세액의 배분도 같은 모양을 쓴다. */
  const planOf = (shape: typeof unitsOf) => {
    const units = shape(eligibleForBasic);
    // 감면 전 소득으로 기본공제를 배분한다 — 감면 후 소득(5년 내 전액 차감이면 0)으로 배분한 값을 쓰면 기본공제가 빠져
    // 단건(`transfer-tax-finalize.ts` STEP 7.5)보다 농특세가 커진다(NH-72: 5년 내 190,000).
    const beforeTax = hasIncomeDeduction
      ? taxBeforeIncomeDeduction({
          records: assetRecords, units: shape(eligibleRowsFor(surtaxBaseline)), incomes: surtaxBaseline,
          axis: allocationAxis, available: availableThisCalc, annualUsed: input.annualBasicDeductionUsed, rates,
        })
      : 0;
    return {
      beforeTax,
      units,
      tieGroups: allocationAxis === "PARTS_HIGHEST_RATE" ? [] : sameDayTieGroups(units.eligible, availableThisCalc, allocationAxis),
      reducibleGroups: allocationAxis === "EARLIEST_TRANSFER" ? sameDayReducibleRateGroups(units.eligible, availableThisCalc) : [],
    };
  };
  const expanded = planOf(unitsOf);

  /**
   * M-4 배분부터 끝까지 — 동순위 순서(`TieCandidate`)만 바꿔 다시 돌릴 수 있게 감싼다. `steps`·`warnings`는 호출마다 사본이다.
   * `scoring`(순서 후보 평가)은 우열(`tieScoreOf`)에 쓰는 세액만 구한다 — 표시 전용(자산별 행 · 개정 고지 · 통산 고지)은 후보 수만큼 만들지 않는다.
   */
  const finishWith = (
    { beforeTax, units, tieGroups }: ReturnType<typeof planOf>,
    { tieRank, reducibleRank }: TieCandidate,
    steps: CalculationStep[],
    warnings: string[],
    scoring = false,
  ): AggregateTransferResult => {
  const allocation =
    allocationAxis === "PARTS_HIGHEST_RATE"
      ? allocateBasicDeductionAcrossParts(eligibleForBasic, availableThisCalc)
      : allocateBasicDeduction(units.eligible, availableThisCalc, allocationAxis, tieRank, reducibleRank);
  const general = foldBasicUnitAllocation(assetRecords, units, allocation);
  // §103① 단서 — 일반분을 배분한 뒤 장기거주주택의 남은 소득에서 초과분을 뺀다.
  const { allocatedBasic, partBasic, excess: longResidenceBasic, partExcess, outcome: longResidence } = withLongResidenceExcess(assetRecords, taxableAfterReduction, general, input.annualBasicDeductionUsed);
  const longResidenceTotal = longResidenceBasic.reduce((s, v) => s + v, 0);
  const totalBasicDeduction = allocatedBasic.reduce((s, v) => s + v, 0);
  /**
   * §90①의 C를 읽는 배분 — §103② 순서(감면 외 먼저 → 같은 날 감면소득은 감면율 낮은 것부터)여야 한다.
   * 파트 축(`PARTS_HIGHEST_RATE` — 일반건물 카드)은 세율 높은 파트부터 배분해 1단계를 따르지 않으므로
   * 감면 계산용으로 §103② 배분을 따로 구한다(종전에도 C는 「총 기본공제 − 비감면소득」으로 1단계를 지켰다 —
   * GBRT-03 §17 매수청구 39,819,766). 파트 축의 표시 배분 자체는 이번 범위 밖이다.
   */
  const generalForReduction =
    allocationAxis === "PARTS_HIGHEST_RATE"
      ? (() => {
          const byIdx: number[] = assetRecords.map(() => 0);
          for (const a of allocateBasicDeduction(eligibleForBasic, availableThisCalc, "EARLIEST_TRANSFER", tieRank, reducibleRank)) byIdx[a.idx] = a.amount;
          return byIdx;
        })()
      : general.allocatedBasic;
  const allocatedBasicForReduction = reductionBasicWithCap(
    assetRecords, taxableAfterReduction, generalForReduction, longResidenceBasic,
    Math.max(0, taxableAfterReduction.reduce((s, v) => s + v, 0) - totalBasicDeduction),
  );

  /** 같은 날 양도 처리 근거 — 동순위 묶음에 공제가 닿았을 때만(침묵 금지 · 없으면 종전 문구). */
  const basicDeductionTieNote = [
    tieGroups.length > 0 ? " · 같은 날 양도 — 납세자에게 유리한 순서(재일46014-1685)" : "",
    reducibleRank
      ? " · 같은 날 감면소득 — 조특법 §133 감면 한도를 반영해 납세자에게 유리한 순서(재일46014-1685)"
      : sameDayReducibleRatesDiffer(units.eligible, allocation, allocationAxis === "FIRST") ?" · 같은 날 감면소득 — 감면율 낮은 소득부터(부동산거래관리과-0893)" : "",
  ].join("");
  steps.push({
    label: "기본공제",
    stepKey: "basic_deduction",
    formula: `${basicDeductionFormula(annualLimit, input.annualBasicDeductionUsed, totalBasicDeduction - longResidenceTotal, longResidenceTotal)} = ${totalBasicDeduction.toLocaleString("ko-KR")} (${BASIC_DEDUCTION_ALLOCATION_LABEL[allocationAxis]} 배분)${basicDeductionTieNote}`,
    amount: totalBasicDeduction,
    legalBasis: TRANSFER.BASIC_DEDUCTION,
  });

  // 표시·결과용 총 양도소득금액(감면前, Σ incomeAfterOffset).
  const totalIncomeAfterOffset = incomeAfterOffset.reduce((s, v) => s + v, 0);

  // M-5·M-6·M-7: 세율군별 집계 + 전체누진 + 비교과세(§104⑤) — 감면후 income(taxableAfterReduction) 기준.
  const {
    general: generalMethod,
    flat20,
    groupTaxes,
    assetLocalDelta,
    calculatedTaxByGroups,
    calculatedTaxByGeneral,
    calculatedTax: calculatedTaxBeforeReduction,
    comparedTaxApplied: comparedBeforeReduction,
    assetApplied,
    clause8TaxBase,
    clause8Tax,
    clause1BucketTaxBase,
    clause1BucketTax,
    clauseTaxes,
    assetClauseKeys,
    assetPartClauseKeys,
    assetPartBasic,
    assetPartIncome,
    surchargeClause3And4OverlapSplit,
    surchargeSplitSharesShortTerm, surchargeReliefRateSplit, surchargeEraRateSplit,
  } = computeGroupsAndComparison(assetRecords, taxableAfterReduction, allocatedBasic, rates, partBasic, "national", longResidenceBasic, partExcess);
  if (surchargeClause3And4OverlapSplit) {
    warnings.push(
      `${TRANSFER.SURCHARGE_CLAUSES_3_AND_4} — 주택 3채 이상과 산입된 조합원입주권·분양권을 함께 보유한 세대의 주택은 3호와 4호에 모두 해당합니다. ` +
        `이 계산은 그 주택을 4호로 보아, 같은 과세기간에 3호에만 해당하는 주택과 과세표준을 합산하지 않았습니다(${TRANSFER.COMPARATIVE_TAXATION} 2호 단서 «동일한 호»). ` +
        "두 호에 모두 해당하는 주택의 합산 단위에 관한 해석례를 확인하지 못했습니다 — 확인 필요.",
    );
  }

  if (surchargeReliefRateSplit) warnings.push(SURCHARGE_RELIEF_RATE_SPLIT_NOTICE);
  if (surchargeEraRateSplit) warnings.push(SURCHARGE_ERA_RATE_SPLIT_NOTICE); // SR1225-30
  const filedDiffer = filedAnswersDifferNotice(assetRecords);
  if (filedDiffer) warnings.push(filedDiffer);
  if (surchargeSplitSharesShortTerm) {
    warnings.push(
      `${TRANSFER.SURCHARGE} — 같은 과세기간에 양도한 중과 주택이 둘 다 보유기간 2년 미만(${TRANSFER.TAX_RATE_SHORT_1Y_TO_2Y} 또는 ${TRANSFER.TAX_RATE_SHORT_UNDER_1Y})으로 같은 단기 세율의 호에 해당해도 ` +
        `중과의 호(같은 항 1~4호)가 다르면 이 계산은 과세표준을 합산하지 않았습니다(${TRANSFER.COMPARATIVE_TAXATION} 2호 단서 «동일한 호»). ` +
        "단기 세율의 호를 함께 쓰는 경우의 합산 단위에 관한 해석례를 확인하지 못했습니다 — 확인 필요.",
    );
  }

  // §104⑤ 괄호 — 호별 감면(F-9)이 두 경로에서 달라지면 **감면 차감 후** 세액으로 고른다.
  const m8Base = {
    assetRecords,
    taxableAfterReduction,
    totalBasicDeduction,
    allocatedBasic: allocatedBasicForReduction,
    longResidenceExcess: longResidenceBasic,
    assetPartBasic,
    flat20,
    taxYear: input.taxYear,
    priorReductionUsage: input.priorReductionUsage ?? [],
  };
  // 지방 기준 산출세액(국세 눈금) — 지방세법 §103의3⑥. 호 버킷 · 1호와 2호의 비교 · 감면 뒤 재선택까지 지방 세액으로 따로 한다.
  const lb = computeGroupsAndComparison(assetRecords, taxableAfterReduction, allocatedBasic, rates, partBasic, "local", longResidenceBasic, partExcess);
  const section114_2Penalties = assetRecords.map((r) => (r.result.isExempt ? 0 : r.result.penaltyTax ?? 0));
  /** 국세가 `side` · 산출 `tax` · 감면 `reduced`일 때의 지방 1호 · 2호 선택과 지방소득세 */
  const localFor = (side: "groups" | "general" | "none", tax: number, reduced: { reductionAmount: number; reductionParts: { type?: string; amount: number }[]; floorResidueWon: number }) => {
    const reduction = reduced.reductionAmount;
    const localReducible = localReducibleAmount(assetRecords[0].item.transferDate, reduced.reductionParts, reduction);
    const taxOf = (basis: number) =>
      resolveLocalIncomeTax({ localBasisTax: basis, localReducible, determinedTax: Math.max(0, tax - reduction), reductionAmount: reduction, section114_2Penalties });
    const choice = choose104_5AfterReduction({
      base: { ...m8Base, flat20: lb.flat20 },
      localTransferDate: assetRecords[0].item.transferDate,
      calculatedTaxByGroups: lb.calculatedTaxByGroups,
      calculatedTaxByGeneral: lb.calculatedTaxByGeneral,
      calculatedTax: lb.calculatedTax,
      comparedTaxApplied: lb.comparedTaxApplied,
      // 지방도 감면 후 동률이면 지방소득세가 적은 쪽이다. 세액까지 같으면 국세와 같은 쪽(0.5는 2차 기준) — 다르면 있지도 않은 「10%와 다름」이 남는다.
      // 국세에 낼 세액이 남으면 가르지 않는다 — 국세의 감면액을 지방의 다른 쪽 산출세액에서 빼게 되어 지방소득세가 사라진다.
      tieBurdenOf: tax - reduction - reduced.floorResidueWon > 0 ? undefined : (s) => taxOf(s === "groups" ? lb.calculatedTaxByGroups : lb.calculatedTaxByGeneral).localIncomeTax + (s === side ? 0 : 0.5),
      perClause: {
        clauseTaxes: lb.clauseTaxes, assetClauseKeys: lb.assetClauseKeys, assetPartClauseKeys: lb.assetPartClauseKeys,
        assetPartBasic: lb.assetPartBasic, assetPartIncome: lb.assetPartIncome, allocatedBasic: general.allocatedBasic, longResidenceExcess: longResidenceBasic,
      },
    });
    const local = taxOf(choice.calculatedTax);
    /** 지방만 동률 규칙으로 작은 쪽을 골라 지방소득세가 줄었는가 — 국세가 그대로여도 고지한다. */
    const savedByTie = choice.decidedByTieBurden === true && local.localIncomeTax < taxOf(lb.calculatedTax).localIncomeTax;
    return { choice, local, savedByTie };
  };
  const { calculatedTax, comparedTaxApplied, perClause, decidedAfterReduction, decidedByTieBurden } =
    choose104_5AfterReduction({
      base: m8Base,
      // 감면 후 세액이 같을 때의 부담 — 농특세(세액감면형 · 소득금액 차감형)와 지방소득세가 갈린다.
      tieBurdenOf: (side, tax, reductions) =>
        computeAggregateTaxCreditRuralSurtax(assetRecords, allocateAggregateReductions(assetRecords, reductions.reductionBreakdown), []).surtax +
        (hasIncomeDeduction ? applyRate(Math.max(0, beforeTax - tax), 0.2) : 0) +
        localFor(side, tax, reductions).local.localIncomeTax,
      calculatedTaxByGroups,
      calculatedTaxByGeneral,
      calculatedTax: calculatedTaxBeforeReduction,
      comparedTaxApplied: comparedBeforeReduction,
      perClause: { clauseTaxes, assetClauseKeys, assetPartClauseKeys, assetPartBasic, assetPartIncome, allocatedBasic: general.allocatedBasic, longResidenceExcess: longResidenceBasic },
    });
  // SR1225-85 — §104⑤1호가 채택되면 가산율별 계산 고지의 문장을 바꾼다(감면 뒤 재선택까지 끝난 값으로).
  if (comparedTaxApplied === "general") {
    warnings.forEach((w, i) => {
      if (w === SURCHARGE_RELIEF_RATE_SPLIT_NOTICE || w === SURCHARGE_ERA_RATE_SPLIT_NOTICE) warnings[i] = rateSplitNoticeAfterComparison(w, comparedTaxApplied, decidedAfterReduction);
    });
  }
  if (decidedByTieBurden) warnings.push(TOTAL_BURDEN_TIE_NOTICE);
  const lossKeyNoticeAt = warnings.length; // 차손 통산 고지 자리 — 총 납부세액이 정해진 뒤에 끼운다.

  steps.push({
    label: "비교과세 (§104⑤)",
    formula: `세율군별 ${calculatedTaxByGroups.toLocaleString("ko-KR")} vs 전체누진 ${calculatedTaxByGeneral.toLocaleString("ko-KR")} → ${comparedTaxApplied === "none" ? "비교 불필요 (중과·단기 없음)" : decidedByTieBurden ? `감면세액 차감 후 같아 총 납부세액이 적은 쪽 = ${calculatedTax.toLocaleString("ko-KR")} (${comparedTaxApplied === "groups" ? "세율군별" : "전체누진"})` : decidedAfterReduction ? `감면세액 차감 후 큰 쪽 = ${calculatedTax.toLocaleString("ko-KR")} (${comparedTaxApplied === "groups" ? "세율군별" : "전체누진"})` : `MAX = ${calculatedTax.toLocaleString("ko-KR")} (${comparedTaxApplied === "groups" ? "세율군별" : "전체누진"})`}`,
    amount: calculatedTax,
    legalBasis: TRANSFER.COMPARATIVE_TAXATION,
  });

  // 농어촌특별세 (§99의3 등 소득금액차감 감면세액 × 20%, 농특세법 §3·§5) — 집계 2-pass.
  let ruralSurtax = 0;
  /** [echo] ㉒ 소득금액 차감형 몫의 소득세 감면세액 = 감면 전 − 감면 후 산출세액(농특세 과세표준). 표시 전용. */
  let ruralDeductionBase = 0;
  if (hasIncomeDeduction) {
    ruralDeductionBase = Math.max(0, beforeTax - calculatedTax);
    ruralSurtax = applyRate(ruralDeductionBase, 0.2);
    if (ruralSurtax > 0) {
      steps.push({
        label: "농어촌특별세 (감면세액 × 20%)",
        formula: `(감면 전 산출세액 ${beforeTax.toLocaleString("ko-KR")} − 감면 후 산출세액 ${calculatedTax.toLocaleString("ko-KR")}) × 20% = ${ruralSurtax.toLocaleString("ko-KR")}`,
        amount: ruralSurtax,
        legalBasis: ruralSurtaxDeductionBasis(...assetRecords.map((r) => r.item.transferDate)),
      });
    }
  }

  // M-8: 감면 합산 — 유형별 비율 재계산 + 조특법 §133 한도. 상세는 reduction-step ① 참조.
  // F-9 · Q-2 — 「전체 누진」이 채택되면 산출세액이 한 덩어리라 호별로 나눌 A가 없다(합산 유지).
  const { reductionBreakdown, reductionAmount, reductionParts, floorResidueWon } = aggregateReductions({
    ...m8Base,
    calculatedTax,
    perClause,
    steps,
    warnings,
  });

  const determinedTaxBeforePenalty = Math.max(0, calculatedTax - reductionAmount);

  // M-9: 가산세 — 자산별 §114의2 + 자산별 신고불성실/납부지연 합산
  const perAssetBuildingPenalty = assetRecords.reduce(
    (s, r) => s + (r.result.isExempt ? 0 : r.result.penaltyTax ?? 0),
    0,
  );
  const perAssetFilingDelayedPenalty = assetRecords.reduce(
    (s, r) => s + (r.result.isExempt ? 0 : r.result.penaltyDetail?.totalPenalty ?? 0),
    0,
  );
  /**
   * M-9b: **신고서 단위** 신고불성실·납부지연 가산세 (F17).
   *
   * 일반건물처럼 **자산 1건이 내부 카드 여러 장으로 쪼개지는 경로**를 위한 것이다.
   * 카드마다 실으면 같은 신고 1건의 가산세가 카드 수만큼 배가되므로, 신고 단위로 1회 계산한다.
   *
   * 🔑 base는 **집계 결정세액**을 주입한다 — 단건 route가 2-pass로 하던 일
   * (`route.ts:460` 「먼저 가산세 없이 계산하여 결정세액 확보 후 주입」)을 여기서는
   * 이미 그 값을 알고 있으므로 1-pass로 끝낸다. 호출부가 보낸 `determinedTax`는 화면에서
   * 계산되기 전 값이라 신뢰하지 않는다.
   *
   * ⚠️ 자산별 입력과 **동시에 들어오면 둘 다 부과된다** — 타입 주석이 상호배타를 명시하고,
   *    실제로 그런 payload를 만드는 경로는 없다(일반건물은 신고단위, 다건은 자산별).
   */
  const filingUnitPenaltyDetail =
    input.filingPenaltyDetails || input.delayedPaymentDetails
      ? calculateTransferTaxPenalty({
          filing: input.filingPenaltyDetails
            ? {
                ...input.filingPenaltyDetails,
                determinedTax: determinedTaxBeforePenalty,
                reductionAmount,
              }
            : undefined,
          delayedPayment: input.delayedPaymentDetails
            ? {
                ...input.delayedPaymentDetails,
                // 자동·부재+0 = 결정세액 전액 미납 · 직접 입력은 그대로(0=완납) — 단건 route와 같은 leaf(PEN-C).
                unpaidTax: resolveUnpaidTax(input.delayedPaymentDetails, determinedTaxBeforePenalty),
              }
            : undefined,
        })
      : undefined;

  const penaltyTax =
    perAssetBuildingPenalty +
    perAssetFilingDelayedPenalty +
    (filingUnitPenaltyDetail?.totalPenalty ?? 0);

  // M-10: 지방소득세 (원 미만 절사 — 지방세법 §103② 과세표준 × §103의3 세율 − §103의4 감면)
  // §114조의2 건물 가산세분은 §103의9②(감정·환산취득가액의 1천분의 5)로 **자산별로 따로** 절사해 더한다
  // (단건 엔진 finalize와 같은 `localIncomeTaxOf`). 합친 뒤 10%를 자르면 끝수가 합쳐져 1원 어긋난다.
  // 신고불성실·납부지연 가산세(국세기본법 §47의2~5)는 §103의2 3호 열거에 없어 대상이 아니다.
  const { choice: localChoice, local, savedByTie } = localFor(comparedTaxApplied, calculatedTax, { reductionAmount, reductionParts, floorResidueWon });
  if (savedByTie && !decidedByTieBurden) warnings.push(TOTAL_BURDEN_TIE_NOTICE);
  const localIncomeTax = local.localIncomeTax;
  if (local.detail) {
    steps.push({ label: "지방소득세", formula: localIncomeTaxFormula(local, determinedTaxBeforePenalty, perAssetBuildingPenalty), amount: localIncomeTax, legalBasis: TRANSFER.LOCAL_INCOME_TAX });
  }
  if (local.detail && reductionAmount > 0 && localReducibleAmount(assetRecords[0].item.transferDate, reductionParts, reductionAmount) === reductionAmount) {
    warnings.push(
      "이 신고는 지방소득세 세율이 소득세의 10%와 다르고 감면도 있습니다. 지방소득세는 소득세 감면세액의 10%를 뺀 것으로 계산했습니다 — " +
        "합산 신고에서 세율이 갈릴 때 감면세액을 정하는 방법에 관한 해석례를 확인하지 못했습니다. 확인 필요.",
    );
  }
  // 감면 배분 — floor 잔액 말단 흡수(Σ = 전체 불변식). 상세는 reduction-step ② 참조.
  const reductionAllocations = allocateAggregateReductions(assetRecords, reductionBreakdown);

  /**
   * 세액감면형 감면의 **농어촌특별세** — 단건 경로(STEP 8.8)와 **같은 판정표**를 쓴다.
   * 위 `ruralSurtax`는 소득금액 차감형(§99의3 등) 전용이라 §77 계열에는 한 원도 붙지 않았다.
   * 판정·근거는 `transfer-tax-aggregate-reduction-step.ts` ③ 참조.
   */
  const { surtax: ruralSurtaxCredit, taxableReduction: ruralCreditBase } = computeAggregateTaxCreditRuralSurtax(
    assetRecords,
    reductionAllocations,
    steps,
  );

  // 신고서 단위 가산세 — 세액에 이미 들어가 있으므로 **근거를 화면에 남긴다**(침묵 금지).
  if (filingUnitPenaltyDetail && filingUnitPenaltyDetail.totalPenalty > 0) {
    const fp = filingUnitPenaltyDetail.filingPenalty;
    const dp = filingUnitPenaltyDetail.delayedPaymentPenalty;
    steps.push({
      label: "가산세 (신고서 단위)",
      formula: [
        // 가목·나목 혼합·이자율 구간 분할을 산식에 반영한다 — 단일 세율/이자율 표기는 금액을 재현하지 못한다.
        fp && fp.filingPenalty > 0
          ? `신고불성실 ${formatFilingPenaltyFormula(fp, "")}`
          : null,
        dp && dp.delayedPaymentPenalty > 0
          ? `납부지연 ${formatDelayedPaymentFormula(dp, "")}`
          : null,
      ]
        .filter(Boolean)
        .join(" + "),
      amount: filingUnitPenaltyDetail.totalPenalty,
      legalBasis: "국세기본법 §47의2·§47의3·§47의4",
    });
  }

  // 농특세는 지방소득세 base 아님(결정세액+건물가산세만) — totalTax에만 가산.
  const ruralSurtaxAll = ruralSurtax + ruralSurtaxCredit;
  // [echo] ㉒ 농특세 납부계산서 소득세 감면세액 — 두 몫의 합 × 20%가 집계 농특세와 맞을 때만(단건 `resolveRuralSurtaxReductionBase`와 같은 규칙).
  const ruralReductionBaseSum = ruralDeductionBase + ruralCreditBase;
  const ruralSurtaxReductionBase =
    ruralSurtaxAll > 0 && applyRate(ruralReductionBaseSum, 0.2) === ruralSurtaxAll ? ruralReductionBaseSum : undefined;

  /**
   * NH-38 — 농특세 미납분 납부지연가산세(국세기본법 §2 1호 차목·§47의4①). 소득세분 `penaltyTax`와 **별도 줄**.
   *   · 자산별: 단건 엔진이 자산 결과에 이미 산정했다(base = route가 주입한 예정신고 농특세).
   *   · 신고서 단위: 집계 농특세 총액이 base — 소득세분 M-9b와 같은 축.
   */
  const perAssetRuralPenalty = assetRecords.reduce(
    (s, r) => s + (r.result.isExempt ? 0 : r.result.ruralSurtaxDelayedPenalty?.penalty ?? 0),
    0,
  );
  const filingUnitRuralSurtaxDelayedPenalty = computeRuralSurtaxDelayedPenalty(input.delayedPaymentDetails, ruralSurtaxAll);
  if (filingUnitRuralSurtaxDelayedPenalty) steps.push(ruralSurtaxDelayedPenaltyStep(filingUnitRuralSurtaxDelayedPenalty));
  const ruralPenaltyAll = perAssetRuralPenalty + (filingUnitRuralSurtaxDelayedPenalty?.penalty ?? 0);
  /**
   * US-29 — 지방소득세 가산세(지방세기본법 §53~§55). 소득세분 `penaltyTax`와 **별도**다.
   *   · 자산별: 단건 엔진이 자산 결과에 이미 산정했다(`properties[i].localIncomePenalty`).
   *   · 신고서 단위: 위 M-9b의 국세 가산세 결과를 기준으로 같은 leaf를 1회 부른다.
   */
  const perAssetLocalPenalty = assetRecords.reduce(
    (s, r) => s + (r.result.isExempt ? 0 : r.result.localIncomePenalty?.total ?? 0),
    0,
  );
  const filingUnitLocalIncomePenalty = computeLocalIncomePenalty(input.filingPenaltyDetails, filingUnitPenaltyDetail, {
    delayed: input.delayedPaymentDetails,
    own: { determinedTax: determinedTaxBeforePenalty, basisDelta: local.basisDelta },
  });
  if (filingUnitLocalIncomePenalty) steps.push(...localIncomePenaltySteps(filingUnitLocalIncomePenalty));
  const localPenaltyAll = perAssetLocalPenalty + (filingUnitLocalIncomePenalty?.total ?? 0);
  const totalTax =
    determinedTaxBeforePenalty + penaltyTax + localIncomeTax + ruralSurtaxAll + ruralPenaltyAll + localPenaltyAll;

  steps.push({
    label: "총 납부세액",
    formula: `결정세액 ${determinedTaxBeforePenalty.toLocaleString("ko-KR")} + 가산세 ${penaltyTax.toLocaleString("ko-KR")} + 지방소득세 ${localIncomeTax.toLocaleString("ko-KR")}${ruralSurtaxAll > 0 ? ` + 농특세 ${ruralSurtaxAll.toLocaleString("ko-KR")}` : ""}${ruralPenaltyAll > 0 ? ` + 농특세 납부지연가산세 ${ruralPenaltyAll.toLocaleString("ko-KR")}` : ""}${localPenaltyAll > 0 ? ` + 지방소득세 가산세 ${localPenaltyAll.toLocaleString("ko-KR")}` : ""}`,
    amount: totalTax,
  });

  // 영 §167의2①1호 「같은 세율」의 판정 시점 — 통산 뒤 적용 세율로 읽으면 배분이 달라질 수 있는 신고만.
  // 1호 채택이면 바꾼 키로 다시 계산해 산출세액·결정세액·총 납부세액 중 하나라도 달라져야 한다.
  const lossKeyNotice = lossKeys || scoring
    ? undefined
    : lossOffsetRateBasisNotice(assetRecords, assetApplied, { incomeAfterOffset, partIncomeAfterOffset }, input.crossLossOffsetExternal,
        comparedTaxApplied === "general"
          ? (alternative) => {
              const { result: alt } = withFilingReductionChoice(
                beforeReductionChoice,
                (cards) => computeAggregateOnce({ ...input, properties: [...cards] }, rates, carryoverOverrides, ratesByTransferDate, alternative),
                input.reductionPenaltyOf,
              );
              return alt.calculatedTax !== calculatedTax || alt.determinedTax !== determinedTaxBeforePenalty || alt.totalTax !== totalTax;
            }
          : undefined);
  if (lossKeyNotice) warnings.splice(lossKeyNoticeAt, 0, lossKeyNotice);

  // M-8.5: 신고서 단위 수정신고·경정청구 정정 (국세기본법 §45·§45의2).
  // 집계 결정세액을 당초 결정세액과 비교 → 추가납부/환급. 단건 finalize STEP 12.5와 동형.
  // correctionKind ?? "amend" 내부 분기(refund면 computeRefundClaim 자동 호출).
  // NH-39 — 농특세 총액이 확정된 뒤에 부른다(농특세 정정 별도 줄).
  const amendmentDetail = input.amendment
    ? computeAmendment(input.amendment, determinedTaxBeforePenalty, ruralSurtaxAll, local.basisDelta, mayHaveFiledLocalOnlyRelief(input.properties))
    : undefined;

  // M-11: 예정신고 기납부세액 정산 (소득세법 §111③) — 항상 실행(P??0).
  // amendment 와 상호배타는 validate/UI 가드이며 엔진은 방어적으로 항상 처리한다.
  const settlement = computeSettlement({
    determinedTax: determinedTaxBeforePenalty,
    penaltyTax,
    localIncomeTax,
    priorPaidTax: input.priorPaidTax ?? 0,
    priorPaidLocalTax: input.priorPaidLocalTax ?? 0,
  });
  if (settlement.priorPaidTax > 0 || settlement.priorPaidLocalTax > 0) {
    steps.push(settlement.step);
  }


  // properties breakdown 조립 — 800줄 정책 분리(`transfer-tax-aggregate-property-breakdown.ts`)
  const properties = scoring ? [] : buildPropertyBreakdowns({
    input,
    assetRecords,
    reductionBreakdown,
    reductionAllocations,
    taxableAfterReduction,
    allocatedBasic,
    longResidenceBasic,
    lossOffsetFromSame,
    lossOffsetFromOther,
    incomeAfterOffset,
    incomeDeductionReducible,
    assetApplied,
    assetLocalDelta,
    localApplied: lb.assetApplied,
    general: comparedTaxApplied === "general" ? generalMethod : undefined,
    localGroupsAdopted: localChoice.comparedTaxApplied !== "general",
  });

  const noticesRaw = scoring ? undefined : aggregateLawChangeNotices(assetRecords, longResidence, reductionAmount > 0, reductionBreakdown, { ...m8Base, calculatedTax, perClause, incomeAfterOffset, partIncomeAfterOffset });
  // SR1225-85 — 자산별 완화 고지도 §104⑤1호가 채택되면 「비교했지만」 문장으로 바꾼다.
  const comparedSentence = decidedAfterReduction ? RELIEF_RATE_COMPARED_GENERAL_AFTER_REDUCTION_SENTENCE : RELIEF_RATE_COMPARED_GENERAL_SENTENCE;
  const noticesOut =
    comparedTaxApplied === "general"
      ? noticesRaw?.map((n) => (n.id === "surcharge_relief_applied" ? { ...n, text: n.text.replace(RELIEF_RATE_APPLIED_SENTENCE, comparedSentence) } : n))
      : noticesRaw;
  return {
    properties,
    // 축 B × 부담부증여 — 물건 전체 §159 1건 (표시 전용, M-0.5)
    burdenedGift: withCardAcquisitions(burdenedGiftWhole, assetRecords),
    totalTransferGain: assetRecords.reduce((s, r) => s + r.result.transferGain, 0),
    totalLongTermHoldingDeduction: assetRecords.reduce((s, r) => s + r.lthd, 0),
    totalIncomeBeforeOffset: assetRecords.reduce((s, r) => s + r.income, 0),
    totalLoss: assetRecords
      .filter((r) => r.income < 0)
      .reduce((s, r) => s + Math.abs(r.income), 0),
    lossOffsetTable,
    unusedLoss,
    totalIncomeAfterOffset,
    basicDeduction: totalBasicDeduction,
    ...(longResidenceTotal > 0 ? { longResidenceBasicDeduction: longResidenceTotal } : {}),
    taxBase: groupTaxes.reduce((s, g) => s + g.groupTaxBase, 0),
    groupTaxes,
    calculatedTaxByGroups,
    calculatedTaxByGeneral,
    comparedTaxApplied,
    // §104⑤ 크로스 조정(부동산 8호 ↔ 주식 9호 · 부동산 1호 ↔ 기타자산 1호)용 echo — 타입 주석 참조
    clause8TaxBase,
    clause8Tax,
    clause1BucketTaxBase,
    clause1BucketTax,
    calculatedTax,
    reductionAmount,
    reductionBreakdown,
    ...(floorResidueWon > 0 ? { floorResidueWon } : {}),
    ...(decidedByTieBurden ? { comparedTaxByTotalBurden: true } : {}),
    determinedTax: determinedTaxBeforePenalty,
    priorPaidTax: settlement.priorPaidTax,
    priorPaidLocalTax: settlement.priorPaidLocalTax,
    settlementAdditionalPayable: settlement.settlementAdditionalPayable,
    settlementRefund: settlement.settlementRefund,
    settlementLocalPayable: settlement.settlementLocalPayable,
    settlementLocalRefund: settlement.settlementLocalRefund,
    settlementTotalDue: settlement.settlementTotalDue,
    penaltyTax,
    // 가산세 상세는 자산별로 properties[i].penaltyDetail 에서 노출.
    ...(filingUnitPenaltyDetail ? { filingUnitPenaltyDetail } : {}),
    // [echo] 지방소득세 base에 실제로 들어간 가산세분 — 표시부가 base를 재현할 때 쓴다.
    // `penaltyTax`(총액)를 쓰면 「산출세액 ≠ 결정세액」 모순이 화면에 나온다.
    buildingPenaltyTax: perAssetBuildingPenalty,
    localIncomeTax,
    ...localIncomeTaxDetailEcho(local),
    ruralSurtax: ruralSurtaxAll,
    ...(ruralSurtaxReductionBase !== undefined ? { ruralSurtaxReductionBase } : {}),
    ...(ruralPenaltyAll > 0 ? { ruralSurtaxDelayedPenalty: ruralPenaltyAll } : {}),
    ...(filingUnitRuralSurtaxDelayedPenalty ? { filingUnitRuralSurtaxDelayedPenalty } : {}),
    ...(localPenaltyAll > 0 ? { localIncomePenalty: localPenaltyAll } : {}),
    ...(filingUnitLocalIncomePenalty ? { filingUnitLocalIncomePenalty } : {}),
    totalTax,
    steps,
    warnings,
    ...(noticesOut ? { lawChangeNotices: noticesOut } : {}),
    ...(amendmentDetail ? { amendmentDetail } : {}),
  };
  };

  // 후보마다 하류를 임시 사본으로 돌려 가장 유리한 순서를 고른 뒤, 그 순서로 **정식으로 한 번 더** 계산한다 —
  // 하류가 자산 기록의 표시 플래그(`splitDetail.partRateBasisApplied`)를 덮어쓰므로 채택 후보가 마지막이어야 한다.
  const bestOf = (plan: ReturnType<typeof planOf>): TieCandidate =>
    pickBasicUnitOrder({
      records: assetRecords, units: plan.units, tieGroups: plan.tieGroups, reducibleGroups: plan.reducibleGroups,
      rateFirst: input.sameDayEqualTaxOrder === "marginalRateThenAssetNumber",
      available: availableThisCalc, strategy: allocationAxis === "FIRST" ? "FIRST" : "EARLIEST_TRANSFER",
      evaluate: (c) => tieScoreOf(finishWith(plan, c, [...steps], [...warnings], true), input.taxYear),
    });
  let chosen = { plan: expanded, best: bestOf(expanded) };
  // 순서 후보가 상한에 잘리면 펼친 후보가 자산 단위 배분을 담지 못할 수 있다 — 펼치지 않은 배분도 끝까지 계산해 더 유리하면 쓴다.
  if (expanded.units.partOf.size > 0 && tieSearchTruncated(expanded.tieGroups, expanded.reducibleGroups)) {
    const plan = planOf((rows) => ({ eligible: rows, partOf: new Map() }));
    const whole = { plan, best: bestOf(plan) };
    const scoreOf = (c: typeof chosen) => tieScoreOf(finishWith(c.plan, c.best, [...steps], [...warnings], true), input.taxYear);
    if (beatsTieScore(scoreOf(whole), scoreOf(chosen))) chosen = whole;
  }
  return finishWith(chosen.plan, chosen.best, steps, warnings);
}
