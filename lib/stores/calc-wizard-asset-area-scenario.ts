/** 면적 시나리오(`areaScenario`)를 일반(`same`)으로 되돌리는 정규화 — 다필지 토글(⑤)과 저장분 복원(③ `migrateAsset`)이 같이 쓴다. */
import type { AssetForm } from "./calc-wizard-asset";

/**
 * 여러 필지를 쓰는 토지는 면적 시나리오를 필지별로 정한다 — 자산 전체 선택(감환지·증환지·일부 양도)은 세액에 닿지 않는데 화면에 남고,
 * 증환지의 「증가분 자동 추가」는 늘어난 면적 필지와 겹쳐 증가분 취득가액이 두 번 빠진다. 면적 값은 「일반」을 고를 때와 같다(양도면적 우선).
 */
export function parcelModeAreaResetPatch(asset: Pick<AssetForm, "assetKind" | "areaScenario" | "acquisitionArea" | "transferArea">): Partial<AssetForm> {
  if (asset.assetKind !== "land" || (asset.areaScenario ?? "same") === "same") return {};
  const area = asset.transferArea || asset.acquisitionArea || "";
  return { areaScenario: "same", acquisitionArea: area, transferArea: area, replottingConfirmDate: "", entitlementArea: "", allocatedArea: "", priorLandArea: "" };
}

/**
 * 저장분 정규화(제자리 수정).
 * - `building`의 시나리오는 `["same"]`뿐이다. `areaResetPatchForAssetKind`는 **assetKind를 바꿀 때만** 동작하므로, 이미 저장된 `building` + `partial`은
 *   여기가 아니면 Select에 없는 값이 선택된 채 남는다(취득·양도 면적 2칸이 렌더되는 죽은 분기). 면적 값은 건드리지 않는다.
 * - 다필지 토지는 위 패치를 적용한다.
 */
export function normalizeAreaScenario(a: AssetForm): void {
  if (a.assetKind === "building" && a.areaScenario !== "same") a.areaScenario = "same";
  if (a.parcelMode === true) Object.assign(a, parcelModeAreaResetPatch(a));
}
