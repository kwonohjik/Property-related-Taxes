/**
 * 구 상증법 §28②·§58② — 2001.1.1. 전 상속개시·증여분의 증여세액공제 한도 = 재산가액 비율 (요약·배부·증여세 공용).
 *
 * 법령(KoreanLaw MCP 2026-12-09 실독):
 *  · §28②(1997.1.1. MST 51688 · 1999.1.1. MST 51687 · 2000.7.1. MST 52168 — 세 본 글자 같음)
 *    전단 「…상속세산출세액에 상속재산(第13條의 規定에 의하여 相續財産에 加算하는 贈與財産을 포함한다. 이하 이 項에서
 *    같다)중 가산한 증여재산이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다.」
 *    후단 「…당해 상속인 또는 수유자 각자가 납부할 상속세액에 그 상속인 또는 수유자가 받았거나 받을 상속재산중
 *    가산한 증여재산이 차지하는 비율을 곱하여 계산한 금액을 한도로 각자가 납부할 상속세액에서 공제한다.」
 *  · §58②(같은 시기) 「증여세산출세액에 당해 증여재산의 가액과 제47조제2항의 규정에 의하여 가산한 증여재산의 가액의
 *    합계액에 대하여 가산한 증여재산가액이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다.」
 *  · 과세표준 비율은 법률 제6301호(2000.12.29. 공포·2001.1.1. 시행)부터. 그 부칙 제2조 「이 법은 이 법 시행후 최초로
 *    상속이 개시되거나 증여하는 것부터 적용한다.」(§28·§58 개별 적용례 없음) → 상속은 상속개시일, 증여는 증여일로 가른다.
 *
 * 「상속재산」의 금액 = 상속세 과세가액 상당액(사용자 결정 2026-12-09 — §74① 징수유예 분모와 같은 해석, 한도가 커지는 쪽).
 *   과세가액(taxableEstateValue)에는 §13 가산 증여재산이 이미 들어 있으므로 다시 더하지 않는다.
 *   분모에 비과세·불산입·채무를 어떻게 넣는지 당시 해석례는 찾지 못했다 — 결과 화면에 「분모 구성 확인 필요」 고지.
 *
 * 후단 — 구 §3①(1997 「점유비율」·1999·2000 「재산의 비율」)은 상속인별 몫을 재산 비율로 정하고, §3③은 그 상속재산에
 *   「제13조의 규정에 의하여 상속재산에 가산하는 증여재산중 상속인 또는 수유자가 받은 증여재산」만 넣는다. 그래서
 *   각자가 납부할 상속세액 × (그 상속인 가산 증여 ÷ 그 상속인 재산) = 산출세액 × 그 상속인 가산 증여 ÷
 *   (상속재산 + 상속인·수유자가 받은 가산 증여)로 약분된다 — 분모에 상속인·수유자 외 수증자(손자 등) 증여는 넣지 않는다.
 *   §27 세대생략 할증은 그 상속인에게만 귀속하므로(사용자 결정 2026-12-09 할증 포함) 할증 × 가산 증여 ÷ 그 상속인
 *   과세가액 상당액을 더한다. ⑪ 산출세액 배부(현행 과세표준 상당액)는 바꾸지 않는다(1997~2000 §3① 배부는 별건).
 *
 * 비율 상한 — 「…중 가산한 증여재산이 차지하는 비율」은 부분 ÷ 전체라 1을 넘지 않는다. 그래서
 *   전단 한도 ≤ 산출세액, 후단 한도 ≤ 각자가 납부할 상속세액(⑪ + 그 상속인 할증 — 후단이 「각자가 납부할 상속세액에서
 *   공제」하는 금액). 분모를 과세가액 상당액으로 본 결과 채무가 상속재산을 넘으면 약분식 비율이 1을 넘을 수 있어
 *   (리뷰 지적 2026-12-09) 상한에 걸리면 그 금액으로 둔다 — 결과 카드에 「분모 구성 확인 필요」와 함께 밝힌다.
 *
 * Pure Engine.
 */

import { bigIntRoundDiv } from "./inheritance-allocation-corporate";
import { safeMultiplyThenDivide } from "./tax-utils";

/** 과세표준 비율(현행 §28②·§58②)을 쓰기 시작한 상속개시일·증여일 — 법률 제6301호 부칙 제2조 */
export const GIFT_TAX_CREDIT_TAX_BASE_RATIO_FROM = "2001-01-01";

/** 상속개시일(§28②)·증여일(§58②)이 2001.1.1. 전이라 구법 재산가액 비율 한도인가. 날짜 미전달 = 현행 */
export function isGiftCreditValueRatioEra(date: string | undefined): boolean {
  return !!date && date < GIFT_TAX_CREDIT_TAX_BASE_RATIO_FROM;
}

/** 전단·§58② 비율이 1 이상(가산 증여재산가액 ≥ 분모)이라 한도 = 산출세액인가 */
export function isValueRatioAtCap(addedGiftValue: number, denominator: number): boolean {
  return addedGiftValue > 0 && addedGiftValue >= denominator;
}

