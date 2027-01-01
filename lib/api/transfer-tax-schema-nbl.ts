import { PASTURE_EXTRA_LIVESTOCK_MAX } from "@/lib/tax-engine/non-business-land/pasture-livestock";
import { z } from "zod";
import { NBL_PROPERTY_TAX_TYPE_VALUES, NBL_RELATED_BUSINESS_TYPE_VALUES } from "@/lib/tax-engine/non-business-land/nbl-enum-values";
import { NBL_STATE_HISTORY_MODE_VALUES } from "@/lib/tax-engine/non-business-land/nbl-enum-values";
import { NBL_AREA_WITHIN_LIMIT_VALUES } from "@/lib/tax-engine/non-business-land/nbl-enum-values";
import { NBL_DEMOLISHED_FACT_VALUES } from "@/lib/tax-engine/non-business-land/nbl-enum-values";
import { NBL_STATE_BUILDING_KIND_VALUES } from "@/lib/tax-engine/non-business-land/nbl-enum-values";
import { WHOLESALE_ITEM_VALUES } from "@/lib/tax-engine/non-business-land/revenue-wholesale-item";
import { PROPERTY_TAX_BASIS_VALUES } from "@/lib/tax-engine/non-business-land/property-tax-basis";
import { NBL_HOUSEHOLD_HOUSE_PERIODS_MAX, nblHouseholdHousePeriodsCapMessage } from "@/lib/calc/nbl-household-house-periods-cap";
import { refineNonBusinessLandRaw } from "./transfer-tax-schema-nbl-refines";

// ─── NBL 정밀판정 raw 페이로드 (⑫) — store nbl* 평면 1:1 ──────────
// 아키텍처 B: 클라이언트가 raw 평면을 전송 → route가 mapAssetToNblInput로 nested+Date 변환.
// 날짜는 z.string()(빈 문자열 허용) — route의 toOptionalDate/toDate가 변환(z.string().date()는 ""거부).

/** raw 기간 항목 (사업용/축산/별장 공용 — usageType·type·description 모두 optional 수용) */
const nblPeriodRawSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  usageType: z.string().optional(),
  type: z.string().optional(),
  description: z.string().optional(),
});

/** raw 유예기간 항목 (§168의14①·§83의5①) — 종료일은 엔진이 사유별 법정기간으로 자동산정 */
const nblGracePeriodRawSchema = z.object({
  reasonCode: z.string(),
  anchorDate: z.string().optional(),
  endDate: z.string().optional(),
  secondaryDate: z.string().optional(),
  secondaryEndDate: z.string().optional(),
  description: z.string().optional(),
});

/** §168의11⑤ 연접 다필지 raw 항목 (전부 z.string() — route의 parseRawNumber/toOptionalDate가 변환). superRefine 금지: off 상태 stale 항목 거부 방지(검증은 validate ⑧에서 nblOtherUseParcels 게이트). */
const nblOtherParcelRawSchema = z.object({
  id: z.string(),
  landArea: z.string(),
  acquisitionDate: z.string(),
  hasBuilding: z.boolean(),
  buildingFootprintArea: z.string().optional(),
});

/** raw 목장 추가 축종 행 */
const nblPastureLivestockRawSchema = z.object({
  id: z.string().optional(),
  livestockType: z.string(),
  livestockCount: z.string(),
  hasFacility: z.boolean().optional(),
  hasGrassland: z.boolean().optional(),
  hasFodder: z.boolean().optional(),
});

/** raw 거주이력 항목 */
const nblResidenceHistoryRawSchema = z.object({
  sigunguCode: z.string().optional(),
  sigunguName: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  hasResidentRegistration: z.boolean(),
  // 거주지 좌표 (직선거리 30km 재촌 판정, §153③3호) — 주소검색 파생. string→number는 form-mapper.
  lat: z.string().optional(),
  lng: z.string().optional(),
  // 거주지 법정동코드(10자리, PNU 앞 10자리) — 인천 재편 옛 구 판정(제물포구↔검단구). 빠지면 침묵 strip.
  bjdongCode: z.string().optional(),
});

