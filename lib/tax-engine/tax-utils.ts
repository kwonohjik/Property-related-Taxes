import { addMonths, differenceInYears, subMonths } from "./utc-date";
import { toDate } from "date-fns";
import type { Heir } from "./types/inheritance-gift.types";
import { SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW } from "./legal-codes/transfer";
import { MULTI_HOUSE } from "./legal-codes/transfer-house";
import { addMonthsUtc, addYearsUtc, completedMonthsInclusive, utcDayDiff } from "./civil-period";

// ============================================================
// P0-2 원칙: 세율(rate) × 금액(amount) 곱셈은 반드시 applyRate()를 사용.
// 직접 `amount * rate` 후 Math.floor를 쓰지 않는다.
// 이유: 부동소수점 오차가 후속 연산에 누적되는 것을 방지하기 위함.
// ============================================================

/**
 * 누진세율 계산 (정수 연산)
 * 과세표준에 해당하는 구간의 세율과 누진공제액을 적용하여 산출세액 반환.
 *
 * 공식: Math.floor(taxableAmount × rate) - 누진공제액
 * P0-1: Math.floor를 세율 곱셈 직후 적용 → 누진공제액(정수) 차감 순서 보장
 */
export function calculateProgressiveTax(
  /**
   * ⚠️ **`TaxBracket[]`이 아니라 「이 함수가 실제로 읽는 최소 구조」**로 받는다.
   *   본문이 `max`·`rate`·`deduction`만 쓰고 `min`은 쓰지 않는다. 좁게 선언해 두면
   *   주식 엔진의 정적 표(`{ max?: number; rate; deduction }` — `min` 없음)도 **변환 없이**
   *   같은 함수를 쓸 수 있어, 같은 산식이 두 곳에 복제되는 것을 막는다
   *   (§104⑤ 크로스 레이어 `comparative-104-5-cross.ts`가 그 소비자다).
   *   기존 `TaxBracket[]` 호출자는 구조적 타이핑으로 그대로 통과한다.
   */
  taxableAmount: number,
  brackets: readonly { max?: number | null; rate: number; deduction: number }[],
): number {
  if (taxableAmount <= 0) return 0;

  for (const bracket of brackets) {
    const max = bracket.max ?? Infinity;
    if (taxableAmount <= max) {
      // P0-2: applyRate() = Math.floor(amount * rate) — 곱셈 직후 절사
      return applyRate(taxableAmount, bracket.rate) - bracket.deduction;
    }
  }

  // 최고 구간 적용 (모든 max보다 큰 경우 — 정상적으로 도달하지 않음)
  const last = brackets[brackets.length - 1];
  return applyRate(taxableAmount, last.rate) - last.deduction;
}

/**
 * [P0-2] 세율 적용 후 즉시 절사 (원 미만)
 * 모든 "세율 × 금액" 연산에 이 함수를 사용하여 부동소수점 오차 방지.
 * 직접 Math.floor(amount * rate) 사용 금지.
 *
 * 세율이 소수 6자리 이내(70% · 0.4% · 공제율 합 등)이면 백만분율 정수로 바꿔 정확히 계산한다 — double 곱은 0.7 같은 세율이
 * 정수 경계 바로 아래로 떨어져 1원 과소가 났다(1~3,000,000 전수: 29·35·41·47·57·58·69·70·82·94% · 70%는 90원 → 62).
 * 공제율을 double로 더해 1 ulp 밑으로 밀린 값(0.39999999999999997)도 같은 백만분율로 모인다. 6자리를 넘는 비율(무한소수 안분비 등)은 종전 식.
 */
export function applyRate(amount: number, rate: number): number {
  const micro = Math.round(rate * 1_000_000);
  if (Number.isSafeInteger(amount) && Math.abs(rate * 1_000_000 - micro) < 1e-6) {
    const product = amount * micro;
    if (Number.isSafeInteger(product)) {
      const rem = product % 1_000_000;
      return (product - rem) / 1_000_000 - (rem < 0 ? 1 : 0);
    }
    const big = BigInt(amount) * BigInt(micro);
    const q = big / 1_000_000n;
    return Number(big < 0n && q * 1_000_000n !== big ? q - 1n : q);
  }
  return Math.floor(amount * rate);
}

/**
 * `applyRatio`가 십진 정확 계산으로 다루는 비율의 최대 소수 자릿수 (Q4 — 계획서 §6).
 * 화면 지분 % 칸의 소수 자릿수 상한(`ownershipRatioError` · 이 값 − 2)이 여기서 파생된다.
 */
