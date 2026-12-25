"use client";

/**
 * 직전연도 거주 여부(주택별)·거주기간 — 세부담 상한의 직전연도 상당액을 직전연도 법으로 계산하기 위한 입력.
 * 직전연도가 2027 이후인 2028 귀속부터 보인다(종합부동산세법 시행령 §5②2호). 노출 술어는 priorResidenceApplies.
 */
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { priorResidenceApplies } from "@/lib/calc/comprehensive-residence";
import type { ComprehensiveFormData, PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

/** 주택 편집 창 「직전연도 공시가격」 아래 — 자동계산 모드에서만 그려진다 */
export function PriorResidenceField({
  property,
  assessmentYear,
  isCorporate,
  onUpdate,
}: {
  property: PropertyEntry;
  assessmentYear: number;
  isCorporate: boolean;
  onUpdate: (data: Partial<PropertyEntry>) => void;
}) {
  if (property.exclusionType !== "none" || !priorResidenceApplies({ assessmentYear, isCorporate, usesPriorYearAuto: true })) {
    return null;
  }
  return (
    <div className="space-y-1.5" data-testid={`prior-residence-${property.id}`}>
      <p className="block text-sm font-medium">
        직전연도({assessmentYear - 1}년 6월 1일) 현재 거주 <span className="text-destructive">*</span>
      </p>
      <RadioCardGroup<"resident" | "non_resident">
        name={`prior-residence-${property.id}`}
        tone="amber"
        layout="stack"
        value={property.priorResidence}
        onChange={(v) => onUpdate({ priorResidence: v })}
        options={[
          { value: "resident", label: "직전연도에 거주", testId: `prior-residence-resident-${property.id}` },
          {
            value: "non_resident",
            label: "직전연도에 거주하지 않음",
            description: "직전연도에 아직 소유하지 않았거나 부득이한 사유로 거주하지 못한 경우를 포함합니다",
            testId: `prior-residence-non-resident-${property.id}`,
          },
        ]}
      />
    </div>
  );
}

/** 「직전연도 1세대1주택자」 카드 아래 */
export function PriorResidenceYearsField({
  formData,
  onChange,
}: {
  formData: ComprehensiveFormData;
  onChange: (data: Partial<ComprehensiveFormData>) => void;
}) {
  const assessmentYear = parseInt(formData.assessmentYear) || new Date().getFullYear();
  const applies = priorResidenceApplies({
    assessmentYear,
    isCorporate: (formData.taxpayerType ?? "individual") !== "individual",
    usesPriorYearAuto: (formData.previousYearCapMode ?? "none") === "auto",
  });
  if (!applies || !formData.previousYearAutoIsOneHouse) return null;
  const years = formData.previousYearAutoResidenceYears;
  return (
    <div className="space-y-1.5" data-testid="prior-residence-years">
      <label className="block text-sm font-medium" htmlFor="prior-residence-years-input">
        직전연도({assessmentYear - 1}년 6월 1일)까지 거주한 기간 (만 연수) <span className="text-destructive">*</span>
      </label>
      <IntegerInput
        id="prior-residence-years-input"
        allowEmpty
        placeholder="보유기간 중 거주한 만 연수"
        value={years === "" ? undefined : Number(years)}
        onChange={(v) => onChange({ previousYearAutoResidenceYears: v === undefined ? "" : String(v) })}
      />
      <p className="text-xs text-muted-foreground">
        1년 미만은 버리고, 거주한 적이 없으면 0을 넣습니다. 직전연도 세액공제를 {assessmentYear - 1}년 법으로 계산하는 데 씁니다.
      </p>
    </div>
  );
}