/**
 * NBL-STATE-HISTORY-E2 — 기타토지 소유기간 중 건축물 사건 raw 행. 종류·날짜는 `z.string()` — 검증은 `changed`일 때만 ⑫ refine(공용 leaf `stateEventSequenceIssue`)이 한다
 * (질문 답이 `unchanged`·`unknown`·`""`일 때 남은 stale 행이 400을 만들지 않게). 철거 직전 재산세 구분은 enum(`""` = 모름 허용) — 빠지면 중첩 칸이 **침묵 strip**돼 모름과 구분되지 않는다(Q-3). E3-1b: 근거·면적한도 칸도 같다.
 */
const nblStateEventRawSchema = z.object({
  kind: z.string(),
  date: z.string(),
  propertyTaxTypeBefore: z.enum(NBL_PROPERTY_TAX_TYPE_VALUES).or(z.literal("")).optional(),
  // E3-1b — 나대지 구간을 닫는 행(신축 · 나대지 위 구분 변경)의 근거·공지상태 면적한도. 빠지면 중첩 칸이 **침묵 strip**돼 선언이 엔진에 닿지 않는다(TS 미감지 — route 관통 anchor가 고정).
  propertyTaxBasisBefore: z.enum(PROPERTY_TAX_BASIS_VALUES).or(z.literal("")).optional(),
  areaWithinLimitBefore: z.enum(NBL_AREA_WITHIN_LIMIT_VALUES).or(z.literal("")).optional(),
  // E3-⑤ E3f-2 — 나대지 구간 근거 «철거ㆍ멸실»의 사실 칸 4개(철거 행 뒤 나대지 구간 — 허가·건축 외 용도·빈집정비 3지선다 + 종전 바닥면적 문자열). 빠지면 중첩 칸이 **침묵 strip**돼 한시 창이 «모름»으로 접힌다(TS 미감지 — route 관통 anchor가 고정).
  demolishedPermitBefore: z.enum(NBL_DEMOLISHED_FACT_VALUES).or(z.literal("")).optional(),
  demolishedOtherUseBefore: z.enum(NBL_DEMOLISHED_FACT_VALUES).or(z.literal("")).optional(),
  demolishedVacantHouseBefore: z.enum(NBL_DEMOLISHED_FACT_VALUES).or(z.literal("")).optional(),
  demolishedFloorAreaBefore: z.string().optional(),
  // E3-⑤ E3f-3 — 영 §103의2 2호 단서 하위 칸 4개(공용 사용·유료 3지선다 + 개시·종료일 문자열 — 행 날짜와 같은 규약). 건축 외 용도 «예» ∧ 빈집정비 «예»일 때만 열린다(`demolishedPublicUseAsked` — ⑫′가 같은 술어로 필수 검사).
  // 빠지면 중첩 칸이 **침묵 strip**돼 단서 주장이 엔진에 닿지 않고 종전 «건축 외 용도 예 접힘»으로 돌아간다(TS 미감지 — route 관통 anchor가 고정).
  demolishedPublicUseBefore: z.enum(NBL_DEMOLISHED_FACT_VALUES).or(z.literal("")).optional(),
  demolishedPublicUsePaidBefore: z.enum(NBL_DEMOLISHED_FACT_VALUES).or(z.literal("")).optional(),
  demolishedPublicUseFromBefore: z.string().optional(),
  demolishedPublicUseToBefore: z.string().optional(),
  // E3-③ — 주택 구간을 닫는 철거 행의 «철거 직전 주택 정착면적(㎡)» — 숫자 문자열(빈칸·비수치·0·음수는 ⑧이 막고, 직접 API는 400 없이 엔진이 «모름»으로 접는다 — Q-10 (가) · D-16). 빠지면 중첩 칸이 **침묵 strip**돼 철거 전 주택 구간이 전부 접힌다(TS 미감지 — route 관통 anchor가 고정).
  houseFootprintBefore: z.string().optional(),
  // E3-③ B — 기타토지 철거 행의 «철거된 건축물 종류»(`"house"` = 주택 · `""`·미전송 = 주택 아닌 건축물 — 종전 철거 행과 바이트 동일). 빠지면 중첩 칸이 **침묵 strip**돼 주택 구간이 종전 «재산세 구분 사슬»로 읽힌다(TS 미감지 — route 관통 anchor가 고정).
  buildingKindBefore: z.enum(NBL_STATE_BUILDING_KIND_VALUES).or(z.literal("")).optional(),
});

