"use client";

/**
 * 일반건물(토지+건물 일괄) 취득 정보 2카드
 *
 * assetKind === "general_building" 시 기존 단일 취득원인 영역 대신 표시.
 * 토지 카드 (sky): acquisitionCause + landAcquisitionDate + 원인별 보조 입력
 * 건물 카드 (amber): gbBuildingAcquisitionCause + acquisitionDate + 가산세 배지
 *
 * ## M-1a 취득일 규약 (2026-08-05)
 * `acquisitionDate` = **건물** 취득일 · `landAcquisitionDate` = **토지** 취득일 —
 * 주택·건물(split)과 같은 규약이다. 종전 `gbBuildingAcquisitionDate`는 폐기됐다.
 * 분리 OFF면 두 값이 항상 같다(`setLandAcqDate`/`setBuildingAcqDate`가 함께 기록).
 *
 * 정책 준수:
 *  - useEffect → store 미러링 금지 (onChange 직접 처리)
 *  - useMemo 파생 배지 (penalty badge)
 *  - native radio/checkbox 금지 (RadioCardGroup 사용)
 *  - type="date" 금지 (DateInput 사용)
 *  - placeholder 숫자 예시 금지
 */

import { useState } from "react";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CompanionAcqInheritanceBlock } from "./CompanionAcqInheritanceBlock";
import { CompanionAcqGiftBlock } from "./CompanionAcqGiftBlock";
// BurdenedGiftBlock import 제거 — Phase 2 (2026-05-12): TransferModeBlock에서 사용
import { CarryoverGiftBlock } from "./CarryoverGiftBlock";
import { CompanionAcqPurchaseBlock } from "./CompanionAcqPurchaseBlock";
import { gbPartModes } from "@/lib/calc/transfer-tax-split-acq-mode";
import { gbPartCauseModePatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbSeparateOnPatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbSeparateOffPartClearPatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbSeparateOffHasDataToClear } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbSeparateOffFlagsPatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbSeparateOffTargetMode } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { gbUnifiedSec1639ClearPatch } from "@/lib/calc/transfer-tax-split-acq-mode";
import { gbUnifiedCarryoverClearPatch } from "@/lib/calc/transfer-tax-gb-toggle-patches";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Pre1990LandValuationInput } from "@/components/calc/inputs/Pre1990LandValuationInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { gbLandPreDeemed, GB_PRE_DEEMED_LAND_NOTE } from "@/lib/calc/gb-pre-deemed";
import { gbBgPre1990LandNote } from "@/lib/calc/gb-pre-deemed";
import { gbBgUsesStdAcq } from "@/lib/calc/bg-pre-deemed-mode";
import { gbBgThreeWayParts } from "@/lib/calc/bg-pre-deemed-mode";
import { bgCollateralParenEraUncertain } from "@/lib/calc/burdened-gift-collateral-win";
import { BG_COLLATERAL_PAREN_ERA_SUFFIX } from "@/lib/calc/burdened-gift-collateral-win";
import {
  isGbLandPre1990Sec163_9,
  gbLandAcquisitionDate,
  deriveGbPre1990LandPricePerSqmAtAcqString,
} from "@/lib/calc/transfer-pre1990-gb-bridge";

// ── 토지 취득원인 옵션 (이월과세 포함 4종) ──
// Phase 2 (2026-05-12): 부담부증여는 "양도" 사건이므로 취득원인에서 분리.
// 별도 TransferModeBlock(「양도 형태·원인」 카드)에서 transferType 라디오로 선택.
// 취득원인은 증여자의 당초 취득 정보(매매·상속·증여·이월과세)를 받음.
const LAND_CAUSE_OPTIONS = [
  { value: "purchase",       label: "매매" },
  { value: "inheritance",    label: "상속" },
  { value: "gift",           label: "증여" },
  { value: "carryover_gift", label: "이월과세(증여)" },
] as const;

// ── 건물 취득원인 옵션 (신축 포함 4종, 예제 정렬) ──
// 「이월과세(증여)」 포함 — 법 §97의2①은 「**토지·건물** 등」이라 건물도 대상이다.
// 토지+건물을 함께 증여받는 것이 오히려 전형이므로 토지만 두면 반쪽 지원이 된다.
const BUILDING_CAUSE_OPTIONS = [
  { value: "purchase",         label: "매매" },
  { value: "inheritance",      label: "상속" },
  { value: "gift",             label: "증여" },
  { value: "carryover_gift",   label: "이월과세(증여)" },
  { value: "newConstruction",  label: "신축(자가건축)" },
] as const;

/**
 * ── 분리 OFF 전용 **단일** 취득원인 옵션 (U-1~U-4 · 2026-08-07) ──
 *
 * 토지 4종 + 「건물 신축」. 마지막 항목은 취득원인이 아니라 **분리로 가는 진입 경로**다 —
 * 토지는 살 수밖에 없으므로 「토지·건물 모두 신축」이라는 상태는 존재하지 않는다.
 * 고르면 분리를 자동 ON 해 곧바로 두 카드로 전환한다(`BUILDING_NEW_SENTINEL`).
 */
const BUILDING_NEW_SENTINEL = "__building_new__";
const UNIFIED_CAUSE_OPTIONS = [
  ...LAND_CAUSE_OPTIONS.map((o) => ({ value: o.value as string, label: o.label })),
  { value: BUILDING_NEW_SENTINEL, label: "건물 신축(자가건축)" },
];

