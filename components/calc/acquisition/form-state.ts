/**
 * 취득세 마법사 폼 상태 — 보유 주택 행(OwnedHouseInfo)·폼 상태(FormState)·초기값(INITIAL_FORM).
 *
 * `shared.ts`(757줄)에서 나눴다(2026-12-16). 기존 import 경로(`./shared`)는 `shared.ts`의 재수출로 유지된다.
 */

import type { DeemedAssetBucketRow } from "./shared";
import type { AcquiredHouseExclusionCode } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import type { RentalRegistrationType } from "@/lib/tax-engine/types/acquisition-rental.types";
import type { RentalUnitKind } from "@/lib/tax-engine/types/acquisition-rental.types";
import type { ReplacementBasisKind } from "@/lib/tax-engine/types/acquisition-replacement.types";
import type { ReplacementPath } from "@/lib/tax-engine/types/acquisition-replacement.types";
import type { ReplacementRegion } from "@/lib/tax-engine/types/acquisition-replacement.types";
import type { ReplacementStartKind } from "@/lib/tax-engine/types/acquisition-replacement.types";
import type { UrbanRedevProject } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevClause } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevOwnerStatus } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevImproveMethod } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevHousehold } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { AgriFacilityKind } from "@/lib/tax-engine/types/acquisition-agri.types";
import type { SeominHousehold } from "@/lib/tax-engine/types/acquisition-seomin.types";
import { INITIAL_VETERAN_CALAMITY } from "./form-state-veteran-calamity";
import type { VeteranCalamityFormFields } from "./form-state-veteran-calamity";
import { INITIAL_LOCAL_REDUCTIONS } from "./form-state-local-reductions";
import { INITIAL_BUSINESS_REDUCTIONS, type BusinessReductionFormFields } from "./form-state-business-reductions";
import type { LocalReductionFormFields } from "./form-state-local-reductions";
// ============================================================
// 보유 주택 정보 (주택 현황 Step에서 배열로 관리)
// ============================================================

export interface OwnedHouseInfo {
  id: string;
  standardValue: string;      // 시가표준액 (원)
  propertyType: string;       // "housing" | "officetel" | "right" | "subscription_right"
  acquisitionDate: string;    // 취득일 (YYYY-MM-DD)
  /**
   * 매매·분양계약일 (입주권·분양권·오피스텔 행, 선택) — 법률 제17473호 부칙 제7조:
   * 2020.8.12. 전 계약분은 취득일이 그 이후여도 주택 수에 넣지 않는다
   */
  contractDate: string;
  isRegulated: boolean;       // 조정대상지역 여부
  /** 상속주택인지 (5년 미경과 제외 규칙 적용) */
  isInherited: boolean;
  inheritanceDate: string;    // 상속개시일 (상속 주택인 경우)
  ownershipShare: string;     // 지분율 (0~1, 기본 "1")
  coOwnersAllInHousehold: boolean; // 공동소유자 모두 동일 세대 여부
  /** 한시 특례 해당 여부 (2024.1.10~2027.12.31) */
  isHansiBenefit: boolean;
  hansiBenefitType: string;   // "new_build" | "lease_registered" | "unsold_apt" | ""
  /**
   * 오피스텔 행 한시 특례 사실 (§28의4⑥8·9호) — 주택 행에는 쓰지 않는다. 선언 토글·유형은 위 `isHansiBenefit`·
   * `hansiBenefitType`(오피스텔은 new_build=8호 / lease_registered=9호)를 그대로 쓰고, 수도권 여부는 `isMetropolitanRegion`을 쓴다.
   */
  officeApprovalDate: string;       // 8호 사용승인일 (YYYY-MM-DD)
  officeExclusiveAreaSqm: string;   // 전용면적 (㎡)
  officeAcquisitionValue: string;   // 취득당시가액 (원)
  officeLeaseRegisteredDate: string; // 9호 임대주택 등록일 (YYYY-MM-DD)
  officeLeaseObligationViolated: boolean; // 9호 단서 — 임대의무기간 중 임대 외 용도·매각·증여·말소
  /** 주된 상속자 판정 관련 */
  shareInInheritance: string; // 본인 지분
  maxShareInInheritors: string; // 최대 지분
  /** 지분이 가장 큰 상속인이 두 명 이상(동순위) — §28의4⑤ 후단 */
  tieInMaxShare: boolean;
  /** 본인이 그 주택에 거주 (§28의4⑤1호) */
  isResident: boolean;
  /** 다른 동순위 상속인이 그 주택에 거주 (§28의4⑤1호) */
  otherTiedHeirResides: boolean;
  /** 최연장자 (§28의4⑤2호 — 거주자가 둘 이상이면 거주자 중, 없으면 동순위 상속인 중) */
  isOldest: boolean;
  isMetropolitanRegion: boolean; // 수도권 여부 (1억/2억 한도)
  isUrbanRegenArea: boolean;  // 정비구역 여부
  /** 취득자의 배우자 소유 주택 — 혼인 전 분양권으로 취득 시 배우자의 혼인 전 주택 제외 (시행령 §28의4⑥6호) */
  ownedBySpouse: boolean;
  /**
   * 주택 수 산정일과 같은 날 취득 — 취득하는 주택 뒤에 취득한 것으로 정함 (시행령 §28의4③
   * 「동시에 2개 이상 취득하는 경우에는 납세의무자가 정하는 바에 따라 순차적으로 취득하는 것으로 본다」)
   */
  sameDayOrderAfterPending: boolean;
}

