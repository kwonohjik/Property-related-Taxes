"use client";

/**
 * 양도시 기준시가 입력 필드 — 축 A(양도가액 결정)와 축 B(파트별 취득가액) **공용**.
 *
 * `LandBuildingSaleSplitSection`에서 분리(2026-07-30). 같은 필드를 두 위치에서 렌더하되
 * **복제하지 않는다** — 폼 필드가 하나이므로 어디서 입력하든 자동 동기화된다
 * (memory `feedback_ui_engine_dual_truth_avoidance`).
 *
 * 배치 규칙은 `saleStdPlacement`(lib/calc/transfer-tax-split-acq-mode.ts) 단일 소스:
 *   · 일괄양도 → 축 A 한 카드(토지+건물) — 양도가액 안분 비율은 양도가액 축의 값이다
 *   · 구분양도 + 파트 환산 → 그 파트 섹션에 개별 카드 — 환산 분모는 파트의 값이다
 *
 * 계획서: docs/02-design/features/transfer-split-std-price-colocation.plan.md §5.2
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ownerSplitHousingNeedsTransferTotal } from "@/lib/calc/transfer-tax-split-acq-mode";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

interface FieldProps {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
}

/**
 * 양도시 **토지** 기준시가 — `㎡당 개별공시지가 × 면적`(§99①1호 **가목**).
 *
 * ⚠️ 주택(라목)이라도 **양도시 토지·건물 기준시가는 각자의 고유 값을 입력받는다**(결합 총액에서 빼서 만들지 않는다).
 * 양도가액 안분은 부가가치세법 시행령 §64①1호가 정한 대로 **각 파트의 고유 기준시가** 비율이다. 환산취득가의 분모는
 * 취득시와 같은 비례 척도(`양도시 개별주택가격 × 가목 ÷ (가목 + 나목)`, S3-1)이며 그 비례의 분자·분모가 이 값들이다.
 *
 * 기준일은 **양도일**이다 — 취득일이 아니다(§164③ 직전 고시분).
 */
export function TransferLandStdFields({ asset, onChange, transferDate }: FieldProps) {
  /**
   * 단가·면적 → 토지분 총액 기록.
   * 다중 키를 **단일 배치 onChange**로 처리 — 분리 호출 시 stale spread 덮어쓰기가 발생한다
   * (feedback_multikey_patch_stale_spread_overwrite).
   */
  function writeLandStd(perSqm: string, area: string) {
    const patch: Partial<AssetForm> = {
      standardPricePerSqmAtTransfer: perSqm,
      transferArea: area,
    };
    const p = parseAmount(perSqm);
    const a = parseFloat((area || "").replace(/,/g, "")) || 0;
    if (p > 0 && a > 0) {
      // StandardPriceInput·LandPriceLookupField와 동일 절사
      patch.landStandardPriceAtTransfer = String(Math.floor(p * a));
    }
    onChange(patch);
  }

  return (
    <>
      <LandPriceLookupField
        label="양도시 토지 공시지가"
        data-field="standardPricePerSqmAtTransfer"
        pricePerSqm={asset.standardPricePerSqmAtTransfer}
        onPricePerSqmChange={(v) => writeLandStd(v, asset.transferArea)}
        area={parseDecimal(asset.transferArea) || undefined}
        onAreaChange={(v) => writeLandStd(asset.standardPricePerSqmAtTransfer, v)}
        referenceDate={transferDate}
        jibun={asset.addressJibun}
        hint="양도일 직전 고시 개별공시지가 (원/㎡) — 취득일이 아니다 (소득령 §164③)"
        landStdPriceTestId="split-land-std-transfer"
        pricePerSqmTestId="split-land-std-transfer-persqm"
      />
      <FieldCard field="transferArea" label="토지 면적 (양도 당시)" unit="㎡" hint="양도시 토지 기준시가 = ㎡당 공시지가 × 이 면적">
        <DecimalInput
          value={asset.transferArea}
          onChange={(v) => writeLandStd(asset.standardPricePerSqmAtTransfer, v)}
          data-testid="split-land-std-transfer-area"
        />
      </FieldCard>
    </>
  );
}

