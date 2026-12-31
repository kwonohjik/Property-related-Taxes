/**
 * 이 원인 화면에 자산 단위 「취득가액 산정 방식」 라디오(환산·감정·매매사례)가 없는가 — **leaf**(타입 + 타입만 import하는 모듈만 import한다).
 *
 * 이월과세(증여)는 증여자 쪽 산정 방식을 이월과세 블록(`carryover.useEstimatedAcquisition`·`estimationMode`)이 정하고, 신축(자가건축)은 신축비용을
 * 실가로 받는다(⑧ `transfer-tax-validate-acquisition.ts` 신축 분기). 매매 화면에서 고른 플래그를 원인 전환 patch(`giftEstimationClearPatch` — 증여·상속만)가
 * 지우지 않아 남는데, 두 화면에는 그 라디오가 없어 끌 수 없다. 남은 값은 **지우지 않고 읽는 쪽이 무시한다**(매매로 돌아가면 고른 방식이 살아난다).
 * 계획서 `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` Q-1 a · Q-2 a · Q-3 a (사용자 결정 2026-12-24).
 *
 * 범위는 `giftEstimationGenericScope`와 같다 — 일반건물·재개발·입주권·겸용은 자산 단위 플래그의 뜻이 다르거나(§166③ 환산 등) 자체 라디오가 있다.
 * `building-std-two-parts.ts`가 import하므로 leaf여야 한다(그 파일의 순환 import 사고 주석 참고).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { giftEstimationGenericScope } from "./transfer-tax-validate-gift-163-9";

export function causeHidesAssetAcqMode(asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse" | "acquisitionCause">): boolean {
  return giftEstimationGenericScope(asset) && (asset.acquisitionCause === "carryover_gift" || asset.acquisitionCause === "newConstruction");
}

/**
 * 이 원인 화면에서 실제로 보이는 자산 단위 산정 방식 플래그. 상가는 환산 토글(`CommercialBuildingBlock`)이 이월과세·신축에서도 보이므로
 * 환산만 그대로 읽는다(Q-3 a). ④ 단건(`acqEstimatedLeaf`)·④ 다건·⑥ 사이드바·⑧ 컴패니언 매매사례 제한이 같은 함수를 본다.
 */
export function visibleAssetAcqFlags(
  asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse" | "acquisitionCause" | "useEstimatedAcquisition" | "isAppraisalAcquisition" | "isSalesCaseAcquisition">,
): { useEst: boolean; appraisal: boolean; salesCase: boolean } {
  const hidden = causeHidesAssetAcqMode(asset);
  return {
    useEst: asset.useEstimatedAcquisition === true && !(hidden && asset.assetKind !== "commercial_building"),
    appraisal: asset.isAppraisalAcquisition === true && !hidden,
    salesCase: asset.isSalesCaseAcquisition === true && !hidden,
  };
}