export function createOwnedHouseInfo(id: string): OwnedHouseInfo {
  return {
    id,
    standardValue: "",
    propertyType: "housing",
    acquisitionDate: "",
    contractDate: "",
    isRegulated: false,
    isInherited: false,
    inheritanceDate: "",
    ownershipShare: "1",
    coOwnersAllInHousehold: true,
    isHansiBenefit: false,
    hansiBenefitType: "",
    officeApprovalDate: "",
    officeExclusiveAreaSqm: "",
    officeAcquisitionValue: "",
    officeLeaseRegisteredDate: "",
    officeLeaseObligationViolated: false,
    shareInInheritance: "1",
    maxShareInInheritors: "1",
    tieInMaxShare: false,
    isResident: false,
    otherTiedHeirResides: false,
    isOldest: false,
    isMetropolitanRegion: false,
    isUrbanRegenArea: false,
    ownedBySpouse: false,
    sameDayOrderAfterPending: false,
  };
}

// ============================================================
// 폼 상태 — 18 필드 → ~78 필드 (P5UI-1)
// ============================================================

export interface FormState extends VeteranCalamityFormFields, LocalReductionFormFields, BusinessReductionFormFields {
  // ─── [기존] 기본 정보 ───
  propertyType: string;
  acquisitionCause: string;
  acquiredBy: string;
  /** 시행령 §22 비영리사업자 해당 — 상속 외 무상취득 2.8%(§11①2호 단서). 비영리법인 선택 시만 표시·전송 */
  isNonprofitBusinessOperator: boolean;
  /** 법인 합병·분할에 따른 취득(§11⑤) */
  isMergerOrDivision: boolean;
  /** 차량·기계장비·선박·항공기 종류(지방세법 §12①) — 물건 유형과 맞는 값만 표시·전송 */
  nonRealtyKind: string;
  /** 차량·기계장비 — 시가표준액보다 적은 신고가액을 인정하는 사유(영 §18의3①). "" = 해당 없음 */
  vehiclePriceException: string;
  /** 자동차 상속 — 사용할 수 없는 차량의 비과세 사유(§9⑦). "" = 해당 없음 */
  inheritedVehicleExempt: string;
  vehicleDeregistrationDate: string;
  hasOverseasHeir: boolean;
  /** 외국에 주소를 둔 피상속인 — 상속 신고·말소등록 기한 9개월(§9⑦·§20①) */
  hasOverseasDecedent: boolean;
  reportedPrice: string;
  marketValue: string;
  standardValue: string;
  encumbrance: string;
  constructionCost: string;
  houseCountAfter: string;
  isRegulatedArea: boolean;
  isLuxuryProperty: boolean;
  isRelatedParty: boolean;
  isFirstHome: boolean;
  /** 지특법 §36의5 출산·양육 감면 신청 */
  isBirthChildcare: boolean;
  /** 자녀 출산일 (YYYY-MM-DD) */
  childBirthDate: string;
  /** 영 §17의4① 1가구 1주택 (취득일부터 3개월 내 포함) */
  birthOneHomeHousehold: boolean;
  /** 지특법 §36의4 전세사기피해자 감면 */
  isJeonseFraudVictim: boolean;
  isMetropolitan: boolean;
  areaSqm: string;
  balancePaymentDate: string;
  registrationDate: string;
  contractDate: string;
  usageApprovalDate: string;
  // 소재지 (공시가격 조회용)
  jibun: string;
  road: string;
  building: string;
  /** 선택한 동(예: "201동") — 공동주택 시가표준액 조회 세대 식별용 (UI 전용, 엔진 미전송) */
  dong: string;
  /** 선택한 호(예: "3204") — 공동주택 시가표준액 조회 세대 식별용 (UI 전용, 엔진 미전송) */
  ho: string;

  // ─── [P4] 부가세·감면 정밀화 ───
  /** 수도권 외 도시지역 외 읍·면 지역 — 농특세 100㎡ 한도 */
  isRuralRegion: boolean;
  /** 생애최초 소형주택 (감면 한도 300만원) */
  isSmallHouseFirstHome: boolean;
  /** 생애최초 인구감소지역 주택 (지특법 §36의3①1호 라목 · 2026.1.1. 이후 취득) */
  isDepopulationAreaFirstHome: boolean;
  /** 지특법 §36의3①1호 바목 취득일 현재 40세 미만 — 2027.1.1. 이후 취득분만 300만원 한도 */
  isUnder40FirstHome: boolean;
  /** 지특법 §36의3① 생애최초 대상 건물이 「주택법」 §2 4호 오피스텔 (2027.1.1.~) */
  isOfficetelFirstHome: boolean;
  /** 종전 지특법 §36의3①(2022.6.20. 이전 취득) — 부부 합산소득 7천만원 이하 */
  firstHomeIncomeWithin70M: boolean;

