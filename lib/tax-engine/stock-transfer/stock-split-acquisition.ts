/**
 * 주식 양도세 — 분할로 취득한 주식의 1주당 취득원가 (소득세법 시행령 §163①5호 · 집행기준 97-163-9) — 무의존 leaf
 *
 * 영 §163①5호: 분할로 취득하는 주식의 1주당 취득원가 = 분할 당시 보유하던 분할법인 주식을 취득하는 데 소요된 총금액
 * (법인세법 §16①6호 금액은 더하고 분할대가 중 금전이나 그 밖의 재산가액의 합계액은 뺀 금액) ÷ 분할로 취득하는 주식 수.
 * 존속분할의 「감소분 안분」(분할 전 취득비용 × 감소 주식수 ÷ 분할 전 보유 주식수)은 집행기준 97-163-9 사례의 산식이며
 * 법령상 단서는 소득세법 §17②6호 괄호(「소각 등으로 감소된 주식에 한정」)다 — KoreanLaw 실독 2026-12-12.
 *
 *   감소분 취득비용 = floor(분할 전 취득비용 × 감소 주식수 ÷ 분할 전 보유 주식수)   ← safeMultiplyThenDivide (곱이 2^53 초과 가능)
 *   총금액          = 감소분 취득비용 + 의제배당액 − 금전 등
 *   1주당           = floor(총금액 ÷ 교부받은 주식수)
 *
 * ⚠️ 끝수 처리(두 번의 절사)의 법령 근거는 확인 필요다 — 기존 관행(1주당 floor)을 승계한 것이다(계획서 Q-9).
 * 엔진은 분할의 적격 여부·의제배당을 계산하지 않는다(Q-5) — 의제배당액·금전 등은 사용자 입력이다.
 *
 * 범위·값 판정은 `splitAcquisitionInputIssue` 하나다 — 엔진 · ⑫ refine · ⑧ validate가 같은 함수를 쓴다.
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { STOCK } from "../legal-codes/stock";
import type {
  SplitAcquisitionDetail,
  SplitAcquisitionInput,
  SplitAcquisitionIssue,
  SplitAcquisitionResult,
} from "./types/stock-split-acquisition.types";

const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isNonNegInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** 미입력(undefined) = 0 으로 읽은 입력 6필드 — 가산·차감 두 칸만 빈칸 = 0(「해당 없음」이 명확) */
export function normalizeSplitAcquisitionInput(input: SplitAcquisitionInput): Required<SplitAcquisitionInput> {
  return {
    preSplitTotalCost: input.preSplitTotalCost,
    preSplitShares: input.preSplitShares,
    reducedShares: input.reducedShares,
    deliveredShares: input.deliveredShares,
    deemedDividendAmount: input.deemedDividendAmount ?? 0,
    cashReceived: input.cashReceived ?? 0,
  };
}

/**
 * 입력 판정 — 정상이면 null. 필수 4종은 양의 정수(분할 전 취득비용은 0 이상 정수),
 * 감소 주식수 ≤ 분할 전 보유 주식수, 총금액 ≥ 0.
 * 필드 타입이 어긋난 값(문자열·NaN 등)도 같은 코드로 막는다.
 */
export function splitAcquisitionInputIssue(input: Partial<SplitAcquisitionInput>): SplitAcquisitionIssue | null {
  if (!isNonNegInt(input.preSplitTotalCost)) {
    return { code: "pre_split_total_cost", field: "preSplitTotalCost", message: "분할 전 주식 취득비용을 0 이상의 정수(원)로 입력하세요" };
  }
  if (!isPositiveInt(input.preSplitShares)) {
    return { code: "pre_split_shares", field: "preSplitShares", message: "분할 전 보유 주식수를 1 이상의 정수(주)로 입력하세요" };
  }
  if (!isPositiveInt(input.reducedShares)) {
    return { code: "reduced_shares", field: "reducedShares", message: "분할로 감소한 주식수를 1 이상의 정수(주)로 입력하세요(소멸분할이면 분할 전 보유 주식수와 같습니다)" };
  }
  if (!isPositiveInt(input.deliveredShares)) {
    return { code: "delivered_shares", field: "deliveredShares", message: "분할로 교부받은 주식수를 1 이상의 정수(주)로 입력하세요" };
  }
  if (input.deemedDividendAmount !== undefined && !isNonNegInt(input.deemedDividendAmount)) {
    return { code: "deemed_dividend_amount", field: "deemedDividendAmount", message: "분할 시 과세된 의제배당액은 0 이상의 정수(원)여야 합니다" };
  }
  if (input.cashReceived !== undefined && !isNonNegInt(input.cashReceived)) {
    return { code: "cash_received", field: "cashReceived", message: "분할대가 중 금전 등은 0 이상의 정수(원)여야 합니다" };
  }
  if (input.reducedShares > input.preSplitShares) {
    return { code: "reduced_over_pre_split", field: "reducedShares", message: "분할로 감소한 주식수는 분할 전 보유 주식수를 넘을 수 없습니다" };
  }
  if (computeTotalCost(input as SplitAcquisitionInput).totalCost < 0) {
    return { code: "negative_total_cost", field: "cashReceived", message: "분할대가 중 금전 등이 감소분 취득비용과 의제배당액의 합을 넘어 취득원가가 음수가 됩니다" };
  }
  return null;
}

