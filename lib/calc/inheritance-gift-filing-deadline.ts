/**
 * 상속·증여세 신고·납부기한 계산 헬퍼 (상증법 §67·§68)
 *
 * - §68① 증여: 증여받은 날이 속하는 달의 말일부터 3개월.
 * - §67① 상속: 상속개시일이 속하는 달의 말일부터 6개월.
 *   §67④ 피상속인이나 상속인이 외국에 주소를 둔 경우 9개월.
 * - 분납기한(§70②)은 신고기한 + 2개월.
 *
 * 모든 기간은 "그 날이 속하는 달의 말일"부터 기산 — 말일 다음날(다음 달 1일)부터 역으로 세어
 * 만료 월의 말일이다(민법 §157·§160①, `monthEndPeriodEnd`). 증여일/상속개시일에 직접 개월을
 * 더하면 최대 30일 이르고, 말일에 `addMonths`를 하면 30·28일인 달에서 1~3일 이르다.
 *
 * 시기 구분 — 「말일부터」·분납 「2개월」은 법률 제9269호(2009.1.1. 시행) 개정이고 부칙 제2조가
 * 「이 법 시행 후 최초로 상속이 개시되거나 증여받는 분부터 적용」한다. 그 전 상속개시·증여분은
 * 구법(2008.2.29. 시행본)대로 §67① 「상속개시일부터 6월」(§67④ 9월)·§68① 「증여받은 날부터 3월」
 * (초일불산입 — `periodEndFromMonths`)·§70② 「납부기한 경과후 45일」이다. §70② 분납은 법률
 * 제6301호(2001.1.1. 시행)로 신설됐고 부칙 제6조가 「시행후 최초로 분납 …을 신청하는 분부터」
 * 적용하므로, 신고기한(분납 신청 시한)이 2001.1.1. 전이면 분납기한이 없다(빈 문자열).
 */
import { format, parseISO } from "@/lib/tax-engine/utc-date";
import { addDays } from "@/lib/tax-engine/utc-date";
import { monthEndPeriodEnd, periodEndFromMonths } from "@/lib/tax-engine/civil-period";
import { NATIONAL_TAX_DEADLINE_SPECIAL_5 } from "@/lib/tax-engine/legal-codes/common";
import { extendedFilingDeadline } from "./filing-deadline";

export interface FilingDueDates {
  /** 신고기한 "YYYY-MM-DD" */
  filing: string;
  /** 분납기한 "YYYY-MM-DD" (신고기한 + 2개월, §70② — 2009.1.1. 전 상속개시·증여분은 + 45일, 분납 신설 전이면 "") */
  installment: string;
}

/** 법률 제9269호 시행일 — 이날부터 상속이 개시되거나 증여받는 분은 「말일부터」·분납 2개월(부칙 제2조) */
const MONTH_END_RULE_START = "2009-01-01";
/** §70② 분납 신설(법률 제6301호) 시행일 — 이날부터 신청하는 분부터 분납(부칙 제6조) */
const SPLIT_PAYMENT_START = "2001-01-01";
/** 구 §70② 「납부기한 경과후 45일 이내」(2009.1.1. 전 상속개시·증여분) */
const PRE2009_SPLIT_PAYMENT_DAYS = 45;

function isPre2009Event(event: Date): boolean {
  return format(event, "yyyy-MM-dd") < MONTH_END_RULE_START;
}

/**
 * 상속개시일·증여일 `event`에서 `months`개월 신고기한(연장 전 달력상 날짜) — 시기 구분 포함.
 * 2009.1.1. 이후 = 「속하는 달의 말일부터」(`monthEndPeriodEnd`), 그 전 = 「날부터」(`periodEndFromMonths`).
 */
export function filingDeadlineFrom(event: Date, months: number): Date {
  return isPre2009Event(event) ? periodEndFromMonths(event, months) : monthEndPeriodEnd(event, months);
}

function buildDueDates(base: Date, months: number): FilingDueDates {
  const filing = filingDeadlineFrom(base, months);
  const filingIso = format(filing, "yyyy-MM-dd");
  if (filingIso < SPLIT_PAYMENT_START) return { filing: filingIso, installment: "" };
  const installment = isPre2009Event(base)
    ? // 구 §70② 「납부기한 경과후 45일」 — 납부기한 다음날부터 45일째
      addDays(filing, PRE2009_SPLIT_PAYMENT_DAYS)
    : // §70② 「납부기한이 지난 후 2개월」 — 납부기한(말일) 다음날부터 → 만료 월의 말일
      monthEndPeriodEnd(filing, 2);
  return {
    filing: filingIso,
    installment: format(installment, "yyyy-MM-dd"),
  };
}

/**
 * 화면에 보일 기한 — 달력상 기한이 토요일·일요일·공휴일이면 국세기본법 §5①로 늘어난 날을 보이고
 * 원래 날짜를 괄호로 밝힌다. `FilingDueDates` 값 자체는 연장 전 날짜로 둔다: 분납 2개월은 연장 전
 * 납부기한부터 센다(국세청 재일01254-2072, 1990.10.26. — 끝나는 날만 §5①로 늘어난다).
 */
export function displayDueDate(iso: string): string {
  const ext = extendedFilingDeadline(iso);
  return ext === iso ? iso : `${ext} (${iso}이 토요일·일요일·공휴일이라 다음 날, ${NATIONAL_TAX_DEADLINE_SPECIAL_5})`;
}

