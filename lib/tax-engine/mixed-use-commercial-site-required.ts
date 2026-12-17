/**
 * 겸용주택 **상가 부수토지** 비사업용 판정의 필수 입력 — 「지방세법 시행령」 §101①2호·②(건축물 **바닥면적** × 용도지역별 배율) · §101① 단서
 * (계획서 `docs/02-design/features/mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4-6).
 *
 * 판정은 **이 leaf 하나**다 — ⑤(`MixedUseCommercialSiteInputs` 노출)·④(`buildMixedUsePayload` 전송)·⑧(`validateMixedUseAreas`)·⑫(`transfer-tax-schema-mixed-site-refine.ts`)·엔진 가드가
 * 같은 함수를 부른다(`mixed-use-building-unit-required.ts`와 같은 모양 — «⑧ 통과 ↔ ⑫ 400» 모순이 없다).
 *
 * 묻는 때: 상가 부수토지가 «건축물 부속토지»로 남는 경로 — 상가 부수토지가 있고, **1구(주거 ≥ 50%)로 건물 전체를 주택으로 보는 경우가 아닐 때**.
 *  · 바닥면적: 허가·사용승인 미이행이 아니면 필수(엔진이 읽는다). 0·빈칸은 «적법한 0»이 아니다(한도 0이면 전부 초과가 된다).
 *  · 용도지역: 바닥면적이 있고 **최소 배율(3배)로도 한도를 넘을 수 있는데** 표(§101②)에 없는 용도지역(미선택·세분 전 `residential`)이면 필수 — 추정 배율 금지.
 *    최소 배율로도 한도 안이면 용도지역을 읽지 않는다(기존 입력 보호).
 *  · 상가 건물 시가표준액(§101①2호 나목): 바닥면적이 있고 상가 부수토지가 상가 몫 바닥면적을 넘으면 필수(나목 미달이면 기준면적이 바닥면적까지라 결과가 갈린다).
 *    순서: 바닥면적 → 시가표준액 → 용도지역(나목 미달이면 용도지역을 읽지 않는다).
 *  · 허가·사용승인 미이행이 켜져 있으면 엔진이 바닥면적·배율·시가표준액을 읽지 않으므로 묻지 않는다(읽히지 않는 필수 입력 = 막다른 길 방지).
 *
 * OH-17(비과세·12억 이하·주거 > 비주거) · 1동도 엔진이 이 값을 읽는다(PR-A3 · 계획서 Q-C ⓐ) — 비과세 한도 밖 상가 토지분 중 기준면적도 넘는 몫이 비사업용이다.
 *    OH-17 · 1구는 위 «1구로 건물 전체를 주택으로 보는 경우»라 묻지 않는다(클라이언트는 OH-17을 몰라도 1구 여부로 같은 결론이다).
 */
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { areaTimes, isAreaAtMost, isAreaOver } from "./area-limit";
import { multiplyByArea, round2 } from "./area-utils";
import { computeDerivedAreas } from "./mixed-use-derived-areas";
import { isNblWholeBuildingByUnit } from "./mixed-use-building-unit";
import { getZoneAreaMultiplier, LOCAL_TAX_ZONE_AREA_MULTIPLIER } from "./local-tax-zone-multiplier";
import type { MixedMetroSource } from "./mixed-use-metro-required";

/** 상가 판정 입력을 함께 담는 좁은 모양 — 엔진 `MixedUseAssetInput`·Zod 서브객체·폼 변환(`mixedMetroSourceOfAsset`)이 모두 만족한다. */
export interface MixedCommercialSiteSource extends MixedMetroSource {
  /** 건물 전체 바닥면적(㎡) — 양수만 유효(0·미입력 = 미제공). */
  commercialBuildingBaseArea?: number;
  commercialUnapprovedBuilding?: boolean;
  /** 상가 부분 건축물 시가표준액(원 — 「지방세법」 §4②) — 「지방세법 시행령」 §101①2호 나목. 미제공 = 나목 미판정. */
  commercialBuildingLocalStdPrice?: number;
  /** 양도시 개별공시지가 — 나목의 상가 부수토지 시가표준액(「지방세법」 §4① — 공시된 개별공시지가)을 구한다. */
  transferStandardPrice?: { landPricePerSqm: number };
}

