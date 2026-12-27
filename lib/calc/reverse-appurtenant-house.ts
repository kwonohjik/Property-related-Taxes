/**
 * G1 — 사례 28 역방향(첫 자산이 주택부수토지 · 주택은 함께 양도) 구성의 **짝 주택** 판정(폼 기준).
 *
 * route `resolveReverseAppurtenantUnit`(`app/api/calc/transfer/bundled-reverse-appurtenant.ts`)과 같은 구성 판정이다 — 첫 자산이 토지이고
 * `landNature === "appurtenant"`, 함께 양도 자산 중 주택 계열(주택 · 겸용주택 · 재개발 완공주택)이 **일반 주택 1건뿐**일 때 그 자산.
 * (route는 겸용주택을 `mixed_use_house`로 받으므로 여기서는 `housing` + `isMixedUseHouse`를 주택 계열·겸용으로 센다.)
 *
 * ⑧(`transfer-tax-validate-asset.ts`)이 이 구성을 **막는다** — 보유 상황 단계의 1세대1주택 판정 입력(세대·거주기간·조정대상지역 등)이
 * 첫 자산이 주택일 때만 열려, 그대로 계산하면 숨은 기본값으로 주택·토지가 통째로 비과세되기 때문이다. 주택을 첫 자산으로 넣도록 안내한다.
 * (route는 API 본문으로 이 구성을 받으면 같은 사실을 주택 먼저 순서와 같게 계산한다 — 화면 경로를 열려면 보유 상황 단계의 판정 대상
 * 자산을 짝 주택으로 바꾸는 작업이 먼저다.)
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isFractionalSplitEntryBundle } from "@/lib/calc/transfer-tax-api-asset-basics";
import { LAND_SPLIT_SALE_RULE } from "@/lib/tax-engine/legal-codes/transfer-one-house";

type ReverseAppurtenantAsset = Pick<
  AssetForm,
  "assetId" | "assetKind" | "landNature" | "isMixedUseHouse" | "ownershipNumerator" | "ownershipDenominator"
>;

export function reverseAppurtenantHouseAssetId(
  assets: readonly ReverseAppurtenantAsset[],
  declaredMode?: TransferFormData["assetSplitMode"],
): string | undefined {
  // 사용자가 «같은 물건 지분 분할»을 골랐으면(폼 `assetSplitMode` — #2246) 형제는 같은 물건의 다른 지분이지 짝 주택이 아니다.
  //   형제 카드의 저장 `assetKind`는 `makeDefaultAsset(2)` 기본값(`"housing"`)이고 ① 기본정보가 숨겨져 바꿀 수 없다 — ④는 첫 카드 종류로 보낸다.
  //   종전에는 지분율이 채워지면 이 묶음을 역방향으로 읽어 ⑧이 막다른 길을 냈다(계획서 `axis-b-appurtenant-land-dead-end.plan.md`).
  if (declaredMode === "fractional") return undefined;
  // 지분 분할(축 B) 토글 진입 **직후**(전 자산 지분율 빈칸)의 형제는 짝 주택이 아니다 — 형제는 `makeDefaultAsset(2)`라 원본 `assetKind`가 `"housing"`일 뿐
  // 같은 토지의 다른 지분이다. 이 묶음을 역방향으로 읽으면 ⑧이 「주택을 첫 자산으로」 안내를 하는데 따를 방법이 없다(막다른 길).
  // ⚠️ **지분율이 채워진 뒤(지분 < 1)는 건드리지 않는다** — 함께 양도 모드의 «전 자산 부분 소유»와 데이터로 구분되지 않고(구분은 `Step1`의 `splitMode`만 안다),
  //    넓게 제외하면 함께 양도 묶음을 ⑧이 풀어 숨은 기본값으로 계산한다(리뷰 M1 실측: 토지 1/2 + 주택 1/2, 계약가 11억 — 주택 먼저 0, 토지 먼저 279,477,000).
  if (isFractionalSplitEntryBundle(assets)) return undefined;
  const [primary, ...companions] = assets;
  if (!primary || primary.assetKind !== "land" || primary.landNature !== "appurtenant") return undefined;
  const houseLike = companions.filter((a) => a.assetKind === "housing" || a.assetKind === "redevelopment_apt");
  if (houseLike.length !== 1) return undefined;
  const [house] = houseLike;
  return house.assetKind === "housing" && !house.isMixedUseHouse ? house.assetId : undefined;
}

/**
 * SR1225-05 추가 결정 7 — 주택(재개발 완공 아파트 포함)과 주택부수토지를 함께 양도하는데 **토지가 첫 자산**인 묶음인가(폼 기준).
 * 입력 순서만 다른 같은 사실이 토지 먼저(부수토지 카드가 짝 주택 단위·중과 판정에서 빠짐)와 주택 먼저로 갈린다 — ⑧이 막고 주택을 첫 자산으로 넣게 한다.
 * ⑫는 같은 구성을 와이어 기준(`landFirstHouseAppurtenantWire`)으로 막는다. G1 역방향(첫 자산 부수토지 + 일반 주택 1건)도 여기 든다 — ⑧은 위 함수가 먼저 받는다.
 */
