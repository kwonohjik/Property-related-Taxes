/**
 * 가업상속 납부유예 사후관리 추징 (상증법 §72의2③·④, 상증령 §69의3③·⑥·⑦) — 순수 함수.
 *
 * 추징세액 = 납부유예 세액 × 비율. 이자상당액 = 추징세액 × 일수 × (국기령 §43의3② 이자율 ÷ 365),
 * 기간 중 이자율이 바뀌면 바뀌기 전 기간에는 바뀌기 전 율(영 §69의3⑦3호). 재차 납부유예분(법 §72의2⑥)은 율의 50%.
 * 정당한 사유(영 §69의3②)는 판정하지 않는다 — 사유에 해당하면 입력하지 않는다.
 */

import { INSTALLMENT_SURCHARGE_RATE_HISTORY, lookupSurchargePeriod } from "../data/installment-surcharge-rates";
import { applyRate, safeMultiplyThenDivide } from "../tax-utils";
import { addDays, addYears, differenceInCalendarDays } from "../utc-date";

/** 법 §72의2③ 각 호 */
export type DeferralViolationCode = "01" | "02" | "03" | "04" | "05";

export interface DeferralRecaptureInput {
  inheritanceStartDate: Date;
  /** 당초 상속세 과세표준 신고기한 */
  filingDeadline: Date;
  violationDate: Date;
  /** ⑲ */
  deferredTax: number;
  code: DeferralViolationCode;
  /** 01: 가업용 자산 처분 비율(%) */
  disposalPercent?: number;
  /** 03(5년 후): 감소한 지분율(%)과 상속개시일 현재 지분율(%) */
  decreasedSharePercent?: number;
  initialSharePercent?: number;
  /** 지금의 유예가 법 §72의2⑥ 재차 납부유예분인지 */
  isRenewedDeferral?: boolean;
}

export interface DeferralRecaptureResult {
  /** ⑳ 비율 = numerator / denominator */
  numerator: number;
  denominator: number;
  /** ㉑ */
  recaptureTax: number;
  /** ㉒ */
  days: number;
  /** ㉓ 구간별 연 이자율(재차 유예면 50% 반영 후) */
  segments: { days: number; annualRate: number; interest: number }[];
  /** ㉔ */
  interest: number;
  /** ㉕ */
  payable: number;
}

/** 비율 입력은 소수 둘째 자리까지 — 정수로 올려 나눈다 */
const scaled = (percent: number) => Math.round(percent * 100);

function ratioOf(i: DeferralRecaptureInput): [number, number] {
  if (i.code === "01") {
    const d = i.disposalPercent ?? 0;
    // 40% 미만 처분은 사유가 아니다 (법 §72의2③1호)
    return d >= 40 ? [scaled(Math.min(d, 100)), 10_000] : [0, 10_000];
  }
  if (i.code === "03" && i.violationDate > addYears(i.inheritanceStartDate, 5)) {
    const initial = scaled(i.initialSharePercent ?? 0);
    return initial > 0 ? [Math.min(scaled(i.decreasedSharePercent ?? 0), initial), initial] : [0, 1];
  }
  return [1, 1];
}

export function calcDeferralRecapture(i: DeferralRecaptureInput): DeferralRecaptureResult {
  const [numerator, denominator] = ratioOf(i);
  const recaptureTax = safeMultiplyThenDivide(i.deferredTax, numerator, denominator);

  // 신고기한 다음 날 ~ 사유 발생일 (양 끝 포함)
  const days = Math.max(0, differenceInCalendarDays(i.violationDate, i.filingDeadline));
  const segments: DeferralRecaptureResult["segments"] = [];
  let from = addDays(i.filingDeadline, 1);
  while (days > 0 && from <= i.violationDate) {
    const next = INSTALLMENT_SURCHARGE_RATE_HISTORY.map((p) => new Date(p.from)).find((d) => d > from);
    const end = next && next <= i.violationDate ? addDays(next, -1) : i.violationDate;
    const segmentDays = differenceInCalendarDays(end, from) + 1;
    const annualRate = lookupSurchargePeriod(from).rate * (i.isRenewedDeferral ? 0.5 : 1);
    const interest = Math.floor(applyRate(recaptureTax * segmentDays, annualRate) / 365);
    segments.push({ days: segmentDays, annualRate, interest });
    from = addDays(end, 1);
  }
  const interest = segments.reduce((t, s) => t + s.interest, 0);
  return { numerator, denominator, recaptureTax, days, segments, interest, payable: recaptureTax + interest };
}
