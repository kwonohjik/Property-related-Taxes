/**
 * 겸용주택 비사업용토지 부분 + 합산 세액 조립 헬퍼.
 * transfer-tax-mixed-use-helpers.ts에서 분리 (800줄 정책).
 */

import { mixedLongResidenceExcess } from "./transfer-tax-mixed-use-long-residence";
import { applyRate, calculateProgressiveTax } from "./tax-utils";
import { applyFairMarketRatio } from "./tax-utils";
import { mixedPartRateClauses } from "./transfer-tax-mixed-use-part-rate-clause";
import { calcReductions } from "./transfer-tax-reductions-calc";
import { unregisteredReductionNotice } from "./transfer-tax-reductions-calc";
import { applyReductionStatutoryCap } from "./transfer-tax-reduction-cap";
import { resolveTaxCreditRuralSurtax } from "./transfer-tax-rural-surtax";
import { resolveUnpaidTax } from "./transfer-tax-unpaid-tax";
import { transferPenaltyNotices } from "./transfer-tax-penalty-format";
import {
  computeRuralSurtaxDelayedPenalty,
  type RuralSurtaxDelayedPenaltyDetail,
} from "./transfer-tax-rural-surtax-penalty";
import {
  calculateTransferTaxPenalty,
  type TransferTaxPenaltyResult,
} from "./transfer-tax-penalty";
import { computeLocalIncomePenalty, type LocalIncomePenaltyDetail } from "./transfer-tax-local-income-penalty";
import { ALL_INCOME_DEDUCTION_IDS } from "./transfer-reductions/income-deduction-router";
import {
  applyIncomeDeductionSurtax,
  pickIncomeDeductionDetails,
  selectActiveIncomeDeduction,
  type IncomeDeductionDetails,
} from "./transfer-tax-income-deduction-details";
import { applyMixedIncomeDeduction, type MixedIncomeDeductionResolution } from "./transfer-tax-mixed-use-income-deduction";
import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "./transfer-tax-mixed-use-reduction-surcharge";
import { LTHD_SPECIAL_REDUCTION_IDS } from "./transfer-reductions/unsold-hybrid-p3";
import { REDUCTION_METADATA } from "./transfer-reductions/metadata";
import type { TransferReductionId } from "./transfer-reductions/types";
import type { TransferReduction, TransferTaxInput } from "./types/transfer.types";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { TransferReductionDetailSource } from "./types/transfer-result.types";
import { isHousingRatePart } from "./transfer-tax-mixed-use-clause2";
import { evaluateMixedClause2, offsetMixedPartLosses, type MixedUseRatePart } from "./transfer-tax-mixed-use-clause2";
import { calcLongTermRate, type ExcessLandResult } from "./transfer-tax-mixed-use-helpers";
import type {
  MixedUseHousingPart,
  MixedUseNonBusinessLandPart,
  MixedUseTotalTax,
} from "./types/transfer-mixed-use.types";
import type { TaxBracket } from "./types";
import { LOCAL_NON_BUSINESS_ADDON_RATE } from "./data/local-surcharge-rate-history";
import { excludesExcessLandLthd, nblSurchargeRateFor } from "./data/nbl-surcharge-rate-history";
import { localIncomeTaxDetailEcho, localReducibleAmount, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import { MIXED_NBL_ADDITIONAL_RATE, type MixedNblRate } from "./transfer-tax-mixed-use-nbl-rate";

export type { MixedUseRatePart };

/** 비사업용토지 부분 조립 */
export function buildNonBusinessPart(
  housingPart: MixedUseHousingPart,
  excessResult: ExcessLandResult,
  landHoldingYears: number,
  /** §95② 미등기양도자산 장기보유특별공제 배제. */
  isUnregistered = false,
  opts: {
    /** 양도일 — 2028.1.1. 이후는 공제 배제(§95④3호) · 가산율 +20%p */
    transferDate: Date;
    /**
     * OH-17 — §154③ 본문(건물 전부 주택)이면 **상가 부수토지분의 배율 초과 양도차익**도 비사업용 토지로
     * 옮겨 온다(토지 전부가 주택 부수토지라 배율 한도가 토지 전체에 걸린다). 단서 경로는 0.
     */
    additionalTransferredGain?: number;
    /** 가산율(+ 배제 사유) — 생략하면 기본 +10%p. 위기취득 배제는 `resolveMixedNblRate`가 정한다(NBL2611-V4-HS01). */
    rate?: MixedNblRate;
    /** 결과 산식 표시용 한도 비교 대상(NBL2611-V10-BX09) — 값에는 영향이 없다. */
    excessBasis?: NonNullable<MixedUseNonBusinessLandPart["excessBasis"]>;
    /** 상가 부수토지의 기준면적 판정 echo(옮긴 몫 = `additionalTransferredGain`) — 주택 배율 초과분이 없어도 이 판정만으로 파트가 생긴다. */
    commercialSite?: NonNullable<MixedUseNonBusinessLandPart["commercialSite"]>;
  },
): MixedUseNonBusinessLandPart | null {
  if (excessResult.excessArea <= 0 && !opts.commercialSite) return null;

  const additionalTransferredGain = opts.additionalTransferredGain ?? 0;
  const rate = opts.rate ?? { additionalRate: nblSurchargeRateFor(opts.transferDate, MIXED_NBL_ADDITIONAL_RATE) };
  const transferredGain = housingPart.nonBusinessTransferredGain + additionalTransferredGain;
  const deductionRate = excludesExcessLandLthd(opts.transferDate, rate.deemedBusiness) ? 0 : calcLongTermRate(landHoldingYears, 0, false, isUnregistered, opts.transferDate, "non_house");
  const longTermDeductionAmount = applyFairMarketRatio(Math.max(transferredGain, 0), deductionRate);

  return {
    excessArea: excessResult.excessArea,
    appliedMultiplier: excessResult.multiplier,
    transferGain: transferredGain,
    longTermDeductionRate: deductionRate,
    longTermDeductionAmount,
    ...(excludesExcessLandLthd(opts.transferDate, rate.deemedBusiness) ? { lthdExcluded2028: true as const } : {}),
    incomeAmount: transferredGain - longTermDeductionAmount,
    additionalRate: rate.additionalRate,
    ...(rate.surchargeExcludedBy ? { surchargeExcludedBy: rate.surchargeExcludedBy } : {}),
    ...(rate.deemedBusiness ? { deemedBusiness: rate.deemedBusiness } : {}),
    ...(opts.excessBasis ? { excessBasis: opts.excessBasis } : {}),
    ...(opts.commercialSite ? { commercialSite: opts.commercialSite } : {}),
    ...(opts.excessBasis?.wholeBuildingDeemedHouse || opts.excessBasis?.basis === "unit_gu_106_2" ? { commercialLandTransferredGain: additionalTransferredGain } : {}),
  };
}

/** 합산 세액 조립 */
export function buildTotalTax(
  housingIncome: number,
  commercialIncome: number,
  nonBizIncome: number,
  brackets: TaxBracket[],
  /** 공제할 기본공제 — 연 한도(DB 세율 basicDeductionRules.annualLimit)에서 같은 해 기사용분을 뺀 나머지. 미전달 시 250만원 fallback. */
  basicDeductionLimit = 2_500_000,
  /**
   * 단기보유 세율 판정용 파트. **미전달 또는 `nonBizIncome > 0`이면 종전 경로**
   * (합산 누진 + 비사업용 10%p 가산)를 그대로 쓴다 — 계획서 §4.2 · P3b 범위.
   */
  rateParts?: MixedUseRatePart[],
  /**
   * 미등기양도자산(「소득세법」 제104조 제3항). 세율·공제가 통째로 갈린다:
   *   §103①1호 **단서** — 양도소득기본공제 **배제**
   *   §104①10호        — 양도소득 과세표준의 **70%** 단일세율
   * (§95② 장특 배제·§91① 비과세 배제는 각 part 조립 단계에서 이미 반영된다.)
   */
  isUnregistered = false,
  /**
   * 산출세액 **이후** 단계 — 조특법 감면 · 농어촌특별세 · 가산세 (F17-B, 2026-08-23).
   *
   * 미전달이면 종전과 완전히 같은 값을 낸다(감면 0 · 가산세 0 · 지방소득세 base = 산출세액).
   */
  postTax?: MixedUsePostTaxInput,
  /**
   * NH-33 — 조특법 §99·§99의3 주택분 양도소득금액 차감(`transfer-tax-mixed-use-income-deduction.ts`). 라우터 결과를 받는다.
   * 미전달이면 종전과 같다(차감 0). 차감은 파트 차손 통산 **뒤** 주택분에서 하고, 농특세는 차감 전·후 산출세액 차에서 구한다.
   */
  incomeDeduction?: MixedIncomeDeductionResolution,
  /**
   * `rateParts` 미전달 fallback 경로의 비사업용 가산율 — 위기취득 토지는 0(NBL2611-V4-HS01). 생략하면 기본 +10%p.
   * `rateParts`가 있으면 비사토 파트 자신의 `surchargeAddon`이 정한다(이 값은 읽히지 않는다).
   */
  nonBizAdditionalRate = MIXED_NBL_ADDITIONAL_RATE,
  /** 장기거주 1세대1주택(§103① 단서) — 있으면 초과분을 주택분에서만 더 뺀다. `used`는 같은 해 기사용 합계, `excludedLandIncome`은 `mixedExcludedLandIncome` */
  longResidence?: { used: number; excludedLandIncome: number },
): MixedUseTotalTax {
  const BASIC_DEDUCTION = isUnregistered ? 0 : basicDeductionLimit;
  const inputs = { housingIncome, commercialIncome, nonBizIncome, rateParts };

  // §167의2① — 파트(주택분 · 상가 토지 · 상가 건물 · 배율 초과분)의 차손을 1호(같은 세율) → 2호(다른 세율 안분) 순으로 다른 파트에서 공제한다
  //   (계획서 `transfer-split-part-loss-offset-p3.plan.md` §1 A안 — 함께 양도 파트 카드가 일반 합산 엔진에서 받는 통산과 같은 규칙).
  //   이후 세율 판정 · 기본공제 배정은 통산 후 소득으로 한다. 차손이 없으면 종전 값 그대로다.
  const offset = rateParts?.some((p) => p.income < 0) ? offsetMixedPartLosses(rateParts, brackets) : undefined;
  if (offset) {
    rateParts = offset.parts;
    const sumOf = (kinds: MixedUseRatePart["kind"][]) =>
      rateParts!.filter((p) => kinds.includes(p.kind)).reduce((a, p) => a + p.income, 0);
    housingIncome = sumOf(["housing", "housing_land", "housing_building", "housing_usage_change", "housing_usage_change_land", "housing_usage_change_building"]); // SR1225-136
    commercialIncome = sumOf(["commercial_land", "commercial_building"]);
    nonBizIncome = sumOf(["non_business_land"]);
  }
  // NH-33 — 차감: 통산 뒤 주택분(§98의3·5·6·7·8은 배율 초과 부수토지분까지)에서 뺀다(`reducibleShiftOf` 안분 포함). 감면 전 산출세액은 아래에서 같은 함수로 다시 구한다.
  const deduction = incomeDeduction?.appliedId
    ? applyMixedIncomeDeduction({ resolution: incomeDeduction, before: inputs, after: { housingIncome, nonBizIncome }, rateParts })
    : undefined;
  if (deduction && deduction.applied > 0) {
    housingIncome = deduction.housingIncome;
    nonBizIncome = deduction.nonBizIncome;
    rateParts = deduction.rateParts;
  }
  // §103① 단서 초과분 — 주택분에서 먼저 떼어 낸 뒤 나머지(일반 공제 · 세율 비교)를 종전대로 한다. 일반 공제는 주택이 아닌 부분에서 먼저 빠진 것으로 본다.
  const { longResidenceBasic, excludedLandIncome } = mixedLongResidenceExcess(isUnregistered ? undefined : longResidence, { rawHousingIncome: inputs.housingIncome, housingIncome, otherIncome: commercialIncome + nonBizIncome, basicDeduction: BASIC_DEDUCTION, housingLandIncome: rateParts?.find((p) => p.kind === "housing_land")?.income });
  if (longResidenceBasic > 0) {
    // SR1225-23 — 주택분이 토지·건물로 갈렸으면 건물부터 뺀다. 갈리는 것은 보유 2년 미만인 나중 취득 토지라 비과세 보유요건 밖이다(`mixedExcludedLandIncome`).
    let left = longResidenceBasic;
    for (const kind of ["housing", "housing_building", "housing_land", "housing_usage_change", "housing_usage_change_building", "housing_usage_change_land"] as const) { // SR1225-136 — 바꾼 부분은 마지막
      rateParts = rateParts?.map((p) => {
        const take = p.kind === kind ? Math.min(left, Math.max(0, p.income)) : 0;
        left -= take;
        return take > 0 ? { ...p, income: p.income - take } : p;
      });
    }
    housingIncome -= longResidenceBasic;
  }
  const aggregateIncome = Math.max(0, housingIncome + commercialIncome + nonBizIncome);
  const taxBase = Math.max(0, aggregateIncome - BASIC_DEDUCTION);
  const taxByBasicRate = calculateProgressiveTax(taxBase, brackets);

  // ── §104①2·3호 단기세율 + §104⑦ 중과 + §104⑤ 비교과세 ──────────────────────
  // 「소득세법」 제104조 제5항: MAX(1호 합산누진, 2호 자산별 산출세액 합).
  // 2호 **단서**(동일 호·동일세율 합산)는 P1(`transfer-tax-split-rate.ts`)과 같은 규칙 —
  // 세율이 갈리면 본문인 자산별 합계다.
  //
  // 배율 초과 비사업용 토지(`kind: "non_business_land"`)도 **2호 안에서** 계산한다 —
  // §104⑤ 본문 **후단**이 "한 필지의 토지가 §104의3에 따른 비사업용 토지와 그 외의 토지로
  // 구분되는 경우에는 **각각을 별개의 자산으로 보아**" 산출세액을 계산하도록 정한다
  // (2018.1.1. 이후 양도분 · 대법원 2014.10.30. 2012두15371 취지). 계획서 D-8 · P6.
  //   종전 모델 A(`누진(합산 과세표준) + 10%p × 비사토분`)는 §104⑤ 1호도 2호도 아니었고
  //   항상 MAX를 초과했다(과다과세 4,750,000~59,865,000 실측).
  //
  // ⚠️ `rateParts` 미전달(상가 파트 분해 실패 등)이면 여전히 종전 모델로 후퇴한다 — 안전측.
  // 적용된 누진세율 구간 추출 (UI 산식 표시용)
  const applicable = brackets.find((b) => taxBase <= (b.max ?? Infinity)) ?? brackets[brackets.length - 1];
  const appliedRate = taxBase > 0 ? applicable.rate : 0;
  const progressiveDeduction = taxBase > 0 ? applicable.deduction : 0;
  // §104①8호 비사업용 토지 +10%p 중과는 **과세표준**(=양도소득금액−기본공제)에 적용된다(단건 엔진
  // transfer-tax-rate-calc.ts:307-311와 동일 원리). 양도소득기본공제는 세율이 가장 높은 부분(비사업용
  // +10%p)에 전액 귀속(납세자 유리 원칙) → 중과 base = nonBiz의 과세표준 귀속분 = max(0, nonBiz − 적용공제).
  // 적용공제 = aggregateIncome − taxBase (= min(aggregate, 기본공제); nonBiz < 공제면 base 0으로 흡수).
  const appliedDeduction = aggregateIncome - taxBase;
  const nonBizSurchargeBase = Math.max(0, nonBizIncome - appliedDeduction);
  // 비사토가 §104⑤2호 파트로 들어갔으면 가산은 **그 파트 세액 안에서** 계산된다 —
  // 총액에 별도로 얹지 않는다(얹으면 이중 가산이고, 그것이 곧 폐기된 모델 A다).
  // `rateParts` 미전달 fallback 경로에서만 종전 모델을 유지한다.
  const nonBizInRateParts = rateParts?.some((p) => p.kind === "non_business_land") ?? false;
  const nonBusinessSurcharge = nonBizInRateParts ? 0 : applyRate(nonBizSurchargeBase, nonBizAdditionalRate);
  // §104⑤1호 — 해당 과세기간의 양도소득과세표준 **합계액**에 §55①에 따른 세율을 적용한
  // 산출세액. **가산 항이 없다.**
  const clause1 = taxByBasicRate + nonBusinessSurcharge;
  // 지방 1호 — 지방세법 §103의3의 비교에 쓴다. 비사토가 2호 파트에 들어갔으면 국세처럼 가산을 얹지 않는다.
  const localClause1 =
    taxByBasicRate + (nonBizInRateParts || nonBizAdditionalRate === 0 ? 0 : applyRate(nonBizSurchargeBase, LOCAL_NON_BUSINESS_ADDON_RATE));
  // 2호 안의 기본공제 순서는 낼 세금(국세 + 지방)이 가장 작은 것 — 국세 2호 합만 보면 1호가 채택된 때 지방만 더 낸다.
  const clause2 = evaluateMixedClause2(rateParts, brackets, { taxBase, aggregateIncome, basicDeduction: BASIC_DEDUCTION },
    (c) => Math.max(c.tax, clause1) + Math.floor(Math.max(c.localTax, localClause1) / 10));
  // §104⑦ 표시용 가산율 — **주택 파트 전용**이다. 비사토 파트도 `surchargeAddon`(0.10)을
  // 갖지만 그것은 §104①8호로 근거 조문이 달라, 섞으면 결과 카드가 「다주택 중과 10%p」로
  // 오표시한다. 소득이 없는 주택 파트에는 가산세율이 쓰인 곳이 없다(SR1225-72).
  const housingSurchargeAddon = rateParts?.find(
    (p) => isHousingRatePart(p.kind) && p.income > 0 && (p.surchargeAddon ?? 0) > 0,
  )?.surchargeAddon;
  // §104①10호 70% 단일세율 — 보유기간·비사업용 여부와 무관한 **최우선** 분기다.
  const unregisteredTax = isUnregistered ? applyRate(taxBase, 0.7) : null;
  const usesClause2 = unregisteredTax === null && clause2 !== null && clause2.tax > clause1;
  const transferTax = unregisteredTax ?? (usesClause2 ? clause2.tax : clause1);

  // 지방 기준 산출세액(국세 눈금) — 지방세법 §103의3⑥의 비교는 지방 세액끼리 한다. 기본공제를 뺀 순서는 국세가 고른 것을 그대로 쓴다.
  const localBasisTax = unregisteredTax ?? Math.max(clause2?.localTax ?? 0, localClause1);

  // ── 산출세액 이후 — 감면 · 농특세 · 가산세 (F17-B) ────────────────────────
  // NH-33 — 차감 전 산출세액(= 차감 없이 같은 입력으로 다시 계산)과 농특세·상세. 차감이 0이면 종전과 같다.
  const housingDeductionApplied = deduction?.applied ?? 0;
  const taxBeforeDeduction =
    housingDeductionApplied > 0
      ? buildTotalTax(
          inputs.housingIncome, inputs.commercialIncome, inputs.nonBizIncome, brackets, basicDeductionLimit, inputs.rateParts, isUnregistered,
          undefined, undefined, nonBizAdditionalRate, longResidence,
        ).transferTax
      : transferTax;
  const deductionEcho = incomeDeduction ? pickIncomeDeductionDetails(incomeDeduction) : undefined;
  const activeDeduction = housingDeductionApplied > 0 && deductionEcho ? selectActiveIncomeDeduction(deductionEcho) : undefined;
  const deductionSurtax =
    activeDeduction && deductionEcho
      ? applyIncomeDeductionSurtax(deductionEcho, activeDeduction, { before: taxBeforeDeduction, after: transferTax })
      : undefined;
  const post = computeMixedUsePostTax(
    transferTax, localBasisTax, aggregateIncome + longResidenceBasic, BASIC_DEDUCTION + longResidenceBasic, taxBase, postTax && { ...postTax, isUnregistered },
    Math.max(0, housingIncome + longResidenceBasic),
    deductionEcho && { details: deductionSurtax?.details ?? deductionEcho, ruralSurtax: deductionSurtax?.ruralSurtax ?? 0 },
  );
  const determinedTax = Math.max(0, transferTax - post.reductionAmount);
  // 지방소득세 base는 **결정세액**이다(지방세법 §103② 과세표준 × §103의3 세율 − §103의4 감면).
  // 국세기본법 §47의2~§47의4 가산세는 §103의2 3호 열거에 없어 대상이 아니다.
  // (겸용에는 §114조의2가 없으므로 §103의9② 가산분도 없다.)
  const local = resolveLocalIncomeTax({
    localBasisTax, determinedTax, reductionAmount: post.reductionAmount,
    // 감면은 `postTax`가 있어야 생긴다 — 없으면 0이다.
    localReducible: postTax ? localReducibleAmount(postTax.transferDate, [{ type: post.reductionTypeApplied, amount: post.reductionAmount }], post.reductionAmount) : 0,
  });
  const localTax = local.localIncomeTax;

  return {
    aggregateIncome: aggregateIncome + longResidenceBasic,
    ...(offset ? { partLossOffset: offset.rows } : {}),
    basicDeduction: BASIC_DEDUCTION + longResidenceBasic,
    ...(longResidenceBasic > 0 ? { longResidenceBasicDeduction: longResidenceBasic } : {}),
    ...(excludedLandIncome > 0 ? { longResidenceExcludedLandIncome: excludedLandIncome } : {}),
    taxBase,
    taxByBasicRate,
    // 2호(자산별 합)가 채택되면 대표세율은 파트 최고세율이고 누진공제는 표시할 수 없다.
    appliedRate: isUnregistered ? 0.7 : usesClause2 ? clause2.maxRate : appliedRate,
    progressiveDeduction: usesClause2 ? 0 : progressiveDeduction,
    rateBasis: isUnregistered ? "unregistered" : usesClause2 ? "clause2" : "progressive",
    ...(housingSurchargeAddon !== undefined ? { surchargeAddon: housingSurchargeAddon } : {}),
    ...(rateParts?.some((p) => p.surchargeRelief) ? { surchargeRelief: true as const } : {}),
    ...(usesClause2 ? { clause2Terms: clause2.terms } : {}),
    ...withPartRateClauses(mixedPartRateClauses(rateParts, clause2?.terms, taxBase, isUnregistered)),
    nonBusinessSurcharge,
    transferTax,
    reductionAmount: post.reductionAmount,
    ...(post.reductionType ? { reductionType: post.reductionType } : {}),
    reductionTypeApplied: post.reductionTypeApplied,
    reducibleIncome: post.reducibleIncome,
    aggregateReductionRate: post.aggregateReductionRate,
    reductionDetails: post.reductionDetails,
    ...(incomeDeduction?.appliedId
      ? {
          incomeDeduction: {
            appliedId: incomeDeduction.appliedId,
            reducibleIncome: housingDeductionApplied,
            ...(deduction?.excessLandApplied ? { excessLandReducible: deduction.excessLandApplied } : {}),
            taxBeforeDeduction,
            taxReduction: Math.max(0, taxBeforeDeduction - transferTax),
            ruralSurtax: deductionSurtax?.ruralSurtax ?? 0,
          },
        }
      : {}),
    determinedTax,
    penaltyTax: post.penaltyTax,
    // 🔴 G-43: 산출근거 echo — 어댑터가 결과뷰의 `penaltyDetail` 슬롯으로 승계한다.
    ...(post.penaltyDetail ? { penaltyDetail: post.penaltyDetail } : {}),
    ruralSurtax: post.ruralSurtax,
    ...(post.ruralSurtaxDelayedPenalty ? { ruralSurtaxDelayedPenalty: post.ruralSurtaxDelayedPenalty } : {}),
    ...(post.localIncomePenalty ? { localIncomePenalty: post.localIncomePenalty } : {}),
    localTax,
    ...localIncomeTaxDetailEcho(local),
    ...(localBasisTax !== transferTax ? { localBasisDelta: localBasisTax - transferTax } : {}),
    totalPayable:
      determinedTax + localTax + post.penaltyTax + post.ruralSurtax + (post.ruralSurtaxDelayedPenalty?.penalty ?? 0) + (post.localIncomePenalty?.total ?? 0),
  };
}

// ── 산출세액 이후 단계 — 감면 · 농어촌특별세 · 가산세 (F17-B, 2026-08-23) ──────────

/**
 * 겸용주택 산출세액 이후 단계의 입력.
 *
 * ## 종전 결함 (리뷰 F17)
 *
 * 겸용 분기(`route.ts`)는 `calcMixedUseTransferTax(...)`만 부르고 `MixedUseAssetInput`에
 * 감면 필드가 **0건**이었다. 그런데 `UnifiedReductionPanel`은 자산 종류 게이트 없이 §77 등을
 * 렌더하고 ⑧·⑫도 통과시킨다 ⇒ **침묵 무시**. 실측: §77 공익수용(현금 8억)을 골라도
 * `totalPayable` 60,853,408 → **60,853,408**(Δ 0). 무신고 가산세도 Δ 0이었다.
 *
 * ## 법령
 *
 * · 조특법 §77①의 「토지등」은 공익사업법 §2 1호 → §3 2호로 위임되어 **건물을 명문에 담는다**.
 *   조특령 §72에 자산 종류를 좁히는 문언이 없다 ⇒ 겸용주택도 대상이다.
 *   (선례: 조심 2009광2620은 **주상겸용 건축물 수용** 사안이다.)
 * · 국세기본법 §47의3④의 부적용 사유는 **한정 열거**이고 겸용주택을 담고 있지 않다 ⇒
 *   자산 종류를 이유로 가산세를 0으로 두는 근거 조문이 **부존재**한다.
 */
export interface MixedUsePostTaxInput {
  /** 자산-수준 조특법 감면 (⑭ Date 변환 완료본) */
  reductions?: TransferReduction[];
  /** DB 세율 — 자경농지 감면 규칙 */
  selfFarmingRules?: ParsedRates["selfFarmingRules"];
  transferDate: Date;
  acquisitionDate?: Date;
  /** §77·§77의3 취득일 — 상속받은 토지면 피상속인 취득일(조특법 §77⑨·§77의3③). 미제공이면 `acquisitionDate`. */
  expropriationAcquisitionDate?: Date;
  /** 상속인이 아닌 수유자 — §69 피상속인 경작기간을 합산하지 않는다(`calcReductions` 끝 인자). */
  nonHeirBequest?: boolean;
  /** 양도원인 — §77의2① 「시행자에게 양도」 요건의 대체값(`calcReductions` 끝 인자). 감면 행의 `transferCause`가 우선이다. */
  transferCause?: "general" | "public_expropriation";
  /** §97 시리즈 시한 판정 기준일 — 미전달 시 `period-check`가 취득일로 후퇴한다 (CB-05) */
  assetContractDate?: Date;
  /** 조특법 §133 5년 누적 한도 판정용 과거 이력 */
  priorReductionUsage?: { year: number; type: string; amount: number }[];
  filingPenaltyDetails?: TransferTaxInput["filingPenaltyDetails"];
  delayedPaymentDetails?: TransferTaxInput["delayedPaymentDetails"];
  /** §77 농특세 비과세 — 「직접 경작한 토지」(농특세령 §4①1호) */
  isSelfCultivatedExpropriatedLand?: boolean;
  /** 부수효과 — 차감형 감면을 계산하지 않았다는 사실을 여기 담는다(침묵 금지). */
  warnings?: string[];
  /** 조특법 §129② — 미등기양도자산이면 감면 전부 미적용 (D15). `buildTotalTax`가 채운다. */
  isUnregistered?: boolean;
}

interface MixedUsePostTaxResult {
  reductionAmount: number;
  reductionType?: string;
  /**
   * 채택된 감면의 **식별자**(표시용 라벨이 아니다) — 별지84호 ⑲ 세액감면대상금액 라우팅과
   * §127⑦ 중복배제 표시가 이 값을 본다. 종전에는 버려져 겸용 신고서 ⑲가 감면과 무관하게
   * 0으로 찍혔고 명세서 산식은 「감면 대상 없음」이라 **자기모순**이었다(결과탭 코드리뷰 #049).
   */
  reductionTypeApplied?: string;
  /** 감면대상 소득금액(⑲의 default 경로 값). */
  reducibleIncome?: number;
  /** D8-01: M-8이 곱할 잔여 감면율(미설정=1). 여기서 빠뜨리면 다건 합산이 감면율을 잃는다. */
  aggregateReductionRate?: number;
  /** 감면 산출근거 카드가 읽는 detail 묶음 — 종전에는 여기서 통째로 버려졌다. */
  reductionDetails?: MixedUseReductionDetails;
  ruralSurtax: number;
  penaltyTax: number;
  /**
   * 🔴 G-43: 신고불성실·납부지연 가산세 **산출근거**.
   *
   * 종전에는 `calculateTransferTaxPenalty`의 결과에서 합계(`totalPenalty`)만 꺼내고
   * 상세를 버려, 결과 화면에 금액만 남고 세율·산정일수·기준금액 행이 사라졌다.
   * 세액은 이미 `penaltyTax`에 들어 있으므로 이것은 **표시 전용 echo**다 — 산식은 바뀌지 않는다.
   * 형제 경로는 모두 싣는다(`transfer-tax-loss-return.ts:158` · `-normal-return.ts:120·204` ·
   * `-multi-parcel-branch.ts:309` · `-redevelopment.ts:901`).
   */
  penaltyDetail?: TransferTaxPenaltyResult;
  /** NH-38 — 농특세 미납분 납부지연가산세(소득세분 `penaltyTax`와 별도 · 단건 finalize와 같은 leaf) */
  ruralSurtaxDelayedPenalty?: RuralSurtaxDelayedPenaltyDetail;
  /** US-29 — 지방소득세 가산세(지방세기본법 §53~§55 · 단건 finalize와 같은 leaf). `totalPayable`에 포함 */
  localIncomePenalty?: LocalIncomePenaltyDetail;
}

/**
 * 겸용 결과뷰의 감면 산출근거 카드(`ReductionDetailCards`)가 읽는 detail 부분집합.
 * 세액감면형만 겸용 경로를 타므로(차감형은 고지 후 미계산) 그 범위만 싣는다.
 */
export type MixedUseReductionDetails = Pick<
  TransferReductionDetailSource,
  | "publicExpropriationDetail"
  | "gbDesignatedLandDetail"
  | "replacementLandDetail"
  | "selfFarmingReductionDetail"
  | "rental97TaxDetail"
  | "rental97LthdDetail"
  | "unsold982Detail"
  | "newHousingReductionDetail"
  /** NH-33 — §99·§99의3 주택분 차감 상세 */
  | "new99Detail"
  | "new993Detail"
  /** US-13 — §98의3·§98의5·§98의6·§98의7·§98의8 주택분 차감 상세 */
  | "unsold983Detail"
  | "unsold985Detail"
  | "unsold986Detail"
  | "unsold987Detail"
  | "unsold988Detail"
>;

const EMPTY_POST: MixedUsePostTaxResult = { reductionAmount: 0, ruralSurtax: 0, penaltyTax: 0 };

function computeMixedUsePostTax(
  calculatedTax: number,
  localBasisTax: number,
  aggregateIncome: number,
  basicDeduction: number,
  taxBase: number,
  input: MixedUsePostTaxInput | undefined,
  /** 주택분 양도소득금액(통산·차감 후) — §97의5 감면대상 소득을 주택분으로 한정한다 */
  housingIncome: number,
  /** NH-33 — §99·§99의3 차감 상세(농특세 확정 포함)와 그 농특세. 농특세는 아래 세액감면형 농특세에 더한다. */
  deduction?: { details: IncomeDeductionDetails; ruralSurtax: number },
): MixedUsePostTaxResult {
  if (!input) return EMPTY_POST;

  // 조특법 §129② — 미등기면 세액감면형·차감형 모두 적용하지 않는다(D15). 가산세는 감면과 무관해 계속 계산한다.
  const unregisteredNotice = unregisteredReductionNotice(input);
  if (unregisteredNotice) input.warnings?.push(unregisteredNotice);
  const all = input.isUnregistered ? [] : (input.reductions ?? []);
  const incomeDeductionIds = new Set<string>(ALL_INCOME_DEDUCTION_IDS);
  /**
   * 🔑 **차감형은 계산하지 않고 고지한다** — §155⑳ 경로(F08)와 **같은 판단**이다.
   *
   * 차감형은 **양도소득금액을 차감**하는데 겸용은 소득금액이 주택분·상가분·비사토분으로
   * 갈려 있어 **어느 파트에서 빼는지 정한 명문이 없다**. 추정으로 자리를 정하면 조용히 틀린다.
   */
  // §99·§99의3·§98의3~§98의8은 주택분 차감으로 계산한다(NH-33 · US-13 — `transfer-tax-mixed-use-income-deduction.ts`). 나머지는 고지만 한다.
  // §98(세율 특칙)·§98의2(장특 특칙)는 소득금액 차감형이 아니다 — 각자의 고지로 보낸다(US-71).
  const deferred = all.filter(
    (r) =>
      incomeDeductionIds.has(r.type) &&
      !MIXED_INCOME_DEDUCTION_COMPUTED_IDS.has(r.type) &&
      !LTHD_SPECIAL_REDUCTION_IDS.includes(r.type) &&
      r.type !== "unsold_98",
  );
  const flatRate98 = all.some((r) => r.type === "unsold_98");
  const taxCredit = all.filter((r) => !incomeDeductionIds.has(r.type));
  // LTHD 계열(§97의3·§97의4·§98의2)은 주택분 장특에 이미 반영했다(`transfer-tax-mixed-use-housing-assembly.ts`) — 감면세액이 없어 여기서 할 일이 없다.
  if (flatRate98 && input.warnings) {
    input.warnings.push(
      "선택하신 조특법 §98(미분양 국민주택 — 세율 100분의 20 특례)은 겸용주택 계산에 반영되지 않았습니다. " +
        "특례는 주택부분(부수토지 포함)에만 적용되는데(재산세과-1174), 겸용 분리계산에서 주택분에만 세율 20%를 적용하는 계산은 " +
        "아직 하지 않습니다(확인 필요).",
    );
  }
  if (deferred.length > 0 && input.warnings) {
    input.warnings.push(
      `선택하신 감면 ${deferred.length}건(${deferred.map((r) => REDUCTION_METADATA[r.type as TransferReductionId]?.article ?? r.type).join(" · ")})은 ` +
        "이 계산에 반영되지 않았습니다 — 겸용주택은 주택부분(부수토지 포함)에만 특례를 적용하는데(재산세과-1174 · 법령해석과-103), " +
        "이 조문의 주택분 계산은 아직 하지 않습니다(확인 필요).",
    );
  }

  const result =
    taxCredit.length > 0
      ? calcReductions(
          calculatedTax,
          taxCredit,
          input.selfFarmingRules,
          undefined,
          undefined,
          input.transferDate,
          Math.max(0, aggregateIncome),
          basicDeduction,
          taxBase,
          input.acquisitionDate,
          /**
           * 13·14번(취득시·양도시 기준시가)은 **겸용에 입력 경로 자체가 없다** —
           * `CompanionAcqPurchaseBlock`이 겸용에서는 그 위젯을 숨기고 3분할 구조로 대체한다.
           * 인자만 채워도 undefined라 no-op이므로 의도적으로 비운다(조특령 §97의5② 안분
           * 차단은 호출부 문제가 아니라 겸용 입력 축 부재 — 별건).
           */
          undefined,
          undefined,
          // 15번 — 시한 기준일. 이것 하나가 실제로 세액을 가른다 (CB-05).
          input.assetContractDate,
          undefined, // 미등기는 위에서 감면 목록을 비운다
          undefined, // 5B 파트별 판정 — 이 경로는 범위 밖
          { inherited: input.expropriationAcquisitionDate, section77: input.expropriationAcquisitionDate },
          input.nonHeirBequest, // 수유자 — §69 피상속인 경작기간 미합산 · §77 불성립 고지
          /**
           * §97의5 — 감면은 임대주택의 「임대기간 중 발생한 양도소득」에 한정된다. 합계 소득을 B로
           * 쓰면 상가분·비사업용토지분 세액까지 감면된다(계속 임대면 안분 비율 1이므로 산출세액 전액).
           * 주택분만 B로 넘겨 「소득세법」 §90① A × (B − C) ÷ D로 계산한다.
           */
          housingIncome,
          input.transferCause, // §77의2① 「시행자에게 양도」 요건의 대체값 (NBL2611-C11)
        )
      : { reductionAmount: 0, reductionType: undefined, reductionTypeApplied: undefined };

  // 조특법 §133 한도 — 단건 finalize·§155⑳ 경로와 **같은 헬퍼**를 쓴다(복사하면 갈린다).
  const cap = applyReductionStatutoryCap({
    reductionAmount: result.reductionAmount,
    reductionTypeApplied: result.reductionTypeApplied,
    transferYear: input.transferDate.getUTCFullYear(),
    priorUsage: input.priorReductionUsage ?? [],
  });
  const reductionAmount = Math.min(cap.cappedAmount, calculatedTax);

  // 농어촌특별세 — 세 경로 공용 판정표(농특세법 §5①1호 · 비과세는 시행령 §4 열거).
  const creditSurtax = resolveTaxCreditRuralSurtax({
    reductionTypeApplied: result.reductionTypeApplied,
    reductionAmount,
    isSelfCultivatedExpropriatedLand: input.isSelfCultivatedExpropriatedLand,
  });
  // 농특세 = 세액감면형(농특세법 §5①1호) + 주택분 차감형(§99·§99의3·§98의3~§98의8) 감면세액의 20%(NH-33 · US-13 — 단건 STEP 7.5와 같은 leaf)
  const surtax = { ...creditSurtax, surtax: creditSurtax.surtax + (deduction?.ruralSurtax ?? 0) };

  // 가산세 — base(결정세액·미납세액)는 **여기서 주입**한다(호출부가 미리 알 수 없는 값이다).
  const determinedTax = Math.max(0, calculatedTax - reductionAmount);
  const penalty =
    input.filingPenaltyDetails || input.delayedPaymentDetails
      ? calculateTransferTaxPenalty({
          filing: input.filingPenaltyDetails
            ? { ...input.filingPenaltyDetails, determinedTax, reductionAmount }
            : undefined,
          delayedPayment: input.delayedPaymentDetails
            ? {
                ...input.delayedPaymentDetails,
                unpaidTax: resolveUnpaidTax(input.delayedPaymentDetails, determinedTax),
              }
            : undefined,
        })
      : undefined;
  // NH-38 — 농특세 미납분 납부지연가산세(국세기본법 §2 1호 차목·§47의4①)
  const ruralSurtaxDelayedPenalty = computeRuralSurtaxDelayedPenalty(input.delayedPaymentDetails, surtax.surtax);
  input.warnings?.push(...transferPenaltyNotices({ penaltyDetail: penalty, ruralSurtaxDelayedPenalty }));
  // US-29 — 지방소득세 가산세(지방세기본법 §53~§55)
  const localIncomePenalty = computeLocalIncomePenalty(input.filingPenaltyDetails, penalty, {
    delayed: input.delayedPaymentDetails,
    own: {
      determinedTax,
      basisDelta: resolveLocalIncomeTax({
        localBasisTax, determinedTax, reductionAmount,
        localReducible: localReducibleAmount(input.transferDate, [{ type: result.reductionTypeApplied, amount: reductionAmount }], reductionAmount),
      }).basisDelta,
    },
  });

  return {
    reductionAmount,
    ...(result.reductionType ? { reductionType: result.reductionType } : {}),
    reductionTypeApplied: result.reductionTypeApplied,
    reducibleIncome: result.reducibleIncome,
    aggregateReductionRate: result.aggregateReductionRate,
    reductionDetails: {
      publicExpropriationDetail: result.publicExpropriationDetail,
      gbDesignatedLandDetail: result.gbDesignatedLandDetail,
      replacementLandDetail: result.replacementLandDetail,
      selfFarmingReductionDetail: result.selfFarmingReductionDetail,
      rental97TaxDetail: result.rental97TaxDetail,
      newHousingReductionDetail: result.newHousingReductionDetail,
      new99Detail: deduction?.details.new99Detail,
      new993Detail: deduction?.details.new993Detail,
      // US-13 — §98 시리즈 주택분 차감 상세
      unsold983Detail: deduction?.details.unsold983Detail,
      unsold985Detail: deduction?.details.unsold985Detail,
      unsold986Detail: deduction?.details.unsold986Detail,
      unsold987Detail: deduction?.details.unsold987Detail,
      unsold988Detail: deduction?.details.unsold988Detail,
    },
    ruralSurtax: surtax.surtax,
    penaltyTax: penalty?.totalPenalty ?? 0,
    // 🔴 G-43: 산출근거 echo — 세액은 penaltyTax가 정본이고 여기서 다시 더하지 않는다.
    ...(penalty ? { penaltyDetail: penalty } : {}),
    ...(ruralSurtaxDelayedPenalty ? { ruralSurtaxDelayedPenalty } : {}),
    ...(localIncomePenalty ? { localIncomePenalty } : {}),
  };
}

/** 파트별 적용 호 echo — 있을 때만 싣는다(신고서 ③ 표시 전용). */
function withPartRateClauses(c: ReturnType<typeof mixedPartRateClauses>) {
  return c ? { partRateClauses: c } : {};
}
