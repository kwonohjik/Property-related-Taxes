/**
 * 공익법인등 **운용소득** 사용의무 — 「상속세 및 증여세법」 §48②5호 → §78⑨1호
 *
 * · 사용기준금액 = 운용소득 × 비율 (상증령 §38⑤). 비율은 **운용소득이 발생한** 사업연도의 개시일로 정한다:
 *   70%(2000.1.1. 이후 개시, 대통령령 제16660호 부칙 §3②) → 80%(2022.1.1. 이후 개시, 제31446호 부칙 §1 단서·§4②)
 * · 실적·기준금액은 해당 + 직전 4개 사업연도의 5년 평균으로 계산할 수 있고(상증령 §38⑥), 각 연도에는
 *   그해의 비율을 적용한다(서면-2022-법인-3223·재산세과-768). 결손 연도 운용소득은 0(재산세과-273).
 * · 기준미달사용액 = 당해와 5년 평균이 **모두** 부족할 때 작은 금액(상증칙 별지 제25호의4서식 작성방법 2아).
 *   가산세는 그 10%, 나머지는 다음 사업연도 운용소득에 가산한다(같은 서식 2자 · 상증령 §38⑤ 후단).
 *
 * 입력 운용소득은 직전 이월분이 **이미 더해진** 금액(서식 ㉕)이다 — 여기서 다시 더하지 않는다.
 */

import { EXEMPTION } from "../legal-codes";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { applyRateFraction } from "../tax-utils";
import { applyLossExclusion, lossExclusionStep } from "./public-interest-loss-exclusion";
import { parseISO } from "../utc-date";
import type {
  OperatingIncomeClauseResult,
  OperatingIncomeRow,
  OperatingIncomeYear,
  OperatingUsePercent,
  PublicInterestPenaltyInput,
  PublicInterestStep,
} from "../types/public-interest-post-mgmt.types";

/** 80% 적용 시작 — 이 날 이후 개시 사업연도 */
const USE_80_FROM = "2022-01-01";
/** 지원 하한 — 그 전은 증여세 추징 체계·50% 구간이라 계산하지 않는다 */
export const OPERATING_MIN_START = "2001-01-01";
/** 5년 평균 지원 하한(해당 사업연도) — 그 전은 제17039호 부칙 §6의 3년 평균 특례 구간이다 */
export const OPERATING_AVERAGE_MIN_START = "2007-01-01";
const PENALTY_PERCENT = 10;

export function isRealIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime());
}

/** 사용기준비율 — 화면도 이 함수를 쓴다(판정 단일 소스). 형식이 맞는 날짜만 넘길 것 */
export function operatingUsePercent(incomeYearStart: string): OperatingUsePercent {
  return incomeYearStart >= USE_80_FROM ? 80 : 70;
}

const nonNegative = (n: number) => Math.max(0, Math.floor(n));

function toRow(year: OperatingIncomeYear): OperatingIncomeRow {
  if (!isRealIsoDate(year.incomeYearStart))
    throw new TaxCalculationError(TaxErrorCode.INVALID_DATE, "운용소득이 발생한 사업연도 개시일이 올바르지 않습니다.");
  if (year.incomeYearStart < OPERATING_MIN_START)
    throw new TaxCalculationError(TaxErrorCode.INVALID_DATE, "2001.1.1. 전에 개시한 사업연도는 계산하지 않습니다.");
  const income = nonNegative(year.income);
  const usePercent = operatingUsePercent(year.incomeYearStart);
  const { excluded, net } = applyLossExclusion(income, year.excludedAmount, `${year.incomeYearStart} 개시 사업연도의 운용소득`);
  return {
    incomeYearStart: year.incomeYearStart,
    income,
    excluded,
    usePercent,
    threshold: applyRateFraction(net, usePercent, 100),
    used: nonNegative(year.usedAmount),
  };
}

