/**
 * 국외전출세 — §118의11 세율표 적용 (순수 leaf)
 *
 * `exit-tax.ts`(본 계산)와 `exit-tax-credit.ts`(조정공제)가 함께 쓰므로 한 곳에 둔다.
 * (PR-1 동작 불변 분리 — 로직·주석은 `exit-tax.ts`에서 그대로 이동)
 */

import { STOCK_MAJOR_PROGRESSIVE_BRACKETS } from "./stock-rate-tables";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { STOCK_EXIT_TAX_CONSTS } from "@/lib/tax-engine/legal-codes/stock";
import { isExitTaxFlatRateEra } from "@/lib/tax-engine/data/exit-tax-rate-era";

// ============================================================
// §118의11 → §104①11가목2) 누진세율
// STOCK_MAJOR_PROGRESSIVE_BRACKETS 재사용
// ============================================================

/**
 * §118의11 산출세액 계산 — **출국일**로 세율표를 고른다(RO2612 view-stock-10).
 *   - 2019.1.1. 전 출국: 양도소득과세표준의 100분의 20 단일세율(2018 시행본 · 법률 제16104호 부칙 제13조①)
 *   - 2019.1.1. 이후 출국: 3억 이하 20% / 초과 25%(누진공제 15,000,000)
 * 2018.1.1. 전 출국(국외전출세 적용 전)은 `calculateExitTax`가 먼저 막는다.
 */
export function applyExitTaxRate(
  taxBase: number,
  departureDate: Date,
): {
  rate: number;
  progressiveDeduction: number;
  tax: number;
} {
  if (taxBase <= 0) return { rate: 0, progressiveDeduction: 0, tax: 0 };

  if (isExitTaxFlatRateEra(departureDate)) {
    const rate = STOCK_EXIT_TAX_CONSTS.FLAT_RATE_PRE2019;
    return { rate, progressiveDeduction: 0, tax: applyRate(taxBase, rate) };
  }

  for (const bracket of STOCK_MAJOR_PROGRESSIVE_BRACKETS) {
    const max = bracket.max ?? Infinity;
    if (taxBase <= max) {
      const rawTax = Math.floor(taxBase * bracket.rate) - bracket.deduction;
      return {
        rate: bracket.rate,
        progressiveDeduction: bracket.deduction,
        tax: Math.max(0, rawTax),
      };
    }
  }

  // 최고 구간 (25%)
  const last = STOCK_MAJOR_PROGRESSIVE_BRACKETS[STOCK_MAJOR_PROGRESSIVE_BRACKETS.length - 1];
  const rawTax = Math.floor(taxBase * last.rate) - last.deduction;
  return {
    rate: last.rate,
    progressiveDeduction: last.deduction,
    tax: Math.max(0, rawTax),
  };
}