  // ─── [P1] 다주택·중과 정밀화 ───
  /** 정비구역 소재 여부 (재개발·재건축·소규모정비) */
  isUrbanRegenerationArea: boolean;
  /** 일시적 2주택 여부 */
  isTemporaryTwoHouse: boolean;
  /** 종전 주택 취득일 */
  previousHouseAcquisitionDate: string;
  /** 종전 주택 소재 지역 */
  previousHouseRegion: string; // "regulated" | "non_regulated" | ""
  /** 신규 주택 소재 지역 */
  newHouseRegion: string; // "regulated" | "non_regulated" | ""
  /** 전체 주택 시가표준액 (지분/부속토지 1억/2억 이하 판정용) */
  wholeHouseStandardValue: string;
  /** 수도권 여부 (1억/2억 한도 결정) */
  isMetropolitanRegion: boolean;

  // ─── [P1] 부담부증여·무상취득 관계 ───
  /** 무상취득 단서·부담부증여 §7⑫ 단서 — 수증자 관점 증여자 신분 (단일 소스) */
  giftorRelation: string; // "spouse" | "lineal_ascendant" | "lineal_ascendant_spouse" | "lineal_descendant" | "lineal_descendant_step" | "other" | ""
  /** 배우자·직계존비속 부담부증여 — 취득자 본인의 소득·재산으로 인수한 채무를 갚을 수 있음이 증명되는지 (지법 §7⑪4호) */
  giftDebtRepaymentProven: boolean;
  /** 증여자가 1세대 1주택자인지 */
  giftorIs1HHHolder: boolean;

  /** 매매 — 매도인이 배우자·직계존비속인지(지법 §7⑪ 증여 간주). "" = 해당 없음 */
  saleSellerRelation: string; // "spouse" | "lineal_ascendant" | "lineal_descendant" | ""
  /** 배우자·직계존비속 매매 — 지급이 증명되는 금액(지법 §7⑪4호). 비우면 전체 증여 */
  saleProvenPayment: string;
  /** 주택의 부속토지만 취득 — 저가 거래 차액을 전체 주택으로 환산(영 §11의3·§18의2) */
  isHouseLandOnly: boolean;
  /** 부속토지만 — 신축·증축한 주택의 건물 소유자(배우자·직계 포함)가 취득(§11④) */
  isHouseLandBuildingOwner: boolean;

  // ─── [P1 v3] §13의2④ 조정지역 지정 전 계약 보호 ───
  /** 계약일이 조정지역 지정고시일 이전인지 */
  contractDateBeforeRegulation: boolean;
  /** 조정대상지역 지정고시일 */
  regulationDesignationDate: string;
  /** 계약금 지급 증빙 보유 여부 — §13의2④·법률 제17473호 부칙 제6조 단서 공용 */
  hasContractDepositProof: boolean;

  // ─── [E-6] 법률 제17473호 부칙 제6조 (2020.7.10. 이전 매매계약) ───
  /** 매매계약일(공동주택 분양계약일 포함) — 주택 매매만. 연부취득이면 `installmentContractDate`를 쓴다 */
  saleContractDate: string;
  /** 매매계약 당시 1세대가 국내에 주택을 1개 이상 소유 (개인) */
  ownedHouseAtSaleContract: boolean;
  /** 그 계약이 공동주택 분양계약 — 법률 제16855호 부칙 제14조 기한 3년(매매 3개월). 2020.1.1. 전 계약만 */
  isApartmentPresaleContract: boolean;

  // ─── [P1 v3] 사치성 + 대도시 법인 중복 (§13⑦) ───
  /** 대도시 법인 중과 (§13②) 적용 여부 */
  isCorpMetroSurcharge: boolean;
  /** 사치성 재산 유형 */
  luxuryType: string; // "villa" | "golf_course" | "luxury_housing" | "luxury_entertainment" | "luxury_vessel" | ""

  // ─── [P2] 법인·공장 중과 ───
  /** 과밀억제권역 소재 여부 */
  isMetropolitanCongestion: boolean;
  /** 본점·주사무소 신증축 용도 */
  isHeadquarterNewBuild: boolean;
  /** 비도시형 공장 신증설 */
  isNonUrbanFactory: boolean;
  /** 비도시형 공장 구성요소 */
  factoryComponent: string; // "land" | "building" | "combined" | ""
  /** 법인 설립·전입 후 5년 이내 */
  isWithin5YearsOfEstablishment: boolean;
  /** 중과제외업종 */
  excludedBusinessType: string; // "infrastructure" | "bank" | ... | ""
  /** 휴면법인 인수 여부 */
  isDormantCorpAcquisition: boolean;
  /** 휴면법인 유형 */
  dormantCorpType: string; // "dissolved" | "deemed_dissolved" | "closed" | ...

  // ─── [P2] 세율특례 §15 ───
  /** 세율특례 사유 */
  specialRateType: string; // "redemption" | "inheritance_one_house" | ...
  /** 상속 1가구 1주택 */
  isOneHouseHousehold: boolean;
  /** 상속 자경농지 */
  isSelfCultivatedFarmlandInheritance: boolean;