/** 라벨(「자산 1」·「겸용주택」)을 뗀 본문 — ⑧은 자기 라벨을, 엔진·⑫는 「겸용주택」을 앞에 붙인다. */
export const MIXED_COMMERCIAL_BASE_REQUIRED_DETAIL =
  "건물 전체의 바닥면적(㎡)을 입력하세요 — 상가 부수토지가 비사업용 토지 기준면적(건축물 바닥면적 × 용도지역별 배율, 「지방세법 시행령」 §101①2호·②)을 넘는지 판정하는 값입니다 (「소득세법」 §104의3①4호 나목). 건축면적(정착면적)이나 연면적이 아니라 건축물대장의 바닥면적(지하층을 포함한 각 층 중 가장 넓은 것)입니다.";

export const MIXED_COMMERCIAL_ZONE_REQUIRED_DETAIL =
  "용도지역을 세분해 선택하세요 — 상가 부수토지가 건물 바닥면적의 최소 배율(3배)을 넘을 수 있어 용도지역별 배율(전용주거 5·준주거·상업 3·일반주거·공업 4·녹지 7·도시지역 외 7배, 「지방세법 시행령」 §101②)이 비사업용 토지 판정을 가릅니다.";

export const MIXED_COMMERCIAL_STD_REQUIRED_DETAIL =
  "상가 부분 건물의 시가표준액(원)을 입력하세요 — 상가 건물 시가표준액이 상가 부수토지 시가표준액(양도시 개별공시지가 × 면적)의 100분의 2에 미달하면 바닥면적을 넘는 상가 부수토지가 비사업용 토지입니다(「지방세법 시행령」 §101①2호 나목). 재산세 과세기준일(6월 1일) 현재 지방자치단체가 정한 건물 시가표준액이며, 국세청 상가건물 기준시가와 다른 값입니다.";

export const MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE = `겸용주택: ${MIXED_COMMERCIAL_BASE_REQUIRED_DETAIL}`;
export const MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE = `겸용주택: ${MIXED_COMMERCIAL_STD_REQUIRED_DETAIL}`;
export const MIXED_COMMERCIAL_ZONE_REQUIRED_MESSAGE = `겸용주택: ${MIXED_COMMERCIAL_ZONE_REQUIRED_DETAIL}`;

const MIN_MULTIPLIER = Math.min(...Object.values(LOCAL_TAX_ZONE_AREA_MULTIPLIER));

function derivedOf(a: MixedMetroSource) {
  return computeDerivedAreas({
    residentialFloorArea: a.residentialFloorArea,
    nonResidentialFloorArea: a.nonResidentialFloorArea,
    buildingFootprintArea: a.buildingFootprintArea,
    totalLandArea: a.totalLandArea,
    ...(a.residentialLandAreaOverride !== undefined ? { residentialLandAreaOverride: a.residentialLandAreaOverride } : {}),
    ...(a.commercialLandAreaOverride !== undefined ? { commercialLandAreaOverride: a.commercialLandAreaOverride } : {}),
    ...(a.residentialFootprintOverride !== undefined ? { residentialFootprintOverride: a.residentialFootprintOverride } : {}),
  });
}

/** 입력한 바닥면적(양수만 유효). */
const baseAreaOf = (a: Pick<MixedCommercialSiteSource, "commercialBuildingBaseArea">) =>
  a.commercialBuildingBaseArea !== undefined && a.commercialBuildingBaseArea > 0 ? a.commercialBuildingBaseArea : undefined;

/** 상가 몫 바닥면적 — 건물 전체 바닥면적 × 비주거 연면적 ÷ 연면적(「소득세법 시행령」 §168의11⑥1호). 엔진(`resolveMixedCommercialSite`)과 같은 식. */
export function allocatedCommercialBaseArea(a: MixedCommercialSiteSource, base: number): number {
  return round2((base * a.nonResidentialFloorArea) / (a.residentialFloorArea + a.nonResidentialFloorArea));
}