export const RATIO_MAX_DECIMALS = 10;
/**
 * 「`ratio`가 십진수의 가장 가까운 double이다」로 볼 상대 허용 오차 = 약 2ulp.
 * 화면 지분은 `parseFloat(P) / parseFloat("100")`이라 `P`의 이진 오차(≤ 0.5ulp)와 나눗셈 반올림(≤ 0.5ulp)이 겹쳐
 * 참값의 가장 가까운 double에서 최대 1ulp(2.2e-16) 떨어질 수 있다. 4.5e-16은 그 두 배 여유다.
 * 10자리 이하 십진수끼리의 간격(상대 ≥ 1e-10 × …)에 비해 6자리 이상 작아 다른 십진수를 잘못 집지 않는다.
 */
const RATIO_ULP_TOLERANCE = 4.5e-16;
const POW10_BIGINT = Array.from({ length: RATIO_MAX_DECIMALS + 1 }, (_, k) => 10n ** BigInt(k));

/**
 * `ratio`가 소수 10자리 이하 십진수(정수 N ÷ 10^k)의 가장 가까운 double이면 `{n: N, k}`, 아니면 null.
 *
 * `String(ratio)`의 자릿수로 판정하지 않는다 — `parseFloat("90.6") / 100`은 `0.9059999999999999`(16자리),
 * `parseFloat("1.1") / 100`은 `0.011000000000000001`(18자리)처럼 **화면 입력에서 온 짧은 소수가 긴 문자열로** 나온다
 * (소수 1~2자리 %의 약 27%). 문자열 자릿수로 거르면 그 비율이 전부 옛 식으로 떨어져 1원 과소가 남는다.
 * 대신 k = 0..10에서 `round(ratio × 10^k) / 10^k`가 ratio와 2ulp 이내인 **가장 짧은** 표현을 찾는다.
 * 1/3·6/11 같은 순환 소수는 어느 k에서도 맞지 않는다(최소 간격 ≈ 3e-11 ≫ 허용 오차).
 */
export function decimalizeRatio(ratio: number): { n: bigint; k: number } | null {
  const tol = Math.abs(ratio) * RATIO_ULP_TOLERANCE;
  for (let k = 0; k <= RATIO_MAX_DECIMALS; k++) {
    const scale = 10 ** k;
    const n = Math.round(ratio * scale);
    if (Math.abs(ratio - n / scale) <= tol) return { n: BigInt(n), k };
  }
  return null;
}

/**
 * 공유지분율 적용 — 100% 기준 금액에 지분 비율을 곱해 원 단위로 절사.
 *
 * 이 저장소의 **지분 적용 단일 규약**이다. API 변환(`transfer-tax-api-helpers.ts`)이 재수출해
 * 엔진·클라이언트가 같은 절사 규칙을 쓴다 — 순서·절사가 갈리면 사이드바 미리보기와 엔진 결과가
 * 어긋난다(실측 0.49% 1원 차). 사이드바·신고서 표시도 `Math.floor(금액 × 지분)`을 따로 쓰지 말고 이 함수를 쓴다
 * (`__tests__/lib/share-ratio-apply-policy.test.ts`가 거울 9곳을 가드한다).
 *
 * ## 정확도 (계획서 `share-ratio-apply-float-precision.plan.md` §2·§3)
 * 지분 입력은 백분율 한 칸이라 비율이 항상 유한 소수 `P/100`인데, double `0.7`은 0.6999…라서
 * 옛 식 `Math.floor(amount × ratio)`는 참값이 정수일 때 **1원 과소**가 난다(과대는 0건).
 * 예: 1,518,341,200 × 70% → 1,062,838,839(참값 …840). 정수 % 1~99 전체로는 0.04%지만
 * 70%는 1.51% · 35%는 0.73% · 57%는 0.48%다.
 *
 * ⇒ `amount`가 안전정수이면 두 단계로 참 비율을 복원해 BigInt floor로 정확히 계산한다:
 *  1. 소수 10자리 이하 십진수(`decimalizeRatio`) → `BigInt(amount) × N / 10^k`.
 *  2. 그 밖이면 분모 q ≤ 1000의 기약분수 p/q(`rationalizeRatio`) → `BigInt(amount) × p / q`.
 *     레거시 분자/분모 지분(3/11·6/11 — 분모 상한은 화면 `ownershipRatioError`의 d ≤ 1000)은 순환 소수라 1단계가 못 잡고,
 *     double(3/11) < 3/11이라 옛 식은 880,000,000 × 3/11 → 239,999,999(**1 과소**)였다(2026-11-21 사용자 결정으로 고침 —
 *     2026-10-21 Q1 (a) «순환 소수는 옛 식» 결정을 뒤집음). 1/3·2/3·1/7은 옛 식도 참값이라 결과가 같다.
 *     ⚠️ 15자리 십진화로 대신하면 오히려 틀린다: 1/3은 15자리로 잘려 300,000,000 × 0.333333333333333 → 1 과소.
 * 둘 다 아니면 **옛 식 그대로**다:
 *  - 분모가 1000을 넘는 비율(채무비율 B/C 등 큰 정수의 비) — 근사 분수를 고르면 다른 수가 된다.
 *  - 정수가 아닌 금액·안전정수 밖 금액·NaN/∞ — 정확 계산 대상이 아니다.
 * 음수 금액은 BigInt 나눗셈이 0 방향 절사라 floor로 보정한다.
 */