  // ─── [P2] 자경농지 50% 감면 ───
  /** 2년 이상 영농 종사자 */
  isSelfCultivatedFarmer: boolean;
  /** 영농 종사 연수 */
  farmingYears: string;
  /** 취득 농지 면적 (㎡) — 지특령 §3②3호 면적 한도(기존 소유와 합계 3만㎡·농업진흥지역 20만㎡) 판정 */
  farmlandArea: string;
  /** 농지 소재지에서 거주지까지 거리 (km) */
  farmlandLocationDistance: string;
  /** [R3-12] 농지 소재 시·군·구 또는 인접 시·군·구 거주 (§3①2호 OR 거리요건) */
  residesInSameOrAdjacentJurisdiction: boolean;
  /** §6① 후계농업경영인·청년창업형 후계농업경영인 (2년 영농 요건 대신) */
  isSuccessorFarmer: boolean;
  /** 지특령 §3①3호 직전 연도 농업 외 종합소득금액 기준 미만 */
  nonFarmIncomeBelowLimit: boolean;
  /** 지특령 §3②1호 농지가 도시지역(개발제한구역·녹지지역 제외) 밖 */
  farmlandOutsideUrbanArea: boolean;
  /**
   * 지특령 §3②3호 농지 지목 — 논·밭·과수원(3만㎡·진흥 20만㎡) / 목장용지(25만㎡). 물건 유형 「토지」는 임야로 본다
   * (`resolveSelfCultivationLandKind` — 화면·④·⑧ 단일 술어).
   */
  selfCultivationLandKind: "field" | "pasture";
  /** 지특령 §3②3호 본인·배우자가 이미 소유한, 취득 토지와 같은 지목의 면적 (㎡, 없으면 0) */
  existingFarmlandArea: string;
  /** 지특령 §3②3호 괄호 농업진흥지역 안의 논·밭·과수원 */
  isFarmlandPromotionArea: boolean;

  // ─── 민간임대사업자 취득세 감면(지특법 §31·§31의3·§177의2) — 칸 가시성은 `isRentalReductionVisible`(shared.ts) ───
  /** 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isPrivateRentalReduction: boolean;
  /** 임대사업자 등록 유형 — 미선택 "" */
  rentalRegistrationType: "" | RentalRegistrationType;
  /** 임대사업자 등록일(YYYY-MM-DD) — 기한은 엔진이 날짜로 판정 */
  rentalRegistrationDate: string;
  /** 임대사업자등록 신청일 — 장기일반 + 아파트 + 2022.1.1. 이후 취득 + 분양 경로만 */
  rentalRegistrationApplyDate: string;
  /** 사업계획승인(주택법 §15)·건축허가(건축법 §11)를 받은 날 — 토지 경로만 */
  rentalPermitDate: string;
  /** 대상 구분 — 물건 유형·경로에 맞지 않는 저장값은 `resolveRentalUnitKind`가 미선택으로 읽는다 */
  rentalUnitKind: "" | RentalUnitKind;
  /** ② 경로 — 건축주로부터 최초 분양(2025.1.1.~ 실제 입주한 사실 없는 최초 유상거래) 확인 */
  rentalFirstFromBuilder: boolean;
  /** 60㎡ 초과 85㎡ 이하 — 장기임대주택 20호 이상(취득·보유 합산) */
  rentalLongTerm20Units: boolean;
  /** ② 경로 + 2015.7.24. 전 취득 — 주택거래신고지역 소재 여부(미입력 ""과 아니오 "no"를 구분) */
  rentalInHousingTradeReportArea: "" | "yes" | "no";
  /** §177의2 — 1년 이내 동일 소유자·연접 부동산 취득세 합계(원). 미입력 ""과 없음 "0"을 구분 */
  minTaxSameOwnerPriorTax: string;

  // ─── 토지수용 등 대체취득 감면(지특법 §73) — 칸 가시성은 `replacementFieldFlags`(lib/calc) · 카드 노출은 `isReplacementReductionVisible`(shared.ts) ───
  /** 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isReplacementReduction: boolean;
  /** §73① 대체취득 / §73③ 환매권 행사 매수 — 미선택 "" */
  replacementPath: "" | ReplacementPath;
  /** 기간의 시기 종류 — 미선택 "" */
  replacementStartKind: "" | ReplacementStartKind;
  /** 사업인정고시일 또는 그 전 협의매수 계약일(YYYY-MM-DD) */
  replacementStartDate: string;
  /** 보상금 합계(원) — 미입력 ""과 "0"을 구분 */
  replacementCompensationTotal: string;
  /** 이미 다른 대체취득에 충당한 보상금(원) — 미입력 ""과 없음 "0"을 구분 */
  replacementCompensationUsed: string;
  /** 「보상금을 마지막으로 받은 날」과 괄호 예외 3종 — 실값 기본 last_payment */
  replacementBasisKind: ReplacementBasisKind;
  replacementBasisDate: string;
  /** 매매·공매·교환: 대체 부동산 계약일 · 신축: 건축허가일 */
  replacementContractDate: string;
  /** 건축 중인 주택 분양(주택 매매만) */
  replacementIsPresale: boolean;
  replacementPresaleDate: string;
  replacementRegion: "" | ReplacementRegion;
  /** 연접 시·도·그 밖 지역의 지정지역 소재 — 미입력 ""과 아니오 "no"를 구분 */
  replacementInDesignatedArea: "" | "yes" | "no";
  /** 농지 — 자경농민 요건 충족(2년 기한) */
  replacementIsSelfFarmer: boolean;
  /** 종전 부동산 기준 부재부동산 소유자 — 미선택 "" */
  replacementAbsentee: "" | "yes" | "no";
  /** 2018.12.31. 이전 취득 — 사실상 취득가격 입증 취득 여부(미선택 "") */
  replacementPriceProven: "" | "yes" | "no";
  /** 2018.12.31. 이전 + 입증 아님 — 사업인정고시일 현재 종전 부동산 시가표준액(원) */
  replacementOldStandardValue: string;

