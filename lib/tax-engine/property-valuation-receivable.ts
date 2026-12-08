/**
 * 채권가액 평가 (상증령 §58②·상증칙 §18의2②·§18의3)
 *   기타채권(회수기간 5년 이내): 원본 + 평가기준일까지 미수이자상당액
 *   장기·변경채권(5년 초과·회사정리 등): Σ 회수금액(원본+이자) ÷ (1+적정할인율)ⁿ, round-half-up
 *   회수불가능(§58② 단서): 산입 제외
 *
 * property-valuation.ts에서 분리 (800줄 정책). evaluateEstateItem dispatch가 evaluateReceivable 호출.
 */

import { addYears, differenceInYears, parseISO } from "./utc-date";
import { VALUATION } from "./legal-codes";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { resolveReceivableDiscountRate } from "./data/gift-deemed-rates";
import type {
  EstateItem,
  PropertyValuationResult,
  CalculationStep,
  ReceivableInstallment,
} from "./types/inheritance-gift.types";

/** Date|string → Date 정규화 (JSON 경유 string 대응, new Date 직접호출 금지) */
function asDate(v: Date | string): Date {
  return v instanceof Date ? v : parseISO(v);
}

/**
 * 회수일이 속하는 연수 n — 평가기준일부터 1년씩 끊어 회수일이 몇 번째 해에 드는지(교재 「n = 평가기준일로부터
 * 회수일이 속하는 연수」). 정확히 k년째 되는 날은 k, 그 하루 뒤부터는 k+1. 평가기준일 이전·당일 회수는 0.
 * 상증칙 §18의2②1호는 「각 연도에 회수할 금액」의 현가할인만 정하고 연수 산정 방식은 명문이 없다 —
 * 교재 문구대로 올림(사용자 결정 2026-12-06). 정수 연수인 교재 정리채권 사례는 버림과 결과가 같다.
 */
export function receivableYearIndex(recoverDate: Date | string, valuationDate: Date): number {
  const rec = asDate(recoverDate);
  if (rec.getTime() <= valuationDate.getTime()) return 0;
  const whole = differenceInYears(rec, valuationDate);
  return rec.getTime() > addYears(valuationDate, whole).getTime() ? whole + 1 : whole;
}

/**
 * 회수기간(년) — 스케줄 최종 회수일이 속하는 연수. UI 임계안내·엔진 공용 단일 export(dual-truth 금지).
 */
export function resolveReceivableRecoveryYears(
  schedule: ReceivableInstallment[],
  valuationDate: Date,
): number {
  let max = 0;
  for (const s of schedule) {
    const n = receivableYearIndex(s.recoverDate, valuationDate);
    if (n > max) max = n;
  }
  return max;
}

/** 상증칙 §18의2② 신설 — 2001.4.3. 공포, 부칙② 2001.1.1. 이후 상속개시·증여분부터 */
export const RECEIVABLE_DISCOUNT_START = "2001-01-01";
/** 회수기간 3년 → 5년, 입회금·보증금 회수기간 미정 5년 간주 신설 — 2003.12.31. 개정, 부칙§2 2004.1.1. 이후 상속개시·증여분 */
export const RECEIVABLE_FIVE_YEAR_START = "2004-01-01";

/**
 * 평가기준일(YYYY-MM-DD) 기준 현가할인 대상 회수기간 임계(년).
 *   null: 2000.12.31. 이전 — §18의2② 없음, 원본 + 미수이자만
 *   3   : 2001.1.1. ~ 2003.12.31. — 회수기간 3년 초과
 *   5   : 2004.1.1. 이후 — 회수기간 5년 초과
 */
export function resolveReceivableThresholdYears(valuationDateISO: string): 3 | 5 | null {
  if (valuationDateISO < RECEIVABLE_DISCOUNT_START) return null;
  return valuationDateISO < RECEIVABLE_FIVE_YEAR_START ? 3 : 5;
}

/**
 * 현가 round-half-up — amount × baseⁿ / stepⁿ (BigInt, 부동소수 금지).
 * 8% → (1+r)=1080/1000 → base=1000, step=1080. 교재 정리채권 anchor는 floor가 아닌 round로 일치.
 * (상증칙 §18의2②1가목 현가환산. trustIncomePV는 floor — 채권은 round, 메모리 bigint-round-half-up)
 */
export function receivablePV(amount: number, base: number, step: number, n: number): number {
  if (amount <= 0) return 0;
  const num = BigInt(Math.round(amount)) * BigInt(base) ** BigInt(n);
  const den = BigInt(step) ** BigInt(n);
  const q = num / den;
  const r = num - q * den;
  return Number(r * 2n >= den ? q + 1n : q); // round-half-up
}

/** 할인 1회분 — 날짜(YYYY-MM-DD)·금액·연수 n·현가 */
export interface DiscountedInstallment {
  dateISO: string;
  amount: number;
  n: number;
  pv: number;
}

/**
 * 연도별 금액 Σ 금액 ÷ (1+적정할인율)ⁿ — 채권(§18의2②1호)·입회금·보증금 등 채무(영 §58② 2010.2.18.~) 공용 루프.
 * n = `receivableYearIndex`(올림), 현가 = `receivablePV`(round-half-up). 평가기준일이 없으면 n=0.
 */
