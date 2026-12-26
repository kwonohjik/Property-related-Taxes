/**
 * 매수자가 부담하기로 약정한 양도소득세의 양도가액 합산 — 부담세액 풀이 (순수 함수)
 *
 * 계획서: `docs/00-pm/transfer-buyer-paid-tax.plan.md` §3.3 · §4.2
 *
 * 부담세액이 양도가액을 올리고, 오른 양도가액이 다시 세액을 올린다. 2024.11.7. 이후 양도분은 이 순환을 끝까지 풀고(`full`),
 * 그 전 양도분은 부담 전 세액을 한 번만 더한다(`once`).
 *
 * ## 답이 둘일 수 있다
 * 가액 문턱(12억·6억·30억)에서 세액이 뛰면 「세액 = 부담세액」인 금액이 둘 나온다. 0에서 시작해 재계산하면 언제나 **작은 답**에 먼저 닿는다
 * (사용자 결정 Q-2). 큰 답이 따로 있으면 `largerSolution`에 싣고 확인 필요로 고지한다.
 *
 * ## 끝수
 * 세율 곱 뒤의 원 미만 절사가 반복마다 쌓여 멈춘 값이 회신 산식 값보다 몇 원 작다(교재 895,543,471 대 895,543,478).
 * 만원 단위 두 점의 실효 세율로 산식을 풀어 끝수만 맞추고, 20원 넘게 다르면 쓰지 않는다.
 */
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";

export type BuyerPaidTaxScope = "with_surtaxes" | "income_only";

export interface BuyerPaidTaxAddition {
  /** full = 전부 합산(2024.11.7. 이후 양도) · once = 최초 1회 합산(그 전 양도) */
  mode: "full" | "once";
  scope: BuyerPaidTaxScope;
  /** 매매대금 — 합산 전 */
  contractPrice: number;
  /** 매매대금만으로 계산한 세액 */
  taxBeforeAddition: number;
  /** 매수자 부담세액 — 양도가액에 더한 금액 */
  buyerPaidTax: number;
  /** 합산 양도가액 */
  adjustedTransferPrice: number;
  /** 같은 조건을 만족하는 더 큰 부담세액 — 있을 때만 */
  largerSolution?: number;
  /** 부담세액에 든 농어촌특별세 — 있을 때만 */
  ruralSurtaxIncluded?: number;
  /** 매매대금으로는 장기거주 1세대1주택 기본공제(소득세법 §103① 단서)를 볼 주택이었는데 합산 양도가액이 30억원을 넘어 대상에서 빠졌다 — 고지용 */
  longResidencePriceExceeded?: true;
}

/** 전부 합산 적용 시작일 — 회신일(「새로운 해석 이후 양도분」) */
export const BUYER_PAID_TAX_FULL_FROM = new Date("2024-11-07T00:00:00.000Z");

export function buyerPaidTaxModeOf(transferDate: Date): BuyerPaidTaxAddition["mode"] {
  return transferDate.getTime() < BUYER_PAID_TAX_FULL_FROM.getTime() ? "once" : "full";
}

const MAX_ITERATIONS = 400;
/** 원 미만 절사가 쌓여 생기는 차이의 허용 폭(실측 최대 12원 — 3주택 중과) */
const ROUNDING_TOLERANCE = 20;
/** 큰 답을 찾는 출발점 — 세율 82.5%에서도 부담세액은 매매대금의 4.72배를 넘지 않는다 */
const UPPER_START_MULTIPLE = 5;

type TaxOf = (addition: number) => number;

/** 감면이 둘 이상이면 적용 감면이 바뀌는 구간에서 답이 정해지지 않는다 — 부담세액을 직접 구할 수 없으니 감면을 좁히게 한다 */
function notSolved(severalReductions: boolean): TaxCalculationError {
  const advice = severalReductions
    ? "적용할 감면을 하나만 고르면 계산됩니다"
    : "토글을 끄고, 부담세액을 더한 금액을 양도가액에 직접 입력하세요";
  return new TaxCalculationError(TaxErrorCode.INVALID_INPUT, `매수자 부담세액을 정하지 못했습니다 — ${advice}`, {
    path: "buyerPaysTransferTax",
  });
}

/** 0에서 시작해 세액이 변하지 않을 때까지 재계산한다. */
function climb(taxOf: TaxOf, severalReductions: boolean): number {
  let x = 0;
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const next = taxOf(x);
    if (next === x) return x;
    if (next < x) {
      if (x - next <= ROUNDING_TOLERANCE) return x;
      throw notSolved(severalReductions);
    }
    x = next;
  }
  throw notSolved(severalReductions);
}

/** 위에서 내려온다 — 큰 답이 없거나 찾지 못하면 undefined. */
function descend(taxOf: TaxOf, start: number): number | undefined {
  let x = start;
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const next = taxOf(x);
    if (next === x) return x;
    if (next > x) return undefined;
    x = next;
  }
  return undefined;
}

/** 회신 산식으로 끝수를 맞춘다 — 맞지 않으면 받은 값 그대로. */
function polish(taxOf: TaxOf, x: number): number {
  if (x === 0) return 0;
  const a = Math.floor(x / 10_000) * 10_000;
  const taxA = taxOf(a);
  for (const b of [a - 1_000_000, a + 1_000_000]) {
    if (b < 0) continue;
    const run = b - a;
    const rise = taxOf(b) - taxA;
    const denominator = run - rise;
    if (denominator === 0) continue;
    const solved = Number((BigInt(taxA) * BigInt(run) - BigInt(rise) * BigInt(a)) / BigInt(denominator));
    if (Math.abs(solved - x) <= ROUNDING_TOLERANCE && Math.abs(taxOf(solved) - solved) <= ROUNDING_TOLERANCE) return solved;
  }
  return x;
}

export function resolveBuyerPaidTax(args: {
  transferDate: Date;
  contractPrice: number;
  scope: BuyerPaidTaxScope;
  /** 양도가액 → 매수자가 부담하는 세액(원). 신고불성실·납부지연 가산세는 뺀 값이다 */
  taxAt: (transferPrice: number) => number;
  /** 고른 감면이 둘 이상 — 정하지 못할 때의 안내만 바꾼다 */
  severalReductions?: boolean;
}): BuyerPaidTaxAddition {
  const { transferDate, contractPrice, scope, taxAt, severalReductions = false } = args;
  const taxOf: TaxOf = (addition) => taxAt(contractPrice + addition);
  const taxBeforeAddition = taxOf(0);
  const result = (mode: "full" | "once", buyerPaidTax: number): BuyerPaidTaxAddition => ({
    mode,
    scope,
    contractPrice,
    taxBeforeAddition,
    buyerPaidTax,
    adjustedTransferPrice: contractPrice + buyerPaidTax,
  });
  if (buyerPaidTaxModeOf(transferDate) === "once") return result("once", taxBeforeAddition);

  const buyerPaidTax = polish(taxOf, climb(taxOf, severalReductions));
  const solved = result("full", buyerPaidTax);
  let upper: number | undefined;
  try {
    upper = descend(taxOf, contractPrice * UPPER_START_MULTIPLE);
  } catch (err) {
    // 큰 답은 고지용이다 — 높은 양도가액에서만 나는 계산 불가는 답에 영향이 없다
    if (!(err instanceof TaxCalculationError)) throw err;
  }
  if (upper !== undefined && upper - buyerPaidTax > ROUNDING_TOLERANCE) solved.largerSolution = polish(taxOf, upper);
  return solved;
}