function computeTotalCost(input: SplitAcquisitionInput): { reducedPartCost: number; totalCost: number } {
  const n = normalizeSplitAcquisitionInput(input);
  const reducedPartCost = safeMultiplyThenDivide(n.preSplitTotalCost, n.reducedShares, n.preSplitShares);
  return { reducedPartCost, totalCost: reducedPartCost + n.deemedDividendAmount - n.cashReceived };
}

/** 1주당 취득원가 산출 — 입력이 범위 밖이면 `TaxCalculationError`(⑧·⑫가 먼저 막는다) */
export function resolveSplitAcquisition(input: SplitAcquisitionInput): SplitAcquisitionResult {
  const issue = splitAcquisitionInputIssue(input);
  if (issue) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, `분할 취득 주식 취득원가(소득세법 시행령 §163①5호): ${issue.message}`);
  }
  const n = normalizeSplitAcquisitionInput(input);
  const { reducedPartCost, totalCost } = computeTotalCost(input);
  const perShareCost = Math.floor(totalCost / n.deliveredShares);
  // 곱이 2^53을 넘을 수 있어 나머지는 BigInt로 정확히 본다
  const reducedRemainder = (BigInt(n.preSplitTotalCost) * BigInt(n.reducedShares)) % BigInt(n.preSplitShares) !== 0n;
  const hasRemainder = reducedRemainder || totalCost % n.deliveredShares !== 0;
  return {
    reducedPartCost,
    totalCost,
    perShareCost,
    hasRemainder,
    appliedRules: [STOCK.ENFORCEMENT_DECREE_163_1_5_SPLIT, STOCK.SECTION_17_2_6_SPLIT_DEEMED_DIVIDEND, STOCK.EXEC_STANDARD_97_163_9],
  };
}

/** 산출 + 입력 echo — 단건·lot 결과 카드용 */
export function buildSplitAcquisitionDetail(input: SplitAcquisitionInput, lotId?: string): SplitAcquisitionDetail {
  return { ...resolveSplitAcquisition(input), input: normalizeSplitAcquisitionInput(input), ...(lotId !== undefined ? { lotId } : {}) };
}

/**
 * 폼·API 어느 쪽이든 「산출 가능한 입력」이면 1주당 값을, 아니면 undefined — ④ body가 쓴다(예외 없음).
 * 반환값은 표시·전송용 파생이며 엔진은 항상 입력 6필드에서 다시 산출한다.
 */
export function trySplitAcquisitionPerShare(input: Partial<SplitAcquisitionInput>): number | undefined {
  if (splitAcquisitionInputIssue(input) !== null) return undefined;
  return resolveSplitAcquisition(input as SplitAcquisitionInput).perShareCost;
}

/**
 * lot 축 단일 판정 — 이 lot의 분할 취득 입력이 **실제로 쓰이는가**: 취득원인 합병·분할 ∧ 입력 있음 ∧ 취득가액 실가 모드.
 * 단건 게이트(`activeSplitAcquisition`)와 같은 규약이며, 엔진(`resolveSplitAcquisitionLots`)과 ⑫ lot refine이 이 함수 하나를 쓴다.
 */
export function activeLotSplitAcquisition(
  lot: { acquisitionCause?: string; splitAcquisition?: SplitAcquisitionInput },
  acquisitionMode: string | undefined,
): SplitAcquisitionInput | undefined {
  if (acquisitionMode !== "actual" || lot.acquisitionCause !== "merger_split") return undefined;
  return lot.splitAcquisition;
}

/**
 * lot 주식수 상한 판정 — 분할로 교부받은 주식수보다 많이 보유할 수는 없다. 일부 양도 후 남은 잔량 lot(≤ 교부주식수)은 허용한다.
 * 엔진 · ⑫ lot refine · ⑧ validate · ⑤ 경고가 이 함수 하나를 쓴다(값이 정수가 아니면 판정 보류 = false — 다른 검증이 막는다).
 */
export function splitLotSharesExceedDelivered(lotShares: number | undefined, deliveredShares: number | undefined): boolean {
  return lotShares !== undefined && deliveredShares !== undefined && lotShares > deliveredShares;
}

/** 위 판정이 true일 때의 공통 사유(엔진 throw · ⑫ · ⑧이 앞에 자기 접두어를 붙인다) */
export function splitLotSharesExceedMessage(lotShares: number, deliveredShares: number): string {
  return `분할로 교부받은 주식수(${deliveredShares.toLocaleString("ko-KR")})보다 많이 보유할 수 없습니다 — lot 주식수 ${lotShares.toLocaleString("ko-KR")}`;
}
