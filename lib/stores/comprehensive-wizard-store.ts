/**
 * 종합부동산세 계산기 StepWizard 전역 상태 (T-13)
 * zustand + sessionStorage persist — 새로고침 시 입력 데이터 유지
 * result는 partialize 제외 (민감정보 + Date 직렬화 오류 방지)
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import type { CorporateHousingType } from "@/lib/tax-engine/types/comprehensive-corporate.types";

// ============================================================
// 개별 주택 폼 항목 (문자열 기반)
// ============================================================

export interface PropertyEntry {
  id: string;                      // 임시 식별자 (uuid 대신 타임스탬프)
  assessedValue: string;           // 공시가격 (원, 문자열 — CurrencyInput 호환)
  area: string;                    // 전용면적 (㎡)
  landArea: string;                // 토지 과세면적 (㎡) — 서식 표시 전용, 엔진 미전송
  location: "metro" | "non_metro"; // 수도권 여부
  exclusionType: string;           // 합산배제 유형
  // ── §8④ 1세대1주택자 의제 특례 (per-property) ──
  section8para4Type: string;       // none | appurtenant_land_only | temporary_two_house | inherited_house | regional_low_price
  newHouseAcquisitionDate: string; // §8④2호 신규주택 취득일 YYYY-MM-DD (검증용)
  inheritanceOpenDate: string;     // §8④3호 상속개시일 YYYY-MM-DD (검증용)
  inheritanceShareRatio: string;   // §8④3호 상속 지분율 % (검증용)
  /** §8④4호 수도권 지방 저가주택 지역 (령 §4의2③2호 라목) — "" | yeoncheon_ganghwa_ongjin | gapyeong (검증용) */
  regionalLowPriceMetroArea: string;
  // ── 조특법 의제 2종 (§71의2② 인구감소지역 · §98의9② 준공후미분양) — 취득일만 엔진 전달, 나머지는 검증용 ──
  specialActAcquisitionDate: string;     // 취득일 YYYY-MM-DD
  specialActAcquisitionPrice: string;    // 취득가액 원 (§98의9)
  specialActAcquisitionStdPrice: string; // 취득일 현재 주택·토지 기준시가 합계 원 (§71의2)
  specialActRegion: string;              // "" | decline | interest — 취득 당시 지역 (§71의2)
  specialActDeclared: boolean;           // 계산기가 확인할 수 없는 법정 요건을 모두 갖췄다는 확인
  // ── 세율 적용 주택 수 제외 (령 §4의3③3호 다목·바목) — 유형만 엔진 전달, 나머지는 검증용 ──
  rateCountExclusionType: string;       // none | unlicensed_land | small_new_build | unsold_after_completion | population_decline | population_interest
  rateCountAcquisitionDate: string;     // 취득일 YYYY-MM-DD (바목)
  rateCountAcquisitionPrice: string;    // 취득가액 원 (바목1·2)
  rateCountCompletionDate: string;      // 준공일 YYYY-MM-DD (바목1)
  rateCountAcquisitionStdPrice: string; // 취득일 현재 주택·토지 기준시가 합계 원 (바목3·4)
  rateCountDeclared: boolean;           // 계산기가 확인할 수 없는 법정 요건을 모두 갖췄다는 확인
  // ── 소재지 (공시가격 조회용) ──
  jibun: string;                   // 지번 주소
  road: string;                    // 도로명 주소
  building: string;                // 건물명
  dong: string;                    // 동 (공동주택)
  ho: string;                      // 호수 (공동주택)
  /** 주소검색 PNU(19자리) — 앞 10자리 법정동코드로 조정대상지역 자동 판정(종부령 §3①8호 나목1)·2)) */
  pnu?: string;
  // ── 임대주택 합산배제 상세 ──
  rentalRegistrationType: string;
  isEupMyeonArea: boolean;       // 읍·면 지역 여부 (existing_rental §3①3호 전용 — 읍면 100㎡ / 그외 85㎡)
  isThirtyPlusUnits: boolean;    // 30호 이상 여부 (§3①1·2·7·8호 공시가격 상한 tier)
  /** §3①1·3·7·10호 「2호 이상」 — 요건을 모두 갖춘 호수(이 주택 포함). 묻는 조건은 asksQualifyingUnitCount(⑤⑧④ 공유) */
  qualifyingUnitCount?: number;
  rentalRegistrationDate: string;  // YYYY-MM-DD — 지자체 임대사업자 등록일(등록증)
  /** 세무서 사업자등록일 YYYY-MM-DD — 1호 민간건설·2호 민간매입의 2018.3.31. 단서 판정(⑤가 그 두 유형에서만 묻는다) */
  businessRegistrationDate?: string;
  /** 사용승인일 YYYY-MM-DD — 1·7호 건설임대 6억/9억(부칙<제31447호> §2). 묻는 조건은 asksUsageApprovalDate(⑤④ 공유) */
  usageApprovalDate?: string;
  /** 기준 공시가격(원) — 임대개시일 등 또는 최초 합산배제신고 연도 과세기준일(종부령 §3① 가목). 묻는 조건은 asksPriceBasisValue(⑤④ 공유) */
  priceBasisValue?: string;
  /** 과세기준일 현재 공실(§3⑦4호 · T-12) — 묻는 조건은 asksVacancy(⑤④⑧ 공유) */
  rentalVacantAtAssessment?: boolean;
  /** 기존 임차인 퇴거일 YYYY-MM-DD — 공실일 때 2년 판정 */
  vacancyEvictionDate?: string;
  /** 임대료를 5% 넘게 올린 적 있음(§3⑧ · T-07b) · 그 계약일 YYYY-MM-DD — 묻는 조건은 asksRentViolation(⑤④⑧ 공유) */
  rentViolationRecorded?: boolean;
  rentViolationDate?: string;
  // ── §3①8호 나목 1)~4)·7호 단서 — 묻는 조건은 lib/calc/comprehensive-rental-8na.ts 한 곳(⑤⑧④ 공유). 빈 값 "" = 미입력 ──
  rentalAcquisitionDate?: string;              // 나목1) 취득일
  rentalDepositPaidDate?: string;              // 나목1) 괄호 — 매매계약·계약금 지급일(선택)
  rentalMergedAcquisition?: boolean;           // 나목1) 괄호 — 상속·재건축 등 임대기간 합산 취득
  householdOwnedAtAcquisition?: "" | "yes" | "no"; // 나목1) 취득 당시 1세대 1주택 이상 보유
  regulated8NaMode?: "auto" | "manual";        // 조정대상지역 — auto: PNU로 판정
  regulatedAtAssessment?: "" | "yes" | "no";   // manual: 과세기준일 현재 조정대상지역
  regulatedNoticeDate?: string;                // manual: 그 지정의 공고일
  rentalApplicationDate?: string;              // 나목2)·3) 지자체 등록 신청일(추가 변경신고 포함)
  businessRegistrationApplicationDate?: string; // 나목2) 법인 세무서 사업자등록(정정) 신청일
  isApartment?: "" | "yes" | "no";             // 나목3) 아파트(도시형 생활주택 제외)
  convertedFromShortTerm?: "" | "yes" | "no";  // 나목4)·7호 단서 — 단기에서 변경신고
  shortTermConversionDate?: string;            // 그 변경신고일
  // ── §3①6호 미분양매입임대 — 묻는 조건은 lib/calc/comprehensive-rental-6ho.ts 한 곳(⑤⑧④ 공유). 빈 값 = 미입력 ──
  unsoldContractDate?: string;                  // 최초 분양계약·계약금 납부일(2008.6.11.~2009.6.30.)
  isUnsoldFirstComeSupply?: "" | "yes" | "no";  // 선착순 공급 미분양주택
  unsoldDocsSubmitted?: "" | "yes" | "no";      // 라목 — 확인서·계약서 사본 제출
  unsoldUnitCount?: number;                     // 후단 — 같은 시·도 미분양매입임대 호수(이 주택 포함)
  purchaseRental2hoCount?: number;              // 후단 — 2호 매입임대 호수
  existingRental3hoSameRegionCount?: number;    // 후단 — 같은 시·도 3호 임대주택 호수
  reitRental5hoCount?: number;                  // 후단 — 5호 임대주택 호수
  rentalRegistrationKind?: "" | "short_term" | "long_term_general" | "public_support" | "other"; // 가목 단서 — 민특법 등록 종류
  // ── §3①4·5·9호 — 묻는 조건은 lib/calc/comprehensive-rental-459ho.ts 한 곳(⑤⑧④ 공유). 빈 값 = 미입력 ──
  // (4호 사용승인일은 usageApprovalDate · 5호 호수는 위 reitRental5hoCount를 함께 쓴다)
  neverRentedSinceApproval?: "" | "yes" | "no";  // 4호 다목 — 사용승인 뒤 임대된 사실 없음
  reitAcquisitionDate?: string;                   // 5호 — 부동산투자회사 등 취득일(2008년)
  reitPrice2008Under6eok?: "" | "yes" | "no";     // 5호 가목 — 2008년도 공시가격 6억 이하
  conversionBase?: "" | "construction" | "purchase"; // 9호 — 공공건설(1호)/공공매입(2호)
  isConversionPublicRental?: "" | "yes" | "no";   // 9호 — 분양전환공공임대주택
  mandatoryPeriodEndDate?: string;                // 9호 — 임대의무기간 만료일
  conversionCompleted?: "" | "yes" | "no";        // 9호 — 분양전환이 이루어짐
  rentalStartDate: string;         // YYYY-MM-DD
  currentRent: string;             // 현재 임대료 (원)
  previousRent: string;            // 직전 임대료 (원)
  isInitialContract: boolean;
  actualRentalYears: string;       // 실제 임대 경과 연수 (시행령 §3⑦ 합산, 선택)
  registrationRevokedDate: string; // 임대등록 말소일 YYYY-MM-DD (선택, 과세기준일 당일까지 말소면 배제 거부 — §3①)
  // ── 기타 합산배제 상세 (시행령 §4 · 판정 lib/calc/comprehensive-other-exclusion.ts) — "" = 아직 답하지 않음(엔진 「모름」) ──
  unsoldApprovalKind: "" | "housing_act_15" | "building_act_11"; // 3호 미분양: 사업계획승인 / 건축허가
  unsoldBusinessRegistered: "" | "yes" | "no";    // 3호: 과세기준일 현재 사업자등록
  unsoldBuiltAndOwned: "" | "yes" | "no";         // 3호: 건축하여 소유하는 미분양 주택
  unsoldFirstPropertyTaxDate: string;             // 3호: 주택분 재산세 납세의무 최초 성립일 YYYY-MM-DD
  unsoldOccupiedOver1yNotSupplied: "" | "yes" | "no"; // 3호: 2021~2022 건축허가자 단서(제외 사유)
  daycareKind: "" | "licensed_non_public" | "entrusted_public"; // 4호 어린이집: 가목 인가 국공립 외 / 나목 운영위탁 국공립
  daycareHouseholdOperated: "" | "yes" | "no";    // 4호: 세대원이 인가·위탁
  daycareOperatingNow: "" | "yes" | "no";         // 4호: 과세기준일 현재 운영 중
  daycareNumberDate: string;                      // 4호: 사업자 고유번호 부여일 YYYY-MM-DD
  daycareDeemedReason: "" | "yes" | "no";         // 4호 ③: 의무운영기간 충족 간주 사유
  isProvidedToEmployee: boolean;
  employeeDeposit: string;                        // 1호 사원용: 전세금·임대보증금(월세 1년 환산 포함, 원). 0=무상
  employeeExcludedRelation: "" | "yes" | "no";    // 1호 단서: 친족·과점주주 등 제외 대상 종업원
  section4Facts: Record<string, "" | "yes" | "no">; // 요건 확인형 15개 호 — 키는 CHECKLIST_SPECS fact id
  section4Dates: Record<string, string>;            // 요건 확인형 호의 날짜(YYYY-MM-DD) — 키는 CHECKLIST_SPECS date id
  heritageRegistered: "" | "yes" | "no";          // 8호 등록문화유산
  seniorHousingInstaller: "" | "yes" | "no";      // 12호 노인복지주택 설치자 소유
  // ── 지자체 조례 재산세 감면 (T-08 ⑤ UI 시니어 담당, 여기는 타입만) ──
  reductionRate: string;           // 감면율 % (예: "25" → 25% → 0.25). 빈 문자열 = 감면 없음
  // ── 공유지분율 (⑤ UI 시니어 담당, 여기는 타입만) ──
  /** 과세기준일 현재 거주 여부 (2027 귀속부터, "" = 아직 답하지 않음) — lib/calc/comprehensive-residence.ts */
  residenceStatus: "" | "resident" | "non_resident" | "unavoidable";
  ownershipRatio: string;          // 지분율 % (예: "70" → 70% → 0.7). 디폴트 "100"(단독)
  // ── 건물·부속토지 소유자 분리 시가표준액 안분 (사례6, ⑤ UI 시니어 담당) ──
  appurtenantSplitEnabled: boolean; // 분리 토글
  appurtenantOwnedPart: string;     // "land" | "building" (디폴트 "land")
  landStdValue: string;             // 당해 토지 시가표준액 (원)
  buildingStdValue: string;         // 당해 건물 시가표준액 (원)
  priorLandStdValue: string;        // 직전 토지 시가표준액 (세부담상한 자동모드용)
  priorBuildingStdValue: string;    // 직전 건물 시가표준액
  // ── 재산세 부과세액 직접입력 (비율 안분 공제 ⓐ, 사례7·8·9) ──
  propertyTaxAmount: string;        // 재산세 부과세액 (원). 빈 문자열 = 자동계산(하위호환)
  // ── 다가구주택 면적안분 (트랙 A, 사례7 이상) ──
  multiFamilyEnabled: boolean;      // 다가구 층별 면적 입력 ON/OFF
  floorUnits: { label: string; area: string; officialValue?: string }[]; // 구별 면적 행 (area = DecimalInput 문자열 · officialValue = T-14 구별 공시가격 CurrencyInput 문자열)
  // ── T-14 2020.2.11. 전 세무서에만 등록한 다가구(부칙<제30404호> §6) — 적용 술어는 lib/calc/comprehensive-rental-multifamily.ts 한 곳(⑤⑧④ 공유) ──
  deemedMultiFamily: boolean;                      // 토글 (유형 1·2호 ∧ multiFamilyEnabled 일 때만 효력)
  deemedNoConversionAfterCutoff: "" | "yes" | "no"; // 2020.2.11. 전부터 본인이 계속 임대(그 뒤 상속·취득·전환·폐업 없음)
  // ── 주택 세부담상한 (직전 공시가격 단일 입력원 — 모드가 표시 제어, 2단계 통합) ──
  priorAssessedValue: string;          // 직전연도 주택공시가격 (원, CurrencyInput 문자열)
  /** 직전연도 6월 1일 현재 거주 여부 (2028 귀속부터 · 자동계산 모드, "" = 아직 답하지 않음) */
  priorResidence: "" | "resident" | "non_resident";
  // ── 주택 세부담상한 경과조치 (2024~2028 귀속 — 영 부칙 제35352호 제6조①) ──
  previousYearHousingBaseTax: string;  // 직전 연도 고지서 주택 재산세 본세 (원). 빈 문자열=미입력(미적용+경고), "0"=직전 과세 없음(신축 등)
}