/** 전단·§58② 한도 = floor(산출세액 × 가산 증여재산가액 ÷ 분모). 비율 1 이상이면 산출세액, 증여 0이면 0 */
export function valueRatioLimit(tax: number, addedGiftValue: number, denominator: number): number {
  if (addedGiftValue <= 0) return 0;
  return isValueRatioAtCap(addedGiftValue, denominator) ? tax : safeMultiplyThenDivide(tax, addedGiftValue, denominator);
}

/** 구 §28② 후단 상속인별 한도 기준값 (배부 엔진 산출) */
export interface HeirValueRatioBasis {
  /** 상속세 산출세액(§27 할증 전) */
  computedTax: number;
  /** 상속재산 + 상속인·수유자가 받은 가산 증여 = 과세가액 − 상속인·수유자 외 수증자 가산 증여 */
  heirsEstateValue: number;
  /** 그 상속인 §27 할증 */
  surcharge: number;
  /** 그 상속인 과세가액 상당액(받은 재산 + 받은 가산 증여) — 할증 몫 분모 */
  heirValue: number;
  /** 각자가 납부할 상속세액 = 그 상속인 ⑪ 산출세액 배부 + §27 할증 — 한도 상한(비율 ≤ 1) */
  payableTax: number;
}

/**
 * 구 §28② 후단 상속인별 한도 = Min(round(산출세액 × G ÷ 상속인 분모) + round(할증 × G ÷ 그 상속인 과세가액 상당액),
 * 각자가 납부할 상속세액). G가 상속인 분모 이상이면(비율 1 이상) 각자가 납부할 상속세액.
 * 반올림은 현행 ⑫b와 같이 round-half-up(PDF 책 1867) — 요약·배부·흡수자 재계산이 같은 함수를 써 Σ⑬ = 요약.
 * cappedAtPayable = 상한(각자가 납부할 상속세액)에 걸렸다 — 결과 카드 표시용.
 */
export function heirValueRatioLimitDetail(
  b: HeirValueRatioBasis,
  giftValue: number,
): { limit: number; cappedAtPayable: boolean } {
  if (giftValue <= 0) return { limit: 0, cappedAtPayable: false };
  const payable = Math.max(0, b.payableTax);
  if (giftValue >= b.heirsEstateValue) return { limit: payable, cappedAtPayable: true };
  const base = bigIntRoundDiv(BigInt(b.computedTax) * BigInt(giftValue), BigInt(b.heirsEstateValue));
  const surcharge =
    b.surcharge <= 0
      ? 0
      : giftValue >= b.heirValue
        ? b.surcharge
        : bigIntRoundDiv(BigInt(b.surcharge) * BigInt(giftValue), BigInt(b.heirValue));
  return base + surcharge > payable
    ? { limit: payable, cappedAtPayable: true }
    : { limit: base + surcharge, cappedAtPayable: false };
}

/** 구 §28② 후단 상속인별 한도 (heirValueRatioLimitDetail의 limit) */
export function heirValueRatioLimit(b: HeirValueRatioBasis, giftValue: number): number {
  return heirValueRatioLimitDetail(b, giftValue).limit;
}

/** 증여세 §58② 한도 입력 — 현행(과세표준)·구법(재산가액) 두 축 */
export interface PriorTaxCreditLimitInput {
  /** 증여일 — 2001.1.1. 전이면 구 §58② 재산가액 비율 */
  giftDate: string;
  /** 증여세 산출세액(할증 전) */
  computedTax: number;
  /** 가산한 증여재산의 과세표준(가장 최근 합산 회차 ⑤) */
  priorAddedTaxBase: number;
  /** 금번 합산 과세표준 ⑤ */
  aggregatedTaxBase: number;
  /** 가산한 증여재산가액 합계(§47② 합산 회차 전부). 미전달이면 현행 산식 */
  priorAddedValue?: number;
  /** 당해 증여재산가액 + 가산한 증여재산가액 합계(10년 합산 증여가액 ③). 미전달이면 현행 산식 */
  aggregatedValue?: number;
}

/**
 * 증여세 §58② 한도 — 요약 공제(calcGiftTaxCredits)와 결과 echo(priorGiftCreditDetail)가 같은 값을 쓰도록 한 곳에서 낸다.
 * 2001.1.1. 전 증여 = floor(산출세액 × 가산 증여재산가액 ÷ 합계액), 그 밖 = floor(산출세액 × ⑤_prior ÷ ⑤).
 */
export function giftPriorTaxCreditLimit(i: PriorTaxCreditLimitInput): { limit: number; valueRatio: boolean } {
  if (isGiftCreditValueRatioEra(i.giftDate) && i.priorAddedValue !== undefined && i.aggregatedValue !== undefined) {
    return { limit: valueRatioLimit(i.computedTax, i.priorAddedValue, i.aggregatedValue), valueRatio: true };
  }
  return {
    limit: i.aggregatedTaxBase === 0 ? 0 : safeMultiplyThenDivide(i.computedTax, i.priorAddedTaxBase, i.aggregatedTaxBase),
    valueRatio: false,
  };
}
