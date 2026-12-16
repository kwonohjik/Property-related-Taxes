/**
 * 종부령 §4① 사원용주택등 합산배제 — 1호(사원용)·3호(미분양)·6호(삭제)·8호(등록문화유산)·12호(노인복지주택) 판정.
 * 4호(어린이집)는 `comprehensive-exclusion.ts`의 `validateOtherExclusion`이 따로 본다.
 *
 * 연혁(조회: KoreanLaw MCP 시행본 2021.6.1.·2022.6.1.·2023.6.1.·2025.6.1.·2026.6.1. 기준, 2026-12-16):
 * - 1호 가목 공시가격: 2021·2022 과세기준일 3억원 → 2023 과세기준일부터 6억원(대통령령 제33266호, 2023.2.28.).
 *   2024는 앞뒤 시행본(2023.2.28.·2025.2.28.)이 모두 6억이라 6억으로 본다(2024 시행본은 직접 조회하지 않음).
 * - 「저가로 제공」 = 전세금·임대보증금(월세는 1년 환산액 포함)이 공시가격의 100분의 10 이하(시행규칙 §2의3 — 2013.6.28.~ 같은 비율).
 * - 3호 미분양 범위(시행규칙 §4): 주택분 재산세 납세의무 최초 성립일부터 5년 미경과. 2025.3.21. 시행본부터 가목·나목
 *   경과조치(2025 과세기준일 현재 5년 경과·7년 미경과 → 7년 / 4년 경과·5년 미경과 → 6년).
 *   2021~2022 시행본에는 건축법 허가를 받은 자 단서(주택법 §54에 따라 공급하지 않은 주택으로서 타인 거주 1년 이상 — 제외)가 있었고
 *   2022.7.27. 개정으로 없어졌다 — 2022년 과세기준일(6.1.)은 개정 전이라 단서 적용(부칙 미확인 — 확인 필요).
 * - 「5년이 경과하지 않은」 경계일: 기산일의 5주년 당일까지는 경과 전(민법 §157 초일불산입)으로 읽는다 — 직접 해석 없음(확인 필요).
 * 「모름」(값 없음)은 혜택 불성립 + 확인 필요 사유를 단다.
 */
import { addYears } from "./utc-date";
import { COMPREHENSIVE_EXCL, COMPREHENSIVE_EXCL_CONST } from "./legal-codes";
import type {
  ExclusionType,
  ExclusionValidationResult,
  OtherExclusionInput,
  PropertyForExclusion,
} from "./types/comprehensive.types";

/** 영 §4①1호 가목 6억 — 제33266호(2023.2.28.) 시행 이후 */
const EMPLOYEE_CAP_6EOK_FROM = Date.UTC(2023, 1, 28);
/** 규칙 §4 가목·나목 경과조치 — 2025.3.21. 시행본 */
const UNSOLD_EXTENSION_FROM = Date.UTC(2025, 2, 21);
/** 규칙 §4 가목·나목의 「2025년도 과세기준일」 */
const ASSESSMENT_2025 = Date.UTC(2025, 5, 1);
/** 규칙 §4 1·2호 「2005년 1월 1일 이후」 */
const UNSOLD_FIRST_TAX_FROM = Date.UTC(2005, 0, 1);
/** 규칙 개정(2022.7.27.)으로 건축허가자 단서가 없어진 날 */
const PERMIT_PROVISO_UNTIL = Date.UTC(2022, 6, 27);

const NATIONAL_HOUSING_AREA = COMPREHENSIVE_EXCL_CONST.AREA_LIMIT_NATIONAL_HOUSING;

/** 영 §4①1호 가목 공시가격 상한(원) — 화면 안내도 같은 함수를 쓴다(single source) */
export function employeeHousingPriceCap(assessmentDate: Date): number {
  return assessmentDate.getTime() >= EMPLOYEE_CAP_6EOK_FROM
    ? COMPREHENSIVE_EXCL_CONST.EMPLOYEE_HOUSING_PRICE_CAP
    : COMPREHENSIVE_EXCL_CONST.EMPLOYEE_HOUSING_PRICE_CAP_PRE_2023;
}

