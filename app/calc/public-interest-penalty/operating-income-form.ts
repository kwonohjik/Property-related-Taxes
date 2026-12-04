/** §78⑨1호 운용소득 입력 — 화면 상태·검증·엔진 입력 변환(순수) */

import { parseAmount } from "@/lib/calc/number-parse";
import {
  OPERATING_AVERAGE_MIN_START,
  OPERATING_MIN_START,
  isRealIsoDate,
} from "@/lib/tax-engine/deductions/public-interest-penalty-operating";
import { lossExclusionError } from "@/lib/tax-engine/deductions/public-interest-loss-exclusion";
import type { OperatingIncomeYear, PublicInterestPenaltyInput } from "@/lib/tax-engine/types/public-interest-post-mgmt.types";

export interface OperatingYearForm {
  startDate: string;
  income: string;
  used: string;
  /** §38⑨ 차감액 — `useExclusion`일 때만 쓴다 */
  excluded: string;
}

export interface OperatingForm {
  current: OperatingYearForm;
  useFiveYear: boolean;
  useExclusion: boolean;
  /** [0] = 1년 전 … [3] = 4년 전 (화면 표시 순서) */
  prior: OperatingYearForm[];
}

const EMPTY_YEAR: OperatingYearForm = { startDate: "", income: "", used: "", excluded: "" };

export const INITIAL_OPERATING_FORM: OperatingForm = {
  current: EMPTY_YEAR,
  useFiveYear: false,
  useExclusion: false,
  prior: [EMPTY_YEAR, EMPTY_YEAR, EMPTY_YEAR, EMPTY_YEAR],
};

/** 빈칸과 「-」만 친 상태는 미입력이다 — 0은 유효값 */
const isBlank = (v: string) => v.trim() === "" || v.trim() === "-";

function yearMissing(year: OperatingYearForm, label: string, useExclusion: boolean): string[] {
  const out: string[] = [];
  if (!isRealIsoDate(year.startDate)) out.push(`${label}: 사업연도 개시일을 입력하세요`);
  else if (year.startDate < OPERATING_MIN_START) out.push(`${label}: 2001.1.1. 이후 개시한 사업연도만 계산합니다`);
  if (isBlank(year.income)) out.push(`${label}: 운용소득을 입력하세요`);
  if (isBlank(year.used)) out.push(`${label}: 사용실적을 입력하세요 (없으면 0)`);
  if (useExclusion) {
    if (isBlank(year.excluded)) out.push(`${label}: §38⑨ 차감액을 입력하세요 (없으면 0)`);
    const error = lossExclusionError(parseAmount(year.excluded), parseAmount(year.income), "운용소득");
    if (error) out.push(`${label}: ${error}`);
  }
  return out;
}

/** 계산을 막는 사유 목록 — 버튼 활성과 안내가 함께 쓴다 */
export function getOperatingMissing(form: OperatingForm): string[] {
  const out = yearMissing(form.current, "해당 사업연도", form.useExclusion);
  if (!form.useFiveYear) return out;
  if (isRealIsoDate(form.current.startDate) && form.current.startDate < OPERATING_AVERAGE_MIN_START)
    out.push("5년 평균은 2007.1.1. 이후 개시한 사업연도부터 계산합니다");
  let newer = form.current.startDate;
  form.prior.forEach((year, i) => {
    const label = `${i + 1}년 전`;
    out.push(...yearMissing(year, label, form.useExclusion));
    if (isRealIsoDate(year.startDate) && isRealIsoDate(newer) && year.startDate >= newer)
      out.push(`${label}: 개시일이 다음 사업연도보다 앞서야 합니다`);
    newer = year.startDate;
  });
  return out;
}

const toYear = (f: OperatingYearForm, useExclusion: boolean): OperatingIncomeYear => ({
  incomeYearStart: f.startDate,
  income: parseAmount(f.income),
  usedAmount: parseAmount(f.used),
  excludedAmount: useExclusion ? parseAmount(f.excluded) : undefined,
});

/** `getOperatingMissing`이 빈 배열일 때만 부른다 */
export function toOperatingInput(form: OperatingForm): NonNullable<PublicInterestPenaltyInput["operatingIncome"]> {
  return {
    ...toYear(form.current, form.useExclusion),
    // 엔진은 오래된 → 직전 순
    fiveYearAverage: form.useFiveYear ? { applies: true, priorYears: form.prior.map((y) => toYear(y, form.useExclusion)).reverse() } : { applies: false },
  };
}