export function applyRatio(amount: number, ratio: number): number {
  if (Number.isSafeInteger(amount)) {
    const dec = decimalizeRatio(ratio);
    const frac = dec ? { p: dec.n, q: POW10_BIGINT[dec.k] } : rationalizeRatio(ratio);
    if (frac) {
      const num = BigInt(amount) * frac.p;
      const q = num / frac.q;
      return Number(num < 0n && q * frac.q !== num ? q - 1n : q);
    }
  }
  return Math.floor(amount * ratio);
}

/**
 * `applyRatio`가 분수로 복원하는 비율의 최대 분모 — 화면 지분 형식 규칙 `ownershipRatioError`
 * (`lib/calc/transfer-tax-api-asset-basics.ts`)의 분모 상한 `d ≤ 1000`과 같다.
 */
const RATIO_MAX_DENOMINATOR = 1000;

/**
 * `ratio`가 분모 1000 이하 분수 p/q의 가장 가까운 double이면 가장 작은 q의 `{p, q}`, 아니면 null.
 *
 * `Math.round(ratio × q)`는 **비율을 복원하는 데만** 쓰는 반올림이다(금액 반올림 아님 — `decimalizeRatio`와 같은 방식).
 * 허용 오차는 `decimalizeRatio`와 같은 2ulp(`RATIO_ULP_TOLERANCE`) — 분모 ≤ 1000인 서로 다른 두 분수의 간격은
 * 1/(1000 × 1000) = 1e-6 이상이라 다른 분수를 잘못 집지 않는다.
 */
function rationalizeRatio(ratio: number): { p: bigint; q: bigint } | null {
  const tol = Math.abs(ratio) * RATIO_ULP_TOLERANCE;
  for (let q = 1; q <= RATIO_MAX_DENOMINATOR; q++) {
    const p = Math.round(ratio * q);
    if (Math.abs(ratio - p / q) <= tol) return { p: BigInt(p), q: BigInt(q) };
  }
  return null;
}

/**
 * 필요경비 개산공제 (소득세법 시행령 §163⑥).
 *
 * 공유지분 자산은 **지분 기준시가**를 base로 한다 — 양도자산이 지분이면 그 지분에 상당하는
 * 기준시가에 율을 곱하는 것이 §163⑥ 문언("취득당시의 개별공시지가 × 3/100")에 부합하고,
 * §97②2호 가목이 규정한 **합계액**(환산취득가액 + 개산공제)의 두 항이 같은 스케일로 맞는다.
 * 환산취득가액은 `transferPrice`를 통해 이미 지분 스케일이기 때문이다.
 *
 * ⚠️ 기준시가 **입력값 자체는 물건 전체(100%)로 유지**해야 한다 — 환산 산식에서 분자·분모로
 *    함께 나타나 상쇄되고, §166⑥ 안분 비율(`landStd / total`)도 100% 스케일을 전제한다.
 *    지분 적용은 **이 함수 안에서만** 한다.
 *
 * floor 순서: 지분 기준시가를 먼저 확정한 뒤 율을 적용한다(단일 floor 대비 0.96%에서 1원 작으나,
 * 지분 기준시가가 결과 표시 산식의 base로 노출되어야 하고 `applyRatio` 규약과 일관해야 한다).
 *
 * 설계: docs/02-design/features/transfer-fractional-lump-sum-deduction.{plan,engine.design}.md
 *
 * @param standardPriceAtAcq 물건 전체(100%) 취득시 기준시가
 * @param rate 3/100 · 미등기양도자산(§104③) 3/1000
 * @param ownershipRatio 공유지분율 (기본 1 = 단독소유)
 */
export function computeEstimatedDeduction(
  standardPriceAtAcq: number,
  rate: number,
  ownershipRatio = 1,
): number {
  return applyRate(computeLumpSumDeductionBase(standardPriceAtAcq, ownershipRatio), rate);
}

/**
 * 개산공제 base = **지분 기준시가**. 결과 표시 산식(「지분 기준시가 × 3%」)의 base로 echo된다.
 * 100% 값을 표시하면 산식이 자기 값을 만들지 못한다(feedback_engine_result_display_drift).
 */
/** 개산공제 base 지분율 — 전용 키(`lumpSumDeductionOwnershipRatio`)가 있으면 그것, 없으면 `ownershipRatio`. */
export function lumpSumDeductionRatioOf(input: { ownershipRatio?: number; lumpSumDeductionOwnershipRatio?: number }): number | undefined {
  return input.lumpSumDeductionOwnershipRatio ?? input.ownershipRatio;
}

