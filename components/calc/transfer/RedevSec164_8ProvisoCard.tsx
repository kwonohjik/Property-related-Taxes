"use client";

/**
 * 재개발 환산 — §164⑦ 산식 괄호 단서(§164⑧ 준용) 카드.
 * 준용 대상이 아니면(합계가 다르거나 최초공시가 취득 다음 연도 말일 뒤) 나타나지 않는다 — 저장된 전기 자료는 남지만 보내지 않는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { parseAmount } from "@/lib/calc/number-parse";
import { redevPreApprovalAcquisitionDate } from "@/lib/calc/redev-carryover-acq-mode";
import { REDEV_PHD_SAME_SUM_MESSAGE } from "@/lib/calc/redev-phd-same-sum";
import { redevPhdPriorBasisOf } from "@/lib/calc/redev-phd-same-sum";
import { redevPhdProvisoFacts } from "@/lib/calc/redev-phd-same-sum";
import { resolveRedevPhdProviso } from "@/lib/calc/redev-phd-same-sum";
import { Sec164_8ProvisoCard } from "./Sec164_8ProvisoCard";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  isFractionalSplit?: boolean;
}

export function RedevSec164_8ProvisoCard({ asset, onChange, isFractionalSplit }: Props) {
  const facts = redevPhdProvisoFacts(asset, isFractionalSplit);
  const proviso = resolveRedevPhdProviso(asset, isFractionalSplit);
  if (!facts || proviso.kind === "not_applicable") return null;

  return (
    <Sec164_8ProvisoCard
      applied={proviso.kind === "applied" ? proviso.detail : null}
      message={REDEV_PHD_SAME_SUM_MESSAGE}
      sameBasis={asset.redevPhdPriorBasis === redevPhdPriorBasisOf(asset)}
      saved={{
        landPricePerSqm: asset.redevPhdPriorLandPricePerSqm,
        buildingStdPrice: asset.redevPhdPriorBuildingStdPrice,
        adjustMonths: asset.redevPhdAdjustMonths,
      }}
      field="redevPhdPriorLandPricePerSqm"
      testIdPrefix="redev-phd"
      modal={{
        facts,
        acquisitionDate: redevPreApprovalAcquisitionDate(asset) ?? "",
        firstDisclosureHousingPrice: parseAmount(asset.redevFirstDisclosureHousingPrice),
        jibun: asset.addressJibun || undefined,
        address: stdPriceAddressOf(asset),
        buildingSnapshotKey: `bsp-${asset.assetId}-redev-prior-acq`,
        // 네 칸을 한 번에 — 나눠 부르면 뒤 patch가 앞 값을 옛 값으로 덮는다.
        onApply: (d) =>
          onChange({
            redevPhdPriorLandPricePerSqm: d.landPricePerSqm,
            redevPhdPriorBuildingStdPrice: d.buildingStdPrice,
            redevPhdAdjustMonths: d.adjustMonths,
            redevPhdPriorBasis: redevPhdPriorBasisOf(asset),
          }),
      }}
    />
  );
}
