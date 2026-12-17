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
 *  · 판정하는 경로: 상가 부수토지가 «건축물 부속토지»로 남는 경로 — 1동 · 주거 < 50% 1구 · 단서(주거 ≤ 비주거) · **OH-17 · 1동**(PR-A3).
 *    1구(주거 ≥ 50%)는 건물 전체가 주택이라 상가 토지가 주택 부속토지로 흡수되고(`carveCommercialLandForUnit`), OH-17 · 1구·미선택도 같다(한도 초과 전부 비사업용).
 *  · OH-17 · 1동은 비과세 한도(§89①3호) 축이 겹친다 — 이 leaf는 기준면적 초과 비율만 정하고, 비과세 한도 초과분과의 겹침(작은 쪽)은
 *    `exemptCommercialPartAsHouse`가 정한다(계획서 Q-C ⓐ · 사용자 결정 2026-12-17 — 근거 조문·해석례 없음, «확인 필요» 고지).
 *  · 「지방세법 시행령」 §101①2호 나목(건축물 시가표준액 100분의 2 미달 — 바닥면적을 넘는 부속토지 제외)은 상가 건물 시가표준액을 입력했을 때만 판정한다
 *    (`judgeMixedCommercialStdPrice` — 미달이면 기준면적 = 상가 몫 바닥면적 × 1 · 계획서 `mixed-use-commercial-site-2pct.plan.md`).
 *  · 수용 의제·유예(`nblRate.deemedBusiness`)가 있으면 판정하지 않는다 — 한 비사업용 파트의 가산율은 하나뿐인데 유예(주택 배율 축 한정)와 상가 몫의 가산율이 갈리기 때문이다(계획서 Q-D). «확인 필요» 고지만 낸다.
 */
import { judgeAppurtenantLandExcess, type AppurtenantLandExcessResult } from "./appurtenant-land-excess";
import { areaTimes, isAreaAtMost } from "./area-limit";
import { round2 } from "./area-utils";
import { LOCAL_TAX_ZONE_AREA_MULTIPLIER } from "./local-tax-zone-multiplier";
import { judgeMixedCommercialStdPrice } from "./mixed-use-commercial-site-required";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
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
  /** OH-17 · 1동 — 비과세가 성립해도 상가 토지분이 «건축물 부속토지»로 남는다(「지방세법」 §106②1호). */
  oh17Dong = false,
): boolean {
  if (nblUnitWhole || (wholeBuildingDeemedHouse && !oh17Dong)) return false;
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
  oh17Dong = false,
): { site?: MixedCommercialSite; notice?: string } {
  if (!isMixedCommercialSiteJudged(asset, commercialLandArea, nblUnitWhole, wholeBuildingDeemedHouse, oh17Dong)) return {};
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
  // §101①2호 나목 — 허가 미이행(단서 · 전량)이면 읽지 않는다. 상가 건물 시가표준액이 있는데 개별공시지가가 없으면 비교할 수 없다(⑧이 먼저 막는다 — API 직접 호출 방어).
  if (!unapproved && asset.commercialBuildingLocalStdPrice !== undefined && !(asset.transferStandardPrice.landPricePerSqm > 0)) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "겸용주택: 상가 건물 시가표준액을 비교할 상가 부수토지 시가표준액(양도시 개별공시지가 × 면적, 「지방세법」 제4조 제1항)을 구할 수 없습니다 — 양도시 개별공시지가를 입력하세요.",
    );
  }
  const stdPriceTest = unapproved ? undefined : judgeMixedCommercialStdPrice(asset, commercialLandArea);
  const footprintOnly = stdPriceTest?.below === true;
  const testEcho = stdPriceTest ? { stdPriceTest } : {};
  // 가장 작은 배율(나목 미달이면 1 · 아니면 최소 3배)로도 한도 안이면 용도지역이 무엇이든 초과가 없다 — 용도지역(세분 전 `residential` 등)을 읽지 않는다.
  const floorMultiplier = footprintOnly ? 1 : MIN_MULTIPLIER;
  if (!unapproved && isAreaAtMost(commercialLandArea, areaTimes(allocatedBaseArea, floorMultiplier))) {
    return {
      site: {
        judged: null,
        nonBizRatio: 0,
        echo: { buildingBaseArea, allocatedBaseArea, landArea: commercialLandArea, multiplier: floorMultiplier, allowedLandArea: areaTimes(allocatedBaseArea, floorMultiplier), excessArea: 0, nonBusinessRatio: 0, unapprovedBuilding: false, ...testEcho },
      },
    };
  }
  const judged = judgeAppurtenantLandExcess({
    landArea: commercialLandArea,
    buildingFootprintArea: allocatedBaseArea,
    zoneType: asset.zoneType,
    unapprovedBuilding: unapproved,
    footprintOnly,
    context: "겸용주택(상가 부수토지)",
  });
  return {
    site: {
      judged,
      nonBizRatio: judged.nonBusinessRatio,
      echo: {
        buildingBaseArea, allocatedBaseArea, landArea: commercialLandArea, multiplier: judged.multiplier, allowedLandArea: judged.allowedLandArea,
        excessArea: judged.nonBusinessArea, nonBusinessRatio: judged.nonBusinessRatio, unapprovedBuilding: unapproved, ...testEcho,
      },
    },
  };
}