/**
 * 「지방세법 시행령」 §101①2호 나목 — 상가 건물 시가표준액(B)이 상가 부수토지 시가표준액(Lv = floor(양도시 개별공시지가 × 상가 부수토지 면적))의
 * 100분의 2에 **미달**하는가. 정수 비교 50 × B < Lv(정확히 2%는 미달이 아니다).
 * 비교 대상은 상가 부분끼리다(「지방세법」 §106②1호 — 1동의 «건축물»은 주거 외 부분 · 주택 부분은 개별주택가격(토지 포함)이라 건물분 시가표준액이 따로 없다).
 * 이 읽기를 직접 다룬 해석례는 없다(계획서 `mixed-use-commercial-site-2pct.plan.md` Q-1 — 확인 필요).
 * B가 없거나 개별공시지가가 양수가 아니면 `undefined`(판정할 수 없다 — 엔진 leaf는 B가 있는데 공시지가가 없으면 막는다).
 *
 * 연혁: 2010.5.31. 시행본(대통령령 제22178호, 부칙 제2조 — 2010.6.1. 현재 납세의무 성립분부터)부터 «100분의 2 · 바닥면적을 제외한 부속토지»다.
 * 그 전은 «100분의 3 · 부속토지 전부»(구 §131의2①2호 나목)였는데, 겸용 분리계산은 2022.1.1. 이후 양도만 받으므로(`isMixedUseSplitTransfer` —
 * `calcMixedUseTransferTax`가 거부) 판정 시점(양도일 이전 마지막 과세기준일)이 항상 2021.6.1. 이후라 구 규정 분기를 두지 않는다.
 * ⚠️ 그 게이트를 완화하면 여기에 연혁 분기가 필요하다.
 */
export interface MixedCommercialStdPriceTest {
  buildingStdPrice: number;
  landStdPrice: number;
  below: boolean;
}

export function judgeMixedCommercialStdPrice(
  a: Pick<MixedCommercialSiteSource, "commercialBuildingLocalStdPrice" | "transferStandardPrice">,
  commercialLandArea: number,
): MixedCommercialStdPriceTest | undefined {
  const b = a.commercialBuildingLocalStdPrice;
  const unit = a.transferStandardPrice?.landPricePerSqm;
  if (b === undefined || unit === undefined || !(unit > 0)) return undefined;
  const landStdPrice = multiplyByArea(unit, commercialLandArea);
  return { buildingStdPrice: b, landStdPrice, below: 50 * b < landStdPrice };
}

/** 초과 여부를 미리 볼 때 쓰는 가장 작은 배율 — 나목 미달이면 1(바닥면적까지만), 아니면 §101② 표의 최소(3배). */
function floorMultiplierOf(a: MixedCommercialSiteSource, commercialLand: number): number {
  return judgeMixedCommercialStdPrice(a, commercialLand)?.below ? 1 : MIN_MULTIPLIER;
}

/** 이 경로에서 상가 부수토지를 건축물 부속토지로 판정하는가 — 상가 부수토지가 있고 1구(주거 ≥ 50%)로 건물 전체를 주택으로 보는 경우가 아니다. */
export function mixedCommercialSiteJudged(a: MixedCommercialSiteSource): boolean {
  return derivedOf(a).commercialLandArea > 0 && !isNblWholeBuildingByUnit(a);
}

/**
 * 나목(100분의 2)이 판정을 가를 수 있는가 — 판정 경로 · 허가 미이행 아님 · 바닥면적 있음 · **상가 부수토지 > 상가 몫 바닥면적**
 * (바닥면적 이하이면 미달이어도 기준면적 안이라 결과가 같다). ⑤ 칸 노출·④ 전송·필수 판정이 이 술어를 쓴다(PR-A4b · 계획서 §4-4).
 */
