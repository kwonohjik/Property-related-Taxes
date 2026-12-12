/**
 * §45의4 사업기회 — 당초(법 ①)와 정산(법 ③)이 같이 쓰는 계산 조각. 영 §34의4③④⑤⑥.
 * `business-opportunity.ts`(당초)와 `business-opportunity-settlement.ts`(정산)가 import한다.
 */
import { addDays, addMonths, parseISO, format } from "../utc-date";
import { safeMultiplyThenDivide } from "../tax-utils";
import type { BusinessOpportunityFormYear } from "./types";
import type { BoProfitStatement } from "./gift-deemed-input-phase3";

export interface BoProfitFields {
  divisionProfit?: number;
  totalOperatingProfit?: number;
  divisionSales?: number;
  totalSales?: number;
  statement?: BoProfitStatement;
}

/** 세무조정 전 영업이익 — 나-1 ⑬(부문) 또는 나 ⑥(전체) = 매출 − 매출원가 − 판매관리비 */
export function boStatementPreAdjust(mode: "division" | "sales_ratio", s: BoProfitStatement): number {
  return mode === "division"
    ? s.divisionSales - (s.divisionCostOfSales ?? 0) - (s.divisionSga ?? 0)
    : s.totalSales - s.totalCostOfSales - s.totalSga;
}

/** 손익 명세가 있으면 이익 칸을 명세에서 계산해 덮어쓴다(나-1: ⑬ ± ⑭ = ⑮ · 나: ⑥ ± ⑦ = ⑧, ⑨·⑩) */
export function boEffectiveProfitFields(mode: "division" | "sales_ratio", f: BoProfitFields): BoProfitFields {
  const s = f.statement;
  if (!s) return f;
  const adjusted = boStatementPreAdjust(mode, s) + s.adjustmentPlus - s.adjustmentMinus;
  const sales = { divisionSales: s.divisionSales, totalSales: s.totalSales };
  return mode === "division" ? { ...f, ...sales, divisionProfit: adjusted } : { ...f, ...sales, totalOperatingProfit: adjusted };
}

/** 사업연도 시작일 — 종료일 다음 날에서 월 수만큼 거슬러 올라간 날(월 수가 1~12가 아니면 12) */
export function boFiscalYearStart(end: string, months: number): string {
  const m = Number.isInteger(months) && months >= 1 && months <= 12 ? months : 12;
  return format(addMonths(addDays(parseISO(end.slice(0, 10)), 1), -m), "yyyy-MM-dd");
}

/** 수혜법인의 이익 — 영 §34의4③ 본문(부문 영업이익) 또는 단서(상증칙 §10의9② 매출액 비율 안분) */
export function resolveBoProfit(mode: "division" | "sales_ratio", raw: BoProfitFields): number {
  const f = boEffectiveProfitFields(mode, raw);
  if (mode === "division") return f.divisionProfit ?? 0;
  const total = f.totalOperatingProfit ?? 0;
  const div = f.divisionSales ?? 0;
  const all = f.totalSales ?? 0;
  if (all <= 0) return 0;
  return safeMultiplyThenDivide(total, div, all);
}

export interface BoYearFields extends BoProfitFields {
  fiscalYearEndDate: string;
  corpTaxComputed: number;
  corpTaxCredits: number;
  corpIncome: number;
}

/** 한 사업연도의 이익·법인세 상당액(영 ③④) — 별지 제10호의4서식 부표3 연차 행 값까지 함께 돌려준다 */
export function resolveBoYear(mode: "division" | "sales_ratio", raw: BoYearFields): BusinessOpportunityFormYear {
  const r = { ...raw, ...boEffectiveProfitFields(mode, raw) };
  const profit = resolveBoProfit(mode, r);
  const corpTaxNet = Math.max(0, r.corpTaxComputed - r.corpTaxCredits);
  return {
    fiscalYearEndDate: r.fiscalYearEndDate.slice(0, 10),
    ...(mode === "sales_ratio"
      ? { totalOperatingProfit: r.totalOperatingProfit ?? 0, divisionSales: r.divisionSales ?? 0, totalSales: r.totalSales ?? 0 }
      : {}),
    ...(r.statement ? { statement: r.statement } : {}),
    profit,
    corpIncome: r.corpIncome,
    corpTaxComputed: r.corpTaxComputed,
    corpTaxCredits: r.corpTaxCredits,
    corpTaxNet,
    corpTaxEquivalent: resolveBoCorpTaxEquivalent(profit, corpTaxNet, r.corpIncome).amount,
  };
}

/** 영 §34의4④ — (산출세액 − 공제·감면) × min(1, 이익 ÷ 각 사업연도 소득금액) */
export function resolveBoCorpTaxEquivalent(profit: number, net: number, income: number): { amount: number; capped: boolean } {
  if (net <= 0 || profit <= 0) return { amount: 0, capped: false };
  if (income <= 0 || profit >= income) return { amount: net, capped: true };
  return { amount: safeMultiplyThenDivide(net, profit, income), capped: false };
}

/**
 * 영 §34의4⑤·⑥ — 배당소득 × 증여의제이익 ÷ (배당가능이익 × 주식보유비율). BigInt로 한 번에 나눈다.
 * 「증여의제이익 ÷ (배당가능이익 × 주식보유비율)」이 1 이상이면 1로 본다 — 공제액은 받은 배당소득을 넘지 않는다.
 * 조문에는 이 상한이 없고 국세청 2026 「일감몰아주기·일감떼어주기 증여세 신고안내」 사례 1(부표3 ㉖ 「㉑/(㉔×㉕)가 1이상인
 * 경우 1」)을 따랐다(사용자 결정 2026-12-11) — 상한이 걸리면 `capped`로 «확인 필요»를 고지한다.
 */
export function resolveBoDividendDeduction(
  dividend: number,
  value: number,
  distributable: number,
  ratio: { numer: number; denom: number },
): { amount: number; capped: boolean } {
  if (dividend <= 0 || value <= 0 || distributable <= 0 || ratio.numer <= 0 || ratio.denom <= 0) return { amount: 0, capped: false };
  const num = BigInt(value) * BigInt(ratio.denom);
  const den = BigInt(distributable) * BigInt(ratio.numer);
  const capped = num >= den;
  const d = capped ? dividend : Number((BigInt(dividend) * num) / den);
  return { amount: d > value ? value : d, capped };
}
