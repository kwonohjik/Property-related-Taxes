/**
 * 자산 종류 전환 시 **주택 전용 플래그** 정리 — `areaResetPatchForAssetKind`·
 * `redevSubjectPatchForAssetKind`와 같은 자리에 서는 순수 patch 함수 (2026-09-07 UI 리뷰).
 *
 * ## 왜 필요한가 — 칸 없는 입력을 요구하는 dead-end
 *
 * `isMixedUseHouse`·`hasNonHousingConversion`의 **유일한 쓰기 지점**은
 * `MixedUseToggleRow`·`NonHousingConversionToggleRow`인데, 둘 다
 * `AssetSectionBasic.tsx:201`의 `assetKind === "housing"` 게이트 안에 있다 —
 * 자산 종류를 주택에서 다른 것으로 바꾸는 순간 **끄는 수단이 사라진다**.
 *
 * 반면 ⑧은 자산 종류를 보지 않는다:
 *   `transfer-tax-validate-acquisition.ts:305`
 *     `if (asset.isMixedUseHouse === true) return validateMixedUseAsset(...)`
 *
 * 실측(2026-09-07) — 주택에서 토지로 바꾼 뒤:
 *
 * | 잔존 플래그 | ⑧이 요구하는 것 | 그 입력칸의 위치 |
 * |---|---|---|
 * | `isMixedUseHouse` | 「주택 연면적(㎡)을 입력하세요」 | `MixedUseExpandedPanel` — **housing 전용** |
 * | `hasNonHousingConversion` | 「사실상 주거용 사용 개시일을 입력하세요」 | 용도변경 패널 — **housing 전용** |
 *
 * ⇒ 화면에 없는 값을 요구받고, 끌 수단도 없어 **계산이 영구 차단**된다.
 *
 * ⚠️ `useEffect → store` 미러링 금지 — 전환 `onChange` 한 번에 단일 배치로 보낸다.
 */
import { RENTAL_HOUSING_EXCEPTION_DEFAULTS } from "@/lib/stores/calc-wizard-asset-factory";
import { isRentalHousingExceptionApplicable } from "@/lib/calc/rental-housing-exception-scope";
import { selfBuiltSectionApplicable } from "@/lib/calc/self-built-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

/**
 * 취득 경위 답(`sellingHouseRebuildKind`·`sellingHouseExistingAcquisitionDate`·`sellingHouseApprovalDate`)은 **주택**과 **재개발/재건축 APT**가 나눠 쓴다
 * (집행기준 104-0-9 — 재개발 APT는 「상가 출자」 토글 하나, 주택은 3갈래 라디오). 한쪽에서 고른 답이 전환 뒤 상대 화면에 이미 골라진 채 나타나고
 * 요청 본문에도 실려, 사용자가 **그 화면에서 고르지 않은 답**으로 위기 취득 특례가 배제된다.
 *
 * 두 종류 중 하나로 **들어올 때**(다른 종류에서) 비운다 — 그 밖의 종류로 나갈 때는 두 화면이 아니면 읽는 곳이 없고 되돌리면 복원되므로 건드리지 않는다.
 * 토지 등에서 들어올 때도 비우는 것은 stale sessionStorage·이력 복원분이 남긴 답을 잡기 위해서다. 같은 종류를 다시 눌러도 지우지 않는다.
 * 값이 없으면 빈 patch다(불필요한 쓰기 없음).
 */
export function originAnswerResetPatchForAssetKind(
  asset: Pick<AssetForm, "assetKind" | "sellingHouseRebuildKind" | "sellingHouseExistingAcquisitionDate" | "sellingHouseApprovalDate">,
  nextKind: AssetForm["assetKind"],
): Partial<AssetForm> {
  if (nextKind !== "housing" && nextKind !== "redevelopment_apt") return {};
  if (asset.assetKind === nextKind) return {};
  if (!asset.sellingHouseRebuildKind && !asset.sellingHouseExistingAcquisitionDate && !asset.sellingHouseApprovalDate) return {};
  return {
    sellingHouseRebuildKind: undefined,
    sellingHouseExistingAcquisitionDate: undefined,
    sellingHouseApprovalDate: undefined,
    selfRebuildDemolitionDate: undefined,
    selfRebuildPriorResidenceMonths: undefined,
  };
}

/**
 * 「토지·건물 취득일 다름」(`hasSeperateLandAcquisitionDate`)과 토지 취득일은 주택·건물 화면의 칸이다 — **토지**로 바꾸면 끄는 수단이 사라지는데
 * ④가 그대로 읽어 비사업용 토지의 위기 취득 배제가 사용자가 고르지 않은 토지 취득일로 판정됐다. 토지로 **들어올 때** 두 칸을 비운다.
 * 읽는 쪽(`normalizeBuildingCauseInputs`)도 같은 범위를 막는다 — 복원분·옛 저장분이 이 patch를 거치지 않기 때문이다. 값이 없으면 빈 patch다.
 */
