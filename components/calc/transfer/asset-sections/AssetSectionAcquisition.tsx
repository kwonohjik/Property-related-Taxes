"use client";

/**
 * ③ 취득정보 — 취득원인 세부·신축 부수토지·세율 오버라이드·다필지·겸용 확장·상업용/일반건물/재개발 블록.
 * CompanionAssetCard L535–640 JSX를 그대로 이동.
 */
import { useAssetUnregistered } from "../use-asset-unregistered";
import { isParcelCarryoverUnsupported } from "@/lib/calc/parcel-carryover-scope";
import { PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE } from "@/lib/calc/companion-parcels";
import { isParcelBurdenedGiftUnsupported } from "@/lib/calc/parcel-burdened-gift-scope";
import { PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-burdened-gift-scope";
import { isParcelFamilyBusinessUnsupported } from "@/lib/calc/parcel-family-business-scope";
import { PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-family-business-scope";
import { PARCEL_CARRYOVER_NOTICE } from "@/lib/calc/parcel-carryover-scope";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { useState } from "react";
import type { AssetForm, ParcelFormItem } from "@/lib/stores/calc-wizard-store";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { OwnershipRatioBlock, type AssetSplitMode } from "../OwnershipRatioInput";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ParcelListInput } from "@/components/calc/inputs/ParcelListInput";
import { PreDeemedPurchaseOutOfScopeNotice } from "../PreDeemedPurchaseCard";
import { EXPR_VALUATION_MIN_TRANSFER_DATE } from "@/lib/tax-engine/expropriation-scope";
import { MixedUseExpandedPanel } from "../MixedUseSection";
import {
  CompanionLandRateOverrideToggle,
  NewConstructionPrimarySection,
} from "../CompanionAssetCardNewConstruction";
import { CompanionAcquisitionCauseSection } from "../CompanionAcquisitionCauseSection";
import { CommercialBuildingBlock } from "../CommercialBuildingBlock";
import { isGiftPreDeemedConversionAsset } from "@/lib/calc/gift-pre-deemed";
import { CommercialInheritanceStdPriceSection } from "../CommercialInheritanceStdPriceSection";
import { BuildingSec164Section } from "../BuildingSec164Section";
import { CommercialAppurtenantLandSection } from "../CommercialAppurtenantLandSection";
import { CommercialNblPartBasisFields } from "../CommercialNblPartBasisFields";
import { GeneralBuildingBlock } from "../GeneralBuildingBlock";
import { RedevelopmentBlock } from "../RedevelopmentBlock";
import { ParcelMergeStdPriceHint } from "../ParcelMergeStdPriceHint";
import { SuccessorRightAcquisitionBlock } from "../SuccessorRightAcquisitionBlock";
import { SuccessorRightTypeToggle } from "../SuccessorRightTypeToggle";
import { isSuccessorRightTransfer } from "@/lib/calc/transfer-successor-right";
import { NonHousingConversionExpandedPanel } from "../NonHousingConversionSection";
import { DepreciationField } from "../DepreciationField";
import { fractionalEntryBlockedReason as fractionalEntryBlockedReasonOf } from "./fractional-entry-gate";
import { bgIgnoresCommercialEstimated } from "@/lib/calc/bg-asset-acq-mode-scope";
import { RelatedPartyAcqPriceSection } from "../RelatedPartyAcqPriceSection";
import { parcelModeAreaResetPatch } from "@/lib/stores/calc-wizard-asset-area-scenario";
import { multiParcelSec163_9Proviso1Asset } from "@/lib/calc/multi-parcel-sec163-9";
import { multiParcelIgnoresAssetSec163_9 } from "@/lib/calc/multi-parcel-sec163-9";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  isNewConstruction: boolean;
  isPrimary: boolean;
  isOneHouseSingle?: boolean;
  /**
   * 판정 메뉴에서 사실을 넘겨받은 적이 있는가 (`hasJudgmentProvenance`) — P6-c-5.
   * 자산 카드 안의 두 안내 문구가 「가라」/「선언이 없다」를 가른다.
   */
  judgmentLoaded?: boolean;
  /*
   * 🔄 `wasRegulatedAtAcquisition`은 **지웠다** (P6-c-1) — 입주권 §⑥ 카드가 판정 메뉴 전용이
   *    되면서 이 체인의 소비처가 사라졌다. U1-03(배선 단절 → 경고 침묵) 감시는 판정 메뉴
   *    경로로 옮겼다: `__tests__/components/redev-right-exemption-prop-wiring.anchor.test.tsx`.
   */
  /** 자산 분할 모드 (Step1 단일 소스 — 토글 B checked·disabled·지분율 노출 도출) */
  splitMode: AssetSplitMode;
  /** 토글 B(지분분할) on/off — Step1에서 assets 조작·splitMode 전이 처리 */
  onFractionalToggle: (yes: boolean) => void;
  /** 첫 자산(index===0) 여부 — 토글 B 진입점 게이트 (isPrimaryForHouseholdFlags와 별개) */
  isFirst: boolean;
  /** 형제 자산 존재(assets.length>1) — 토글 B OFF Dialog 표시 조건 */
  hasSiblings: boolean;
  /** 지분 분할(축 B) 주 자산 카드에만 — 전 지분. 일반건물 최초공시 토글의 노출 축(`GeneralBuildingBlock.fractionalShares`). */
  gbFractionalShares?: readonly AssetForm[];
  /** 축 B 둘째 이후 원조합원 지분 — 첫 카드 권리가액(이 카드 권리가액과 다를 때만 · `shareRedevRightsValueMismatch`). */
  firstCardRedevRightsValue?: number;
  /** 주 자산 양도시 기준시가 총액이 일괄양도 안분 키인가(`bundleTransferStdIsApportionKey`) — ③ 소유자 분리 매매 환산 건물의 총액 칸을 가른다(V-6). 기본 false. */
  transferStdIsApportionKey?: boolean;
}