/**
 * 토지 취득원인 → **건물 축**의 대응값 (분리 OFF 불변식).
 *
 * 🔴 **`carryover_gift`를 `purchase`로 강등하던 것을 고쳤다** (2026-09-05 · 코드리뷰 Q09).
 *    「건물 축에는 이월과세가 없다」는 종전 주석은 **낡았다** — `BUILDING_CAUSE_OPTIONS`에
 *    이미 「이월과세(증여)」가 있다. 법 §97의2①이 「**토지·건물** 등」이라 건물도 대상이고,
 *    토지+건물을 함께 증여받는 것이 오히려 전형이다.
 *
 *    강등의 결과는 조용했다 — 분리 OFF에서 이월과세를 골라도 **토지만** 증여자 취득가액·
 *    증여세 상당액을 승계하고 건물은 매매로 계산됐다.
 *
 * ⚠️ 마이그레이션 M-2(`calc-wizard-asset-migrate-phase3.ts`)의 허용 목록과 **같이** 움직여야
 *    한다 — 한쪽만 넓히면 구 세션 복원에서 다시 강등된다.
 */

// 800줄 분리 — 보조 위젯·카드 5개는 `GeneralBuildingAcquisitionCardsParts.tsx` 로 이동.
// ⚠️ `Props`는 **주 컴포넌트의 것**이라 함께 옮기지 않는다 — 블록에 딸려 갔던 것을 되돌렸다
//    ([[feedback_800line_split_playbook]] 「값·타입 선언이 블록에 딸려 간다」).
interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  /**
   * 지분 카드(fractional split의 2번째 이후) — 물건-수준 입력을 숨긴다.
   * 여기서는 취득가액 칸 직전의 **증축 유무 토글**만 가린다(증축은 물건 사건이라 첫 카드 전담 —
   * `GeneralBuildingBlock`의 같은 이름 prop과 한 축이다).
   */
  shareAcquisitionOnly?: boolean;
  /** 지분 자산의 축 — 부담부증여 담보 승 판정(`gbBgThreeWayParts`)에 넘긴다(`bgCollateralForcesStdAcq`와 같은 세 상태). */
  isFractionalSplit?: boolean;
}

import {
  toBuildingCause,
  gbPenaltyBadgeMethod,
  PartAcqModeField,
  PART_MODE_LABELS,
  GbBuildingInheritedValueCard,
  GbBuildingCarryoverCard,
  GbBgPreDeemedReportedCard,
} from "./GeneralBuildingAcquisitionCardsParts";
import { gbCarryoverEventSource } from "@/lib/calc/transfer-tax-api-gb-carryover";
import { bgStdBasis } from "@/lib/calc/bg-163-9-proviso";
import { landPriceFillPatch } from "@/lib/calc/building-std-batch-apply";

