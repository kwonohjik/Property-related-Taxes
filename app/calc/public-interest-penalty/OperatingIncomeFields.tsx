"use client";

/** §78⑨1호 운용소득 입력 — 해당 사업연도 → (선택) 5년 평균의 직전 4개 사업연도 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import {
  OPERATING_MIN_START,
  isRealIsoDate,
  operatingUsePercent,
} from "@/lib/tax-engine/deductions/public-interest-penalty-operating";
import { AmountField } from "./AmountField";
import { LOSS_EXCLUSION_DESCRIPTION } from "./LossExclusionFields";
import type { OperatingForm, OperatingYearForm } from "./operating-income-form";

function ratioText(startDate: string): string {
  if (!isRealIsoDate(startDate)) return "개시일을 입력하면 사용기준비율이 정해집니다.";
  if (startDate < OPERATING_MIN_START) return "2001.1.1. 전에 개시한 사업연도는 계산하지 않습니다.";
  const percent = operatingUsePercent(startDate);
  return `사용기준비율 ${percent}% (2022.1.1. ${percent === 80 ? "이후" : "전"} 개시 사업연도)`;
}

function YearFields({
  year,
  onChange,
  prefix,
  idPrefix,
  dateHint,
  incomeHint,
  usedHint,
  showExcluded,
}: {
  year: OperatingYearForm;
  onChange: (patch: Partial<OperatingYearForm>) => void;
  /** 입력칸 이름 앞머리 — 연도별 칸의 접근성 이름이 겹치지 않게 한다 */
  prefix: string;
  idPrefix: string;
  dateHint?: string;
  incomeHint?: string;
  usedHint?: string;
  showExcluded: boolean;
}) {
  const labelId = `${idPrefix}-date-label`;
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <span id={labelId} className="block text-sm font-medium">
          {prefix}운용소득이 발생한 사업연도 개시일
        </span>
        {dateHint && <span className="block text-caption text-muted-foreground">{dateHint}</span>}
        <DateInput
          value={year.startDate}
          onChange={(v) => onChange({ startDate: v })}
          data-testid={`${idPrefix}-start-date`}
          aria-labelledby={labelId}
        />
        <p className="text-caption font-medium" data-testid={`${idPrefix}-ratio`}>
          {ratioText(year.startDate)}
        </p>
      </div>
      <AmountField
        label={`${prefix}운용소득`}
        hint={incomeHint}
        value={year.income}
        onChange={(v) => onChange({ income: v })}
        testId={idPrefix === "pn-op" ? "pn-operating-income" : `${idPrefix}-income`}
        allowNegative
      />
      <AmountField
        label={`${prefix}1년 이내 사용실적`}
        hint={usedHint}
        value={year.used}
        onChange={(v) => onChange({ used: v })}
        testId={idPrefix === "pn-op" ? "pn-operating-used" : `${idPrefix}-used`}
      />
      {showExcluded && (
        <AmountField
          label={`${prefix}§38⑨ 차감액`}
          hint="이 사업연도 운용소득 중 사용할 수 없게 된 금액 (없으면 0)"
          value={year.excluded}
          onChange={(v) => onChange({ excluded: v })}
          testId={`${idPrefix}-excluded`}
        />
      )}
    </div>
  );
}

export function OperatingIncomeFields({ form, onChange }: { form: OperatingForm; onChange: (next: OperatingForm) => void }) {
  const patchPrior = (index: number, patch: Partial<OperatingYearForm>) =>
    onChange({ ...form, prior: form.prior.map((y, i) => (i === index ? { ...y, ...patch } : y)) });

  return (
    <div className="space-y-3">
      <ToggleCard
        tone="amber"
        variant="chip"
        title="운용소득에서 §38⑨ 차감"
        description={LOSS_EXCLUSION_DESCRIPTION}
        checked={form.useExclusion}
        onCheckedChange={(v) => onChange({ ...form, useExclusion: v })}
        data-testid="pn-op-exclusion"
      />

      <ToneCard tone="sky" sectionNum={1} title="해당 사업연도" bodyClassName="space-y-3">
        <YearFields
          year={form.current}
          showExcluded={form.useExclusion}
          onChange={(patch) => onChange({ ...form, current: { ...form.current, ...patch } })}
          prefix=""
          idPrefix="pn-op"
          dateHint="신고서식(별지 제25호의4)의 「해당 사업연도」 열이라면 그 직전 사업연도입니다."
          incomeHint="상증령 §38⑤ — 수익사업·수익 원천 사용 소득에서 법인세 등·이월결손금을 뺀 금액에 직전 미달사용액(가산세 차감)을 더한 값입니다(직전 신고서식의 ㉕ 해당 사업연도 운용소득). 결손이면 음수로 입력합니다(0으로 봅니다)."
          usedHint="그 소득이 발생한 사업연도 종료일부터 1년 이내에 정관상 공익목적에 직접 사용한 금액(운용소득에 포함한 손금산입 고유목적사업비 포함, 수익용 재산 취득액 제외). 이 사업연도분만 입력합니다."
        />
      </ToneCard>

      <ToggleCard
        tone="sky"
        title="5년 평균으로 계산 (상증령 §38⑥)"
        description="사업개시 후 5년이 지난 경우 선택합니다. 사용실적과 기준금액을 모두 평균하며, 해당 사업연도와 5년 평균이 모두 미달할 때만 위반이고 작은 금액을 적용합니다."
        checked={form.useFiveYear}
        onCheckedChange={(v) => onChange({ ...form, useFiveYear: v })}
        data-testid="pn-op-five-year"
      />

      {form.useFiveYear &&
        form.prior.map((year, i) => (
          <ToneCard key={i} tone="sky" sectionNum={i + 2} title={`${i + 1}년 전 사업연도`} bodyClassName="space-y-3">
            <YearFields year={year} showExcluded={form.useExclusion} onChange={(patch) => patchPrior(i, patch)} prefix={`${i + 1}년 전 `} idPrefix={`pn-op-prior-${i + 1}`} />
          </ToneCard>
        ))}
    </div>
  );
}