// ============================================================
// 종합합산 토지 폼 항목
// ============================================================

export interface AggregateLandForm {
  totalOfficialValue: string;   // 공시지가 합산 (원)
  propertyTaxBase: string;      // 재산세 과세표준 (원)
  propertyTaxAmount: string;    // 재산세 부과세액 (원)
  previousYearTotalTax: string; // 전년도 세액 (원, 선택)
}

// ============================================================
// 별도합산 토지 폼 항목
// ============================================================

export interface SeparateLandEntry {
  id: string;
  publicPrice: string;       // 개별공시지가 × 면적 (원)
  propertyTaxBase: string;   // 재산세 과세표준 (원)
  propertyTaxAmount: string; // 재산세 부과세액 (원)
}

// ============================================================
// 토지 필지 폼 (납부할세액 카드 — 종합합산·별도합산 공용, 문자열 UI 필드)
// ============================================================

export interface LandParcelForm {
  id: string;
  jurisdiction: string;            // 시군구 (재산세 관내 합산 그룹)
  name: string;                    // 필지명 (선택)
  jibun: string;                   // 지번 주소 (공시지가 조회용, 선택)
  area: string;                    // 총면적 (㎡, decimal)
  shareRatio: string;              // 지분율 (%, decimal — 기본 "100")
  officialPricePerSqm: string;     // 당해 개별공시지가 (원/㎡)
  priorOfficialPricePerSqm: string; // 직전연도 개별공시지가 (원/㎡, 자동 세부담상한용)
}

