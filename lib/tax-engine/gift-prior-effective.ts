/**
 * 증여세 §58 가산재산 산출세액 ⑭·⑤_prior 보정 — 사망 안분 / R-6 drop-out(겹쳐 쌓이지 않는 합산 = 재산세과-602) / §58① 단서(만료).
 * `gift-prior-aggregation.ts`에서 분리(파일 크기 정책, 2026-12-22) — 그쪽이 같은 이름으로 다시 내보낸다.
 */
import { safeMultiplyThenDivide } from "./tax-utils";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import type { RoundNetTax } from "./gift-prior-round-rules";

// ============================================================
// 가산재산 산출세액·과표 보정 — 사망 안분 / R-6 drop-out 배타 분기
// ============================================================

/**
 * §58 ⑭ 가산재산 산출세액·⑤_prior 가산재산 과표를 이번 합산에 실제로 들어간 몫으로 바꾼다.
 *   ① 증여자 사망 합산제외(서일46014-11750): ⑭ = 직전회차 ⑦ × 생존(모)분/(부+모) gross 가액 (곱셈 안분).
 *      ⑤_prior = min(과세표준, (과세표준 + 금번 §54) × 가산재산/(가산재산 + 금번 순 과세가액)).
 *      금번 §54 재해손실공제는 금번 증여재산에만 귀속시켜 안분 base에서 뺀다(사용자 결정 2026-12-19 —
 *      §58②·§55①4호·§54 문언 근거, 해석례 없음·확인 필요 안내). §54가 0이면 종전 산식과 같다.
 *      감정평가수수료(금번 재산 공제)는 종전대로 안분 base에 남아 있다(범위 밖 — 확인 필요).
 *   ② R-6 drop-out(대법원 97누13146 · 재산세과-421 — 원문 대조 2026-12-22): ⑭ = 직전회차 ⑦ − 금번 cutoff 탈락분 ⑦ (뺄셈 marginal).
 *      탈락 회차 ⑦에 직전 회차가 합산하지 않은 더 이른 증여가 들어 있으면(겹쳐 쌓이지 않는 합산) ⑭ = Σ(합산 회차 ⑦ − 그 회차
 *      납부세액공제)(재산세과-602) — `aggregatePriorGiftsForGift`가 marginalPriorComputedTax에 넣는다.
 *      뺄셈의 전제(탈락분 ⑦이 직전회차 ⑦ 안에 그대로 있음)가 깨지면 `dropoutNeedsDirectInput` → ⑧·⑫ 차단.
 *      ⑤_prior = min(과세표준, max(0, 직전 회차 ⑤ − max(0, 탈락 행 가액 합 − 직전 회차 공제))) (`dropoutPriorAddedTaxBase`).
 *      사망 안분 회차가 앞 증여를 합산하지 않았으면(②′) 그 앞 회차 순세액을 안분액에 더한다.
 *   ①②는 배타 — 사망 prior는 §47② matched에서 이미 제외돼 cutoff와 중복 평가 불요(C3).
 *
 * ② ⑤_prior 근거 — 상증법 §58② 「가산한 증여재산의 과세표준」(사용자 결정 K1 2026-12-11, 해석례 원문 KoreanLaw MCP 대조):
 *   - 법규과-2208(2026.8.25.) 회신: 「…일부(3차 + 4차)만 합산과세 대상이 되는 경우 … “가산한 증여재산의 과세표준”은
 *     가산한 증여재산가액(3차 및 4차 증여재산가액의 합계액)에 적용된 증여재산공제액을 뺀 금액(을설)으로 계산하는 것입니다.」
 *     「적용된 증여재산공제액」은 직전 회차 신고 공제를 상증령 §46①1호(회신 관련 법령 — 「최초의 증여세과세가액에서부터
 *     순차로 공제」)대로 탈락 행부터 배분한 뒤 가산 행에 남은 몫이다. 공제를 받지 못한 가산 행은 가액 그대로.
 *   - 재산세과-449(2012.12.12.) 요지 「…그 증여재산에 대하여 증여재산공제가 적용된 경우에 “가산한 증여재산의 과세표준”은
 *     가산한 증여재산가액에서 그 적용된 증여재산공제액을 뺀 금액으로 계산함」 — 사실관계 합계 383,064천원과 일치.
 *     상속증여세과-776(2023.12.28.)도 449 참조 회신 — 597,600,000원과 일치.
 *   - 서일46014-10913(2003.7.11.)·재산세과-421(2012.11.22.)·상속증여세과-366(2014.9.24.)은 공제를 받지 못한 가산 행에
 *     금번 공제를 가액 비율로 안분했다(교재 사례4 PDF 92,264천원도 같은 방식) — 이번 산식과 값이 다르다(2208 을설로 대체).
 *   직전 회차 공제(`dropoutPriorRoundDeduction`)가 음수면 ⑧·⑫가 막는다(자동 안분 fallback 금지).
 * ②′ 가장 최근 회차가 §47② 1천만원 미달로 앞 회차를 합산하지 않음(gift-prior-separate-rounds.ts): ⑭ = 직전회차 ⑦ + Σ(앞 회차 ⑦ −
 *    그 회차 납부세액공제), ⑤_prior = min(과세표준, 직전 회차 ⑤ + 앞 회차 과세표준). 탈락 회차가 더 이른 회차를 합산하지 않았으면
 *    ②의 뺄셈에 그 몫도 넣는다(`marginalPriorComputedTax`).
 * §57⑩(2016.2.5. 전 세대생략 할증 한도)도 이 ⑤_prior를 분자로 쓴다.
 * ③ §58① 단서(가장 최근 합산 회차가 부과제척기간 만료): ⑭ = 만료 안 된 가장 최근 회차 ⑦(`timeBarredCreditComputedTax`, 없으면 0).
 *    ⑤_prior는 ①②의 보정을 그대로 받는다(§58② 분자·§57⑩ 분자 불변). 대신 쓰는 회차에 ①② 몫이 있으면 ⑧·⑫가 막는다.
 * 메인 경로와 조특법 특례 2-스트림의 일반 스트림이 같이 쓴다. 해당 없으면 입력을 그대로 돌려준다.
 */