/**
 * 함께 양도 배율 분리 카드의 몫 — 한 필지 값(`total`)을 면적 비율로 나눈 이 카드 몫. 몫이 없으면 `total` 그대로.
 * 초과 카드 = floor(total × excessRatio), 한도 내 카드 = 나머지 — route `splitCompanionIntoTwo`의 금액 안분과 같은 규칙이라
 * 두 카드 합 = total이다(계획서 split-pre-deemed-inherited-land-double-deduction.plan.md Q-3 (a)).
 */
export function areaSplitShareOf(
  total: number,
  share: { excessRatio: number; part: "appurtenant" | "excess" } | undefined,
): number {
  if (!share) return total;
  const excess = Math.floor(total * share.excessRatio);
  return share.part === "excess" ? excess : total - excess;
}

export function computeLumpSumDeductionBase(
  standardPriceAtAcq: number,
  ownershipRatio = 1,
): number {
  return ownershipRatio < 1 ? applyRatio(standardPriceAtAcq, ownershipRatio) : standardPriceAtAcq;
}

/**
 * 엔진 레이어 날짜 변환 — string|Date|undefined → Date|undefined.
 *
 * 엔진 내부에서 직접 `new Date(x)` 호출을 금지하기 위한 안전 헬퍼 (Layer 2 전용).
 * `lib/api/date-coerce.ts`(toOptionalDate)는 Route 레이어 전용이므로 엔진에서 import 금지.
 *
 * - 빈문자열·null·undefined → undefined
 * - invalid 날짜 문자열 → undefined (silent false 비교 트랩 방어)
 * - 이미 Date면 유효성만 검사 후 통과 (Route에서 변환된 Date 입력 호환)
 */
export function coerceOptionalDate(value: string | Date | undefined | null): Date | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  if (value instanceof Date) return isNaN(value.getTime()) ? undefined : value;
  const d = new Date(value);
  return isNaN(d.getTime()) ? undefined : d;
}

// ============================================================
// 절사 유틸
// ============================================================

/**
 * 비율(0.07)을 화면 표기용 퍼센트 숫자(7)로 정규화한다.
 *
 * `rate * 100`을 그대로 쓰면 2진 부동소수 때문에 0.07 → **7.000000000000001**이 나온다
 * (0.03·0.05·0.10은 정확히 떨어져 2017년 케이스에서만 드러났다). §69 신고세액공제율은
 * 기준일별로 2016 이전 10% / 2017 7% / 2018 5% / 2019~ 3%라 0.07이 실제로 도달한다.
 */
export function ratePercent(rate: number): number {
  return +(rate * 100).toFixed(2);
}

/**
 * 천원 미만 절사 — 순수 산술 헬퍼. 어느 세목의 과세표준을 절사하는지는 호출부가 정한다.
 * 양도소득 과세표준에는 쓰지 않는다(절사 규정이 없다). 현재 호출은 건물 기준시가 ㎡당 단가
 * (`stdPriceFromPerM2`)뿐이다 — 상속·증여 `truncateTaxBase`는 이 함수를 감싸지만 호출처가 없다.
 */
export function truncateToThousand(amount: number): number {
  return Math.floor(amount / 1000) * 1000;
}

/** 만원 미만 절사 — 종합부동산세 과세표준 */
export function truncateToTenThousand(amount: number): number {
  return Math.floor(amount / 10000) * 10000;
}

/** 원 미만 절사 — 산출세액 공통 */
export function truncateToWon(amount: number): number {
  return Math.floor(amount);
}

/**
 * 원 미만 끝수 버림 — 음수도 0 쪽(△106.24 → △106). 비상장 「사. 1주당 순손익액」(결손 연도) 전용.
 * `Math.trunc(−0.5)`의 −0은 화면에 「-0」으로 찍히므로 +0으로 바꾼다.
 */
export function truncateTowardZero(amount: number): number {
  return Math.trunc(amount) + 0;
}

// 면적 안분 유틸(round2 · residualArea)은 `./area-utils` — 무의존 leaf(클라이언트 번들 안전).

// ============================================================
// 정수 안전 연산
// ============================================================

/**
 * 안전한 정수 곱셈 (BigInt fallback)
 * Number.MAX_SAFE_INTEGER 초과 시 BigInt 사용
 */
export function safeMultiply(a: number, b: number): number {
  const result = a * b;
  if (Math.abs(result) > Number.MAX_SAFE_INTEGER) {
    // Math.floor로 정수화: 피연산자를 정수로 변환 후 곱 (중간 반올림 금지)
    return Number(BigInt(Math.floor(a)) * BigInt(Math.floor(b)));
  }
  return result;
}

