"use client";

/**
 * 1세대 1주택 세액공제의 「최초 취득일」과 「거주한 기간」 — 1세대 1주택자·부부 공동명의 특례·§8⑤ 의제 카드가 함께 쓴다.
 * 거주한 기간은 2027 귀속부터(종합부동산세법 §9⑧). 노출 술어는 residenceYearsApplies(④ API·⑧ 검증·Zod와 공용).
 */
import { DateInput } from "@/components/ui/date-input";
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { HoldingPeriodHint } from "@/components/calc/comprehensive/HoldingPeriodHint";
import { residenceYearsApplies } from "@/lib/calc/comprehensive-residence";
import { HOLDING_CREDIT_LAST_YEAR } from "@/lib/tax-engine/comprehensive-period-credit";
import type { ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";

function holdingHint(year: number, asksResidence: boolean): string {
  if (!asksResidence) return "5년 이상: 20%, 10년: 40%, 15년: 50% (고령자공제 합산 최대 80%)";
  return year <= HOLDING_CREDIT_LAST_YEAR
    ? "5년 이상: 10%, 10년: 20%, 15년: 25% — 거주기간 공제율과 비교해 높은 쪽을 적용 (§9⑨)"
    : "2028년 귀속부터 보유기간에 따른 공제는 없습니다. 직전연도 세액 계산에 씁니다";
}

export function PeriodCreditFields({
  assessmentYear,
  labelPrefix = "",
  formData,
  onChange,
}: {
  assessmentYear: number;
  labelPrefix?: string;
  formData: Pick<ComprehensiveFormData, "acquisitionDate" | "oneHouseResidenceYears">;
  onChange: (data: Partial<ComprehensiveFormData>) => void;
}) {
  const asksResidence = residenceYearsApplies({ assessmentYear, isCorporate: false, isOneHouseTreatment: true });
  const purpose = !asksResidence
    ? "장기보유 세액공제용"
    : assessmentYear <= HOLDING_CREDIT_LAST_YEAR
    ? "보유기간 세액공제용"
    : "보유기간 확인용";
  const years = formData.oneHouseResidenceYears;
  return (
    <>
      <div className="space-y-1.5">
        <label className="block text-sm font-medium">
          {labelPrefix}최초 취득일 ({purpose})
        </label>
        <DateInput value={formData.acquisitionDate} onChange={(v) => onChange({ acquisitionDate: v })} />
        <p className="text-xs text-muted-foreground">{holdingHint(assessmentYear, asksResidence)}</p>
        <HoldingPeriodHint assessmentYear={assessmentYear} />
      </div>
      {asksResidence && (
        <div className="space-y-1.5" data-testid="one-house-residence-years">
          <label className="block text-sm font-medium" htmlFor="one-house-residence-years-input">
            이 주택에 거주한 기간 (만 연수) <span className="text-destructive">*</span>
          </label>
          <IntegerInput
            id="one-house-residence-years-input"
            allowEmpty
            placeholder="보유기간 중 거주한 만 연수"
            value={years === "" ? undefined : Number(years)}
            onChange={(v) => onChange({ oneHouseResidenceYears: v === undefined ? "" : String(v) })}
          />
          <p className="text-xs text-muted-foreground">
            보유기간 중 거주한 기간을 모두 합산하고 1년 미만은 버립니다. 거주한 적이 없으면 0을 넣습니다. 지금 거주하지 않아도 과거에 거주한 기간을
            넣습니다. 5년 이상: 20%, 10년: 40%, 15년: 50% (고령자공제 합산 최대 80%, 공제액 한도{" "}
            {assessmentYear <= HOLDING_CREDIT_LAST_YEAR ? "800만원" : "600만원"} — §9⑤⑧)
          </p>
        </div>
      )}
    </>
  );
}
