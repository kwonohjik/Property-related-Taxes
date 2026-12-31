/**
 * 납부지연가산세 산정기간 — 「국세기본법」 §47의4①1호 끝일의 연혁 (세목 중립 leaf).
 *
 * 시작은 늘 「법정납부기한의 다음 날」이고 **끝일만 시행본마다 다르다**(KoreanLaw 원문 · 부칙 실독 2026-12-25).
 *
 * | 구간 | 끝일 | 원문 |
 * |---|---|---|
 * | 2026.6.30.까지 납부 | 납부일 | 「…다음 날부터 납부일까지의 기간」(2020~2026.6. 시행본) · 「…자진납부일 또는 납세고지일까지의 기간」(2019년까지) |
 * | 2026.7.1. 이후 납부 | 납부일의 전날 | 「납부고지일(납부고지일 전에 납부한 경우에는 그 납부일)의 전날까지의 기간」(2025.12.23. 개정, 부칙 §1 단서 2026.7.1. 시행) |
 * | 법정납부기한이 2027.1.1. 이후 | 납부일 | 「납부고지일의 전날(납부고지일 전에 납부한 경우에는 그 납부일)까지의 기간」(2026.12.22. 개정, 부칙 §5① 「시행 이후 법정납부기한이 도래하는 경우부터」) |
 *
 * 기한이 2026.6.30. 이전인데 2026.7.1. 이후 납부한 건은 2025.12.23. 개정 부칙이 직접 정하지 않는다 — 부칙 §3의 종전 규정은
 * 「지정납부기한이 경과한 경우」뿐이다. 납부일 당시 시행본(전날까지)으로 계산하고 확인 필요로 알린다(사용자 결정 Q-11, 2026-12-25).
 *
 * ⚠️ 지방세(지방세기본법 §55)는 「자진납부일까지」로 개정이 없다 — `transfer-tax-local-income-penalty.ts`가 따로 센다.
 */
import { addDays, differenceInCalendarDays, parseISO, startOfDay } from "./utc-date";
import { nationalTaxDeadlineEnd, type DeadlineEnd } from "./civil-period";
import { PENALTY } from "./legal-codes/common";

/** 이 날 이후 납부분은 「전날까지」 */
const DAY_BEFORE_PAYMENT_FROM = Date.UTC(2026, 6, 1);
/** 이 날 이후 도래하는 법정납부기한분은 다시 「납부일까지」 */
const PAYMENT_DAY_DEADLINE_FROM = Date.UTC(2027, 0, 1);

export type LatePaymentEndRule = "payment_day" | "day_before_payment";

export interface LatePaymentPeriod {
  /** 국세기본법 §5①을 적용한 법정납부기한 */
  deadline: DeadlineEnd;
  /** 산정기간 첫날 — 법정납부기한의 다음 날 */
  start: Date;
  /** 산정기간 끝날(포함) */
  end: Date;
  /** 산정일수 — 기한 안에 납부했으면 0 */
  days: number;
  endRule: LatePaymentEndRule;
  /** 끝일을 부칙이 정하지 않은 건이면 확인 필요 고지 */
  notice?: string;
}

/** 산정기간 끝일 문구 — 산식·화면 공용 */
export const LATE_PAYMENT_END_RULE_LABELS: Record<LatePaymentEndRule, string> = {
  payment_day: "납부일까지",
  day_before_payment: "납부일 전날까지",
};

/** 입력 화면 설명 — 끝일이 언제 납부일이고 언제 그 전날인지 */
export const LATE_PAYMENT_PERIOD_HINT =
  `산정기간은 기한 다음 날부터 납부일까지입니다. 2026.7.1. 이후 납부했고 기한이 2026년까지면 납부일 전날까지입니다 (${PENALTY.DELAYED_PAYMENT}①1호).`;

/** 실제 납부일 칸 설명 — 비우면 오늘로 계산하는 화면용 */
export const LATE_PAYMENT_DATE_HINT = `${LATE_PAYMENT_PERIOD_HINT} 비워 두면 오늘 기준입니다.`;

/** 기한 2026.6.30. 이전 + 납부 2026.7.1. 이후 */
export const LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE =
  `납부지연가산세를 납부일 전날까지로 계산합니다(${PENALTY.DELAYED_PAYMENT}①1호, 2026년 7월 1일 시행). 납부기한이 2026년 6월 30일 이전인 세금을 그 뒤에 납부한 경우의 끝일은 개정 부칙이 직접 정하지 않아, 종전 규정이면 납부일까지로 하루 늘어납니다 — 확인 필요.`;

/** 법정납부기한(역상 날짜)과 납부일로 산정기간을 정한다 */
export function resolveLatePaymentPeriod(paymentDeadline: Date, paymentDate: Date): LatePaymentPeriod {
  const deadline = nationalTaxDeadlineEnd(startOfDay(paymentDeadline), "payment");
  const paidOn = startOfDay(paymentDate);
  const paidUnderDayBeforeRule = paidOn.getTime() >= DAY_BEFORE_PAYMENT_FROM;
  const endRule: LatePaymentEndRule =
    paidUnderDayBeforeRule && deadline.end.getTime() < PAYMENT_DAY_DEADLINE_FROM
      ? "day_before_payment"
      : "payment_day";
  const start = addDays(deadline.end, 1);
  const end = endRule === "payment_day" ? paidOn : addDays(paidOn, -1);
  return {
    deadline,
    start,
    end,
    days: Math.max(0, differenceInCalendarDays(end, start) + 1),
    endRule,
    ...(paidUnderDayBeforeRule && deadline.end.getTime() < DAY_BEFORE_PAYMENT_FROM
      ? { notice: LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE }
      : {}),
  };
}

/** 입력 화면 경고 — 폼 날짜 문자열로 판정한다. 두 날짜를 다 적었을 때만 — 납부일이 비면(오늘 기준) 결과가 알린다. */
export function latePaymentPeriodNotice(paymentDeadline?: string, paymentDate?: string): string | undefined {
  const deadline = paymentDeadline ? parseISO(paymentDeadline) : undefined;
  const paidOn = paymentDate ? parseISO(paymentDate) : undefined;
  if (!deadline || !paidOn || isNaN(deadline.getTime()) || isNaN(paidOn.getTime())) return undefined;
  return resolveLatePaymentPeriod(deadline, paidOn).notice;
}