/** 규칙 §4 2호 — 2022.7.27. 전 시행본의 건축허가자 단서가 그 과세기준일에 적용되는가 */
export function unsoldPermitProvisoApplies(assessmentDate: Date): boolean {
  return assessmentDate.getTime() < PERMIT_PROVISO_UNTIL;
}

function fail(reasons: string[]): ExclusionValidationResult {
  return { isExcluded: false, reason: reasons[0], failReasons: reasons };
}

function validDate(d: unknown): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

/** 영 §4①1호 — 종업원에게 무상·저가로 제공하는 사용자 소유 주택 */
export function employeeHousingResult(
  prop: PropertyForExclusion,
  info: OtherExclusionInput,
  assessmentDate: Date,
): ExclusionValidationResult {
  const reasons: string[] = [];
  if (!info.isProvidedToEmployee) reasons.push(COMPREHENSIVE_EXCL.EMPLOYEE_NOT_PROVIDED);

  // 저가 — 규칙 §2의3: 전세금·임대보증금(월세 1년 환산 포함)이 공시가격의 10% 이하. 정수 비교(×10)로 부동소수를 피한다.
  const deposit = info.employeeDepositWon;
  if (typeof deposit !== "number" || !Number.isFinite(deposit) || deposit < 0) {
    reasons.push(COMPREHENSIVE_EXCL.EMPLOYEE_DEPOSIT_UNKNOWN);
  } else if (deposit * 10 > prop.assessedValue) {
    reasons.push(COMPREHENSIVE_EXCL.EMPLOYEE_NOT_LOW_PRICE);
  }

  // 국민주택규모 이하 「이거나」 공시가격 상한 이하 — 둘 중 하나면 된다
  const cap = employeeHousingPriceCap(assessmentDate);
  const withinArea = typeof prop.area === "number" && prop.area <= NATIONAL_HOUSING_AREA;
  if (!withinArea && prop.assessedValue > cap) reasons.push(COMPREHENSIVE_EXCL.EMPLOYEE_SIZE_PRICE_EXCEEDED);

  // 단서 — 개인 사용자의 친족 · 법인 사용자의 과점주주(2026년분부터 주주·출자자인 임원)에게 제공하면 제외
  if (info.employeeExcludedRelation === true) reasons.push(COMPREHENSIVE_EXCL.EMPLOYEE_EXCLUDED_RELATION);
  else if (info.employeeExcludedRelation === undefined) reasons.push(COMPREHENSIVE_EXCL.EMPLOYEE_RELATION_UNKNOWN);

  return reasons.length > 0 ? fail(reasons) : { isExcluded: true, reason: COMPREHENSIVE_EXCL.EMPLOYEE_HOUSING };
}

/** 규칙 §4 — 5년(2025.3.21.~ 경과조치 6·7년). first = 주택분 재산세 납세의무 최초 성립일 */
function unsoldLimitYears(first: Date, assessmentMs: number): number {
  if (assessmentMs < UNSOLD_EXTENSION_FROM) return 5;
  const elapsedAt2025 = (years: number) => ASSESSMENT_2025 > addYears(first, years).getTime();
  if (elapsedAt2025(5) && !elapsedAt2025(7)) return 7;
  if (elapsedAt2025(4) && !elapsedAt2025(5)) return 6;
  return 5;
}