/**
 * (a × b) ÷ c — 곱셈 먼저 수행하여 정밀도 유지.
 * Number.MAX_SAFE_INTEGER 초과 시 BigInt fallback.
 * c === 0 이면 0 반환 (division by zero 방어).
 *
 * 🔴 **BigInt 경로는 세 피연산자가 모두 정수일 때만 탄다.** 이 경로는 `Math.floor`로
 * 피연산자를 절사하는데, 소수가 섞이면 두 가지로 조용히 잘못된다(둘 다 2026-09-18 실측):
 *
 * | 입력 | 종전 | 올바른 값 |
 * |---|---|---|
 * | `(1e10, 1e6, 0.5)` | **`RangeError: Division by zero`** (`BigInt(Math.floor(0.5))` = `0n`) | 20000000000000000 |
 * | `(1e10, 1e6, 100.25)` | 100000000000000 (분모를 100으로 절사 — 0.25% 과대) | 99750623441396 |
 *
 * `c === 0` 가드는 **엄격 동등 비교**라 0 < |c| < 1 구간을 못 막는다. 증여의제 API는
 * ⑫ Zod가 소수 분모를 허용해 그 예외가 그대로 `/api/calc/gift-deemed` **HTTP 500**으로
 * 떨어졌다(`route.ts`의 catch는 `TaxCalculationError`가 아니면 500).
 * ⇒ 소수가 섞이면 부동소수 경로(`Math.floor(product / c)`)로 되돌린다 — 아주 큰 곱에서
 *   정밀도는 떨어지지만 예외로 죽지 않고 절사 오차도 없다.
 *   분모를 정수로 강제하는 진짜 방어는 ⑫(`lib/validators/gift-deemed-input.ts`의 `ratioSchema`)다.
 *
 * ⚠️ 같은 절사가 아래 `safeMultiply`의 `BigInt(Math.floor(a))·BigInt(Math.floor(b))`에도
 *    있다. 그쪽은 나눗셈이 없어 예외로는 죽지 않아 이번 범위에서 건드리지 않았다.
 */
export function safeMultiplyThenDivide(a: number, b: number, c: number): number {
  if (c === 0) return 0;
  const product = a * b;
  const allIntegers = Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c);
  if (Math.abs(product) > Number.MAX_SAFE_INTEGER && allIntegers) {
    return Number(BigInt(a) * BigInt(b) / BigInt(c));
  }
  return Math.floor(product / c);
}

/**
 * 분수 세율 적용 — floor(amount × numer / denom). 부동소수 곱(0.046·0.02 등) 회피.
 * 적정이자율 4.6% → applyRateFraction(x, 46, 1000). 환산율 2% → applyRateFraction(x, 2, 100).
 * safeMultiplyThenDivide 기반(BigInt overflow 가드).
 */
export function applyRateFraction(amount: number, numer: number, denom: number): number {
  return safeMultiplyThenDivide(amount, numer, denom);
}

/**
 * 공정시장가액비율(소수 상수, 예 0.70) 적용 — floor(amount × ratio) 정확 정수.
 *
 * applyRate(amount, 0.70)는 0.70의 double 표현(0.6999999999999999…)으로 인해
 * price × 70/100이 정수가 되는 입력(공시가격 7억 등)에서 Math.floor가 1원 과소산정된다.
 * 정수 분수연산(applyRateFraction)으로 대체해 정확값을 보장. ratio는 소수 4자리까지 지원.
 * (Math.round는 세액이 아닌 비율 상수 → 정수 분자 변환용 — "세법은 floor" 원칙 위반 아님)
 */
export function applyFairMarketRatio(amount: number, ratio: number): number {
  return applyRateFraction(amount, Math.round(ratio * 10000), 10000);
}

/**
 * (a × b) ÷ c — round-half-up(소수 0.5 이상 올림). BigInt로 overflow·정밀도 안전.
 * 안분 산식이 floor 아닌 반올림인 경우(종부세 재산세 공제 §4의3 — 시행령 절사 미규정,
 * 교재·실무 반올림. 상속세 안분 bigIntRoundDiv과 동일 round-half-up).
 * floor로 하면 PDF 교재와 1원 차이 발생(memory bigint-round-half-up).
 */
export function safeMulDivRound(a: number, b: number, c: number): number {
  if (c === 0) return 0;
  const numer = BigInt(Math.round(a)) * BigInt(Math.round(b));
  const denom = BigInt(Math.round(c));
  const q = numer / denom;
  const r = numer - q * denom;
  return r * 2n >= denom ? Number(q) + 1 : Number(q);
}

/**
 * [P0-4] 비율 안분 계산 — amount × (numerator / denominator)
 * - denominator === 0 → 0 반환 (division by zero 방어)
 * - 비율 상한 1.0 적용: numerator > denominator 여도 amount 초과 불가
 *
 * 사용: 12억 초과분 과세 안분, 재산세↔종부세 비율 안분 공제
 */
