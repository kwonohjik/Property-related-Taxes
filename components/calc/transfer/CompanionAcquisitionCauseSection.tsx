"use client";

/**
 * 취득 원인 선택 + 원인별 세부 입력 블록 (CompanionAssetCard 분리).
 * 800줄 정책에 따라 CompanionAssetCard.tsx에서 추출 (2026-05-07).
 */

import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { CompanionAcqPurchaseBlock } from "./CompanionAcqPurchaseBlock";
import { CompanionAcqNewConstructionBlock } from "./CompanionAcqNewConstructionBlock";
import { AssetOwnershipSplitSection } from "./AssetOwnershipSplitSection";
import { NonPurchaseSplitInputsBlock } from "./NonPurchaseSplitInputsBlock";
import { LandPartCauseBlock } from "./LandPartCauseBlock";
import { BuildingCauseMixBlock } from "./BuildingCauseMixBlock";
import { computeEarliestDate } from "./NewConstructionDateBlock";
import { CompanionAcqInheritanceBlock } from "./CompanionAcqInheritanceBlock";
import { InheritanceIncidentalCostField } from "./inheritance/InheritanceIncidentalCostField";
import { CompanionAcqGiftBlock } from "./CompanionAcqGiftBlock";
import { LandHouseholdField } from "./LandHouseholdField";
import { useLandHouseholdQuestion } from "./LandHouseholdField";
import { isRedevSuccessorAptActualOnly } from "@/lib/calc/redev-acquisition-price-source";
import { isRedevSuccessorAptEstimable } from "@/lib/calc/redev-acquisition-price-source";
import { GiftHouseStdPriceSection } from "./GiftHouseStdPriceSection";
import { GiftLandStdPriceSection } from "./GiftLandStdPriceSection";
import { GiftPreDeemedConversionSection } from "./GiftPreDeemedConversionSection";
import { GiftHouseholdFactInputs } from "./GiftedSameHouseholdField";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { calcGiftHouseholdFactAsked } from "@/lib/calc/gift-household-payload";
import { PreDeemedEstimatedNotice } from "./PreDeemedEstimatedNotice";
import { CarryoverGiftBlock } from "./CarryoverGiftBlock";
import { CarryoverPartsSaleAxis } from "./CarryoverPartsSaleAxis";
import { NewConstructionDateBlock } from "./NewConstructionDateBlock";
import { GeneralBuildingAcquisitionCards } from "./GeneralBuildingAcquisitionCards";
import { GbInheritanceIncidentalCostFields } from "./GbInheritanceIncidentalCostFields";
import { FamilyBusinessInheritanceTransferSection } from "./FamilyBusinessInheritanceTransferSection";
import { deriveLegacyPartAcqMode } from "@/lib/calc/transfer-tax-split-acq-mode";
import { giftEstimationClearPatch } from "@/lib/calc/transfer-tax-split-acq-mode";
import { giftEstimationGenericScope } from "@/lib/calc/transfer-tax-validate-gift-163-9";
import { sec164LandLatchClearPatch } from "@/lib/calc/transfer-163-9-base-date";
import { allowsFamilyBusinessInheritance } from "@/lib/calc/transfer-fb-gate";
import { buildingDatePatch, effectiveBuildingCauseMix, effectiveCarryoverDonorSplit } from "@/lib/calc/transfer-land-part-cause";
import { effectiveBuildingCarryoverMix } from "@/lib/calc/transfer-land-part-cause";
import { isMixedBurdenedGift, mixedBgBlockedCause } from "@/lib/calc/burdened-gift-mixed-use-scope";
import {
  MIXED_USE_CARRYOVER_OPTION_HINT,
  isMixedCarryoverUnsupported,
} from "@/lib/calc/mixed-use-carryover-scope";
import { isMixedBgDeemedPath } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { bgSec163_9ProvisoKind } from "@/lib/calc/bg-163-9-proviso";
import { bgStdBasis } from "@/lib/calc/bg-163-9-proviso";
import { bgPreDeemedUsesThreeWay } from "@/lib/calc/bg-pre-deemed-mode";
import { multiParcelIgnoresAssetSec163_9 } from "@/lib/calc/multi-parcel-sec163-9";

