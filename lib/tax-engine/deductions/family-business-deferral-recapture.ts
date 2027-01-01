/**
 * 가업상속 납부유예 사후관리 추징 (상증법 §72의2③·④, 상증령 §69의3③·⑥·⑦) — 순수 함수.
 *
 * 추징세액 = 납부유예 세액 × 비율. 이자상당액 = 추징세액 × 일수 × (국기령 §43의3② 이자율 ÷ 365),
 * 기간 중 이자율이 바뀌면 바뀌기 전 기간에는 바뀌기 전 율(영 §69의3⑦3호). 재차 납부유예분(법 §72의2⑥)은 율의 50%.
 * 지분 감소(③3호)의 전액 징수 기간: 2027.7.1. 전 상속 5년, 이후 10년(경영 20년 이상 30년 미만이면 30 − 경영 연수를 더함 —
 * 법률 제22150호 부칙 §17). 재차 납부유예분은 기간과 관계없이 감소 비율만 징수한다(법 §72의2⑦ 후단).
 * 재차 납부유예분에는 ③4호를 준용하지 않는다(법 §72의2⑦ 괄호).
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
  /** 피상속인 경영 연수(1년 미만 버림) — 2027.7.1. 이후 상속의 지분 감소(03)에서만 쓴다 */
  decedentManagementYears?: number;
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
  /** 지분 감소(03)에 적용한 전액 징수 기간(년). 재차 납부유예분·다른 사유는 없다 */
  fullRecaptureYears?: number;
}

/** 비율 입력은 소수 둘째 자리까지 — 정수로 올려 나눈다 */
const scaled = (percent: number) => Math.round(percent * 100);

/** 개정 §72의2가 적용되는 첫 상속개시일 (부칙 §17) */
const AMENDED_FROM = new Date("2027-07-01");

/** 개정 적용 상속인가 — 이때만 지분 감소에 경영 연수가 필요하다 */
export const isAmendedDeferralInheritance = (inheritanceStartDate: Date) => inheritanceStartDate >= AMENDED_FROM;

/**
 * 지분 감소 전액 징수 기간(법 §72의2③3호가목). 개정 적용 상속에서 경영 연수가 없거나 20년 미만
 * (개정 §18의2①1호가목의 가업이 아님)이면 null — 기간을 정할 수 없다.
 */
export function deferralFullRecaptureYears(inheritanceStartDate: Date, managementYears: number | undefined): number | null {
  if (!isAmendedDeferralInheritance(inheritanceStartDate)) return 5;
  if (managementYears === undefined || !(managementYears >= 20)) return null;
  return 10 + Math.max(0, 30 - Math.floor(managementYears));
}

/** 지분 감소(03)를 감소 비율로 징수하는 구간인가 — 재차 납부유예분(fullYears 없음)이거나 전액 징수 기간 경과 */
const usesShareRatio = (i: DeferralRecaptureInput, fullYears: number | undefined) =>
  i.code === "03" && (fullYears === undefined || i.violationDate > addYears(i.inheritanceStartDate, fullYears));

/** 계산할 수 없는 사유(경영 연수 제외) — 화면 안내와 엔진 throw가 같은 문구를 쓴다 */
export function deferralRecaptureBlockReason(i: DeferralRecaptureInput): string | null {
  if (i.code === "04" && i.isRenewedDeferral) {
    return "고용·총급여액 기준 미달은 재차 납부유예분에 적용하지 않는 사유입니다 (상증법 §72의2⑦ — 제3항제4호 제외).";
  }
  const years = i.isRenewedDeferral ? undefined : deferralFullRecaptureYears(i.inheritanceStartDate, i.decedentManagementYears);
  if (years !== null && usesShareRatio(i, years) && !((i.decreasedSharePercent ?? 0) > 0 && (i.initialSharePercent ?? 0) > 0)) {
    return "감소 비율로 징수하는 경우입니다 — 감소한 지분율과 상속개시일 현재 지분율을 입력해야 계산합니다 (상증법 §72의2③3호·⑦).";
  }
  return null;
}

function ratioOf(i: DeferralRecaptureInput, fullYears: number | undefined): [number, number] {
  if (i.code === "01") {
    const d = i.disposalPercent ?? 0;
    // 40% 미만 처분은 사유가 아니다 (법 §72의2③1호)
    return d >= 40 ? [scaled(Math.min(d, 100)), 10_000] : [0, 10_000];
  }
  if (usesShareRatio(i, fullYears)) {
    const initial = scaled(i.initialSharePercent ?? 0);
    return [Math.min(scaled(i.decreasedSharePercent ?? 0), initial), initial];
  }
  return [1, 1];
}

export function calcDeferralRecapture(i: DeferralRecaptureInput): DeferralRecaptureResult {
  const blocked = deferralRecaptureBlockReason(i);
  if (blocked) throw new Error(blocked);
  let fullRecaptureYears: number | undefined;
  if (i.code === "03" && !i.isRenewedDeferral) {
    const years = deferralFullRecaptureYears(i.inheritanceStartDate, i.decedentManagementYears);
    if (years === null) throw new Error("피상속인 경영 연수(20년 이상)가 필요합니다 (상증법 §72의2③3호)");
    fullRecaptureYears = years;
  }
  const [numerator, denominator] = ratioOf(i, fullRecaptureYears);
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
  return { numerator, denominator, recaptureTax, days, segments, interest, payable: recaptureTax + interest, fullRecaptureYears };
}
