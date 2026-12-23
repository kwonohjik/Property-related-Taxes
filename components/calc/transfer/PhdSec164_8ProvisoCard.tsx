"use client";

/**
 * 일반 주택 3-시점 환산(보조 카드·이월과세 포함) — §164⑦ 산식 괄호 단서(§164⑧ 준용) 카드.
 * 준용 대상이 아니면 나타나지 않는다. 토지·건물 취득일이 다르면 안내만 하고 버튼을 두지 않는다(「취득당시」가 하나가 아니다).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { parseAmount } from "@/lib/calc/number-parse";
import { phdCompareDateOf } from "@/lib/calc/phd-same-sum";
import { phdPriorBasisOf } from "@/lib/calc/phd-same-sum";
import { phdProvisoBlockMessage } from "@/lib/calc/phd-same-sum";
import { phdProvisoFacts } from "@/lib/calc/phd-same-sum";
import { resolvePhdProviso } from "@/lib/calc/phd-same-sum";
import { Sec164_8ProvisoCard } from "./Sec164_8ProvisoCard";

interface Props {
  asset: AssetForm;
  transferDate: string;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 환산이 아닌 방식의 계산 보조 카드 */
  assist?: boolean;
}

export function PhdSec164_8ProvisoCard({ asset, transferDate, onChange, assist }: Props) {
  const facts = phdProvisoFacts(asset, transferDate);
  const proviso = resolvePhdProviso(asset, transferDate);
  if (!facts || proviso.kind === "not_applicable") return null;

  return (
    <Sec164_8ProvisoCard
      applied={proviso.kind === "applied" ? proviso.detail : null}
      message={phdProvisoBlockMessage(asset, transferDate, assist) ?? ""}
      sameBasis={asset.phdPriorBasis === phdPriorBasisOf(asset)}
      saved={{
        landPricePerSqm: asset.phdPriorLandPricePerSqm,
        buildingStdPrice: asset.phdPriorBuildingStdPrice,
        adjustMonths: asset.phdAdjustMonths,
      }}
      field="phdPriorLandPricePerSqm"
      testIdPrefix="phd"
      modal={
        proviso.kind === "separate_dates"
          ? undefined
          : {
              facts,
              acquisitionDate: phdCompareDateOf(asset),
              firstDisclosureHousingPrice: parseAmount(asset.phdFirstDisclosureHousingPrice),
              jibun: asset.addressJibun || undefined,
              address: stdPriceAddressOf(asset),
              buildingSnapshotKey: `bsp-${asset.assetId}-phd-prior-acq`,
              // 네 칸을 한 번에 — 나눠 부르면 뒤 patch가 앞 값을 옛 값으로 덮는다.
              onApply: (d) =>
                onChange({
                  phdPriorLandPricePerSqm: d.landPricePerSqm,
                  phdPriorBuildingStdPrice: d.buildingStdPrice,
                  phdAdjustMonths: d.adjustMonths,
                  phdPriorBasis: phdPriorBasisOf(asset),
                }),
            }
      }
    />
  );
}