const ACQUISITION_CAUSE_OPTIONS = [
  { value: "purchase", label: "매매" },
  { value: "inheritance", label: "상속" },
  { value: "gift", label: "증여" },
  { value: "carryover_gift", label: "이월과세(증여)" },
  { value: "newConstruction", label: "신축(자가건축)" },
] as const;

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  isNewConstruction: boolean;
  /** 지분 카드(fractional split 2번째 이후) — 일반건물 증축 유무 토글을 숨긴다(물건 사건). */
  shareAcquisitionOnly?: boolean;
  /**
   * 첫 자산이 아닌 자산 여부 — §164⑦ 3-시점 환산(PHD) 토글 노출 게이트.
   * 근거는 `CompanionAcqPurchaseBlock.types.ts`의 `isNonPrimaryAsset` 주석.
   */
  isNonPrimaryAsset?: boolean;
  /** 함께 양도하는 다른 자산이 있다(assets.length>1) — 파트 이월과세(C) 안내용 */
  hasCompanions?: boolean;
  /** 지분 자산의 축 — 부담부증여 담보 승 판정(`gbBgThreeWayParts`)에 넘긴다(`bgCollateralForcesStdAcq`와 같은 세 상태). */
  isFractionalSplit?: boolean;
  /** 주 자산 양도시 기준시가 총액이 일괄양도 안분 키인가(`bundleTransferStdIsApportionKey`) — ③ 소유자 분리 매매 환산 건물의 총액 칸을 가른다(V-6). 기본 false. */
  transferStdIsApportionKey?: boolean;
}

