"use client";

/**
 * 주택별 「과세기준일 현재 거주」 — 2027 귀속부터 개인 기본공제를 가른다(종합부동산세법 §8①②).
 * 노출 술어는 residenceInputApplies(④ API·⑧ 검증·Zod와 공용). 기본값을 두지 않는다 — 고르지 않으면 계산하지 않는다.
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

export function ResidenceStatusField({
  property,
  onUpdate,
}: {
  property: PropertyEntry;
  onUpdate: (data: Partial<PropertyEntry>) => void;
}) {
  return (
    <div className="space-y-1.5" data-testid={`residence-status-${property.id}`}>
      <p className="block text-sm font-medium">
        과세기준일(6월 1일) 현재 거주 <span className="text-destructive">*</span>
      </p>
      <RadioCardGroup<"resident" | "non_resident" | "unavoidable">
        name={`residence-${property.id}`}
        tone="sky"
        layout="stack"
        value={property.residenceStatus}
        onChange={(v) => onUpdate({ residenceStatus: v })}
        options={[
          { value: "resident", label: "거주", description: "과세기준일 현재 이 주택에 거주", testId: `residence-resident-${property.id}` },
          { value: "non_resident", label: "거주하지 않음", testId: `residence-non-resident-${property.id}` },
          {
            value: "unavoidable",
            label: "부득이한 사유로 거주하지 못함",
            description:
              "1년 이상 계속 거주했으나 취학·질병의 요양·근무 형편 등으로 거주하지 못하는 경우 — 사유는 시행령 확정 전이라 비거주로 계산하고, 거주로 인정될 때의 세액을 함께 보여 줍니다",
            testId: `residence-unavoidable-${property.id}`,
          },
        ]}
      />
    </div>
  );
}
