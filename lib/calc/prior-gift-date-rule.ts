/**
 * 사전증여 행 증여일 상한 — ⑧·⑫·⑤ 단일 술어·문구 (RO2612 별건 2, 2026-12-10)
 *
 * 엔진(gift-prior-aggregation·isWithin13Cutoff)은 하한만 거르므로, 기준일보다 뒤인 행도 §47② 합산·§58 공제(증여세)와
 * §13 가산·§28 공제(상속세)에 그대로 들어갔다. 입력 단계에서 막는다(엔진 불변).
 *
 *   - 증여세(부담부증여 포함): 이번 증여일보다 **뒤**인 행 차단. 같은 날은 허용(사용자 결정 2-1 — #4188 같은 날 기록 배제 판정 유지).
 *   - 상속세: 상속개시일보다 **뒤**인 행 차단. 같은 날은 허용하고 행에 안내(사용자 결정 2-2).
 *   - 달력에 없는 날짜(2013-00-07 · 2021-02-30): 차단 — 날짜 비교가 모두 거짓이 돼 합산기간 밖 증여도 가산됐다(세액공제 리뷰 N-29).
 *   - 증여일이 빈 행: 「증여일을 입력하세요」(⑫ 형식 검사와의 「⑧ 통과 ↔ ⑫ 400」 모순 해소).
 *
 * 증여세 문구는 특례 행에도 나가므로 「10년 이내」를 쓰지 않는다(특례 합산은 기간 무관 — 리뷰 반영).
 * ⑧은 「사전증여 N: 」 접두를 붙이고 ⑫는 같은 문자열을 이슈 message로 쓴다.
 */
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { INH } from "@/lib/tax-engine/legal-codes";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";

export type PriorGiftDateMode = "gift" | "inheritance";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dot = (iso: string) => `${iso.replace(/-/g, ".")}.`;

export const PRIOR_GIFT_DATE_REQUIRED_MESSAGE = "증여일을 입력하세요.";

/** 형식은 맞지만 달력에 없는 날짜인가 — 2027-01-02(ST-22) 전 날짜 칸이 저장한 값과 직접 API에 「2013-00-07」이 있을 수 있다 */
export function isUnrealIsoDate(date: string | undefined): boolean {
  return !!date && ISO.test(date) && !isRealIsoDate(date);
}

/** 달력에 없는 증여일이거나 기준일(이번 증여일·상속개시일)보다 뒤인 행 — 비었거나 형식이 아니면 null(형식은 다른 검사가 막는다) */
export function priorGiftDateAfterIssue(
  giftDate: string | undefined,
  baseDate: string | undefined,
  mode: PriorGiftDateMode,
): string | null {
  if (isUnrealIsoDate(giftDate)) return `증여일(${giftDate})이 달력에 없는 날짜입니다 — 월·일을 확인하세요.`;
  if (!giftDate || !baseDate || !ISO.test(giftDate) || !ISO.test(baseDate.slice(0, 10))) return null;
  if (giftDate <= baseDate.slice(0, 10)) return null;
  return mode === "gift"
    ? `증여일(${dot(giftDate)})이 이번 증여일보다 뒤입니다. 사전증여는 이번 증여일 전에 받은 증여만 입력합니다(일반 증여 합산 ${GIFT.TAXABLE_VALUE}② 「해당 증여일 전」 · 창업자금·가업승계 특례 기록도 이번 증여일 전 증여만 해당) — 증여일을 확인하세요.`
    : `증여일(${dot(giftDate)})이 상속개시일보다 뒤입니다. 상속세 과세가액에 더하는 증여는 상속개시일 전 증여뿐입니다(${INH.TAXABLE_VALUE}①) — 증여일을 확인하세요.`;
}

/** 증여세·상속세 사전증여 행 — 빈 증여일 + 달력에 없는 날짜 + 기준일 뒤 차단 */
export function priorGiftDateIssue(
  giftDate: string | undefined,
  baseDate: string | undefined,
  mode: PriorGiftDateMode,
): string | null {
  if (!giftDate) return PRIOR_GIFT_DATE_REQUIRED_MESSAGE;
  return priorGiftDateAfterIssue(giftDate, baseDate, mode);
}

/** ⑧ 목록 판정 — 첫 문제 행을 「사전증여 N: …」로 */
export function priorGiftsDateError(
  rows: ReadonlyArray<{ giftDate: string }> | undefined,
  baseDate: string | undefined,
  mode: PriorGiftDateMode,
): string | null {
  for (const [i, g] of (rows ?? []).entries()) {
    const m = priorGiftDateIssue(g.giftDate, baseDate, mode);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

/** 상속세 사전증여 행이 상속개시일과 같은 날 — 막지 않고 안내만(사용자 결정 2-2) */
export function inheritancePriorGiftSameDayNotice(giftDate: string | undefined, deathDate: string | undefined): string | null {
  if (!giftDate || !deathDate || !ISO.test(giftDate) || giftDate !== deathDate.slice(0, 10)) return null;
  return (
    "같은 날이면 사망 전에 한 증여일 때만 입력하세요 — 사망이 먼저였다면 그 재산은 상속재산입니다" +
    `(${INH.SAME_DAY_DEATH_GIFT_RULING}). 같은 날 증여의 상속세 과세가액 가산 여부는 확인 필요`
  );
}
