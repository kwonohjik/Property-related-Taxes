/**
 * 검증 오류 → 입력칸 이동 E2E 케이스 — **Phase 4 (nbl)**. 규약은 `validation-field-jump-cases.ts` 헤더와 같다.
 * 케이스 이름은 **「nbl: 」 접두**로 시작한다(E2E `-g` 선택용).
 *
 * 대상: `lib/calc/transfer-tax-validate-nbl.ts`(비사업용 토지 정밀판정) · `-nbl-other.ts`(기타토지 §168의11).
 * 한 메시지 = 한 케이스. 행·유예 배열처럼 키가 동적인 메시지(`nblBusinessUsePeriods.0.startDate` 등)는
 * 정적 게이트(`transfer-validation-field-anchor-coverage`)가 읽지 못하므로 이 케이스가 유일한 안전망이다.
 */
import { withPrimary, type FieldJumpCase } from "./validation-field-jump-cases";

const A = 0;

/** 0~3단계를 통과하는 농지 정밀판정(지목 농지·농림지역·자경 ON) — probe 실측 */
const nbl = (patch: Record<string, unknown> = {}) => () =>
  withPrimary({
    assetKind: "land",
    landNature: "farmland",
    acquisitionArea: "1000",
    transferArea: "1000",
    // 상세 입력 섹션의 렌더 게이트는 `isNonBusinessLand && nblUseDetailedJudgment` 둘 다다(`AssetSectionExtras`).
    // 토글을 끄면 `nblUseDetailedJudgment`도 함께 꺼지므로(SpecialSituationSection) 두 플래그는 같이 켠다.
    isNonBusinessLand: true,
    nblUseDetailedJudgment: true,
    nblLandType: "farmland",
    nblZoneType: "agriculture_forest",
    nblFarmingSelf: true,
    ...patch,
  });

/** 도시지역 농지 — 소재지가 「시」라 읍·면 구분이 판정을 가른다(안성시) */
const urbanFarm = (patch: Record<string, unknown> = {}) =>
  nbl({ nblZoneType: "general_residential", nblLandSigunguCode: "41550", nblLandSigunguName: "안성시", ...patch });

/** 기타토지 — 재산세 과세 분류를 골라 두고 건축물 이력 질문에 «바뀐 적 없음»을 답한 상태(NBL-STATE-HISTORY-U1: 질문 미선택은 ⑧ #1이 먼저 막는다 — 화면 순서상 맨 위) */
const other = (patch: Record<string, unknown> = {}) =>
  nbl({ nblLandType: "other_land", nblOtherPropertyTaxType: "separate", nblOtherStateHistoryMode: "unchanged", ...patch });

/** 기타토지 13호(무주택 1세대 1필지 나지) — 꼬리 나지(건축물 없음)라 엔진이 세대 주택 소유 기간 행을 읽는다(E3-④). 질문은 `patch`로 답한다(기본 미선택). */
const ho13 = (patch: Record<string, unknown> = {}) =>
  other({ nblOtherRelatedBusinessType: "vacant_lot_1household", nblOtherPropertyTaxType: "comprehensive", nblOtherHasBuilding: false, ...patch });

/** 양도일 2024-06-03 — 철거 후 한시 근거의 «면적 범위 문언» 시행본(양도일 직전 과세기준일 ≥ 2024.6.1.). 종전 바닥면적·용도지역 요구가 이때부터다(E3-⑤ E3f-1b) */
const AFTER_2024_06 = { transferDate: "2024-06-03", filingDate: "2024-08-31" } as const;

/** 건축물 이력 사건 행 */
const ev = (kind: "" | "building_built" | "building_removed" | "tax_type_changed", date: string) => ({ kind, date, propertyTaxTypeBefore: "" });

/** 주택부수토지 — **양도일 현재 배율 이내**(정착 200㎡ × 수도권 밖 5배 = 허용 1,000㎡ ≥ 토지 1,000㎡ — 엔진이 이력을 읽는다. 배율 초과면 ⑧ H9가 건너뛴다 — UI Low 3). 수도권·정착면적을 채우고 «소유기간 중 주택 신축·멸실 이력» 질문에 «바뀐 적 없음»을 답한 상태(E3-③ A: 질문 미선택은 ⑧ H1이 정착면적 규칙 **뒤**에서 막는다) */
const house = (patch: Record<string, unknown> = {}) =>
  nbl({ nblLandType: "housing_site", nblZoneType: "general_residential", nblIsMetropolitanArea: "no", nblHousingFootprint: "200", nblOtherStateHistoryMode: "unchanged", ...patch });

/** 주택 이력 사건 행 — 철거 행은 «철거 직전 주택 정착면적»을 `houseFootprintBefore`에 둔다(`footprint` 생략 = 키 없음) */
const hev = (kind: "" | "building_built" | "building_removed" | "tax_type_changed", date: string, footprint?: string) =>
  ({ kind, date, propertyTaxTypeBefore: "", ...(footprint === undefined ? {} : { houseFootprintBefore: footprint }) });

/** 기타토지 철거 행 — «철거된 건축물 종류 = 주택» + 철거 직전 정착면적(`footprint` 생략 = 키 없음) */
const bev = (date: string, footprint?: string) =>
  ({ kind: "building_removed" as const, date, propertyTaxTypeBefore: "", buildingKindBefore: "house" as const, ...(footprint === undefined ? {} : { houseFootprintBefore: footprint }) });

/**
 * 나대지 구간 근거 «철거ㆍ멸실» 시료(E3-⑤ E3f-2) — 건물(2016-01-01) → 철거 `removedOn`(별도합산 · `house`면 주택 + 정착면적 400㎡) → 신축 `closeOn`(닫는 행: 별도합산 + 근거 «철거ㆍ멸실» + `facts`).
 * 양도일 현재 건축물(바닥면적 250㎡ × 일반주거 4배 = 1,000㎡ = 토지 면적 → 이내 — 엔진이 이력을 읽는다) + 별도합산. 수도권 밖 일반주거.
 */
const BARE_DEMOLISHED_ROW = (o: { removedOn: string; closeOn: string; house?: boolean; facts?: Record<string, unknown> }) => ({
  nblZoneType: "general_residential",
  nblIsMetropolitanArea: "no",
  nblOtherHasBuilding: true,
  nblOtherBuildingFloorArea: "250",
  nblOtherStateHistoryMode: "changed",
  nblOtherStateEvents: [
    { kind: "building_built", date: "2016-01-01", propertyTaxTypeBefore: "" },
    { kind: "building_removed", date: o.removedOn, propertyTaxTypeBefore: o.house ? "" : "separate", ...(o.house ? { buildingKindBefore: "house", houseFootprintBefore: "400" } : {}) },
    { kind: "building_built", date: o.closeOn, propertyTaxTypeBefore: "separate", propertyTaxBasisBefore: "demolished", ...(o.facts ?? {}) },
  ],
});