export function calculateProration(
  amount: number,
  numerator: number,
  denominator: number,
): number {
  if (denominator === 0) return 0;
  // 상한(비율 1.0) 가드 — 분자가 분모 이상이면 amount 전액 반환
  if (numerator >= denominator) return amount;
  // P0-2 원칙: 부동소수점 비율 연산 금지 → 정수 곱셈 먼저 후 나눗셈
  return Math.floor(safeMultiplyThenDivide(amount, numerator, denominator));
}

// ============================================================
// 보유기간 계산
// ============================================================

/**
 * 세법상 보유기간 계산 — 소득세법 §95④ 「자산의 취득일부터 양도일까지」
 *
 * §95④는 기간 계산의 특별규정이므로 **초일(취득일)을 산입**한다(민법 §157 초일불산입 배제 —
 * 재산46014-205, 국심1994경6005, 집행기준 89-154-20). N년은 취득일 응당일의 전날에 만료하고
 * (민법 §160②), 만료연도에 해당일이 없으면 그 달 말일(§160③)이다.
 * ⇒ 취득일·양도일을 모두 포함한 구간 [취득일, 양도일]의 완성 기간 = 취득일 ~ (양도일+1일).
 *
 * ⚠️ 「~한 날부터 N년 이상이 지난 후」「N년 이내」 같은 요건 기간은 초일불산입이라 이 함수로
 *    판정하면 안 된다(docs/00-pm/one-house-exemption-fix.plan.md §1 유형 A·B).
 *
 * @returns { years, months, days } — 연·월·일 분리 (장기보유공제에는 years만 사용)
 */
export function calculateHoldingPeriod(
  acquisitionDate: Date,
  disposalDate: Date,
): { years: number; months: number; days: number } {
  // 🔴 전부 UTC 달력으로 계산한다 — API·화면의 날짜는 UTC 자정 Date(`toDate`)라서, date-fns `differenceInYears`·
  // `addYears`·`addDays`·`differenceInDays`(로컬 시간대 함수)를 쓰면 서머타임 구간 취득분의 N년 만료일 당일이
  // 시간대(Asia/Seoul 등)에 따라 1년 모자라게(또는 많게) 나왔다. 개월 성분과 같은 UTC 달력 함수로 일원화.
  //
  // `toDate`(date-fns)로 정규화한다 — 종전 계산이 허용하던 문자열·undefined(→ Invalid Date → NaN)를 이 호출도 같게 받아,
  //   UTC 달력일 함수(`civil-period`)가 Date가 아닌 값에서 TypeError로 화면·route를 깨뜨리지 않게 한다.
  const acquisition = toDate(acquisitionDate);
  const disposal = toDate(disposalDate);

  // 완성 개월 — 「민법」 §160③(해당일 없는 월은 말일 만료)의 정본. date-fns `differenceInMonths`는 2/29 기산에서
  // 말일 보정으로 만료 전날(평년 2/27 양도)을 12개월로 센다(X4-2).
  const totalMonths = completedMonthsInclusive(acquisition, disposal);
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths - years * 12;

  // 일 성분: 초일 산입 — 양도일까지 포함한 구간의 끝(양도일 다음날)과 (취득일 + 연·월)의 UTC 달력일 차이
  const afterMonths = addMonthsUtc(addYearsUtc(acquisition, years), months);
  const days = utcDayDiff(disposal, afterMonths) + 1;

  return { years: Math.max(0, years), months: Math.max(0, months), days: Math.max(0, days) };
}

// ============================================================
// 환산취득가액
// ============================================================

/**
 * 환산취득가액 계산 (취득가 불명 시)
 * 공식: 양도가액 × (취득 당시 기준시가 ÷ 양도 당시 기준시가)
 * standardPriceAtTransfer === 0 → 0 반환 (방어)
 */
export function calculateEstimatedAcquisitionPrice(
  transferPrice: number,
  standardPriceAtAcquisition: number,
  standardPriceAtTransfer: number,
): number {
  return safeMultiplyThenDivide(
    transferPrice,
    standardPriceAtAcquisition,
    standardPriceAtTransfer,
  );
}

// ============================================================
// 상속·증여세 전용 유틸 (W1-D4~5)
// ============================================================

/**
 * 법정상속분 비율 계산 (민법 §1009·§1010)
 * 배우자 : 자녀 = 1.5 : 1 (기여분 무시, 단순 법정비율)
 *
 * @returns 각 상속인의 법정상속분 비율 (소수점) — 합계 = 1.0
 */
export function calcLegalShareRatios(heirs: Heir[]): Map<string, number> {
  const ratioMap = new Map<string, number>();

  // 단위: 배우자=1.5, 나머지=1
  const units: { id: string; unit: number }[] = heirs.map((h) => ({
    id: h.id,
    unit: h.relation === "spouse" ? 1.5 : 1,
  }));

  const totalUnits = units.reduce((sum, u) => sum + u.unit, 0);
  if (totalUnits === 0) return ratioMap;

  for (const { id, unit } of units) {
    ratioMap.set(id, unit / totalUnits);
  }
  return ratioMap;
}

