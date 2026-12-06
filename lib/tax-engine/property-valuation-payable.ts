/**
 * 입회금·보증금 등 채무가액 현가할인 (상증령 §58② 2010.2.18.~ · 상증칙 §18의2②1호·§18의3)
 *
 * 비상장주식 순자산가액의 부채 평가차액 행(`EvaluationDeltaRow` category "liability")에서만 쓴다
 * (사용자 결정 2026-12-06 — 상속 채무공제·증여 인수채무는 범위 밖).
 *   pv_schedule : 연도별 상환금액(원본 + 이자상당액) ÷ (1+적정할인율)ⁿ 합계 — 상환기간 5년 초과
 *   deemed_5y   : 시설물이용권 입회금·보증금으로 상환기간 미정 → 평가기준일부터 5년 뒤 1회 상환으로 보고 할인
 *   manual(기본): 평가액 직접 입력(5년 이내 — 원본 + 미지급이자)
 * 할인 루프·n(올림)·round-half-up·할인율 표는 채권과 공유한다(`discountInstallments`).
 *
 * 2010.2.17. 이전 상속·증여분은 영 §58②에 채무가 없었다 — 국심 2007서5122·조심2009서3941이 채권 규정의
 * 부채 준용을 부정했다. 그 평가기준일은 현가 방식을 쓸 수 없다(⑧·⑫ 차단, 엔진 strict 호출은 throw).
 */

import { addYears, parseISO } from "./utc-date";
import { resolveReceivableDiscountRate } from "./data/gift-deemed-rates";
import { discountInstallments, type DiscountedInstallment } from "./property-valuation-receivable";

/** 대통령령 제22042호(2010.2.18.) 부칙 제2조 — 시행 후 최초로 이루어지는 상속·증여분(시행일 당일 포함으로 해석, V-3) */
export const PAYABLE_DISCOUNT_START = "2010-02-18";

export type PayableValuationMethod = "manual" | "pv_schedule" | "deemed_5y";

/** 상환 1회분 — 상환일은 문자열(YYYY-MM-DD)로 저장한다(sessionStorage 복원에 Date 변환 불필요). */
export interface PayableInstallment {
  repayDate: string;
  amount: number;
}

export interface PayablePvSpec {
  valuationMethod?: PayableValuationMethod;
  payableSchedule?: PayableInstallment[];
  payablePrincipal?: number;
}

export type PayablePvOutcome =
  | { status: "manual" }
  | { status: "no_date" }
  | { status: "before_start" }
  | {
      status: "computed";
      value: number;
      deemed: boolean;
      rate: { numer: number; denom: number };
      lines: DiscountedInstallment[];
    };

/** 현가 방식(엔진 도출) 행인가 */
export function isPayablePvMethod(method: PayableValuationMethod | undefined): boolean {
  return method === "pv_schedule" || method === "deemed_5y";
}

function toValuationISO(v: Date | string | null | undefined): string | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : parseISO(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** 평가기준일이 채무 현가할인 시행 전인가 (화면 옵션 비활성·⑧·⑫·엔진 공용) */
export function isBeforePayableDiscountStart(valuationDateISO: string): boolean {
  return valuationDateISO < PAYABLE_DISCOUNT_START;
}

/**
 * 채무 1행의 상증법 평가액 도출. 직접 입력 행은 `manual` — 호출자가 입력값을 그대로 쓴다.
 * 상환일이 비었거나 금액이 0 이하인 상환분은 합계에서 뺀다(⑧·⑫가 막는다).
 */
export function evaluatePayablePV(
  spec: PayablePvSpec,
  valuationDate: Date | string | null | undefined,
): PayablePvOutcome {
  if (!isPayablePvMethod(spec.valuationMethod)) return { status: "manual" };
  const valISO = toValuationISO(valuationDate);
  if (!valISO) return { status: "no_date" };
  if (isBeforePayableDiscountStart(valISO)) return { status: "before_start" };

  const valDate = parseISO(valISO);
  const deemed = spec.valuationMethod === "deemed_5y";
  const schedule = deemed
    ? [{ date: addYears(valDate, 5), amount: Math.max(0, spec.payablePrincipal ?? 0) }]
    : (spec.payableSchedule ?? [])
        .filter((s) => typeof s.repayDate === "string" && s.repayDate !== "" && s.amount > 0)
        .map((s) => ({ date: s.repayDate, amount: s.amount }));
  const rate = resolveReceivableDiscountRate(valISO);
  const { lines, total } = discountInstallments(schedule, valDate, rate);
  return { status: "computed", value: total, deemed, rate, lines };
}

export const PAYABLE_BEFORE_START_MESSAGE =
  "2010.2.17. 이전 상속·증여분은 입회금·보증금 등 채무를 현재가치로 할인하는 규정(상증령 §58②)이 없습니다 — 부채 평가액을 직접 입력하세요.";
export const PAYABLE_NO_DATE_MESSAGE = "채무 현재가치 할인에는 평가기준일이 필요합니다 — 평가기준일을 먼저 입력하세요.";
