"use client";

/**
 * 재산세 별도합산(비철거) — 저가 건축물 부속토지 칸(「지방세법 시행령」 §101①2호 나목·다목).
 * 건축물 시가표준액 → (2% 이상 5% 미만일 때만) 법인 소유 → (법인·모름일 때만) 사업장 사용.
 * 어느 칸이 보이는가는 엔진 걷기(`lowValueChainOf`) 하나가 정한다 — ④ 전송 = ⑧ 차단 = ⑫ 400. UI는 비율·날짜를 계산하지 않는다.
 * `useEffect → store` 미러링 없음. 3지선다 `""`은 미선택(기본값 없음).
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { lowValueChainOf } from "@/lib/calc/property-separate-requirements";
import { lowValueFormValues } from "./request-body";
import { PrevAnswerMark } from "./SeparateAggregateSequenceNotes";
import type { SequenceField } from "./separate-sequence";
import type { FormState } from "./shared";

type Answer = "yes" | "no" | "unknown";

const optionsOf = (prefix: string): RadioCardOption<Answer>[] => [
  { value: "yes", label: "예", testId: `${prefix}-yes` },
  { value: "no", label: "아니오", testId: `${prefix}-no` },
  { value: "unknown", label: "모름", testId: `${prefix}-unknown` },
];

const CORPORATE_QUESTION = "이 토지는 법인이 소유한 토지입니까?";
const WORKPLACE_QUESTION = "이 건축물을 사업장으로 사용합니까?";

interface Props {
  form: FormState;
  prev: ReadonlySet<SequenceField>;
  onConfirm: (field: SequenceField) => void;
  onChange: (d: Partial<FormState>) => void;
}

export function SeparateAggregateLowValueBuilding({ form, prev, onConfirm, onChange }: Props) {
  const { asked } = lowValueChainOf(lowValueFormValues(form));
  if (!asked.buildingStandardValue) return null;
  return (
    <div className="space-y-3" data-testid="pt-sa-low-value">
      {prev.has("buildingStandardValue") && <PrevAnswerMark field="buildingStandardValue" onConfirm={onConfirm} />}
      <FieldCard
        label="건축물 시가표준액"
        required
        hint="지방자치단체가 정한 과세기준일 현재 값(국세청 기준시가 아님). 한 울타리 안에서 유기적으로 연결된 건축물이 여러 동이면 전체 합계를 입력하세요."
        field="buildingStandardValue"
      >
        <CurrencyInput
          label="건축물 시가표준액"
          hideLabel
          value={form.saBuildingStdValue}
          onChange={(v) => onChange({ saBuildingStdValue: v })}
          data-testid="pt-sa-building-std"
        />
      </FieldCard>
      <LawArticleModal legalBasis="지방세법 시행령 §101" label="§101①2호 나목·다목" />

      {asked.corporateOwned && (
        <>
          {prev.has("corporateOwned") && <PrevAnswerMark field="corporateOwned" onConfirm={onConfirm} />}
          <FieldCard
            label={CORPORATE_QUESTION}
            required
            hint="신탁재산은 위탁자등의 소유로 봅니다(지방세법 §107②5호) — 수탁자가 법인이라는 것만으로 «예»가 아닙니다. 모름은 인정하지 않고 확인 필요."
          >
            <RadioCardGroup
              name="saCorporateOwned"
              aria-label={CORPORATE_QUESTION}
              tone="sky"
              layout="inline"
              options={optionsOf("pt-sa-corporate")}
              value={form.saCorporateOwned}
              onChange={(v) => onChange({ saCorporateOwned: v })}
              data-field="corporateOwned"
            />
          </FieldCard>
        </>
      )}

      {asked.usedAsWorkplace && (
        <>
          {prev.has("usedAsWorkplace") && <PrevAnswerMark field="usedAsWorkplace" onConfirm={onConfirm} />}
          <FieldCard
            label={WORKPLACE_QUESTION}
            required
            hint="사업장: 인적 또는 물적 설비를 갖추고 사업·사무가 이루어지는 장소(지방세법 §85①10호). 임차인의 사업장 포함 여부는 확인 필요."
          >
            <RadioCardGroup
              name="saUsedAsWorkplace"
              aria-label={WORKPLACE_QUESTION}
              tone="sky"
              layout="inline"
              options={optionsOf("pt-sa-workplace")}
              value={form.saUsedAsWorkplace}
              onChange={(v) => onChange({ saUsedAsWorkplace: v })}
              data-field="usedAsWorkplace"
            />
          </FieldCard>
        </>
      )}
    </div>
  );
}