/** 판정 고지 — 근거·안분·확인 필요(해석례 부재 · 양도일 현재 상태 가정 · 나목 2% 판정 결과 또는 미판정). 세액 불변. */
export function mixedCommercialSiteNotice(echo: Omit<SiteEcho, "carvedGain">): string {
  const state = echo.stdPriceTest
    ? " 양도일 현재의 건축물·용도지역 상태와 시가표준액(양도일 이전 마지막 재산세 과세기준일 현재)의 비교 결과가 소유기간 내내 같았다고 보고 계산했습니다."
    : " 양도일 현재의 건축물·용도지역 상태가 소유기간 내내 같았다고 보고 계산했습니다.";
  const open =
    " 겸용 건물의 상가 몫 바닥면적은 입력하신 건물 전체 바닥면적을 연면적 비율로 나눈 값입니다(「소득세법 시행령」 제168조의11 제6항 제1호) — 이 방식을 직접 다룬 해석례는 확인하지 못했습니다(확인 필요)." +
    stdPriceSentence(echo.stdPriceTest, echo.landArea <= echo.allocatedBaseArea);
  if (echo.oh17Dong && (echo.unapprovedBuilding || echo.excessArea > 0)) return oh17DongSiteNotice(echo, echo.oh17Dong, echo.unapprovedBuilding ? "" : open, state);
  if (echo.unapprovedBuilding) {
    return (
      `허가·사용승인을 받지 않은 건축물의 부속토지는 별도합산과세대상이 아니므로(「지방세법 시행령」 제101조 제1항 단서) 상가 부수토지(${echo.landArea}㎡) 전부를 비사업용 토지로 계산했습니다` +
      "(「소득세법」 제104조의3 제1항 제4호 나목)." + state
    );
  }
  const below = echo.stdPriceTest?.below === true;
  if (echo.excessArea <= 0) {
    return (
      `상가 부수토지(${echo.landArea}㎡)가 건축물 바닥면적 기준(상가 몫 ${echo.allocatedBaseArea}㎡ × ${below ? "1" : "배율"} = ${echo.allowedLandArea}㎡) 이내라 사업용으로 보았습니다` +
      `(「지방세법 시행령」 제101조 제1항 제2호${below ? " 나목" : "·제2항"}).` + open + state
    );
  }
  const basis = below
    ? `건축물 바닥면적 기준(상가 몫 바닥면적 ${echo.allocatedBaseArea}㎡까지 — 배율을 곱하지 않음, 「지방세법 시행령」 제101조 제1항 제2호 나목)`
    : `건축물 바닥면적 기준(상가 몫 ${echo.allocatedBaseArea}㎡ × 용도지역별 적용배율 ${echo.multiplier}배 = ${echo.allowedLandArea}㎡, 「지방세법 시행령」 제101조 제1항 제2호·제2항)`;
  return (
    `상가 부수토지(${echo.landArea}㎡)가 ${basis}을 ` +
    `${echo.excessArea}㎡ 넘어 그 초과 부분의 양도차익을 비사업용 토지로 계산했습니다(「소득세법」 제104조의3 제1항 제4호 나목).` + open + state
  );
}

const won = (n: number) => n.toLocaleString("ko-KR");

