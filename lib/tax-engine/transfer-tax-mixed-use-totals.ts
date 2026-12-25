/**
 * 겸용주택 비사업용토지 부분 + 합산 세액 조립 헬퍼.
 * transfer-tax-mixed-use-helpers.ts에서 분리 (800줄 정책).
 */

import { mixedLongResidenceExcess } from "./transfer-tax-mixed-use-long-residence";
import { applyRate, calculateProgressiveTax } from "./tax-utils";
import { applyFairMarketRatio } from "./tax-utils";
import type { SurchargeRateClause } from "./transfer-tax-rate-clause";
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
import type { IncomeDeductionResolution } from "./transfer-reductions/income-deduction-router";
import {
  applyIncomeDeductionSurtax,
  pickIncomeDeductionDetails,
  selectActiveIncomeDeduction,
  type IncomeDeductionDetails,
} from "./transfer-tax-income-deduction-details";
import { applyHousingIncomeDeduction } from "./transfer-tax-mixed-use-income-deduction";
import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "./transfer-tax-mixed-use-reduction-surcharge";
import { LTHD_SPECIAL_REDUCTION_IDS } from "./transfer-reductions/unsold-hybrid-p3";
import { REDUCTION_METADATA } from "./transfer-reductions/metadata";
import type { TransferReductionId } from "./transfer-reductions/types";
import type { TransferReduction, TransferTaxInput } from "./types/transfer.types";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { TransferReductionDetailSource } from "./types/transfer-result.types";
import { compareWithClause1 } from "./transfer-tax-rate-calc";
import { offsetLossesCore } from "./loss-offset-core";
import { calcLongTermRate, type ExcessLandResult } from "./transfer-tax-mixed-use-helpers";
import type {
  MixedUseHousingPart,
  MixedUseNonBusinessLandPart,
  MixedUseTotalTax,
} from "./types/transfer-mixed-use.types";
import type { TaxBracket } from "./types";
import { LOCAL_NON_BUSINESS_ADDON_RATE } from "./data/local-surcharge-rate-history";
import { localIncomeTaxDetailEcho, resolveLocalIncomeTax } from "./transfer-local-income-tax";
import { MIXED_NBL_ADDITIONAL_RATE, type MixedNblRate } from "./transfer-tax-mixed-use-nbl-rate";

/** 비사업용토지 부분 조립 */
export function buildNonBusinessPart(
  housingPart: MixedUseHousingPart,
  excessResult: ExcessLandResult,
  landHoldingYears: number,
  /** §95② 미등기양도자산 장기보유특별공제 배제. */
  isUnregistered = false,
  opts: {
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
  } = {},
): MixedUseNonBusinessLandPart | null {
  if (excessResult.excessArea <= 0 && !opts.commercialSite) return null;

  const additionalTransferredGain = opts.additionalTransferredGain ?? 0;
  const rate = opts.rate ?? { additionalRate: MIXED_NBL_ADDITIONAL_RATE };
  const transferredGain = housingPart.nonBusinessTransferredGain + additionalTransferredGain;
  const deductionRate = calcLongTermRate(landHoldingYears, 0, false, isUnregistered);
  const longTermDeductionAmount = applyFairMarketRatio(Math.max(transferredGain, 0), deductionRate);

  return {
    excessArea: excessResult.excessArea,
    appliedMultiplier: excessResult.multiplier,
    transferGain: transferredGain,
    longTermDeductionRate: deductionRate,
    longTermDeductionAmount,
    incomeAmount: transferredGain - longTermDeductionAmount,
    additionalRate: rate.additionalRate,
    ...(rate.surchargeExcludedBy ? { surchargeExcludedBy: rate.surchargeExcludedBy } : {}),
    ...(rate.deemedBusiness ? { deemedBusiness: rate.deemedBusiness } : {}),
    ...(opts.excessBasis ? { excessBasis: opts.excessBasis } : {}),
    ...(opts.commercialSite ? { commercialSite: opts.commercialSite } : {}),
    ...(opts.excessBasis?.wholeBuildingDeemedHouse || opts.excessBasis?.basis === "unit_gu_106_2" ? { commercialLandTransferredGain: additionalTransferredGain } : {}),
  };
}

