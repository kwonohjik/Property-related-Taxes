"use client";

/**
 * 「증여자 토지·건물 나눠 입력」 토글 — 파트 이월과세 C 진입점 (소득세법 §97의2①).
 *
 * 위치: 이월과세 블록 ① 증여 기본 정보 — **증여 등기접수일 직하·증여자 취득일 직전**(모드 토글은 영향받는 필드 직전).
 * 유효 여부는 저장 토글 단독이 아니라 `effectiveCarryoverDonorSplit`가 정한다 — «켤 수 있는가»는 여기서 판정하고, 저장값은 ON인데 술어가 거짓이면
 * (부담부증여·소유자 분리 등 — 값은 지우지 않는다) ON 표시 아래에 «지금 조건에서는 적용되지 않음» 한 줄을 밝힌다.
 *
 * · 소유자 분리면 켤 수 없다(끄는 방향은 허용). 겸용주택·일반건물·토지 등은 이 토글이 없다.
 * · 부담부증여는 켤 수 있다 — 켜면 아직 계산하지 못한다고 알리고 ⑧이 막는다(조용히 한 날짜로 계산하지 않는다 · `bg-carryover-non-gb-building-date.plan.md` Q-1 a).
 * · 함께 양도하는 두 번째 이후 자산(`isNonPrimaryAsset`)에는 토글 대신 한 줄 안내(N6) — 파트 이월과세는 첫 자산에서만 계산된다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isLandBuildingSplitable } from "@/lib/calc/self-owns-scope";
import { effectiveCarryoverDonorSplit } from "@/lib/calc/transfer-land-part-cause";
import { burdenedGiftCarryoverDonorSplitRequested } from "@/lib/calc/transfer-land-part-cause";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** 토글이 놓일 수 있는 자산 — 주택·건물(겸용 아님). ⑤ 표시 게이트이자 안내 노출 게이트(술어 `effectiveCarryoverDonorSplit`의 자산 종류 축과 같다). */
export function carryoverDonorSplitApplicable(asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse">): boolean {
  return isLandBuildingSplitable(asset.assetKind) && !asset.isMixedUseHouse;
}

export function CarryoverDonorSplitToggle({
  asset,
  onChange,
  isNonPrimaryAsset,
}: {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  isNonPrimaryAsset?: boolean;
}) {
  if (!carryoverDonorSplitApplicable(asset)) return null;

  if (isNonPrimaryAsset) {
    return (
      <ToneCard tone="amber" bodyClassName="space-y-1">
        <p className="text-caption text-amber-900 dark:text-amber-200" data-testid="split-carryover-companion-note">
          함께 양도하는 두 번째 이후 자산에는 토지·건물 파트 이월과세를 쓸 수 없습니다 — 이 입력은 첫 번째 자산에서만 계산됩니다.
          자산 전체를 하나의 증여자 취득으로 보는 이월과세는 그대로 입력할 수 있습니다.
        </p>
      </ToneCard>
    );
  }

  const checked = asset.carryoverDonorSplit === true;
  const ownerSplit = (asset.selfOwns ?? "both") !== "both";
  // 부담부증여 — 일반 양도의 파트 서브폼 대신 이월과세 블록의 「건물분 증여자 취득일」과 「당초 증여자」 블록의 토지·건물 값으로 계산한다
  //   (설계서 `bg-house-building-split.design.md` §5.2). ④·⑧은 `bgHouseSplitMode`로 같은 조건을 읽는다.
  const bgSplit = burdenedGiftCarryoverDonorSplitRequested(asset);
  // 저장값 ON인데 술어가 거짓 — ④·⑧은 이 토글을 무시한다(일반 이월과세로 계산). 화면이 ON만 보이면 적용되는 것으로 읽힌다.
  const inactiveReason =
    checked && !bgSplit && !effectiveCarryoverDonorSplit(asset)
      ? ownerSplit
        ? "토지·건물 소유자가 다른 자산"
        : "취득 원인이 이월과세(증여)가 아님"
      : undefined;
  return (
    <>
      <ToggleCard
        tone="amber"
        title="증여자 토지·건물 나눠 입력"
        description="증여자가 토지와 건물을 서로 다른 날 취득했거나, 부수토지가 배율 한도를 넘으면 켜세요(같은 날 취득해 구분 금액이 없으면 취득 당시 기준시가 비율로 나눠 입력) — 토지·건물을 각각 증여자 취득일·취득가액으로 계산하고, 파트별로 이월과세 적용 여부를 비교합니다 (소득세법 §97의2②3호)."
        checked={checked}
        disabled={!checked && ownerSplit}
        disabledReason="토지·건물 소유자가 다른 자산에는 쓸 수 없습니다 — «토지·건물 소유자 다름»을 끄면 켤 수 있습니다."
        onCheckedChange={(v) => onChange({ carryoverDonorSplit: v })}
        data-testid="carryover-donor-split-toggle"
        data-field="carryoverDonorSplit"
      />
      {bgSplit && (
        <ToneCard tone="amber">
          <p className="text-caption text-amber-900 dark:text-amber-200" data-testid="carryover-donor-split-bg-note">
            부담부증여 — 토지·건물을 각각 당초 증여자가 그 자산을 취득한 날부터 셉니다(「소득세법」 제95조 제4항 단서). 아래 이월과세 블록에 「건물분 증여자 취득일」을,
            「당초 증여자」 블록에 토지·건물 값을 따로 입력하세요. 이월과세 적용 여부는 자산 전체 결정세액으로 비교합니다(같은 법 제97조의2 제2항 제3호).
          </p>
        </ToneCard>
      )}
      {inactiveReason && (
        <p className="text-caption text-amber-800 dark:text-amber-200" data-testid="carryover-donor-split-inactive">
          지금 조건에서는 적용되지 않습니다 — {inactiveReason}. 자산 전체를 하나의 증여자 취득으로 보는 이월과세로 계산합니다 (입력한 값은 보존되며, 조건이 풀리면 다시 적용됩니다).
        </p>
      )}
    </>
  );
}