/** 토지 입력 방식 — summary(집계 직접입력, 기본) | parcels(필지별 자동계산) */
export type LandInputMode = "summary" | "parcels";
/** 직전연도(세부담상한) 서브모드 — none(생략) | auto(직전 공시지가) | direct(총액 직접입력) */
export type LandPriorMode = "none" | "auto" | "direct";

// ============================================================
// 전체 폼 상태
// ============================================================

export interface ComprehensiveFormData {
  // ── Step 1: 기본 정보 ──
  assessmentYear: string;          // 과세연도 (숫자 입력용 문자열)
  /** 납세의무자 유형 (①) — individual | corporate. 법인 세부 §9② class는 corporateHousingType로 도출 */
  taxpayerType: "individual" | "corporate";
  /** 법인 세부 유형 (시행령 §4의4 자동판정) — corporate일 때 (기본 general_corp, D-4) */
  corporateHousingType: CorporateHousingType;
  /** 공익법인: 직접 공익목적사업용 주택만 보유 (§9②1호ⓐ vs 2호) — 3-state(undefined=미응답) */
  corpHoldsOnlyPublicPurposeHousing?: boolean;
  /** 민간건설임대/도시개발: 민간건설임대 2호↑ + 적격주택만 (§4의4①5·5의2호) — 3-state */
  corpHoldsQualifyingRentalHousingOnly?: boolean;
  /** 사회적기업: 설립목적 + 적격주택만 (§4의4①6호) — 3-state */
  corpMeetsSocialEnterpriseRequirements?: boolean;
  isOneHouseOwner: boolean;
  /** 부부 공동명의 1주택자 특례 (§10의2) — 개인에만 적용, 법인 시 엔진 무시 */
  isJointOwnershipSpecialCase: boolean;
  /** 특례 신청인의 지분율 % (§10의2② 두 방식 비교 — 2027 귀속부터, "" = 미입력) */
  jointApplicantRatio: string;
  /** 부부 공동명의 1주택을 특례 없이 각자 납부 (§8①2호, 2027 귀속부터) */
  isSpouseJointSeparate: boolean;
  birthDate: string;               // 생년월일 YYYY-MM-DD (고령자·신청인 공제용)
  acquisitionDate: string;         // 최초 취득일 YYYY-MM-DD (장기보유·신청인 공제용)
  oneHouseResidenceYears: string;  // 보유기간 중 거주한 만 연수 (2027 귀속부터, "" = 미입력)