export function resolveEffectivePriorAggregation(
  priorAggregation: PriorAggregationResult,
  taxBase: number,
  netCurrentValue: number,
  /** 금번 스트림 §54 재해손실공제 적용액(스트림 잔액 상한 뒤) — 사망 안분 분기에서만 쓴다 */
  disasterLossApplied = 0,
): PriorAggregationResult {
  // §58① 단서 — 가장 최근 합산 회차가 만료면 공제 ⑦만 바꾼다(⑤_prior는 ①② 보정 그대로). 대신 쓰는 회차 ⑦에 이번 합산 밖
  //   회차 몫이 있으면 ⑧·⑫ `giftPriorTimeBarredIssue`가 막는다(그 몫을 따로 정할 근거가 없다 — `timeBarredSubstituteNeedsMarginal`)
  const resolved = resolveMarginalPriorAggregation(priorAggregation, taxBase, netCurrentValue, disasterLossApplied);
  return priorAggregation.timeBarredCreditComputedTax !== undefined
    ? { ...resolved, totalComputedTax: priorAggregation.timeBarredCreditComputedTax }
    : resolved;
}

/**
 * ①② 사망 안분·R-6 drop-out 보정(⑭·⑤_prior) — `resolveEffectivePriorAggregation`의 본체.
 * ③ §58① 단서(만료) 대체 전 값이라 조특법 §71 ㉠(가산재산 산출세액 — 공제가 아님)도 이 값을 쓴다(gift-tax.ts STEP 7.5).
 */
