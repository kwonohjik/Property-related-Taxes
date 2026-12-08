/**
 * 보유 중 **수평 증축**으로 건물 정착면적이 늘어 새로 부수토지 한도(정착면적 × 배율)에 들어온 토지 — 면적·보유요건 leaf.
 *
 * ## 근거 (계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md` §2)
 *
 * 건물은 증축 전후 보유기간을 통산하지만(국세청 재일01254-1013 · 재일01254-1934), 늘어난 부수토지는 증축된 주택의 보유기간 요건을
 * 채워야 1세대1주택 비과세다 — 단독주택은 «종전주택의 정착면적에 배율을 적용한 면적 이내의 토지»만 비과세(재일46014-165),
 * 겸용주택은 «그 부수토지에 대하여는 증축된 주택의 보유기간이 3년 이상 경과하여야»(재일46014-1298 · 재일46014-2028). 모두 3년 요건 시절
 * 회신이라 연수는 양도일 연혁 leaf(`resolveOneHouseMinHoldingYears` — 현행 2년, 2012-06-29 전 양도 3년)로 읽는다.
 *
 * 늘어난 면적 = min(토지, 증축 후 정착면적 × 배율) − min(토지, 증축 전 정착면적 × 배율). 배율은 양도일 배율 하나다(V-2 — G-2와 같다).
 * 그 몫의 양도차익은 한도 내 토지 양도차익 × 늘어난 면적 ÷ 한도 내 토지 면적(Q-2 a — 같은 필지 안 면적 구분).
 */
import { appurtenantLandMultiplier, type AppurtenantLandZone } from "./appurtenant-land-rate";
import { areaTimes, minArea, subtractAreas, toAreaMicro } from "./area-limit";
import { round2 } from "./area-utils";
import { resolveOneHouseMinHoldingYears } from "./data/one-house-holding-residence-era";
import { calculateHoldingPeriod, safeMultiplyThenDivide } from "./tax-utils";

/** 「소득세법 시행령」 제154조 제1항 보유요건의 현행 연수 — 연혁은 `resolveOneHouseMinHoldingYears`. */
const ONE_HOUSE_HOLDING_YEARS = 2;

export interface HouseExtensionLandArea {
  /** 증축으로 한도 안에 새로 들어온 토지 면적(㎡) */
  addedArea: number;
  /** 증축 후 한도 내 토지 면적(㎡) = min(토지, 현재 정착면적 × 배율) */
  withinLimitArea: number;
}

/** 늘어난 한도 내 면적 — 입력이 모자라거나 늘어난 면적이 없으면 `null`. */
export function houseExtensionAddedLandArea(p: {
  zone: AppurtenantLandZone | undefined;
  landAreaM2: number;
  footprintM2: number;
  preExtensionFootprintM2: number;
  transferDate: Date;
}): HouseExtensionLandArea | null {
  if (p.zone === undefined || !(p.landAreaM2 > 0) || !(p.footprintM2 > 0) || !(p.preExtensionFootprintM2 > 0)) return null;
  const m = appurtenantLandMultiplier(p.zone, p.transferDate);
  const withinLimitArea = minArea(p.landAreaM2, areaTimes(p.footprintM2, m));
  const beforeArea = minArea(p.landAreaM2, areaTimes(p.preExtensionFootprintM2, m));
  const addedArea = subtractAreas(withinLimitArea, beforeArea);
  if (!(addedArea > 0)) return null;
  return { addedArea, withinLimitArea };
}

/** 늘어난 토지의 보유기간(기산일 ~ 양도일, 초일 산입)이 양도일 연혁 보유요건에 못 미치는가. */
export function houseExtensionLandHeldTooShort(startDate: Date, transferDate: Date): boolean {
  const held = calculateHoldingPeriod(startDate, transferDate);
  return held.years * 12 + held.months < resolveOneHouseMinHoldingYears(transferDate, ONE_HOUSE_HOLDING_YEARS) * 12;
}