  // ── Step 2: 주택 목록 ──
  properties: PropertyEntry[];

  // ── Step 4: 토지 정보 ──
  hasAggregateLand: boolean;       // 종합합산 토지 보유 여부
  landAggregate: AggregateLandForm;
  hasSeparateLand: boolean;        // 별도합산 토지 보유 여부
  landSeparate: SeparateLandEntry[];
  // 필지 모드 (납부할세액 카드 — 집계 입력과 상호배타)
  landAggregateMode: LandInputMode;      // 기본 "summary"
  landSeparateMode: LandInputMode;       // 기본 "summary"
  landAggregateParcels: LandParcelForm[];
  landSeparateParcels: LandParcelForm[];
  landAggregatePriorMode: LandPriorMode; // 기본 "none"
  landSeparatePriorMode: LandPriorMode;
  landSeparatePreviousYearTotalTax: string; // 별도합산 직전연도 총세액 직접입력 (필지 direct 서브모드 · 합계 입력 모드 공용)

  // ── 주택 세부담 상한 (직전 공시가격 단일 입력원 — 2단계 통합) ──
  /** 세부담 상한 모드 — "none"(적용 안 함, 기본) | "auto"(직전 공시가격 자동계산).
   *  직전 세액 직접입력은 §10 분모(종부세+재산세)를 재산세만으론 역산 불가하여 제거. */
  previousYearCapMode: "none" | "auto";
  previousYearAutoIsOneHouse: boolean;    // 자동 모드: 직전연도 1세대1주택 여부 (세대속성)
  previousYearAutoResidenceYears: string; // 자동 모드: 직전연도 6월 1일까지 거주한 만 연수 (2028 귀속부터, "" = 미입력)
  previousYearAutoIsMultiAdjusted: boolean; // 자동 모드: 직전연도 조정대상지역 2주택 (중과세율 분기) — 당해 isMultiHouseInAdjustedArea와 별개

  // ── 연도별 세법 (과세연도 < 2023 일 때만 유효) ──
  /** 조정대상지역 2주택 이상 여부 (구 §9①3호·§10② — 2022 귀속 이하에서만 의미 있음)
   *  2023+ 연도에서는 엔진이 무시 (주택 수 3 이상만 중과)
   */
  isMultiHouseInAdjustedArea: boolean;
}

