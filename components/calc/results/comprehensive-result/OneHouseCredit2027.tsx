/**
 * 1세대 1주택 세액공제 표시 — 기간 공제의 이름(장기보유 / 거주기간 / 보유기간)과 2027 귀속부터의 금액 한도.
 * 엔진 echo(oneHouseDeduction.period·amountCap·amountBeforeCap)만 읽는다. 2026 이전 결과에는 이 값들이 없다.
 */
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { OneHouseDeductionResult, OneHousePeriodCredit } from "@/lib/tax-engine/types/comprehensive.types";

export function periodCreditName(period: OneHousePeriodCredit | undefined): string {
  if (!period) return "장기보유";
  return period.basis === "holding" ? "보유기간" : "거주기간";
}

export function periodCreditLabel(period: OneHousePeriodCredit | undefined): string {
  return `${periodCreditName(period)} 공제율`;
}

export function creditBadge(d: OneHouseDeductionResult): string {
  if (d.period) return d.apportionmentRatio ? "§9⑤~⑫ (§8⑤ 안분)" : "§9⑤~⑫";
  return d.apportionmentRatio ? "§9⑤~⑨ (§8④ 안분)" : "§9⑤~⑨";
}

export function isAmountCapped(d: OneHouseDeductionResult): boolean {
  return d.amountCap !== undefined && (d.amountBeforeCap ?? 0) > d.amountCap;
}

/** 금액 한도가 걸렸을 때만 — 한도 전 공제액과 한도 */
export function CreditAmountCapRow({ deduction: d }: { deduction: OneHouseDeductionResult }) {
  if (!isAmountCapped(d)) return null;
  return (
    <div className="flex justify-between mt-0.5" data-testid="one-house-credit-cap">
      <span>한도 적용 전 공제액 (§9⑤ 단서 한도 {formatKRW(d.amountCap ?? 0)})</span>
      <span>{formatKRW(d.amountBeforeCap ?? 0)}</span>
    </div>
  );
}
