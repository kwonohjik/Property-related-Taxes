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
 * 적용하므로, 국세기본법 §5①로 늘어난 신고기한(분납 신청 시한)이 2001.1.1. 전이면 분납기한이 없다(빈 문자열).
 */
import { format, parseISO } from "@/lib/tax-engine/utc-date";
import { addDays } from "@/lib/tax-engine/utc-date";
import { monthEndPeriodEnd, periodEndFromMonths } from "@/lib/tax-engine/civil-period";
import { deadlineEnd } from "@/lib/tax-engine/civil-period";
import { deadlineEndNote } from "@/lib/tax-engine/civil-period";
import { NATIONAL_TAX_DEADLINE_SPECIAL_5 } from "@/lib/tax-engine/legal-codes/common";
import { INH } from "@/lib/tax-engine/legal-codes";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { filingDeadlineFrom } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { inheritanceFilingMonths } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { requiresAllHeirsAbroad } from "@/lib/tax-engine/inheritance-gift-filing-era";
import type { InheritanceFilingAddress } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { isPre2009InheritanceGiftEvent } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { isSplitPaymentBeforeEnactment } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { extendedFilingDeadline } from "./filing-deadline";

// 시기 구분 판정은 엔진 단일 소스(`inheritance-gift-filing-era.ts`)다 — 화면·검증이 같은 술어를 쓰게 다시 내보낸다.
export { filingDeadlineFrom, isSplitPaymentBeforeEnactment };

export interface FilingDueDates {
  /** 신고기한 "YYYY-MM-DD" */
  filing: string;
  /** 분납기한 "YYYY-MM-DD" (신고기한 + 2개월, §70② — 2009.1.1. 전 상속개시·증여분은 + 45일, 분납 신설 전이면 "") */
  installment: string;
}

/** 구 §70② 「납부기한 경과후 45일 이내」(2009.1.1. 전 상속개시·증여분) */
const PRE2009_SPLIT_PAYMENT_DAYS = 45;