/**
 * 미성년자 인적공제액 계산 (상증법 §20①2호)
 * 공식: (19 − 연령) × 10,000,000 — "19세가 될 때까지의 연수" (민법 §4 성년 19세)
 * §20③ "1년 미만의 기간은 1년으로 한다" → differenceInYears(만나이 floor) 산식이 자동 충족
 *   (예: 만 5년 9개월 → floor 5 → 19−5=14, 잔여 13.25년의 올림과 동치).
 * 19세 미만인 경우에만 적용. 연령은 만 나이.
 */
export function calcMinorPersonalDeduction(
  birthDate: string,
  baseDate: string,
): number {
  const birth = new Date(birthDate);
  const base = new Date(baseDate);
  // differenceInYears: 생일이 기준일 이후면 완성된 연도 수에서 1을 뺌 → 정확한 만 나이
  const age = differenceInYears(base, birth);
  if (age >= 19) return 0;
  return Math.max(0, 19 - age) * 10_000_000;
}

// calcDisabledPersonalDeduction (78−age 단순식) 제거 (2026-06-05, G3-c) —
// 장애인공제는 personal-deduction-calc.ts의 calcDisabledDeduction
// (성별·연령별 기대여명 — 상속개시일 현재 최신 생명표, life-expectancy.ts)로 일원화.

/**
 * 평가기간 필터 — 상증법 §60 ② 기준
 * 상속: 상속개시일 전후 6개월 이내
 * 증여: 증여일 전 6개월 ~ 후 3개월
 *
 * @param txDate 매매·감정 등이 발생한 날짜
 * @param baseDate 상속개시일 or 증여일
 * @param mode 'inheritance' (±6개월) | 'gift' (전6 / 후3개월)
 */
export function isWithinValuationPeriod(
  txDate: string,
  baseDate: string,
  mode: "inheritance" | "gift",
): boolean {
  const tx = new Date(txDate);
  const base = new Date(baseDate);

  if (mode === "inheritance") {
    const from = subMonths(base, 6);
    const to = addMonths(base, 6);
    return tx >= from && tx <= to;
  } else {
    const from = subMonths(base, 6);
    const to = addMonths(base, 3);
    return tx >= from && tx <= to;
  }
}

// ============================================================
// P0-3: 중과세 유예 판단
// ============================================================

/**
 * 양도일이 12의2 한시 배제 적용 시작일(2022.5.10.) **전**인가 — 그 전 양도분에는 한시 배제가 없다.
 *
 * 근거: 대통령령 제32654호(2022.5.31.) 부칙 제4조 「제167조의3제1항제12호의2, 제167조의4제3항제6호의2,
 * 제167조의10제1항제12호의2 및 제167조의11제1항제12호의 개정규정은 2022년 5월 10일 이후 주택을 양도하는
 * 경우부터 적용한다.」
 *
 * 🔴 이 하한을 seed `effective_date`(2022-05-10 행)에 맡기면 안 된다(E-14k). E-14n 전 다건 route는 세율을
 *    **과세기간 말일**로 한 번 읽어(`multi/route.ts`) 2022.1.1.~5.9. 양도분에도 유예 행이 골라져
 *    다건에서만 중과가 빠졌다(3주택 20억 실측 단건 1,328,497,500 · 다건 650,512,500).
 *    E-14n부터 다건도 자산별 양도일로 읽지만, 엔진을 다른 날짜의 세율로 부르는 호출자가 있어도 결과가
 *    같도록 이 하한은 엔진에 남긴다.
 *
 * 비교는 `YYYY-MM-DD` 문자열이다 — 엔진 날짜는 UTC 자정(`new Date("YYYY-MM-DD")`)이 규약이다.
 */
export function isBeforeSurchargeSuspensionStart(transferDate: Date): boolean {
  return transferDate.toISOString().slice(0, 10) < SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.start;
}

/**
 * 12의2 한시 배제의 보유 요건 — 「법 제95조제4항에 따른 **보유기간이 2년** … 이상인 주택」
 * (「소득세법 시행령」 §167의3①12의2 · §167의10①12의2 본문, MST 286211 실독).
 *
 * §95④ 보유기간은 초일(취득일)을 산입한다(`calculateHoldingPeriod` — 유형 C). 종전에는 엔진·화면이
 * `differenceInYears`(응당일 비교)를 따로 써 2년이 되는 날(응당일 전날) 양도를 2년 미만으로 봤다(E-11).
 * 엔진(`determineSurchargeExclusion`)·⑤ 화면 게이트(`isMultiHouseSurchargeSuppressed`·`GracePeriodSection`)가 이 함수 하나를 쓴다.
 */