  // ─── 주거환경개선·재개발 감면(지특법 §74④⑤) — 칸 가시성은 `urbanRedevFieldFlags`(lib/calc) · 카드 노출은 `isUrbanRedevReductionVisible`(shared.ts) ───
  /** 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isUrbanRedevReduction: boolean;
  /** ④ 주거환경개선사업 / ⑤ 재개발사업 — 미선택 "" */
  urbanRedevProject: "" | UrbanRedevProject;
  /** 감면 근거 호 — 미선택 "" */
  urbanRedevClause: "" | UrbanRedevClause;
  /** 사업시행계획 인가일(YYYY-MM-DD) — ④2호(체비지·보류지) 외 */
  urbanRedevPlanApprovalDate: string;
  /** 관리처분계획 인가일(YYYY-MM-DD) — 재개발 소유자 · 취득 2023.1.1. 이후 */
  urbanRedevMgmtPlanDate: string;
  /** 정비구역지정 고시일 현재 지위 — 미선택 "" */
  urbanRedevOwnerStatus: "" | UrbanRedevOwnerStatus;
  /** ④3호 개량 방법 — 미선택 "" */
  urbanRedevImproveMethod: "" | UrbanRedevImproveMethod;
  /** ⑤3호 취득일 현재 세대 주택 — 미선택 "" */
  urbanRedevHousehold: "" | UrbanRedevHousehold;
  /** 종전 ① 소유자 — 청산금 부담액(원). 미입력 ""과 없음 "0"을 구분 */
  urbanRedevLiquidationAmount: string;
  /** 종전 ① 소유자 — 사업시행인가 이후 환지 이전 승계취득 여부(미선택 "") */
  urbanRedevIsSuccessor: "" | "yes" | "no";
  /** 승계취득자 — 승계취득 당시 취득세 과세표준(원). 미입력 ""과 "0"을 구분 */
  urbanRedevSuccessorPriorBase: string;
  /** 종전 §74③ 대상 유형 해당(미선택 "") */
  urbanRedevOldScopeType: "" | "yes" | "no";

  // ─── 농업용 시설(지특법 §6②)·귀농인(§6④) 감면 — 칸 가시성은 `agriFieldFlags`(lib/calc) · 자경농민 자격·소재지·면적 칸은 §6① 칸(위)을 공유 ───
  /** §6② 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isAgriFacilityReduction: boolean;
  /** 시설 종류 — 미선택 "" */
  agriFacilityKind: "" | AgriFacilityKind;
  /** 영 §3①2호 — 본인이 경작하는 농지 소재 시·군·구(연접) 또는 30km 이내 거주 */
  farmerResidesNearOwnFarmland: boolean;
  /** §6④ 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isReturnFarmerReduction: boolean;
  /** 귀농일(YYYY-MM-DD) — 새로 이주한 농촌에 전입신고를 하고 거주를 시작한 날 */
  returnFarmDate: string;
  /** 영 §3⑥1호·2호·3호 귀농인 요건 */
  returnFarmerPriorResidence: boolean;
  returnFarmerNoFarming1yr: boolean;
  returnFarmerRuralResidence: boolean;

  // ─── 서민주택(지특법 §33②) 면제 — 칸 가시성은 `seominFieldFlags`(lib/calc) · 면적은 1단계 `areaSqm`을 공유 ───
  /** 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isSeominHouseReduction: boolean;
  /** 영 §15③ 1가구 1주택 — 미선택 "" */
  seominHousehold: "" | SeominHousehold;
  /** 종전 주택 매각일(YYYY-MM-DD) — 60일 이내 매각만 */
  seominPriorSaleDate: string;
  /** 상시거주 목적(2019.1.1. 이후 취득) */
  seominResideIntent: boolean;

  // ─── 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) — 칸 가시성은 `natHousingFieldFlags`(lib/calc) · 면적은 1단계 `areaSqm`(주거전용면적) ───
  /** 주택 유형 — 미선택 "" (면적 ≤ 한도이면 ⑧이 막는다 · 한도 초과이면 선택 사항: 미선택 = 전액 과세) */
  natHousingKind: "" | "collective" | "single_family" | "multi_household";
  /** 부수토지가 주택바닥면적 × 용도지역 배율 이내/초과 — 단독·다가구 + 토지를 함께 취득하는 원인 */
  natHousingLandRatio: "" | "within" | "over";
  /** 다가구 + 면적(가장 큰 가구) > 한도 — 국민주택규모 이하 가구가 있음/없음 */
  natHousingWithinUnits: "" | "exists" | "none";
  /** 서민주택이 아닌 부분 과세표준(원) — 부담부증여(분리 계산)면 유상분 */
  natHousingNonScaleBase: string;
  /** 부담부증여(분리 계산) 무상분 */
  natHousingNonScaleBaseGratuitous: string;