function buildDueDates(base: Date, months: number): FilingDueDates {
  const filing = filingDeadlineFrom(base, months);
  const filingIso = format(filing, "yyyy-MM-dd");
  if (isSplitPaymentBeforeEnactment(filingIso)) return { filing: filingIso, installment: "" };
  const installment = isPre2009InheritanceGiftEvent(base)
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

/**
 * 기한 후 신고는 분납하지 않고 전액을 바로 납부한다 — 그 이유. 상속·증여 공용(분납 카드 · 별지9호 ㊹ · ⑧ 검증 · 증여 ④).
 * 분납기한(§70② 「납부기한이 지난 후 2개월 이내」) 안에 한 기한 후 신고의 분납 가부는 명문이 없어,
 * 신고 시점과 관계없이 분납 없음으로 정했다(사용자 결정 2026-12-27, 신고서 리뷰 N-57).
 * @param lateFilingDate 기한 후 신고일 — 기한 후 신고가 아니면 빈칸·undefined
 */
export function lateFilingSplitBlockReason(lateFilingDate: string | undefined): string | undefined {
  if (!lateFilingDate || !isRealIsoDate(lateFilingDate)) return undefined;
  return `기한 후 신고분은 분납을 적용하지 않고 전액을 바로 납부하는 것으로 계산합니다(${TAX_CREDIT.SPLIT_PAYMENT}).`;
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
 * 상속세 신고·분납기한 (§67① 말일 + 6개월, §67④ 비거주자·외국 주소 상속인 9개월 · 2009.1.1. 전 개시는 상속개시일부터).
 * deathDate 미입력·오류 시 빈 문자열.
 */
export function getInheritanceFilingDueDates(
  deathDate?: string,
  address?: InheritanceFilingAddress,
): FilingDueDates {
  if (!deathDate) return { filing: "", installment: "" };
  const base = parseISO(deathDate);
  if (isNaN(base.getTime())) return { filing: "", installment: "" };
  return buildDueDates(base, inheritanceFilingMonths(address));
}

/** 1단계 「외국에 주소를 둔 상속인」 답 — 물은 뜻(한 명이라도 / 전원)을 함께 담는다. "" = 켜지 않음 */
export type ForeignAddressHeirAnswer = "" | "some" | "all";

/**
 * 1단계 토글이 「상속인 전원」을 묻는가 — 2024.3.15. 전 상속개시분의 신고기한 요건이다.
 * 피상속인이 비거주자면 기한은 이미 9개월이고 답은 별지9호 ⑦(「외국에 주소를 둔 상속인이 있는지」)에만 쓰므로 「한 명이라도」를 묻는다.
 */
export function asksAllHeirsAbroad(form: { deathDate: string; decedentType: "resident" | "non_resident" }): boolean {
  return form.decedentType !== "non_resident" && requiresAllHeirsAbroad(form.deathDate);
}

/** 폼 답 → 신고기한 판정 값. 「전원」을 물어야 할 때 「한 명이라도」 답은 쓰지 않는다 */
export function inheritanceFilingAddressOf(form: {
  deathDate: string;
  decedentType: "resident" | "non_resident";
  foreignAddressHeir: ForeignAddressHeirAnswer;
}): InheritanceFilingAddress {
  const answer = form.foreignAddressHeir;
  return {
    decedentType: form.decedentType,
    foreignAddressHeir: answer === "all" || (answer === "some" && !asksAllHeirsAbroad(form)),
  };
}

/** 9개월이 되는 상속인 요건 — 상속개시일이 2024.3.15. 전이면 전원 */
export function foreignAddressHeirCondition(deathDate: string | undefined): string {
  return requiresAllHeirsAbroad(deathDate) ? "상속인 전원이 외국에 주소를 두면" : "외국에 주소를 둔 상속인이 있으면";
}

/** 9개월로 센 이유 (§67④) — 6개월이면 undefined. 신고서 항목 주석·연부연납 카드가 같은 문구를 쓴다 */
export function inheritanceNineMonthReason(
  deathDate: string | undefined,
  address: InheritanceFilingAddress,
): string | undefined {
  if (inheritanceFilingMonths(address) !== 9) return undefined;
  const who =
    address.decedentType === "non_resident"
      ? "피상속인이 비거주자라"
      : requiresAllHeirsAbroad(deathDate)
        ? "상속인 전원이 외국에 주소를 두어"
        : "외국에 주소를 둔 상속인이 있어";
  return `${who} 9개월(${INH.FILING_FOREIGN_ADDRESS})`;
}

/** 「외국에 주소를 둔 상속인」 토글 설명 — 기본통칙 67-0…1 개정(2024.3.15.) 전후로 요건이 다르다 */
export function foreignAddressHeirDescription(
  deathDate: string | undefined,
  decedentType: "resident" | "non_resident",
): string {
  if (decedentType === "non_resident") {
    return "피상속인이 비거주자라 신고기한은 이미 9개월입니다. 켜면 별지 제9호서식 ⑦칸에 「있음」으로 표시합니다.";
  }
  const who = requiresAllHeirsAbroad(deathDate)
    ? "2024. 3. 15. 전 상속개시분은 상속개시일 당시 상속인 전원이 외국에 주소를 둔 경우에만 켜세요."
    : "상속개시일 당시 한 명이라도 외국에 주소를 두었으면 켜세요.";
  return `${who} 신고기한이 9개월이 됩니다(${INH.FILING_FOREIGN_ADDRESS}). 상속포기자도 상속인에 들고 수유자는 빠집니다. 주소는 주민등록만이 아니라 가족·재산 등 생활관계로 판단합니다.`;
}

/**
 * 배우자상속재산분할기한 (상증법 §19②) — 「§67에 따른 상속세과세표준신고기한의 다음날부터
 * 9개월이 되는 날」. 신고기한 다음날부터 기산한다(민법 §157·§160 — `periodEndFromMonths`).
 * filingDeadline 미입력·오류 시 undefined.
 *
 * 연혁(확인 필요 — 시기 구분 미구현): 9개월은 법률 제17654호(2021.1.1. 시행) 개정이고 그 전은 6개월이다.
 * 부칙 제4조는 「이 법 시행 이후 결정ㆍ경정하는 분부터 적용」 — 상속개시일이 아니라 **결정·경정 시점**
 * 기준이라 상속개시일로 가를 수 없다(2021년 전 상속개시라도 2021년 이후 결정이면 9개월).
 */
export function getSpouseDivisionDeadline(filingDeadline?: string): string | undefined {
  if (!filingDeadline) return undefined;
  const d = parseISO(filingDeadline);
  if (isNaN(d.getTime())) return undefined;
  return format(periodEndFromMonths(d, 9), "yyyy-MM-dd");
}

export interface SpouseDivisionNotice {
  /** 안내하는 분할기한 — 말일이 토요일·공휴일이면 다음 날(국세기본법 §4 → 민법 §161) */
  deadline: string;
  /** 연장 전 말일 — `deadline`과 다를 때만 */
  calendarDeadline?: string;
  /** 휴일 연장된 신고기한(국세기본법 §5①) — 원래 말일과 다를 때만 */
  extendedFiling?: string;
  /** 연장된 신고기한 다음날부터 센 분할기한 — `deadline`과 다를 때만. 어느 날부터 세는지 정한 해석은 찾지 못했다 */
  laterDeadline?: string;
  /** 공휴일 표 밖·예정 공휴일 고지 */
  holidayNote?: string;
}

/**
 * 분할기한 안내에 쓰는 날짜 (§19②). 표시 전용 — 세액 계산에는 쓰지 않는다.
 * @param filingDeadline 휴일 연장 **전** 신고기한
 */
export function spouseDivisionNotice(filingDeadline?: string): SpouseDivisionNotice | undefined {
  const calendar = getSpouseDivisionDeadline(filingDeadline);
  if (!filingDeadline || !calendar) return undefined;
  const end = deadlineEnd(parseISO(calendar));
  const deadline = format(end.end, "yyyy-MM-dd");
  const extended = extendedFilingDeadline(filingDeadline);
  const later = format(deadlineEnd(parseISO(getSpouseDivisionDeadline(extended)!)).end, "yyyy-MM-dd");
  return {
    deadline,
    calendarDeadline: end.extended ? calendar : undefined,
    extendedFiling: extended === filingDeadline ? undefined : extended,
    laterDeadline: later === deadline ? undefined : later,
    holidayNote: deadlineEndNote(end),
  };
}
