/**
 * ④⑤⑧ — 보유 중 수평 증축(정착면적 증가) 입력 축의 단일 소스(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md`).
 *
 * 칸 노출(⑤) · 필수(⑧) · 전송(④)이 같은 술어를 읽어 «칸이 없는 요구»와 «칸은 있는데 전송 안 함»이 없다. 판정 규칙(늘어난 면적·보유요건)은
 * 엔진 leaf(`lib/tax-engine/house-extension-land.ts`)다 — 여기는 `AssetForm` → 사실 변환뿐이다.
 *
 * 범위(Q-8 a): 일반 주택의 첫 자산(1단계) · 겸용주택 첫 자산(2단계 — `mixedUseExtension*`, 계획서 §11). 함께 양도 주택 카드는 그리지 않는다(범위 밖).
 * 겸용은 같은 토글·증축일·증축 전 정착면적 칸에 «증축 전 주택 연면적» 칸을 더하고, 전송 위치가 `mixedUse.houseExtension`이다.
 */
import { houseExtensionSplitAreaM2 } from "@/lib/tax-engine/house-extension-land";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { resolveAcqAreaForStdPrice } from "./transfer-tax-api-helpers";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** ⑤ 칸을 그리는가 — 주택 · 겸용 아님 · 첫 자산. */
export function footprintExtensionApplicable(asset: AssetForm, isNonPrimary = false): boolean {
  return !isNonPrimary && asset.assetKind === "housing" && !asset.isMixedUseHouse;
}

/** 이 자산에서 증축 축이 살아 있는가 — ⑧ 요구와 ④ 전송의 조건. */
export function footprintExtensionActive(asset: AssetForm, isNonPrimary = false): boolean {
  return footprintExtensionApplicable(asset, isNonPrimary) && asset.hasFootprintExtension === true;
}

function preArea(asset: AssetForm): number {
  return parseFloat(asset.preExtensionFootprintArea) || 0;
}

/** ④ — 엔진 `houseFootprintExtension`. 칸이 비면 싣지 않는다(⑧이 먼저 막는다). */
export function footprintExtensionPayload(asset: AssetForm, isNonPrimary = false): object {
  if (!footprintExtensionActive(asset, isNonPrimary) || !asset.footprintExtensionDate || !(preArea(asset) > 0)) return {};
  return { houseFootprintExtension: { extensionDate: asset.footprintExtensionDate, preExtensionFootprintArea: preArea(asset) } };
}

/**
 * 같은 날 취득 주택의 분리 경로(`housingExcessSplitApplies`)에 넣는 증축 면적 — 엔진 어댑터와 같은 함수(`houseExtensionSplitAreaM2`)를 같은 값으로 부른다.
 * 정착면적·소재지·토지 면적은 ④가 싣는 값 그대로다.
 */
export function footprintExtensionSplitAreaOfAsset(asset: AssetForm, transferDate: string | undefined, isNonPrimary = false): number {
  const extensionDate = toOptionalDate(asset.footprintExtensionDate);
  if (!footprintExtensionActive(asset, isNonPrimary) || !extensionDate) return 0;
  return houseExtensionSplitAreaM2({
    zone: asset.appurtenantLandZone,
    landAreaM2: resolveAcqAreaForStdPrice(asset) ?? 0,
    footprintM2: parseFloat(asset.buildingFootprintArea) || 0,
    extension: { extensionDate, preExtensionFootprintArea: preArea(asset) },
    transferDate: toOptionalDate(transferDate),
  });
}

/**
 * ⑧ — 증축 칸 오류(첫 오류 하나). 칸·필드 이름은 ⑤의 `data-field`와 같다.
 * 현재 정착면적·소재지 구분이 없으면 늘어난 한도를 잴 수 없다 — 증축을 켰으면 둘 다 요구한다(모름을 비과세로 끝내지 않는다).
 */
export function footprintExtensionError(
  asset: AssetForm,
  ctx: { transferDate: string | undefined; isNonPrimary?: boolean },
): { field: keyof AssetForm; message: string } | null {
  if (!footprintExtensionActive(asset, ctx.isNonPrimary)) return null;
  const footprint = parseFloat(asset.buildingFootprintArea) || 0;
  if (!(footprint > 0)) return { field: "buildingFootprintArea", message: "증축이 있으면 현재(증축 후) 건물 정착면적을 입력하세요" };
  if (asset.appurtenantLandZone === undefined) return { field: "appurtenantLandZone", message: "증축이 있으면 부수토지 소재지 구분을 선택하세요 — 늘어난 부수토지 한도를 계산합니다" };
  if (!(preArea(asset) > 0)) return { field: "preExtensionFootprintArea", message: "증축 전 건물 정착면적을 입력하세요" };
  if (!(preArea(asset) < footprint)) return { field: "preExtensionFootprintArea", message: "증축 전 정착면적은 현재(증축 후) 정착면적보다 작아야 합니다 — 정착면적이 늘지 않은 증축(수직 증축 등)이면 증축 토글을 끄세요" };
  if (!asset.footprintExtensionDate) return { field: "footprintExtensionDate", message: "증축 부분 취득일(사용승인일)을 입력하세요" };
  if (asset.acquisitionDate && asset.footprintExtensionDate < asset.acquisitionDate) return { field: "footprintExtensionDate", message: "증축 부분 취득일은 주택 취득일 이후여야 합니다 — 보유 중 증축만 입력합니다" };
  if (ctx.transferDate && asset.footprintExtensionDate > ctx.transferDate) return { field: "footprintExtensionDate", message: "증축 부분 취득일은 양도일 이전이어야 합니다" };
  return null;
}