/**
 * NBL-STATE-HISTORY-E3-④ — 13호(무주택 1세대 1필지 나지)의 세대 주택 소유 기간 raw 행. 날짜는 `z.string()` — 구조 검증(⑧ HH-3과 같은 leaf `householdHousePeriodIssue`)은 ⑫′ refine이 13호일 때만 한다
 * (13호가 아닌 자산에 남은 stale 행이 400을 만들지 않게). 종료일 빈칸 = 양도일까지. 빠지면 칸이 **침묵 strip**돼 엔진에 닿지 않는다(TS 미감지 — route 관통 anchor가 고정).
 */
const nblHouseholdHousePeriodRawSchema = z.object({
  startDate: z.string(),
  endDate: z.string().optional(),
});

/**
 * NBL-STATE-HISTORY-E3-② — 업종 영위 기간의 양도연도 T−2 이전 과세기간 행(연도·수입금액·토지가액 — 전부 문자열, 빈 금액 = 모름). 검증은 「영위 기간」 토글이 켜졌을 때만 ⑫ refine(공용 leaf `revenueHistoryInputIssue`)이 한다.
 * 빠지면 칸이 **침묵 strip**돼 엔진에 닿지 않는다(TS 미감지 — route 관통 anchor가 고정). 연도 키는 `year`다(`taxYear`가 아니다).
 */
const nblRevenueYearRowRawSchema = z.object({
  year: z.string(),
  revenue: z.string().optional(),
  landValue: z.string().optional(),
});

/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) 필지 행 — 전부 문자열(빈 칸 = 미입력). 검증은 `nblRevenuePerParcel`이 켜졌을 때만 ⑫ refine(공용 leaf `revenueParcelsInputIssue`)이 한다.
 * 빠지면 필지 칸이 **침묵 strip**돼 엔진에 닿지 않고 현행(합산 1개) 판정으로 남는다(TS 미감지 — route 관통 anchor가 고정).
 */
const nblRevenueParcelRawSchema = z.object({
  id: z.string(),
  landArea: z.string().optional(),
  currentRevenue: z.string().optional(),
  currentLandValue: z.string().optional(),
  priorRevenue: z.string().optional(),
  priorLandValue: z.string().optional(),
});

/** 별표6 2호다 — 업종별 (연면적, 기준공장면적률). 값은 UI 문자열 그대로, 파싱은 form-mapper. */
const nblFactorySegmentRawSchema = z.object({
  id: z.string(),
  floorArea: z.string(),
  ratePercent: z.string(),
  industryLabel: z.string().optional(),
});

/** NBL 지목 — UI 노출 6값. 무조건 사업용 의제(§168의14③) 성립 시 빌더가 지목 "" 로 전송 → "" 허용 */
export const NBL_UI_LAND_TYPE_VALUES = [
  "farmland", "forest", "pasture", "housing_site", "villa_land", "other_land",
] as const;

/**
 * refine 이전의 객체 스키마 — `.partial()`·`.extend()`는 refine이 붙은 스키마에 쓸 수 없다(zod 4). 키 목록·부분 파싱이 필요한 곳(테스트)은 이것을 쓴다.
 * 운반 스키마는 아래 `nonBusinessLandRawSchema`(⑧ 거울 refine 포함)다.
 */
