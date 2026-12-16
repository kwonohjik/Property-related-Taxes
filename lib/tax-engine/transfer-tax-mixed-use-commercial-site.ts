/**
 * 겸용주택 **상가 부수토지**의 비사업용 판정 — 「소득세법」 §104의3①4호 나목(재산세 별도합산과세대상 토지는 비사업용 제외)
 * → 「지방세법」 §106①2호 가목 → 「지방세법 시행령」 §101①2호·②(건축물의 **바닥면적** × 용도지역별 적용배율 범위의 부속토지) · §101① 단서(허가·사용승인 없는 건축물 제외).
 * (🔴 「소득세법 시행령」 §168의8은 농지 조문이다 — 계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §3)
 *
 * 겸용 건물의 상가 몫 안분은 「소득세법 시행령」 §168의11⑥1호(복합용도 건축물 — 건축물의 **바닥면적 및 부속토지면적**을 연면적비로 안분)를 따른다.
 * 이 읽기를 직접 확인한 해석례는 없다(사용자 결정 2026-12-16: 법문 ⑥ 근거로 착수 + «확인 필요» 고지 유지).
 *
 * 판정 정본은 단독 토지·GB·CB가 공유하는 `judgeAppurtenantLandExcess`다 — 규칙을 여기서 다시 쓰지 않는다.
 *
 * ── 경로 ──
 *  · 판정하는 경로: 상가 부수토지가 «건축물 부속토지»로 남는 경로 — 1동 · 주거 < 50% 1구 · 단서(주거 ≤ 비주거). 1구(주거 ≥ 50%)는 건물 전체가 주택이라 상가 토지가 주택 부속토지로 흡수되고(`carveCommercialLandForUnit`),
 *    OH-17은 비과세 한도 축이 겹쳐 별도 설계(계획서 Q-C — 이번 범위 밖)라 건드리지 않는다.
 *  · 수용 의제·유예(`nblRate.deemedBusiness`)가 있으면 판정하지 않는다 — 한 비사업용 파트의 가산율은 하나뿐인데 유예(주택 배율 축 한정)와 상가 몫의 가산율이 갈리기 때문이다(계획서 Q-D). «확인 필요» 고지만 낸다.
 */
import { judgeAppurtenantLandExcess, type AppurtenantLandExcessResult } from "./appurtenant-land-excess";
import { areaTimes, isAreaAtMost } from "./area-limit";
import { round2 } from "./area-utils";
import { LOCAL_TAX_ZONE_AREA_MULTIPLIER } from "./local-tax-zone-multiplier";
import type { MixedNblRate } from "./transfer-tax-mixed-use-nbl-rate";
import type { MixedUseAssetInput, MixedUseNonBusinessLandPart } from "./types/transfer-mixed-use.types";

type SiteEcho = NonNullable<MixedUseNonBusinessLandPart["commercialSite"]>;

export interface MixedCommercialSite {
  /** 판정 결과 — 최소 배율로도 한도 안이면(용도지역을 읽을 필요가 없다) `null`. */
  judged: AppurtenantLandExcessResult | null;
  /** 비사업용으로 옮길 비율(0~1) */
  nonBizRatio: number;
  echo: Omit<SiteEcho, "carvedGain">;
}

/** 이 경로에서 상가 부수토지를 판정하는가 — 입력이 있어야 한다(없으면 종전 + 미판정 고지). */
export function isMixedCommercialSiteJudged(
  asset: Pick<MixedUseAssetInput, "commercialBuildingBaseArea" | "commercialUnapprovedBuilding">,
  commercialLandArea: number,
  nblUnitWhole: boolean,
  wholeBuildingDeemedHouse: boolean,
): boolean {
  if (nblUnitWhole || wholeBuildingDeemedHouse) return false;
  if (!(commercialLandArea > 0)) return false;
  return asset.commercialUnapprovedBuilding === true || asset.commercialBuildingBaseArea !== undefined;
}

const MIN_MULTIPLIER = Math.min(...Object.values(LOCAL_TAX_ZONE_AREA_MULTIPLIER));

