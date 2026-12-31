/**
 * 상속세·증여세 신고기한의 시기 구분 — 엔진·화면·검증이 같은 판정을 쓰는 단일 소스.
 *
 * - 「속하는 달의 말일부터」(§67①·§68①)와 분납 「2개월」(§70②)은 법률 제9269호(2009.1.1. 시행) 개정이고
 *   부칙 제2조가 「이 법 시행 후 최초로 상속이 개시되거나 증여받는 분부터 적용」한다. 그 전 상속개시·증여분은
 *   구법(2008.2.29. 시행본, MST 84177)대로 §67① 「상속개시일부터 6월」(§67④ 9월)·§68① 「증여받은 날부터 3월」
 *   (초일불산입 — `periodEndFromMonths`)이다.
 * - §70② 분납은 법률 제6301호(2001.1.1. 시행)로 신설됐다. 부칙 제6조는 「이 법 시행후 최초로 분납 … 을
 *   신청하는 분부터 적용」한다 — **신청 시점** 기준이다. 분납 신청은 신고기한까지 하므로, 국세기본법 §5①로
 *   늘어난 신고기한이 2001.1.1. 전이면 분납을 신청할 수 없다(2000.12.31.(일) 기한 → 2001.1.1. 이후로 늘어나
 *   신청 가능).
 *
 * lib/calc(`inheritance-gift-filing-deadline.ts`)는 이 모듈을 다시 내보낸다 — 엔진은 lib/calc를 import하지 않는다.
 */
import { format, parseISO } from "./utc-date";
import { monthEndPeriodEnd, nationalTaxDeadlineEnd, periodEndFromMonths } from "./civil-period";

/** 법률 제9269호 시행일 — 이날부터 상속이 개시되거나 증여받는 분은 「말일부터」·분납 2개월(부칙 제2조) */
export const INHERITANCE_GIFT_MONTH_END_RULE_START = "2009-01-01";

/** §70② 분납 신설(법률 제6301호) 시행일 — 이날부터 신청하는 분부터 분납(부칙 제6조) */
export const SPLIT_PAYMENT_ENACTED = "2001-01-01";

/** 상증법 §67④ 9개월을 정하는 두 값 — 하나를 빠뜨리지 않게 묶어서 넘긴다 */
export interface InheritanceFilingAddress {
  /** 피상속인 거주자/비거주자 */
  decedentType: "resident" | "non_resident" | undefined;
  /** 외국에 주소를 둔 상속인이 있음(2024.3.15. 전 상속개시분은 상속인 전원) */
  foreignAddressHeir: boolean | undefined;
}

/**
 * 상속세 신고기한 개월 수 — §67① 6개월, §67④ 「피상속인이나 상속인이 외국에 주소를 둔 경우」 9개월.
 * 상속인이 한 명이라도 외국에 주소를 두면 9개월이고(사전-2026-법규재산-0134), 상속을 포기한 사람도 센다(서면-2025-법규재산-0574).
 */
export function inheritanceFilingMonths(address: InheritanceFilingAddress | undefined): 6 | 9 {
  return address?.decedentType === "non_resident" || address?.foreignAddressHeir === true ? 9 : 6;
}

/** 기본통칙 67-0…1 개정(2024.3.15.) 시행일 — 이날 이후 상속개시분은 한 명만 외국에 있어도, 그 전은 상속인 전원이어야 9개월 */
export const FOREIGN_ADDRESS_ANY_HEIR_START = "2024-03-15";

/** 외국 주소 상속인이 「전원」이어야 하는 상속개시일인가 — 빈 날짜는 현행(한 명이라도) */
export function requiresAllHeirsAbroad(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate < FOREIGN_ADDRESS_ANY_HEIR_START;
}

/** 2009.1.1. 전 상속개시·증여분인가(구법 「날부터」·분납 45일) */
export function isPre2009InheritanceGiftEvent(event: Date): boolean {
  return format(event, "yyyy-MM-dd") < INHERITANCE_GIFT_MONTH_END_RULE_START;
}

/**
 * 상속개시일·증여일 `event`에서 `months`개월 신고기한(연장 전 달력상 날짜) — 시기 구분 포함.
 * 2009.1.1. 이후 = 「속하는 달의 말일부터」(`monthEndPeriodEnd`), 그 전 = 「날부터」(`periodEndFromMonths`).
 */
export function filingDeadlineFrom(event: Date, months: number): Date {
  return isPre2009InheritanceGiftEvent(event)
    ? periodEndFromMonths(event, months)
    : monthEndPeriodEnd(event, months);
}

/** `filingDeadlineFrom`의 문자열 판 — "YYYY-MM-DD" 사건일 → "YYYY-MM-DD" 신고기한(연장 전). 잘못된 날짜는 "" */
export function filingDeadlineIsoFrom(eventIso: string, months: number): string {
  const event = parseISO(eventIso);
  if (isNaN(event.getTime())) return "";
  return format(filingDeadlineFrom(event, months), "yyyy-MM-dd");
}

/**
 * 국세기본법 §5①(토·일·공휴일·근로자의 날이면 다음날)까지 반영한 신고기한 "YYYY-MM-DD". 잘못된 날짜는 "".
 * 「신고기한 이내·까지」 요건(§23① 재난 · §54 준용 · 상증령 §15③2호 임원 취임)은 이 날짜로 판정한다.
 */
export function extendedFilingDeadlineIsoFrom(eventIso: string, months: number): string {
  const event = parseISO(eventIso);
  if (isNaN(event.getTime())) return "";
  return format(nationalTaxDeadlineEnd(filingDeadlineFrom(event, months)).end, "yyyy-MM-dd");
}

/**
 * 분납 제도(§70②) 신설 전이라 분납을 신청할 수 없는가 — `filingIso`는 연장 전 신고기한("YYYY-MM-DD").
 * 국세기본법 §5①로 늘어난 기한(신청 시한)이 2001.1.1. 전이면 true. 빈 값·잘못된 날짜는 false(판정 불가 — 막지 않는다).
 */
export function isSplitPaymentBeforeEnactment(filingIso: string | undefined): boolean {
  if (!filingIso) return false;
  const filing = parseISO(filingIso);
  if (isNaN(filing.getTime())) return false;
  return format(nationalTaxDeadlineEnd(filing).end, "yyyy-MM-dd") < SPLIT_PAYMENT_ENACTED;
}