/** 한도 내 토지 양도차익 중 늘어난 면적의 몫 — 면적은 마이크로㎡ 정수로 나눈다(부동소수 비율 곱 금지). 원 미만 절사. */
export function houseExtensionLandGain(withinLimitLandGain: number, area: HouseExtensionLandArea): number {
  return safeMultiplyThenDivide(withinLimitLandGain, toAreaMicro(area.addedArea), toAreaMicro(area.withinLimitArea));
}

/**
 * 같은 날 취득 주택의 토지·건물 분리 경로(`housingExcessSplitApplies`)를 증축 때문에 열어야 하는 면적 — 늘어난 면적이 있고 **증축일부터** 보유요건에
 * 못 미칠 때만 그 면적, 아니면 0. 엔진 어댑터와 화면(④⑤⑧)이 같은 함수를 읽는다. 토지 보유 시작일·수용 단서는 보지 않는 상위집합이다 — 단서가 덮으면
 * 분리만 하고 제외는 하지 않는다(`resolveHouseExtensionLandExclusion`).
 */
export function houseExtensionSplitAreaM2(p: {
  zone: AppurtenantLandZone | undefined;
  landAreaM2: number;
  footprintM2: number;
  extension: { extensionDate: Date; preExtensionFootprintArea: number } | undefined;
  transferDate: Date | undefined;
}): number {
  if (!p.extension || !p.transferDate) return 0;
  const area = houseExtensionAddedLandArea({
    zone: p.zone,
    landAreaM2: p.landAreaM2,
    footprintM2: p.footprintM2,
    preExtensionFootprintM2: p.extension.preExtensionFootprintArea,
    transferDate: p.transferDate,
  });
  if (!area || !houseExtensionLandHeldTooShort(p.extension.extensionDate, p.transferDate)) return 0;
  return area.addedArea;
}

/**
 * 겸용주택(「소득세법 시행령」 제154조 제3항·제4항) 주택 부분 증축 — 늘어난 한도 내 주택부수토지(2단계 · 계획서 §11 Q-10 a · Q-11 a).
 *
 * 겸용주택의 주택부수토지는 토지 × 주택 연면적 ÷ 전체 연면적이라 **층만 올린 증축**으로도 늘어난다. 국세청 재일46014-2028(1996.9.5.)은
 * 증축분 보유요건 미달이면 «그 증축으로 인하여 증가된 주택부수토지»를 비과세에서 빼라고 회신했고, 질의서의 기존 주택분 산식은
 * 토지 × **증축 전 주택 연면적 ÷ 현재 전체 연면적**이다(157㎡ × 118.68 ÷ 303.60 = 61.37㎡). 증축으로 주택 연면적이 주택 외보다 커져
 * 건물 전부가 주택이 됐으면(재일46014-1298) 현재 한도 내 토지 전부에서 증축 전 주택부수토지를 뺀 몫이 늘어난 토지다(Q-11 a).
 *
 * · 현재 한도 내 = 본문(건물 전부 주택)이면 min(토지, 정착면적 × 배율), 단서면 min(주택부수토지, 주택 정착면적 × 배율) — 엔진 `excessResult`와 같은 면적.
 * · 증축 전 한도 내 = 증축 전에도 주택 연면적이 더 컸고 지금 본문이면 min(토지, 증축 전 정착면적 × 배율)(1단계 단독주택과 같은 축),
 *   아니면 min(토지 × 증축 전 주택 연면적 ÷ 현재 전체 연면적(2028 산식 — 주택부수토지 수동 지정이 있으면 그 값 × 증축 전 ÷ 현재 주택 연면적),
 *   증축 전 정착면적 × 증축 전 주택 연면적 비율 × 배율).
 *   주택 외 연면적은 증축으로 바뀌지 않았다고 본다(회신 사안 모두 주택 부분 증축).
 */