export function splitAcquisitionResetPatchForAssetKind(
  asset: Pick<AssetForm, "assetKind" | "hasSeperateLandAcquisitionDate" | "landAcquisitionDate">,
  nextKind: AssetForm["assetKind"],
): Partial<AssetForm> {
  if (nextKind !== "land" || asset.assetKind === "land") return {};
  if (!asset.hasSeperateLandAcquisitionDate && !asset.landAcquisitionDate) return {};
  return { hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" };
}

/**
 * 다필지 토글(`parcelMode`)은 토지 화면의 칸이다 — 토지에서 **나갈 때** 끈다(필지 목록은 남겨 되돌리면 다시 켤 수 있다). 값이 없으면 빈 patch다.
 * 켜진 채 남으면 공익수용 보상액 칸이 숨고 ⑧도 요구하지 않아, 함께 양도 자산은 「소득세법 시행령」 §164⑨ 특례가 조용히 빠지고 첫 자산은 API 400으로 막혔다(실측).
 */
export function parcelModeResetPatchForAssetKind(asset: Pick<AssetForm, "parcelMode">, nextKind: AssetForm["assetKind"]): Partial<AssetForm> {
  return asset.parcelMode && nextKind !== "land" ? { parcelMode: false } : {};
}

/**
 * 주택이 아닌 종류로 바꿀 때 비울 플래그. 주택으로 바꾸는 경우엔 빈 patch —
 * 되돌리면 사용자가 다시 켤 수 있고, 잔재 값을 지울 이유가 없다
 * (`redevSubjectPatchForAssetKind`의 「다른 종류의 잔재는 건드리지 않는다」와 같은 방침).
 */
export function housingFlagResetPatchForAssetKind(
  nextKind: AssetForm["assetKind"],
): Partial<AssetForm> {
  /**
   * §155⑳ 특례는 **재개발 완공APT도 대상**(입주권은 아님)이라 축이 다르다 — 주택 전용 플래그와 조건을 공유할 수 없다.
   * 술어는 `rental-housing-exception-scope.ts` 단일 소스를 쓴다(⑤·⑧·④와 같은 것).
   *
   * ⚠️ 이 초기화만으로는 부족하다 — stale sessionStorage·이력 복원분은 전환을 거치지 않는다.
   *    정본 게이트는 ⑧·④에 있다.
   */
  const rhReset: Partial<AssetForm> = isRentalHousingExceptionApplicable(nextKind)
    ? {}
    : { rentalHousingException: { ...RENTAL_HOUSING_EXCEPTION_DEFAULTS } };

  /**
   * §164⑦ PHD — 종류를 바꾸면 토글이 사라지는데 플래그는 남는다. 취득일 < 2005-04-29 주택에서
   * ⑤가 **자동으로 켜 주는** 값이라 사용자는 켠 적조차 없다.
   *
   * ⚠️ `building`은 **분리취득이면 토글이 남는다** — 여기서는 종류만 알므로 `building`으로
   *    바꿀 때는 건드리지 않는다. 잔재를 실제로 무해하게 만드는 정본 게이트는 ⑧·④에 있다
   *    (`phdToggleReachable`) — 이 리셋은 stale sessionStorage·이력 복원분을 못 잡는다.
   * 자동 켜짐 1회 래치(`phdAutoOnApplied`)도 함께 푼다 — 주택으로 돌아오면 2005.4.29. 전 취득은 다시 한 번 자동으로 켜진다.
   */
  const phdReset: Partial<AssetForm> =
    nextKind === "building" ? {} : { usePreHousingDisclosure: false, phdAutoOnApplied: false };

  /**
   * 신축·증축 축(§114조의2) — `SelfBuiltSection`은 housing·building **둘 다**에서 열리므로
   * 리셋 조건도 `selfBuiltSectionApplicable`과 같은 것을 쓴다. 주택 전용 플래그들과 달리
   * `building`으로 바꿀 때는 축이 살아 있어 비우면 안 된다.
   */
  const selfBuiltReset: Partial<AssetForm> = selfBuiltSectionApplicable(nextKind)
    ? {}
    : { isSelfBuilt: false, buildingType: "", constructionDate: "", extensionFloorArea: "", extensionStdPriceAtAcquisition: "", extensionAppraisalValue: "", bgPresumedExtensionAppraisal: "" };

  if (nextKind === "housing") return rhReset;
  return {
    ...rhReset,
    ...phdReset,
    ...selfBuiltReset,
    // 겸용주택 축 — 종속 필드(용도변경 부분·방향)까지 함께 비운다.
    isMixedUseHouse: false,
    hasPartialUsageChange: false,
    partialChangeDirection: "",
    // 비주택 → 주택 용도변경 축 (§95⑤·⑥) — 날짜는 플래그 ON일 때만 의미를 갖는다.
    hasNonHousingConversion: false,
    residentialUseStartDate: "",
  };
}