/** 영 §4①3호 · 규칙 §4 — 주택을 신축하여 판매하는 자가 소유한 미분양 주택 */
export function unsoldHousingResult(info: OtherExclusionInput, assessmentDate: Date): ExclusionValidationResult {
  const asmt = assessmentDate.getTime();
  const reasons: string[] = [];
  let unknown = false;

  if (info.unsoldApprovalKind === undefined) unknown = true;
  if (info.unsoldBusinessRegistered === undefined) unknown = true;
  else if (!info.unsoldBusinessRegistered) reasons.push(COMPREHENSIVE_EXCL.UNSOLD_NO_BUSINESS_REGISTRATION);
  if (info.unsoldBuiltAndOwned === undefined) unknown = true;
  else if (!info.unsoldBuiltAndOwned) reasons.push(COMPREHENSIVE_EXCL.UNSOLD_NOT_BUILT_OWNED);

  const first = info.unsoldFirstPropertyTaxDate;
  if (!validDate(first)) {
    unknown = true;
  } else if (first.getTime() < UNSOLD_FIRST_TAX_FROM) {
    reasons.push(COMPREHENSIVE_EXCL.UNSOLD_FIRST_TAX_BEFORE_2005);
  } else if (asmt > addYears(first, unsoldLimitYears(first, asmt)).getTime()) {
    reasons.push(COMPREHENSIVE_EXCL.UNSOLD_PERIOD_EXPIRED);
  }

  // 2021~2022 시행 규칙 — 건축법 허가를 받은 자가 건축한 주택 중 주택법 §54 비공급 + 타인 거주 1년 이상은 제외
  if (info.unsoldApprovalKind === "building_act_11" && unsoldPermitProvisoApplies(assessmentDate)) {
    if (info.unsoldOccupiedOver1yNotSupplied === undefined) unknown = true;
    else if (info.unsoldOccupiedOver1yNotSupplied) reasons.push(COMPREHENSIVE_EXCL.UNSOLD_PERMIT_OCCUPIED_PRE_2022);
  }

  if (unknown) reasons.push(COMPREHENSIVE_EXCL.UNSOLD_FACTS_UNKNOWN);
  return reasons.length > 0 ? fail(reasons) : { isExcluded: true, reason: COMPREHENSIVE_EXCL.UNSOLD_HOUSING };
}

/** 영 §4①8호(등록문화유산)·12호(노인복지주택) — 요건 사실을 확인한 때만 성립 */
function confirmedFact(
  value: boolean | undefined,
  okReason: string,
  notReason: string,
  unknownReason: string,
): ExclusionValidationResult {
  if (value === true) return { isExcluded: true, reason: okReason };
  return fail([value === false ? notReason : unknownReason]);
}

/** `validateOtherExclusion`이 위임하는 §4 유형(1·3·6·8·12호). 그 밖 유형은 null */
export function validateSection4Type(
  prop: PropertyForExclusion,
  type: ExclusionType,
  info: OtherExclusionInput,
  assessmentDate: Date,
): ExclusionValidationResult | null {
  switch (type) {
    case "employee_housing":
      return employeeHousingResult(prop, info, assessmentDate);
    case "unsold_housing":
    case "developer_unsold": // 같은 §4①3호 — 종전에 두 유형으로 갈라져 있던 것을 한 판정으로 합친다
      return unsoldHousingResult(info, assessmentDate);
    case "cultural_heritage":
      return confirmedFact(
        info.heritageRegistered,
        COMPREHENSIVE_EXCL.CULTURAL_HERITAGE,
        COMPREHENSIVE_EXCL.HERITAGE_NOT_REGISTERED,
        COMPREHENSIVE_EXCL.HERITAGE_UNKNOWN,
      );
    case "senior_welfare":
      return confirmedFact(
        info.seniorHousingInstaller,
        COMPREHENSIVE_EXCL.SENIOR_WELFARE_HOUSING,
        COMPREHENSIVE_EXCL.SENIOR_NOT_INSTALLER,
        COMPREHENSIVE_EXCL.SENIOR_UNKNOWN,
      );
    case "religious":
      return fail([COMPREHENSIVE_EXCL.RELIGIOUS_HOUSING_REPEALED]);
    default:
      return null;
  }
}
