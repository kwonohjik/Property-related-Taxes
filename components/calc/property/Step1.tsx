"use client";

import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { needsUrbanLandCategoryAnswer } from "@/lib/calc/property-required-inputs";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { resolvePropertyTaxBaseDate } from "@/lib/tax-engine/property-separate-requirements";
import { urbanLandCategoryBasisText } from "@/lib/tax-engine/property-tax-urban-cap";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  onChange: (d: Partial<FormState>) => void;
}

const LAND_TAX_TYPE_OPTIONS = [
  {
    value: "comprehensive_aggregate" as const,
    label: "종합합산과세대상",
    description: "나대지·잡종지 등 (0.2~0.5% 누진)",
  },
  {
    value: "separate_aggregate" as const,
    label: "별도합산과세대상",
    description: "영업용 건축물 부속토지 등 (0.2~0.4% 누진)",
  },
  {
    value: "separated" as const,
    label: "분리과세대상",
    description: "농지·골프장 등 (0.07%~4% 단일)",
  },
];

type Answer = "yes" | "no" | "unknown";

const LAND_CATEGORY_OPTIONS: RadioCardOption<Answer>[] = [
  { value: "yes", label: "예", testId: "pt-urban-land-category-yes" },
  { value: "no", label: "아니오", testId: "pt-urban-land-category-no" },
  { value: "unknown", label: "모름", testId: "pt-urban-land-category-unknown" },
];

const LAND_CATEGORY_QUESTION = "과세기준일(6월 1일) 현재 사실상 지목이 전·답·과수원·목장용지·임야인가요?";

/**
 * 도시지역 종합합산·별도합산 토지 — 시행령 §111 1호 지목 질문(필수 3지선다, 기본값 없음).
 * 노출 = ④ 전송 = ⑧ 차단 = ⑫ 400 술어 `needsUrbanLandCategoryAnswer` 하나. 칸이 숨어도 저장값은 지우지 않는다(④가 보내지 않는다 — useEffect 미러링 없음).
 * 판정 기준 안내는 과세연도별(`urbanLandCategoryBasisText` — 2022년분부터 §106③ 단서·시행령 §105의2, 그 전은 구 시행령 §119).
 */
function UrbanLandCategoryQuestion({ form, onChange }: Props) {
  if (!needsUrbanLandCategoryAnswer(form)) return null;
  const taxYear = resolvePropertyTaxBaseDate().getUTCFullYear();
  return (
    <div className="space-y-2" data-testid="pt-urban-land-category">
      <FieldCard
        label={LAND_CATEGORY_QUESTION}
        required
        hint={`«예»이면 도시지역분을 계산하지 않습니다(${PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호). «모름»은 도시지역분을 계산하고 확인 필요로 표시합니다.`}
      >
        <RadioCardGroup
          name="urbanExcludedLandCategory"
          aria-label={LAND_CATEGORY_QUESTION}
          tone="rose"
          layout="inline"
          options={LAND_CATEGORY_OPTIONS}
          value={form.urbanExcludedLandCategory}
          onChange={(v) => onChange({ urbanExcludedLandCategory: v })}
        />
      </FieldCard>
      <CollapsibleHintCard tone="rose" summary="사실상 지목의 판단 기준과 일부만 해당할 때">
        <ul className="list-disc space-y-1 pl-4 leading-snug">
          <li>{urbanLandCategoryBasisText(taxYear)}</li>
          <li>
            실제로 농사를 짓는지와는 다른 기준입니다 — 일시적으로 경작하지 않는 것만으로 전·답이 아니게 되지는 않지만, 성토·건축자재 야적 등으로
            현황이 잡종지 등으로 바뀐 토지는 해당하지 않습니다.
          </li>
          <li>
            «예»여도 「도시개발법」에 따라 환지 방식으로 시행하는 도시개발구역에서 환지처분의 공고가 된 토지는 지목과 관계없이 도시지역분 대상이 될 수
            있습니다 — 결과에 확인 필요로 표시합니다.
          </li>
          <li>
            종합합산 토지의 일부만 해당하면 해당 부분과 나머지 부분을 나눠 각각 계산하고, 각 계산의 «다른 종합합산과세대상 토지 공시가액 합계» 칸에
            상대 부분의 공시가액을 넣으세요 — 본세 합계가 한 번에 계산한 것과 같습니다. 다만 직전연도 세액이나 과세표준(세부담상한)을 입력하는
            경우에는 직전 세액을 부분별로 나눌 규정이 없어 이렇게 나눠 계산할 수 없습니다 — 확인 필요.
          </li>
          <li>별도합산 토지의 일부만 해당하면 기준면적이 필지 전체에 걸려 있어 나눠 계산하는 방법이 정해져 있지 않습니다 — 확인 필요.</li>
        </ul>
      </CollapsibleHintCard>
    </div>
  );
}

export function Step1({ form, onChange }: Props) {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">토지 과세 유형</h2>
      <p className="text-sm text-muted-foreground">
        보유 토지의 과세 유형을 선택하세요.
      </p>
      <LawArticleModal legalBasis="지방세법 §106" label="지방세법 §106" />
      <RadioCardGroup
        name="landTaxType"
        tone="sky"
        layout="stack"
        options={LAND_TAX_TYPE_OPTIONS}
        value={form.landTaxType}
        onChange={(v) => onChange({ landTaxType: v })}
      />
      <UrbanLandCategoryQuestion form={form} onChange={onChange} />
    </div>
  );
}