/**
 * 단기보유 세율 (「소득세법」 제104조 제1항 제2·3호).
 * 3호(1년 미만) 50% — **주택**(이에 딸린 토지 포함)은 70%.
 * 2호(1~2년)   40% — 주택은 60%.
 * 2년 이상이면 null(§55① 누진).
 */
function shortTermRate(holdingYears: number, isHousing: boolean): number | null {
  if (holdingYears < 1) return isHousing ? 0.7 : 0.5;
  if (holdingYears < 2) return isHousing ? 0.6 : 0.4;
  return null;
}

/**
 * §104⑤ 비교과세용 파트 — 겸용주택의 주택분·상가토지분·상가건물분.
 * 세율 기산 연수는 caller가 산정해 넣는다(재도출 금지).
 */
export interface MixedUseRatePart {
  /**
   * `non_business_land` = 주택 부수토지 배율 초과분(「소득세법」 §104의3①5호).
   * §104⑤ 본문 **후단**이 "한 필지의 토지가 §104의3에 따른 비사업용 토지와 그 외의 토지로
   * 구분되는 경우에는 **각각을 별개의 자산으로 보아** 양도소득 산출세액을 계산한다"고 정한다
   * (2018.1.1. 이후 양도분 — 대법원 2014.10.30. 2012두15371 취지 반영).
   */
  kind: "housing" | "commercial_land" | "commercial_building" | "non_business_land";
  income: number;
  holdingYears: number;
  /**
   * 「소득세법」 제104조 제7항 다주택 중과 가산율(0.20 = 1·2호 / 0.30 = 3·4호).
   * **주택분 전용** — 대상이 「주택(이에 딸린 토지를 포함한다)」이라 상가 파트에는 붙지 않는다.
   * 미적용(비조정·유예·2008위기취득·2018-04-01 이전 양도) 시 undefined.
   */
  surchargeAddon?: number;
  /** 위 가산율에 대응하는 지방 가산율(「지방세법」 §103의3 · 국세 눈금). 없으면 `surchargeAddon`과 같다 */
  localSurchargeAddon?: number;
  /** §104⑦ 중과 호(주택 수로 정해진 `104-7-1`·`104-7-3`) — 주택분 전용 · 신고서 ③ 표시 전용(세액 계산에 쓰지 않는다) */
  surchargeClause?: SurchargeRateClause;
  /** 주택분 가산율이 §104⑧ 완화 값인가 — 신고서 ③을 비우고, 비사업용 토지와 가산율이 같아도 통산 키를 가른다 */
  surchargeRelief?: boolean;
}

/**
 * 파트의 「같은 세율」 판정 키(영 §167의2①1호) — 일반 합산 엔진(`loss-offset-rate-key.ts` `lossOffsetRateKey`)과 같은 규약:
 * 파트 **단독** 통산 전 소득에 §104①·⑦ 후단 비교를 해 **실제 적용되는** 세율로 묶는다(누진 표는 `prog:가산율`, 단일세율은 `rate:세율`).
 * 종전(PR-2)에는 보유기간의 단기세율 구간으로 정적 키를 만들어, 누진이 이긴 1~2년 파트를 40% 그룹에 남겼다(계획서 p3 §9.2).
 * 동률 처리도 `calcTax`와 같다 — 일반 단기는 누진이 더 클 때만, 비사업용 토지는 단기세율이 더 클 때만, 주택 중과는 중과가 더 클 때만 바뀐다
 * (차손 파트는 소득 0으로 판정 — 일반 엔진의 `calcTax(0)`).
 */
