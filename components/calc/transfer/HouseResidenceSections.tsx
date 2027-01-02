"use client";

/**
 * 2028.1.1. 이후 양도 — 1세대1주택 거주 입력(Step4 ②)이 받지 않는 주택의 거주기간 입력(PR-12). 함께 양도하는 주택 카드마다 하나씩이다.
 */
import { ResidencePeriodSection } from "@/components/calc/transfer/ResidencePeriodSection";
import { residenceTargetIndexes } from "@/lib/calc/lthd-residence-scope";
import { redevSplitResidenceSupersedesStep4 } from "@/lib/calc/redev-field-scope";
import { landOnlyMergeResidenceStart } from "@/lib/calc/self-owns-scope";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

interface Props {
  form: TransferFormData;
  /** Step4 ②가 이미 거주 칸을 띄운 자산 */
  coveredAssetId: string | undefined;
  onChange: (d: Partial<TransferFormData>) => void;
}

export function HouseResidenceSections({ form, coveredAssetId, onChange }: Props) {
  const targets = residenceTargetIndexes(form).filter(
    (i) => form.assets[i].assetId !== coveredAssetId && !redevSplitResidenceSupersedesStep4(form.assets[i]),
  );
  return (
    <>
      {targets.map((i) => {
        const asset = form.assets[i];
        return (
          <div key={asset.assetId} className="space-y-2" data-testid={`house-residence-${i}`}>
            <p className="text-sm font-medium">
              {form.assets.length > 1 ? `자산 ${i + 1}${asset.assetLabel ? ` · ${asset.assetLabel}` : ""} ` : ""}거주기간
            </p>
            <ResidencePeriodSection
              residenceInputMode={asset.residenceInputMode}
              residencePeriods={asset.residencePeriods}
              residencePeriodMonthsAsset={asset.residencePeriodMonthsAsset}
              transferDate={form.transferDate}
              mergeStartDate={landOnlyMergeResidenceStart(asset)}
              deemedStartDate={preDeemedResidenceStart(asset)}
              showNoResidence
              noResidenceDeclared={asset.noResidenceDeclared}
              onChange={(patch) => onChange({ assets: form.assets.map((a, j) => (j === i ? { ...a, ...patch } : a)) })}
            />
          </div>
        );
      })}
    </>
  );
}
