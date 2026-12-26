"use client";

/**
 * 「토지는 다른 원인으로 취득」 — 건물과 토지의 취득원인이 다른 주택·건물의 토지 파트 입력.
 *
 * 계획서: docs/00-pm/transfer-acq-cause-mixed.plan.md §10 (D1) · 종전 docs/02-design/features/transfer-part-acquisition-cause.plan.md
 *
 * 호스트 = 건물(자산 단위) 취득원인:
 *   · **신축** — 사용승인일 4시점 + 신축비용만 받는 경로라 토지 취득일·평가액 칸이 없었다(종전 토지 취득가액 0 →
 *     과대과세). 블록이 토지 칸·파트 자본적지출·축 A(양도가액 구분)를 직접 가진다.
 *   · **매매**(D1-2) — 매매 경로는 토지 취득일(날짜 2열)·토지 가액(취득가액 산정 방식 ①)을 이미 가진다. 블록은
 *     원인·피상속인 취득일·고지만 두고, 기존 칸의 라벨·잠금은 `CompanionAcqPurchaseBlock`이 유효 원인을 1회 계산해
 *     내려 바꾼다(UI 설계 §2.2 X안 — 같은 testid 두 벌 금지).
 *
 * ## 엔진 전달 방식
 * 취득가액: 상속 §163⑨ 평가액·증여 신고가액은 모두 "확인된 취득가액"이므로 `landAcqMode="actual"` +
 * `landAcquisitionPrice`로 흘린다(상속·증여 토지의 추계는 엔진·⑫·⑧이 막는다 — D0 G-2).
 * 세율 보유기간: `landAcquisitionCause`·`landDecedentAcquisitionDate`가 엔진에 전달되어 상속 토지는
 * 피상속인 취득일부터 통산한다(「소득세법」 §104②1호 — `transfer-tax-appurtenant-land.ts`). 단순 증여는
 * 통산 대상이 아니다(같은 항 2호는 §97의2① 이월과세 자산만). 장기보유특별공제는 파트별 취득일부터(§95④).
 *
 * 토글 ON/OFF가 `landCauseHost`를 쓰는 **유일한** 지점이다 — 유효 원인은 그 값이 지금 취득원인과 같을 때만 성립한다
 * (`effectiveLandAcquisitionCause` — 신축에서 켠 잔재가 매매에서 되살아나지 않게).
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LandBuildingSaleSplitSection } from "./LandBuildingSaleSplitSection";
import { saleStdPlacement } from "@/lib/calc/transfer-tax-split-acq-mode";
import { deriveLegacyPartAcqMode } from "@/lib/calc/transfer-tax-split-acq-mode";
import { landPartCauseApplicable } from "@/lib/calc/transfer-land-part-cause";
import { partDonorEstimated } from "@/lib/calc/transfer-land-part-cause";
import { landCauseDisplay } from "@/lib/calc/transfer-land-part-cause";
import { landPartCauseDateNotice } from "@/lib/calc/transfer-land-part-cause";
import { effectiveSelfOwns } from "@/lib/calc/self-owns-scope";
import { SplitPartCapexFields } from "./SplitPartCapexFields";
import { LandSec164Card } from "./LandSec164Card";
import { RebuiltHouseLandBlock } from "./RebuiltHouseLandBlock";
import { LAND_CAUSE_META, type LandCause } from "./land-cause-meta";
import { LandCarryoverCard } from "./LandCarryoverCard";
import { LandCarryoverDateNote } from "./LandCarryoverDateNote";
import { LandHouseholdField } from "./LandHouseholdField";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const CAUSE_OPTIONS: RadioCardOption<LandCause>[] = [
  { value: "inheritance", label: "상속" },
  { value: "gift", label: "증여" },
  // P3 A — 토지만 이월과세(소득세법 §97의2①). 함께 양도하는 두 번째 이후 자산에는 두지 않는다(엔진 S0 — 첫 자산에서만 계산).
  { value: "carryover_gift", label: "이월과세(증여)" },
];

/** 호스트 공용 — 증여 이월과세 고지 · 원인 라디오. */
function LandCauseFields(props: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  cause: LandCause;
  isNonPrimaryAsset?: boolean;
}) {
  const { asset, onChange, cause } = props;
  const options = props.isNonPrimaryAsset ? CAUSE_OPTIONS.filter((o) => o.value !== "carryover_gift") : CAUSE_OPTIONS;
  return (
    <>
      {/* 증여 — 배우자·직계존비속 이월과세(§97의2①) 대상이면 「이월과세(증여)」를 고르라는 고지(N1 · D0 R-1).
          법이 자동 적용하는 규정이라 「증여」로 고른 사용자가 고지 없이 일반 증여로 계산받지 않게 한다. */}
      {cause === "gift" && (
        <ToneCard tone="amber">
          <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="land-gift-carryover-notice">
            양도일부터 소급하여 10년(2023.1.1. 전 증여는 5년) 이내에 <strong>배우자·직계존비속</strong>으로부터 증여받은 토지는
            취득가액·보유기간을 증여자 기준으로 계산하는 이월과세 대상입니다(소득세법 §97의2①).{" "}
            {props.isNonPrimaryAsset ? (
              <>함께 양도하는 두 번째 이후 자산에서는 이 계산을 지원하지 않으며, 토지는 일반 증여(증여일 평가액·증여일 취득)로 계산됩니다.</>
            ) : (
              <>
                이월과세 대상이면 위 토지 취득 원인에서 <strong>「이월과세(증여)」</strong>를 선택하세요. 「증여」는 그 밖의 사람에게서
                증여받았거나 위 기간이 지난 경우에 고르며, 증여일 평가액·증여일 취득의 일반 증여로 계산됩니다.
              </>
            )}
          </p>
        </ToneCard>
      )}

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">토지 취득 원인</p>
        <div data-testid="land-acq-cause">
          <RadioCardGroup
            name={`landAcquisitionCause-${asset.assetId ?? "primary"}`}
            tone="amber"
            layout="inline"
            options={options}
            value={cause}
            // Q-8 — 이월과세로 바꾸면 토지 취득일을 증여 등기접수일(입력돼 있으면)로 같은 patch에서 맞춘다. 되돌릴 때는 날짜를 그대로 둔다(일반 증여에서도 증여일이다).
            onChange={(v) =>
              onChange(
                v === "carryover_gift" && asset.landCarryover?.giftRegistryDate
                  ? { landAcquisitionCause: v, landAcquisitionDate: asset.landCarryover.giftRegistryDate }
                  : { landAcquisitionCause: v },
              )
            }
          />
        </div>
      </div>
    </>
  );
}