/**
 * 분리 입력 카드(⑤ `HousingExcessSplitCard`)·⑧ 머리말이 같이 쓰는 문장 — 배율 초과가 없는데 **증축 증가분만** 분리 경로를 열었을 때.
 * 배율 초과가 있으면 `null`(종전 «배율 한도를 ○㎡ 넘습니다» 문장 그대로).
 */
export function footprintExtensionSplitReason(asset: AssetForm, transferDate: string | undefined, excessAreaM2: number, isNonPrimary = false): string | null {
  if (excessAreaM2 > 0) return null;
  const area = footprintExtensionSplitAreaOfAsset(asset, transferDate, isNonPrimary);
  if (!(area > 0)) return null;
  return (
    `증축으로 늘어난 부수토지 ${area.toFixed(2)}㎡는 증축일부터 보유요건(「소득세법 시행령」 제154조 제1항)에 못 미쳐 1세대1주택 비과세에서 제외되므로, ` +
    "그 몫을 떼려면 토지·건물 가액을 나눌 기준시가가 필요합니다"
  );
}

// ── 2단계: 겸용주택 주택 부분 증축(계획서 §11 Q-10 a · Q-11 a) ──

/** ⑤ 겸용 증축 칸을 그리는가 — 주택 · 겸용 · 첫 자산. */
export function mixedUseExtensionApplicable(asset: AssetForm, isNonPrimary = false): boolean {
  return !isNonPrimary && asset.assetKind === "housing" && asset.isMixedUseHouse === true;
}

/** 겸용 증축 축이 살아 있는가 — ⑧ 요구와 ④ 전송의 조건. */
export function mixedUseExtensionActive(asset: AssetForm, isNonPrimary = false): boolean {
  return mixedUseExtensionApplicable(asset, isNonPrimary) && asset.hasFootprintExtension === true;
}

function preResidentialArea(asset: AssetForm): number {
  return parseFloat(asset.preExtensionResidentialFloorArea) || 0;
}

/** ④ — 겸용 엔진 `houseExtension`(`buildMixedUsePayload`가 펼친다). 칸이 비면 싣지 않는다(⑧이 먼저 막는다). */
export function mixedUseExtensionPayload(asset: AssetForm, isNonPrimary = false): object {
  if (!mixedUseExtensionActive(asset, isNonPrimary) || !asset.footprintExtensionDate || !(preResidentialArea(asset) > 0) || !(preArea(asset) > 0)) return {};
  return {
    houseExtension: {
      extensionDate: asset.footprintExtensionDate,
      preExtensionResidentialFloorArea: preResidentialArea(asset),
      preExtensionFootprintArea: preArea(asset),
    },
  };
}

/** ⑧ — 겸용 증축 칸 오류(첫 오류 하나 · ⑫ `refineMixedUseHouseExtension`과 같은 규칙). 현재 면적 칸은 겸용 면적 검증이 먼저 요구한다. */
export function mixedUseExtensionError(
  asset: AssetForm,
  ctx: { transferDate: string | undefined; isNonPrimary?: boolean },
): { field: keyof AssetForm; message: string } | null {
  if (!mixedUseExtensionActive(asset, ctx.isNonPrimary)) return null;
  const residential = parseFloat(asset.residentialFloorArea) || 0;
  const footprint = parseFloat(asset.buildingFootprintArea) || 0;
  if (!(preResidentialArea(asset) > 0)) return { field: "preExtensionResidentialFloorArea", message: "증축 전 주택 연면적을 입력하세요" };
  if (!(preResidentialArea(asset) < residential)) return { field: "preExtensionResidentialFloorArea", message: "증축 전 주택 연면적은 현재(증축 후) 주택 연면적보다 작아야 합니다 — 주택 부분을 늘린 증축만 입력합니다" };
  if (!(preArea(asset) > 0)) return { field: "preExtensionFootprintArea", message: "증축 전 건물 정착면적을 입력하세요 — 층만 올렸으면 현재 정착면적과 같은 값입니다" };
  if (preArea(asset) > footprint) return { field: "preExtensionFootprintArea", message: "증축 전 정착면적은 현재(증축 후) 정착면적보다 클 수 없습니다" };
  if (!asset.footprintExtensionDate) return { field: "footprintExtensionDate", message: "증축 부분 취득일(사용승인일)을 입력하세요" };
  if (asset.acquisitionDate && asset.footprintExtensionDate < asset.acquisitionDate) return { field: "footprintExtensionDate", message: "증축 부분 취득일은 건물 취득일 이후여야 합니다 — 보유 중 증축만 입력합니다" };
  if (ctx.transferDate && asset.footprintExtensionDate > ctx.transferDate) return { field: "footprintExtensionDate", message: "증축 부분 취득일은 양도일 이전이어야 합니다" };
  return null;
}
