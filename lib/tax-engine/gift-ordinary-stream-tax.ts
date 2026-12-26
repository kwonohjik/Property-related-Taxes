/**
 * 증여세 일반 스트림 공용 조각 — 메인(`gift-tax.ts`)·특례 2-스트림의 일반분(`gift-tax-two-stream.ts`)이 함께 쓴다.
 *   · ordinaryTaxOnCurrentValue: 이번 증여가액만 바꿔 같은 신고의 산출세액을 다시 구한다(상증법 §45의5② 한도의 직접증여 가정 증여세)
 *   · buildPriorGiftCredit58: §58 기납부세액공제 결과 echo + 확인 필요 안내
 */

import { calcInheritanceGiftTax, calcGiftGenerationSkipSurchargeWithLimit } from "./inheritance-gift-common";
import { calcGiftDeductions } from "./deductions/gift-deductions";
import { priorGiftCreditEcho, resolveEffectivePriorAggregation } from "./gift-prior-aggregation";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import { giftPriorTaxCreditLimit } from "./inheritance-gift-credit-value-ratio";
import { giftTaxBaseMinimum } from "./gift-tax-helpers";
import type { DonorGroup, GiftTaxInput } from "./types/inheritance-gift.types";
import type { TaxBracket } from "./types";

export interface OrdinaryTaxContext {
  input: GiftTaxInput;
  brackets: TaxBracket[];
  donorGroup: DonorGroup;
  /** §47② 합산 결과 — 보정(`resolveEffectivePriorAggregation`) 전 */
  priorAggregation: PriorAggregationResult;
  undeductedPrior: number;
  priorMarriageBirth: Parameters<typeof calcGiftDeductions>[5];
  disasterLoss: number;
  appraisalFee: number;
  /** 증여재산가액 − 과세가액(인수 채무·비과세) — §57 40% 할증의 20억원 기준은 빼기 전 가액이다 */
  grossOverNet: number;
}

/**
 * 이번 증여 과세가액이 `currentValue`일 때의 산출세액(§56) + 세대생략 할증(§57).
 * 앞 증여·공제·세율·할증은 실제 신고와 같은 규칙이라, 실제 과세가액을 넣으면 실제 산출세액이 나온다.
 */
export function ordinaryTaxOnCurrentValue(c: OrdinaryTaxContext, currentValue: number): number {
  const { input, priorAggregation } = c;
  const aggregated = currentValue + priorAggregation.totalAmount;
  const { totalDeduction } = calcGiftDeductions(
    input.deductionInput,
    aggregated,
    input.giftDate,
    currentValue,
    c.undeductedPrior,
    c.priorMarriageBirth,
  );
  const rawTaxBase = Math.max(0, aggregated - totalDeduction - c.disasterLoss - c.appraisalFee);
  const taxBase = rawTaxBase < giftTaxBaseMinimum(input.giftDate) ? 0 : rawTaxBase;
  const computedTax = calcInheritanceGiftTax(taxBase, c.brackets);
  const { additionalSurcharge } = calcGiftGenerationSkipSurchargeWithLimit(
    computedTax,
    c.donorGroup,
    input.isMinorDonee,
    currentValue + c.grossOverNet,
    resolveEffectivePriorAggregation(priorAggregation, taxBase, currentValue, c.disasterLoss),
    taxBase,
    input.giftDate,
    input.isSubstituteGift,
  );
  return computedTax + additionalSurcharge;
}

const CAPPED_CREDIT_LIMIT_NOTICE =
  "앞 증여의 기납부세액공제 한도(상증법 §58②)를 특정법인 한도(§45의5②) 적용 후 산출세액으로 계산했습니다. 한도 적용 전 산출세액으로 계산하면 공제액이 달라지는데, 이 점을 다룬 해석례를 찾지 못했습니다 — 확인 필요.";

/** @param p.computedTax §45의5② 한도 후 산출세액 — 공제(`calcGiftTaxCredits`)가 쓰는 값과 같다. `uncappedComputedTax`는 한도 전 */
export function buildPriorGiftCredit58(p: {
  giftDate: string;
  computedTax: number;
  uncappedComputedTax: number;
  effectivePriorAggregation: PriorAggregationResult;
  priorAggregation: PriorAggregationResult;
  aggregatedTaxBase: number;
  aggregatedValue: number;
  priorPaidCredit: number;
}) {
  const { effectivePriorAggregation: prior, priorAggregation } = p;
  if (prior.totalComputedTax <= 0) return { detail: null, warnings: [] as string[] };
  // ⑮ 한도 — 공제(calcGiftTaxCredits)와 같은 헬퍼(2001.1.1. 전 증여분은 구 §58② 재산가액 비율)
  const limitOf = (computedTax: number) =>
    giftPriorTaxCreditLimit({
      giftDate: p.giftDate,
      computedTax,
      priorAddedTaxBase: prior.priorAddedTaxBase,
      aggregatedTaxBase: p.aggregatedTaxBase,
      priorAddedValue: priorAggregation.totalAmount,
      aggregatedValue: p.aggregatedValue,
    });
  const limit58 = limitOf(p.computedTax);
  const differs =
    Math.min(prior.totalComputedTax, limit58.limit) !==
    Math.min(prior.totalComputedTax, limitOf(p.uncappedComputedTax).limit);
  return {
    detail: {
      priorComputedTax: prior.totalComputedTax,
      priorAddedTaxBase: prior.priorAddedTaxBase,
      aggregatedTaxBase: p.aggregatedTaxBase,
      creditLimit: limit58.limit,
      ...(limit58.valueRatio
        ? { valueRatio: { priorAddedValue: priorAggregation.totalAmount, aggregatedValue: p.aggregatedValue } }
        : {}),
      priorPaidCredit: p.priorPaidCredit,
      // 사망 안분·§58① 단서·겹쳐 쌓이지 않는 합산 echo — 메인·2-스트림 공용(gift-prior-effective.ts)
      ...priorGiftCreditEcho(priorAggregation),
    },
    warnings: differs ? [CAPPED_CREDIT_LIMIT_NOTICE] : [],
  };
}
