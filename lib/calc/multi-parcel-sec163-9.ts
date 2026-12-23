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

type ParcelAsset = Pick<AssetForm, "parcelMode" | "assetKind" | "parcels">;

/** ④ `parcelModeActive`와 같은 다필지 경로 판정 */
export function isMultiParcelLand(asset: ParcelAsset): boolean {
  return !!asset.parcelMode && asset.assetKind === "land" && (asset.parcels?.length ?? 0) > 0;
}

/**
 * 상속·증여 다필지 토지 — 자산 단위 §163⑨ 입력을 보내지도, 띄우지도, 요구하지도 않는다.
 * 부담부증여는 빼 둔다 — §159①1호 A를 의제취득일 전 3자 max로 정하는 경로(`isBgPreDeemedAsset`)가 따로 있고 이번에 실측하지 않았다(범위 밖).
 */
export function multiParcelIgnoresAssetSec163_9(asset: ParcelAsset & Pick<AssetForm, "acquisitionCause" | "transferType">): boolean {
  return isSec163_9Cause(asset.acquisitionCause) && asset.transferType !== "burdened_gift" && isMultiParcelLand(asset);
}