export function meetsSurchargeSuspensionHolding(acquisitionDate: Date, transferDate: Date): boolean {
  return calculateHoldingPeriod(acquisitionDate, transferDate).years >= MULTI_HOUSE.SURCHARGE_SUSPENSION_MIN_HOLDING_YEARS;
}

interface SurchargeSpecialRules {
  surcharge_suspended: boolean;
  suspended_types?: string[];
  suspended_until?: string; // ISO date string 'YYYY-MM-DD'
}

/**
 * [P0-3] 중과세 유예 여부 런타임 판단.
 * DB special_rules.suspended_until을 기준일(양도일)과 비교하여 판단.
 * suspended_until이 없거나 기준일이 지났으면 유예 종료(중과세 적용).
 *
 * @param specialRules  DB tax_rates.special_rules (surcharge category)
 * @param referenceDate 양도일 (기준일)
 * @param surchargeType 'multi_house_2' | 'multi_house_3plus' 등
 */
export function isSurchargeSuspended(
  specialRules: SurchargeSpecialRules | null | undefined,
  referenceDate: Date,
  surchargeType: string,
): boolean {
  if (!specialRules?.surcharge_suspended) return false;
  // 하한(2022.5.10.) — 행의 effective_date가 아니라 부칙으로 판정한다(E-14k)
  if (isBeforeSurchargeSuspensionStart(referenceDate)) return false;

  // 해당 유형이 유예 대상인지 확인
  if (
    specialRules.suspended_types &&
    !specialRules.suspended_types.includes(surchargeType)
  ) {
    return false;
  }

  // 유예 종료일 확인 (날짜 포함: referenceDate <= suspended_until)
  if (!specialRules.suspended_until) return false;
  const suspendedUntil = new Date(specialRules.suspended_until);
  return referenceDate <= suspendedUntil;
}

// ============================================================
// 비주택 → 주택 용도변경 (「소득세법」 §95⑤·⑥ / 「소득세법 시행령」 §154⑤ 단서)
// ============================================================
//
// ⚠️ 게이트 상수를 여기 두는 이유 — `transfer-tax-helpers.ts`에 두면
//    `transfer-tax-exemption.ts`(R-2)가 import해야 하는데 helpers → exemption이
//    **단방향**이라 순환이 된다. `tax-utils.ts`는 양쪽이 이미 import해 순환이 없다.
//    (`legal-codes/transfer.ts`도 부적합 — `Date` export 선례 0건 + 800줄 초과.)
//
// ⚠️ 공제율 헬퍼 `calcConversionHoldingPct`는 **여기 둘 수 없다** — 정본 `calcLongTermRate`가
//    `transfer-tax-mixed-use-inheritance.ts`에 있고 그 파일이 `tax-utils`의 `applyRate`를
//    import하므로 순환이 된다. 별도 leaf `conversion-holding-pct.ts`에 있다.

/**
 * 「소득세법」 §95⑤·⑥ 적용 개시 — **2025-01-01 이후 양도분**.
 * 근거: 부칙 <법률 제19933호, 2023.12.31.> 제1조 단서 3호 · 제7조(적용례).
 *
 * 값은 `AMENDED_2025_TRANSFER_CUTOFF`(공익수용)와 같으나 **근거 법령이 무관**하므로
 * 공유하지 않고 별도 선언한다 — 한쪽 개정이 다른 쪽을 조용히 바꾸면 안 된다.
 *
 * 🔴 **UTC 자정(`…T00:00:00.000Z`)** 이다 — 엔진 날짜는 API `toDate`가 만든 UTC 자정 Date가 규약이라, 로컬 자정으로 선언하면
 *    서버 시간대가 UTC 서쪽(미주)일 때 2025-01-01 당일 양도(UTC 00:00)가 상수(로컬 자정 = UTC 05:00)보다 앞서 게이트에서 누락된다.
 */
export const LTHD_CONVERSION_95_5_CUTOFF = new Date("2025-01-01T00:00:00.000Z");

/**
 * 「소득세법 시행령」 제154조 제5항 **단서** 시행 — **2024-02-29 이후 양도분** (OH-59 정정).
 * 근거: 대통령령 제34265호(MST 260889) — **공포·시행 모두 2024-02-29**. 부칙 제1조 「이 영은 공포한
 * 날부터 시행한다」의 예외(2024-03-01)는 제3호 「별표 2의 개정규정」(근로소득 간이세액표)뿐이고,
 * 부칙 제2조~제19조에 §154⑤ 적용례가 없다 ⇒ 시행일 이후 양도분(계획서 §3.6 — 가장 방어적 해석).
 * 종전 값 2024-03-01은 별표 2의 시행일을 옮겨 적은 오기였다.
 * 직전 버전(대통령령 제34061호, 2024-01-01 시행)에는 단서가 없음을 이분 탐색으로 확인했다.
 */
export const CONVERSION_EXEMPTION_CUTOFF = new Date("2024-02-29T00:00:00.000Z");
