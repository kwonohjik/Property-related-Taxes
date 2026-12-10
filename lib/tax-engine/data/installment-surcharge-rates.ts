/**
 * 연부연납 가산금 가산율 고시 연혁 (상증령 §69 → 국기령 §43의3② → 국기칙 §19의3)
 *
 * 각 회분 분할납부세액의 **납부일 현재** 가산율을 적용하며(상증령 §69①),
 * 가산금 대상 기간 중 가산율이 변경된 경우 **변경 전 기간은 변경 전 율**을 적용한다(§69②).
 * → lookupSurchargeRate(date) 로 특정 일자의 가산율을 조회하고,
 *   기간 안분은 엔진(installment-payment.ts)이 변경일 경계로 분할 계산한다.
 *
 * 출처: 국기칙 §19의3 개정 연혁(국가법령정보센터 제·개정이유). 2016 경계는 제543호(2016.3.7 시행)로 확정(M-10).
 *   그 밖 연도 시행일은 교재 PDF 기준 — 필요 시 각 개정 시행규칙 부칙으로 추가 확인.
 *
 * 역사적 데이터(개정 없는 과거 고시) — `lib/tax-engine/data/` 정적 상수 정책
 * ([[feedback_historical_tax_tables]]).
 */

export interface SurchargeRatePeriod {
  /** 시행일 (이 일자부터 적용, ISO yyyy-mm-dd) */
  from: string;
  /** 연 가산율 (decimal, 예: 0.018 = 연 1.8%). 일 단위 고시는 일 율 × 365 */
  rate: number;
  /** 일 단위 고시 율 — 가산금 = 금액 × 일수 × 일 율(윤년 꽉 찬 1년도 366일치) */
  perDay?: true;
  /** 근거 고시 원문 미대조 — 일정표에 확인 필요 안내 */
  unverified?: true;
}

/**
 * 가산율 연혁 — 시행일 오름차순.
 * 2010.4.1.~2011.4.10.: 일 10만분의 11.8(연 4.307%) — 당시 국기칙 §13의2(2010.3.31. 시행)는 「기획재정부장관이
 *   고시하는 이자율」만 정하고, 율은 집행기준 72-69-1 표의 값(고시 원문 미대조).
 * 2012.3.1.: 국기칙 제262호(2012.2.28. 공포) 부칙 제1조 단서 — §19의3은 2012.3.1.부터 시행(집행기준 표 「12.2.28.」은 공포일).
 * 2014.3.14. 2.9%: 국기칙 제404호 §19의3 본문(집행기준 표에는 이 행이 없다).
 * 2010.4.1. 전 신청분은 일정표가 계산하지 않는다(installment-schedule `SURCHARGE_TABLE_START`).
 */
export const INSTALLMENT_SURCHARGE_RATE_HISTORY: readonly SurchargeRatePeriod[] = [
  { from: "2010-04-01", rate: 0.04307, perDay: true, unverified: true }, // 일 11.8/100,000 (집행기준 72-69-1)
  { from: "2011-04-11", rate: 0.037 }, // 연 37/1,000
  { from: "2012-03-01", rate: 0.04 },  // 연 40/1,000
  { from: "2013-03-01", rate: 0.034 }, // 연 34/1,000
  { from: "2014-03-14", rate: 0.029 }, // 연 29/1,000
  { from: "2015-03-06", rate: 0.025 }, // 연 25/1,000 (기재부령 제473호)
  { from: "2016-03-07", rate: 0.018 }, // 연 1.8% (기재부령 제543호, 2016.3.7 공포·시행) — 2016-03-06까지는 2.5% (M-10)
  { from: "2017-03-15", rate: 0.016 }, // 연 1.6%
  { from: "2018-03-19", rate: 0.018 }, // 연 1.8%
  { from: "2019-03-20", rate: 0.021 }, // 연 2.1%
  { from: "2020-03-13", rate: 0.018 }, // 연 1.8%
  { from: "2021-03-16", rate: 0.012 }, // 연 1.2%
  { from: "2023-03-20", rate: 0.029 }, // 연 2.9%
  { from: "2024-03-22", rate: 0.035 }, // 연 3.5%
  { from: "2025-03-21", rate: 0.031 }, // 연 3.1% (현행)
] as const;

/** 현행 가산율 (미래 회차 기본값) — 2025.3.21~ 연 3.1% */
export const CURRENT_SURCHARGE_RATE = 0.031;

/** 연혁 최초 시행일 — 이보다 이른 일자 조회 시 fallback */
const EARLIEST = INSTALLMENT_SURCHARGE_RATE_HISTORY[0];

/** 연혁 최초 시행일 (UTC ms) — 이보다 이른 신청분은 일정표가 계산하지 않는다 */
export const SURCHARGE_TABLE_START = new Date(EARLIEST.from).getTime();

/**
 * 특정 일자에 적용되는 고시 가산율 연혁 항목.
 * from <= date 인 마지막(가장 최근) 연혁 항목.
 * date가 최초 시행일 이전이면 최초 항목으로 fallback — 일정표는 그 전 신청분을 미리 막는다.
 */
export function lookupSurchargePeriod(date: Date): SurchargeRatePeriod {
  const t = date.getTime();
  let applicable = EARLIEST;
  for (const period of INSTALLMENT_SURCHARGE_RATE_HISTORY) {
    if (new Date(period.from).getTime() <= t) {
      applicable = period;
    } else {
      break;
    }
  }
  return applicable;
}

/** 특정 일자에 적용되는 고시 가산율 (연 율) */
export function lookupSurchargeRate(date: Date): number {
  return lookupSurchargePeriod(date).rate;
}

/**
 * (prevDate, endDate] 구간 내의 가산율 변경 경계일을 오름차순으로 반환.
 * prevDate 초과 ~ endDate 이하인 시행일만(구간을 실제로 분할하는 경계).
 */
export function surchargeRateBoundariesWithin(prevDate: Date, endDate: Date): Date[] {
  const p = prevDate.getTime();
  const e = endDate.getTime();
  const out: Date[] = [];
  for (const period of INSTALLMENT_SURCHARGE_RATE_HISTORY) {
    const f = new Date(period.from).getTime();
    if (f > p && f <= e) out.push(new Date(period.from));
  }
  return out;
}
