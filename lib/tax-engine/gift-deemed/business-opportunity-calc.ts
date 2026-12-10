/**
 * §45의4 사업기회 — 당초(법 ①)와 정산(법 ③)이 같이 쓰는 계산 조각. 영 §34의4③④⑤⑥.
 * `business-opportunity.ts`(당초)와 `business-opportunity-settlement.ts`(정산)가 import한다.
 */
import { addDays, addMonths, parseISO, format } from "../utc-date";
import { safeMultiplyThenDivide } from "../tax-utils";

export interface BoProfitFields {
  divisionProfit?: number;
  totalOperatingProfit?: number;
  divisionSales?: number;
  totalSales?: number;
}

/** 사업연도 시작일 — 종료일 다음 날에서 월 수만큼 거슬러 올라간 날(월 수가 1~12가 아니면 12) */
export function boFiscalYearStart(end: string, months: number): string {
  const m = Number.isInteger(months) && months >= 1 && months <= 12 ? months : 12;
  return format(addMonths(addDays(parseISO(end.slice(0, 10)), 1), -m), "yyyy-MM-dd");
}

/** 수혜법인의 이익 — 영 §34의4③ 본문(부문 영업이익) 또는 단서(상증칙 §10의9② 매출액 비율 안분) */
export function resolveBoProfit(mode: "division" | "sales_ratio", f: BoProfitFields): number {
  if (mode === "division") return f.divisionProfit ?? 0;
  const total = f.totalOperatingProfit ?? 0;
  const div = f.divisionSales ?? 0;
  const all = f.totalSales ?? 0;
  if (all <= 0) return 0;
  return safeMultiplyThenDivide(total, div, all);
}

/** 영 §34의4④ — (산출세액 − 공제·감면) × min(1, 이익 ÷ 각 사업연도 소득금액) */
export function resolveBoCorpTaxEquivalent(profit: number, net: number, income: number): { amount: number; capped: boolean } {
  if (net <= 0 || profit <= 0) return { amount: 0, capped: false };
  if (income <= 0 || profit >= income) return { amount: net, capped: true };
  return { amount: safeMultiplyThenDivide(net, profit, income), capped: false };
}

/** 영 §34의4⑤·⑥ — 배당소득 × 증여의제이익 ÷ (배당가능이익 × 주식보유비율). BigInt로 한 번에 나눈다 */
export function resolveBoDividendDeduction(
  dividend: number,
  value: number,
  distributable: number,
  ratio: { numer: number; denom: number },
): number {
  if (dividend <= 0 || value <= 0 || distributable <= 0 || ratio.numer <= 0 || ratio.denom <= 0) return 0;
  const num = BigInt(dividend) * BigInt(value) * BigInt(ratio.denom);
  const den = BigInt(distributable) * BigInt(ratio.numer);
  const d = Number(num / den);
  return d > value ? value : d;
}
