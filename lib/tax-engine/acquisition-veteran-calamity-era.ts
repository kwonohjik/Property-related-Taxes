/**
 * 국가유공자 대부금(§29①) · 천재지변 피해(§92) — 취득일 연혁 단일 소스
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §2·D-8) — 화면 미리보기도 이 파일을 직접 import한다.
 *
 * | §29① 취득일 | 바뀐 것 |
 * |---|---|
 * | ~2010.12.31. | 판정 안 함 |
 * | 2011.1.1.~2018.12.31. | 「대부금으로 취득」 — 수령일 ≤ 취득일 |
 * | 2019.1.1.~2026.12.31. | 괄호 신설 — 수령일 ≤ 취득일 + 60일 |
 * | 2027.1.1.~ | 일몰 |
 * | §92① 취득일 | 2011.1.1. 이후 같은 구조(원인 문구만 2019.1.1. 전 「천재지변·소실·도괴·그 밖의 불가항력」) |
 * | §92⑤ 취득일(상속개시일) | 2024.1.1.~ |
 * 날짜는 문자열 비교·`utc-date`(날짜 가감).
 */
import { ACQUISITION_VETERAN_CALAMITY_CONST as C } from "./legal-codes";
import { addDays, format, parseISO } from "./utc-date";
import { periodEndFromMonths } from "./civil-period";

export type VeteranCalamityOutOfRange = "before_2011" | "sunset";

export interface VeteranLoanRegime {
  outOfRange?: VeteranCalamityOutOfRange;
  /** 2019.1.1.~ — 취득일부터 60일 이내 수령 포함 */
  within60Days: boolean;
}

export function resolveVeteranLoanRegime(acquisitionDate: string): VeteranLoanRegime {
  const d = acquisitionDate.slice(0, 10);
  return {
    outOfRange: d < C.FROM ? "before_2011" : d > C.VETERAN_UNTIL ? "sunset" : undefined,
    within60Days: d >= C.VETERAN_PAREN_60_FROM,
  };
}

/** 대부금 수령 마지막 날 — 취득일 또는 취득일 + 60일(초일 불산입) */
export function veteranLoanReceiptDeadline(acquisitionDate: string): string {
  const d = acquisitionDate.slice(0, 10);
  return resolveVeteranLoanRegime(d).within60Days ? format(addDays(parseISO(d), C.WITHIN_DAYS), "yyyy-MM-dd") : d;
}

export interface CalamityRegime {
  outOfRange?: "before_2011";
  /** 원인 안내 문구 — 2019.1.1. 전 「소실·도괴」 포함 */
  causeHint: string;
  /** ⑤ 유족 상속 면제 — 상속개시일 2024.1.1.~ */
  bereavedAllowed: boolean;
}

export function resolveCalamityRegime(acquisitionDate: string): CalamityRegime {
  const d = acquisitionDate.slice(0, 10);
  return {
    outOfRange: d < C.FROM ? "before_2011" : undefined,
    causeHint: d < C.VETERAN_PAREN_60_FROM ? "천재지변·소실·도괴(倒壞)·그 밖의 불가항력" : "천재지변·그 밖의 불가항력",
    bereavedAllowed: d >= C.BEREAVED_FROM,
  };
}

/** §92① 복구·대체취득 마지막 날 — 멸실일 또는 파손일부터 2년의 만료일(민법 §157 초일 불산입 → §160② 기산일 응당일의 전날 · 지방세기본법 §23) */
export function calamityDeadline(lossDate: string): string {
  return format(periodEndFromMonths(parseISO(lossDate.slice(0, 10)), C.CALAMITY_PERIOD_MONTHS), "yyyy-MM-dd");
}