function mixedPartRateKey(p: MixedUseRatePart, brackets: TaxBracket[]): string {
  const base = Math.max(0, p.income);
  const st = shortTermRate(p.holdingYears, p.kind === "housing");
  const addon = p.surchargeAddon ?? 0;
  const progressive = calculateProgressiveTax(base, brackets);
  // §104⑧ 완화 주택은 2027년 3주택 +10%p처럼 비사업용 토지와 가산율이 같을 수 있다 — 호가 다르면 표도 다르다(`loss-offset-rate-key.ts` 규약 1).
  const progKey = p.surchargeRelief ? `prog:${addon}:relief` : `prog:${addon}`;
  if (addon > 0) {
    const surcharged = progressive + applyRate(base, addon);
    if (st === null) return progKey;
    const shortTax = applyRate(base, st);
    const shortWins = p.kind === "non_business_land" ? shortTax > surcharged : !(surcharged > shortTax);
    return shortWins ? `rate:${st}` : progKey;
  }
  if (st === null) return "prog:0";
  return progressive > applyRate(base, st) ? "prog:0" : `rate:${st}`;
}

/**
 * 겸용 파트 차손 통산 — 세목 공용 코어(`offsetLossesCore`)에 파트를 넘긴다(키는 `mixedPartRateKey`). 차손 파트의 통산 후 소득은 0이다.
 */
