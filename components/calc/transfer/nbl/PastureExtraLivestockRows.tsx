"use client";

/**
 * 목장용지 둘째 축종부터의 입력 행 — 축종별 기준면적([별표 1의3])을 더한다.
 * 계획서: docs/00-pm/nbl-unapproved-building-and-pasture-area.plan.md §3.4. 시설 보유 여부는 축종마다 받는다(공통으로 받으면 방목하지 않는 축종에도 초지 몫이 더해진다).
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LivestockTypeSelect } from "./LivestockTypeSelect";
import { livestockCountUnit, livestockStandardSummary } from "@/lib/tax-engine/livestock-standard-area";
import { PASTURE_EXTRA_LIVESTOCK_MAX } from "@/lib/tax-engine/non-business-land/pasture-livestock";
import { NBL_PASTURE_MULTI_LIVESTOCK_NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { NblPastureLivestockItem } from "@/lib/stores/calc-wizard-asset-nbl-judgment";

interface Props {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

const newRow = (): NblPastureLivestockItem => ({ id: crypto.randomUUID(), livestockType: "", livestockCount: "", hasFacility: false, hasGrassland: false, hasFodder: false });

export function PastureExtraLivestockRows({ asset, onAssetChange }: Props) {
  const rows = asset.nblPastureExtraLivestock ?? [];
  const write = (next: NblPastureLivestockItem[]) => onAssetChange({ nblPastureExtraLivestock: next });
  const update = (i: number, patch: Partial<NblPastureLivestockItem>) => write(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-2">
      {rows.map((r, i) => {
        const summary = livestockStandardSummary(r.livestockType);
        return (
          <ToneCard key={r.id} tone="sky">
            <div className="space-y-2" data-testid={`nbl-pasture-extra-${i}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">추가 축종 {i + 1}</span>
                <button
                  type="button"
                  data-testid={`nbl-pasture-extra-remove-${i}`}
                  onClick={() => write(rows.filter((_, k) => k !== i))}
                  className="text-xs text-destructive hover:text-destructive/80 px-2 py-0.5 rounded border border-destructive/30 hover:bg-destructive/10 transition-colors"
                >
                  삭제
                </button>
              </div>
              <FieldCard field={`nblPastureExtraLivestock.${i}.livestockType`} label="축종">
                <LivestockTypeSelect value={r.livestockType} onChange={(v) => update(i, { livestockType: v })} />
              </FieldCard>
              <FieldCard
                field={`nblPastureExtraLivestock.${i}.livestockCount`}
                label="사육 두수"
                unit={livestockCountUnit(r.livestockType)}
                hint={summary ? `위와 같은 산정방법으로 구한 두수입니다. 별표 1의3 기준: ${summary}` : "위와 같은 산정방법으로 구한 두수입니다."}
              >
                <DecimalInput value={r.livestockCount} onChange={(v) => update(i, { livestockCount: v })} />
              </FieldCard>
              <p className="text-caption text-muted-foreground">이 축종에 쓰는 시설 (해당하는 것을 모두 선택)</p>
              <ToggleCard variant="chip" tone="sky" title="부대시설" checked={r.hasFacility} onCheckedChange={(v) => update(i, { hasFacility: v })} />
              <ToggleCard variant="chip" tone="emerald" title="초지 (방목)" checked={r.hasGrassland} onCheckedChange={(v) => update(i, { hasGrassland: v })} />
              <ToggleCard variant="chip" tone="amber" title="사료포 (사료 재배)" checked={r.hasFodder} onCheckedChange={(v) => update(i, { hasFodder: v })} />
            </div>
          </ToneCard>
        );
      })}
      {rows.length > 0 && (
        <ToneCard tone="amber">
          <p className="text-caption leading-snug" data-testid="nbl-pasture-multi-notice">{NBL_PASTURE_MULTI_LIVESTOCK_NOTICE}</p>
        </ToneCard>
      )}
      {rows.length < PASTURE_EXTRA_LIVESTOCK_MAX && (
        <button
          type="button"
          data-testid="nbl-pasture-extra-add"
          onClick={() => write([...rows, newRow()])}
          className="text-xs text-primary hover:text-primary/80 px-3 py-1.5 rounded border border-primary/30 hover:bg-primary/10 transition-colors"
        >
          + 다른 축종 추가
        </button>
      )}
    </div>
  );
}