export function landFirstHouseAppurtenantBundle(
  assets: readonly ReverseAppurtenantAsset[],
  declaredMode?: TransferFormData["assetSplitMode"],
): boolean {
  if (declaredMode === "fractional" || isFractionalSplitEntryBundle(assets)) return false;
  const [primary, ...companions] = assets;
  if (!primary || primary.assetKind !== "land") return false;
  const hasHouse = companions.some((a) => a.assetKind === "housing" || a.assetKind === "redevelopment_apt");
  const hasAppurtenant = primary.landNature === "appurtenant" || companions.some((a) => a.assetKind === "land" && a.landNature === "appurtenant");
  return hasHouse && hasAppurtenant;
}

/** ⑧·⑫ 공용 문구(SR1225-05 결정 7) — `label`은 ⑧이 「자산 N」, ⑫는 빈 문자열. */
export function landFirstHouseAppurtenantMessage(label: string): string {
  const head = label ? `${label}: ` : "";
  return (
    `${head}주택과 그 부수토지를 함께 양도하면 주택을 첫 자산으로 입력하세요 — 토지를 첫 자산으로 넣으면 부수토지를 짝 주택과 함께 ` +
    "1세대1주택·다주택 중과로 판정하지 못해 같은 사실이 입력 순서에 따라 다르게 계산됩니다. 주택을 첫 자산으로, 토지는 함께 양도하는 자산으로 입력하세요 (소득세법 §89①3호·§104⑦)."
  );
}

/**
 * SR1225-28(Q-14 (가)) — 겸용주택과 그 주택부수토지 카드를 따로 넣은 묶음인가(폼 기준): 첫 자산이 겸용이고 부수토지 카드가 있거나,
 * 첫 자산이 부수토지이고 함께 양도하는 겸용주택이 있다. 겸용은 주택 부수토지를 전체 토지면적 × 주택 연면적 비율로 나누므로(영 §154④)
 * 따로 넣은 토지는 그 계산에 들지 못한다 — ⑧이 막고 전체 토지면적에 합쳐 넣게 한다. ⑫는 `mixedUseAppurtenantCardWire`.
 */
export function mixedUseAppurtenantCardBundle(
  assets: readonly ReverseAppurtenantAsset[],
  declaredMode?: TransferFormData["assetSplitMode"],
): boolean {
  if (declaredMode === "fractional" || isFractionalSplitEntryBundle(assets)) return false;
  const [primary, ...companions] = assets;
  if (!primary) return false;
  const isMixed = (a: ReverseAppurtenantAsset) => a.assetKind === "housing" && !!a.isMixedUseHouse;
  const isCard = (a: ReverseAppurtenantAsset) => a.assetKind === "land" && a.landNature === "appurtenant";
  return (isMixed(primary) && companions.some(isCard)) || (isCard(primary) && companions.some(isMixed));
}

/** ⑧·⑫ 공용 문구(SR1225-28) — `label`은 ⑧이 「자산 N」, ⑫는 빈 문자열. */
export function mixedUseAppurtenantCardMessage(label: string): string {
  const head = label ? `${label}: ` : "";
  return (
    `${head}겸용주택의 부수토지는 따로 토지 자산으로 나누어 계산하지 않습니다 — 이 토지를 겸용주택의 전체 토지면적에 합쳐 한 자산으로 입력하세요. ` +
    "겸용주택은 전체 토지면적에 주택 연면적 비율을 곱해 주택 부수토지를 정하고 배율 한도를 판정합니다 (소득세법 시행령 §154③·④·⑦)."
  );
}

/** SR1225-29 — 부수토지의 짝이 될 수 있는 자산(주택 · 입주권 · 분양권 · 건물). ⑧ `hasHousingInBundle`의 주택 종류에 건물을 더했다. */
const HOUSE_OR_BUILDING_KINDS: ReadonlySet<string> = new Set([
  "housing", "redevelopment_apt", "right_to_move_in", "presale_right", "building", "commercial_building", "general_building",
]);

/**
 * SR1225-29(Q-15) — 「부수토지」로 고른 토지인데 묶음에 주택도 건물도 없다(단독 · 같은 토지 지분 분할 · 토지만의 묶음). ⑫ 짝은 두지 않는다 —
 * API 본문은 토지가 무엇에 딸렸는지 알려 주지 않고, 지금 계산(일반 토지)은 주택이 아닌 건물의 부수토지에는 맞다.
 */
export function appurtenantLandWithoutHouseOrBuilding(
  land: Pick<AssetForm, "assetId" | "landNature">,
  assets: ReadonlyArray<Pick<AssetForm, "assetId" | "assetKind">>,
  assetSplitMode: string | undefined,
): boolean {
  if (land.landNature !== "appurtenant") return false;
  // 지분 분할의 형제는 같은 토지의 다른 지분이다 — 저장 `assetKind`(기본값 "housing")로 주택을 세지 않는다.
  if (assetSplitMode === "fractional") return true;
  return !assets.some((o) => o.assetId !== land.assetId && HOUSE_OR_BUILDING_KINDS.has(o.assetKind));
}

export function appurtenantLandWithoutHouseOrBuildingMessage(label: string): string {
  return (
    `${label}: 주택에 딸린 토지만 양도하면 자산 종류를 주택으로 바꾸고 소유자 구분에서 「본인 양도분은 토지뿐」을 고르세요(건물을 함께 팔지 않으면 1세대1주택 비과세를 적용하지 않습니다 — ${LAND_SPLIT_SALE_RULE.MAIN}). ` +
    "주택이 아닌 건물에 딸린 토지만 양도하면 이 계산기는 토지 성격과 관계없이 일반 토지로 계산합니다 — 「독립 나대지」를 고르고, 비사업용 토지 여부는 그 건물의 부수토지 기준으로 따로 판정해 입력하세요."
  );
}
