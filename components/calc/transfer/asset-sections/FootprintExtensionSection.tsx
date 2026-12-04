"use client";

/**
 * ⑤ 보유 중 수평 증축(정착면적 증가) — 늘어난 부수토지는 증축일부터 1세대1주택 보유요건을 따진다
 * (계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md`). 노출·필수·전송은 `lib/calc/house-footprint-extension.ts` 하나다.
 * 겸용주택(2단계 · 계획서 §11)은 같은 칸에 «증축 전 주택 연면적»을 더한다 — 층만 올려도 주택부수토지(토지 × 주택 연면적 비율)가 는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { footprintExtensionApplicable } from "@/lib/calc/house-footprint-extension";
import { mixedUseExtensionApplicable } from "@/lib/calc/house-footprint-extension";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  isNonPrimary?: boolean;
}

export function FootprintExtensionSection({ asset, onChange, isNonPrimary }: Props) {
  const mixed = mixedUseExtensionApplicable(asset, isNonPrimary);
  if (!mixed && !footprintExtensionApplicable(asset, isNonPrimary)) return null;
  return (
    <ToggleCard
      tone="sky"
      size="sm"
      title={mixed ? "보유 중 주택 부분을 증축했습니다" : "보유 중 증축으로 건물 정착면적이 늘었습니다"}
      description={
        mixed
          ? "겸용주택의 주택부수토지는 토지 면적에 주택 연면적 비율을 곱해 나누므로, 층만 올린 증축으로도 늡니다. 건물은 증축 전후 보유기간을 합쳐 계산하지만 증축으로 늘어난 주택부수토지는 증축한 날부터 보유요건을 채워야 1세대1주택 비과세입니다(국세청 재일46014-2028 · 재일46014-1298)."
          : "건물은 증축 전후 보유기간을 합쳐 계산하지만, 늘어난 정착면적만큼 새로 부수토지가 된 토지는 증축한 날부터 보유요건을 채워야 1세대1주택 비과세입니다(국세청 재일46014-165 · 재일46014-1298). 층만 올린 증축처럼 정착면적이 그대로면 켜지 않습니다."
      }
      checked={asset.hasFootprintExtension}
      onCheckedChange={(v) => onChange({ hasFootprintExtension: v })}
      data-testid="footprint-extension-toggle"
      data-field="hasFootprintExtension"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {mixed && (
          <FieldCard
            label="증축 전 주택 연면적 (㎡)"
            field="preExtensionResidentialFloorArea"
            required
            hint="위 주택 연면적 칸에는 증축 후(양도일 현재) 면적을 넣습니다. 주택 외 연면적은 증축으로 바뀌지 않았다고 봅니다."
          >
            <DecimalInput
              value={asset.preExtensionResidentialFloorArea}
              onChange={(v) => onChange({ preExtensionResidentialFloorArea: v })}
              data-testid="pre-extension-residential-floor-area"
            />
          </FieldCard>
        )}
        <FieldCard
          label="증축 전 건물 정착면적 (㎡)"
          field="preExtensionFootprintArea"
          required
          hint={
            mixed
              ? "건물 전체의 정착면적입니다 — 층만 올렸으면 현재 정착면적과 같은 값을 넣습니다."
              : "위 「건물 바닥면적(정착면적)」 칸에는 증축 후(양도일 현재) 면적을 넣습니다."
          }
        >
          <DecimalInput
            value={asset.preExtensionFootprintArea}
            onChange={(v) => onChange({ preExtensionFootprintArea: v })}
            data-testid="pre-extension-footprint-area"
          />
        </FieldCard>
        <FieldCard
          label="증축 부분 취득일"
          field="footprintExtensionDate"
          required
          hint="사용승인서 교부일 — 그 전에 사실상 사용했거나 임시사용승인을 받았으면 그중 빠른 날(「소득세법 시행령」 제162조 제1항 제4호)"
        >
          <DateInput
            value={asset.footprintExtensionDate}
            onChange={(v) => onChange({ footprintExtensionDate: v })}
            data-testid="footprint-extension-date"
          />
        </FieldCard>
      </div>
    </ToggleCard>
  );
}
