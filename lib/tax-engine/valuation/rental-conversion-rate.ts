/**
 * 상증법 §61⑤·상증령 §50⑦ 임대료환산가액의 「율」 — 상증칙 §15의2 연혁 (단일 소스).
 *
 *   환산가액 = 1년간 임대료 ÷ 율 + 임대보증금
 *
 * | 평가기준일(상속개시일·증여일) | 율 | 근거 |
 * |---|---|---|
 * | 1999.5.6. 이전 | 없음 | 1999.1.1. 전: 법 §61에 임대 평가 규정 없음(1998.4.1. 시행본) · 1999.1.1.~5.6.: 영 §50⑦(1998.12.31. 신설)이 위임한 율을 정한 칙 §15의2가 아직 없음 |
 * | 1999.5.7.~2009.4.22. | 100분의 18 | 칙 §15의2 신설(제79호, 1999.5.7. 시행) |
 * | 2009.4.23. 이후 | 100분의 12 | 칙 §15의2 전문개정(제74호) — 부칙 제2조 「이 규칙 시행 후 상속이 개시되거나 증여받는 분부터 적용」 |
 *
 * 율이 없는 시기에 18%를 끌어 쓰면 근거 없이 평가액을 올리게 되므로 환산 자체를 하지 않는다(null).
 * 조문 번호: 임대 규정은 2009.12.31.까지 법 §61⑦이었고 2010.1.1.부터 §61⑤다(율 연혁과는 별개).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";

/** 칙 §15의2 신설(100분의 18) 시행일 */
export const RENTAL_RATE_18_PERCENT_FROM = new Date("1999-05-07T00:00:00.000Z");
/** 칙 §15의2 전문개정(100분의 12) 시행일 — 이날 이후 상속개시·증여분부터 */
export const RENTAL_RATE_12_PERCENT_FROM = new Date("2009-04-23T00:00:00.000Z");

/**
 * 평가기준일의 율(백분율 정수 12·18). 율이 없는 시기(1999.5.6. 이전)는 null.
 * 평가기준일을 모르면 현행 12 — `evaluateAllEstateItems`의 다른 연혁 게이트와 같은 규약.
 */
export function rentalConversionRatePercent(valuationDate?: string | Date): 12 | 18 | null {
  const d = toOptionalDate(valuationDate);
  if (!d) return 12;
  if (d >= RENTAL_RATE_12_PERCENT_FROM) return 12;
  if (d >= RENTAL_RATE_18_PERCENT_FROM) return 18;
  return null;
}

/** 1년간 임대료 ÷ 율(원 미만 절사). 정수 백분율로 나눠 0.18 같은 이진 소수 오차를 피한다. */
export function capitalizeAnnualRent(annualRent: number, ratePercent: 12 | 18): number {
  if (annualRent <= 0) return 0;
  return Math.floor((annualRent * 100) / ratePercent);
}

/**
 * 평가기준일의 율로 환산한 1년간 임대료 — 율이 없는 시기(1999.5.6. 이전)는 0(환산하지 않음).
 * 양도세 부담부증여(`computeSangjeungbeopValuation`)와 그 화면 미리보기가 쓴다(평가기준일 = 증여일 = 양도일).
 */
export function capitalizeAnnualRentAt(annualRent: number, valuationDate?: string | Date): number {
  const rate = rentalConversionRatePercent(valuationDate);
  return rate === null ? 0 : capitalizeAnnualRent(annualRent, rate);
}

/** 율이 없는 시기에 월세가 입력됐을 때 결과에 싣는 안내 */
export const RENTAL_CONVERSION_NO_RATE_NOTICE =
  "1999.5.6. 이전 상속·증여 — 임대료환산가액(현행 상증법 §61⑤ · 당시 §61⑦)을 적용하지 않았습니다. 1999.1.1. 전에는 §61에 임대 부동산 평가 규정이 없었고, 1999.1.1.~5.6.에는 상증령 §50⑦이 위임한 율을 정한 상증칙 §15의2가 아직 없었습니다. 확인 필요.";