  // ─── [P3] 주택 수 정교화 ───
  /** 보유 주택 카드 배열 (입주권·분양권·오피스텔은 카드의 propertyType으로 입력) */
  ownedHouses: OwnedHouseInfo[];
  /** 신탁재산 위탁자 보유 주택 수 */
  trustedHouseCount: string;

  // ─── [P3 v4 D3] 취득 주택 공유지분 ───
  /** 취득 주택 지분율 (0~1) */
  acquisitionOwnershipShare: string;
  /** 공동소유자 모두 동일 1세대인지 */
  coOwnersAllInHousehold: boolean;

  // ─── [P3 v4 D5] 분양권·입주권 권리취득일 소급 ───
  /** 분양권·입주권으로 주택 취득 여부 */
  acquiredViaRight: boolean;
  /** 권리취득일 (분양계약일·조합원 입주권 취득일) */
  rightAcquisitionDate: string;
  /** 혼인 전 소유한 주택분양권으로 취득 (시행령 §28의4⑥6호) — acquiredViaRight일 때만 의미 */
  acquiredViaPreMarriageRight: boolean;
  /** 혼인일 (혼인신고일) — §28의4⑥6호 「혼인 전」 판정 */
  marriageDate: string;

  // ─── [P3 v3] 한시 특례 (취득 주택 자체) ───
  /** 취득 주택 한시 특례 신축 여부 */
  isHansiBenefitNewBuild: boolean;
  /** 취득 주택 한시 특례 임대등록 여부 */
  isHansiBenefitLeaseRegistered: boolean;
  /** 취득 주택 한시 특례 미분양 아파트 여부 */
  isHansiBenefitUnsoldApt: boolean;
  /** 시행령 §28의2 2~16·18·19호 — 취득 주택 자체의 중과 예외 호 ("" = 해당 없음) */
  acquiredHouseExclusion: AcquiredHouseExclusionCode | "";
  /** 다가구주택 호별 전용면적 구분 기재 여부 */
  isMultiHouseholdWithUnitArea: boolean;

  // ─── [P3 v3] 세대 별도 인정 ───

  // ─── [P5UI] 누락 필드 추가 ───
  /** 과점주주 도달일 (YYYY-MM-DD) — 휴면법인 5년 기산 기준 */
  majorShareholderDate?: string;
  /** 사실상 사용 개시일 (YYYY-MM-DD) — 사용승인 이전 실거주 시 취득시기로 봄 */
  actualUsageDate?: string;

  // ─── [간주취득] 과점주주 (지방세법 §7⑤) — 6개 필드 ───
  /** 상장법인 여부 (true이면 비과세) */
  deemedMajorIsListed?: boolean;
  /** 법인 설립 시 발행 주식 취득 여부 (지방세법 §7⑤ 괄호 — 취득으로 보지 아니함) */
  deemedMajorIsFoundingShare?: boolean;
  /** 법인 보유 과세대상 자산 시가표준액 합계 (CurrencyInput 문자열) */
  deemedMajorCorporateAssetValue?: string;
  /** 취득 전 지분율 (0~100 %, DecimalInput 문자열) */
  deemedMajorPrevShareRatio?: string;
  /** 취득 후 지분율 (0~100 %, DecimalInput 문자열) */
  deemedMajorNewShareRatio?: string;
  /** 과점주주 도달일 (YYYY-MM-DD) */
  deemedMajorShareholderDate?: string;
  /**
   * §15② 단서 — **물건별 구분 입력** 모드.
   *
   * OFF: 단일 장부가액 + 단일 사치성 토글(`isLuxuryProperty`)
   * ON : 행마다 `proviso`를 들고 있으므로 ④가 `isLuxuryProperty`를 strip 한다(이중 적용 방지)
   */
  deemedMajorUseBuckets?: boolean;
  /** §15② 단서 물건별 내역 (구분 모드 ON일 때만 의미) */
  deemedMajorAssetBuckets?: DeemedAssetBucketRow[];

  // ─── [간주취득] 지목변경 (지방세법 §7④) — 5개 필드 ───
  /** 변경 전 지목 (한국어 코드: "전", "답", "대" 등) */
  deemedLandPrevCategory?: string;
  /** 변경 후 지목 */
  deemedLandNewCategory?: string;
  /** 사실상 지목변경 완료일 (YYYY-MM-DD) */
  deemedLandChangeDate?: string;
  /** 공부(公簿) 지목 변경 등록일 (YYYY-MM-DD) — 사실상 변경일과 빠른 날이 취득시기 (시행령 §20⑩) */
  deemedLandRegistrationDate?: string;
  /** 변경 전 시가표준액 (CurrencyInput 문자열) */
  /**
   * 지목변경 과세표준 — 사실상취득가격을 **확인할 수 있는가** (「지방세법」 §10의6①1호 본칙).
   * OFF(기본값)면 §10의6②1호·시행령 §18의6 1호의 보충법(시가표준액 차액)을 쓴다.
   */
  deemedLandActualPriceKnown?: boolean;
  /** §10의6①1호 — 지목변경으로 증가한 가액에 해당하는 사실상취득가격 */
  deemedLandActualPrice?: string;
  deemedLandPrevStandardValue?: string;
  /** 변경 후 시가표준액 (CurrencyInput 문자열) */
  deemedLandNewStandardValue?: string;

