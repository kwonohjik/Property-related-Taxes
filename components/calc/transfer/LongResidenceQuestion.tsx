"use client";

/**
 * 장기거주 1세대1주택 기본공제 2,500만원(「소득세법」 §103① 단서 · 2027.1.1. 이후 양도) 요건 질문 — 거주 10년 · 30억원 이하 과세 주택에만 뜬다.
 * 답하지 않아도 된다: 하나라도 모르면 연 250만원으로 계산하고 사유를 결과에 고지한다.
 */
import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { longResidenceScope } from "@/lib/calc/long-residence-scope";
import type { LongResidenceScope } from "@/lib/calc/long-residence-scope";
import { NON_RESIDENT_RESIDENT_BASIS_TEXT } from "@/lib/tax-engine/data/non-resident-exclusion-era";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { LongResidenceAnswer, LongResidenceFacts } from "@/lib/tax-engine/long-residence-basic-deduction";

const OPTIONS = [
  { value: "yes", label: "예" },
  { value: "no", label: "아니오" },
  { value: "unknown", label: "모릅니다" },
];

/** 본인 소유가 아닌 부분에 맞춘 질문 */
function coOwnerCopy({ share, part }: NonNullable<LongResidenceScope["othersOwn"]>): { label: string; note: string } {
  if (!part) return { label: "나머지 지분을 모두 배우자가 소유합니까?", note: "본인이 전부 소유한 주택의 일부만 판 경우는 「아니오」입니다." };
  const name = part === "land" ? "토지" : "건물";
  const note = "배우자와 다른 사람이 함께 소유하면 「아니오」입니다.";
  return { label: share ? `본인 소유가 아닌 지분과 ${name}${part === "land" ? "를" : "을"} 모두 배우자가 소유합니까?` : `${name} 소유자가 배우자입니까?`, note };
}

function Question({ id, label, note, value, onChange }: {
  id: keyof LongResidenceFacts;
  label: string;
  note?: string;
  value: LongResidenceAnswer | undefined;
  onChange: (v: LongResidenceAnswer) => void;
}) {
  return (
    <div className="space-y-1.5" data-testid={`long-residence-${id}`}>
      <p className="text-sm font-medium">{label}</p>
      <RadioCardGroup name={`long-residence-${id}`} tone="violet" layout="inline" value={value ?? "unknown"} onChange={(v) => onChange(v as LongResidenceAnswer)} options={OPTIONS} />
      {note && <p className="text-xs leading-relaxed text-muted-foreground">{note}</p>}
    </div>
  );
}

export function LongResidenceQuestion({ form, onAssetChange }: {
  form: TransferFormData;
  onAssetChange: (index: number, patch: Partial<AssetForm>) => void;
}) {
  const scope = useMemo(() => longResidenceScope(form), [form]);
  if (!scope) return null;
  const facts = form.assets[scope.assetIndex].longResidenceFacts ?? {};
  const set = (patch: LongResidenceFacts) => onAssetChange(scope.assetIndex, { longResidenceFacts: { ...facts, ...patch } });
  return (
    <ToneCard tone="violet" title="장기거주 1세대1주택 기본공제 2,500만원">
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          보유기간 중 10년 이상 거주하고 양도가액이 30억원 이하인 1세대1주택은 2027.1.1. 이후 양도분부터 기본공제가 연 2,500만원입니다(소득세법 §103①
          단서). 연 250만원을 넘는 금액은 그 주택의 양도소득금액에서만 뺍니다. 아래 요건을 모두 확인한 경우에만 적용하고, 모르면 연 250만원으로
          계산합니다. 세부 요건을 정하는 시행령은 아직 공포되지 않았습니다.
        </p>
        {scope.answeredRelatedBuyer ? (
          <p className="text-sm" data-testid="long-residence-related-answered">
            양수인: {scope.answeredRelatedBuyer === "yes" ? "특수관계인 — 이 공제의 대상이 아닙니다" : "특수관계인 아님"} (「양도 상대방」에서 고른 값)
          </p>
        ) : (
          <Question id="relatedBuyer" label="양수인이 특수관계인입니까?" note="가족·친족이나 본인이 지배하는 법인 등에게 판 경우입니다. 정확한 범위는 시행령으로 정합니다." value={facts.relatedBuyer} onChange={(relatedBuyer) => set({ relatedBuyer })} />
        )}
        <Question id="nonResident" label="양도일 현재 비거주자입니까?" note="국내에 주소가 없고 183일 이상 거소도 두지 않은 사람입니다." value={facts.nonResident} onChange={(nonResident) => set({ nonResident })} />
        {facts.nonResident === "yes" && (
          <ToneCard tone="amber">
            <p data-testid="long-residence-non-resident-note" className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">{NON_RESIDENT_RESIDENT_BASIS_TEXT}</p>
          </ToneCard>
        )}
        {scope.othersOwn && (
          <Question id="coOwnerSpouse" {...coOwnerCopy(scope.othersOwn)} value={facts.coOwnerSpouse} onChange={(coOwnerSpouse) => set({ coOwnerSpouse })} />
        )}
      </div>
    </ToneCard>
  );
}