let itemSeq = 0;
/** 주택 · 토지 항목 id — 순번을 붙여 같은 밀리초에 만들어도 겹치지 않는다(엔진이 id로 주택별 값을 모은다). */
function nextItemId(): string {
  return `${Date.now()}-${++itemSeq}`;
}

function makeProperty(): PropertyEntry {
  return {
    id: nextItemId(),
    assessedValue: "",
    area: "",
    landArea: "",
    location: "metro",
    exclusionType: "none",
    section8para4Type: "none",
    newHouseAcquisitionDate: "",
    inheritanceOpenDate: "",
    inheritanceShareRatio: "",
    regionalLowPriceMetroArea: "",
    specialActAcquisitionDate: "",
    specialActAcquisitionPrice: "",
    specialActAcquisitionStdPrice: "",
    specialActRegion: "",
    specialActDeclared: false,
    rateCountExclusionType: "none",
    rateCountAcquisitionDate: "",
    rateCountAcquisitionPrice: "",
    rateCountCompletionDate: "",
    rateCountAcquisitionStdPrice: "",
    rateCountDeclared: false,
    jibun: "",
    road: "",
    building: "",
    dong: "",
    ho: "",
    rentalRegistrationType: "private_purchase_long",
    isEupMyeonArea: false,
    isThirtyPlusUnits: false,
    rentalRegistrationDate: "",
    businessRegistrationDate: "",
    regulated8NaMode: "auto",
    rentalStartDate: "",
    currentRent: "",
    previousRent: "",
    isInitialContract: true,
    actualRentalYears: "",
    registrationRevokedDate: "",
    unsoldApprovalKind: "",
    unsoldBusinessRegistered: "",
    unsoldBuiltAndOwned: "",
    unsoldFirstPropertyTaxDate: "",
    unsoldOccupiedOver1yNotSupplied: "",
    daycareKind: "",
    daycareHouseholdOperated: "",
    daycareOperatingNow: "",
    daycareNumberDate: "",
    daycareDeemedReason: "",
    isProvidedToEmployee: false,
    employeeDeposit: "",
    employeeExcludedRelation: "",
    heritageRegistered: "",
    seniorHousingInstaller: "",
    section4Facts: {},
    section4Dates: {},
    reductionRate: "",  // 지자체 조례 재산세 감면율 % (빈 문자열 = 감면 없음)
    residenceStatus: "",
    ownershipRatio: "100",  // 공유지분율 % (디폴트 100 = 단독 소유)
    // 사례6: 건물·부속토지 소유자 분리 (디폴트 OFF)
    appurtenantSplitEnabled: false,
    appurtenantOwnedPart: "land",
    landStdValue: "",
    buildingStdValue: "",
    priorLandStdValue: "",
    priorBuildingStdValue: "",
    propertyTaxAmount: "",  // 재산세 부과세액 직접입력 (빈 문자열 = 자동계산)
    multiFamilyEnabled: false,  // 다가구 층별 면적 입력 OFF
    floorUnits: [],              // 구별 면적 행 (빈 배열 = 미입력)
    deemedMultiFamily: false,    // ② initial: T-14 의제 다가구 토글 OFF
    deemedNoConversionAfterCutoff: "",
    // ② initial: 주택 세부담상한 (직전 공시가격 단일 입력원)
    priorAssessedValue: "",
    priorResidence: "",
    // ② initial: 직전 연도 재산세 본세 — 빈 문자열 = 미입력
    previousYearHousingBaseTax: "",
  };
}

const DEFAULT_LAND_AGGREGATE: AggregateLandForm = {
  totalOfficialValue: "",
  propertyTaxBase: "",
  propertyTaxAmount: "",
  previousYearTotalTax: "",
};

export const defaultFormData: ComprehensiveFormData = {
  assessmentYear: String(new Date().getFullYear()),
  taxpayerType: "individual",              // ② initial value
  corporateHousingType: "general_corp",    // ② 법인 선택 시 기본 (D-4) — corp* 플래그는 undefined(3-state)
  isOneHouseOwner: false,
  isJointOwnershipSpecialCase: false,      // ② initial value
  jointApplicantRatio: "",
  isSpouseJointSeparate: false,
  birthDate: "",
  acquisitionDate: "",
  oneHouseResidenceYears: "",
  properties: [makeProperty()],
  hasAggregateLand: false,
  landAggregate: { ...DEFAULT_LAND_AGGREGATE },
  hasSeparateLand: false,
  landSeparate: [],
  landAggregateMode: "summary",
  landSeparateMode: "summary",
  landAggregateParcels: [],
  landSeparateParcels: [],
  landAggregatePriorMode: "none",
  landSeparatePriorMode: "none",
  landSeparatePreviousYearTotalTax: "",
  previousYearCapMode: "none",
  previousYearAutoIsOneHouse: false,
  previousYearAutoResidenceYears: "",
  previousYearAutoIsMultiAdjusted: false,
  isMultiHouseInAdjustedArea: false,
};

// ============================================================
// 스토어 인터페이스
// ============================================================

interface ComprehensiveWizardState {
  currentStep: number;
  formData: ComprehensiveFormData;
  result: ComprehensiveTaxResult | null;

  // ── 네비게이션 ──
  setStep: (step: number) => void;

  // ── 폼 전체 업데이트 ──
  updateFormData: (data: Partial<ComprehensiveFormData>) => void;

  // ── 주택 목록 액션 ──
  /** 새 주택을 추가하고 그 id를 반환 (UI 자동 모달 오픈용) */
  addProperty: () => string;
  removeProperty: (id: string) => void;
  updateProperty: (id: string, data: Partial<PropertyEntry>) => void;