export function CompanionAcquisitionCauseSection({
  asset,
  onChange,
  transferDate,
  isNewConstruction,
  shareAcquisitionOnly,
  isNonPrimaryAsset,
  hasCompanions,
  isFractionalSplit,
  transferStdIsApportionKey,
}: Props) {
  // 부수토지 카드의 동일세대 질문에 「예」면 증여자 취득일이 필수다(⑧과 같은 술어)
  const landHouseholdQ = useLandHouseholdQuestion(asset);
  // 일반건물(토지+건물 일괄) — 토지/건물 2카드로 분리 표시
  if (asset.assetKind === "general_building") {
    return (
      <>
        <GeneralBuildingAcquisitionCards
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
          shareAcquisitionOnly={shareAcquisitionOnly}
          isFractionalSplit={isFractionalSplit}
        />
        {/* 토지분·건물분 상속·증여 부대비용(3차 C-1) — 파트 카드가 취득가액을 받으므로 자산 단위 칸 대신 파트별 칸 */}
        <GbInheritanceIncidentalCostFields asset={asset} onChange={onChange} />
      </>
    );
  }

  // D2(건물 상속·증여 + 토지 매매) 유효 여부 — **1회 계산해 아래 마운트 조건·매매 블록에 주입**한다(재파생 금지, `landCause` 주입과 같은 규약).
  const buildingCauseMix = effectiveBuildingCauseMix(asset);
  const d2On = !!buildingCauseMix;
  // 다필지 상속·증여 토지 — 필지 칸이 취득가액이라 자산 단위 §163⑨ 칸(①②③)은 ④가 보내지 않는다(3차 C-4 · ④⑧과 같은 술어)
  const parcelSkipsSec163_9 = multiParcelIgnoresAssetSec163_9(asset);
  /** 상속·증여·부담부증여로 승계한 조합원 완공 APT — 실거래가 고정(⑤ 라디오 없음 · 남은 추계 플래그는 칸 렌더에도 쓰지 않는다 · ④⑧ 같은 술어). 매매 승계는 추계 3종을 고른다. */
  const successorAptActualOnly = isRedevSuccessorAptActualOnly(asset);
  // P4 B(건물만 이월과세 + 토지 매매) — 매매 블록을 건물 원인 「이월과세(증여)」 모드로 열고 자산 전체 이월과세 블록을 대신한다(같은 1회 계산 주입 규약).
  const buildingCarryoverOn = effectiveBuildingCarryoverMix(asset);
  // 결정 #38-1·#38-3 — 첫 자산의 증여 주택(D2 제외 · 겸용 포함)에서 세대 사실을 묻는다(단건·다건 모두 — 다건 ④도 같은 빌더로 싣는다).
  //    ⑧ `validateAssetEntry`와 같은 게이트(`calcGiftHouseholdFactAsked`), ④ `buildCalcGiftHouseholdPayload`와 같은 술어.
  const giftHouseholdAsked = calcGiftHouseholdFactAsked(asset, { isPrimary: !isNonPrimaryAsset });

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">취득 원인</label>
      {/*
        🔴 종전에는 native 5열 고정 그리드(`grid-cols-5` + `whitespace-nowrap`)였다 (Q25 · Q29).
        반응형 브레이크포인트가 없어 375px에서 셀 폭이 50px 안팎이 되고 줄바꿈도 막혀,
        「이월과세(증여)」·「신축(자가건축)」 글자가 셀 밖으로 삐져나와 **어떤 취득원인을 고르는지
        읽을 수 없었다**. `layout="inline"`은 `flex-wrap`이라 폭에 맞춰 스스로 접힌다.

        ⚠️ `name`은 **자산마다 달라야** 한다 — 같으면 함께양도 카드들의 라디오가 한 그룹으로
           묶여 자산 1의 선택이 자산 2를 해제한다(§166⑥ 토글에서 같은 결함을 이미 고쳤다).
      */}
      <RadioCardGroup
        name={`acquisitionCause-${asset.assetId}`}
        data-field="acquisitionCause"
        tone="sky"
        layout="inline"
        value={asset.acquisitionCause ?? ""}
        options={ACQUISITION_CAUSE_OPTIONS.map((o) => {
          // 겸용 × 부담부증여는 증여자가 매매로 취득한 경우만 계산한다 — **현재 선택되지 않은** 옵션만 막는다(현재 값이 막힌 값이면 ⑧이 이 칸으로 점프시키고 다른 옵션은 눌린다).
          const blocked = isMixedBurdenedGift(asset) && o.value !== asset.acquisitionCause ? mixedBgBlockedCause(o.value) : null;
          // 겸용 × 이월과세는 지원하지 않는다(⑧·⑫와 같은 술어) — 현재 선택되지 않은 옵션만 막는다(이미 고른 값은 ⑧이 이 칸으로 점프시킨다).
          const noCarryover = o.value !== asset.acquisitionCause && isMixedCarryoverUnsupported({ ...asset, acquisitionCause: o.value });
          const hint = blocked ? blocked.short : noCarryover ? MIXED_USE_CARRYOVER_OPTION_HINT : null;
          return { value: o.value, label: o.label, ...(hint ? { disabled: true, hint } : {}) };
        })}
        onChange={(value) =>
          onChange({
            acquisitionCause: value,
            // 매매 → 비-매매 전환 시 `hasSeperateLandAcquisitionDate` stale 정리(2026-07-30).
            // 그 플래그는 매매 경로의 취득일 2열 UI 표시 상태이지 사용자 데이터가 아니다.
            // 남겨두면 토지 취득일이 채워진 채 상속으로 넘어갔을 때 `isSeparateAcquisition`이
            // true가 되어 파트별 취득가액 필수 → 입력 칸 없는 차단이 된다.
            ...(value !== "purchase" ? { hasSeperateLandAcquisitionDate: false } : {}),
            // 겸용은 매매에서만 토지 취득일 칸을 그린다 — 매매에서 넣은 토지 날짜가 숨은 채 남으면 소비처(`landAcquisitionDate || acquisitionDate`)가
            // 그 값을 읽어 상속개시일·증여일과 다른 토지 취득일로 계산했다(1985.1.1.을 사이에 두면 ⑫ 차단 · 2026-10-24). 비워서 건물 날짜를 따르게 한다.
            ...(value !== "purchase" && asset.isMixedUseHouse ? { landAcquisitionDate: "" } : {}),
            // D1-2 — 토글을 켠 호스트를 떠나면 태그를 비운다(원인 값은 보존). 남기면 매매 → 상속 → 매매 후 「취득일 다름」만
            // 켜도 그 방문에서 켠 적 없는 토지 원인이 되살아났다(D1-2 Check F2).
            ...(asset.landCauseHost && asset.landCauseHost !== value ? { landCauseHost: "" as const } : {}),
            // 상속 → 비-상속 전환 시 가업상속공제 §97의2④ stale 정리(A04 · 2026-09-02).
            // 카드가 화면에서 사라져 **사용자가 끌 방법이 없으므로** 여기서 지운다.
            // `migrateCarryoverFields`가 carryover에 대해 쓰는 것과 같은 규약이다.
            ...(value !== "inheritance" ? { familyBusinessInheritance: undefined } : {}),
            // 매매 → 증여·상속 전환 시 추계 플래그 stale 정리(B1 · 상속 2026-10-26). 두 카드에는 산정 방식 라디오가 없어 사용자가 끌 수 없다.
            // 재개발·입주권·일반건물·겸용은 범위 밖 — 플래그 의미가 다르거나 자체 경로가 있다(⑧ 라우팅과 같은 범위).
            ...(giftEstimationGenericScope(asset) ? giftEstimationClearPatch(value, asset) : {}),
            // 증여·상속 전환 시 토지등급 환산 래치 정리(B3) — §163⑨1호 맥락은 그 토글이 사라져 남은 켜짐을 끌 수 없다.
            ...sec164LandLatchClearPatch({ ...asset, acquisitionCause: value as typeof asset.acquisitionCause }),
          })
        }
      />

      {/* 신축(자가건축) — 사용승인일 4-시점 입력 블록 (영 §162①4호, G-5) */}
      {isNewConstruction && (
        <NewConstructionDateBlock
          occupancyApprovalDate={asset.occupancyApprovalDate ?? ""}
          onOccupancyApprovalDateChange={(v) =>
            onChange({
              occupancyApprovalDate: v,
              acquisitionDate:
                computeEarliestDate(v, asset.approvalCertificateDate ?? "", asset.temporaryApprovalDate ?? "", asset.actualUseDate ?? "") ?? "",
            })
          }
          approvalCertificateDate={asset.approvalCertificateDate ?? ""}
          onApprovalCertificateDateChange={(v) =>
            onChange({
              approvalCertificateDate: v,
              acquisitionDate:
                computeEarliestDate(asset.occupancyApprovalDate ?? "", v, asset.temporaryApprovalDate ?? "", asset.actualUseDate ?? "") ?? "",
            })
          }
          temporaryApprovalDate={asset.temporaryApprovalDate ?? ""}
          onTemporaryApprovalDateChange={(v) =>
            onChange({
              temporaryApprovalDate: v,
              acquisitionDate:
                computeEarliestDate(asset.occupancyApprovalDate ?? "", asset.approvalCertificateDate ?? "", v, asset.actualUseDate ?? "") ?? "",
            })
          }
          actualUseDate={asset.actualUseDate ?? ""}
          onActualUseDateChange={(v) =>
            onChange({
              actualUseDate: v,
              acquisitionDate:
                computeEarliestDate(asset.occupancyApprovalDate ?? "", asset.approvalCertificateDate ?? "", asset.temporaryApprovalDate ?? "", v) ?? "",
            })
          }
        />
      )}

      {/* 「토지·건물 소유자 다름」 — 취득원인 라디오 직하(2026-07-30 이동).
          이 토글이 「취득일 다름」을 강제로 켜므로 그보다 **앞**에 와야 위→아래 연쇄가 된다.
          현재 노출은 매매 전용(컴포넌트 내부 게이트) — 상속·증여 확대는 별도 PR. */}
      <AssetOwnershipSplitSection asset={asset} onChange={onChange} bundled={!!(isNonPrimaryAsset || hasCompanions)} />

      {/* 토지를 상속·증여로 취득하고 그 위에 건물을 신축한 경우 — 토지 파트 입력.
          취득원인이 자산 단위 단일값이라 종전엔 토지 취득일·취득가액 칸이 아예 없었다. */}
      <LandPartCauseBlock asset={asset} onChange={onChange} transferDate={transferDate} isNonPrimaryAsset={isNonPrimaryAsset} hasCompanions={hasCompanions} />

      {/* 건물을 상속·증여로 취득하고 토지는 매수한 경우(D2) — 토글. 켜면 아래 상속·증여 블록 대신 매매 블록이 건물 원인 모드로 마운트된다. */}
      <BuildingCauseMixBlock
        asset={asset}
        onChange={onChange}
        transferDate={transferDate}
        isNonPrimaryAsset={isNonPrimaryAsset}
        hasCompanions={hasCompanions}
      />

      {/* 신축(자가건축) — 신축비용(취득가액) 입력 블록 */}
      {isNewConstruction && (
        <CompanionAcqNewConstructionBlock
          fixedAcquisitionPrice={asset.fixedAcquisitionPrice}
          onFixedAcquisitionPriceChange={(v) => onChange({ fixedAcquisitionPrice: v })}
        />
      )}

      {(asset.acquisitionCause === "purchase" || d2On || buildingCarryoverOn) && (
        <CompanionAcqPurchaseBlock
          isNonPrimaryAsset={isNonPrimaryAsset}
          transferStdIsApportionKey={transferStdIsApportionKey}
          shareAcquisitionOnly={shareAcquisitionOnly}
          buildingCause={buildingCauseMix || (buildingCarryoverOn ? "carryover_gift" : "")}
          acquisitionDate={asset.acquisitionDate}
          // D2 상속 호스트는 상속개시일 3키를 한 patch로 쓴다(상속 블록과 같은 leaf) — 한쪽만 쓰면 다른 키가 stale로 남는다.
          onAcquisitionDateChange={(v) => onChange(d2On ? buildingDatePatch(asset.acquisitionCause, v) : { acquisitionDate: v })}
          onAcquisitionDateClamp={(v, original) =>
            onChange({ ...(d2On ? buildingDatePatch(asset.acquisitionCause, v) : { acquisitionDate: v }), preDeemedOriginalAcquisitionDate: original })
          }
          isSalesCaseAcquisition={successorAptActualOnly ? false : asset.isSalesCaseAcquisition}
          onIsSalesCaseAcquisitionChange={(v) => onChange({ isSalesCaseAcquisition: v })}
          similarSalesValue={asset.similarSalesValue}
          onSimilarSalesValueChange={(v) => onChange({ similarSalesValue: v })}
          similarSalesSource={asset.similarSalesSource}
          onSimilarSalesSourceChange={(v) => onChange({ similarSalesSource: v })}
          acquisitionSigunguCode={asset.acquisitionSigunguCode}
          useEstimatedAcquisition={successorAptActualOnly ? false : asset.useEstimatedAcquisition}
          onUseEstimatedChange={(v) => onChange({ useEstimatedAcquisition: v })}
          isAppraisalAcquisition={successorAptActualOnly ? false : asset.isAppraisalAcquisition}
          acqBasisActualOnly={successorAptActualOnly}
          successorAptEstimateNote={isRedevSuccessorAptEstimable(asset)}
          estimateReferenceDate={isRedevSuccessorAptEstimable(asset) ? asset.redevCompletionDate || undefined : undefined}
          onIsAppraisalAcquisitionChange={(v) => onChange({ isAppraisalAcquisition: v })}
          fixedAcquisitionPrice={asset.fixedAcquisitionPrice}
          onFixedAcquisitionPriceChange={(v) => onChange({ fixedAcquisitionPrice: v })}
          standardPriceAtAcq={asset.standardPriceAtAcq}
          onStandardPriceAtAcqChange={(v) => onChange({ standardPriceAtAcq: v })}
          standardPriceAtTransfer={asset.standardPriceAtTransfer}
          onStandardPriceAtTransferChange={(v) => onChange({ standardPriceAtTransfer: v })}
          transferDate={transferDate}
          jibun={asset.addressJibun || undefined}
          dong={asset.addressDong || undefined}
          ho={asset.addressHo || undefined}
          assetKind={asset.assetKind}
          acquisitionArea={asset.acquisitionArea || undefined}
          onAcquisitionAreaChange={(v) => onChange({ acquisitionArea: v })}
          acqAreaLabel={asset.areaScenario === "increase" ? "종전토지 면적 (㎡)" : undefined}
          transferArea={asset.transferArea || undefined}
          onTransferAreaChange={(v) => onChange({ transferArea: v })}
          transferAreaLabel={asset.areaScenario === "increase" ? "권리면적 (㎡)" : undefined}
          standardPricePerSqmAtAcq={asset.standardPricePerSqmAtAcq}
          onStandardPricePerSqmAtAcqChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
          standardPricePerSqmAtTransfer={asset.standardPricePerSqmAtTransfer}
          onStandardPricePerSqmAtTransferChange={(v) => onChange({ standardPricePerSqmAtTransfer: v })}
          pre1990Form={{
            pre1990Enabled: asset.pre1990Enabled,
            pre1990PricePerSqm_1990: asset.pre1990PricePerSqm_1990,
            pre1990PricePerSqm_atTransfer: asset.pre1990PricePerSqm_atTransfer,
            pre1990Grade_current: asset.pre1990Grade_current,
            pre1990Grade_prev: asset.pre1990Grade_prev,
            pre1990Grade_atAcq: asset.pre1990Grade_atAcq,
            pre1990GradeMode: asset.pre1990GradeMode,
          }}
          onPre1990Change={(patch) => onChange(patch)}
          isSelfBuilt={asset.isSelfBuilt}
          onIsSelfBuiltChange={(v) => onChange({ isSelfBuilt: v })}
          buildingType={asset.buildingType}
          onBuildingTypeChange={(v) => onChange({ buildingType: v })}
          constructionDate={asset.constructionDate}
          onConstructionDateChange={(v) => onChange({ constructionDate: v })}
          extensionFloorArea={asset.extensionFloorArea}
          onExtensionFloorAreaChange={(v) => onChange({ extensionFloorArea: v })}
          extensionStdPriceAtAcquisition={asset.extensionStdPriceAtAcquisition}
          onExtensionStdPriceAtAcquisitionChange={(v) => onChange({ extensionStdPriceAtAcquisition: v })}
          extensionAppraisalValue={asset.extensionAppraisalValue}
          onExtensionAppraisalValueChange={(v) => onChange({ extensionAppraisalValue: v })}
          selfOwns={asset.selfOwns ?? "both"}
          onSelfOwnsChange={(v) => {
            onChange({
              selfOwns: v,
              hasSeperateLandAcquisitionDate: v !== "both" ? true : asset.hasSeperateLandAcquisitionDate,
            });
          }}
          hasSeperateLandAcquisitionDate={asset.hasSeperateLandAcquisitionDate}
          onHasSeperateLandAcquisitionDateChange={(v) =>
            // 분리 진입 시 파트 모드를 자산 전체 레거시 플래그에서 파생해 기록한다.
            // "actual" 하드코딩 금지 — 상단에서 이미 환산·감정을 고른 사용자의 선택이
            // 조용히 실거래가로 바뀐다. 상단 라디오는 별개 취득에서 숨겨지므로 복구도 불가능하다.
            // 다중 키를 한 번에 바꾸므로 **단일 배치 onChange**로 처리
            // (feedback_multikey_patch_stale_spread_overwrite — 분리 호출 시 stale spread 덮어쓰기).
            onChange({
              hasSeperateLandAcquisitionDate: v,
              ...(v
                ? {
                    landAcqMode: asset.landAcqMode || deriveLegacyPartAcqMode(asset),
                    buildingAcqMode: asset.buildingAcqMode || deriveLegacyPartAcqMode(asset),
                  }
                : {}),
            })
          }
          landAcquisitionDate={asset.landAcquisitionDate}
          onLandAcquisitionDateChange={(v) => onChange({ landAcquisitionDate: v })}
          onLandAcquisitionDateClamp={(v, original) => onChange({ landAcquisitionDate: v, preDeemedOriginalLandAcquisitionDate: original })}
          landTransferPrice={asset.landTransferPrice}
          onLandTransferPriceChange={(v) => onChange({ landTransferPrice: v })}
          buildingTransferPrice={asset.buildingTransferPrice}
          onBuildingTransferPriceChange={(v) => onChange({ buildingTransferPrice: v })}
          landAcquisitionPrice={asset.landAcquisitionPrice}
          onLandAcquisitionPriceChange={(v) => onChange({ landAcquisitionPrice: v })}
          buildingAcquisitionPrice={asset.buildingAcquisitionPrice}
          onBuildingAcquisitionPriceChange={(v) => onChange({ buildingAcquisitionPrice: v })}
          landDirectExpenses={asset.landDirectExpenses}
          onLandDirectExpensesChange={(v) => onChange({ landDirectExpenses: v })}
          buildingDirectExpenses={asset.buildingDirectExpenses}
          onBuildingDirectExpensesChange={(v) => onChange({ buildingDirectExpenses: v })}
          landStandardPriceAtTransfer={asset.landStandardPriceAtTransfer}
          onLandStandardPriceAtTransferChange={(v) =>
            onChange({ landStandardPriceAtTransfer: v })
          }
          buildingStandardPriceAtTransfer={asset.buildingStandardPriceAtTransfer}
          onBuildingStandardPriceAtTransferChange={(v) =>
            onChange({ buildingStandardPriceAtTransfer: v })
          }
          asset={asset}
          onAssetChange={onChange}
        />
      )}

      {asset.acquisitionCause === "inheritance" && !d2On && (
        <CompanionAcqInheritanceBlock
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
          shareCard={shareAcquisitionOnly}
        />
      )}

      {asset.acquisitionCause === "gift" && !d2On && (
        <CompanionAcqGiftBlock
          acquisitionDate={asset.acquisitionDate}
          onAcquisitionDateChange={(v) => onChange({ acquisitionDate: v })}
          donorAcquisitionDate={asset.donorAcquisitionDate}
          onDonorAcquisitionDateChange={(v) => onChange({ donorAcquisitionDate: v })}
          fixedAcquisitionPrice={asset.fixedAcquisitionPrice}
          onFixedAcquisitionPriceChange={(v) => onChange({ fixedAcquisitionPrice: v })}
          // 의제취득일 전 토지·주택·상가·건물을 시가로 평가한 부담부증여는 ① 증여 신고가액이 3자 max 후보라 칸을 연다(계획서 §18 · Q-24·Q-14)
          isBurdenedGift={asset.transferType === "burdened_gift" && !bgPreDeemedUsesThreeWay(asset)}
          // 겸용 · 시가 평가 — 증여일 평가액(주택분·상가분)이 취득가액이고 그 칸은 겸용 「주택·상가 기준시가」에 있다(PR-7b-7a) — 「쓰이지 않는다」 안내를 띄우지 않는다
          bgPartReportedElsewhere={isMixedBgDeemedPath(asset)}
          bgStdBasis={bgStdBasis(asset)}
          bgProvisoKind={bgSec163_9ProvisoKind(asset)}
          // 겸용 — 증여일 평가액은 주택분·상가분 칸이 받는다(이 칸은 세액에 쓰이지 않는다 · 계획서 mixed-gift-fixed-acq-price Q-1 a)
          // ④(`buildMixedUsePayload`)·⑫와 같은 술어 — 주택이 아닌데 겸용 플래그만 남은 잔재(이력 복원)는 칸을 보인다(⑫가 요구하므로 숨기면 막다른 길)
          mixedUseReportedElsewhere={asset.assetKind === "housing" && !!asset.isMixedUseHouse}
          // 다필지 — 필지 칸이 취득가액(④⑧과 같은 술어 · 3차 C-4)
          parcelReportedElsewhere={parcelSkipsSec163_9}
          donorDateRequiredForHousehold={giftHouseholdAsked}
          donorDateRequiredForLandHousehold={landHouseholdQ?.host === "card" && landHouseholdQ.answer === "yes"}
          incidentalCostSlot={<InheritanceIncidentalCostField asset={asset} onChange={onChange} />}
        />
      )}

      {/* 결정 #38-1 — 증여받은 주택의 「증여자와 계속 같은 세대」 사실(판정 메뉴와 같은 칸·같은 ⑧ 규칙). 부담부증여 양도도 같다.
          ④는 첫 자산만 싣는다 — 함께 양도하는 자산·건물만 증여받은 주택(D2)에는 칸을 열지 않는다(⑧·④와 같은 술어). */}
      {giftHouseholdAsked && (
        <ToneCard
          tone="violet"
          title="증여자와의 세대 관계 — 1세대1주택 비과세 판정"
          titleExtra={<LawArticleModal legalBasis="소득세법 시행령 §154 ①" label="시행령 §154①" />}
        >
          <p className="mb-3 text-caption text-muted-foreground">
            증여일부터 양도일까지 증여자와 계속 같은 세대였다면 비과세 판정의 보유기간을 세대가 이 주택 보유를 시작한 날부터 통산합니다.
            장기보유특별공제와 세율의 보유기간은 증여일부터입니다.
          </p>
          <GiftHouseholdFactInputs asset={asset} onChange={onChange} showDonorAcquisitionDate={false} />
        </ToneCard>
      )}

      {/* 증여 주택 §164⑤~⑦ 취득당시 기준시가 — max(증여일 상증법 평가액, §164⑤~⑦). 소령 §163⑨2호.
          자체 게이트(증여 + 주택 + 최초공시 前)를 가지므로 상가 섹션과 같이 무조건 마운트한다.
          상속은 CompanionAcqInheritanceBlock 경로가 같은 위젯을 이미 렌더한다(중복 없음). */}
      {!d2On && <GiftHouseStdPriceSection asset={asset} onChange={onChange} transferDate={transferDate} />}

      {/* 증여 토지 §164④ 취득당시 기준시가 — max(증여일 상증법 평가액, §164④). 소령 §163⑨1호.
          환산(나목)과 무관한 가목 입력이라 환산 모드 토글 밖에 둔다. */}
      {!d2On && !parcelSkipsSec163_9 && <GiftLandStdPriceSection asset={asset} onChange={onChange} transferDate={transferDate} />}

      {/* 의제취득일(1985.1.1.) 전 증여 — ③ 환산취득가액의 분자·분모(①·② 칸 뒤 · 상속 `PreDeemedInputs`와 같은 칸). 자체 게이트
          (`isGiftPreDeemedConversionAsset` — ④ 전송 게이트와 같은 술어). 상가는 위 증여 블록 뒤에 오고 §164⑥ 칸은 아래 상가 섹션에 있다
          (상속 상가와 같은 배치). 계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §16. */}
      {!d2On && !parcelSkipsSec163_9 && <GiftPreDeemedConversionSection asset={asset} onChange={onChange} transferDate={transferDate} shareCard={shareAcquisitionOnly} />}

      {/* 의제취득일 前 상속·증여 + ①·② 미충족 → §163⑨ 평가액 미반영 안내 + 「가목 확인 불가」 선언.
          E-1(U2-E)로 **차단이 붙었다** — 선언이 없으면 `clauseADeclarationError`가 계산을 막는다.
          자체 게이트(⑧ validate와 같은 술어)를 가지므로 취득원인 분기 없이 마운트한다.

          ⚠️ **위치가 의미를 만든다** — 「①도 ②도 없다」는 판정이므로 ①·② 입력칸을 **모두 보여준 뒤**에
             와야 한다. 상속은 위 `CompanionAcqInheritanceBlock`이, 증여는 바로 위 두 §164 섹션이
             그 칸을 낸다. 그래서 가업상속공제(§97의2④)는 이 아래로 미뤘다 — 종전에는 그것이 ①과
             선언 토글 사이에 끼어 "못 구하겠다"는 사용자가 무관한 카드를 지나쳐야 했다. */}
      {!d2On && !parcelSkipsSec163_9 && <PreDeemedEstimatedNotice asset={asset} onChange={onChange} />}

      {/* 가업상속공제 §97의2④ 의제 취득가액 — 상속 취득원인 시만 표시.
          §163⑨의 ①②③ 결정이 끝난 **뒤에 얹히는 특례**라 순서상으로도 여기가 맞다. */}
      {allowsFamilyBusinessInheritance(asset) && (
        <FamilyBusinessInheritanceTransferSection
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
        />
      )}

      {asset.acquisitionCause === "carryover_gift" && !buildingCarryoverOn && (
        <CarryoverGiftBlock
          asset={asset}
          transferDate={transferDate ?? ""}
          onChange={onChange}
          isNonPrimaryAsset={isNonPrimaryAsset}
          hasCompanions={hasCompanions}
        />
      )}

      {/* 부수토지 카드의 동일세대 질문 — 상속·증여·이월과세 입력 뒤(증여일·증여자 취득일을 읽는다). 분리취득 주택은 토지 날짜 칸 뒤에서 묻는다. */}
      <LandHouseholdField asset={asset} onChange={onChange} host="card" />

      {/* 파트 이월과세 C(증여자가 토지·건물을 다른 날 취득) — 수증자 파트 자본적지출 + 양도가액 구분·양도시 기준시가(축 A).
          노출 술어는 ④ 전송·⑧ 필수와 같은 `effectiveCarryoverDonorSplit` 하나다. */}
      {effectiveCarryoverDonorSplit(asset, { isNonPrimary: isNonPrimaryAsset }) && (
        <CarryoverPartsSaleAxis asset={asset} onChange={onChange} transferDate={transferDate} />
      )}

      {/* 비-매매 취득원인의 소유자 분리 입력 — 취득시 기준시가(§166⑥ 안분 비율) + 축 A.
          매매는 `CompanionAcqPurchaseBlock`이 이미 제공하므로 내부 게이트로 비노출된다.
          이 입력이 없으면 `calcSplitGain`이 null → `selfOwns` 무시 → 비소유 파트까지 과세. */}
      <NonPurchaseSplitInputsBlock asset={asset} onChange={onChange} transferDate={transferDate} />
    </div>
  );
}
