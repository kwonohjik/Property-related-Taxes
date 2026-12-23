"use client";

/**
 * 비-매매 취득원인(상속·증여·신축 등)에서 **토지·건물 소유자 분리** 계산에 필요한 입력 블록.
 *
 * 계획서: docs/02-design/features/transfer-self-owns-non-purchase.plan.md §4.3
 *
 * 매매 경로(`CompanionAcqPurchaseBlock`)는 취득일 2열·취득시 기준시가·축 A를 모두 갖췄지만
 * 상속·증여 블록에는 하나도 없다. 그 상태로 소유자 토글만 노출하면 `calcSplitGain`이
 * null을 반환하고 `selfOwns`가 무시되어 **비소유 파트까지 전액 과세**된다
 * (transfer-tax.ts:315 — `splitDetail && selfOwns !== "both"`).
 *
 * 이 블록은 **조립만** 한다(로직 신설 없음):
 *   ① 취득시 기준시가 — `StandardPriceInput`(§166⑥ 안분 비율 소스)
 *   ② 축 A — `LandBuildingSaleSplitSection`(양도가액 구분/일괄 + 양도시 기준시가)
 *
 * 토지 취득일은 **입력받지 않는다** — 상속·증여는 취득일이 하나(상속개시일·증여일)이므로
 * API 변환이 `acquisitionDate`로 후퇴시킨다(`transfer-tax-api-split.ts`). 같은 날짜가 되어
 * `isSeparateAcquisition`이 false → 파트별 취득가액 완결 규칙 대신 기준시가 비율 안분 경로.
 * (건물만 상속받고 토지는 이전에 매매 취득한 경우처럼 **파트별 취득원인이 다른** 케이스는
 *  현 데이터 모델이 표현하지 못한다 — 별도 과제.)
 */