  // ── 별도합산 토지 목록 액션 ──
  addSeparateLand: () => void;
  removeSeparateLand: (id: string) => void;
  updateSeparateLand: (id: string, data: Partial<SeparateLandEntry>) => void;

  // ── 토지 필지 액션 (kind: aggregate | separate) ──
  /** 새 필지를 추가하고 그 id를 반환 (UI 자동 모달 오픈용 — addProperty 패턴) */
  addLandParcel: (kind: "aggregate" | "separate") => string;
  removeLandParcel: (kind: "aggregate" | "separate", id: string) => void;
  updateLandParcel: (kind: "aggregate" | "separate", id: string, data: Partial<LandParcelForm>) => void;

  // ── 결과 ──
  setResult: (result: ComprehensiveTaxResult | null) => void;

  // ── 초기화 ──
  reset: () => void;
}

// ============================================================
// 스토어 생성
// ============================================================

/**
 * ③ normalize — 구 sessionStorage·옛 이력 입력에 없는 신규 필드 보정·레거시 값 매핑.
 * persist rehydrate와 이력 재개(`lib/calc/history-resume-entry.ts`)가 **같은 leaf**를 쓴다 — 두 벌이면 갈라진다.
 * 입력 객체는 건드리지 않고 사본을 돌려준다.
 */