function offsetMixedPartLosses(parts: MixedUseRatePart[], brackets: TaxBracket[]): {
  parts: MixedUseRatePart[];
  rows: { from: MixedUseRatePart["kind"]; to: MixedUseRatePart["kind"]; amount: number; scope: "same_group" | "other_group" }[];
} {
  const out = offsetLossesCore(parts.map((p) => ({ income: p.income, rateKey: mixedPartRateKey(p, brackets) })));
  return {
    parts: parts.map((p, i) => ({ ...p, income: out.incomeAfterOffset[i] })),
    rows: out.rows.map((r) => ({ from: parts[r.from].kind, to: parts[r.to].kind, amount: r.amount, scope: r.scope })),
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
  incomeDeduction?: IncomeDeductionResolution,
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
    housingIncome = sumOf(["housing"]);
    commercialIncome = sumOf(["commercial_land", "commercial_building"]);
    nonBizIncome = sumOf(["non_business_land"]);
  }
  // NH-33 — §99·§99의3 차감: 통산 뒤 주택분에서 뺀다(`reducibleShiftOf` 안분 포함). 감면 전 산출세액은 아래에서 같은 함수로 다시 구한다.
  const deduction = incomeDeduction?.appliedId
    ? applyHousingIncomeDeduction({
        reducible: incomeDeduction.reducible,
        housingBeforeOffset: inputs.housingIncome,
        housingAfterOffset: housingIncome,
        rateParts,
      })
    : undefined;
  if (deduction && deduction.applied > 0) {
    housingIncome = deduction.housingIncome;
    rateParts = deduction.rateParts;
  }
  // §103① 단서 초과분 — 주택분에서 먼저 떼어 낸 뒤 나머지(일반 공제 · 세율 비교)를 종전대로 한다. 일반 공제는 주택이 아닌 부분에서 먼저 빠진 것으로 본다.
  const { longResidenceBasic, excludedLandIncome } = mixedLongResidenceExcess(isUnregistered ? undefined : longResidence, { rawHousingIncome: inputs.housingIncome, housingIncome, otherIncome: commercialIncome + nonBizIncome, basicDeduction: BASIC_DEDUCTION });
  if (longResidenceBasic > 0) {
    let left = longResidenceBasic;
    rateParts = rateParts?.map((p) => {
      const take = p.kind === "housing" ? Math.min(left, Math.max(0, p.income)) : 0;
      left -= take;
      return take > 0 ? { ...p, income: p.income - take } : p;
    });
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
  const clause2 = (() => {
    if (!rateParts || rateParts.length === 0 || taxBase <= 0) return null;
    const rates = rateParts.map((p) => shortTermRate(p.holdingYears, p.kind === "housing"));
    const addonOf = (i: number) => rateParts[i].surchargeAddon ?? 0;
    // 전 파트가 2년 이상이고 중과도 없으면 §55① 누진 하나뿐 — 1호와 같아지므로 진입 의미가 없다.
    if (rates.every((r) => r === null) && rateParts.every((_, i) => addonOf(i) === 0)) return null;

    // 기본공제의 기준(기본) 순서 — 세율이 가장 높은 파트부터 전액 귀속(§103② 취지). 최종 순서는 아래에서 후보를 모두 평가해 정한다.
    // 누진 파트의 한계세율은 최고 45%이고, 중과 파트는 거기에 가산율이 더해진다.
    const TOP = brackets[brackets.length - 1].rate;
    const effRate = (i: number) =>
      addonOf(i) > 0 ? Math.max(TOP + addonOf(i), rates[i] ?? 0) : rates[i] ?? TOP;
    // 🔑 어느 파트부터 공제하느냐는 신고 전체 세액을 바꾼다 — 법문(§103②)은 «먼저 양도한 자산»만 정하고 같은 날 한 물건의 파트 사이는 침묵한다.
    //   같은 날 양도 순서는 「납세자에게 유리하다고 판단되는 양도자산의 양도소득금액에서부터」(재일46014-1685)이므로 합산 엔진(`transfer-tax-aggregate-once.ts`)과
    //   같이 **후보 순서마다 2호 세액을 구해 가장 작은 순서**를 고른다(계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` Q-M2 (a)).
    //   기준 순서(`TOP+가산율` 큰 파트부터)를 먼저 평가하고 **엄격히 작을 때만** 바꾼다 — 같으면 종전 값·종전 echo 그대로다.
    const defaultOrder = rateParts.map((_, i) => i).sort((a, b) => effRate(b) - effRate(a));
    const evaluate = (order: number[]) => {
    let remaining = Math.min(BASIC_DEDUCTION, aggregateIncome);
    const bases = new Array<number>(rateParts.length).fill(0);
    for (const i of order) {
      const used = Math.min(remaining, rateParts[i].income);
      bases[i] = Math.max(0, rateParts[i].income - used);
      remaining -= used;
    }

    // 2호 — 「자산별」의 「자산」은 **§104 각 호별로 합산한 자산**이다(기획재정부 재산세제과-536 2018.6.19. · 국세청
    //   기준-2018-법령해석재산-0098 — 같은 호 합산은 본문이고 조건이 없다). 일반 합산 엔진의 호 버킷(`clauseBucketKey`)과 같은 단위로 묶는다:
    //   · 누진 호(§104①1호)만 해당하는 파트 → 과세표준 합산 1회.
    //   · 같은 단기세율 호(1호 + 2·3호 같은 세율 — 예: 1~2년 상가 토지 · 건물 40%) → 과세표준을 **합산한 뒤** §104① 후단(누진과 큰 것).
    //     합산된 자산이 둘 이상의 호에 해당하면 합산액에 호별 세율을 적용해 큰 것을 취하는 것이 §104⑤2호 단서다
    //     (2019.1.1. 이후 양도분 — 겸용 경로는 2022.1.1. 이후 양도만 계산한다. 교재 사례2 · D-11/P9 — 「별도로 비교하는 것이 아니라 합산한 금액에 대해」).
    //   · 중과(§104⑦) · 비사업용(§104①8호) 파트는 호가 달라 단독이다(겸용에 각 하나뿐).
    //
    //   🔁 2026-08-13 F20 구현은 단기 파트를 파트마다 후단 비교했다(「버킷 합계에 MAX를 씌우면 과다과세」) — 위 예규와 어긋나
    //      리뷰 F20이 지적한 과소(주택 10억 · 상가 토지 12억 · 상가 건물 8억 · 1.5년: 34,060,000)가 그대로 남았다. 계획서 p3 §9.1 Q-R1(2026-10-20 사용자 결정).
    //   ⚠️ 규칙을 손으로 다시 쓰지 않는다 — 후단 비교는 단건 정본 `compareWithClause1`에 위임한다.
    let progressiveBase = 0;
    let sum = 0;
    // 지방 가산율로 구한 합이 국세 합보다 얼마나 큰지 — 가산이 붙는 파트에서만 갈린다.
    let localExcess = 0;
    // R-c02-04 — 표시 전용 echo(항별 세율·세액). 아래 합산과 같은 값만 싣는다(산식 불변).
    const terms: NonNullable<MixedUseTotalTax["clause2Terms"]> = [];
    const progressiveKinds: MixedUseRatePart["kind"][] = [];
    const clauseOf = (i: number) => (rateParts[i].holdingYears < 1 ? "104-1-3" : "104-1-2") as "104-1-3" | "104-1-2";
    const shortTermBuckets = new Map<number, { base: number; kind: MixedUseRatePart["kind"]; kinds: MixedUseRatePart["kind"][]; clause: "104-1-2" | "104-1-3" }>();
    rateParts.forEach((part, i) => {
      const addon = addonOf(i);
      if (addon > 0) {
        // §104⑦ 본문 — §55① 누진세율 + 가산율.
        // 가산율 ≥ 0이라 항상 §104①1호(누진) 이상 → 후단에서 1호가 이길 수 없다(비교 생략).
        const surcharged = calculateProgressiveTax(bases[i], brackets) + applyRate(bases[i], addon);
        const st = rates[i];
        // §104⑦ **후단** — 보유 2년 미만이면 §104①2·3호 세액과 MAX
        const partTax = st === null ? surcharged : Math.max(surcharged, applyRate(bases[i], st));
        sum += partTax;
        const localSurcharged = surcharged - applyRate(bases[i], addon) + applyRate(bases[i], part.localSurchargeAddon ?? addon);
        localExcess += (st === null ? localSurcharged : Math.max(localSurcharged, applyRate(bases[i], st))) - partTax;
        terms.push({
          kinds: [part.kind], taxBase: bases[i], tax: partTax, addon,
          applied: st !== null && partTax > surcharged ? "short_term" : "surcharge",
          ...(st !== null ? { shortTermRate: st, shortTermClause: clauseOf(i) } : {}),
        });
        return;
      }
      const r = rates[i];
      if (r === null) {
        progressiveBase += bases[i]; // 누진 호(§104①1호)는 과세표준 합산 후 1회
        progressiveKinds.push(part.kind);
        return;
      }
      const bucket = shortTermBuckets.get(r);
      if (bucket) {
        bucket.base += bases[i];
        bucket.kinds.push(part.kind);
      } else shortTermBuckets.set(r, { base: bases[i], kind: part.kind, kinds: [part.kind], clause: clauseOf(i) });
    });
    for (const [r, { base, kind, kinds, clause }] of shortTermBuckets) {
      const shortTermTax = applyRate(base, r);
      const clause1 = compareWithClause1(base, brackets, shortTermTax, undefined, `${kind} 단기세율 ${(r * 100).toFixed(0)}%`);
      sum += clause1 ? clause1.calculatedTax : shortTermTax;
      terms.push({
        kinds, taxBase: base, tax: clause1 ? clause1.calculatedTax : shortTermTax,
        applied: clause1 ? "progressive" : "short_term", shortTermRate: r, shortTermClause: clause,
      });
    }
    if (progressiveBase > 0) {
      const progressiveTax = calculateProgressiveTax(progressiveBase, brackets);
      sum += progressiveTax;
      terms.push({ kinds: progressiveKinds, taxBase: progressiveBase, tax: progressiveTax, applied: "progressive" });
    }
    return { tax: sum, localTax: sum + localExcess, maxRate: Math.max(...rateParts.map((_, i) => effRate(i))), terms };
    };
    let best = evaluate(defaultOrder);
    for (const order of permutationsOf(rateParts.length)) {
      if (order.every((v, k) => v === defaultOrder[k])) continue;
      const candidate = evaluate(order);
      if (candidate.tax < best.tax) best = candidate;
    }
    return best;
  })();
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
  // §104⑦ 표시용 가산율 — **주택 파트 전용**이다. 비사토 파트도 `surchargeAddon`(0.10)을
  // 갖지만 그것은 §104①8호로 근거 조문이 달라, 섞으면 결과 카드가 「다주택 중과 10%p」로
  // 오표시한다.
  const housingSurchargeAddon = rateParts?.find(
    (p) => p.kind === "housing" && (p.surchargeAddon ?? 0) > 0,
  )?.surchargeAddon;
  // §104①10호 70% 단일세율 — 보유기간·비사업용 여부와 무관한 **최우선** 분기다.
  const unregisteredTax = isUnregistered ? applyRate(taxBase, 0.7) : null;
  const usesClause2 = unregisteredTax === null && clause2 !== null && clause2.tax > clause1;
  const transferTax = unregisteredTax ?? (usesClause2 ? clause2.tax : clause1);

  // 지방 기준 산출세액(국세 눈금) — 지방세법 §103의3⑥의 비교는 지방 세액끼리 한다. 기본공제를 뺀 순서는 국세가 고른 것을 그대로 쓴다.
  const localClause1 =
    taxByBasicRate + (nonBizInRateParts || nonBizAdditionalRate === 0 ? 0 : applyRate(nonBizSurchargeBase, LOCAL_NON_BUSINESS_ADDON_RATE));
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
  const local = resolveLocalIncomeTax({ localBasisTax, determinedTax, reductionAmount: post.reductionAmount });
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
  /**
   * **LTHD 계열 특례 고지** (CB-02·D5-05) — 감면 효과는 3종인데 위 이분법은 2종만 가른다.
   *
   * §97의3①(임대기간분 70%)·§97의4①(표1 가산)·§98의2①1호(표2)는 **감면세액이 아니라
   * 장기보유특별공제율 자체**를 바꾸는 조문이라 `calcReductions`에서 계산되지 않는다.
   * 세액 반영은 **아직 하지 않는다** — 겸용주택 장특공을 주택분·상가분·비사업용토지분으로 나눌 때
   * 특례 공제율을 어느 부분에 적용할지 정한 명문이 없다(아래 경고문 참조).
   * 그때까지 「선택은 되는데 계산엔 없다」는 침묵만은 없앤다.
   */
  const lthdSpecial = all.filter((r) => LTHD_SPECIAL_REDUCTION_IDS.includes(r.type));
  if (lthdSpecial.length > 0 && input.warnings) {
    input.warnings.push(
      `선택하신 감면 ${lthdSpecial.length}건(장기보유특별공제 특례 — 조특법 §97의3①·§97의4①·§98의2①1호)은 ` +
        "이 계산에 반영되지 않았습니다. 겸용주택은 장기보유특별공제를 주택분·상가분·비사업용토지분으로 " +
        "나누어 산정하는데, 특례 공제율을 어느 부분에 어떻게 적용할지 정한 명문 규정이 없습니다.",
    );
  }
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
          input.expropriationAcquisitionDate,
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
    own: { determinedTax, basisDelta: resolveLocalIncomeTax({ localBasisTax, determinedTax, reductionAmount }).basisDelta },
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

/** 0..n-1의 모든 순열(n ≤ 4 — 겸용 파트는 주택·상가 토지·상가 건물·배율 초과분뿐이다). */
function permutationsOf(n: number): number[][] {
  if (n <= 1) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  const rec = (head: number[], rest: number[]) => {
    if (rest.length === 0) {
      out.push(head);
      return;
    }
    rest.forEach((v, k) => rec([...head, v], [...rest.slice(0, k), ...rest.slice(k + 1)]));
  };
  rec([], Array.from({ length: n }, (_, i) => i));
  return out;
}