export const nonBusinessLandRawBaseSchema = z.object({
  // 필수 (빌더 가드: nblUseDetailedJudgment && acquisitionArea && acquisitionDate,
  //  + 지목·용도지역은 무조건 의제 미성립 시 필수 — 의제 성립 시 "" 허용)
  nblUseDetailedJudgment: z.boolean(),
  nblLandType: z.enum(NBL_UI_LAND_TYPE_VALUES).or(z.literal("")),
  nblZoneType: z.string(),
  acquisitionArea: z.string(),
  acquisitionDate: z.string(),
  transferDate: z.string(),
  // 공익수용 단일 소스 (서버 isExpr·고시일 fallback) — z.object strip 방지
  transferCause: z.enum(["general", "public_expropriation"]).optional(),
  expropriationNoticeDate: z.string().optional(),
  // ⑫ §164⑨ 1호 환산 min[] 특례 3후보 — **컴패니언 자산 지원**(계획 Q5).
  // 누락 시 z.object가 조용히 strip → `buildCompanionEngineInputs`가 undefined를 실어 특례 미발동.
  // 게이트는 엔진이 판정(적격 자산·환산·수용·2009.02.04·후보>0).
  standardPricePerSqmAtTransfer: z.number().int().nonnegative().optional(),
  transferArea: z.number().nonnegative().optional(),
  compensationPerSqm: z.number().int().nonnegative().optional(),
  compensationBasisStdPrice: z.number().int().nonnegative().optional(),
  // ⑫ §164⑨2호 공매·경락 특례 — 컴패니언 지원(P4, 1호와 대칭). 누락 시 침묵 strip.
  isAuctionTransfer: z.boolean().optional(),
  auctionPrice: z.number().int().nonnegative().optional(),
  // ⑫ §164⑨1호 주택 총액 트랙 — 컴패니언 지원(P5). 누락 시 침묵 strip.
  housingCompensationTotal: z.number().int().nonnegative().optional(),
  housingCompensationBasisTotal: z.number().int().nonnegative().optional(),
  // §168의14③3호나목 취득일 소급 — 상속=피상속인 취득일 / 이월과세=증여자 취득일 (strip 방지)
  acquisitionCause: z.string().optional(),
  decedentAcquisitionDate: z.string().optional(),
  donorAcquisitionDate: z.string().optional(),
  // 상속인이 아닌 수유자(유증·사인증여) — 상속 특례 미적용 (strip 방지)
  nonHeirBequest: z.boolean().optional(),
  // 공통
  nblDeemedTransferReason: z.string().optional(),
  nblDeemedTransferDate: z.string().optional(),
  nblUrbanIncorporationDate: z.string().optional(),
  nblIsMetropolitanArea: z.string().optional(),
  nblLandDivision: z.string().optional(),
  nblIsDevelopmentRestrictionZone: z.boolean().optional(),
  /**
   * 공유 지분 [0..1] — **사용자 입력이 아니라 파생값**이다(2026-09-04).
   * ④ `buildNonBusinessLandRaw`가 자산-수준 「공유 지분율」(%)에서 계산해 싣는다.
   * NBL 전용 입력칸은 폐지됐으므로 이 키를 다시 폼 필드로 만들지 말 것 — 단위가 갈린다.
   */
  nblOwnershipRatio: z.string().optional(),
  nblFarmerResidenceDistance: z.string().optional(),
  nblLandSigunguCode: z.string().optional(),
  nblLandSigunguName: z.string().optional(),
  // 토지 법정동코드(10자리, PNU 앞 10자리) — 인천 재편 옛 구 판정. 빠지면 침묵 strip.
  nblLandBjdongCode: z.string().optional(),
  // 농지 좌표 (직선거리 30km 재촌 판정 기준점) — 양도 물건 주소검색 파생. string→number는 form-mapper.
  nblLandLat: z.string().optional(),
  nblLandLng: z.string().optional(),
  // 농지
  nblFarmingSelf: z.boolean().optional(),
  // 조특령 §66⑭ 결격 과세기간 — 쉼표·공백 구분 연도 목록 (E2-09)
  nblDisqualifiedTaxPeriods: z.string().optional(),
  nblFarmlandIsWeekendFarm: z.boolean().optional(),
  nblFarmlandIsConversionApproved: z.boolean().optional(),
  nblFarmlandIsFarmDevZone: z.boolean().optional(),
  nblFarmlandIsMarginalFarm: z.boolean().optional(),
  nblFarmlandIsReclaimedLand: z.boolean().optional(),
  nblFarmlandIsPublicProjectUse: z.boolean().optional(),
  nblFarmlandIsSickElderlyRental: z.boolean().optional(),
  // 임야
  nblForestHasPlan: z.boolean().optional(),
  nblForestIsPublicInterest: z.boolean().optional(),
  nblForestIsProtected: z.boolean().optional(),
  nblForestIsSuccessor: z.boolean().optional(),
  nblForestInheritedWithin3Years: z.boolean().optional(),
  nblForestInheritanceDate: z.string().optional(),
  // 목장
  nblPastureIsLivestockOperator: z.boolean().optional(),
  nblPastureLivestockType: z.string().optional(),
  nblPastureHasFacility: z.boolean().optional(),
  nblPastureHasGrassland: z.boolean().optional(),
  nblPastureHasFodder: z.boolean().optional(),
  nblPastureLivestockCount: z.string().optional(),
  /** 둘째 축종부터 · 두수 산정 불가 — 누락 시 침묵 strip → 기준면적이 첫 축종만으로 계산된다(⑫⑬⑭ TS 미감지). */
  nblPastureExtraLivestock: z.array(nblPastureLivestockRawSchema).max(PASTURE_EXTRA_LIVESTOCK_MAX).optional(),
  nblPastureCountUnavailable: z.boolean().optional(),
  nblPastureLivestockPeriods: z.array(nblPeriodRawSchema).optional(),
  nblPastureInheritanceDate: z.string().optional(),
  nblPastureIsSpecialOrgUse: z.boolean().optional(),
  // 주택부속
  nblHousingFootprint: z.string().optional(),
  // 별장
  nblVillaUsePeriods: z.array(nblPeriodRawSchema).optional(),
  nblVillaIsEupMyeon: z.boolean().optional(),
  nblVillaIsRuralHousing: z.boolean().optional(),
  nblVillaBuildingFloorArea: z.string().optional(),
  nblVillaAttachedLandArea: z.string().optional(),
  nblVillaCombinedStdValue: z.string().optional(),
  nblVillaIsInRestrictedArea: z.boolean().optional(),
  nblVillaIsAfter20150101: z.boolean().optional(),
  /** NBL2611-Q-12 — 「별장으로 사용한 기간 없음」 명시 확인(사용기간 0행일 때 ⑧·⑫가 요구) */
  nblVillaNoUseConfirmed: z.boolean().optional(),
  // 기타토지
  // NBL2611-V6-D — 자유 문자열이던 분류·호를 엔진 union과 같은 목록으로(미지원 값이 `!== "comprehensive"`로 사업용 쪽에 읽히던 침묵 과소 차단). ""는 비선택(⑧이 막는다).
  nblOtherPropertyTaxType: z.enum(NBL_PROPERTY_TAX_TYPE_VALUES).or(z.literal("")).optional(),
  // NBL2611-V1-A (Q-1) — 재산세 분류 «근거». 미선택("")을 막지 않는다(엔진이 종합합산 + 확인 필요로 접는다). 철거ㆍ멸실 근거의 바닥면적은 ⑫ refine이 요구한다.
  nblOtherPropertyTaxBasis: z.enum(PROPERTY_TAX_BASIS_VALUES).or(z.literal("")).optional(),
  nblOtherDemolishedFloorArea: z.string().optional(),
  /** NBL-STATE-HISTORY-E3-⑤ E3f-1b — 꼬리 근거 «철거ㆍ멸실»의 철거ㆍ멸실일(이력 철거 행이 날짜를 대지 않을 때만 쓰인다 — ⑫′·⑭가 같은 술어로 읽는다). 침묵 strip 금지: route 관통 anchor가 고정한다. */
  nblOtherDemolishedOn: z.string().optional(),
  nblOtherBuildingValue: z.string().optional(),
  nblOtherLandValue: z.string().optional(),
  nblOtherIsRelatedToResidence: z.boolean().optional(),
  nblOtherHasBuilding: z.boolean().optional(),
  /** 「지방세법 시행령」 §101① 단서 — 누락 시 침묵 strip → 별도합산이 그대로 인정된다(⑫⑬⑭ TS 미감지). */
  nblOtherUnapprovedBuilding: z.boolean().optional(),
  // NBL-STATE-HISTORY-E2 — 소유기간 중 건축물 신축·멸실 이력. 누락 시 침묵 strip → 엔진에 이력이 도달하지 않는다(⑫⑬⑭ TS 미감지). `""`·미전송 = 현행(⑧만 질문 필수 — 통합 Q-5).
  nblOtherStateHistoryMode: z.enum(NBL_STATE_HISTORY_MODE_VALUES).optional(),
  nblOtherStateEvents: z.array(nblStateEventRawSchema).optional(),
  // NBL-STATE-HISTORY-E3-④ — 13호 세대 주택 소유 기간. 누락 시 침묵 strip → 엔진에 행이 도달하지 않는다(⑫⑬⑭ TS 미감지). 없음·빈 배열 = 현행(Q-4 (가)). 상한 = 단일 소스(⑤·⑧·⑫).
  nblOtherHouseholdHousePeriods: z.array(nblHouseholdHousePeriodRawSchema).max(NBL_HOUSEHOLD_HOUSE_PERIODS_MAX, nblHouseholdHousePeriodsCapMessage()).optional(),
  nblOtherBuildingFloorArea: z.string().optional(),
  // §168의11⑥ 복합용도 건축물 부속토지 안분 (B)
  nblOtherMixedUseMode: z.string().optional(),
  nblOtherMixedUseSpecificFloorArea: z.string().optional(),
  nblOtherMixedUseTotalFloorArea: z.string().optional(),
  nblOtherMixedUseSpecificFootprint: z.string().optional(),
  nblOtherMixedUseTotalFootprint: z.string().optional(),
  // §168의11⑤ 연접 다필지 (C·D)
  nblOtherUseParcels: z.boolean().optional(),
  nblOtherParcels: z.array(nblOtherParcelRawSchema).optional(),
  // §168의11① 호별 면적기준 (갭 3a)
  nblOtherRelatedBusinessType: z.enum(NBL_RELATED_BUSINESS_TYPE_VALUES).or(z.literal("")).optional(),
  nblOtherStandardAreaLimit: z.string().optional(),
  nblOtherMaxAnnualArea: z.string().optional(),
  nblOtherYouthCapacity: z.string().optional(),
  nblOtherMinGarageArea: z.string().optional(),
  nblOtherSportsFacilityType: z.string().optional(),
  nblOtherReserveUnitSize: z.string().optional(),
  nblOtherReserveFacilities: z.array(z.string()).optional(),
  // F2 Phase B — 체육시설 유형(별표3/4/5)·종업원 체육시설(별표5)
  nblOtherSportsCategory: z.string().optional(),
  nblOtherEmployeeCount: z.string().optional(),
  nblOtherEmployeeFacilityKinds: z.array(z.string()).optional(),
  // F2 Phase B(B-3) — 6호 휴양 §83의4⑫ 3요소
  nblOtherResortOutdoorArea: z.string().optional(),
  nblOtherResortParkingStdArea: z.string().optional(),
  /** NBL2611-V9-DM09 — 실제 부설주차장용 토지 면적(㎡). 누락 시 strip되어 엔진이 상한 자체를 면적으로 읽는다 */
  nblOtherResortParkingActualArea: z.string().optional(),
  nblOtherResortBuildingArea: z.string().optional(),
  // F2 Phase B(B-2) — 선수가산·실내미설치·종목합산
  nblOtherSportsPlayerCount: z.string().optional(),
  nblOtherIndoorNotInstalled: z.boolean().optional(),
  nblOtherSportsExtraEvents: z.array(z.string()).optional(),
  nblOtherIndoorFloorArea: z.string().optional(),
  // F2 Phase B(B-3) — 6호 휴양 건축물 바닥면적(§101② 배율 자동)
  nblOtherResortBuildingFloorArea: z.string().optional(),
  /** NBL2611-V7-S — 3호 조성 완료일. 누락 시 strip되어 엔진이 던진다(⑫ refine이 먼저 400) */
  nblOtherPrivateInvestCompletionDate: z.string().optional(),
  // ⑫ 공장용 건축물 부속토지 기준면적 (「지방세법 시행령」 §102①1호 별표6 / §101①1호)
  //
  // ⚠️ 누락 시 z.object가 조용히 strip → 엔진에 factory가 도달하지 않아 **한도 판정 자체가
  // 사라진다**(초과분 중과 미발동). 필드명은 반드시 `nbl` prefix — `buildNonBusinessLandRaw`가
  // prefix-pick(`k.startsWith("nbl")`)으로 운반하기 때문이다.
  //
  // 면적은 전부 **1구의 공장 전체값**이다(양도 대상 필지 면적이 아님 — 조심 2023지0373).
  // 용도지역은 별도 필드를 두지 않고 자산의 `nblZoneType`을 쓴다(단일 소스).
  nblFactoryEnabled: z.boolean().optional(),
  /** "eup_myeon_or_complex"(읍·면·산단·공업지역) | "urban_other"(그 밖) — 한도 산식을 가른다 */
  nblFactoryLocationCategory: z.string().optional(),
  /** 공장 전체 부속토지 면적(㎡) */
  nblFactoryTotalLandArea: z.string().optional(),
  /** 별표6 경로 — 업종별 연면적·기준공장면적률(2호다 다업종 합산) */
  nblFactorySegments: z.array(nblFactorySegmentRawSchema).optional(),
  /** 별표6 3호가1) 「산집법」 §20① 공장 신설 제한지역 — 10%·3,000㎡ 한도 vs 20% */
  nblFactoryIsRestrictedZone: z.boolean().optional(),
  /** 별표6 3호나~바 추가 인정면적 합계(㎡) */
  nblFactoryAdditionalRecognizedArea: z.string().optional(),
  // 별표6 3호바 종업원용 체육시설 — 표(비고 2-나·다·라)와 10% 상한을 엔진이 산출한다 (E4-06)
  nblFactorySportsEmployeeCount: z.string().optional(),
  nblFactorySportsEntityType: z.enum(["corporation", "individual"]).or(z.literal("")).optional(),
  nblFactorySportsPlaygroundArea: z.string().optional(),
  nblFactorySportsCourtArea: z.string().optional(),
  nblFactorySportsIndoorFloorArea: z.string().optional(),
  /** §101①1호 경로 — 공장용 건축물 **바닥면적**(㎡). 연면적과 다른 값이다 */
  nblFactoryFootprintArea: z.string().optional(),
  /** §102①1호 단서·§101① 단서 — 허가·사용승인 미이행 */
  nblFactoryIsUnregistered: z.boolean().optional(),
  // §168의11② 수입금액비율 (기타토지 특정 업종)
  nblRevenueBusinessType: z.string().optional(),
  nblRevenueCurrentRevenue: z.string().optional(),
  nblRevenueCurrentLandValue: z.string().optional(),
  nblRevenuePriorRevenue: z.string().optional(),
  nblRevenuePriorLandValue: z.string().optional(),
  // §168의11③3호 연환산 — 당해 사업개시일·직전 영위일수
  nblRevenueCurrentBusinessStartDate: z.string().optional(),
  nblRevenuePriorBusinessDays: z.string().optional(),
  // §168의11③1호 간주임대료 — 전세금·보증금·임대일수
  nblRevenueCurrentDeposit: z.string().optional(),
  nblRevenueCurrentRentDays: z.string().optional(),
  nblRevenuePriorDeposit: z.string().optional(),
  nblRevenuePriorRentDays: z.string().optional(),
  // §168의11③2호 공통수입 안분
  nblRevenueCommonApportion: z.boolean().optional(),
  nblRevenueCommonRevenue: z.string().optional(),
  nblRevenueOtherLandValue: z.string().optional(),
  nblRevenuePriorCommonRevenue: z.string().optional(),
  nblRevenuePriorOtherLandValue: z.string().optional(),
  // NBL-STATE-HISTORY-E3-② — 업종 영위 기간(개시·폐업) · 과세기간별 수입금액. 개시일은 위 `nblRevenueCurrentBusinessStartDate`(단일 소스)를 쓴다. 누락 시 침묵 strip → 엔진에 도달하지 않아 현행 판정으로 남는다(⑫⑭ TS 미감지).
  // 토글 OFF·미전송 = 현행(키 부재 — 바이트 동일). 토글 ON이어야 폐업일·연도 행이 판정에 쓰인다.
  nblRevenuePeriodOn: z.boolean().optional(),
  /** 폐업일 = 영업을 하지 않게 된 첫날(휴업·폐업·이전). 비면 양도일 현재도 영위. */
  nblRevenueBusinessEndDate: z.string().optional(),
  /** 양도연도 T−2 이전 과세기간 행. T·T−1은 위 당해·직전 칸이 말한다. */
  nblRevenueYearRows: z.array(nblRevenueYearRowRawSchema).optional(),
  // 수입금액비율 필지별 계산(영 §168의11② 후단) — 토글 OFF·미전송 = 현행(키 부재 — 바이트 동일). 켜고 필지가 2건 이상이어야 판정에 쓰인다. 업종 영위 기간(`nblRevenuePeriodOn`)과 함께 쓰면 400.
  nblRevenuePerParcel: z.boolean().optional(),
  nblRevenueParcels: z.array(nblRevenueParcelRawSchema).optional(),
  // NBL2611-V7-S · Q-6 (다) — 12호 도소매업 품목(규칙 §83조의4⑭)·시장 운영 여부
  nblRevenueWholesaleItem: z.enum(WHOLESALE_ITEM_VALUES).or(z.literal("")).optional(),
  nblRevenueWholesaleInMarket: z.boolean().optional(),
  // 무조건 의제 (§168의14③)
  nblExemptInheritBefore2007: z.boolean().optional(),
  nblExemptInheritDate: z.string().optional(),
  nblExemptLongOwned20y: z.boolean().optional(),
  nblExemptAncestor8YearFarming: z.boolean().optional(),
  nblExemptPublicExpropriation: z.boolean().optional(),
  nblExemptPublicNoticeDate: z.string().optional(),
  nblExemptFactoryAdjacent: z.boolean().optional(),
  nblExemptJongjoongOwned: z.boolean().optional(),
  nblExemptJongjoongAcqDate: z.string().optional(),
  nblExemptUrbanFarmlandJongjoong: z.boolean().optional(),
  nblExemptInong: z.boolean().optional(),
  nblExemptInongDate: z.string().optional(),
  // §83의5① 단서 — 부동산매매업 매매용부동산(1·2호 배제)
  nblBusinessIsRealEstateDealer: z.boolean().optional(),
  // 배열
  nblBusinessUsePeriods: z.array(nblPeriodRawSchema).optional(),
  // §168의8③7호 「해당기간」 — 키가 없으면 z.object가 침묵 strip해 엔진에 닿지 않는다(⑫)
  nblFarmlandSickRentalPeriods: z.array(nblPeriodRawSchema).optional(),
  nblResidenceHistories: z.array(nblResidenceHistoryRawSchema).optional(),
  nblGracePeriods: z.array(nblGracePeriodRawSchema).optional(),
});

/** ⑫ 운반 스키마 = 객체 스키마 + ⑧ 거울 refine(NBL2611-B1) */
export const nonBusinessLandRawSchema = nonBusinessLandRawBaseSchema.superRefine(refineNonBusinessLandRaw);