import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LandBuildingSaleSplitSection } from "./LandBuildingSaleSplitSection";
import { saleStdPlacement, effectivePartAcqMode } from "@/lib/calc/transfer-tax-split-acq-mode";
import { normalizeBuildingCauseInputs } from "@/lib/calc/transfer-land-part-cause";
import { ownerSplitDonorTotalFromCarryover } from "@/lib/calc/transfer-land-part-cause";
import { ownerSplitHousingNeedsBuildingStd } from "@/lib/calc/transfer-tax-split-acq-mode";
import { AcqBuildingStdField } from "./AcqBuildingStdField";
import { BuildingStdTwoPartsTotal } from "./BuildingStdTwoPartsTotal";
import { buildingStdAcqTwoPartsApplies } from "@/lib/calc/building-std-two-parts";
import { buildingAcqStdExpected } from "@/lib/calc/building-std-two-parts";
import { usesTransferAreaForAcqStdPrice } from "@/lib/calc/transfer-tax-api-helpers";
import { SplitPartCapexFields } from "./SplitPartCapexFields";
import { AcqAppraisalFields } from "./AcqAppraisalFields";
import { acqAppraisalApportionApplies } from "@/lib/calc/transfer-acq-appraisal";
import { toPropertyKind } from "./CompanionAcqPurchaseBlock.types";
import { isLandBuildingSplitable } from "./AssetOwnershipSplitSection";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export function NonPurchaseSplitInputsBlock(props: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
}) {
  const { asset, onChange } = props;

  // 매매는 `CompanionAcqPurchaseBlock`이 이미 전부 제공한다 — 중복 노출 금지.
  if (asset.acquisitionCause === "purchase") return null;
  if (!isLandBuildingSplitable(asset.assetKind)) return null;
  if ((asset.selfOwns ?? "both") === "both") return null;
  // 겸용주택은 자체 4부분 안분이 축을 지배한다(`isSeparateAcquisition`에서도 제외).
  if (asset.isMixedUseHouse) return null;

  // 양도시 기준시가 배치 — 축 A와 **같은 1회 계산**을 공유한다(하위 재파생 금지 규약).
  // ⏳ Phase 1-D부터 배치는 불변(항상 축 A) — §100③ 판정이 양쪽 기준시가를 요구한다.
  const saleStdPlace = saleStdPlacement();

  const ownedLabel = asset.selfOwns === "building_only" ? "건물" : "토지";
  // 주택 소유자 분리 — 개별주택가격 비례 안분의 분모(나목). 매매 경로(`CompanionAcqStdPriceSection`)와 같은 술어를 쓴다.
  const showAcqBuildingStd = ownerSplitHousingNeedsBuildingStd(asset);
  // 이월과세는 취득가액이 증여자 취득 당시 금액이라(소득세법 §97의2①1호) 이 칸도 증여자 취득 당시 기준시가다 — 시나리오 A의 파트 환산 분자·안분 비율
  //   (계획서 `carryover-estimated-owner-split.plan.md` Q-2). 미적용(B)의 증여일 평가액 안분도 같은 비율을 쓴다(기존 한계 — 계획서 V-1).
  const donorBasis = asset.acquisitionCause === "carryover_gift";
  const acqStdRefDate = donorBasis ? (asset.carryover?.donorAcquisitionDate ?? "") : asset.acquisitionDate;
  // 증여자 취득가액을 모르는(환산) 주택은 총액을 이월과세 블록에서 받는다 — 같은 칸을 두 번 받지 않는다(⑧ V8과 같은 술어).
  const donorTotalFromCarryover = ownerSplitDonorTotalFromCarryover(asset);
  // 건물(토지 제외) 소유자 분리 — 취득시 기준시가를 토지분 + 건물분 두 칸으로 받는다(⑧ V8-B · `withBuildingStdTotals`와 같은 술어).
  const buildingTwoParts = buildingStdAcqTwoPartsApplies(asset);
  const acqStdUsesTransferArea = usesTransferAreaForAcqStdPrice(asset.areaScenario);
  const acqStdArea = acqStdUsesTransferArea ? asset.transferArea : asset.acquisitionArea;

  return (
    <div className="space-y-3" data-testid="non-purchase-split-inputs">
      <ToneCard tone="amber">
        <p className="text-xs text-amber-900 dark:text-amber-200">
          토지·건물 소유자가 달라 <strong>{ownedLabel}분만</strong> 본인 양도소득으로 과세합니다.
          취득가액·양도가액은 아래 기준시가 비율로 토지·건물에 안분합니다 (소득세법 시행령 §166⑥).
        </p>
      </ToneCard>

      {/* ① 취득시 기준시가 — 취득가액 안분 비율의 소스(§99①1호 가목·나목).
          토지 기준시가 = ㎡당 개별공시지가 × 면적, 주택은 개별주택가격(총액)을 토지 : 건물(나목) 기준시가 비율로
          토지분·건물분에 **비례 안분**한다(S3-1 — 종전의 「건물분 = 총액 − 토지분」 뺄셈은 제거됐다).
          ⚠️ 의제취득일(1985.1.1.) 이전 상속은 `PreDeemedInputs`가 같은 `standardPriceAtAcq`
             필드에 총액을 넣는다 — 같은 폼 필드를 공유하므로 값이 어긋나지 않는다
             (components/calc/CLAUDE.md "같은 의미 폼 필드의 양방향 read/write" 규약). */}
      <div className="space-y-1.5">
        <label className="block text-sm font-medium">
          {donorBasis ? "증여자 취득 당시 기준시가 (원)" : "취득시 기준시가 (원)"} <span className="text-destructive">*</span>
        </label>
        {donorTotalFromCarryover && asset.assetKind === "building" ? (
          // 이월과세 환산 · 건물(토지 제외) — 총액은 이월과세 블록 값이고 엔진은 건물분을 「그 총액 − 토지분」으로 구한다. 건물분·합계 칸은 쓰이지 않아 그리지 않는다
          //   (계획서 building-std-remaining-fixes §3 V-8 · Q-2 a). 토지 ㎡당 칸은 엔진이 읽으므로 남긴다(V8-4 실측).
          <>
            <p className="text-caption leading-snug text-muted-foreground" data-testid="owner-split-donor-total-note-building">
              기준시가 총액은 위 이월과세 정보의 「증여자 취득 당시 기준시가」(토지분 + 건물분)를 씁니다 — 건물분은 그 총액에서 아래 토지분을 뺀 값입니다 (§166⑥).
            </p>
            <LandPriceLookupField
              label="증여자 취득 당시 토지 공시지가"
              data-field="standardPricePerSqmAtAcq"
              pricePerSqm={asset.standardPricePerSqmAtAcq}
              onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
              area={parseDecimal(acqStdArea) || undefined}
              onAreaChange={(v) => onChange(acqStdUsesTransferArea ? { transferArea: v } : { acquisitionArea: v })}
              referenceDate={acqStdRefDate}
              jibun={asset.addressJibun}
              hint="토지분(소득세법 §99①1호 가목) = ㎡당 개별공시지가 × 토지 면적(① 기본정보)"
              landStdPriceTestId="np-land-std-acq"
              pricePerSqmTestId="np-land-std-acq-persqm"
            />
          </>
        ) : donorTotalFromCarryover ? (
          <p className="text-caption leading-snug text-muted-foreground" data-testid="owner-split-donor-total-note">
            개별주택가격 총액은 위 이월과세 정보의 「증여자 취득 당시 기준시가」를 씁니다 — 아래 토지·건물 기준시가 비율로 토지분·건물분에 나눕니다 (§166⑥).
          </p>
        ) : buildingTwoParts ? (
          // 건물(토지 제외) — 토지분 + 건물분 두 칸 · 총액은 읽기 전용 합계(계획서 building-std-land-only-other-paths PR-2 · Q-3 a).
          //   종전 단가×면적 위젯은 총액에 토지분만 써서 엔진의 「총액 − 토지분」 건물분이 0이었다(P4).
          <>
            <LandPriceLookupField
              label={donorBasis ? "증여자 취득 당시 토지 공시지가" : "취득시 토지 공시지가"}
              data-field="standardPricePerSqmAtAcq"
              pricePerSqm={asset.standardPricePerSqmAtAcq}
              onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
              area={parseDecimal(acqStdArea) || undefined}
              onAreaChange={(v) => onChange(acqStdUsesTransferArea ? { transferArea: v } : { acquisitionArea: v })}
              referenceDate={acqStdRefDate}
              jibun={asset.addressJibun}
              hint="토지분(소득세법 §99①1호 가목) = ㎡당 개별공시지가 × 토지 면적(① 기본정보)"
              landStdPriceTestId="np-land-std-acq"
              pricePerSqmTestId="np-land-std-acq-persqm"
            />
            <AcqBuildingStdField asset={asset} onChange={onChange} transferDate={props.transferDate} variant="bundled" acqRefDate={acqStdRefDate} donorBasis={donorBasis} />
            <BuildingStdTwoPartsTotal
              label={donorBasis ? "증여자 취득 당시 기준시가" : "취득시 기준시가"}
              total={asset.standardPriceAtAcq ?? ""}
              expected={buildingAcqStdExpected(asset)}
              testId="np-std-total-acq"
            />
          </>
        ) : (
          <StandardPriceInput
            propertyKind={toPropertyKind(asset.assetKind)}
            totalPrice={asset.standardPriceAtAcq ?? ""}
            data-field="standardPriceAtAcq"
            fieldArea="acquisitionArea"
            fieldPricePerSqm="standardPricePerSqmAtAcq"
            onTotalPriceChange={(v) => onChange({ standardPriceAtAcq: v })}
            pricePerSqm={asset.standardPricePerSqmAtAcq ?? ""}
            onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
            area={asset.acquisitionArea ?? ""}
            onAreaChange={(v) => onChange({ acquisitionArea: v })}
            jibun={asset.addressJibun}
            dong={asset.addressDong}
            ho={asset.addressHo}
            referenceDate={acqStdRefDate}
            hint={
              showAcqBuildingStd
                ? "개별주택가격(부수토지 포함)을 아래 토지·건물 기준시가 비율로 토지분·건물분에 나눕니다 (§166⑥). 토지 기준시가 = ㎡당 공시지가 × 면적"
                : "토지·건물 안분 비율 산정 기준 (§166⑥)"
            }
          />
        )}
        {/*
          🔴 **주택은 여기서 막다른 길이었다** (2026-09-05 · 코드리뷰 Q14).

          `StandardPriceInput`의 단가×면적 모드는 `propertyKind`가 `land`·
          `building_non_residential`일 때만 열린다(`isAreaMode`). 주택은 `house_individual`로
          접혀 **총액 칸 하나만** 렌더됐는데, ⑧ V8은 셋을 모두 요구한다
          (`transfer-tax-validate-split.ts:133` — 단가·면적·총액). ⇒ 채울 칸이 없는데 차단되는
          영구 dead-end였다(memory `feedback_ui_gate_removes_sole_input_path`).

          매매 경로는 같은 요구를 이미 이 형태로 받고 있다 —
          `LandBuildingSplitSection`의 `PartAcqStdPrice`(토지 파트)가 `LandPriceLookupField` +
          별도 면적 칸을 쓴다. **형제 경로의 규약을 그대로 따른다**
          (memory `feedback_sibling_path_already_implements_rule` ·
           「개별공시지가 필드는 `LandPriceLookupField` 필수」 — components/calc/CLAUDE.md).

          주택은 세 값이 **서로 다른 사실**이라 셋 다 필요하다:
            총액 = 개별주택가격(§99①1호 라목) · 토지분 = ㎡당 개별공시지가(가목) × 면적.
          토지·건물 자산은 위 단가×면적 모드가 이미 셋을 채우므로 이 블록을 렌더하지 않는다.
        */}
        {toPropertyKind(asset.assetKind) !== "land" &&
          toPropertyKind(asset.assetKind) !== "building_non_residential" && (
            <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50/40 p-2 dark:bg-amber-950/40">
              <LandPriceLookupField
                label={donorBasis ? "증여자 취득 당시 토지 공시지가" : "취득시 토지 공시지가"}
                data-field="standardPricePerSqmAtAcq"
                pricePerSqm={asset.standardPricePerSqmAtAcq ?? ""}
                onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
                area={parseDecimal(asset.acquisitionArea) || undefined}
                referenceDate={acqStdRefDate}
                jibun={asset.addressJibun}
                hint="취득일 직전 고시 개별공시지가 (원/㎡) — 토지 기준시가(개별주택가격을 나누는 비율의 토지 몫) 산정 근거 (§99①1호 가목)"
              />
              <FieldCard field="acquisitionArea" label="토지 면적" unit="㎡" hint="토지분 기준시가 = ㎡당 공시지가 × 이 면적">
                <DecimalInput
                  value={asset.acquisitionArea ?? ""}
                  onChange={(v) => onChange({ acquisitionArea: v })}
                />
              </FieldCard>
              {/* 비례 안분의 분모(나목) — 계산 순서(총액 → 토지 → 건물)대로 토지 칸 바로 아래. 노출 ⇔ ⑧ 필수 ⇔ ④ 전송 ⇔ ⑫ 요구. */}
              {showAcqBuildingStd && (
                <AcqBuildingStdField
                  asset={asset}
                  onChange={onChange}
                  transferDate={props.transferDate}
                  variant="proportional"
                  acqRefDate={acqStdRefDate}
                  donorBasis={donorBasis}
                />
              )}
            </div>
          )}
      </div>

      {/* 취득 당시 감정평가가액 — 있으면 취득가액을 이 비율로 나눈다(부가령 §64①1호 단서). 노출 ⇔ ④ 전송 ⇔ ⑧·⑫ 쌍 검증(V-7). */}
      {acqAppraisalApportionApplies(asset) && <AcqAppraisalFields asset={asset} onChange={onChange} />}

      {/* 소유 파트 자본적지출 — 분리 계산은 파트 칸만 읽는다(⑧이 이 칸으로 안내 — D1-1 Check F2). */}
      <SplitPartCapexFields
        asset={asset}
        onChange={onChange}
        landOwned={asset.selfOwns === "land_only"}
        buildingOwned={asset.selfOwns === "building_only"}
        // ④·⑧과 같은 사본의 방식(상속·증여는 실거래가) — 매매에서 남은 파트 방식으로 안내를 바꾸지 않는다
        landMode={effectivePartAcqMode(normalizeBuildingCauseInputs(asset).landAcqMode, asset)}
        buildingMode={effectivePartAcqMode(normalizeBuildingCauseInputs(asset).buildingAcqMode, asset)}
      />

      {/* ② 축 A — 양도가액 구분/일괄 + 양도시 기준시가 */}
      <LandBuildingSaleSplitSection
        isBurdenedGift={asset.transferType === "burdened_gift"}
        saleSplitMode={asset.saleSplitMode ?? "apportioned"}
        // patch 덩어리를 그대로 전달 — 전환 시 쓰지 않는 값 정리가 함께 들어 있다.
        onSaleSplitModeChange={onChange}
        landTransferPrice={asset.landTransferPrice ?? ""}
        onLandTransferPriceChange={(v) => onChange({ landTransferPrice: v })}
        buildingTransferPrice={asset.buildingTransferPrice ?? ""}
        onBuildingTransferPriceChange={(v) => onChange({ buildingTransferPrice: v })}
        showStdCard={saleStdPlace.saleAxis}
        asset={asset}
        onAssetChange={onChange}
        transferDate={props.transferDate}
      />
    </div>
  );
}