/** E3f-3 — 건축 외 용도 «예» ∧ 빈집정비 «예»(단서 하위 칸이 열리는 시료) + 하위 칸 일부. */
const PUBLIC_USE_FACTS = (rest: Record<string, unknown>) => ({ demolishedPermitBefore: "yes", demolishedOtherUseBefore: "yes", demolishedVacantHouseBefore: "yes", ...rest });

/** 기타토지 + 수입금액비율 업종 선택 */
const revenue = (patch: Record<string, unknown> = {}) =>
  other({ nblRevenueBusinessType: "parking_operation", nblRevenueCurrentRevenue: "10000000", nblRevenueCurrentLandValue: "100000000", ...patch });

/** 기타토지 + 수입금액비율 업종 + 「영위 기간」 토글 ON (NBL-STATE-HISTORY-E3-②) */
const period = (patch: Record<string, unknown> = {}) => revenue({ nblRevenuePeriodOn: true, ...patch });

/** 기타토지 + 수입금액비율 «필지별 계산»(영 §168의11② 후단) ON — 행 키는 id다(`nblRevenueParcels.{id}.{칸}`). 기본 2필지 600㎡ + 400㎡ = 자산 면적 1,000㎡. */
const parcelRow = (id: string, patch: Record<string, string> = {}) => ({ id, landArea: "500", currentRevenue: "6000000", currentLandValue: "100000000", priorRevenue: "", priorLandValue: "", ...patch });
const perParcel = (rows: Array<ReturnType<typeof parcelRow>>, patch: Record<string, unknown> = {}) =>
  revenue({ nblRevenuePerParcel: true, nblRevenueParcels: rows, ...patch });

/** 기타토지 + 공장 부수토지 — 읍·면/산업단지 경로 */
const factory = (patch: Record<string, unknown> = {}) =>
  other({ nblFactoryEnabled: true, nblFactoryLocationCategory: "eup_myeon_or_complex", nblFactoryTotalLandArea: "5000", ...patch });

const seg = (patch: Record<string, unknown> = {}) => ({ id: "seg-1", industryLabel: "", floorArea: "1000", ratePercent: "40", ...patch });
const emptyRow = { startDate: "", endDate: "", usageType: "자경" };