export function AssetSectionAcquisition({
  asset,
  onChange,
  transferDate,
  isNewConstruction,
  isPrimary,
  isOneHouseSingle,
  judgmentLoaded,
  splitMode,
  onFractionalToggle,
  isFirst,
  hasSiblings,
  gbFractionalShares,
  firstCardRedevRightsValue,
  transferStdIsApportionKey,
}: Props) {
  const unregistered = useAssetUnregistered(asset);
  const [pendingFractionalOff, setPendingFractionalOff] = useState(false);

  /**
   * 토글 B(지분 분할) 진입 차단 사유 — 판정은 `fractional-entry-gate.ts`가 한다.
   *
   * 🔴 종전에는 여기서 겸용·상가·재개발APT를 막았는데, 그 목록은 ⑧
   *   (`transfer-tax-validate.ts:79~131`)의 **낡은 복제본**이었다 — ⑧의 목록은 이미
   *   비어 있다(세 종류 모두 2026-09-03~04에 실측과 함께 열렸다). 토글 B가 지분 모드의
   *   유일한 진입점이라 그 조합들은 화면에서 도달 불가였고, Gate-A의 「나머지 지분을
   *   별도 자산으로 추가하세요」 안내와 맞물려 **완전한 dead-end**를 만들었다.
   */
  const fractionalEntryBlockedReason = fractionalEntryBlockedReasonOf(splitMode);

  /**
   * 지분율 — **지분 분할 모드 전용**으로 여기 남는다 (2026-08-11 사용자 확정).
   *
   * 「공유 지분율」(비-지분 모드)은 ① 기본정보 끝으로 옮겼다(`AssetSectionBasic`). 그 자리에서는
   * 「산정 방식 → 취득가액 → 기준시가」 흐름 한가운데를 끊었고, 지분은 취득 계산이 아니라
   * **이 물건 중 내 몫**이라는 자산 정체성이기 때문이다. 지분 분할 모드의 「취득 지분율」은
   * 취득시기·원인이 지분마다 다른 최상위 분기라 토글 B 직후(여기)가 맞다.
   */
  const ratioBlock = (
    <OwnershipRatioBlock
      numerator={asset.ownershipNumerator}
      denominator={asset.ownershipDenominator}
      label="취득 지분율"
      onChange={(patch) =>
        onChange({
          ...(patch.numerator !== undefined
            ? { ownershipNumerator: patch.numerator }
            : {}),
          ...(patch.denominator !== undefined
            ? { ownershipDenominator: patch.denominator }
            : {}),
        })
      }
    />
  );

  return (
    <>
      {/* 토글 B — 같은 물건 지분 분할 취득 (첫 자산 idx===0만 진입점).
          취득시기·취득원인이 지분마다 다른 최상위 분기이므로 취득원인·취득일보다 앞에 배치. */}
      {isFirst && (
        <>
          <ToggleCard
            tone="amber"
            title="같은 물건을 지분(%)별로 나눠 취득했나요?"
            description="한 물건의 소유 지분(%)을 나눠 여러 번 취득해 취득시기·취득원인이 다른 경우 (예: 60% 상속 + 40% 매매). 켜면 각 지분을 별도 자산으로 추가합니다. (※ 필지가 여러 개인 경우는 아래 ‘여러 필지’ 토글)"
            checked={splitMode === "fractional"}
            disabled={!!fractionalEntryBlockedReason}
            disabledReason={fractionalEntryBlockedReason}
            onCheckedChange={(yes) => {
              if (yes) onFractionalToggle(true);
              else if (hasSiblings) setPendingFractionalOff(true);
              else onFractionalToggle(false);
            }}
          />
          <Dialog open={pendingFractionalOff} onOpenChange={setPendingFractionalOff}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>지분 분할 모드를 끄시겠습니까?</DialogTitle>
                <DialogDescription>
                  추가한 지분 취득분 자산이 모두 삭제됩니다. 되돌릴 수 없습니다.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <button
                  type="button"
                  onClick={() => setPendingFractionalOff(false)}
                  className="rounded-md border border-border px-4 py-2 text-sm"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFractionalToggle(false);
                    setPendingFractionalOff(false);
                  }}
                  className="rounded-md bg-rose-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  삭제하고 끄기
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* 지분 모드: 지분율을 최상단(토글 B 직후·취득원인 앞)에 배치 — 취득시기·원인이
          지분마다 다른 최상위 분기이므로 지분율이 그 자산을 규정하는 첫 입력값. */}
      {splitMode === "fractional" && ratioBlock}

      {/* 입주권 지분 카드(둘째 이후) — 조합원 유형. ① 기본정보가 숨겨져 이 자리가 유일한 입력 경로다.
          지분마다 취득 경위가 다를 수 있다(원래 지분 = 원조합원, 추가 지분 = 승계). 첫 카드 값 복사가 아니다.
          취득원인 섹션 안의 취득가액 안내 카드·아래 승계/§166 블록이 이 값으로 갈리므로 그 앞에 둔다(UI 순서 = 로직 순서).
          ⑧ 문구 위치는 `successorTypeToggleSectionLabel`(③ 취득정보)과 같은 술어(`shareAcquisitionOnly`). */}
      {splitMode === "fractional" && !isFirst && asset.assetKind === "right_to_move_in" && (
        <SuccessorRightTypeToggle
          asset={asset}
          onChange={onChange}
          shareNote="※ 이 지분 카드만의 유형입니다. 지분마다 취득 경위가 다르면 카드별로 고르세요."
        />
      )}

      {/* 취득 원인 + 원인별 세부 입력 (별도 파일로 분리 — 800줄 정책) */}
      <CompanionAcquisitionCauseSection
        asset={asset}
        onChange={onChange}
        transferDate={transferDate}
        isNewConstruction={isNewConstruction}
        /* 아래 `GeneralBuildingBlock`과 **같은 술어**여야 한다 — 지분 카드에서 증축 상세는
           숨기면서 유무 토글만 노출되면 물건-수준 사실이 자산별로 갈린다. */
        shareAcquisitionOnly={splitMode === "fractional" && !isFirst}
        /* §164⑦ PHD는 ④가 primary에만 싣는다 — 첫 자산이 아니면 토글 대신 안내를 띄운다.
           `shareAcquisitionOnly`와 달리 **분할 모드를 가리지 않는다**(함께양도 컴패니언도 대상). */
        isNonPrimaryAsset={!isFirst}
        /* 파트 이월과세(C)는 함께 양도 자산이 있으면 계산하지 못한다 — 첫 자산 카드의 안내(N8) 근거. */
        hasCompanions={hasSiblings}
        isFractionalSplit={splitMode === "fractional"}
        transferStdIsApportionKey={transferStdIsApportionKey}
      />

      {/* 특수관계인 가격 조정(영 §163⑩) — 취득원인·취득일·취득가액을 정한 직후(계산 순서). 첫 자산만 · 매매 + 실지거래가액일 때만 */}
      <RelatedPartyAcqPriceSection asset={asset} onChange={onChange} isPrimary={isFirst} />

      {/* 신축주택 — 부수토지 한도 산정 섹션 (영 §154⑦) */}
      {isNewConstruction && asset.assetKind === "housing" && (
        <NewConstructionPrimarySection
          asset={asset}
          onChange={onChange}
        />
      )}

      {/* companion 토지 — 수동 세율 오버라이드 토글 (부수토지 일체과세 §89·영§154⑦) */}
      {asset.assetKind === "land" && !isPrimary && (
        <CompanionLandRateOverrideToggle
          asset={asset}
          onChange={onChange}
        />
      )}

      {/* 합병 후 분할 양도 취득시 기준시가 안내 (집행기준 99-164-4·5) — 취득일이 같으면 토글을 안 쓰므로 토글 밖에 둔다 */}
      {asset.assetKind === "land" && <ParcelMergeStdPriceHint />}

      {/* 다필지 토글 (토지 전용) — 함께 양도 둘째 이후 자산·지분 카드도 같다(계획서 companion-multi-parcel-support.plan.md). */}
      {asset.assetKind === "land" && (
        <ToggleCard
          tone="sky"
          title="여러 필지를 각각 다른 시기에 취득했나요? (환지·합병)"
          description="물리적으로 다른 2필지 이상을 취득원인·취득일 다르게 취득한 경우 (소득세법 시행령 §162①9호 단서). ※ 한 필지의 지분(%)을 나눈 경우는 위 ‘지분(%)별 취득’ 토글을 사용하세요."
          checked={asset.parcelMode ?? false}
          onCheckedChange={(checked) => {
            const defaultParcel: ParcelFormItem = {
              id: `parcel-${Date.now()}-0`,
              acquisitionDate: "",
              acquisitionMethod: "estimated",
              acquisitionPrice: "",
              acquisitionArea: "",
              transferArea: "",
              standardPricePerSqmAtAcq: "",
              standardPricePerSqmAtTransfer: "",
              expenses: "0",
              capitalExpenditure: "0",
              transferExpense: "0",
              useDayAfterReplotting: false,
              replottingConfirmDate: "",
              useExchangeLandReduction: false,
              entitlementArea: "",
              allocatedArea: "",
              priorLandArea: "",
              compensationPerSqm: "",
              compensationBasisStdPrice: "",
              areaScenario: "same",
            };
            onChange({
              ...(checked ? parcelModeAreaResetPatch(asset) : {}),
              parcelMode: checked,
              parcels: checked && (!asset.parcels || asset.parcels.length === 0)
                ? [defaultParcel]
                : asset.parcels,
            });
          }}
        >
          {isParcelCarryoverUnsupported(asset) && (
            // 다필지 × 이월과세 — ⑧·⑫가 막는다. 토글은 숨기지 않는다(저장된 폼이 「화면에 없는 칸」 dead-end가 되지 않게 · 계획서 parcel-carryover-gift Q-1 a).
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="parcel-carryover-unsupported">
                {PARCEL_CARRYOVER_NOTICE}
              </p>
            </ToneCard>
          )}
          {isParcelBurdenedGiftUnsupported(asset) && (
            // 다필지 × 부담부증여 — ⑧·⑫가 막는다. 위와 같은 이유로 토글은 숨기지 않는다(계획서 companion-multi-parcel-support Q-2 a).
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="parcel-burdened-gift-unsupported">
                {PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE}
              </p>
            </ToneCard>
          )}
          {isParcelFamilyBusinessUnsupported(asset) && (
            // 다필지 × 가업상속공제(§97의2④) — ⑧·⑫가 막는다. 위와 같은 이유로 토글은 숨기지 않는다.
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="parcel-family-business-unsupported">
                {PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE}
              </p>
            </ToneCard>
          )}
          {!isFirst && splitMode !== "fractional" && asset.landNature === "appurtenant" && (
            // 주택부수토지 카드 × 다필지 — 묶음에 주택이 있으면 ⑧·⑫가 막는다(Q-1 a).
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="parcel-appurtenant-unsupported">
                {PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE}
              </p>
            </ToneCard>
          )}
          <ParcelListInput
            isUnregistered={unregistered}
            parcels={asset.parcels ?? []}
            totalTransferPrice={parseAmount(asset.actualSalePrice || "0")}
            onChange={(parcels) => onChange({ parcels })}
            // 공익수용 §164⑨ 1호 필지별 min[] 특례 노출 조건 — 수용 + 양도 ≥ 2009.02.04.
            // (필지별 환산 여부는 ParcelListInput이 p.acquisitionMethod로 판정.
            //  다필지는 assetKind === "land" 전용이라 자산종류 축은 자명 — §164⑨ 가목)
            showExpropriationMin={
              asset.transferCause === "public_expropriation" &&
              !!transferDate &&
              transferDate >= EXPR_VALUATION_MIN_TRANSFER_DATE
            }
            // 소득세법 시행령 §163⑨ 단서 1호(필지별) — ④·⑥·⑧과 같은 자산 술어
            sec163_9Cause={
              multiParcelSec163_9Proviso1Asset(asset) && (asset.acquisitionCause === "inheritance" || asset.acquisitionCause === "gift")
                ? asset.acquisitionCause
                : undefined
            }
            // 상속·증여 다필지 — 필지 방식 실가(평가액) 고정(④⑥⑧과 같은 술어 · 가업상속 포함)
            methodFixedCause={
              multiParcelIgnoresAssetSec163_9(asset) && (asset.acquisitionCause === "inheritance" || asset.acquisitionCause === "gift")
                ? asset.acquisitionCause
                : undefined
            }
            transferDate={transferDate}
            jibun={asset.addressJibun || undefined}
          />
        </ToggleCard>
      )}

      {/* 의제취득일 전 매수 영 §176조의2④ 범위 밖 안내 — 다필지·이월과세는 매매 블록이 없어 공통 자리에 둔다 */}
      <PreDeemedPurchaseOutOfScopeNotice asset={asset} isNonPrimary={!isFirst} />

      {/* 겸용주택 확장 패널 — 체크박스 ON 시 직접 귀속 필요경비 위에 노출. */}
      {asset.assetKind === "housing" && (
        <MixedUseExpandedPanel
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
          useEstimatedAcquisition={asset.useEstimatedAcquisition}
          jibun={asset.addressJibun || undefined}
          shareCard={splitMode === "fractional" && !isFirst}
          fractionalSplit={splitMode === "fractional"}
        />
      )}

      {/* 건물 전체를 주택으로 용도변경 (§95⑤·⑥) — **확장 패널만**. 토글은 ① 기본정보에 있다
          (겸용주택과 배타라 한 자리에서 고르게 하고, ③ 기본 접힘으로 발견되지 않던 문제 해소).
          날짜·미리보기가 여기 남는 이유: 미리보기가 위쪽 취득일을 읽는다 — UI 순서 = 로직 순서.
          첫 자산(index 0) 한정: Step4의 거주기간·조정대상지역이 전부 assets[0] 전용이라
          비-primary 자산은 §95⑤2호 거주분이 항상 0이 된다. */}
      {asset.assetKind === "housing" && isFirst && (
        <NonHousingConversionExpandedPanel
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
        />
      )}

      {/* 상업용건물·오피스텔 환산취득가 입력 (assetKind === "commercial_building" 시만 표시)
          §163⑨: 상속 취득 상가는 상속개시일 평가액 직접(환산 아님) → 환산 토글 미노출.
          상속 평가액은 상단 상속 블록(CompanionAcqInheritanceBlock)의 "상속세 신고가액"으로 입력. */}
      {/* 1985 전 증여 상가도 상속처럼 환산 토글을 두지 않는다 — ③은 위 증여 ③ 칸으로 받는다(사용자 결정 Q-13 · PR-5). */}
      {/* 부담부증여는 취득가액을 부담부증여 카드가 정한다 — 환산 토글을 두지 않는다(V-2 · `bgIgnoresCommercialEstimated`). */}
      {asset.assetKind === "commercial_building" && asset.acquisitionCause !== "inheritance" && !isGiftPreDeemedConversionAsset(asset) && !bgIgnoresCommercialEstimated(asset) && (
        <CommercialBuildingBlock
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
          shareCard={splitMode === "fractional" && !isFirst}
        />
      )}

      {/* 상속 상가 §164⑥ 취득당시 기준시가 (2005.1.1 전 상속) — max(상증법 평가액, §164⑥). 소령 §163⑨2호. */}
      <CommercialInheritanceStdPriceSection asset={asset} onChange={onChange} transferDate={transferDate} shareCard={splitMode === "fractional" && !isFirst} />

      {/* 상속·증여 건물(토지 제외) §164⑤ 취득당시 기준시가 (기준일 연도 ≤ 2000) — max(상증법 평가액, §164⑤). 소령 §163⑨2호. */}
      <BuildingSec164Section asset={asset} onChange={onChange} transferDate={transferDate} />

      {/* 상업용건물 부수토지 초과분 비사업용 판정 (지방세령 §101①2호·§101②).
          위 환산 블록과 달리 **취득방법 무관**(상속 포함) — 환산 게이트 밖에 마운트한다. */}
      {/* 축 B 둘째 이후 지분 — 부수토지 판정 칸(무허가 · 전체 대지 · 바닥면적 · 용도지역 · 지정지역)은 물건 단위라 자산 1 값을 쓴다(④ · ⑧ 병합). */}
      {asset.assetKind === "commercial_building" && !(splitMode === "fractional" && !isFirst) && (
        <CommercialAppurtenantLandSection asset={asset} onChange={onChange} transferDate={transferDate} />
      )}
      {asset.assetKind === "commercial_building" && splitMode === "fractional" && !isFirst && (
        <p data-testid="cb-share-appurtenant-note" className="text-caption text-muted-foreground">
          부수토지 판정(집합건물 전체 대지 · 바닥면적 · 용도지역)은 같은 물건이라 자산 1에서 입력한 값을 씁니다.
        </p>
      )}
      {/* 초과분의 토지·건물 구분 — 취득 당시 2칸은 지분마다 취득일이 달라 이 카드에서 입력한다(양도 당시 2칸은 자산 1 값). */}
      {asset.assetKind === "commercial_building" && splitMode === "fractional" && !isFirst && (
        <CommercialNblPartBasisFields asset={asset} onChange={onChange} scope="acq" />
      )}

      {/* 일반건물(토지+건물 일괄) — 취득방법 무관 항상 마운트 (2026-05-10 실거래가 모드 지원) */}
      {asset.assetKind === "general_building" && (
        <GeneralBuildingBlock
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
          /**
           * 지분 분할의 **2번째 이후 지분**은 취득측만 입력받는다.
           * 양도시 기준시가·물건 사건(증축·용도변경)은 **물건-수준**이라 자산 1에서 한 번만 받고,
           * API 변환(`mergeGbPropertyLevel`)이 전 지분에 복사한다 — 여기서 또 받으면
           * 지분마다 다른 값이 들어가 Zod superRefine이 400을 던진다(설계 D1-3).
           */
          shareAcquisitionOnly={splitMode === "fractional" && !isFirst}
          fractionalShares={gbFractionalShares}
          isFractionalSplit={splitMode === "fractional"}
        />
      )}

      {/* 재개발/재건축 (시행령 §166) — 재개발APT(완공 신축주택 양도) + 입주권(조합원입주권 양도).
          종전에는 `redevelopment_apt` 하나만 열려 있어 **입주권을 고르면 §166 입력 UI가 아예 없었다**
          (관리처분 인가일·권리가액·청산금을 넣을 곳이 없음, 2026-08-13 제보).
          API 변환(`transfer-tax-api.ts:176`)·validate(`transfer-tax-validate-asset.ts:172`)·
          블록 내부 분기는 이미 두 종류를 모두 §166 경로로 처리하고 있었다 — UI만 빠져 있었다. */}
      {/* 승계조합원 입주권은 §166①의 「조합에 기존건물을 제공하고 취득한 조합원」이 아니다
          (2026-08-23). 권리가액·청산금 방향 같은 §166 입력이 성립하지 않으므로 전용 블록으로
          가른다 — 취득가액은 §97①1호 가목 실지거래가액(승계취득가 + 추가분담금)이다.
          술어는 `transfer-successor-right.ts` 단일 소스(API·validate·사이드바 공용). */}
      {isSuccessorRightTransfer(asset) ? (
        <SuccessorRightAcquisitionBlock asset={asset} onChange={onChange} transferDate={transferDate} isFractionalSplit={splitMode === "fractional"} />
      ) : (
        (asset.assetKind === "redevelopment_apt" || asset.assetKind === "right_to_move_in") && (
          <RedevelopmentBlock
            asset={asset}
            onChange={onChange}
            isOneHouseSingle={isOneHouseSingle}
            judgmentLoaded={judgmentLoaded}
            transferDate={transferDate}
            firstCardRedevRightsValue={firstCardRedevRightsValue}
            shareCard={splitMode === "fractional" && !isFirst}
            isFractionalSplit={splitMode === "fractional"}
          />
        )
      )}

      {/* §97③ 감가상각비 — 취득가액 산정 방식(실가·감정·매매사례·환산)과 무관하게 취득가액에서 공제하므로
          취득 섹션 맨 끝에 둔다. 받을 수 없는 구조는 칸 대신 이유를 알린다(`depreciation-scope.ts`). */}
      <DepreciationField asset={asset} onChange={onChange} isSingleAsset={!hasSiblings} />
    </>
  );
}
