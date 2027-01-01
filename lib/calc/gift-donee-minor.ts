/**
 * gift-donee-minor.ts — 수증자 미성년 자동판정 (클라이언트 전용)
 *
 * 수증자 주민등록번호 앞 7자리에서 생년월일을 도출(parseResidentNumber)하고,
 * 증여일(giftDate)의 성년 연령(2013.7.1. 전 20세 · 이후 19세) 미만이면 미성년으로 자동판정한다.
 *
 * 단일 진실(single-source): resolveIsMinorDonee 를 UI 표시·API 변환(④·④'·④'')에서
 * 동일 호출하여 fallback 일치(3중 패턴). 자동판정은 항상 derive — store 미러링 금지.
 *
 * 주민번호 자체는 엔진에 전송하지 않는다(클라이언트 derive 전용 → ⑨~⑭ 무변경).
 * 체크섬 검증은 생략(요구사항) — 앞 7자리만 사용.
 *
 * 관련 법령: 민법 §4(성년 연령) · 상증법 §57①(미성년+증여재산가액 20억 초과 40% 할증).
 */

import { civilAdultAge } from "@/lib/tax-engine/civil-adult-age";
import { differenceInYears, parseISO } from "@/lib/tax-engine/utc-date";
import { isAscendantGiftRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { latestMinorGiftDate } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorRowsForCurrentRound } from "@/lib/tax-engine/gift-prior-round-rules";
import { parseResidentNumber } from "./resident-number";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 주민번호+기준일(증여일)에서 미성년(그날의 성년 연령 미만) 자동판정.
 * 파싱 불가·기준일 부재·잘못된 날짜면 null(판정 불가 → 호출부에서 수동 fallback).
 */
export function computeAutoMinor(
  residentNumber: string | undefined,
  baseDate: string | undefined,
): boolean | null {
  const age = residentAgeAt(residentNumber, baseDate);
  if (age === null || !baseDate) return null;
  return age < civilAdultAge(baseDate); // 민법 §4 (생일 당일=성년)
}

/**
 * 주민번호 앞 7자리 + 기준일 → 그날 만 나이(민법 §158 — 출생일 산입, 생일 당일에 한 살).
 * 파싱 불가·기준일 부재·잘못된 날짜면 null.
 */
export function residentAgeAt(residentNumber: string | undefined, baseDate: string | undefined): number | null {
  const parsed = parseResidentNumber(residentNumber ?? "");
  if (!parsed || !baseDate) return null;
  // parseISO로 통일 — base·birth 모두 UTC 자정. 잘못된 형식은 Invalid Date.
  const base = parseISO(baseDate);
  const birth = parseISO(parsed.birthDate);
  if (isNaN(base.getTime()) || isNaN(birth.getTime())) return null;
  return differenceInYears(base, birth);
}

/**
 * 미성년 단일 진실: 주민번호 자동판정 우선, 불가 시 수동 토글 fallback (D-1).
 * form 파라미터는 인라인 타입(FormState 순환 의존 회피).
 */
export function resolveIsMinorDonee(form: {
  doneeResidentNumber?: string;
  giftDate?: string;
  isMinorDonee: boolean;
}): boolean {
  const auto = computeAutoMinor(form.doneeResidentNumber, form.giftDate);
  return auto ?? form.isMinorDonee;
}

// ============================================================
// 사전증여 행 — 그 증여 때 수증자가 미성년이었는가 (상증법 §53 2호 단서)
// ============================================================

/** 판정 재료 — 수증자 주민등록번호 · 이번 증여일에 미성년인가(`resolveIsMinorDonee`) */
export interface DoneeAgeFacts {
  residentNumber?: string;
  isMinorNow: boolean;
}

/**
 * 판정 결과와 근거 — resident: 주민등록번호 · current: 이번 증여일에도 미성년 · row: 그 행의 표시 ·
 * later: 더 늦은(같은 날 포함) 증여 행의 표시. 근거가 row일 때만 화면에 선택 칸을 연다.
 */
export interface PriorDoneeAge {
  minor: boolean;
  source: "resident" | "current" | "row" | "later";
  /** resident — 그 증여일의 만 나이 */
  age?: number;
  /** later — 표시한 행의 증여일 */
  laterDate?: string;
}

/** 직계존속의 일반 증여가 아니거나 증여일이 없으면 null(한도가 갈리지 않거나 판정할 수 없다) */
export function priorDoneeAge(rows: readonly PriorGift[], index: number, donee: DoneeAgeFacts): PriorDoneeAge | null {
  const row = rows[index];
  if (!row?.giftDate || !isAscendantGiftRow(row)) return null;
  const auto = computeAutoMinor(donee.residentNumber, row.giftDate);
  if (auto !== null) return { minor: auto, source: "resident", age: residentAgeAt(donee.residentNumber, row.giftDate) ?? undefined };
  if (donee.isMinorNow) return { minor: true, source: "current" };
  if (row.doneeWasMinorAtGift === true) return { minor: true, source: "row" };
  const laterDate = latestMinorGiftDate(rows.filter(isAscendantGiftRow));
  return laterDate !== undefined && row.giftDate <= laterDate ? { minor: true, source: "later", laterDate } : { minor: false, source: "row" };
}

interface PriorRowsForm {
  priorGifts: readonly PriorGift[];
  giftDate?: string;
  doneeResidentNumber?: string;
  isMinorDonee: boolean;
}

/** 사전증여 행의 미성년 표시를 판정 결과로 맞춘다 — 화면·⑧·④ 공용(⑫·엔진은 이 값을 그대로 받는다) */
export function priorRowsWithDoneeAge(form: PriorRowsForm): PriorGift[] {
  const donee = { residentNumber: form.doneeResidentNumber, isMinorNow: resolveIsMinorDonee(form) };
  return form.priorGifts.map((g, i) => {
    const minor = priorDoneeAge(form.priorGifts, i, donee)?.minor === true;
    return (g.doneeWasMinorAtGift === true) === minor ? g : { ...g, doneeWasMinorAtGift: minor ? true : undefined };
  });
}

/** 폼의 사전증여 → 이번 계산이 쓰는 행 — 미성년 판정 뒤 `priorRowsForCurrentRound`(엔진·⑫와 같은 행) */
export function currentPriorRows(form: PriorRowsForm & { giftItems?: unknown }): PriorGift[] {
  return priorRowsForCurrentRound(priorRowsWithDoneeAge(form), form.giftItems, form.giftDate ?? "");
}