export function normalizeComprehensiveFormData(raw: ComprehensiveFormData): ComprehensiveFormData {
  const fd: ComprehensiveFormData = { ...raw };
  fd.isMultiHouseInAdjustedArea =
    fd.isMultiHouseInAdjustedArea ?? false;
  // taxpayerType: 레거시 4-value → 2-value + corporateHousingType 매핑 (도출 class 동일 → 세액 불변)
  const legacyTp = fd.taxpayerType as string | undefined;
  if (legacyTp === "corporate_special") {
    fd.taxpayerType = "corporate";
    fd.corporateHousingType =
      fd.corporateHousingType ?? "general_corp";
  } else if (legacyTp === "corporate_general") {
    fd.taxpayerType = "corporate";
    fd.corporateHousingType =
      fd.corporateHousingType ?? "public_housing_operator";
  } else if (legacyTp === "corporate_public") {
    fd.taxpayerType = "corporate";
    fd.corporateHousingType =
      fd.corporateHousingType ?? "public_interest_corp";
    // 구 corporate_public = "공익법인 + 공익목적주택만 아님(=§9②2호)" → false가 동일 class(corporate_public)·세액 보존.
    // undefined로 두면 정상 선택했던 레거시 사용자를 C-15가 불필요 차단 (의도적 false).
    fd.corpHoldsOnlyPublicPurposeHousing =
      fd.corpHoldsOnlyPublicPurposeHousing ?? false;
  } else {
    fd.taxpayerType = legacyTp === "corporate" ? "corporate" : "individual";
  }
  // corporateHousingType 필수 필드 보정 (구 세션·개인 경로 안전 기본 — 3중 일치)
  fd.corporateHousingType =
    fd.corporateHousingType ?? "general_corp";
  // isJointOwnershipSpecialCase: 구 세션 복원 시 undefined → false 폴백 (3중 일치)
  fd.isJointOwnershipSpecialCase =
    fd.isJointOwnershipSpecialCase ?? false;
  fd.isSpouseJointSeparate = fd.isSpouseJointSeparate ?? false;
  fd.jointApplicantRatio = fd.jointApplicantRatio ?? "";
  fd.oneHouseResidenceYears = fd.oneHouseResidenceYears ?? "";
  // §8④ per-property 신규 필드: 구 세션 복원 시 undefined → 기본값 (3중 일치)
  if (Array.isArray(fd.properties)) {
    fd.properties = fd.properties.map((p) => ({
      ...p,
      section8para4Type: p.section8para4Type ?? "none",
      newHouseAcquisitionDate: p.newHouseAcquisitionDate ?? "",
      inheritanceOpenDate: p.inheritanceOpenDate ?? "",
      inheritanceShareRatio: p.inheritanceShareRatio ?? "",
      regionalLowPriceMetroArea: p.regionalLowPriceMetroArea ?? "",
      specialActAcquisitionDate: p.specialActAcquisitionDate ?? "",
      specialActAcquisitionPrice: p.specialActAcquisitionPrice ?? "",
      specialActAcquisitionStdPrice: p.specialActAcquisitionStdPrice ?? "",
      specialActRegion: p.specialActRegion ?? "",
      specialActDeclared: p.specialActDeclared ?? false,
      rateCountExclusionType: p.rateCountExclusionType ?? "none",
      rateCountAcquisitionDate: p.rateCountAcquisitionDate ?? "",
      rateCountAcquisitionPrice: p.rateCountAcquisitionPrice ?? "",
      rateCountCompletionDate: p.rateCountCompletionDate ?? "",
      rateCountAcquisitionStdPrice: p.rateCountAcquisitionStdPrice ?? "",
      rateCountDeclared: p.rateCountDeclared ?? false,
      // 서식 표시 전용 — 구 세션 누락 시 빈문자열
      landArea: p.landArea ?? "",
      // ③ normalize: 지자체 조례 재산세 감면율 — 구 세션 누락 시 빈문자열 (감면 없음)
      reductionRate: p.reductionRate ?? "",
      // ③ normalize: 옛 이력은 「아직 답하지 않음」 — 2027 귀속이면 다시 묻는다
      residenceStatus: p.residenceStatus ?? "",
      ownershipRatio: p.ownershipRatio ?? "100",
      // ③ normalize: 사례6 건물·부속토지 분리 — 구 세션 누락 시 기본값
      appurtenantSplitEnabled: p.appurtenantSplitEnabled ?? false,
      appurtenantOwnedPart: p.appurtenantOwnedPart ?? "land",
      landStdValue: p.landStdValue ?? "",
      buildingStdValue: p.buildingStdValue ?? "",
      priorLandStdValue: p.priorLandStdValue ?? "",
      priorBuildingStdValue: p.priorBuildingStdValue ?? "",
      // ③ normalize: 재산세 부과세액 직접입력 — 구 세션 누락 시 빈문자열(자동계산)
      propertyTaxAmount: p.propertyTaxAmount ?? "",
      // ③ normalize: 다가구주택 면적안분 (트랙 A) — 구 세션 누락 시 기본값
      multiFamilyEnabled: p.multiFamilyEnabled ?? false,
      floorUnits: p.floorUnits ?? [],
      // ③ normalize: T-14 의제 다가구 — 구 세션 누락 시 OFF(현행 판정 불변)
      deemedMultiFamily: p.deemedMultiFamily ?? false,
      deemedNoConversionAfterCutoff: p.deemedNoConversionAfterCutoff ?? "",
      // ③ normalize: 주택 세부담상한 (직전 공시가격 단일 입력원) — 구 세션 누락 시 기본값
      priorAssessedValue: p.priorAssessedValue ?? "",
      priorResidence: p.priorResidence ?? "",
      // ③ normalize: 직전 연도 재산세 본세(경과조치) — 구 세션·옛 이력 누락 시 빈 문자열(미입력)
      previousYearHousingBaseTax: p.previousYearHousingBaseTax ?? "",
      // ③ normalize: 읍·면 지역 여부 (existing_rental §3①3호 전용) — 구 세션 누락 시 false
      isEupMyeonArea: p.isEupMyeonArea ?? false,
      // ③ normalize: 30호 이상 여부 (§3①1·2·7·8호 공시가격 tier) — 구 세션 누락 시 false
      isThirtyPlusUnits: p.isThirtyPlusUnits ?? false,
      // ③ normalize: 기타 합산배제(시행령 §4) — 구 세션 누락 시 「아직 답하지 않음」
      unsoldApprovalKind: p.unsoldApprovalKind ?? "",
      unsoldBusinessRegistered: p.unsoldBusinessRegistered ?? "",
      unsoldBuiltAndOwned: p.unsoldBuiltAndOwned ?? "",
      unsoldFirstPropertyTaxDate: p.unsoldFirstPropertyTaxDate ?? "",
      unsoldOccupiedOver1yNotSupplied: p.unsoldOccupiedOver1yNotSupplied ?? "",
      daycareKind: p.daycareKind ?? "",
      daycareHouseholdOperated: p.daycareHouseholdOperated ?? "",
      daycareOperatingNow: p.daycareOperatingNow ?? "",
      daycareNumberDate: p.daycareNumberDate ?? "",
      daycareDeemedReason: p.daycareDeemedReason ?? "",
      employeeDeposit: p.employeeDeposit ?? "",
      employeeExcludedRelation: p.employeeExcludedRelation ?? "",
      section4Facts: p.section4Facts ?? {},
      section4Dates: p.section4Dates ?? {},
      heritageRegistered: p.heritageRegistered ?? "",
      seniorHousingInstaller: p.seniorHousingInstaller ?? "",
      // 레거시 유형 — 건설사업자 미분양은 같은 §4①3호(미분양주택)로 합치고, 종교단체(§4①6호 2012.2.2. 삭제)는 합산배제 미신청으로 돌린다
      exclusionType:
        (p.exclusionType as string) === "developer_unsold"
          ? "unsold_housing"
          : (p.exclusionType as string) === "religious"
            ? "none"
            : p.exclusionType,
    }));
  }
  // ── 세부담상한 2단계 통합 마이그레이션 (comprehensive-prior-year-2step) ──
  //   구 auto: previousYearAutoHouseValues[i]→properties[i].priorAssessedValue,
  //     previousYearAutoAssessedValue→properties[0].priorAssessedValue(1주택)로 흡수.
  //   구 direct/미설정 → "none"(직전 세액은 종부세+재산세 합계라 재산세만으론 역산 불가
  //     → 세부담상한 미적용이 안전). 신규 기본도 "none".
  const legacyFd = fd as unknown as Record<string, unknown>;
  const legacyCapMode = legacyFd.previousYearCapMode as string | undefined;
  const legacyAutoHouseValues = legacyFd.previousYearAutoHouseValues as
    | string[]
    | undefined;
  const legacyAutoAssessed = legacyFd.previousYearAutoAssessedValue as
    | string
    | undefined;
  if (legacyCapMode === "auto" && Array.isArray(fd.properties)) {
    fd.properties = fd.properties.map((p, i) => {
      if (p.priorAssessedValue) return p; // 이미 입력된 직전공시 우선
      const migrated = legacyAutoHouseValues?.[i] || (i === 0 ? legacyAutoAssessed : undefined);
      return migrated ? { ...p, priorAssessedValue: migrated } : p;
    });
    fd.previousYearCapMode = "auto";
  } else {
    fd.previousYearCapMode = "none";
  }
  fd.previousYearAutoIsOneHouse =
    fd.previousYearAutoIsOneHouse ?? false;
  fd.previousYearAutoResidenceYears = fd.previousYearAutoResidenceYears ?? "";
  fd.previousYearAutoIsMultiAdjusted =
    fd.previousYearAutoIsMultiAdjusted ?? false;
  // 구 제거 필드 정리 (타입에서 사라짐 — 잔존 시 무시되나 명시 삭제)
  delete legacyFd.previousYearTotalTax;
  delete legacyFd.previousYearAutoAssessedValue;
  delete legacyFd.previousYearAutoHouseValues;
  // 토지 필지 모드 — 구 세션 누락 시 집계 모드 보존 (기존 동작)
  fd.landAggregateMode = fd.landAggregateMode ?? "summary";
  fd.landSeparateMode = fd.landSeparateMode ?? "summary";
  fd.landAggregateParcels = fd.landAggregateParcels ?? [];
  fd.landSeparateParcels = fd.landSeparateParcels ?? [];
  fd.landAggregatePriorMode = fd.landAggregatePriorMode ?? "none";
  fd.landSeparatePriorMode = fd.landSeparatePriorMode ?? "none";
  fd.landSeparatePreviousYearTotalTax =
    fd.landSeparatePreviousYearTotalTax ?? "";
  return fd;
}