export function mixedCommercialStdPriceMatters(a: MixedCommercialSiteSource): boolean {
  if (!mixedCommercialSiteJudged(a) || a.commercialUnapprovedBuilding === true) return false;
  const base = baseAreaOf(a);
  if (base === undefined) return false;
  return isAreaOver(derivedOf(a).commercialLandArea, allocatedCommercialBaseArea(a, base));
}

/** 판정에 상가 건물 시가표준액이 필요한데 없다(양수만 유효 — 0은 «적법한 0»이 아니다). */
export function isMixedCommercialStdPriceRequired(a: MixedCommercialSiteSource): boolean {
  return mixedCommercialStdPriceMatters(a) && !(a.commercialBuildingLocalStdPrice !== undefined && a.commercialBuildingLocalStdPrice > 0);
}

/** 판정에 바닥면적이 필요한데 없다 — 허가·사용승인 미이행이면 읽지 않는다. */
export function isMixedCommercialBaseAreaRequired(a: MixedCommercialSiteSource): boolean {
  return mixedCommercialSiteJudged(a) && a.commercialUnapprovedBuilding !== true && baseAreaOf(a) === undefined;
}

/**
 * 1동 해석에서 상가 부수토지가 «어느 용도지역이든 초과할 수 있는가» — 허가 미이행이면 전량, 바닥면적이 있으면 최소 배율(3배 · 나목 미달이면 1배)로 초과가 있는지.
 * 「건물의 구분」 질문이 세액에 닿는 조건의 한 항이다(`mixedBuildingUnitMatters`) — 1구면 상가 토지가 주택 부속토지로 흡수돼 결과가 갈린다.
 * 1구 여부와 무관하게 «1동 해석이라면»을 묻는다(그래서 `mixedCommercialSiteJudged`를 쓰지 않는다).
 */
export function mixedCommercialSiteExcessPossibleOnDong(a: MixedCommercialSiteSource): boolean {
  const commercialLand = derivedOf(a).commercialLandArea;
  if (!(commercialLand > 0)) return false;
  if (a.commercialUnapprovedBuilding === true) return true;
  const base = baseAreaOf(a);
  if (base === undefined) return false;
  return isAreaOver(commercialLand, areaTimes(allocatedCommercialBaseArea(a, base), floorMultiplierOf(a, commercialLand)));
}

/** 용도지역이 §101② 표에 대응하는가(미선택·세분 전 `residential`은 아니다). */
export const isMixedCommercialZoneResolved = (zone: string | undefined): boolean => !!zone && getZoneAreaMultiplier(zone) !== undefined;

/** 판정에 용도지역(세분)이 필요한데 없다 — 최소 배율로도 한도 안이면 읽지 않는다. */
export function isMixedCommercialZoneRequired(a: MixedCommercialSiteSource): boolean {
  if (!mixedCommercialSiteJudged(a) || a.commercialUnapprovedBuilding === true) return false;
  const base = baseAreaOf(a);
  if (base === undefined) return false; // 바닥면적이 먼저
  if (isMixedCommercialStdPriceRequired(a)) return false; // 시가표준액이 먼저(미달이면 용도지역을 읽지 않는다)
  const commercialLand = derivedOf(a).commercialLandArea;
  if (isAreaAtMost(commercialLand, areaTimes(allocatedCommercialBaseArea(a, base), MIN_MULTIPLIER))) return false;
  if (judgeMixedCommercialStdPrice(a, commercialLand)?.below) return false; // 나목 미달 — 배율을 읽지 않는다
  return !isMixedCommercialZoneResolved(a.zoneType as string | undefined);
}

/** 엔진 진입 가드 — ⑧·⑫가 먼저 막으므로 API 직접·내부 호출 방어용이다(미제공을 «판정 생략»으로 두고 계산하지 않는다 — 자동 안분 fallback 금지). */
export function assertMixedCommercialSiteInputs(a: MixedCommercialSiteSource): void {
  if (isMixedCommercialBaseAreaRequired(a)) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE);
  if (isMixedCommercialStdPriceRequired(a)) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE);
  if (isMixedCommercialZoneRequired(a)) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, MIXED_COMMERCIAL_ZONE_REQUIRED_MESSAGE);
}
