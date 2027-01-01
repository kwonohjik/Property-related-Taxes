"use client";

/**
 * Step 4 — 공장 신설·증설 중과(§13①·§13②2호) 칸.
 * 두 규정 모두 법인 한정이 없어, 법인은 「법인·공장 중과」 카드 안에서, 그 밖의 취득자는 별도 카드로 보여 준다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

export function FactorySurchargeToggle({ form, set }: Props) {
  return (
    <ToggleCard
      tone="rose"
      title="공장 신설·증설 (§13①·②)"
      description="산업단지·유치지역·공업지역 밖의 공장(생산설비 건축물 500㎡ 이상 · 도시형 공장 제외) — 건축물·토지는 표준세율 × 3, 중과제외업종과 차량·기계장비는 + 4%p"
      checked={form.isNonUrbanFactory}
      onCheckedChange={(v) => set("isNonUrbanFactory", v)}
    >
      <div>
        <p className="text-xs font-medium mb-1">공장 구성요소</p>
        <RadioCardGroup
          tone="rose"
          layout="inline"
          name="factoryComponent"
          value={form.factoryComponent}
          onChange={(v) => set("factoryComponent", v)}
          options={[
            { value: "land", label: "토지" },
            { value: "building", label: "건축물" },
            { value: "combined", label: "토지와 건축물" },
          ]}
        />
        <p className="text-xs text-muted-foreground mt-1">
          기존 공장 생산설비의 포괄 승계취득, 같은 과밀억제권역 안 이전(예외 있음), 업종 변경, 부동산 취득일부터 5년 이상 지난 뒤의
          신설·증설 등은 중과에서 제외됩니다(지방세법 시행규칙 §7②) — 해당하면 이 선택을 끄세요.
        </p>
      </div>
    </ToggleCard>
  );
}

export function ExcludedBusinessToggle({ form, set }: Props) {
  return (
    <ToggleCard
      tone="violet"
      title="§13②단서 중과제외업종"
      description="사회기반시설·은행업·해외건설 등 9종 — 대도시 중과(§13②) 적용 제외"
      checked={!!form.excludedBusinessType}
      onCheckedChange={(v) => set("excludedBusinessType", v ? "infrastructure" : "")}
    >
      <RadioCardGroup
        tone="violet"
        layout="stack"
        name="excludedBusinessType"
        value={form.excludedBusinessType}
        onChange={(v) => set("excludedBusinessType", v)}
        options={[
          { value: "infrastructure", label: "사회기반시설사업" },
          { value: "bank", label: "은행업" },
          { value: "overseas_construction", label: "해외건설업" },
          { value: "housing_construction", label: "주택건설업 (주택법§4)" },
          { value: "telecom", label: "전기통신업" },
          { value: "high_tech", label: "첨단기술업" },
          { value: "distribution", label: "유통산업" },
          { value: "transport", label: "운송사업" },
          { value: "gov_funded", label: "국가출자 20% 이상" },
        ]}
      />
    </ToggleCard>
  );
}

/** 법인이 아닌 취득자의 공장 중과 카드 */
export function FactorySurchargeCard({ form, set }: Props) {
  return (
    <ToneCard tone="rose" sectionNum={1} title="공장 중과 (§13①②)" bodyClassName="space-y-3">
      <ToggleCard
        tone="rose"
        title="과밀억제권역 소재"
        description="수도권정비계획법 §6①1호 — 공장 신설·증설 중과의 전제 조건"
        checked={form.isMetropolitanCongestion}
        onCheckedChange={(v) => set("isMetropolitanCongestion", v)}
      />
      {form.isMetropolitanCongestion && <FactorySurchargeToggle form={form} set={set} />}
      {form.isMetropolitanCongestion && form.isNonUrbanFactory && <ExcludedBusinessToggle form={form} set={set} />}
    </ToneCard>
  );
}
