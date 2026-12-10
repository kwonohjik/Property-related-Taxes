/**
 * §63②3호 상장법인 증자 신주(미상장) 평가 — 배당차액 산출·차감
 *
 * 상증법 §63②3호: 거래소에 상장된 법인의 주식 중 그 법인의 증자로 취득한 새로운 주식으로서
 *   평가기준일 현재 상장되지 아니한 주식. (제1항제1호에도 불구하고 대통령령 방법.)
 * 상증령 §57③: 평가 = (상장 동일 법인 주식의 법 §63①1호가목 평가액) − 재정경제부령 배당차액.
 * 시행규칙 §18②: 배당차액 = 주식등 1주당 액면가액 × 직전기 배당률 ×
 *   (신주발행일이 속하는 사업연도개시일부터 배당기산일 전일까지의 일수 ÷ 365).
 *   다만 정관상 신주의 배당기산일을 평가기준일 현재 상장된 같은 법인 주식과 동일하게 정하면 제외(= 0).
 *   (집행기준 63-57-2 동일. KoreanLaw 2026-12-10 — 1999.5.7.·2000.12.18.·2011.7.29.·2026.3.20. 시행본의 산식·단서 동일.)
 *
 * 별지 상장주식 평가조서(갑) 체인: ⑫ 직전기 배당액 = 액면 × ⑪, ⑭ 일수, ⑮ 배당차액 = ⑫ × ⑭ / 365.
 *   끝수: 법령에 규정이 없어 별지 체인대로 ⑫·⑮를 각각 원 미만 절사한다 (확인 필요).
 *
 * 입력은 사용자 직접 입력 배당차액이 아니라 액면가·직전기 배당률·사업연도개시일·배당기산일이다.
 *   누락·모순은 자동 보정하지 않고 error로 돌려준다 (자동 fallback 금지).
 */

import { applyRate, safeMultiplyThenDivide } from "../tax-utils";
import { differenceInCalendarDays } from "../utc-date";
import { toOptionalDate } from "@/lib/api/date-coerce";

/** 시행규칙 §18② 분모 */
const DIVIDEND_DIFFERENCE_DENOMINATOR = 365;
/**
 * 일수 상한 — 분모 365가 사업연도 1개를 전제한다. 신주발행일(주금납입일)이 사업연도 마지막 날이면
 * 배당기산일이 다음 사업연도 개시일이라 일수가 365(윤년 366)까지 나온다. 그 이상은 입력 오류다 (확인 필요).
 */
export const DIVIDEND_DIFFERENCE_MAX_DAYS = 366;

/** 오류가 가리키는 입력 칸 — Zod issue path용 */
export type DividendDifferenceField =
  | "faceValuePerShare"
  | "priorDividendRate"
  | "dividendFiscalYearStartDate"
  | "dividendBaseDate";

export interface DividendDifferenceInput {
  /** 주식등 1주당 액면가액 (원) */
  faceValuePerShare?: number;
  /** 직전기 배당률 (소수 — 0.05 = 5%, 0 허용) */
  priorDividendRate?: number;
  /** 신주발행일이 속하는 사업연도개시일 (키 이름은 EstateItem과 같다 — 아이템을 그대로 넘겨도 된다) */
  dividendFiscalYearStartDate?: Date | string;
  /** 배당기산일 (주금납입 다음날) */
  dividendBaseDate?: Date | string;
  /** §18② 단서 — 배당기산일을 기존 상장주식과 동일하게 정함 → 배당차액 제외 */
  dividendBaseDateSameAsListed?: boolean;
}

export type DividendDifferenceResult =
  | {
      ok: true;
      /** ⑫ 직전기 배당액 (원/주) — 액면 × ⑪ 원 미만 절사. 액면·배당률이 없으면 0 */
      priorDividendAmount: number;
      /** ⑭ 사업연도개시일부터 배당기산일 전일까지의 일수. 단서 시 0 */
      days: number;
      /** ⑮ 배당차액 (원/주). 단서 시 0 */
      dividendDifference: number;
    }
  | { ok: false; error: string; field: DividendDifferenceField };

/**
 * 배당차액 산출 (시행규칙 §18②). 검증(⑧)·Zod(⑫)·엔진·화면 미리보기가 모두 이 함수를 쓴다 (단일 소스).
 */
export function calcDividendDifferenceSection18_2(input: DividendDifferenceInput): DividendDifferenceResult {
  const face = input.faceValuePerShare;
  const rate = input.priorDividendRate;
  const hasFace = face != null && face > 0;
  const hasRate = rate != null && rate >= 0;
  const priorDividendAmount = hasFace && hasRate ? applyRate(face, rate) : 0;

  // §18② 단서 — 배당기산일이 같으면 배당차액 제외 (일수·사업연도개시일 불필요)
  if (input.dividendBaseDateSameAsListed) {
    return { ok: true, priorDividendAmount, days: 0, dividendDifference: 0 };
  }

  if (!hasFace) return { ok: false, error: "§63②3호 — 1주당 액면가 입력 필요", field: "faceValuePerShare" };
  if (!hasRate) return { ok: false, error: "§63②3호 — 직전기 배당률 입력 필요 (0 허용)", field: "priorDividendRate" };
  const fiscalYearStart = toOptionalDate(input.dividendFiscalYearStartDate);
  if (!fiscalYearStart) {
    return {
      ok: false,
      error: "§63②3호 — 신주발행일이 속하는 사업연도개시일 입력 필요 (시행규칙 §18② 배당차액 일수)",
      field: "dividendFiscalYearStartDate",
    };
  }
  const baseDate = toOptionalDate(input.dividendBaseDate);
  if (!baseDate) return { ok: false, error: "§63②3호 — 배당기산일 또는 '상장일자 동일' 토글 필요", field: "dividendBaseDate" };

  const days = differenceInCalendarDays(baseDate, fiscalYearStart);
  if (days < 0) {
    return {
      ok: false,
      error: "§63②3호 — 사업연도개시일이 배당기산일보다 늦을 수 없습니다",
      field: "dividendFiscalYearStartDate",
    };
  }
  if (days > DIVIDEND_DIFFERENCE_MAX_DAYS) {
    return {
      ok: false,
      error: `§63②3호 — 사업연도개시일부터 배당기산일 전일까지가 ${DIVIDEND_DIFFERENCE_MAX_DAYS}일을 넘습니다. 신주발행일이 속하는 사업연도의 개시일인지 확인하세요`,
      field: "dividendFiscalYearStartDate",
    };
  }

  return {
    ok: true,
    priorDividendAmount,
    days,
    dividendDifference: safeMultiplyThenDivide(priorDividendAmount, days, DIVIDEND_DIFFERENCE_DENOMINATOR),
  };
}

/**
 * §63②3호 1주당 평가액 — 령 §57③: 가목 평가액(상장 동일 법인 전후 2개월 평균) − 배당차액. 0 하한.
 *
 * @param listedAvgPerShare §63①1호가목 평가액 (원/주)
 * @param dividendDifference `calcDividendDifferenceSection18_2`의 ⑮ (원/주)
 */
export function applyCapitalIncreaseShareValuation(
  listedAvgPerShare: number,
  dividendDifference: number,
): number {
  return Math.max(0, Math.floor(listedAvgPerShare) - dividendDifference);
}
