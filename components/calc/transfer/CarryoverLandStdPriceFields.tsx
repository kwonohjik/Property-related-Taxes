"use client";

/**
 * 이월과세 일반 기준시가 환산 — **토지**의 취득시·양도시 기준시가(㎡당 개별공시지가 × 면적).
 * 총액 칸(`donorStandardPriceAt*`)이 정본이고 ㎡당 가액은 화면 전용이다. 계획서: docs/00-pm/carryover-land-fields-g1-g2.plan.md
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { LandSec164PerSqmButton } from "./LandSec164PerSqmButton";
import { DEBT_GIFT_PART_ONLY_HINT } from "./CarryoverGiftDebtSection";
import { usesTransferAreaForAcqStdPrice } from "@/lib/calc/transfer-tax-api-helpers";
import { LAND_PRICE_NOTICE_START } from "@/lib/calc/transfer-pre1990-commercial-bridge";
import { calcLandStdPriceAtAcq } from "@/lib/calc/transfer-tax-split-acq-mode";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { CarryoverTaxationForm } from "@/lib/stores/calc-wizard-asset-carryover";

interface Props {
  asset: AssetForm;
  carryover: CarryoverTaxationForm;
  transferDate: string;
  onCarryoverChange: (patch: Partial<CarryoverTaxationForm>) => void;
  onAssetChange: (patch: Partial<AssetForm>) => void;
  debtPiecesOn?: boolean;
}

export function CarryoverLandStdPriceFields({ asset, carryover: c, transferDate, onCarryoverChange, onAssetChange, debtPiecesOn }: Props) {
  // 일부 양도면 취득시 기준시가도 양도분 면적이다 — 매매 환산(④·⑤)과 같은 술어.
  const partialArea = usesTransferAreaForAcqStdPrice(asset.areaScenario);
  const acqArea = partialArea ? asset.transferArea : asset.acquisitionArea;
  // 1990.8.30. 전 취득 — 개별공시지가가 없다. 조회를 끄고 §164④ 계산 버튼을 연다.
  const beforeNotice = !!c.donorAcquisitionDate && c.donorAcquisitionDate < LAND_PRICE_NOTICE_START;
  const suffix = debtPiecesOn ? DEBT_GIFT_PART_ONLY_HINT : "";

  function applySec164(perSqm: string) {
    const total = calcLandStdPriceAtAcq(Number(perSqm), parseDecimal(acqArea));
    onCarryoverChange({
      donorStandardPricePerSqmAtAcquisition: perSqm,
      ...(total != null ? { donorStandardPriceAtAcquisition: String(total) } : {}),
    });
  }

  return (
    <>
      <FieldCard
        field="carryover.donorStandardPriceAtAcquisition"
        label="취득시 기준시가"
        hint={
          (beforeNotice
            ? "1990.8.30. 개별공시지가 고시 전 취득 — 「§164④ 환산 계산」으로 ㎡당 가액을 구하세요(「소득세법 시행령」 §164④)."
            : "증여자 취득일 직전 고시 ㎡당 개별공시지가 × 면적(「소득세법」 §99①1호 가목)") + suffix
        }
      >
        <StandardPriceInput
          propertyKind="land"
          label=""
          totalPrice={c.donorStandardPriceAtAcquisition}
          onTotalPriceChange={(v) => onCarryoverChange({ donorStandardPriceAtAcquisition: v })}
          pricePerSqm={c.donorStandardPricePerSqmAtAcquisition}
          onPricePerSqmChange={(v) => onCarryoverChange({ donorStandardPricePerSqmAtAcquisition: v })}
          area={acqArea}
          onAreaChange={(v) => onAssetChange(partialArea ? { transferArea: v } : { acquisitionArea: v })}
          jibun={asset.addressJibun}
          referenceDate={c.donorAcquisitionDate}
          enableLookup={!beforeNotice}
        />
      </FieldCard>
      {beforeNotice && (
        <LandSec164PerSqmButton
          testIdPrefix="carryover-land-sec164"
          area={acqArea}
          acquisitionDate={c.donorAcquisitionDate}
          transferDate={transferDate}
          jibun={asset.addressJibun}
          onApply={applySec164}
        />
      )}

      <FieldCard
        field="carryover.donorStandardPriceAtTransfer"
        label="양도시 기준시가"
        hint={"양도일 직전 고시 ㎡당 개별공시지가 × 면적" + suffix}
      >
        <StandardPriceInput
          propertyKind="land"
          label=""
          totalPrice={c.donorStandardPriceAtTransfer}
          onTotalPriceChange={(v) => onCarryoverChange({ donorStandardPriceAtTransfer: v })}
          pricePerSqm={c.donorStandardPricePerSqmAtTransfer}
          onPricePerSqmChange={(v) => onCarryoverChange({ donorStandardPricePerSqmAtTransfer: v })}
          area={asset.transferArea}
          onAreaChange={(v) => onAssetChange({ transferArea: v })}
          jibun={asset.addressJibun}
          referenceDate={transferDate}
        />
      </FieldCard>
    </>
  );
}
