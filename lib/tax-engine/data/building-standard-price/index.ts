/**
 * 건물 기준시가 계산기 — 정적 데이터 barrel
 *
 * 출처: 국세청 「건물 기준시가 계산방법」 고시 + 부록 지수표(첨부 PDF). 법령 조문 아님.
 * 각 파일 상단 주석에 PDF 출처·실측 일자·모호 셀 표기.
 *
 * 전사 현황(2026-06-10):
 *   ✅ D1 new-building-base-price / D2 structure-index / D4 location-index /
 *      D5 residual-rate / D6 acq-base-rate / D7 special-adjustment-rate / D8 structure-group-map
 *   ✅ D9 mech-parking-formula (2001~2026 전 연도 확정. 2001~2013=5백만·20년, 2013~14 단가상승, 2015~26=6백만, 2016~ 30년)
 *   ◑ D3 usage-index (시대별 스킴 레지스트리: 2001~2026 전사 완료 — 번호 체계 연도군별 상이. 미확정 셀: 2008 #20~24·2003·2004 #30 원본 결함)
 */

// D1 신축가격기준액
export {
  NEW_BUILDING_BASE_PRICE,
  NEW_BUILDING_BASE_PRICE_MIN_YEAR,
  NEW_BUILDING_BASE_PRICE_MAX_YEAR,
  resolveNewBuildingBasePrice,
} from "./new-building-base-price";

// D2 구조지수
export {
  STRUCTURE_INDEX_MIN_YEAR,
  STRUCTURE_INDEX_MAX_YEAR,
  resolveStructureIndex,
  listStructureOptions,
} from "./structure-index";

// D4 위치지수
export {
  LOCATION_INDEX_MIN_YEAR,
  LOCATION_INDEX_MAX_YEAR,
  hasLocationIndexYear,
  resolveLocationIndex,
  describeLocationBucket,
} from "./location-index";

// D5 잔가율
export {
  RESIDUAL_RATE_MIN,
  RESIDUAL_RATE_DURABLE_YEARS,
  durableYearsToResidualGroup,
  durableForGroup,
  residualMinByDurable,
  residualStepForGroup,
  calcResidualRate,
  calcResidualRateByDurable,
  remodelYearError,
  builtYearOrderError,
} from "./residual-rate";

// D7 조정율
export {
  ADJUSTMENT_RATE_BASE,
  ROOF_MATERIAL_RATE,
  MAX_FLOORS_RATE,
  GROSS_AREA_RATE,
  INTELLIGENT_BUILDING_RATE,
  HOUSE_TYPE_RATE,
  COMMERCIAL_FLOOR_RATE,
  ANCILLARY_RATE,
  COMMERCIAL_WITH_ANCILLARY_RATE,
  REMODEL_COUNT_RATE,
  WALLESS_RATE,
  STRUCTURAL_SAFETY_RATE,
  ADJUSTMENT_FEATURE_LABEL,
  resolveMaxFloorsRate,
  resolveMaxFloorsNo,
  resolveGrossAreaRate,
  resolveGrossAreaNo,
  resolveWallessRate,
  resolveWallessNo,
  normalUseRatioError,
  resolveAdjustmentRateByNo,
  BUILDING_WIDE_FEATURE_KEYS,
  PART_FEATURE_KEYS,
  pickFeatures,
} from "./special-adjustment-rate";

// D3 용도지수
export {
  USAGE_LABELS,
  USAGE_LABELS_59,
  USAGE_INDEX_MIN_YEAR,
  USAGE_INDEX_MAX_YEAR,
  hasUsageIndexYear,
  resolveUsageIndex,
  resolveUsageLabel,
  findUsageNoByLabel,
  isResidentialUsage,
  isApartmentUsage,
  listUsageOptions,
} from "./usage-index";

// D3b 용도번호 연도 간 대응(취득전기 용도 해석) — 고시 대조 결과
export {
  PRIOR_USAGE_LINKS,
  getPriorUsageLink,
  resolveDeterminatePriorUsageNo,
  getPriorUsageChoice,
  type PriorUsageChoice,
  type PriorUsageLink,
  type PriorUsageRelation,
} from "./usage-prior-year-links";

// D6 산정기준율
export { ACQ_BASE_RATE, ACQ_BASE_RATE_MAX_ACQ_YEAR, resolveAcqBaseRate } from "./acq-base-rate";

// D8 구조그룹맵
export {
  STRUCTURE_META,
  resolveResidualGroup,
  resolveResidualGroup2001,
  resolveResidualGroupEraB,
  resolveResidualGroupForYear,
  resolveAcqBaseGroup,
} from "./structure-group-map";
export type { StructureMeta } from "./structure-group-map";

// D9 기계식주차 산식
export {
  MECH_PARKING_FORMULA,
  resolveMechParkingFormula,
} from "./mech-parking-formula";
export type { MechParkingFormula } from "./mech-parking-formula";