/**
 * 「지방세법 시행령」 §101①2호 나목 문장 — 입력이 없으면 «판정하지 않음», 있으면 비교 결과와 비교 대상(상가 부분끼리 — 해석례 없음, 확인 필요).
 * 미달 기준값(부속토지 시가표준액의 100분의 2)은 원 미만이 생길 수 있어 금액으로 적지 않는다(판정은 정수 비교 50 × 건물 < 토지).
 */
function stdPriceSentence(t: SiteEcho["stdPriceTest"], withinFootprint: boolean): string {
  // 상가 부수토지가 상가 몫 바닥면적 이하이면 미달이어도 기준면적 안이다 — 나목은 결과를 바꾸지 않아 묻지도 적지도 않는다.
  if (!t) return withinFootprint ? "" : " 건축물 시가표준액이 부속토지 시가표준액의 100분의 2에 미달하는 경우(같은 호 나목)는 판정하지 않았습니다.";
  const compared =
    `상가 건물 시가표준액(${won(t.buildingStdPrice)}원)이 상가 부수토지 시가표준액(양도시 개별공시지가 × 면적 = ${won(t.landStdPrice)}원, 「지방세법」 제4조 제1항)의 100분의 2`;
  return (
    (t.below
      ? ` ${compared}에 미달해 바닥면적을 넘는 상가 부수토지는 별도합산과세대상이 아닌 것으로 보았습니다(같은 호 나목).`
      : ` ${compared} 이상이라 같은 호 나목(100분의 2 미달)에 해당하지 않습니다.`) +
    " 겸용 건물에서 상가 부분 건물과 상가 부수토지의 시가표준액끼리 비교한 방식은 해석례를 확인하지 못했습니다(확인 필요)."
  );
}

const pct = (r: number) => `${Number((r * 100).toFixed(2))}%`;

/**
 * OH-17 · 1동 — 비과세 한도 초과분과 기준면적 초과분이 겹친다. 비과세 몫을 기준면적 안쪽에 먼저 두어 비사업용 몫 = 두 초과 비율 중 작은 쪽(계획서 Q-C ⓐ).
 * 이 배분을 정한 규정·해석례가 없어 «확인 필요»를 붙인다.
 */
function oh17DongSiteNotice(
  echo: Omit<SiteEcho, "carvedGain">,
  o: NonNullable<SiteEcho["oh17Dong"]>,
  open: string,
  state: string,
): string {
  const siteBasis = echo.unapprovedBuilding
    ? "허가·사용승인을 받지 않은 건축물의 부속토지라 별도합산과세대상이 아니어서(「지방세법 시행령」 제101조 제1항 단서) 전부가 기준면적을 넘는 것으로 보고"
    : echo.stdPriceTest?.below
      ? `건축물 바닥면적 기준(상가 몫 바닥면적 ${echo.allocatedBaseArea}㎡까지 — 시가표준액 100분의 2 미달이라 배율을 곱하지 않음, 「지방세법 시행령」 제101조 제1항 제2호 나목)을 넘는 부분(${pct(echo.nonBusinessRatio)})과 겹치는`
      : `건축물 바닥면적 기준(상가 몫 ${echo.allocatedBaseArea}㎡ × 용도지역별 적용배율 ${echo.multiplier}배 = ${echo.allowedLandArea}㎡, 「지방세법 시행령」 제101조 제1항 제2호·제2항)을 넘는 부분(${pct(echo.nonBusinessRatio)})과 겹치는`;
  return (
    `상가 부수토지(${echo.landArea}㎡) 중 비과세 한도(건물 정착면적 × 배율, 「소득세법」 제89조 제1항 제3호)를 넘는 부분(${pct(o.limitExcessRatio)})은 과세하고, 그중 ${siteBasis} ` +
    `몫(${pct(o.appliedRatio)})을 비사업용 토지로 계산했습니다(「소득세법」 제104조의3 제1항 제4호 나목). 나머지 한도 초과분은 상가 토지로 일반 과세했습니다.` +
    " 비과세 한도 안의 토지는 기준면적 안쪽에 먼저 있는 것으로 보아 비사업용 몫을 두 초과분 중 작은 쪽으로 정했습니다 — 두 한도가 겹칠 때의 배분을 정한 규정·해석례는 확인하지 못했습니다(확인 필요)." +
    open +
    state
  );
}
