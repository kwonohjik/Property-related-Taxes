/**
 * 다필지(영 §162①9호 단서 — 필지별 취득시기·취득가액) 상속·증여 토지의 자산 단위 §163⑨ 입력.
 *
 * 다필지 엔진은 필지 칸 `parcels[].acquisitionPrice`만 읽는다 — 자산 단위 ① 평가액(상속세·증여세 신고가액)·② §164 가액·③ 환산 입력은
 * 세액에 닿지 않는다(3차 V-6 실측: 상속 평가액 빈칸·3억·5억 모두 42,950,000 · 의제취득일 전 3억·9억 모두 32,685,000).
 * 그런데 ⑤는 그 칸을 띄우고 ⑧은 필수로 요구했고, 의제취득일 전이면 ④가 보낸 빈 ①을 ⑫가 400으로 막았다.
 * ⇒ 이 술어 하나로 ④ 전송 중단 · ⑤ 칸 숨김 · ⑧ 요구 해제를 함께 건다(계획서 inheritance-incidental-remaining-closed.plan.md C-4 · Q-4 a).
 *
 * 다필지 판정은 ④ `transfer-tax-api-primary-context.ts`의 `parcelModeActive`와 같다(필지가 1개 이상일 때만 다필지 경로).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { isSec163_9Cause } from "./transfer-163-9-base-date";
import { sendsFamilyBusinessInheritance } from "./transfer-fb-gate";
import { parcelInLandFirstDisclosureWindow } from "./transfer-tax-api-parcels";
import type { ParcelFormItem } from "@/lib/stores/calc-wizard-parcel";

type ParcelAsset = Pick<AssetForm, "parcelMode" | "assetKind" | "parcels">;

/** ④ `parcelModeActive`와 같은 다필지 경로 판정 */
export function isMultiParcelLand(asset: ParcelAsset): boolean {
  return !!asset.parcelMode && asset.assetKind === "land" && (asset.parcels?.length ?? 0) > 0;
}

/**
 * 상속·증여 다필지 토지 — 자산 단위 §163⑨ 입력을 보내지도, 띄우지도, 요구하지도 않는다.
 * 부담부증여는 빼 둔다 — §159①1호 A를 의제취득일 전 3자 max로 정하는 경로(`isBgPreDeemedAsset`)가 따로 있다. 다필지 × 부담부증여 자체는 ⑧·⑫가 막는다(`parcel-burdened-gift-scope.ts`).
 */
export function multiParcelIgnoresAssetSec163_9(asset: ParcelAsset & Pick<AssetForm, "acquisitionCause" | "transferType">): boolean {
  return isSec163_9Cause(asset.acquisitionCause) && asset.transferType !== "burdened_gift" && isMultiParcelLand(asset);
}

type Proviso1Asset = Parameters<typeof multiParcelIgnoresAssetSec163_9>[0] &
  Parameters<typeof sendsFamilyBusinessInheritance>[0] &
  Pick<AssetForm, "familyBusinessInheritance">;

/**
 * 「소득세법 시행령」 §163⑨ 단서 1호를 **필지별로** 받는 자산 — 상속·증여 다필지(부담부증여 제외) ∧ 가업상속공제 미전송.
 * 엔진 게이트(`transfer-tax-multi-parcel-branch.ts` `sec163_9Cause`)와 같은 조건이다 — 가업상속공제는 ④가 싣는 조건
 * (`familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance`)을 그대로 쓴다(엔진은 실린 값으로 판정).
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md
 */
export function multiParcelSec163_9Proviso1Asset(asset: Proviso1Asset): boolean {
  if (!multiParcelIgnoresAssetSec163_9(asset)) return false;
  return !(asset.familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance(asset));
}

/** 필지 카드에 「평가액 vs §164④ 가액」 칸을 띄우고 ④가 싣는 조건 — ⑤·④·⑥·⑧ 공용. */
export function parcelSec163_9Proviso1Applies(asset: Proviso1Asset, p: ParcelFormItem): boolean {
  return multiParcelSec163_9Proviso1Asset(asset) && parcelInLandFirstDisclosureWindow({ ...p, acquisitionMethod: parcelEffectiveMethod(asset, p) });
}

/**
 * 필지의 실효 취득가액 방식 — 상속·증여 다필지(부담부증여 양도 제외)는 늘 실가(평가액)다.
 * 「소득세법」 §97①1호 단서: 나목(환산취득가액 등)은 「가목의 실지거래가액을 확인할 수 없는 경우에 한정」하는데,
 * 「소득세법 시행령」 §163⑨가 상속·증여 평가액을 실지거래가액으로 본다. 의제취득일 전 필지의 ③ 환산은 실가 필지의
 * §163⑨ 단서 1호 카드가 3자 max로 비교한다(V-7). ④⑤⑥⑧이 이 값 하나를 읽는다 — 숨긴 선택지의 「환산」은 어디에도 닿지 않는다.
 * 계획서: docs/00-pm/multi-parcel-inherit-estimated-method.plan.md Q-1 a.
 */
export function parcelEffectiveMethod(
  asset: Parameters<typeof multiParcelIgnoresAssetSec163_9>[0],
  p: Pick<ParcelFormItem, "acquisitionMethod">,
): ParcelFormItem["acquisitionMethod"] {
  return multiParcelIgnoresAssetSec163_9(asset) ? "actual" : p.acquisitionMethod;
}