export function discountInstallments(
  schedule: ReadonlyArray<{ date: Date | string; amount: number }>,
  valuationDate: Date | null,
  rate: { numer: number; denom: number },
): { lines: DiscountedInstallment[]; total: number } {
  const base = rate.denom; // (1+r) 분모 = 1000
  const step = rate.denom + rate.numer; // (1+r) 분자 = 1080
  const lines: DiscountedInstallment[] = [];
  let total = 0;
  for (const s of schedule) {
    const n = valuationDate ? receivableYearIndex(s.date, valuationDate) : 0;
    const pv = receivablePV(s.amount, base, step, n);
    total += pv;
    lines.push({ dateISO: asDate(s.date).toISOString().slice(0, 10), amount: s.amount, n, pv });
  }
  return { lines, total };
}

/**
 * 채권가액 평가 (§58②). simple(원본+미수이자) / discounted(연도별 현가할인) 분기.
 * 평가기준일은 lib/calc에서 receivableValuationDate로 주입(엔진 dispatch가 평가기준일 미수신).
 */
export function evaluateReceivable(item: EstateItem): PropertyValuationResult {
  if (item.category !== "receivable") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluateReceivable: 채권 자산이 아닙니다.",
    );
  }

  const mode = item.receivableMode ?? "simple";

  // ── discounted: 장기·변경채권 현가할인 ──
  if (mode === "discounted") {
    const valISO = item.receivableValuationDate
      ? asDate(item.receivableValuationDate).toISOString().slice(0, 10)
      : null;
    if (valISO && resolveReceivableThresholdYears(valISO) === null) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        "2000.12.31. 이전 상속·증여분 채권은 현재가치 할인 규정(상증칙 §18의2②)이 없어 원본에 미수이자를 더해 평가합니다.",
      );
    }
    const deemed = item.receivableTermUndetermined === true;
    if (deemed && valISO && valISO < RECEIVABLE_FIVE_YEAR_START) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        "입회금·보증금 회수기간 5년 간주는 2004.1.1. 이후 상속·증여분부터 적용됩니다.",
      );
    }
    // §18의2②1호 후단 — 회수기간이 정해지지 않은 시설물이용권 입회금·보증금은 회수기간 5년
    const schedule: ReceivableInstallment[] = deemed
      ? item.receivableValuationDate
        ? [{ recoverDate: addYears(asDate(item.receivableValuationDate), 5), amount: Math.max(0, item.receivablePrincipal ?? 0) }]
        : []
      : (item.receivableSchedule ?? []);
    const rate =
      item.receivableDiscountRateOverride ??
      (valISO ? resolveReceivableDiscountRate(valISO) : { numer: 80, denom: 1000 }); // 평가기준일 미주입 시 현행 8% (UI는 항상 주입)
    const valDate = item.receivableValuationDate
      ? asDate(item.receivableValuationDate)
      : null;

    const discounted = discountInstallments(
      schedule.map((s) => ({ date: s.recoverDate, amount: s.amount })),
      valDate,
      rate,
    );
    const total = discounted.total;
    const ratePct = (rate.numer * 100) / rate.denom;
    const lines: CalculationStep[] = discounted.lines.map((l) => ({
      label: `${deemed ? "회수기간 미정 입회금·보증금(5년 간주) " : ""}${l.dateISO} 회수 ${l.amount.toLocaleString("ko-KR")} ÷ (1+${ratePct}%)^${l.n}`,
      amount: l.pv,
      lawRef: VALUATION.RECEIVABLE_DISCOUNT,
    }));
    return {
      estateItemId: item.id,
      method: "standard_price",
      valuatedAmount: total,
      breakdown: [
        ...lines,
        { label: "현재가치 합계 (각 연도 회수금액 할인)", amount: total, lawRef: VALUATION.RECEIVABLE_DISCOUNT },
      ],
      warnings: [
        "장기·변경 채권 현가할인 — 회수불가능분은 회수금액에서 미리 차감해 입력하세요.",
      ],
    };
  }

  // ── simple: 기타채권 원본 + 미수이자상당액 ──
  const principal = Math.max(0, item.receivablePrincipal ?? 0);
  const uncollectible = Math.max(0, item.receivableUncollectible ?? 0);
  const usablePrincipal = Math.max(0, principal - uncollectible); // §58② 단서
  const interest = Math.max(0, item.receivableAccruedInterest ?? 0);
  const valuatedAmount = usablePrincipal + interest;

  const breakdown: CalculationStep[] = [
    { label: "원본(원금) 가액", amount: principal, lawRef: VALUATION.RECEIVABLE },
  ];
  if (uncollectible > 0) {
    breakdown.push({ label: "(−) 회수불가능 차감 (§58② 단서)", amount: -uncollectible, lawRef: VALUATION.RECEIVABLE });
  }
  if (interest > 0) {
    breakdown.push({ label: "(+) 평가기준일까지 미수이자상당액", amount: interest, lawRef: VALUATION.RECEIVABLE });
  }
  breakdown.push({ label: "채권 평가액", amount: valuatedAmount, lawRef: VALUATION.RECEIVABLE });

  return {
    estateItemId: item.id,
    method: "standard_price",
    valuatedAmount,
    warnings:
      uncollectible >= principal && principal > 0
        ? ["전액 회수불가능으로 평가 — 회수불가능 사유·근거 확인 권장"]
        : [],
    breakdown,
  };
}