/**
 * 양도시 **건물** 기준시가 — 국세청장 산정액(§99①1호 **나목**).
 *
 * 계산기 결과를 덮어쓸 수 있어야 하므로 편집 가능 입력 칸을 유지한다.
 * (반면 토지분(가목)은 `개별공시지가 × 면적`이 정의 그 자체라 별도 고시 총액이 없어
 * 수동 입력 칸을 두지 않는다 — 위 「토지기준시가」 자동 표시가 최종값.)
 *
 * 주택·일반건물 **모두** 계산기 경로로 산정한다(결합 총액에서 뺄셈으로 도출 금지 — 위 주석 참조).
 */
export function TransferBuildingStdFields({
  asset,
  onChange,
  transferDate,
  placement,
}: FieldProps & {
  /** hint 문안 분기 — 축 A는 안분 분모를 겸하지만, 파트 배치에서는 환산 분모 전용이다. `ownedPart` = 부담부증여 소유자 분리의 증여한 건물분(§159 평가액) */
  placement: "saleAxis" | "part" | "ownedPart" | "apportion" | "bgTransfer";
}) {
  return (
    <FieldCard
      field="buildingStandardPriceAtTransfer"
      label="양도시 건물 기준시가"
      unit="원"
      hint={
        placement === "saleAxis"
          ? "안분 분모 겸 환산취득가 분모 — 계산기로 산정 (§99①1호 나목)"
          : placement === "bgTransfer"
            ? "부담부증여 증여일(양도일) 건물분 — 증여가액·양도가액(소령 §159)과 환산 분모의 나목 — 계산기로 산정 (§99①1호 나목). 위치지수·부속토지 값은 계산기 안에서 입력합니다"
          : placement === "apportion"
            ? "일괄양도 안분 비율 분모(§166⑥ 단서)의 건물분 — 계산기로 산정 (§99①1호 나목). 위치지수·부속토지 값은 계산기 안에서 입력합니다"
          : placement === "ownedPart"
            ? "증여한 건물분의 평가액(증여가액·양도가액 산정 기준) — 계산기로 산정 (§99①1호 나목). 위치지수·부속토지 값은 계산기 안에서 입력합니다"
            : "환산취득가 분모 — 계산기로 산정 (§99①1호 나목). 위치지수·부속토지 값은 계산기 안에서 입력합니다"
      }
    >
      <div className="space-y-1.5">
        <CurrencyInput
          label=""
          hideUnit
          value={asset.buildingStandardPriceAtTransfer ?? ""}
          onChange={(v) => onChange({ buildingStandardPriceAtTransfer: v })}
          data-testid="split-building-std-transfer"
        />
        <div className="flex justify-end">
          <BuildingStdPriceModalButton
            lockedTaxType="transfer"
            buttonLabel="양도시 건물 기준시가 계산"
            initialAddress={{
              road: asset.addressRoad,
              jibun: asset.addressJibun,
              building: asset.buildingName,
              detail: asset.addressDetail,
              lng: asset.longitude,
              lat: asset.latitude,
              pnu: asset.addressPnu,
              dong: asset.addressDong || undefined,
              ho: asset.addressHo || undefined,
            }}
            // 「건물 기준시가 계산서」 서식 출력의 스냅샷 소스 — 키가 없으면 서식이 비어 출력된다.
            snapshotKey={`bsp-${asset.assetId}-split-transfer`}
            applyTimePoint="transfer"
            prefill={{
              landAreaM2: asset.transferArea,
              // 축 B — 기본정보 「건물 연면적」이 정본. 시점별 모달에 같은 값을 주입해
              // 3시점 불일치를 차단한다(GB·상가 선례, anchor A-3).
              floorArea: asset.buildingFloorArea || undefined,
              acquisitionDate: asset.acquisitionDate,
              transferDate,
              transferLandPricePerSqm: asset.standardPricePerSqmAtTransfer,
            }}
            onApply={(v: number) => onChange({ buildingStandardPriceAtTransfer: String(v) })}
          />
        </div>
      </div>
    </FieldCard>
  );
}