export function mixedUseExtensionAddedLandArea(p: {
  totalLandArea: number;
  buildingFootprintArea: number;
  residentialFloorArea: number;
  nonResidentialFloorArea: number;
  /** 현재(양도일) 주택부수토지·주택 정착면적 — 엔진 `computeDerivedAreas` 값(수동 지정 반영) */
  residentialLandArea: number;
  residentialFootprintArea: number;
  /** 주택부수토지 수동 지정 — 있으면 기존 주택분은 그 값 × 증축 전 ÷ 현재 주택 연면적, 없으면 토지 × 증축 전 주택 연면적 ÷ 현재 전체 연면적 */
  residentialLandAreaOverride?: number;
  preExtensionResidentialFloorArea: number;
  preExtensionFootprintArea: number;
  multiplier: number;
  /** 지금 건물 전부를 주택으로 보는가(§154③ 본문 — 엔진 `wholeBuildingDeemedHouse`) */
  wholeBuildingDeemedHouse: boolean;
}): HouseExtensionLandArea | null {
  const res = p.residentialFloorArea;
  const preRes = p.preExtensionResidentialFloorArea;
  const nonRes = p.nonResidentialFloorArea;
  if (!(res > 0) || !(preRes > 0) || !(preRes < res) || !(p.preExtensionFootprintArea > 0)) return null;
  const m = p.multiplier;
  const withinLimitArea = p.wholeBuildingDeemedHouse
    ? minArea(p.totalLandArea, areaTimes(p.buildingFootprintArea, m))
    : minArea(p.residentialLandArea, areaTimes(p.residentialFootprintArea, m));
  const beforeArea =
    p.wholeBuildingDeemedHouse && preRes > nonRes
      ? minArea(p.totalLandArea, areaTimes(p.preExtensionFootprintArea, m))
      : minArea(
          p.residentialLandAreaOverride !== undefined
            ? round2((p.residentialLandAreaOverride * preRes) / res)
            : round2((p.totalLandArea * preRes) / (res + nonRes)),
          areaTimes(round2((p.preExtensionFootprintArea * preRes) / (preRes + nonRes)), m),
        );
  const addedArea = subtractAreas(withinLimitArea, beforeArea);
  if (!(addedArea > 0)) return null;
  return { addedArea, withinLimitArea };
}

/**
 * 겸용주택 증축 증가분 고지(2단계) — 뗀 면적·몫과, 해석례가 다루지 않은 축(거주요건·세율·장기보유특별공제 기산 · 전부 주택 전환 사안의 범위)을
 * 종전대로 계산했다는 사실. 세액 불변 문구.
 */
export function mixedUseExtensionLandNotice(p: {
  area: HouseExtensionLandArea;
  housingGain: number;
  commercialGain: number | undefined;
}): string {
  const total = p.housingGain + (p.commercialGain ?? 0);
  return (
    `주택 부분 증축으로 늘어난 주택부수토지 ${p.area.addedArea.toFixed(2)}㎡(한도 내 ${p.area.withinLimitArea.toFixed(2)}㎡ 중)는 증축일부터 ` +
    "「소득세법 시행령」 제154조 제1항 보유요건에 못 미쳐 1세대1주택 비과세에서 제외하고 그 몫의 양도차익 " +
    `${total.toLocaleString("ko-KR")}원을 고가주택 안분 없이 과세했습니다(국세청 재일46014-2028 · 재일46014-1298). 증축 전 주택분 토지는 ` +
    "토지 면적에 증축 전 주택 연면적이 현재 전체 연면적에서 차지하는 비율을 곱해 셉니다(재일46014-2028 질의 산식)" +
    (p.commercialGain !== undefined
      ? " — 증축으로 건물 전부가 주택이 된 경우 늘어난 몫만 뺐습니다(재일46014-1298은 범위를 적지 않음)"
      : "") +
    ". 그 토지분에 조정대상지역 거주요건을 따로 거는지, 세율·장기보유특별공제 보유기간을 증축일부터 세는지는 해석례를 확인하지 못해 종전대로 계산했습니다 — 확인 필요"
  );
}
