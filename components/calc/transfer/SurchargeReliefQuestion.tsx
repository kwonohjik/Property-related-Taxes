"use client";

/**
 * 다주택 중과 가산율 완화 대상 질문(「소득세법」 §104⑧ · 2027~2028년 양도) — 중과가 걸릴 수 있는 주택 카드마다 묻는다.
 * 계산기 Step4 · 다건(같은 마법사) · 중과 판정 메뉴가 함께 쓰고, 증여 마법사는 `SurchargeReliefRadio`만 쓴다.
 * 답하지 않아도 된다: 모름은 원칙 가산율로 계산하고 완화 시 세액을 결과에 병기한다.
 */
import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { SurchargeReliefAnswer } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";

const OPTIONS = [
  { value: "yes", label: "완화 대상입니다" },
  { value: "no", label: "완화 대상이 아닙니다" },
  { value: "unknown", label: "모릅니다" },
];

export function SurchargeReliefRadio({
  name,
  label,
  value,
  onChange,
}: {
  name: string;
  label?: string;
  value: SurchargeReliefAnswer | "" | undefined;
  onChange: (v: SurchargeReliefAnswer) => void;
}) {
  return (
    <div className="space-y-1.5" data-testid={`surcharge-relief-${name}`}>
      {label && <p className="text-sm font-medium">{label}</p>}
      <RadioCardGroup
        name={`surcharge-relief-${name}`}
        tone="violet"
        layout="inline"
        value={value || "unknown"}
        onChange={(v) => onChange(v as SurchargeReliefAnswer)}
        options={OPTIONS}
      />
    </div>
  );
}

/** 질문 카드의 제목 · 안내 — 판단 기준이 아직 없다는 사실을 숨기지 않는다. */
export function SurchargeReliefCard({ children }: { children: React.ReactNode }) {
  return (
    <ToneCard tone="violet" title="중과 가산율 완화 대상 주택인가요?">
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          2027년과 2028년에 양도하는 중과 주택 중 대통령령으로 정하는 주택은 가산율이 낮습니다(소득세법 §104⑧). 시행령은 아직 공포되지
          않았고, 정부는 보유기간 2년 이상인 주택으로 정하겠다고 예고했습니다. 모르면 원칙 가산율로 계산하고 완화 대상일 때의 세액을 결과에 함께
          보여 드립니다. 완화 대상이어도 장기보유특별공제는 적용하지 않습니다.
        </p>
        {children}
      </div>
    </ToneCard>
  );
}

function assetLabelOf(asset: AssetForm, index: number): string {
  return asset.assetLabel?.trim() || `자산 ${index + 1}`;
}

export function SurchargeReliefQuestion({
  form,
  onAssetChange,
}: {
  form: TransferFormData;
  onAssetChange: (index: number, patch: Partial<AssetForm>) => void;
}) {
  const indexes = useMemo(() => surchargeReliefAssetIndexes(form), [form]);
  if (indexes.length === 0) return null;
  return (
    <SurchargeReliefCard>
      {indexes.map((i) => (
        <SurchargeReliefRadio
          key={form.assets[i].assetId}
          name={form.assets[i].assetId}
          label={form.assets.length > 1 ? assetLabelOf(form.assets[i], i) : undefined}
          value={form.assets[i].surchargeReliefHouse}
          onChange={(surchargeReliefHouse) => onAssetChange(i, { surchargeReliefHouse })}
        />
      ))}
    </SurchargeReliefCard>
  );
}