export function GeneralBuildingAcquisitionCards({
  asset,
  onChange,
  transferDate,
  shareAcquisitionOnly = false,
  isFractionalSplit,
}: Props) {
  /**
   * §114조의2 가산세 안내 배지 — 신축 + 5년 이내 + **환산 또는 감정**(엔진 게이트 leaf 공유 — `gbPenaltyBadgeMethod`).
   * 순수 파생이라 `useEffect → store` 미러링이 아니다.
   */
  const penaltyBadgeMethod = gbPenaltyBadgeMethod(asset, transferDate);
  // 분리 OFF 취득원인 변경 확인 Dialog — 토글 상태(`isSeparate`)와 **분리된** 상태다(memory feedback_dialog_data_discard_confirm).
  const [confirmSeparateOff, setConfirmSeparateOff] = useState(false);
  const offTarget = gbSeparateOffTargetMode(asset);

  /**
   * M-1a 취득일 기록 — 분리 OFF면 **토지·건물이 같은 값**이어야 한다(불변식·계획서 §3.2(1)).
   * 두 키를 **한 번의 onChange**로 함께 넘긴다(다중 키 stale spread 금지 —
   * memory `feedback_multikey_patch_stale_spread_overwrite`). `useEffect` 미러링 아님.
   */
  const isSeparate = !!asset.hasSeperateLandAcquisitionDate;
  /** 부담부증여 · 시가 평가(담보 패) — 의제취득일 전 상속·증여 파트(그 파트만 3자 max · Q-28 · PR-7b-6b). ① 칸·안내가 같은 술어를 쓴다. */
  const gbBgParts = gbBgThreeWayParts(asset, isFractionalSplit);
  const setLandAcqDate = (v: string) =>
    onChange(isSeparate ? { landAcquisitionDate: v } : { acquisitionDate: v, landAcquisitionDate: v });
  const setBuildingAcqDate = (v: string) =>
    onChange(isSeparate ? { acquisitionDate: v } : { acquisitionDate: v, landAcquisitionDate: v });

  /**
   * 분리 토글 — **취득원인 블록 밖(최상단)**에 둔다.
   *
   * 공용 `CompanionAcqDateSection`의 토글을 쓰면 취득원인이 **매매일 때만** 렌더되므로
   * (그 컴포넌트는 `CompanionAcqPurchaseBlock` 안에 있다), 토지 상속 + 건물 신축처럼
   * 분리가 켜져야 하는 조합에서 토글이 화면에서 사라져 **끌 수 없게 된다**.
   * 계획서 §3.1.
   *
   * OFF로 되돌릴 때 토지 취득일을 건물 취득일로 되맞춘다 — 「분리 OFF면 두 날짜가 같다」
   * 불변식(§3.2(1))을 화면 조작만으로도 지키기 위함이며, 두 키를 **한 배치**로 넘긴다.
   */
  /**
   * 파트 자본적지출 노출 조건 — **두 파트 모두 환산인 경우만 제외**(O-1 해소).
   *
   * §97②2호는 파트별로 규칙이 갈린다 — 실가 파트는 같은 항 1호(가산), 환산 파트는 2호 단서(택일).
   * 그래서 조합이 섞이면 파트별 귀속이 있어야 조문대로 계산된다.
   * 두 파트가 모두 환산이면 종전처럼 ④ 필요경비의 자산 단위 칸이 자산총액 판정에 쓰인다.
   */
  const partModes = gbPartModes(asset);
  const showPartCapex = partModes.land !== "estimated" || partModes.building !== "estimated";

  /**
   * 🔴 토지 카드 하위 블록(상속·증여·이월과세)의 `acquisitionDate` 쓰기를 **토지 축으로 라우팅**.
   *
   * `CompanionAcqInheritanceBlock`은 상속개시일을 `onChange({ acquisitionDate, ... })`로 쓰는데
   * (`:44-48`), M-1a 이후 그 필드는 **건물** 취득일이다. 그대로 두면 토지 카드에서 입력한
   * 상속개시일이 건물 취득일을 덮어쓰고 `landAcquisitionDate`는 갱신되지 않아 파트별
   * 보유기간·세율 기산일이 어긋난다. 매매·증여 경로는 이미 `setLandAcqDate`를 쓰지만
   * 상속·이월과세 블록은 `asset`+`onChange`를 통째로 받으므로 여기서 가로챈다.
   */
  const landCardOnChange = (patch: Partial<AssetForm>) => {
    if (!("acquisitionDate" in patch)) return onChange(patch);
    const { acquisitionDate: v, ...rest } = patch;
    onChange({
      ...rest,
      ...(isSeparate
        ? { landAcquisitionDate: v }
        : { acquisitionDate: v, landAcquisitionDate: v }),
    });
  };

  /**
   * OFF로 되돌릴 때 **날짜와 취득원인을 함께** 되맞춘다 (U-5 · 2026-08-07).
   *
   * 종전에는 날짜만 되맞춰서, 분리 ON에서 「건물=신축」을 골라 둔 뒤 토글을 끄면
   * 화면에는 단일 취득원인 하나만 남는데 `gbBuildingAcquisitionCause`는 `newConstruction`으로
   * 살아 있었다 — **화면에 없는 값이 payload를 가르는** 상태다
   * (`transfer-tax-api-gb.ts:487`이 그대로 싣는다).
   */
  /** OFF 전환 patch — 날짜·취득원인 되맞춤 + 파트 값 소거(`gbSeparateOffPartClearPatch`)를 **한 배치**로. */
  const applySeparateOff = () =>
    onChange({
      hasSeperateLandAcquisitionDate: false,
      landAcquisitionDate: asset.acquisitionDate,
      gbBuildingAcquisitionCause: toBuildingCause(asset.acquisitionCause),
      // 분리 OFF의 상속·증여 카드에는 산정 방식 라디오가 없다 — 파트 라디오로 고른 추계를 비운다(G3)
      ...gbUnifiedSec1639ClearPatch(asset.acquisitionCause),
      ...gbUnifiedCarryoverClearPatch(asset.acquisitionCause),
      // 파트 모드·금액·매매사례가액·자본적지출 — 분리 OFF 화면에는 고칠 칸이 없다(A2 · Q-H)
      ...gbSeparateOffPartClearPatch(),
      // 파트 모드가 모두 같은 비-actual이면 레거시 플래그로 되돌려 자산 단위 산정방식을 보존한다(`gbSeparateOnPatch`의 대칭 강등).
      // 플래그를 복원하지 않으면 같은 금액이 조용히 실거래가로 계산된다. 위 두 정리 patch 뒤에 둔다(허용 원인에서만 켜므로 모순 없음).
      ...gbSeparateOffFlagsPatch(asset),
    });
  /**
   * 분리 토글. ON은 자산 단위 감정·매매사례를 **명시 파트 모드로 승격**하고 숨은 레거시 플래그를 끈다(`gbSeparateOnPatch` · G-3).
   * OFF는 지울 입력이 있으면 확인 Dialog를 먼저 띄운다 — 토글은 ON으로 남고, 확정 시에만 전환한다.
   */
  const setSeparate = (next: boolean) => {
    if (next) return onChange(gbSeparateOnPatch(asset));
    if (gbSeparateOffHasDataToClear(asset)) return setConfirmSeparateOff(true);
    applySeparateOff();
  };

  /**
   * 분리 OFF의 단일 취득원인 — **토지·건물 두 축을 한 배치로** 기록한다 (U-2·U-3).
   *
   * 나눠 부르면 뒤 호출이 앞 patch를 stale spread로 덮어쓴다
   * (memory `feedback_multikey_patch_stale_spread_overwrite`).
   *
   * 「건물 신축」만은 취득원인이 아니라 진입 경로다 — 토지 원인은 **건드리지 않고**
   * 분리만 켠다(U-4). 켜는 순간 이 라디오가 언마운트되고 파트별 라디오가 대신 뜨므로
   * 「표시값 ≠ 저장값」이 남지 않는다.
   */
  const setUnifiedCause = (v: string) => {
    if (v === BUILDING_NEW_SENTINEL) {
      // 분리 ON 진입이므로 자산 단위 감정·매매사례를 명시 파트 모드로 승격한다(`gbSeparateOnPatch`).
      onChange({
        gbBuildingAcquisitionCause: "newConstruction",
        ...gbSeparateOnPatch(asset),
      });
      return;
    }
    const cause = v as AssetForm["acquisitionCause"];
    onChange({
      acquisitionCause: cause,
      gbBuildingAcquisitionCause: toBuildingCause(cause),
      // 매매에서 고른 환산을 상속·증여 카드가 끌 수단이 없다 — 같은 배치에서 비운다(G3)
      ...gbUnifiedSec1639ClearPatch(cause),
      // 이월과세 카드에도 산정 방식 라디오가 없다 — 감정·매매사례는 같은 배치에서 비운다(R8의 짝)
      ...gbUnifiedCarryoverClearPatch(cause),
    });
  };

  return (
    <div className="space-y-3">

      <div data-field="hasSeperateLandAcquisitionDate">
      <ToggleCard
        variant="card"
        tone="amber"
        title="토지·건물 취득일 다름"
        description="토지를 먼저 사고 건물을 나중에 짓거나 승계한 경우 ON. 취득일·취득원인·취득가액 산정 방식을 토지·건물 각각 입력합니다."
        checked={isSeparate}
        onCheckedChange={setSeparate}
      />
      </div>

      {/*
        증축 유무 — **모든 취득원인이 공유하는 자리**에 둔다 (2026-08-12 사용자 요청으로 재배치).

        ## 왜 여기인가

        이 플래그는 아래 취득가액 칸의 성격을 가르므로 그보다 **위**여야 하고(CLAUDE.md
        「모드 토글은 영향 필드 직전」), 동시에 **모든 경로**에서 켤 수 있어야 한다.

        종전에는 `CompanionAcqPurchaseBlock`(취득가액 라디오 직후)에 있었는데 그 블록은
        **매매 취득 전용**이고 분리 ON에서도 숨겨져, 6경로 중 1곳에서만 보였다(실측):

          매매·분리OFF ✅ / 매매·분리ON ❌ / 상속 ❌ / 증여 ❌ / 신축 ❌ / 이월과세 ❌

        그래서 아래 상세 카드가 나머지 5경로의 **유일한 진입점** 역할을 겸했고, 매매·분리OFF
        에서만 토글이 둘로 보였다. 여기로 올려 중복을 없애면서 dead-end도 막는다
        (`feedback_ui_gate_removes_sole_input_path`).

        ⚠️ 아래 `GeneralBuildingExtensionSection`은 이제 **스위치가 없는 상세 입력 카드**다 —
           쓰기 주체는 이 토글 하나뿐이다. 거기에 스위치를 되살리지 말 것.
        ⚠️ 제목에 「증축 있음」이라는 연속 문자열을 쓰지 않는다 — E2E가 그 문자열로 상세 카드를
           잡던 이력이 있어 셀렉터가 두 곳에 걸린다(`feedback_hint_quoting_toggle_title_breaks_selector`).

        제외 2가지는 성질상 증축이 비스코프다:
          · 지분 카드 — 증축은 **물건 사건**이라 첫 카드가 전담(설계 D1-3·D4)
          · 부담부증여 — §159가 채무비율로 자동 산정하므로 취득방식 선택이 무의미
      */}
      {!shareAcquisitionOnly && asset.transferType !== "burdened_gift" && (
        <ToggleCard
          variant="card"
          tone="amber"
          title="증축한 부분이 있음"
          description="원취득분(토지·원건물)과 별도로 증축한 건물분(건물2)이 있으면 켜세요. 아래 취득가액 칸의 의미가 달라지고, 증축분 상세 입력이 열립니다."
          checked={!!asset.gbHasExtension}
          onCheckedChange={(v) => onChange({ gbHasExtension: v })}
        />
      )}

      {/*
        ── 취득 카드 (sky) ──
        분리 OFF면 **토지·건물 공통 「취득」 카드 하나**, ON이면 「📌 토지 취득」이 된다(U-1·U-6).

        하위 원인별 블록은 두 모드가 **그대로 공유**한다 — `setLandAcqDate`·`landCardOnChange`가
        이미 `isSeparate`로 쓰기 축을 가르므로, 갈라야 하는 것은 카드 제목과 취득원인 라디오뿐이다.
      */}
      <ToneCard tone="sky" bodyClassName="space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-base">{isSeparate ? "📌" : "🧾"}</span>
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
            {isSeparate ? "토지 취득" : "취득 (토지·건물 공통)"}
          </p>
        </div>

        <FieldCard
          label="취득원인"
          hint={
            isSeparate
              ? undefined
              : "토지와 건물을 같은 시점에 함께 취득한 경우입니다. 건물을 나중에 짓거나 따로 승계했다면 위 「토지·건물 취득일 다름」을 켜세요."
          }
        >
          {isSeparate ? (
            <RadioCardGroup
              name={`gbLandAcquisitionCause-${asset.assetId ?? "primary"}`}
              data-field="acquisitionCause"
              layout="inline"
              value={asset.acquisitionCause ?? ""}
              onChange={(v) =>
                onChange({
                  acquisitionCause: v as AssetForm["acquisitionCause"],
                  // 상속·증여(·이월과세의 감정·매매사례)로 바뀌면 허용되지 않는 파트 모드를 명시 actual로 — 같은 patch(A2 · §3.6)
                  ...gbPartCauseModePatch("land", v, partModes.land),
                })
              }
              options={LAND_CAUSE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          ) : (
            <RadioCardGroup
              name={`gbUnifiedAcquisitionCause-${asset.assetId ?? "primary"}`}
              data-field="acquisitionCause"
              layout="inline"
              value={asset.acquisitionCause ?? ""}
              onChange={setUnifiedCause}
              options={UNIFIED_CAUSE_OPTIONS}
            />
          )}
        </FieldCard>

        {/* 매매: 취득일 + 환산취득가·감정가 선택 */}
        {asset.acquisitionCause === "purchase" && (
          <CompanionAcqPurchaseBlock
            acquisitionDate={asset.landAcquisitionDate}
            onAcquisitionDateChange={setLandAcqDate}
            // 덮어쓸 때 실제 취득일 보존(영 §176조의2④) — 분리 OFF는 일괄 · 분리 ON은 이 칸이 토지 파트다.
            onAcquisitionDateClamp={(v: string, original: string) =>
              onChange(
                isSeparate
                  ? { landAcquisitionDate: v, preDeemedOriginalLandAcquisitionDate: original }
                  : { acquisitionDate: v, landAcquisitionDate: v, preDeemedOriginalAcquisitionDate: original },
              )
            }
            fieldAcquisitionDate={isSeparate ? "landAcquisitionDate" : "acquisitionDate"}
            useEstimatedAcquisition={asset.useEstimatedAcquisition}
            onUseEstimatedChange={(v) => onChange({ useEstimatedAcquisition: v })}
            isAppraisalAcquisition={asset.isAppraisalAcquisition}
            onIsAppraisalAcquisitionChange={(v) => onChange({ isAppraisalAcquisition: v })}
            // 매매사례가액 — 미배선이면 옵션이 안 뜨고 stale 플래그를 끌 수단도 없다(A2 §3.3). 단일 키 patch.
            isSalesCaseAcquisition={asset.isSalesCaseAcquisition}
            onIsSalesCaseAcquisitionChange={(v) => onChange({ isSalesCaseAcquisition: v })}
            similarSalesValue={asset.similarSalesValue}
            onSimilarSalesValueChange={(v) => onChange({ similarSalesValue: v })}
            // 증축 — 취득가액 칸이 「일괄 취득가액」인지 가르고(읽기), 그 칸 **직전**의
            // 유무 토글이 같은 필드를 쓴다(2026-08-12 UX 정정 — types.ts `gbHasExtension` 주석).
            // 상세 입력(증축일·면적·기준시가·방식)은 `GeneralBuildingBlock` 토글이 계속 전담한다.
            gbHasExtension={asset.gbHasExtension}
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
            transferArea={asset.transferArea || undefined}
            standardPricePerSqmAtAcq={asset.standardPricePerSqmAtAcq}
            onStandardPricePerSqmAtAcqChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
            standardPricePerSqmAtTransfer={asset.standardPricePerSqmAtTransfer}
            onStandardPricePerSqmAtTransferChange={(v) =>
              onChange({ standardPricePerSqmAtTransfer: v })
            }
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
            buildingType={asset.buildingType}
            onBuildingTypeChange={(v) => onChange({ buildingType: v })}
            constructionDate={asset.constructionDate}
            onConstructionDateChange={(v) => onChange({ constructionDate: v })}
            extensionFloorArea={asset.extensionFloorArea}
            onExtensionFloorAreaChange={(v) => onChange({ extensionFloorArea: v })}
            extensionStdPriceAtAcquisition={asset.extensionStdPriceAtAcquisition}
            onExtensionStdPriceAtAcquisitionChange={(v) => onChange({ extensionStdPriceAtAcquisition: v })}
            selfOwns={asset.selfOwns ?? "both"}
            onSelfOwnsChange={(v) => onChange({ selfOwns: v })}
            hasSeperateLandAcquisitionDate={false}
            onHasSeperateLandAcquisitionDateChange={() => {}}
            landAcquisitionDate={asset.landAcquisitionDate}
            onLandAcquisitionDateChange={(v) => onChange({ landAcquisitionDate: v })}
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
            hideAssetAcqAxis={isSeparate}
            // 지분 카드 부담부증여 안내가 숨은 「위 ‘부담부증여’ 카드」 대신 실제 입력 위치를 가리킨다(D-3b · vp2c §19.3 D-3e)
            shareAcquisitionOnly={shareAcquisitionOnly}
          />
        )}

        {/* 분리 ON — 토지 파트 산정방식·취득가액 (자산 전체 축 A는 위에서 숨겼다) */}
        {isSeparate && (
          <PartAcqModeField part="land" asset={asset} onChange={onChange} showCapex={showPartCapex} />
        )}

        {/* 상속: 취득일 + 피상속인 취득일 + 보충적평가 */}
        {asset.acquisitionCause === "inheritance" && (
          <CompanionAcqInheritanceBlock
            asset={asset}
            onChange={landCardOnChange}
            transferDate={transferDate}
            fieldAcquisitionDate={isSeparate ? "landAcquisitionDate" : "acquisitionDate"}
            isFractionalSplit={isFractionalSplit}
          />
        )}

        {/*
          §163⑨1호 — 1990.8.30. 개별공시지가 고시 **전** 상속 토지는 상속개시일 평가액과
          §164④ 가액 중 **많은 금액**이 취득가액이다. 그 시기의 개별공시지가는 **존재하지
          않으므로**(그날이 최초 고시일) 등급환산 없이는 비교값을 입력할 방법이 없다.
          상가 `CommercialInheritanceStdPriceSection`과 같은 배치다.
        */}
        {isGbLandPre1990Sec163_9(asset) && (
          <ToneCard
            tone="amber"
            title={`1990.8.30. 이전 ${asset.acquisitionCause === "gift" ? "증여" : "상속"} 토지 — §164④ 등급환산 (소득세법 시행령 ${asset.transferType === "burdened_gift" ? "§159①1호" : "§163⑨1호"})`}
          >
            {/* 부담부증여는 §159가 취득가액을 정한다 — 안내는 `gbBgPre1990LandNote`가 평가 방식별로 낸다(PR-7b-2 G-4 · 실지면 §163⑨1호 큰 금액 — Q-46 a). */}
            {asset.transferType === "burdened_gift" ? (
              <p data-testid="gb-bg-pre1990-land-note" className="text-xs text-amber-800 dark:text-amber-200">
                {gbBgPre1990LandNote(
                  asset,
                  gbBgParts.land ? "three_way" : !gbBgUsesStdAcq(asset, isFractionalSplit) ? "market" : asset.bgValuationMode === "sangjeungbeop_market" ? "collateral" : "standard",
                  bgCollateralParenEraUncertain(transferDate) ? BG_COLLATERAL_PAREN_ERA_SUFFIX : "",
                )}
              </p>
            ) : (
              <p className="text-xs text-amber-800 dark:text-amber-200">
                {asset.acquisitionCause === "gift" ? "증여일" : "상속개시일"} 현재 개별공시지가가 고시되기 전이라
                토지등급으로 환산합니다. 아래 환산값과 {asset.acquisitionCause === "gift" ? "증여 신고가액" : "상속개시일 평가액"} 중{" "}
                <span className="font-semibold">많은 금액</span>이 토지 취득가액이 됩니다.
              </p>
            )}
            {asset.transferType !== "burdened_gift" && gbLandPreDeemed(asset) && (
              <p data-testid="gb-pre-deemed-land-note" className="text-xs text-amber-800 dark:text-amber-200">
                {GB_PRE_DEEMED_LAND_NOTE}
              </p>
            )}
            <Pre1990LandValuationInput
              form={asset}
              onChange={onChange}
              acquisitionArea={asset.gbLandArea}
              jibun={asset.addressJibun || undefined}
              acquisitionDate={gbLandAcquisitionDate(asset)}
              transferDate={transferDate}
            />
            <LandPriceLookupField
              data-field="gbAcqLandPricePerSqm"
              label="취득시 개별공시지가"
              pricePerSqm={
                asset.gbAcqLandPricePerSqm ||
                deriveGbPre1990LandPricePerSqmAtAcqString(asset, transferDate ?? "")
              }
              onPricePerSqmChange={(v) => onChange({ gbAcqLandPricePerSqm: v })}
              // ② 취득시 칸과 같은 필드 — 조회 기록도 같이 남긴다(결정 5 · 일괄 계산기 취득 공유 판정)
              onLookupFill={(v, f) => onChange(landPriceFillPatch("gbAcqLandPricePerSqm", v, f))}
              area={parseDecimal(asset.gbLandArea) || undefined}
              referenceDate={gbLandAcquisitionDate(asset) || undefined}
              jibun={asset.addressJibun || undefined}
            />
          </ToneCard>
        )}

        {/* 증여: 취득일 + 증여자 취득일 + 취득가액 */}
        {asset.acquisitionCause === "gift" && (
          <CompanionAcqGiftBlock
            acquisitionDate={asset.landAcquisitionDate}
            onAcquisitionDateChange={setLandAcqDate}
            fieldAcquisitionDate={isSeparate ? "landAcquisitionDate" : "acquisitionDate"}
            donorAcquisitionDate={asset.donorAcquisitionDate}
            onDonorAcquisitionDateChange={(v) =>
              onChange({ donorAcquisitionDate: v })
            }
            fixedAcquisitionPrice={asset.fixedAcquisitionPrice}
            onFixedAcquisitionPriceChange={(v) =>
              onChange({ fixedAcquisitionPrice: v })
            }
            isBurdenedGift={asset.transferType === "burdened_gift"}
            bgPartReportedElsewhere={gbBgParts.land}
            bgStdBasis={bgStdBasis(asset)}
            hideFixedAcquisitionPrice={isSeparate}
          />
        )}

        {/* 부담부증여 · 시가 평가 — 의제취득일 전 파트의 ①(PR-7b-6b). 분리 OFF면 건물 파트도 이 카드에서 받는다(아래 상속 건물 평가액과 같은 자리·이유). */}
        {gbBgParts.land && <GbBgPreDeemedReportedCard asset={asset} part="land" onChange={onChange} />}
        {!isSeparate && gbBgParts.building && <GbBgPreDeemedReportedCard asset={asset} part="building" onChange={onChange} />}

        {/* 이월과세(증여): CarryoverGiftBlock */}
        {asset.acquisitionCause === "carryover_gift" && (
          <CarryoverGiftBlock
            asset={asset}
            transferDate={transferDate ?? ""}
            onChange={landCardOnChange}
          />
        )}

        {/*
          분리 OFF + 이월과세 — **건물 파트도 이 카드 안**에서 받는다 (2026-09-05 · Q09).

          OFF에서는 두 취득원인이 항상 같으므로(불변식) 토지가 이월과세면 건물도 이월과세다.
          그런데 증여자의 취득일·취득가액·증여 당시 평가액은 **파트마다 다르다**
          (법 §95④·§97의2①1호). 위 상속 경로(`GbBuildingInheritedValueCard`)가 같은 이유로
          이미 이 자리에 건물 칸을 두고 있다.

          🔴 **칸을 안 두면 조용히 2배가 된다** — ④가 `asset.buildingCarryover ?? c`로 토지
             값을 복사해 영 §163의2② 안분 분자를 두 번 세고, ⑧ Σ 검증이 「합계 > 증여세
             과세가액」으로 **채울 칸도 없이** 차단한다.

          ⚠️ 부담부증여는 제외 — §159 경로가 취득가액을 정하므로 이 블록이 도달하지 않는다
             (`transfer-tax-api-gb-carryover.ts`의 조기 반환과 같은 조건).
        */}
        {asset.transferType !== "burdened_gift" &&
          !isSeparate &&
          asset.gbBuildingAcquisitionCause === "carryover_gift" && (
            <GbBuildingCarryoverCard asset={asset} onChange={onChange} transferDate={transferDate} />
          )}

        {/*
         * Phase 2 (2026-05-12): 부담부증여 BurdenedGiftBlock은 TransferModeBlock(「양도 형태·원인」 카드)로 이동.
         * 취득 정보 카드에서는 증여자의 당초 취득 정보(매매·상속·증여·이월과세)만 받음.
         */}

        {/*
          분리 OFF + 상속 — 건물 평가액도 **이 카드 안**에서 받는다.
          OFF에서는 두 취득원인이 항상 같으므로(불변식), 토지가 상속이면 건물도 상속이다.
          §163⑨은 파트별 평가액을 각각 요구한다(`transfer-tax-validate-gb.ts:154·157`).
        */}
        {/* ⚠️ 부담부증여 제외 — §159가 취득가액을 정하므로 이 평가액도 계산에 도달하지 않는다(§10-5). */}
        {asset.transferType !== "burdened_gift" &&
          !isSeparate &&
          asset.gbBuildingAcquisitionCause === "inheritance" && (
          <GbBuildingInheritedValueCard asset={asset} onChange={onChange} />
        )}
      </ToneCard>

      {/* ── 🏗 건물 취득 카드 (amber) — 분리 ON 전용 ── */}
      {isSeparate && (
      <ToneCard tone="amber" bodyClassName="space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-base">🏗</span>
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">건물 취득</p>
        </div>

        <FieldCard label="취득원인">
          <RadioCardGroup
            name={`gbBuildingAcquisitionCause-${asset.assetId ?? "primary"}`}
            data-field="gbBuildingAcquisitionCause"
            layout="inline"
            value={asset.gbBuildingAcquisitionCause ?? ""}
            onChange={(v) => {
              const cause = v as NonNullable<AssetForm["gbBuildingAcquisitionCause"]>;
              // ⛔ 종전에는 비-신축 전환 시 건물 취득일을 지웠으나, M-1a 이후 그 필드는
              //    `acquisitionDate`(자산 취득일)다 — 지우면 자산 취득일 자체가 사라진다.
              //    취득원인이 바뀌어도 날짜는 보존한다(계획서 §3.2(2)).
              //
              // Q4: 「신축(자가건축)」은 토지를 산 뒤 건물을 짓는 것이라 취득일이 다를 수밖에 없다
              //     → 분리를 **자동으로 켠다**(한 배치). 아래 안내 문구로 사실을 알린다.
              onChange(
                cause === "newConstruction"
                  ? { gbBuildingAcquisitionCause: cause, hasSeperateLandAcquisitionDate: true }
                  : { gbBuildingAcquisitionCause: cause, ...gbPartCauseModePatch("building", cause, partModes.building) },
              );
            }}
            options={BUILDING_CAUSE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        </FieldCard>

        {/* Q4 자동 전환 안내 — 조용한 상태 변경 금지 */}
        {asset.gbBuildingAcquisitionCause === "newConstruction" && (
          <p className="rounded-md bg-amber-100/60 px-2.5 py-1.5 text-caption text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
            신축(자가건축)은 토지 취득일과 건물 취득일이 다르므로 「토지·건물 취득일 다름」을 자동으로 켰습니다.
          </p>
        )}

        {/* 건물 취득일 — 이 카드 자체가 분리 ON 전용이다. OFF면 위 「취득」 카드의 「취득일」
            하나가 두 파트를 함께 기록한다(불변식 §3.2(1)). 신축은 진입 시 분리가 켜지므로
            입력 경로가 사라지지 않는다. */}
        <FieldCard
          field="acquisitionDate"
          label="건물 취득일"
          hint={
            asset.gbBuildingAcquisitionCause === "newConstruction"
              ? "사용승인서 교부일·사실상 사용일·임시사용승인일 중 빠른 날 (소득세법 시행령 §162①4호)"
              : "건물 매매·상속·증여 등기접수일 또는 잔금청산일"
          }
        >
          <DateInput
            value={asset.acquisitionDate}
            onChange={setBuildingAcqDate}
            // 매수 건물 1985.1.1. 전 — 토지 칸과 같은 덮어쓰기 · 실제 취득일 보존(영 §176조의2④)
            onBlur={() => {
              if (asset.gbBuildingAcquisitionCause === "purchase" && asset.acquisitionDate && asset.acquisitionDate < "1985-01-01") {
                onChange({ acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: asset.acquisitionDate });
              }
            }}
          />
        </FieldCard>

        {/*
          D3(2026-09-30) 건물 피상속인 취득일 — 건물만 상속이면 이 칸이 **유일한** 입력 경로다
          (토지 카드의 `CompanionAcqInheritanceBlock`은 토지가 상속일 때만 뜬다).
          술어는 ④·⑧과 같은 `gbBuildingOwnDecedentDate`의 게이트(분리 ON + 건물 상속)다 — 이 카드 자체가 분리 ON 전용.
        */}
        {asset.gbBuildingAcquisitionCause === "inheritance" && (
          <FieldCard
            field="gbBuildingDecedentAcquisitionDate"
            label="건물 피상속인 취득일"
            hint={
              asset.acquisitionCause === "inheritance"
                ? "피상속인이 이 건물을 취득한 날 — 세율의 보유기간 기산일입니다 (소득세법 §104②1호). 수용으로 양도하면 감면의 「2년 이전 취득」도 이 날로 판정합니다 (조세특례제한법 §77⑨). 토지와 같으면 비워 두세요 — 토지의 피상속인 취득일을 씁니다."
                : "피상속인이 이 건물을 취득한 날 — 세율의 보유기간 기산일입니다 (소득세법 §104②1호). 수용으로 양도하면 감면의 「2년 이전 취득」도 이 날로 판정합니다 (조세특례제한법 §77⑨)."
            }
          >
            <DateInput
              data-testid="gb-building-decedent-acquisition-date"
              value={asset.gbBuildingDecedentAcquisitionDate ?? ""}
              onChange={(v) => onChange({ gbBuildingDecedentAcquisitionDate: v })}
            />
          </FieldCard>
        )}

        {/*
          건물 파트 이월과세 — 증여자 취득일·취득가액이 **토지와 다를 수 있다**
          (법 §95④·§97의2①1호). 그래서 파트별로 받는다.

          ⚠️ 증여 사건 정보(등기접수일·증여세 산출세액·과세가액·적용배제)는 **한 벌**이다 —
             토지도 이월과세면 토지 쪽 블록이 정본이고, **건물만**이면 이 블록이 유일한 입력처다
             (`gbCarryoverEventSource`, 2026-09-30 G1). 안내문은 토지 블록이 있을 때만 띄운다.
        */}
        {asset.gbBuildingAcquisitionCause === "carryover_gift" && (
          <>
            {asset.acquisitionCause === "carryover_gift" && (
              <p className="rounded-md bg-amber-100/60 px-2.5 py-1.5 text-caption text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
                증여 등기접수일·증여세 산출세액·과세가액은 <strong>토지 취득</strong> 카드의 이월과세 정보에서
                한 번만 입력합니다(하나의 증여이기 때문입니다).
              </p>
            )}
            <CarryoverGiftBlock
              part="building"
              asset={{ ...asset, carryover: asset.buildingCarryover ?? asset.carryover }}
              eventGiftDebtAssumed={gbCarryoverEventSource(asset)?.giftDebtAssumed}
              transferDate={transferDate ?? ""}
              onChange={(patch) => {
                // 🔑 건물 블록의 편집은 `buildingCarryover`로 간다 — 토지 값을 덮어쓰지 않는다.
                if ("carryover" in patch && patch.carryover) {
                  onChange({ buildingCarryover: patch.carryover });
                  return;
                }
                onChange(patch);
              }}
            />
          </>
        )}

        {/* §114조의2 가산세 5년 이내 안내 배지 (순수 파생 — 환산·감정) */}
        {penaltyBadgeMethod && (
          <div className="rounded bg-amber-100/80 border border-amber-300 px-3 py-2 space-y-1 dark:bg-amber-900/40">
            <p className="text-xs text-amber-800 font-semibold dark:text-amber-200">
              {penaltyBadgeMethod === "appraisal"
                ? "감정가액 가산세 적용 대상 — 건물 감정가액의 5% (소득세법 §114조의2 ①)"
                : "환산취득가액 가산세 적용 대상 — 건물 환산취득가액의 5% (소득세법 §114조의2 ①)"}
            </p>
            <p className="text-caption text-amber-700 dark:text-amber-300">
              ※ 잠정 안내 — 정확한 가산세 발동 여부는 계산 결과에서 확인
            </p>
          </div>
        )}

        <PartAcqModeField part="building" asset={asset} onChange={onChange} showCapex={showPartCapex} />

        {gbBgParts.building && <GbBgPreDeemedReportedCard asset={asset} part="building" onChange={onChange} />}

        {/* §163⑨ 상속개시일 건물 신고가액 (Phase 1 = 토지·건물 모두 상속) */}
        {asset.transferType !== "burdened_gift" &&
          asset.gbBuildingAcquisitionCause === "inheritance" && (
          <GbBuildingInheritedValueCard asset={asset} onChange={onChange} />
        )}
      </ToneCard>
      )}

      <ConfirmDialog
        open={confirmSeparateOff}
        onOpenChange={setConfirmSeparateOff}
        title="토지·건물 취득일 다름을 끄시겠습니까?"
        description={`토지·건물별로 입력한 산정방식·취득가액·매매사례가액·자본적지출이 모두 삭제됩니다. ${
          offTarget === "actual"
            ? "자산 전체 취득가액 산정 방식은 「실거래가」로 돌아갑니다."
            : `자산 전체 취득가액 산정 방식은 「${PART_MODE_LABELS[offTarget]}」 그대로 유지됩니다.`
        } 되돌릴 수 없습니다.`}
        confirmLabel="삭제하고 끄기"
        destructive
        onConfirm={applySeparateOff}
      />
    </div>
  );
}