/** 증여세 신고·분납기한 (§68① 말일 + 3개월 · 2009.1.1. 전 증여는 증여일부터 3월). giftDate 미입력·오류 시 undefined. */
export function getGiftFilingDueDates(giftDate?: string): FilingDueDates | undefined {
  if (!giftDate) return undefined;
  const base = parseISO(giftDate);
  if (isNaN(base.getTime())) return undefined;
  return buildDueDates(base, 3);
}

/**
 * 이미 확정된 신고기한에서 분납기한(§70② +2개월)만 다시 센다.
 * §68① 단서처럼 기한이 «파생되지 않고 주어지는» 경우의 표시용.
 */
export function buildDueDatesFrom(filingDate: string): FilingDueDates | undefined {
  const d = parseISO(filingDate);
  if (isNaN(d.getTime())) return undefined;
  return { filing: format(d, "yyyy-MM-dd"), installment: format(periodEndFromMonths(d, 2), "yyyy-MM-dd") };
}

/**
 * 증여세 신고·분납기한 — §68① 단서 건처럼 법정신고기한이 주어지면(statutoryDeadline) 그 기한을
 * 우선하고, 없으면 증여일에서 파생한다(§68① 본문). 결과 화면과 연부연납 입력이 같은 기한을 쓴다.
 */
export function resolveGiftFilingDueDates(
  giftDate?: string,
  statutoryDeadline?: string,
): FilingDueDates | undefined {
  const provided = statutoryDeadline?.trim();
  if (provided) return buildDueDatesFrom(provided);
  return getGiftFilingDueDates(giftDate);
}

/**
 * §68① **단서** — §45의3(일감몰아주기)·§45의5(특정법인과의 거래)의 증여세 신고기한.
 *
 * 법 §68① 단서 verbatim(후단): 「… **제45조의3 및 제45조의5에 따른 증여세 과세표준
 * 신고기한은 수혜법인 또는 특정법인의 「법인세법」 제60조제1항에 따른 과세표준의 신고기한이
 * 속하는 달의 말일부터 3개월이 되는 날로 한다.**」
 *
 * 법인세법 §60① verbatim: 「각 사업연도의 종료일이 속하는 달의 말일부터 3개월(제60조의2제1항
 * 본문에 따라 내국법인이 **성실신고확인서를 제출하는 경우에는 4개월**로 한다) 이내에 …」
 *
 * ⇒ 2단 기산이다. 사업연도 종료일 말일 +3(또는 4)개월 = 법인세 신고기한,
 *   그 날이 속하는 달의 말일 +3개월 = 증여세 신고기한.
 *   예) 12월말 결산·2024 사업연도 → 법인세 2025-03-31 → 증여세 **2025-06-30**.
 *   본문(증여일 말일 +3개월)으로 계산하면 2025-03-31 — **3개월 이르다**.
 *
 * ⚠️ §60**⑦**(감사 미종결 1개월 연장)은 포함하지 않는다. 단서가 가리키는 것은 §60**①**의
 *    기한이다 — 조문이 항을 특정하고 있으므로 연장분을 얹으면 법문을 넘는다.
 */
export function getSec68ProvisoGiftFilingDueDates(
  corpFiscalYearEndDate?: string,
  honestFilingConfirm?: boolean,
): FilingDueDates | undefined {
  if (!corpFiscalYearEndDate) return undefined;
  const fye = parseISO(corpFiscalYearEndDate);
  if (isNaN(fye.getTime())) return undefined;
  // 1단 — 법인세법 §60① 신고기한
  const corpFiling = monthEndPeriodEnd(fye, honestFilingConfirm ? 4 : 3);
  // 2단 — 그 기한이 «속하는 달의 말일»부터 3개월
  return buildDueDates(corpFiling, 3);
}

/**
 * 상속세 신고·분납기한 (§67① 말일 + 6개월, §67④ 비거주자 9개월 · 2009.1.1. 전 개시는 상속개시일부터).
 * deathDate 미입력·오류 시 빈 문자열.
 * decedentType="non_resident"이면 9개월(§67④). (상속인 외국주소 요건은 현재 미모델링 —
 * 피상속인 거주구분만 반영.)
 */
export function getInheritanceFilingDueDates(
  deathDate?: string,
  decedentType?: "resident" | "non_resident",
): FilingDueDates {
  if (!deathDate) return { filing: "", installment: "" };
  const base = parseISO(deathDate);
  if (isNaN(base.getTime())) return { filing: "", installment: "" };
  return buildDueDates(base, decedentType === "non_resident" ? 9 : 6);
}

/**
 * 배우자상속재산분할기한 (상증법 §19②) — 「§67에 따른 상속세과세표준신고기한의 다음날부터
 * 9개월이 되는 날」. 신고기한 다음날부터 기산한다(민법 §157·§160 — `periodEndFromMonths`).
 * filingDeadline 미입력·오류 시 undefined.
 */
export function getSpouseDivisionDeadline(filingDeadline?: string): string | undefined {
  if (!filingDeadline) return undefined;
  const d = parseISO(filingDeadline);
  if (isNaN(d.getTime())) return undefined;
  return format(periodEndFromMonths(d, 9), "yyyy-MM-dd");
}