function averageRows(current: OperatingIncomeRow, priorYears: OperatingIncomeYear[]) {
  if (current.incomeYearStart < OPERATING_AVERAGE_MIN_START)
    throw new TaxCalculationError(TaxErrorCode.INVALID_DATE, "5년 평균은 2007.1.1. 이후 개시한 사업연도부터 계산합니다.");
  const rows = [...priorYears.map(toRow), current];
  if (rows.length !== 5)
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, "5년 평균에는 직전 4개 사업연도가 모두 필요합니다.");
  if (rows.some((r, i) => i > 0 && r.incomeYearStart <= rows[i - 1].incomeYearStart))
    throw new TaxCalculationError(TaxErrorCode.INVALID_DATE, "사업연도 개시일은 오래된 연도부터 순서대로여야 합니다.");
  const thresholdTotal = rows.reduce((sum, r) => sum + r.threshold, 0);
  const usedTotal = rows.reduce((sum, r) => sum + r.used, 0);
  // 합계 차액을 5로 나눠 **1회** 절사 — 평균을 각각 절사해 빼면 최대 1원 커진다
  const averageShortfall = Math.floor(Math.max(0, thresholdTotal - usedTotal) / 5);
  return { rows, thresholdTotal, usedTotal, averageShortfall };
}

export function calcOperatingIncomeClause(
  input: NonNullable<PublicInterestPenaltyInput["operatingIncome"]>,
): { result: OperatingIncomeClauseResult; steps: PublicInterestStep[]; warnings: string[] } {
  const current = toRow(input);
  const currentShortfall = Math.max(0, current.threshold - current.used);
  const fiveYear = input.fiveYearAverage.applies ? averageRows(current, input.fiveYearAverage.priorYears) : undefined;
  const shortfall = fiveYear ? Math.min(currentShortfall, fiveYear.averageShortfall) : currentShortfall;
  const basis: OperatingIncomeClauseResult["basis"] =
    shortfall === 0 ? "none" : fiveYear && fiveYear.averageShortfall < currentShortfall ? "fiveYearAverage" : "current";
  const penalty = applyRateFraction(shortfall, PENALTY_PERCENT, 100);
  const carryForward = shortfall - penalty;

  const n = (v: number) => v.toLocaleString("ko-KR");
  const exclusionSteps = (fiveYear ? fiveYear.rows : [current])
    .filter((row) => row.excluded > 0)
    .map((row) => lossExclusionStep(`1호 ${row.incomeYearStart} 개시 사업연도 운용소득`, row.income, row.excluded));
  const steps: PublicInterestStep[] = [
    ...exclusionSteps,
    {
      label: "1호 운용소득 사용기준금액",
      formula:
        `운용소득 ${n(current.income - current.excluded)}${current.excluded > 0 ? "(§38⑨ 차감 후)" : ""} × ${current.usePercent}%` +
        (current.usePercent === 80 ? " (2022.1.1. 이후 개시 사업연도)" : " (2022.1.1. 전 개시 사업연도)"),
      amount: current.threshold,
      legalBasis: EXEMPTION.PUBLIC_INTEREST_USE_THRESHOLD,
    },
    {
      label: "1호 해당 사업연도 미달액",
      formula: `사용기준금액 ${n(current.threshold)} − 사용실적 ${n(current.used)} (음수면 0)`,
      amount: currentShortfall,
      legalBasis: EXEMPTION.PUBLIC_INTEREST_USE_THRESHOLD,
    },
  ];
  if (fiveYear)
    steps.push({
      label: "1호 5년 평균 미달액",
      formula: `(5년 사용기준금액 합계 ${n(fiveYear.thresholdTotal)} − 5년 사용실적 합계 ${n(fiveYear.usedTotal)}) ÷ 5 (음수면 0)`,
      amount: fiveYear.averageShortfall,
      legalBasis: EXEMPTION.PUBLIC_INTEREST_USE_AVERAGE,
    });
  steps.push(
    {
      label: "1호 가산세",
      formula: `기준미달사용액 ${n(shortfall)}${fiveYear ? " (두 미달액 중 작은 금액)" : ""} × ${PENALTY_PERCENT}%`,
      amount: penalty,
      legalBasis: EXEMPTION.PUBLIC_INTEREST_PENALTY,
    },
    {
      label: "다음 사업연도 운용소득에 가산할 금액",
      formula: `기준미달사용액 ${n(shortfall)} − 1호 가산세 ${n(penalty)}`,
      amount: carryForward,
      legalBasis: EXEMPTION.PUBLIC_INTEREST_USE_THRESHOLD,
    },
  );

  const warnings: string[] = [];
  if (!fiveYear)
    warnings.push("5년 평균(상증령 §38⑥)은 적용하지 않았습니다 — 사업개시 후 5년이 지났다면 선택할 수 있습니다.");

  return {
    result: { ...current, shortfall, penalty, currentShortfall, fiveYear, basis, carryForward },
    steps,
    warnings,
  };
}