/**
 * 양도시 **개별주택가격**(결합 공시 — §99①1호 라목) — 환산취득가의 분모 척도 (S3-1 D-1 ⓑ).
 *
 * 취득시 개별주택가격을 가목:나목 비례로 안분하면(소유자 분리), 환산취득가액의 분모(양도시)도 같은 척도여야 한다 —
 * `양도시 개별주택가격 × 양도시 가목 ÷ (가목 + 나목)`. 아래 토지·건물 기준시가가 그 비례의 분자·분모다.
 * 매매 경로의 환산 토글(`CompanionAcqStdPriceSection`)이 이미 같은 폼 필드를 받는 경우에는 그쪽이 입력 정본이라
 * 여기서 중복 노출하지 않는다(`showTransferHousingTotalInAxisA`).
 */
function TransferHousingTotalField({ asset, onChange, transferDate }: FieldProps) {
  return (
    <div data-testid="split-housing-std-transfer-card" className="space-y-1.5">
      <label className="text-sm font-medium">
        양도시 개별주택가격 (원) <span className="text-destructive">*</span>
      </label>
      <StandardPriceInput
        data-field="standardPriceAtTransfer"
        propertyKind="house_individual"
        totalPrice={asset.standardPriceAtTransfer ?? ""}
        onTotalPriceChange={(v) => onChange({ standardPriceAtTransfer: v })}
        jibun={asset.addressJibun}
        dong={asset.addressDong}
        ho={asset.addressHo}
        referenceDate={transferDate}
        hint="환산취득가 분모 — 취득시와 같은 방식으로 개별주택가격(부수토지 포함)을 아래 토지·건물 기준시가 비율로 나눕니다 (§99①1호 라목)"
      />
    </div>
  );
}

/**
 * 축 A 카드가 양도시 개별주택가격 칸을 **직접** 여는가.
 *
 * 노출 술어(`ownerSplitHousingNeedsTransferTotal`)가 정본이다 — ⑧ 필수·④ 전송·⑫ 요구·엔진이 같은 술어를 쓴다.
 * 단 매매 + 자산 환산 토글이 켜져 있으면 `CompanionAcqStdPriceSection`이 같은 폼 필드 칸을 이미 갖고 있어 제외한다
 * (같은 `data-field`가 한 화면에 둘이 되지 않게).
 */
export function showTransferHousingTotalInAxisA(asset: AssetForm): boolean {
  if (!ownerSplitHousingNeedsTransferTotal(asset)) return false;
  return !(asset.acquisitionCause === "purchase" && asset.useEstimatedAcquisition);
}

/** 축 A(일괄양도) 래퍼 — 토지·건물을 한 카드에. 안분 비율은 두 값이 함께 있어야 성립한다. */
export function TransferStdPriceCard(props: FieldProps) {
  return (
    <div data-testid="split-sale-std-card">
      <ToneCard tone="emerald" title="양도시 기준시가 (§99①1호 가목·나목)">
        {showTransferHousingTotalInAxisA(props.asset) && <TransferHousingTotalField {...props} />}
        <TransferLandStdFields {...props} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-start">
          <TransferBuildingStdFields {...props} placement="saleAxis" />
        </div>
      </ToneCard>
    </div>
  );
}

/** 축 B 파트 섹션용 카드 — 토지분(가목). */
export function TransferLandStdPartCard(props: FieldProps) {
  return (
    <div data-testid="split-land-std-transfer-card">
      <ToneCard tone="emerald" title="토지 양도시 기준시가 (§99①1호 가목)">
        <TransferLandStdFields {...props} />
      </ToneCard>
    </div>
  );
}

/** 축 B 파트 섹션용 카드 — 건물분(나목). */
export function TransferBuildingStdPartCard(props: FieldProps) {
  return (
    <div data-testid="split-building-std-transfer-card">
      <ToneCard tone="emerald" title="건물 양도시 기준시가 (§99①1호 나목)">
        <TransferBuildingStdFields {...props} placement="part" />
      </ToneCard>
    </div>
  );
}