export const useComprehensiveWizardStore = create<ComprehensiveWizardState>()(
  persist(
    (set) => ({
      currentStep: 0,
      formData: defaultFormData,
      result: null,

      setStep: (step) => set({ currentStep: step }),

      updateFormData: (data) =>
        set((state) => ({ formData: { ...state.formData, ...data } })),

      addProperty: () => {
        const newProperty = makeProperty();
        set((state) => ({
          formData: {
            ...state.formData,
            properties: [...state.formData.properties, newProperty],
          },
        }));
        return newProperty.id;
      },

      removeProperty: (id) =>
        set((state) => ({
          formData: {
            ...state.formData,
            properties: state.formData.properties.filter((p) => p.id !== id),
          },
        })),

      updateProperty: (id, data) =>
        set((state) => ({
          formData: {
            ...state.formData,
            properties: state.formData.properties.map((p) =>
              p.id === id ? { ...p, ...data } : p,
            ),
          },
        })),

      addSeparateLand: () =>
        set((state) => ({
          formData: {
            ...state.formData,
            landSeparate: [
              ...state.formData.landSeparate,
              {
                id: nextItemId(),
                publicPrice: "",
                propertyTaxBase: "",
                propertyTaxAmount: "",
              },
            ],
          },
        })),

      removeSeparateLand: (id) =>
        set((state) => ({
          formData: {
            ...state.formData,
            landSeparate: state.formData.landSeparate.filter((l) => l.id !== id),
          },
        })),

      updateSeparateLand: (id, data) =>
        set((state) => ({
          formData: {
            ...state.formData,
            landSeparate: state.formData.landSeparate.map((l) =>
              l.id === id ? { ...l, ...data } : l,
            ),
          },
        })),

      addLandParcel: (kind) => {
        const key = kind === "aggregate" ? "landAggregateParcels" : "landSeparateParcels";
        const newParcel: LandParcelForm = {
          id: nextItemId(),
          jurisdiction: "",
          name: "",
          jibun: "",
          area: "",
          shareRatio: "100",
          officialPricePerSqm: "",
          priorOfficialPricePerSqm: "",
        };
        set((state) => ({
          formData: { ...state.formData, [key]: [...state.formData[key], newParcel] },
        }));
        return newParcel.id;
      },

      removeLandParcel: (kind, id) =>
        set((state) => {
          const key = kind === "aggregate" ? "landAggregateParcels" : "landSeparateParcels";
          return {
            formData: {
              ...state.formData,
              [key]: state.formData[key].filter((p) => p.id !== id),
            },
          };
        }),

      updateLandParcel: (kind, id, data) =>
        set((state) => {
          const key = kind === "aggregate" ? "landAggregateParcels" : "landSeparateParcels";
          return {
            formData: {
              ...state.formData,
              [key]: state.formData[key].map((p) => (p.id === id ? { ...p, ...data } : p)),
            },
          };
        }),

      setResult: (result) => set({ result }),

      reset: () => {
        if (typeof window !== "undefined") {
          sessionStorage.removeItem("comprehensive-tax-wizard");
        }
        set({ currentStep: 0, formData: defaultFormData, result: null });
      },
    }),
    {
      name: "comprehensive-tax-wizard",
      storage: createJSONStorage(() => {
        if (typeof window !== "undefined") return sessionStorage;
        return {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        };
      }),
      // result·currentStep은 sessionStorage 제외 — 민감정보 보호 + Date 직렬화 오류 방지 + 재진입 시 항상 첫 스텝.
      partialize: (state) => ({
        formData: state.formData,
      }),
      // ③ normalize fallback — 구 sessionStorage에 없는 신규 필드 보정
      onRehydrateStorage: () => (state) => {
        // 재진입·새로고침 시 항상 첫 스텝부터 (구 sessionStorage 잔존 currentStep 무시).
        if (state) state.currentStep = 0;
        if (state && state.formData) {
          state.formData = normalizeComprehensiveFormData(state.formData);
          // currentStep 5단계→4단계 재매핑: 구 4(세부담상한)·5(결과) → 3(토지, 마지막 입력)
          if (typeof state.currentStep === "number" && state.currentStep >= 4) {
            state.currentStep = 3;
          }
        }
      },
    },
  ),
);

export { makeProperty };