export function resolveMixedCommercialSite(
  asset: MixedUseAssetInput,
  commercialLandArea: number,
  nblUnitWhole: boolean,
  wholeBuildingDeemedHouse: boolean,
  nblRate: MixedNblRate,
): { site?: MixedCommercialSite; notice?: string } {
  if (!isMixedCommercialSiteJudged(asset, commercialLandArea, nblUnitWhole, wholeBuildingDeemedHouse)) return {};
  if (nblRate.deemedBusiness) {
    return {
      notice:
        `상가 부수토지(${commercialLandArea}㎡)의 비사업용 토지 기준면적(「지방세법 시행령」 제101조 제1항 제2호)은 판정하지 않았습니다 — 수용 또는 유예 사유가 있어 ` +
        "같은 필지의 비사업용 토지 가산율이 주택 부속토지 초과분과 상가 부수토지 초과분에서 갈릴 수 있습니다(확인 필요).",
    };
  }
  const unapproved = asset.commercialUnapprovedBuilding === true;
  const buildingBaseArea = asset.commercialBuildingBaseArea ?? 0;
  const totalFloor = asset.residentialFloorArea + asset.nonResidentialFloorArea;
  // 「소득세법 시행령」 §168의11⑥1호 — 바닥면적도 부속토지면적과 같은 연면적비로 특정용도분(상가 몫)을 구한다.
  const allocatedBaseArea = unapproved ? 0 : round2((buildingBaseArea * asset.nonResidentialFloorArea) / totalFloor);
  // 최소 배율로도 한도 안이면 용도지역이 무엇이든 초과가 없다 — 용도지역(세분 전 `residential` 등)을 읽지 않는다.
  if (!unapproved && isAreaAtMost(commercialLandArea, areaTimes(allocatedBaseArea, MIN_MULTIPLIER))) {
    return {
      site: {
        judged: null,
        nonBizRatio: 0,
        echo: { buildingBaseArea, allocatedBaseArea, landArea: commercialLandArea, multiplier: MIN_MULTIPLIER, allowedLandArea: areaTimes(allocatedBaseArea, MIN_MULTIPLIER), excessArea: 0, nonBusinessRatio: 0, unapprovedBuilding: false },
      },
    };
  }
  const judged = judgeAppurtenantLandExcess({
    landArea: commercialLandArea,
    buildingFootprintArea: allocatedBaseArea,
    zoneType: asset.zoneType,
    unapprovedBuilding: unapproved,
    context: "겸용주택(상가 부수토지)",
  });
  return {
    site: {
      judged,
      nonBizRatio: judged.nonBusinessRatio,
      echo: {
        buildingBaseArea, allocatedBaseArea, landArea: commercialLandArea, multiplier: judged.multiplier, allowedLandArea: judged.allowedLandArea,
        excessArea: judged.nonBusinessArea, nonBusinessRatio: judged.nonBusinessRatio, unapprovedBuilding: unapproved,
      },
    },
  };
}

/** 판정 고지 — 근거·안분·확인 필요(해석례 부재 · 양도일 현재 상태 가정 · 나목 2% 미판정). 세액 불변. */
export function mixedCommercialSiteNotice(echo: Omit<SiteEcho, "carvedGain">): string {
  const state = " 양도일 현재의 건축물·용도지역 상태가 소유기간 내내 같았다고 보고 계산했습니다.";
  const open =
    " 겸용 건물의 상가 몫 바닥면적은 입력하신 건물 전체 바닥면적을 연면적 비율로 나눈 값입니다(「소득세법 시행령」 제168조의11 제6항 제1호) — 이 방식을 직접 다룬 해석례는 확인하지 못했습니다(확인 필요)." +
    " 건축물 시가표준액이 부속토지 시가표준액의 100분의 2에 미달하는 경우(같은 호 나목)는 판정하지 않았습니다.";
  if (echo.unapprovedBuilding) {
    return (
      `허가·사용승인을 받지 않은 건축물의 부속토지는 별도합산과세대상이 아니므로(「지방세법 시행령」 제101조 제1항 단서) 상가 부수토지(${echo.landArea}㎡) 전부를 비사업용 토지로 계산했습니다` +
      "(「소득세법」 제104조의3 제1항 제4호 나목)." + state
    );
  }
  if (echo.excessArea <= 0) {
    return (
      `상가 부수토지(${echo.landArea}㎡)가 건축물 바닥면적 기준(상가 몫 ${echo.allocatedBaseArea}㎡ × 배율 = ${echo.allowedLandArea}㎡) 이내라 사업용으로 보았습니다` +
      "(「지방세법 시행령」 제101조 제1항 제2호·제2항)." + open + state
    );
  }
  return (
    `상가 부수토지(${echo.landArea}㎡)가 건축물 바닥면적 기준(상가 몫 ${echo.allocatedBaseArea}㎡ × 용도지역별 적용배율 ${echo.multiplier}배 = ${echo.allowedLandArea}㎡, 「지방세법 시행령」 제101조 제1항 제2호·제2항)을 ` +
    `${echo.excessArea}㎡ 넘어 그 초과 부분의 양도차익을 비사업용 토지로 계산했습니다(「소득세법」 제104조의3 제1항 제4호 나목).` + open + state
  );
}