export function resolveMarginalPriorAggregation(
  priorAggregation: PriorAggregationResult,
  taxBase: number,
  netCurrentValue: number,
  disasterLossApplied: number,
): PriorAggregationResult {
  if (!priorAggregation.priorRoundHadDeceasedExclusion && !priorAggregation.priorRoundHadDropout) {
    const added = priorAggregation.separateRounds?.added;
    if (!added) return priorAggregation;
    return {
      ...priorAggregation,
      totalComputedTax: priorAggregation.marginalPriorComputedTax,
      priorAddedTaxBase: Math.min(taxBase, priorAggregation.priorAddedTaxBase + added.taxBase),
    };
  }
  const denominator = priorAggregation.totalAmount + netCurrentValue;
  const priorAddedTaxBase =
    priorAggregation.dropoutPriorAddedTaxBase !== undefined
      ? Math.min(taxBase, Math.max(0, priorAggregation.dropoutPriorAddedTaxBase))
      : denominator > 0
        ? Math.min(
            taxBase,
            safeMultiplyThenDivide(taxBase + disasterLossApplied, priorAggregation.totalAmount, denominator),
          )
        : 0;
  return {
    ...priorAggregation,
    totalComputedTax: priorAggregation.priorRoundHadDeceasedExclusion
      ? priorAggregation.deceasedMarginalComputedTax
      : priorAggregation.marginalPriorComputedTax,
    priorAddedTaxBase,
  };
}

/**
 * 결과 priorGiftCreditDetail의 보정 echo — 메인(gift-tax.ts)·2-스트림 일반 스트림(gift-tax-two-stream.ts) 공용.
 *   사망 안분(서일46014-11750) 분자·분모 · §58① 단서 만료 회차 · 겹쳐 쌓이지 않는 합산 회차별 내역(재산세과-602 —
 *   만료 대체가 ⑭를 바꿨으면 싣지 않는다).
 */
export function priorGiftCreditEcho(priorAggregation: PriorAggregationResult): {
  deceasedExclusion?: true;
  deceasedMarginalNumerator?: number;
  deceasedMarginalDenominator?: number;
  deceasedMarginalBaseTax?: number;
  deceasedSeparate?: { proratedTax: number; rounds: RoundNetTax[] };
  timeBarredLatestRoundDate?: string;
  roundNetTaxes?: RoundNetTax[];
  roundNetTaxesBelowThreshold?: true;
} {
  const deceased = priorAggregation.priorRoundHadDeceasedExclusion;
  // 가장 최근 회차가 만료라 앞 회차 ⑦로 대신하면 「회차 ⑦ × 비율」 등식이 성립하지 않는다
  const prorated = deceased && priorAggregation.timeBarredLatestRoundDate === undefined;
  // 사망 안분 + 합산하지 않은 앞 회차: 회차별 합계 산식은 가장 최근 회차 ⑦ 전액이라 맞지 않아, 안분액과 앞 회차를 나눠 싣는다
  const separate = priorAggregation.separateRounds;
  const deceasedSeparate =
    prorated && separate?.creditRounds
      ? {
          proratedTax: priorAggregation.deceasedMarginalComputedTax - separate.added.netTax,
          rounds: separate.creditRounds.slice(0, -1),
        }
      : undefined;
  return {
    deceasedExclusion: deceased || undefined,
    deceasedMarginalNumerator: deceased ? priorAggregation.deceasedSurvivingPriorAmount : undefined,
    deceasedMarginalDenominator: deceased ? priorAggregation.deceasedAggregationDenominator : undefined,
    deceasedMarginalBaseTax: prorated ? priorAggregation.totalComputedTax : undefined,
    ...(deceasedSeparate ? { deceasedSeparate } : {}),
    timeBarredLatestRoundDate: priorAggregation.timeBarredLatestRoundDate,
    ...(priorAggregation.nestedChainRoundNetTaxes && priorAggregation.timeBarredCreditComputedTax === undefined
      ? { roundNetTaxes: priorAggregation.nestedChainRoundNetTaxes }
      : separate?.creditRounds && !deceasedSeparate
        ? { roundNetTaxes: separate.creditRounds, roundNetTaxesBelowThreshold: true as const }
        : {}),
  };
}
