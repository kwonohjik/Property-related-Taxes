"use client";

/** §78⑨3호 — 직접 공익목적사업 사용실적의 5년 평균 입력 (상증령 §38⑲) */

import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { isClause3AverageAvailable } from "@/lib/tax-engine/deductions/public-interest-penalty";
import { isRealIsoDate } from "@/lib/tax-engine/deductions/public-interest-penalty-operating";
import { AmountField } from "./AmountField";

export interface MandatoryAverageForm {
  use: boolean;
  /** [0] = 1년 전 … [3] = 4년 전 사업연도의 사용액 */
  prior: string[];
}

export const INITIAL_MANDATORY_AVERAGE: MandatoryAverageForm = { use: false, prior: ["", "", "", ""] };

/** 개시일이 2024.1.1. 전이면 토글 상태가 남아 있어도 적용하지 않는다 */
const isAverageOn = (form: MandatoryAverageForm, fiscalYearStart: string) =>
  form.use && isClause3AverageAvailable(fiscalYearStart);

export function getMandatoryAverageMissing(form: MandatoryAverageForm, fiscalYearStart: string): string[] {
  if (!isAverageOn(form, fiscalYearStart)) return [];
  return form.prior.flatMap((v, i) => (v.trim() === "" ? [`5년 평균: ${i + 1}년 전 사업연도 사용액을 입력하세요 (없으면 0)`] : []));
}

/** `getMandatoryAverageMissing`이 빈 배열일 때만 부른다 */
export function toPriorUsedForAverage(form: MandatoryAverageForm, fiscalYearStart: string): number[] | undefined {
  return isAverageOn(form, fiscalYearStart) ? form.prior.map(parseAmount) : undefined;
}

export function MandatoryAverageFields({
  form,
  onChange,
  fiscalYearStart,
}: {
  form: MandatoryAverageForm;
  onChange: (next: MandatoryAverageForm) => void;
  fiscalYearStart: string;
}) {
  if (!isClause3AverageAvailable(fiscalYearStart)) {
    if (!isRealIsoDate(fiscalYearStart)) return null;
    return (
      <p className="text-caption text-muted-foreground" data-testid="pn-md-five-year-unavailable">
        2024.1.1. 전에 개시한 사업연도에는 사용액의 5년 평균 규정이 없습니다(대통령령 제34267호 부칙 §3).
      </p>
    );
  }
  return (
    <ToggleCard
      tone="rose"
      title="사용액을 5년 평균으로도 계산 (상증령 §38⑲)"
      description="공익목적사업 개시 후 5년이 지난 경우 선택합니다. 해당 사업연도 사용액과 직전 4개 사업연도를 더한 5년 평균 중 큰 금액을 사용실적으로 봅니다. 기준금액은 평균하지 않습니다."
      checked={form.use}
      onCheckedChange={(use) => onChange({ ...form, use })}
      data-testid="pn-md-five-year"
    >
      <div className="space-y-3">
        {form.prior.map((value, i) => (
          <AmountField
            key={i}
            label={`${i + 1}년 전 사업연도 사용액`}
            value={value}
            onChange={(v) => onChange({ ...form, prior: form.prior.map((p, k) => (k === i ? v : p)) })}
            testId={`pn-md-prior-${i + 1}`}
          />
        ))}
      </div>
    </ToggleCard>
  );
}