  // ─── [간주취득] 건물 개수 (지방세법 §10의6③) — 5개 필드 ───
  /** 개수 유형 */
  deemedRenovationType?: "structural_change" | "use_change" | "major_repair";
  /** 개수 완료일(사용승인일) (YYYY-MM-DD) */
  deemedRenovationDate?: string;
  /** 사실상 사용개시일 (YYYY-MM-DD) — 사용승인일과 빠른 날이 취득시기 (지방세법 §20) */
  deemedRenovationActualUsageDate?: string;
  /** 개수 전 시가표준액 (CurrencyInput 문자열) */
  deemedRenovationPrevStandardValue?: string;
  /** 개수 후 시가표준액 (CurrencyInput 문자열) */
  deemedRenovationNewStandardValue?: string;

  // ─── [연부취득] §10 단서 (연부금액 과세표준) ───
  /** 연부취득 여부 — 매매(purchase) + ON 시 회차 입력 섹션 활성화 */
  isInstallmentAcquisition?: boolean;
  /** 연부 매매계약일 (YYYY-MM-DD) — 2년 이상 검증 기준점 */
  installmentContractDate?: string;
  /** 총 매매계약금액 (CurrencyInput 문자열) — 시가표준액 비교용, 과세표준에는 회차 합산 사용 */
  installmentTotalContractPrice?: string;
  /** 연부 회차 배열 */
  installments?: Array<{
    id: string;           // UUID — React key
    label?: string;       // 사용자 라벨 ("계약금", "중도금1", "잔금" 등)
    paymentDate: string;  // 지급일 (YYYY-MM-DD)
    amount: string;       // 지급액 (CurrencyInput 문자열 — 콤마 포함)
  }>;
}

// ============================================================
// INITIAL_FORM — 모든 필드 default 등록
// ============================================================

