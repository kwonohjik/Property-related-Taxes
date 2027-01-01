"use client";

/**
 * 다주택 중과 가산율 완화 대상 질문(「소득세법」 §104⑧ · 2027~2028년 양도 · 부칙 §14② 2026.5.10.~12.31. 양도) — 중과가 걸릴 수 있는 주택 카드마다 묻는다.
 * 계산기 Step4 · 다건(같은 마법사) · 중과 판정 메뉴가 함께 쓰고, 증여 마법사는 `SurchargeReliefRadio`만 쓴다.
 * 답하지 않아도 된다: 모름은 원칙 가산율로 계산하고 완화 시 세액을 결과에 병기한다.
 */
import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { asksFiledFrom2027, surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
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

const FILED_OPTIONS = [
  { value: "yes", label: "예" },
  { value: "no", label: "아니오" },
  { value: "unknown", label: "모릅니다" },
];

/** 2026.5.10.~12.31. 양도분 — 2027.1.1. 이후 예정신고 · 확정신고 여부(부칙 §14②) */
export function FiledFrom2027Radio({
  name,
  value,
  onChange,
}: {
  name: string;
  value: SurchargeReliefAnswer | "" | undefined;
  onChange: (v: SurchargeReliefAnswer) => void;
}) {
  return (
    <div className="space-y-1.5" data-testid={`filed-from-2027-${name}`} data-field="filedFrom2027">
      <p className="text-sm font-medium">2027.1.1. 이후에 예정신고 또는 확정신고를 합니까?</p>
      <RadioCardGroup
        name={`filed-from-2027-${name}`}
        tone="violet"
        layout="inline"
        value={value || "unknown"}
        onChange={(v) => onChange(v as SurchargeReliefAnswer)}
        options={FILED_OPTIONS}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        2026년에 예정신고를 했어도 2027년 5월에 확정신고를 하면 「예」입니다. 기한후신고·수정신고·경정청구만 하는 경우는 「아니오」입니다.
        수정신고나 경정청구를 계산할 때는 당초 신고를 기준으로 답하세요.
      </p>
    </div>
  );
}

/** 질문 카드의 제목 · 안내 — 판단 기준이 아직 없다는 사실을 숨기지 않는다. `retro`는 2026년 양도분(부칙 §14②). */
export function SurchargeReliefCard({ retro = false, children }: { retro?: boolean; children: React.ReactNode }) {
  return (
    <ToneCard tone="violet" title="중과 가산율 완화 대상 주택인가요?">
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {retro
            ? "2026.5.10.~12.31.에 양도한 중과 주택도 대통령령으로 정하는 주택이고 2027.1.1. 이후 예정신고 또는 확정신고를 하면 가산율이 낮습니다(소득세법 §104⑧ · 같은 법 부칙 제14조 ②). 개인지방소득세도 같습니다(지방세법 §103의3⑪ · 같은 법 부칙 제10조 ②). "
            : "2027년과 2028년에 양도하는 중과 주택 중 대통령령으로 정하는 주택은 가산율이 낮습니다(소득세법 §104⑧). 개인지방소득세도 같습니다(지방세법 §103의3⑪). "}
          여기서 답한 내용은 개인지방소득세에도 같이 씁니다. 시행령(지방세법 시행령 포함)은 아직 공포되지 않았고, 정부는 보유기간 2년 이상인 주택으로 정하겠다고 예고했습니다. 모르면 원칙 가산율로 계산하고 완화 대상일 때의 세액을 결과에 함께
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
  onFiledChange,
}: {
  form: TransferFormData;
  onFiledChange: (v: SurchargeReliefAnswer) => void;
  onAssetChange: (index: number, patch: Partial<AssetForm>) => void;
}) {
  const indexes = useMemo(() => surchargeReliefAssetIndexes(form), [form]);
  if (indexes.length === 0) return null;
  const retro = asksFiledFrom2027(form);
  return (
    <SurchargeReliefCard retro={retro}>
      {indexes.map((i) => (
        <SurchargeReliefRadio
          key={form.assets[i].assetId}
          name={form.assets[i].assetId}
          label={form.assets.length > 1 ? assetLabelOf(form.assets[i], i) : undefined}
          value={form.assets[i].surchargeReliefHouse}
          onChange={(surchargeReliefHouse) => onAssetChange(i, { surchargeReliefHouse })}
        />
      ))}
      {retro && <FiledFrom2027Radio name="form" value={form.filedFrom2027} onChange={onFiledChange} />}
    </SurchargeReliefCard>
  );
}
