/**
 * 원 미만을 버리지 않은 금액(분수) — §104⑤ 감면 후 비교가 절사 잔액을 빼고 견주는 데만 쓴다. 세액 · 감면세액 금액은 원 정수 그대로다.
 * 분모는 언제나 양수다.
 */
import { REDUCTION_RATE_SCALE } from "./transfer-tax-aggregate-reduction-per-clause";

export interface Fraction {
  num: bigint;
  den: bigint;
}

export const wonFraction = (won: number): Fraction => ({ num: BigInt(won), den: BigInt(1) });
export const ZERO_FRACTION: Fraction = wonFraction(0);

export const addFractions = (a: Fraction, b: Fraction): Fraction =>
  a.den === b.den ? { num: a.num + b.num, den: a.den } : { num: a.num * b.den + b.num * a.den, den: a.den * b.den };

export const subtractFractions = (a: Fraction, b: Fraction): Fraction => addFractions(a, { num: -b.num, den: b.den });

export function compareFractions(a: Fraction, b: Fraction): number {
  const d = subtractFractions(a, b).num;
  return d > BigInt(0) ? 1 : d < BigInt(0) ? -1 : 0;
}

/** §90① 산출세액 × 감면대상금액 ÷ 과세표준 — `exactNumerator`는 `exactAbsorbed`의 값. */
export const exactReductionOf = (calculatedTax: number, exactNumerator: bigint, taxBase: number): Fraction =>
  taxBase > 0
    ? { num: BigInt(calculatedTax) * exactNumerator, den: BigInt(taxBase) * BigInt(REDUCTION_RATE_SCALE) }
    : ZERO_FRACTION;