/** §104②1호 — 상속 토지의 세율 판정 보유기간은 피상속인 취득일부터 통산한다(필수 — ⑧·⑫). 단순 증여는 칸 없음(D0 G-8). */
function DecedentDateField(props: { asset: AssetForm; onChange: (patch: Partial<AssetForm>) => void }) {
  return (
    <FieldCard
      label="피상속인 취득일"
      field="landDecedentAcquisitionDate"
      hint="세율 판정 보유기간을 피상속인이 취득한 날부터 통산합니다 (「소득세법」 제104조 제2항 제1호)."
    >
      <DateInput
        value={props.asset.landDecedentAcquisitionDate}
        onChange={(v) => props.onChange({ landDecedentAcquisitionDate: v })}
        data-testid="land-statutory-acq-date"
      />
    </FieldCard>
  );
}

export function LandPartCauseBlock(props: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  /** 함께 양도하는 두 번째 이후 자산 — 구주택 멸실·신축 통산 블록을 열지 않는다(⑫가 400). */
  isNonPrimaryAsset?: boolean;
  /** 함께 양도하는 다른 자산이 있다(assets.length>1) — 토지 이월과세(P3 A) 카드가 N8을 띄운다. */
  hasCompanions?: boolean;
}) {
  const { asset, onChange } = props;

  // 건물 신축·매매 + 주택·건물(겸용은 자체 4부분 안분이 축을 지배한다) — ④·⑥·⑧과 같은 술어.
  if (!landPartCauseApplicable(asset)) return null;
  const isPurchase = asset.acquisitionCause === "purchase";
  const donorEst = partDonorEstimated(asset); // P6 — 증여자 취득가액을 모르는 토지 이월과세 파트의 자본적지출 안내

  // 토글 상태 = ④가 실제로 보내는 유효 원인 — 분리가 꺼졌거나 다른 호스트에서 켠 잔재를 「켜짐」으로 그리지 않는다.
  //   저장값을 그대로 캐스트하지 않는다(H-4 — 손상·잔재 값이 META에 없는 키면 렌더가 크래시했다).
  const display = landCauseDisplay(asset);
  const active = !!display;
  const cause: LandCause = display || "inheritance";
  const meta = LAND_CAUSE_META[cause];
  const isCarryover = cause === "carryover_gift";
  // Q-5(D1 U-3) — 소유자 분리와 상호 잠금. 엔진은 소유자 분리에서 토지 원인을 읽지 않는다(⑫·엔진 R-X4).
  //    켜진 쪽은 언제든 끌 수 있게 「끄는 방향」은 막지 않는다(둘 다 켜진 구 입력이 갇히지 않게).
  const ownerSplit = (effectiveSelfOwns(asset) ?? "both") !== "both";
  // R-X1 — 부담부증여 양도에는 토지 원인을 지정할 수 없다(⑧·⑫·엔진 같은 leaf). 켜는 방향만 막는다.
  const isBurdenedGift = asset.transferType === "burdened_gift";

  const toggle = (
    <ToggleCard
      data-field="landAcquisitionCause"
      variant="chip"
      tone="amber"
      title="토지는 다른 원인으로 취득"
      description={isPurchase ? "건물은 매수, 토지는 상속·증여" : "상속·증여받은 땅에 신축"}
      disabled={(ownerSplit || isBurdenedGift) && !active}
      disabledReason={
        isBurdenedGift
          ? "부담부증여로 양도하는 자산에는 쓸 수 없습니다"
          : "토지·건물 소유자가 다르면 쓸 수 없습니다 — 「토지·건물 소유자 다름」을 끄면 켤 수 있습니다"
      }
      checked={active}
      onCheckedChange={(checked) => {
        // 다중 키 **단일 배치 update**(feedback_multikey_patch_stale_spread_overwrite).
        // 취득일 분리를 함께 켜야 엔진이 파트별 경로로 흐른다(calcSplitGain 진입 가드). 토지는 실거래가(평가액) 고정.
        if (isPurchase) {
          // 매매 — 건물 방식은 사용자 선택을 보존한다(「취득일 다름」 ON 핸들러와 같은 규칙). OFF는 「취득일 다름」을
          // 되돌리지 않는다(사용자가 따로 켰을 수 있다 — 소유자 분리 OFF와 같은 값 보존 정책). 토지 방식은 파생값으로 복귀.
          onChange(
            checked
              ? {
                  landAcquisitionCause: "inheritance",
                  landCauseHost: "purchase",
                  hasSeperateLandAcquisitionDate: true,
                  landAcqMode: "actual",
                  buildingAcqMode: asset.buildingAcqMode || deriveLegacyPartAcqMode(asset),
                }
              : { landAcquisitionCause: "", landCauseHost: "", landAcqMode: "" },
          );
          return;
        }
        // 신축 — 건물 = 신축비용(확인된 취득가액)이라 양쪽 "actual".
        onChange(
          checked
            ? {
                landAcquisitionCause: "inheritance",
                landCauseHost: "newConstruction",
                hasSeperateLandAcquisitionDate: true,
                landAcqMode: "actual",
                buildingAcqMode: "actual",
              }
            : {
                landAcquisitionCause: "",
                landCauseHost: "",
                hasSeperateLandAcquisitionDate: false,
                landAcqMode: "",
                buildingAcqMode: "",
              },
        );
      }}
    />
  );

  if (isPurchase) {
    return (
      <div className="space-y-2" data-testid="land-part-cause-purchase">
        {toggle}
        {active && (
          <div className="space-y-3 rounded-md border border-dashed border-border bg-muted/20 p-3">
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200">
                건물은 <strong>매매</strong>, 토지는 <strong>{meta.label}</strong>{isCarryover ? "로" : "으로"} 취득한 자산입니다. 취득가액·보유기간을
                토지·건물 <strong>각각</strong> 산정합니다 (소득세법 §95④·§104②, 같은 법 시행령 §163⑨{isCarryover ? " · §97의2①" : ""}).
              </p>
            </ToneCard>
            <LandCauseFields asset={asset} onChange={onChange} cause={cause} isNonPrimaryAsset={props.isNonPrimaryAsset} />
            {cause === "inheritance" && <DecedentDateField asset={asset} onChange={onChange} />}
            {isCarryover ? (
              <>
                <LandCarryoverCard asset={asset} onChange={onChange} transferDate={props.transferDate} hasCompanions={props.hasCompanions} />
                <p className="text-caption text-muted-foreground">
                  토지 취득일 칸에는 위 <strong>증여 등기접수일</strong>이 들어가고, 토지 증여 신고가액은 <strong>취득가액 산정 방식</strong>의 토지 칸에
                  입력합니다. 토지는 실거래가(증여 신고가액)로 고정되고 개별주택가격 미공시 3-시점 환산(소득세법 시행령 §164⑦)은 적용되지 않습니다.
                </p>
              </>
            ) : (
              <p className="text-caption text-muted-foreground">
                토지 {meta.dateLabel}은 아래 <strong>토지 {meta.dateLabel}</strong> 칸에, 평가액은{" "}
                <strong>취득가액 산정 방식</strong>의 토지 칸에 입력합니다. 토지는 실거래가(평가액)로 고정되고 개별주택가격
                미공시 3-시점 환산(소득세법 시행령 §164⑦)은 적용되지 않습니다 — 다만 1990.8.30.~2005.4.29.에 받은 주택 부수토지로
                받을 당시 이 주택이 있었다면 평가액과 영 §164⑦ 가액의 토지 몫 중 많은 금액입니다(입력은 평가액 아래).
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const dateNotice = landPartCauseDateNotice(asset);
  // 양도시 기준시가 배치 — 축 A와 **같은 1회 계산**을 공유한다(하위 재파생 금지 규약).
  // ⏳ Phase 1-D부터 배치는 불변(항상 축 A) — §100③ 판정이 양쪽 기준시가를 요구한다.
  const saleStdPlace = saleStdPlacement();

  return (
    <div className="space-y-2" data-testid="newconstruction-land-acq">
      {toggle}

      {active && (
        <div className="space-y-3 rounded-md border border-dashed border-border bg-muted/20 p-3">
          <ToneCard tone="amber">
            <p className="text-xs text-amber-900 dark:text-amber-200">
              건물은 <strong>신축</strong>, 토지는 <strong>{meta.label}</strong>{isCarryover ? "로" : "으로"}
              취득한 자산입니다. 취득가액·보유기간을 토지·건물 <strong>각각</strong> 산정합니다
              (소득세법 §95④·§104②, 같은 법 시행령 §163⑨{isCarryover ? " · §97의2①" : ""}).
            </p>
          </ToneCard>

          <LandCauseFields asset={asset} onChange={onChange} cause={cause} isNonPrimaryAsset={props.isNonPrimaryAsset} />
          {isCarryover && (
            <LandCarryoverCard asset={asset} onChange={onChange} transferDate={props.transferDate} hasCompanions={props.hasCompanions} />
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-start">
            <FieldCard
              label={meta.dateLabel}
              field="landAcquisitionDate"
              required
              hint={isCarryover ? undefined : "토지 취득일 — 장기보유특별공제 기산일 (소득세법 §95④)"}
            >
              {/* P3 A — 증여 등기접수일 한 곳이 정본이라(Q-8) 읽기 전용. */}
              <DateInput
                value={isCarryover ? (asset.landCarryover?.giftRegistryDate ?? "") : asset.landAcquisitionDate}
                onChange={(v) => onChange({ landAcquisitionDate: v })}
                disabled={isCarryover}
                data-testid="acq-date-land"
              />
              {isCarryover && <LandCarryoverDateNote />}
            </FieldCard>
            <FieldCard label={meta.priceLabel} field="landAcquisitionPrice" unit="원" hint={meta.hint}>
              <CurrencyInput
                label=""
                hideUnit
                value={asset.landAcquisitionPrice ?? ""}
                onChange={(v) => onChange({ landAcquisitionPrice: v })}
                required
                data-testid="split-land-acq-price"
              />
            </FieldCard>
            {cause === "inheritance" && <DecedentDateField asset={asset} onChange={onChange} />}
          </div>

          {/* 매매 호스트는 `CompanionAcqDateSection`이 연다. */}
          <LandHouseholdField asset={asset} onChange={onChange} host="split" />

          {/* D1-4b — 1990.8.30. 전 상속·증여 토지: 평가액(①) 바로 아래에서 영 §164④ 가액(②)을 구한다(단서 구간일 때만 렌더). */}
          <LandSec164Card asset={asset} onChange={onChange} transferDate={props.transferDate} />

          {dateNotice && (
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="land-cause-date-notice">{dateNotice}</p>
            </ToneCard>
          )}

          {/* 구주택 멸실·신축 통산(해석 (5)) — 토지 법정 기산일(위 날짜 칸)과 건물 사용승인일(위 취득정보) 다음, 세율 보유기간 입력.
              노출 술어 `landRebuildHost`(자체 게이트 — 주택·신축·소유자 같음·부담부증여 아님·첫 자산)는 ④·⑧과 같은 것이다. 매매 호스트는 `CompanionAcqDateSection`이 연다. */}
          <RebuiltHouseLandBlock host="newConstruction" asset={asset} onChange={onChange} isNonPrimary={props.isNonPrimaryAsset} />

          {/* 파트 자본적지출(D1 G-11) — 분리 계산은 파트 칸만 읽는다(자산 전체 칸은 계산에 닿지 않아 ⑧이 이 칸으로
              안내한다). 두 파트 모두 실거래가 고정(토지 = 평가액, 건물 = 신축비용)이라 hint도 실거래가 문구다. */}
          <SplitPartCapexFields asset={asset} onChange={onChange} landOwned buildingOwned landMode={donorEst.land ? "estimated" : "actual"} buildingMode="actual" />

          <p className="text-caption text-muted-foreground">
            건물 취득가액은 아래 <strong>신축비용</strong> 칸을, 건물 취득일은 위{" "}
            <strong>사용승인일 등 4시점</strong>을 사용합니다.
          </p>

          {/* 축 A — 양도가액을 토지·건물로 구분(§166⑥). 두 파트의 양도차익을 나누려면 필수. */}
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
      )}
    </div>
  );
}