export const INITIAL_FORM: FormState = {
  // 기존
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  isNonprofitBusinessOperator: false,
  isMergerOrDivision: false,
  nonRealtyKind: "",
  vehiclePriceException: "",
  inheritedVehicleExempt: "",
  vehicleDeregistrationDate: "",
  hasOverseasHeir: false,
  hasOverseasDecedent: false,
  reportedPrice: "",
  marketValue: "",
  standardValue: "",
  encumbrance: "",
  constructionCost: "",
  houseCountAfter: "1",
  isRegulatedArea: false,
  isLuxuryProperty: false,
  isRelatedParty: false,
  isFirstHome: false,
  isBirthChildcare: false,
  childBirthDate: "",
  birthOneHomeHousehold: false,
  isJeonseFraudVictim: false,
  isMetropolitan: false,
  areaSqm: "",
  balancePaymentDate: "",
  registrationDate: "",
  contractDate: "",
  usageApprovalDate: "",
  jibun: "",
  road: "",
  building: "",
  dong: "",
  ho: "",

  // P4
  isRuralRegion: false,
  isSmallHouseFirstHome: false,
  isDepopulationAreaFirstHome: false,
  isUnder40FirstHome: false,
  isOfficetelFirstHome: false,
  firstHomeIncomeWithin70M: false,

  // P1 다주택
  isUrbanRegenerationArea: false,
  isTemporaryTwoHouse: false,
  previousHouseAcquisitionDate: "",
  previousHouseRegion: "",
  newHouseRegion: "",
  wholeHouseStandardValue: "",
  isMetropolitanRegion: false,

  // P1 부담부증여·무상취득
  giftorRelation: "",
  giftDebtRepaymentProven: false,
  giftorIs1HHHolder: false,
  saleSellerRelation: "",
  saleProvenPayment: "",
  isHouseLandOnly: false,
  isHouseLandBuildingOwner: false,

  // P1 §13의2④
  contractDateBeforeRegulation: false,
  regulationDesignationDate: "",
  hasContractDepositProof: false,

  // E-6 법률 제17473호 부칙 제6조
  saleContractDate: "",
  ownedHouseAtSaleContract: false,
  isApartmentPresaleContract: false,

  // P1 §13⑦
  isCorpMetroSurcharge: false,
  luxuryType: "",

  // P2 법인·공장
  isMetropolitanCongestion: false,
  isHeadquarterNewBuild: false,
  isNonUrbanFactory: false,
  factoryComponent: "",
  isWithin5YearsOfEstablishment: false,
  excludedBusinessType: "",
  isDormantCorpAcquisition: false,
  dormantCorpType: "",

  // P2 세율특례
  specialRateType: "",
  isOneHouseHousehold: false,
  isSelfCultivatedFarmlandInheritance: false,

  // P2 자경농지
  isSelfCultivatedFarmer: false,
  farmingYears: "",
  farmlandArea: "",
  farmlandLocationDistance: "",
  residesInSameOrAdjacentJurisdiction: false,
  isSuccessorFarmer: false,
  nonFarmIncomeBelowLimit: false,
  farmlandOutsideUrbanArea: false,
  selfCultivationLandKind: "field",
  existingFarmlandArea: "",
  isFarmlandPromotionArea: false,

  // 민간임대사업자 감면
  isPrivateRentalReduction: false,
  rentalRegistrationType: "",
  rentalRegistrationDate: "",
  rentalRegistrationApplyDate: "",
  rentalPermitDate: "",
  rentalUnitKind: "",
  rentalFirstFromBuilder: false,
  rentalLongTerm20Units: false,
  rentalInHousingTradeReportArea: "",
  minTaxSameOwnerPriorTax: "",

  // 토지수용 등 대체취득 감면
  isReplacementReduction: false,
  replacementPath: "",
  replacementStartKind: "",
  replacementStartDate: "",
  replacementCompensationTotal: "",
  replacementCompensationUsed: "",
  replacementBasisKind: "last_payment",
  replacementBasisDate: "",
  replacementContractDate: "",
  replacementIsPresale: false,
  replacementPresaleDate: "",
  replacementRegion: "",
  replacementInDesignatedArea: "",
  replacementIsSelfFarmer: false,
  replacementAbsentee: "",
  replacementPriceProven: "",
  replacementOldStandardValue: "",

  // 주거환경개선·재개발 감면
  isUrbanRedevReduction: false,
  urbanRedevProject: "",
  urbanRedevClause: "",
  urbanRedevPlanApprovalDate: "",
  urbanRedevMgmtPlanDate: "",
  urbanRedevOwnerStatus: "",
  urbanRedevImproveMethod: "",
  urbanRedevHousehold: "",
  urbanRedevLiquidationAmount: "",
  urbanRedevIsSuccessor: "",
  urbanRedevSuccessorPriorBase: "",
  urbanRedevOldScopeType: "",

  // 농업용 시설·귀농인 감면
  isAgriFacilityReduction: false,
  agriFacilityKind: "",
  farmerResidesNearOwnFarmland: false,
  isReturnFarmerReduction: false,
  returnFarmDate: "",
  returnFarmerPriorResidence: false,
  returnFarmerNoFarming1yr: false,
  returnFarmerRuralResidence: false,

  // 서민주택 면제
  isSeominHouseReduction: false,
  seominHousehold: "",
  seominPriorSaleDate: "",
  seominResideIntent: false,

  // 농특세 서민주택 판정 — 전부 미선택·빈 값(기본값 없음)
  natHousingKind: "",
  natHousingLandRatio: "",
  natHousingWithinUnits: "",
  natHousingNonScaleBase: "",
  natHousingNonScaleBaseGratuitous: "",
  ...INITIAL_VETERAN_CALAMITY, // 국가유공자 대부금(§29①)·천재지변 피해(§92)
  ...INITIAL_LOCAL_REDUCTIONS, // 인구감소지역 §75의5·미분양 §33의3·농어촌 주택개량 §16·빈집 §75의6
  ...INITIAL_BUSINESS_REDUCTIONS, // 지식산업센터 §58의2·창업중소기업 §58의3·공장 지방 이전 §80

  // P3 주택 수
  ownedHouses: [],
  trustedHouseCount: "0",

  // P3 공유지분
  acquisitionOwnershipShare: "1",
  coOwnersAllInHousehold: true,

  // P3 권리취득일
  acquiredViaRight: false,
  rightAcquisitionDate: "",
  acquiredViaPreMarriageRight: false,
  marriageDate: "",

  // P3 한시 특례
  isHansiBenefitNewBuild: false,
  isHansiBenefitLeaseRegistered: false,
  isHansiBenefitUnsoldApt: false,
  acquiredHouseExclusion: "",
  isMultiHouseholdWithUnitArea: false,

  // P3 세대 별도

  // P5UI 누락 필드
  majorShareholderDate: undefined,
  actualUsageDate: undefined,

  // 간주취득 — 과점주주
  deemedMajorIsListed: undefined,
  deemedMajorIsFoundingShare: undefined,
  deemedMajorCorporateAssetValue: undefined,
  deemedMajorPrevShareRatio: undefined,
  deemedMajorNewShareRatio: undefined,
  deemedMajorShareholderDate: undefined,
  deemedMajorUseBuckets: false,
  deemedMajorAssetBuckets: [],

  // 간주취득 — 지목변경
  deemedLandPrevCategory: undefined,
  deemedLandNewCategory: undefined,
  deemedLandChangeDate: undefined,
  deemedLandRegistrationDate: undefined,
  deemedLandActualPriceKnown: false,
  deemedLandActualPrice: undefined,
  deemedLandPrevStandardValue: undefined,
  deemedLandNewStandardValue: undefined,

  // 간주취득 — 건물 개수
  deemedRenovationType: undefined,
  deemedRenovationDate: undefined,
  deemedRenovationActualUsageDate: undefined,
  deemedRenovationPrevStandardValue: undefined,
  deemedRenovationNewStandardValue: undefined,

  // 연부취득
  isInstallmentAcquisition: false,
  installmentContractDate: "",
  installmentTotalContractPrice: "",
  installments: [],
};