export const NBL_FIELD_JUMP_CASES: FieldJumpCase[] = [
  // ── transfer-tax-validate-nbl.ts ──────────────────────────────────────────
  { name: "nbl: 지목", field: "nblLandType", step: 0, assetIndex: A, message: /^자산: 비사업용 토지 정밀판정을 선택했습니다\. 지목을/, form: nbl({ nblLandType: "" }) },
  { name: "nbl: 용도지역", field: "nblZoneType", step: 0, assetIndex: A, message: /^자산: 비사업용 토지 정밀판정 — 용도지역을/, form: nbl({ nblZoneType: "" }) },
  { name: "nbl: 토지 면적", field: "acquisitionArea", step: 0, assetIndex: A, message: /^자산: 비사업용 토지 판정을 위해 토지 면적/, form: nbl({ acquisitionArea: "" }) },
  { name: "nbl: 결격 과세기간 형식", field: "nblDisqualifiedTaxPeriods", step: 0, assetIndex: A, message: /^자산: 결격 과세기간\(조특령 §66⑭\)은 4자리 연도를/, form: nbl({ nblDisqualifiedTaxPeriods: "abc" }) },
  { name: "nbl: 결격 과세기간 범위", field: "nblDisqualifiedTaxPeriods", step: 0, assetIndex: A, message: /^자산: 결격 과세기간\(조특령 §66⑭\)은 취득연도\(2015\)부터/, form: nbl({ nblDisqualifiedTaxPeriods: "1990" }) },
  {
    name: "nbl: 수도권 여부", field: "nblIsMetropolitanArea", step: 0, assetIndex: A, message: /^자산: 주택부수토지 도시지역 주·상·공은 수도권 여부/,
    form: nbl({ nblLandType: "housing_site", nblZoneType: "general_residential", nblIsMetropolitanArea: "", nblHousingFootprint: "100" }),
  },
  {
    name: "nbl: 정착면적 (주택부수토지)", field: "nblHousingFootprint", step: 0, assetIndex: A, message: /^자산: 주택부수토지 — 주택 정착면적/,
    form: nbl({ nblLandType: "housing_site", nblZoneType: "general_residential", nblIsMetropolitanArea: "yes", nblHousingFootprint: "" }),
  },
  {
    name: "nbl: 정착면적 (별장 부속토지)", field: "nblHousingFootprint", step: 0, assetIndex: A, message: /^자산: 별장 부속토지 — 주택 정착면적/,
    form: nbl({ nblLandType: "villa_land", nblZoneType: "general_residential", nblIsMetropolitanArea: "yes", nblHousingFootprint: "" }),
  },
  { name: "nbl: 소재지 행정구역 단위", field: "nblLandDivision", step: 0, assetIndex: A, message: /^자산: 도시지역 농지 — 소재지 행정구역 단위/, form: urbanFarm({ nblLandDivision: "" }) },
  { name: "nbl: 도시지역 편입일", field: "nblUrbanIncorporationDate", step: 0, assetIndex: A, message: /^자산: 도시지역 농지 — 도시지역 편입일을/, form: urbanFarm({ nblLandDivision: "dong", nblUrbanIncorporationDate: "" }) },
  { name: "nbl: 양도일 의제일", field: "nblDeemedTransferDate", step: 0, assetIndex: A, message: /^자산: 양도일 의제 사유를 선택했습니다/, form: nbl({ nblDeemedTransferReason: "auction", nblDeemedTransferDate: "" }) },

  // 기타토지 소유기간 중 건축물 이력(NBL-STATE-HISTORY-U1) — 행 단위 키(`nblOtherStateEvents.i.date`)는 동적이라 이 케이스가 유일한 안전망이다.
  { name: "nbl: 건축물 이력 질문 미선택", field: "nblOtherStateHistoryMode", step: 0, assetIndex: A, message: /^자산: 기타토지 — 소유기간 중 이 토지 위 건축물이 새로 생기거나 없어진 적이 있는지 선택하세요/, form: other({ nblOtherStateHistoryMode: "" }) },
  { name: "nbl: 건축물 이력 사건 0행", field: "nblOtherStateEvents", step: 0, assetIndex: A, message: /^자산: 기타토지 — 소유기간 중 건축물이 새로 생기거나 없어진 적이 있다고 답했으나 사건이 없습니다/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [] }) },
  { name: "nbl: 건축물 사건 종류 미선택", field: "nblOtherStateEvents.0.kind", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 1번째 행 — 종류/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("", "2020-01-01")] }) },
  { name: "nbl: 건축물 사건일 빈 칸", field: "nblOtherStateEvents.0.date", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 1번째 행 — 날짜를 입력하세요/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("building_removed", "")] }) },
  { name: "nbl: 건축물 사건일 역순", field: "nblOtherStateEvents.1.date", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 2번째 행 — 사건일\(2018-01-01\)이 앞 사건\(2019-01-01\)보다 빠릅니다/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("building_built", "2019-01-01"), ev("building_removed", "2018-01-01")] }) },
  { name: "nbl: 건축물 사건일 소유 시작 전", field: "nblOtherStateEvents.0.date", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 1번째 행 — 사건일\(2010-01-01\)이 소유 시작 전입니다/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("building_removed", "2010-01-01")] }) },
  { name: "nbl: 건축물 사건일 양도일 이후", field: "nblOtherStateEvents.0.date", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 1번째 행 — 사건일\(2099-01-01\)이 양도일\(.+\) 당일 또는 그 이후입니다/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("building_removed", "2099-01-01")] }) },
  { name: "nbl: 건축물 사건 같은 종류 연속", field: "nblOtherStateEvents.1.kind", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 2번째 행 — 앞 사건이 이미 「건축물 있음」입니다/, form: other({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("building_built", "2018-01-01"), ev("building_built", "2019-01-01")] }) },

  // E3-① 재산세 과세 구분 변경 사건 — 접두는 종류별(건축물 행 접두는 불변). E3-1b: 건축물 없는 구간의 변경 차단 규칙이 삭제돼 «같은 날»이 «date» 칸으로 점프하는 대표 케이스로 바꿨다.
  { name: "nbl: 재산세 구분 변경 사건 같은 날", field: "nblOtherStateEvents.1.date", step: 0, assetIndex: A, message: /^자산: 기타토지 — 재산세 과세 구분 변경 사건 2번째 행 — 사건일\(2020-01-01\)이 앞 사건과 같은 날입니다/, form: other({ nblOtherHasBuilding: true, nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("building_built", "2020-01-01"), ev("tax_type_changed", "2020-01-01")] }) },
  { name: "nbl: 재산세 구분 변경 사건일 빈 칸", field: "nblOtherStateEvents.0.date", step: 0, assetIndex: A, message: /^자산: 기타토지 — 재산세 과세 구분 변경 사건 1번째 행 — 날짜를 입력하세요/, form: other({ nblOtherHasBuilding: true, nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("tax_type_changed", "")] }) },

  // 주택부수토지 소유기간 중 주택 신축·멸실 이력(E3-③ A) — 질문(H1) · 행 종류(H3·H4·H5) · 철거 행 정착면적(H9, 행 키가 동적이라 이 케이스가 유일한 안전망).
  { name: "nbl: 주택 이력 질문 미선택", field: "nblOtherStateHistoryMode", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 소유기간 중 이 토지 위 주택이 새로 지어지거나 없어진 적이 있는지 선택하세요/, form: house({ nblOtherStateHistoryMode: "" }) },
  { name: "nbl: 주택 이력 사건 0행", field: "nblOtherStateEvents", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 소유기간 중 주택이 새로 생기거나 없어진 적이 있다고 답했으나 사건이 없습니다/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [] }) },
  { name: "nbl: 주택 사건 종류 미선택", field: "nblOtherStateEvents.0.kind", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 주택 사건 1번째 행 — 종류/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [hev("", "2020-01-01")] }) },
  { name: "nbl: 주택 사건 재산세 구분 변경 금지", field: "nblOtherStateEvents.0.kind", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 재산세 과세 구분 변경 사건 1번째 행 — 주택부수토지 카드는/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [hev("tax_type_changed", "2019-01-01"), hev("building_built", "2020-01-01")] }) },
  { name: "nbl: 주택 마지막 사건 철거", field: "nblOtherStateEvents.1.kind", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 주택 사건 2번째 행 — 마지막 주택 사건이 「멸실·철거·붕괴」입니다/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [hev("building_built", "2019-01-01"), hev("building_removed", "2020-01-01", "100")] }) },
  { name: "nbl: 주택 철거 행 정착면적 빈칸", field: "nblOtherStateEvents.0.houseFootprintBefore", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 주택 사건 1번째 행 — 철거 직전 주택 정착면적\(㎡\)을 입력하세요/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [hev("building_removed", "2018-01-01", ""), hev("building_built", "2020-01-01")] }) },
  { name: "nbl: 주택 철거 행 정착면적 0", field: "nblOtherStateEvents.0.houseFootprintBefore", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 주택 사건 1번째 행 — 철거 직전 주택 정착면적\(0㎡\)은 0보다 커야 합니다/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [hev("building_removed", "2018-01-01", "0"), hev("building_built", "2020-01-01")] }) },
  { name: "nbl: 주택 철거 행 정착면적 > 토지 면적", field: "nblOtherStateEvents.1.houseFootprintBefore", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 — 주택 사건 2번째 행 — 철거 직전 주택 정착면적\(2000㎡\)이 토지 면적\(1000㎡\)보다 큽니다/, form: house({ nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [hev("building_built", "2016-01-01"), hev("building_removed", "2018-01-01", "2000"), hev("building_built", "2020-01-01")] }) },

  // 기타토지 철거 행 «철거된 건축물 = 주택»(E3-③ B) — 정착면적(H9, 사건 주체 «건축물») · 수도권(H10) · 구조(H11).
  { name: "nbl: 기타토지 주택 철거 행 정착면적 빈칸", field: "nblOtherStateEvents.0.houseFootprintBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 1번째 행 — 철거 직전 주택 정착면적\(㎡\)을 입력하세요/, form: other({ nblZoneType: "general_residential", nblIsMetropolitanArea: "no", nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [bev("2018-01-01", "")] }) },
  { name: "nbl: 기타토지 주택 철거 행 정착면적 > 토지 면적", field: "nblOtherStateEvents.0.houseFootprintBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 1번째 행 — 철거 직전 주택 정착면적\(2000㎡\)이 토지 면적\(1000㎡\)보다 큽니다/, form: other({ nblZoneType: "general_residential", nblIsMetropolitanArea: "no", nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [bev("2018-01-01", "2000")] }) },
  { name: "nbl: 기타토지 주택 철거 — 수도권 여부", field: "nblIsMetropolitanArea", step: 0, assetIndex: A, message: /^자산: 기타토지 — 철거된 건축물을 「주택」으로 선택했습니다/, form: other({ nblZoneType: "general_residential", nblIsMetropolitanArea: "", nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [bev("2018-01-01", "200")] }) },
  { name: "nbl: 기타토지 주택 구간 안 재산세 구분 변경", field: "nblOtherStateEvents.1.kind", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 사건 2번째 행 — 철거된 건축물을 「주택」으로 선택했지만/, form: other({ nblZoneType: "general_residential", nblIsMetropolitanArea: "no", nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [ev("tax_type_changed", "2017-01-01"), bev("2018-01-01", "200")] }) },

  // 13호(무주택 1세대 1필지 나지) × 세대 주택 소유 기간(E3-④) — 질문(HH-1) · «있습니다» 행 0건(HH-2) · 행 결함(HH-3, 행 키가 동적이라 이 케이스가 유일한 안전망). 꼬리 나지라 엔진이 행을 읽는 상태다.
  { name: "nbl: 13호 세대 주택 소유 질문 미선택", field: "nblOtherHouseholdHouseStatus", step: 0, assetIndex: A, message: /^자산: 기타토지 무주택1세대 1필지 나지\(13호\) — 이 토지를 소유한 기간 중 세대가 주택을 소유한 적이 있는지 선택하세요/, form: ho13() },
  { name: "nbl: 13호 세대 주택 소유 «있습니다» 행 0건", field: "nblOtherHouseholdHousePeriods", step: 0, assetIndex: A, message: /^자산: 기타토지 무주택1세대 1필지 나지\(13호\) — 세대가 주택을 소유한 적이 «있습니다»를 선택했습니다/, form: ho13({ nblOtherHouseholdHouseStatus: "owned" }) },
  { name: "nbl: 13호 세대 주택 소유 시작일 빈 칸", field: "nblOtherHouseholdHousePeriods.0.startDate", step: 0, assetIndex: A, message: /^자산: 기타토지 무주택1세대 1필지 나지\(13호\) — 세대 주택 소유 기간 1번째 행 — 주택을 소유하게 된 첫날/, form: ho13({ nblOtherHouseholdHouseStatus: "owned", nblOtherHouseholdHousePeriods: [{ startDate: "", endDate: "" }] }) },
  { name: "nbl: 13호 세대 주택 소유 종료일 역순", field: "nblOtherHouseholdHousePeriods.1.endDate", step: 0, assetIndex: A, message: /^자산: 기타토지 무주택1세대 1필지 나지\(13호\) — 세대 주택 소유 기간 2번째 행 — 종료일\(2019-01-01\)이 시작일\(2020-01-01\)보다 빠릅니다/, form: ho13({ nblOtherHouseholdHouseStatus: "owned", nblOtherHouseholdHousePeriods: [{ startDate: "2016-01-01", endDate: "2017-01-01" }, { startDate: "2020-01-01", endDate: "2019-01-01" }] }) },

  // 수입금액비율(§168의11②)
  { name: "nbl: 수입금액", field: "nblRevenueCurrentRevenue", step: 0, assetIndex: A, message: /^자산: 수입금액비율 업종 선택 시 당해 과세기간 수입금액/, form: revenue({ nblRevenueCurrentRevenue: "" }) },
  { name: "nbl: 당해 토지가액", field: "nblRevenueCurrentLandValue", step: 0, assetIndex: A, message: /^자산: 수입금액비율 업종 선택 시 당해 토지가액/, form: revenue({ nblRevenueCurrentLandValue: "" }) },
  { name: "nbl: 공통수입금액", field: "nblRevenueCommonRevenue", step: 0, assetIndex: A, message: /^자산: 공통수입 안분 시 당해 공통수입금액/, form: revenue({ nblRevenueCommonApportion: true }) },
  {
    name: "nbl: 그 밖의 토지가액", field: "nblRevenueOtherLandValue", step: 0, assetIndex: A, message: /^자산: 공통수입 안분 시 당해 '그 밖의 토지가액'/,
    form: revenue({ nblRevenueCommonApportion: true, nblRevenueCommonRevenue: "5000000" }),
  },
  {
    name: "nbl: 직전 공통쌍 — 그 밖의 토지가액이 빔", field: "nblRevenuePriorOtherLandValue", step: 0, assetIndex: A, message: /^자산: 직전 공통수입 안분은 공통수입금액과/,
    form: revenue({ nblRevenueCommonApportion: true, nblRevenueCommonRevenue: "5000000", nblRevenueOtherLandValue: "50000000", nblRevenuePriorCommonRevenue: "3000000" }),
  },
  {
    name: "nbl: 직전 공통쌍 — 공통수입금액이 빔", field: "nblRevenuePriorCommonRevenue", step: 0, assetIndex: A, message: /^자산: 직전 공통수입 안분은 공통수입금액과/,
    form: revenue({ nblRevenueCommonApportion: true, nblRevenueCommonRevenue: "5000000", nblRevenueOtherLandValue: "50000000", nblRevenuePriorOtherLandValue: "30000000" }),
  },

  // 업종 영위 기간(NBL-STATE-HISTORY-E3-②) — 폐업일·개시일 하한·연도 행(키가 연도: `nblRevenueYearRows.{year}.…`). 취득 2015-03-01 · 양도 2024-03-01 → 표가 받는 연도 2015~2022.
  { name: "nbl: 영위 기간 폐업일이 양도일 이후", field: "nblRevenueBusinessEndDate", step: 0, assetIndex: A, message: /^자산: 기타토지 영위 기간 — 폐업일\(2024-03-01\)이 양도일\(2024-03-01\) 당일 또는 그 이후/, form: period({ nblRevenueBusinessEndDate: "2024-03-01" }) },
  { name: "nbl: 영위 기간 폐업일이 개시일 이전", field: "nblRevenueBusinessEndDate", step: 0, assetIndex: A, message: /^자산: 기타토지 영위 기간 — 폐업일\(2018-01-01\)이 사업 개시일\(2019-01-01\) 당일 또는 그 이전/, form: period({ nblRevenueCurrentBusinessStartDate: "2019-01-01", nblRevenueBusinessEndDate: "2018-01-01" }) },
  { name: "nbl: 영위 기간 개시일이 취득일 이전", field: "nblRevenueCurrentBusinessStartDate", step: 0, assetIndex: A, message: /^자산: 기타토지 영위 기간 — 사업 개시일\(2010-01-01\)이 취득일\(2015-03-01\)보다 앞섭니다/, form: period({ nblRevenueCurrentBusinessStartDate: "2010-01-01" }) },
  { name: "nbl: 영위 기간 연도 행 수입금액 형식", field: "nblRevenueYearRows.2020.revenue", step: 0, assetIndex: A, message: /^자산: 기타토지 영위 기간 — 과세기간별 수입금액 1번째 행 — 수입금액\(abc\)을/, form: period({ nblRevenueYearRows: [{ year: "2020", revenue: "abc", landValue: "100000000" }] }) },
  { name: "nbl: 영위 기간 연도 행 토지가액 형식", field: "nblRevenueYearRows.2021.landValue", step: 0, assetIndex: A, message: /^자산: 기타토지 영위 기간 — 과세기간별 수입금액 1번째 행 — 토지가액\(x1\)을/, form: period({ nblRevenueYearRows: [{ year: "2021", revenue: "1000000", landValue: "x1" }] }) },
  { name: "nbl: 영위 기간 — 양도연도에 영위(폐업이 양도연도 안)면 당해 수입금액은 필수", field: "nblRevenueCurrentRevenue", step: 0, assetIndex: A, message: /^자산: 수입금액비율 업종 선택 시 당해 과세기간 수입금액/, form: period({ nblRevenueBusinessEndDate: "2024-02-01", nblRevenueCurrentRevenue: "" }) },

  // 행 단위(기간·이력) — 키가 동적(`배열.i.startDate`)
  { name: "nbl: 자경기간 시작일", field: "nblBusinessUsePeriods.0.startDate", step: 0, assetIndex: A, message: /^자산: 사업용 사용기간\(자경 등\) 1번째 행 — 시작일/, form: nbl({ nblBusinessUsePeriods: [{ ...emptyRow }] }) },
  { name: "nbl: 자경기간 종료일", field: "nblBusinessUsePeriods.0.endDate", step: 0, assetIndex: A, message: /^자산: 사업용 사용기간\(자경 등\) 1번째 행 — 종료일/, form: nbl({ nblBusinessUsePeriods: [{ ...emptyRow, startDate: "2016-01-01" }] }) },
  // §168의8③7호 부득이한 사유 임대 기간 — 토글 ON ∧ 농지에서만 칸이 있다(⑤ 렌더·⑧·⑫·④ 같은 게이트)
  { name: "nbl: 부득이한 사유 임대 — 기간 0행", field: "nblFarmlandSickRentalPeriods", step: 0, assetIndex: A, message: /^자산: 부득이한 사유로 자경할 수 없어 임대\(의제자경\)를 선택했습니다\. 자경하지 못하고 임대한 기간/, form: nbl({ nblFarmlandIsSickElderlyRental: true, nblFarmlandSickRentalPeriods: [] }) },
  { name: "nbl: 부득이한 사유 임대 — 시작일", field: "nblFarmlandSickRentalPeriods.0.startDate", step: 0, assetIndex: A, message: /^자산: 부득이한 사유 임대 기간\(시작일은 사유 발생일\) 1번째 행 — 시작일/, form: nbl({ nblFarmlandIsSickElderlyRental: true, nblFarmlandSickRentalPeriods: [{ startDate: "", endDate: "" }] }) },
  { name: "nbl: 부득이한 사유 임대 — 종료일", field: "nblFarmlandSickRentalPeriods.0.endDate", step: 0, assetIndex: A, message: /^자산: 부득이한 사유 임대 기간\(시작일은 사유 발생일\) 1번째 행 — 종료일/, form: nbl({ nblFarmlandIsSickElderlyRental: true, nblFarmlandSickRentalPeriods: [{ startDate: "2017-01-01", endDate: "" }] }) },
  { name: "nbl: 축산기간 시작일", field: "nblPastureLivestockPeriods.0.startDate", step: 0, assetIndex: A, message: /^자산: 목장 축산기간 1번째 행 — 시작일/, form: nbl({ nblLandType: "pasture", nblPastureLivestockPeriods: [{ ...emptyRow }] }) },
  { name: "nbl: 축산기간 종료일", field: "nblPastureLivestockPeriods.0.endDate", step: 0, assetIndex: A, message: /^자산: 목장 축산기간 1번째 행 — 종료일/, form: nbl({ nblLandType: "pasture", nblPastureLivestockPeriods: [{ ...emptyRow, startDate: "2016-01-01" }] }) },
  { name: "nbl: 별장 사용기간 시작일", field: "nblVillaUsePeriods.0.startDate", step: 0, assetIndex: A, message: /^자산: 별장 사용기간 1번째 행 — 시작일/, form: nbl({ nblLandType: "villa_land", nblHousingFootprint: "100", nblVillaUsePeriods: [{ ...emptyRow }] }) },
  { name: "nbl: 별장 사용기간 종료일", field: "nblVillaUsePeriods.0.endDate", step: 0, assetIndex: A, message: /^자산: 별장 사용기간 1번째 행 — 종료일/, form: nbl({ nblLandType: "villa_land", nblHousingFootprint: "100", nblVillaUsePeriods: [{ ...emptyRow, startDate: "2016-01-01" }] }) },
  {
    name: "nbl: 거주 이력 시작일", field: "nblResidenceHistories.0.startDate", step: 0, assetIndex: A, message: /^자산: 거주 이력 1번째 행 — 시작일/,
    form: nbl({ nblResidenceHistories: [{ sigunguCode: "", sigunguName: "", startDate: "", endDate: "", hasResidentRegistration: false }] }),
  },
  {
    name: "nbl: 거주 이력 종료일", field: "nblResidenceHistories.0.endDate", step: 0, assetIndex: A, message: /^자산: 거주 이력 1번째 행 — 종료일/,
    form: nbl({ nblResidenceHistories: [{ sigunguCode: "", sigunguName: "", startDate: "2016-01-01", endDate: "", hasResidentRegistration: false }] }),
  },

  // 부득이한 사유 유예기간 — 사유별 필수 일자
  { name: "nbl: 유예 5호 착공일", field: "nblGracePeriods.0.secondaryDate", step: 0, assetIndex: A, message: /^자산: 건설 착공\(5호\) 유예기간 — 착공일/, form: nbl({ nblGracePeriods: [{ reasonCode: "construction_in_progress", anchorDate: "", endDate: "", description: "" }] }) },
  { name: "nbl: 유예 기산일", field: "nblGracePeriods.0.anchorDate", step: 0, assetIndex: A, message: /^자산: 건축물 멸실·철거·붕괴 \(9호\) 유예기간 — 기산일/, form: nbl({ nblGracePeriods: [{ reasonCode: "demolition", anchorDate: "", endDate: "", description: "" }] }) },
  { name: "nbl: 유예 개시일", field: "nblGracePeriods.0.anchorDate", step: 0, assetIndex: A, message: /^자산: 법령상 사용 금지·제한 유예기간 — 개시일/, form: nbl({ nblGracePeriods: [{ reasonCode: "use_prohibited", anchorDate: "", endDate: "", description: "" }] }) },
  { name: "nbl: 유예 종료일", field: "nblGracePeriods.0.endDate", step: 0, assetIndex: A, message: /^자산: 법령상 사용 금지·제한 유예기간 — 종료일/, form: nbl({ nblGracePeriods: [{ reasonCode: "use_prohibited", anchorDate: "2020-01-01", endDate: "", description: "" }] }) },

  // ── transfer-tax-validate-nbl-other.ts (기타토지 §168의11) ─────────────────
  { name: "nbl: 재산세 과세 분류", field: "nblOtherPropertyTaxType", step: 0, assetIndex: A, message: /^자산: 기타토지 — 재산세 과세 분류/, form: other({ nblOtherPropertyTaxType: "" }) },
  // NBL2611-V1-A (Q-1) — 철거ㆍ멸실 근거: 철거ㆍ멸실일 → 종전 바닥면적 → 용도지역(근거 미선택은 막지 않는다).
  // E3-⑤ E3f-1b — 철거ㆍ멸실일은 이력 철거 행이 날짜를 대지 않을 때만 요구하고(이 시료는 이력 «바뀐 적 없음»), 종전 바닥면적·용도지역은 양도일 직전 과세기준일 ≥ 2024.6.1. 시행본에서만 요구한다 → 양도일 2024-06-03.
  { name: "nbl: 철거·멸실 철거ㆍ멸실일", field: "nblOtherDemolishedOn", step: 0, assetIndex: A, message: /^자산: 기타토지 — 철거ㆍ멸실 근거 — 철거ㆍ멸실일을 입력하세요/, form: () => ({ ...other({ nblOtherPropertyTaxBasis: "demolished", nblOtherDemolishedOn: "" })(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 종전 바닥면적", field: "nblOtherDemolishedFloorArea", step: 0, assetIndex: A, message: /^자산: 기타토지 — 철거ㆍ멸실 근거 — 철거 전 건축물의 바닥면적/, form: () => ({ ...other({ nblOtherPropertyTaxBasis: "demolished", nblOtherDemolishedOn: "2024-03-01", nblOtherDemolishedFloorArea: "" })(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 용도지역", field: "nblZoneType", step: 0, assetIndex: A, message: /^자산: 기타토지 — 철거ㆍ멸실 근거 — 용도지역/, form: () => ({ ...other({ nblOtherPropertyTaxBasis: "demolished", nblOtherDemolishedOn: "2024-03-01", nblOtherDemolishedFloorArea: "100", nblZoneType: "residential" })(), ...AFTER_2024_06 }) },
  // E3-⑤ E3f-2 U-3 — 나대지 구간 근거 «철거ㆍ멸실»(철거 행 뒤 나대지 구간을 닫는 행)의 사실 칸 4개: 요구되는 칸이 «엔진이 이력을 읽을 때» 비어 있으면 ⑧이 그 칸으로 점프시킨다(키가 행 번호로 동적이라 이 케이스가 유일한 안전망).
  // 시행본별 요구: 후보 과세기준일 ≥ 2019.6.1. 허가 · ≥ 2024.6.1. 건축 외 용도·(비주택)바닥면적·(주택)빈집정비. 아래 철거 2022-12-15 · 신축 2023-12-01은 허가 칸만, 철거 2024-01-15 · 신축 2024-06-02(양도 2024-06-03)는 4.6.1.~ 시행본이다.
  { name: "nbl: 철거·멸실 구간 근거 허가·사용승인 미선택", field: "nblOtherStateEvents.2.demolishedPermitBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 철거한 건축물·주택이 허가·사용승인/, form: () => other(BARE_DEMOLISHED_ROW({ removedOn: "2022-12-15", closeOn: "2023-12-01" }))() },
  { name: "nbl: 철거·멸실 구간 근거 건축 외 용도 미선택", field: "nblOtherStateEvents.2.demolishedOtherUseBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 철거 후 건축을 위한 용도 외의 다른 용도/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", facts: { demolishedPermitBefore: "yes" } }))(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 구간 근거 철거 전 바닥면적 빈칸", field: "nblOtherStateEvents.2.demolishedFloorAreaBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 철거 전 건축물의 바닥면적/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", facts: { demolishedPermitBefore: "yes", demolishedOtherUseBefore: "no" } }))(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 구간 근거 빈집정비 미선택(주택 철거 행)", field: "nblOtherStateEvents.2.demolishedVacantHouseBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 철거한 주택이 빈집정비사업/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", house: true, facts: { demolishedPermitBefore: "yes", demolishedOtherUseBefore: "no" } }))(), ...AFTER_2024_06 }) },
  // E3f-3 — 영 §103의2 2호 단서 하위 4칸(건축 외 용도 «예» ∧ 빈집정비 «예» → 공용 사용 → 유료 → 개시일 → 종료일). 앞 칸 «예»가 뒤 칸을 연다 — 점프 필드는 화면에 열린 칸이다.
  { name: "nbl: 철거·멸실 구간 근거 공용 사용 미선택(단서)", field: "nblOtherStateEvents.2.demolishedPublicUseBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 철거 후 그 부속토지를 국가·지방자치단체·지방자치단체조합이 1년 이상 공용·공공용/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", house: true, facts: PUBLIC_USE_FACTS({}) }))(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 구간 근거 유료(재산세 부과) 미선택(단서)", field: "nblOtherStateEvents.2.demolishedPublicUsePaidBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 그 공용·공공용 사용이 유료이거나/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", house: true, facts: PUBLIC_USE_FACTS({ demolishedPublicUseBefore: "yes" }) }))(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 구간 근거 공용 사용 개시일 빈칸(단서)", field: "nblOtherStateEvents.2.demolishedPublicUseFromBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 국가 등의 공용·공공용 사용 개시일을 입력하세요/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", house: true, facts: PUBLIC_USE_FACTS({ demolishedPublicUseBefore: "yes", demolishedPublicUsePaidBefore: "yes" }) }))(), ...AFTER_2024_06 }) },
  { name: "nbl: 철거·멸실 구간 근거 공용 사용 종료일 빈칸(단서 — 구간 끝으로 읽지 않는다)", field: "nblOtherStateEvents.2.demolishedPublicUseToBefore", step: 0, assetIndex: A, message: /^자산: 기타토지 — 나대지 구간 근거 «철거ㆍ멸실» — 3번째 사건 행: 국가 등의 공용·공공용 사용 종료일을 입력하세요/, form: () => ({ ...other(BARE_DEMOLISHED_ROW({ removedOn: "2024-01-15", closeOn: "2024-06-02", house: true, facts: PUBLIC_USE_FACTS({ demolishedPublicUseBefore: "yes", demolishedPublicUsePaidBefore: "yes", demolishedPublicUseFromBefore: "2024-04-01" }) }))(), ...AFTER_2024_06 }) },
  { name: "nbl: 건축물 바닥면적", field: "nblOtherBuildingFloorArea", step: 0, assetIndex: A, message: /^자산: 기타토지 — 건축물 바닥면적/, form: other({ nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "" }) },
  { name: "nbl: 부설주차장 기준면적", field: "nblOtherStandardAreaLimit", step: 0, assetIndex: A, message: /^자산: 선택한 호의 기준면적/, form: other({ nblOtherRelatedBusinessType: "parking_attached" }) },
  { name: "nbl: 휴양시설", field: "nblOtherResortOutdoorArea", step: 0, assetIndex: A, message: /^자산: 휴양시설 — 옥외방목장/, form: other({ nblOtherRelatedBusinessType: "resort" }) },
  // NBL2611-V9-DM09 — 6호 «상한 이내 실제 면적»: 상한(설치기준면적·바닥면적)만 있고 실제 면적이 빈 경우
  { name: "nbl: 휴양시설 — 실제 부설주차장 면적이 빔", field: "nblOtherResortParkingActualArea", step: 0, assetIndex: A, message: /^자산: 휴양시설 — 부설주차장 설치기준면적을 입력했으면/, form: other({ nblOtherRelatedBusinessType: "resort", nblOtherResortParkingStdArea: "100" }) },
  { name: "nbl: 휴양시설 — 실제 건축물 부속토지 면적이 빔", field: "nblOtherResortBuildingArea", step: 0, assetIndex: A, message: /^자산: 휴양시설 — 건축물 바닥면적을 입력했으면/, form: other({ nblOtherRelatedBusinessType: "resort", nblOtherResortBuildingFloorArea: "30" }) },
  { name: "nbl: 종업원 체육시설 — 종업원 수가 빔", field: "nblOtherEmployeeCount", step: 0, assetIndex: A, message: /^자산: 종업원 체육시설 — 종업원 수와 보유 시설/, form: other({ nblOtherRelatedBusinessType: "sports", nblOtherSportsCategory: "employee" }) },
  {
    name: "nbl: 종업원 체육시설 — 시설 선택이 빔(직접입력 칸으로)", field: "nblOtherStandardAreaLimit", step: 0, assetIndex: A, message: /^자산: 종업원 체육시설 — 종업원 수와 보유 시설/,
    form: other({ nblOtherRelatedBusinessType: "sports", nblOtherSportsCategory: "employee", nblOtherEmployeeCount: "30" }),
  },
  { name: "nbl: 체육시설 종목", field: "nblOtherSportsFacilityType", step: 0, assetIndex: A, message: /^자산: 체육시설 — 종목을 선택하거나/, form: other({ nblOtherRelatedBusinessType: "sports", nblOtherSportsCategory: "workplace" }) },
  { name: "nbl: 예비군훈련장", field: "nblOtherReserveUnitSize", step: 0, assetIndex: A, message: /^자산: 예비군훈련장 — 부대편성인원/, form: other({ nblOtherRelatedBusinessType: "reserve_forces" }) },
  { name: "nbl: 하치장", field: "nblOtherMaxAnnualArea", step: 0, assetIndex: A, message: /^자산: 하치장 — 매년 최대 사용면적/, form: other({ nblOtherRelatedBusinessType: "hatchang" }) },
  { name: "nbl: 청소년수련시설", field: "nblOtherYouthCapacity", step: 0, assetIndex: A, message: /^자산: 청소년수련시설 — 수용정원/, form: other({ nblOtherRelatedBusinessType: "youth_training" }) },
  { name: "nbl: 업무용자동차 주차장", field: "nblOtherMinGarageArea", step: 0, assetIndex: A, message: /^자산: 업무용자동차 주차장 — 최저차고기준면적/, form: other({ nblOtherRelatedBusinessType: "parking_garage" }) },
  // NBL2611-V7-S — 호 메타 표 `requiredInput`(3호 조성 완료일) · 12호 도소매업 품목. 키가 표에서 동적으로 나오는 메시지라 정적 게이트가 읽지 못한다.
  { name: "nbl: 3호 조성 완료일", field: "nblOtherPrivateInvestCompletionDate", step: 0, assetIndex: A, message: /^자산: 민간투자사업 등 조성 토지\(3호\) — 토지 조성 완료일/, form: other({ nblOtherRelatedBusinessType: "private_investment_land" }) },
  { name: "nbl: 12호 도소매업 품목", field: "nblRevenueWholesaleItem", step: 0, assetIndex: A, message: /^자산: 도소매업\(12호\) — 취급 품목/, form: revenue({ nblRevenueBusinessType: "wholesale_retail" }) },

  // 연접 다필지(§168의11⑤)
  { name: "nbl: 다필지 없음", field: "nblOtherParcels", step: 0, assetIndex: A, message: /^자산: 연접 다필지 입력을 켰습니다/, form: other({ nblOtherUseParcels: true, nblOtherParcels: [] }) },
  {
    name: "nbl: 다필지 면적", field: "nblOtherParcels.0.landArea", step: 0, assetIndex: A, message: /^자산: 연접 다필지 — 필지 1의 면적/,
    form: other({ nblOtherUseParcels: true, nblOtherParcels: [{ id: "p1", landArea: "", acquisitionDate: "2016-01-01", hasBuilding: false, buildingFootprintArea: "" }] }),
  },
  {
    name: "nbl: 다필지 취득일", field: "nblOtherParcels.0.acquisitionDate", step: 0, assetIndex: A, message: /^자산: 연접 다필지 — 필지 1의 취득일/,
    form: other({ nblOtherUseParcels: true, nblOtherParcels: [{ id: "p1", landArea: "500", acquisitionDate: "", hasBuilding: false, buildingFootprintArea: "" }] }),
  },
  {
    name: "nbl: 다필지 건축물 바닥면적", field: "nblOtherParcels.0.buildingFootprintArea", step: 0, assetIndex: A, message: /^자산: 연접 다필지 — 필지 1은 건축물이 있어/,
    form: other({ nblOtherUseParcels: true, nblOtherParcels: [{ id: "p1", landArea: "500", acquisitionDate: "2016-01-01", hasBuilding: true, buildingFootprintArea: "" }] }),
  },

  // 수입금액비율 필지별 계산(§168의11② 후단) — 행 키가 id라 정적 게이트(`*`로 정규화)가 행 단위 일치를 못 본다. 이 케이스들이 행 앵커의 안전망이다.
  {
    name: "nbl: 필지별 수입금액비율 — 영위 기간과 함께 켬", field: "nblRevenuePerParcel", step: 0, assetIndex: A, message: /^자산: 수입금액비율 필지별 계산 — 수입금액비율을 「필지별로 계산」하는 것과 「업종 영위 기간/,
    form: perParcel([parcelRow("p1"), parcelRow("p2")], { nblRevenuePeriodOn: true }),
  },
  { name: "nbl: 필지별 수입금액비율 — 면적 합 불일치", field: "nblRevenueParcels", step: 0, assetIndex: A, message: /^자산: 수입금액비율 필지별 계산 — 필지 면적의 합\(800㎡\)이/, form: perParcel([parcelRow("p1", { landArea: "500" }), parcelRow("p2", { landArea: "300" })]) },
  { name: "nbl: 필지별 수입금액비율 — 면적 빈칸", field: "nblRevenueParcels.p2.landArea", step: 0, assetIndex: A, message: /^자산: 수입금액비율 필지별 계산 — 필지 2번 — 면적\(㎡\)/, form: perParcel([parcelRow("p1"), parcelRow("p2", { landArea: "" })]) },
  { name: "nbl: 필지별 수입금액비율 — 당해 수입금액 빈칸", field: "nblRevenueParcels.p1.currentRevenue", step: 0, assetIndex: A, message: /^자산: 수입금액비율 필지별 계산 — 필지 1번 — 당해 과세기간 수입금액을 입력하세요/, form: perParcel([parcelRow("p1", { currentRevenue: "" }), parcelRow("p2")]) },
  { name: "nbl: 필지별 수입금액비율 — 당해 토지가액 빈칸", field: "nblRevenueParcels.p2.currentLandValue", step: 0, assetIndex: A, message: /^자산: 수입금액비율 필지별 계산 — 필지 2번 — 당해 토지가액/, form: perParcel([parcelRow("p1"), parcelRow("p2", { currentLandValue: "" })]) },
  { name: "nbl: 필지별 수입금액비율 — 직전 수입금액만 입력(직전 토지가액 빈칸)", field: "nblRevenueParcels.p1.priorLandValue", step: 0, assetIndex: A, message: /^자산: 수입금액비율 필지별 계산 — 필지 1번 — 직전 과세기간 수입금액을 입력했으면 직전 토지가액도/, form: perParcel([parcelRow("p1", { priorRevenue: "4000000" }), parcelRow("p2")]) },

  // 복합용도 건축물 안분(§168의11⑥) — 건축물이 있어야 화면에 나온다
  { name: "nbl: 복합용도 단일건물 분자", field: "nblOtherMixedUseSpecificFloorArea", step: 0, assetIndex: A, message: /^자산: 복합용도 건축물 안분 — 특정용도분 면적과 전체/, form: other({ nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "100", nblOtherMixedUseMode: "single_building" }) },
  {
    name: "nbl: 복합용도 단일건물 분모", field: "nblOtherMixedUseTotalFloorArea", step: 0, assetIndex: A, message: /^자산: 복합용도 건축물 안분 — 특정용도분 면적과 전체/,
    form: other({ nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "100", nblOtherMixedUseMode: "single_building", nblOtherMixedUseSpecificFloorArea: "50" }),
  },
  {
    name: "nbl: 복합용도 단일건물 분자>분모", field: "nblOtherMixedUseSpecificFloorArea", step: 0, assetIndex: A, message: /^자산: 복합용도 건축물 안분 — 특정용도분 면적은 전체 면적을 초과/,
    form: other({ nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "100", nblOtherMixedUseMode: "single_building", nblOtherMixedUseSpecificFloorArea: "80", nblOtherMixedUseTotalFloorArea: "50" }),
  },
  { name: "nbl: 복합용도 다수건물 분자", field: "nblOtherMixedUseSpecificFootprint", step: 0, assetIndex: A, message: /^자산: 복합용도 건축물 안분 — 특정용도분 면적과 전체/, form: other({ nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "100", nblOtherMixedUseMode: "multiple_buildings" }) },
  {
    name: "nbl: 복합용도 다수건물 분모", field: "nblOtherMixedUseTotalFootprint", step: 0, assetIndex: A, message: /^자산: 복합용도 건축물 안분 — 특정용도분 면적과 전체/,
    form: other({ nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "100", nblOtherMixedUseMode: "multiple_buildings", nblOtherMixedUseSpecificFootprint: "50" }),
  },

  // 공장 부수토지(§102①1호 별표6 / §101①1호)
  { name: "nbl: 공장 소재 지역", field: "nblFactoryLocationCategory", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 소재 지역을 선택하세요/, form: factory({ nblFactoryLocationCategory: "" }) },
  { name: "nbl: 공장 전체 부속토지 면적", field: "nblFactoryTotalLandArea", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 공장 전체\(하나의 울타리 기준\)/, form: factory({ nblFactoryTotalLandArea: "" }) },
  { name: "nbl: 공장 업종 없음", field: "nblFactorySegments", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 공장건축물 연면적\(㎡\)과 업종별/, form: factory({ nblFactorySegments: [] }) },
  { name: "nbl: 공장 업종 연면적", field: "nblFactorySegments.0.floorArea", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 업종의 공장건축물 연면적/, form: factory({ nblFactorySegments: [seg({ floorArea: "" })] }) },
  { name: "nbl: 공장 업종 기준공장면적률", field: "nblFactorySegments.0.ratePercent", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 업종의 기준공장면적률/, form: factory({ nblFactorySegments: [seg({ ratePercent: "" })] }) },
  {
    name: "nbl: 공장 종업원용 체육시설 — 종업원수", field: "nblFactorySportsEmployeeCount", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 종업원용 체육시설용지를 입력했습니다/,
    form: factory({ nblFactorySegments: [seg()], nblFactorySportsPlaygroundArea: "100" }),
  },
  {
    name: "nbl: 공장 종업원용 체육시설 — 사업주체", field: "nblFactorySportsEntityType", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 종업원 30명\(50명 이하\)입니다/,
    form: factory({ nblFactorySegments: [seg()], nblFactorySportsPlaygroundArea: "100", nblFactorySportsEmployeeCount: "30" }),
  },
  { name: "nbl: 공장 바닥면적", field: "nblFactoryFootprintArea", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 공장용 건축물 바닥면적/, form: factory({ nblFactoryLocationCategory: "urban_other", nblZoneType: "general_residential" }) },
  {
    name: "nbl: 공장 용도지역 배율 없음", field: "nblZoneType", step: 0, assetIndex: A, message: /^자산: 공장 부수토지 — 용도지역 "residential"은/,
    form: factory({ nblFactoryLocationCategory: "urban_other", nblFactoryFootprintArea: "1000", nblZoneType: "residential" }),
    unreachableInUi:
      "용도지역 선택지(`NblSectionContainer` ZONE_TYPE_OPTIONS 11종)는 전부 적용배율표에 있다 — 표에 없는 값(세분 전 `residential`)은 옛 저장 폼으로만 들어온다",
  },
];
