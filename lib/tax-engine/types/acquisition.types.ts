/**
 * 취득세 계산 엔진 공유 타입 정의
 *
 * 6개 모듈 간 데이터 계약:
 *   - acquisition-object.ts     (과세 대상 판정)
 *   - acquisition-deemed.ts     (간주취득 판정)
 *   - acquisition-timing.ts     (취득 시기 확정)
 *   - acquisition-standard-price.ts (시가표준액 산정)
 *   - acquisition-tax-base.ts   (과세표준 결정)
 *   - acquisition-tax-rate.ts   (세율 결정)
 *   - acquisition-tax-surcharge.ts  (중과세 판정)
 *   - acquisition-tax.ts        (메인 통합 엔진)
 */

// ============================================================
// 공통 유니온 타입
// ============================================================

/**
 * 법정 지목 28종 (공간정보의 구축 및 관리 등에 관한 법률 §67)
 *
 * 지방세법 §7④ 지목변경 간주취득 판정에 사용.
 * 28개 지목 전부를 열거하여 문자열 오타를 컴파일 타임에 차단.
 */
import type { AcquiredHouseExclusionCode } from "../acquisition-surcharge/acquired-house-exclusion";
import type { DeemedProviso } from "../acquisition-deemed-proviso";
import type { NonRealtyKind } from "../acquisition-non-realty-rate";
import type { VehiclePriceException } from "../acquisition-vehicle-tax-base";
import type { InheritedVehicleExempt } from "../acquisition-inherited-vehicle-exempt";
import type { FirstHomeRegime } from "../acquisition-first-home-era";
import type { PrivateRentalDetail, RentalReductionInput } from "./acquisition-rental.types";
import type { ReplacementDetail } from "./acquisition-replacement.types";
import type { StackedReduction } from "./acquisition-replacement.types";
import type { ReplacementReductionInput } from "./acquisition-replacement.types";
import type { UrbanRedevDetail } from "./acquisition-urban-redev.types";
import type { UrbanRedevReductionInput } from "./acquisition-urban-redev.types";
import type { AgriReductionDetail, AgriReductionInput } from "./acquisition-agri.types";
import type { SeominHouseDetail, SeominHouseReductionInput } from "./acquisition-seomin.types";
import type { CalamityDetail, VeteranCalamityReductionInput, VeteranLoanDetail } from "./acquisition-veteran-calamity.types";
import type { RegionalHousingDetail, RegionalHousingReductionInput } from "./acquisition-regional-housing.types";
import type { BusinessReductionDetail, BusinessReductionInput } from "./acquisition-business.types";

/**
 * 지목변경 간주취득 과세표준의 산정 근거 (「지방세법」 §10의6)
 *
 * - `actual_price`  — **본칙** §10의6①1호: 변경으로 증가한 가액에 해당하는 사실상취득가격
 * - `standard_value` — **보충** §10의6②1호 + 시행령 §18의6 1호:
 *   사실상취득가격을 **확인할 수 없는 경우**에만, 변경 이후 시가표준액 − 변경 전 시가표준액
 */
export type LandTaxBaseBasis = "actual_price" | "standard_value";

export type LandCategory =
  | "전"          // 전(田) — 물을 상시 이용하지 않고 재배하는 토지
  | "답"          // 답(沓) — 물을 상시 이용하여 재배하는 토지
  | "과수원"       // 사과·배·밤·호두 등 과수류 재배
  | "목장용지"     // 축산업 및 낙농업을 위한 초지
  | "임야"         // 산림 및 원야
  | "광천지"       // 지하에서 온수·약수·석유류 분출되는 토지
  | "염전"         // 바닷물로 소금 채취
  | "대"           // 대(垈) — 영구적 건축물 부지
  | "공장용지"     // 공장 부지
  | "학교용지"     // 학교 부지
  | "주차장"       // 자동차 등 주차에 필요한 시설 부지
  | "주유소용지"   // 주유소 부지
  | "창고용지"     // 물건 보관 창고 부지
  | "도로"         // 일반 공중 교통에 이용되는 토지
  | "철도용지"     // 교통 수송에 이용되는 토지
  | "제방"         // 조수·자연유수·모래·바람을 막기 위한 부지
  | "하천"         // 자연의 유수가 있거나 있을 것으로 예상되는 토지
  | "구거"         // 구거(溝渠) — 용수·배수 위한 수로 부지
  | "유지"         // 유지(溜池) — 물이 고이거나 흐르는 토지
  | "양어장"       // 내수면 어업 부지
  | "수도용지"     // 상·하수도 부지
  | "공원"         // 공원
  | "체육용지"     // 체육 시설 부지
  | "유원지"       // 관광·휴양 목적 부지
  | "종교용지"     // 사찰·교회·향교 등 부지
  | "사적지"       // 문화재로 지정된 역사 유적 부지
  | "묘지"         // 사람의 시체·유골 매장 토지
  | "잡종지";      // 기타 지목에 해당하지 않는 토지

/** 자경농민 감면 지목 구분 — 지특령 §3②3호 면적 한도가 지목마다 다르다(3만·진흥 20만 / 25만 / 30만㎡) */
export type SelfCultivationLandKind = "field" | "pasture" | "forest";

/**
 * 과세 대상 물건 유형 (지방세법 §7 열거주의 — 8종 + 기타)
 */
export type PropertyObjectType =
  | "housing"        // 주택 (아파트·단독·연립·다세대)
  | "land"           // 토지 (주택 외)
  | "land_farmland"  // 농지 (전·답·과수원 — 상속세율 2.3% 특례)
  | "building"       // 건물 (비주거용)
  | "vehicle"        // 차량 (§12①2호 — 종류는 nonRealtyKind)
  | "machinery"      // 기계장비 (§12①3호 — 종류는 nonRealtyKind)
  | "aircraft"       // 항공기
  | "vessel"         // 선박
  | "mining_right"   // 광업권
  | "fishing_right"  // 어업권·양식업권
  | "membership"     // 회원권 (골프·승마·콘도·종합체육·요트)
  | "standing_tree"; // 입목 (立木)

/**
 * 취득 원인 유형 (지방세법 §6①)
 */
export type AcquisitionCause =
  // ① 유상취득
  | "purchase"             // 매매
  | "exchange"             // 교환
  | "auction"              // 공매·경매
  | "in_kind_investment"   // 현물출자
  // ② 무상취득
  | "inheritance"          // 상속 (일반)
  | "inheritance_farmland" // 농지 상속 (2.3% 특례)
  | "gift"                 // 증여
  | "burdened_gift"        // 부담부증여
  | "donation"             // 기부
  // ③ 원시취득
  | "new_construction"     // 신축
  | "extension"            // 증축
  | "reconstruction"       // 개축
  | "reclamation"          // 공유수면 매립·간척
  // ④ 간주취득
  | "deemed_major_shareholder" // 과점주주
  | "deemed_land_category"     // 지목변경
  | "deemed_renovation";       // 건물 개수(改修)
// ※ 환매(§15①1호)·법인합병(§15①3호)·공유물분할(§15①4호)은 별도 취득 원인이
//   아니라 §15 세율특례 과세 대상 — specialRateType으로 입력한다.
//   (과거 "redemption"·"corporate_merger"·"consensual_division" 비취득 3종은
//   지방세법 §6에 해당 단서가 존재하지 않는 법령 드리프트로 확인되어 제거,
//   KoreanLaw 지방세법 §6·§15 실측 2026-06-11)

/**
 * 취득자 유형
 */
/** 취득세 감면 종류 — 후보 중 감면세액이 큰 1건(지특법 §180) */
export type AcquisitionReductionType = "first_home" | "self_cultivation" | "birth_childcare" | "jeonse_fraud" | "private_rental" | "replacement" | "urban_redev" | "agri_facility" | "return_farmer" | "seomin_house" | "veteran_loan" | "calamity" | "population_decline" | "unsold_apt" | "rural_housing" | "vacant_house" | "knowledge_center" | "startup" | "factory_relocation";

export type AcquirerType = "individual" | "corporation" | "government" | "nonprofit";

/**
 * 과세표준 결정 방식 (지방세법 §10~§10의5)
 */
export type TaxBaseMethod =
  | "actual_price"       // 사실상취득가격 (실거래가)
  | "recognized_market"  // 시가인정액 (특수관계인 비정상·감정가)
  | "standard_value"     // 시가표준액 (공시가격)
  | "construction_cost"  // 공사비 (원시취득)
  | "split_onerous"      // 부담부증여 — 유상 부분
  | "split_gratuitous"   // 부담부증여 — 무상 부분
  | "installment"        // 연부취득 — 회차별
  | "deemed_difference"; // 간주취득 — 전후 차액

/**
 * 세율 결정 유형
 */
export type TaxRateType =
  | "basic"               // 기본세율 (고정)
  | "linear_interpolation" // 주택 6억~9억 선형보간
  | "surcharge_regulated"  // 조정대상지역 중과
  | "surcharge_corporate"  // 법인 중과
  | "surcharge_luxury";    // 사치성재산 중과

/**
 * 비과세 사유 유형 (지방세법 §9)
 * 묘지·종교·비영리 용도·자경농지는 §9에 없는 사유라 두지 않는다 (RO2612 X-acq-nontax — `acquisition-object.ts` checkExemption 주석).
 */
export type AcquisitionExemptionType =
  | "government_acquisition"  // 국가·지방자치단체 등 취득 (§9①)
  | "trust_return"            // 신탁의 종료로 위탁자 반환 (§9③2호)
  | "temporary_building"      // 임시건축물 (§9⑤)
  | "inherited_vehicle";      // 사용할 수 없는 차량의 상속 (§9⑦)

// ============================================================
// 입력 타입
// ============================================================

/**
 * 과점주주 간주취득 — 법인 보유 물건 1건 (§15② 단서 판정 단위)
 *
 * 과세표준 근거는 §10의6④ — 「해당 법인의 **결산서와 그 밖의 장부 등**에 따른 그 부동산등의
 * **총가액**」이다. 시가표준액이 아니다(조심 1998-0634도 「법인 장부가액」으로 과세했다).
 */
export interface DeemedAssetBucket {
  /** 화면 표기용 이름 (예: "회원제 골프장 구분등록 토지") */
  label?: string;
  /** §10의6④ 장부상 가액 */
  bookValue: number;
  /** §15② 본문·단서 구분 — `hq_factory`=×300%(§13①) · `luxury`=×500%(§13⑤) */
  proviso: DeemedProviso;
  /** 사치성 유형 (§13⑤ 2~5호) — proviso가 "luxury"일 때만 의미 */
  luxuryType?: string;
}

/**
 * 간주취득 전용 입력
 */
export interface DeemedAcquisitionInput {
  // 과점주주 (지방세법 §7⑤)
  majorShareholder?: {
    corporateAssetValue: number;    // 법인 보유 과세대상 자산 시가표준액 합계
    prevShareRatio: number;         // 취득 전 지분율 (0~1)
    newShareRatio: number;          // 취득 후 지분율 (0~1)
    isListed: boolean;              // 유가증권·코스닥 상장법인 여부 (과점주주 정의 제외 → 비과세, 지방세기본법 §46·시행령 §24①. 코넥스 제외 대상 아님 → false)
    /**
     * 법인 설립 시 주식 취득 여부 (지방세법 §7⑤ 괄호 — 취득으로 보지 아니함)
     * 법인설립 시에 발행하는 주식·지분을 취득함으로써 과점주주가 된 경우 비과세
     */
    isFoundingShare?: boolean;
    /**
     * 법인 보유 물건의 **§15② 단서 구분별 내역** (선택).
     *
     * §15② 단서는 「취득**물건이** … 제13조제5항에 해당하는 경우」라 **물건 단위 판정**이다.
     * 법인이 골프장과 일반 토지를 함께 보유하면 전자만 10%, 후자는 2%다
     * (조심 1998-0634 — 골프장 안 수영장만 중과, 테니스장·게이트볼장·골프연습장 제외).
     *
     * 제공하면 `corporateAssetValue` 대신 이 배열의 합계가 총가액이 되고,
     * 세액은 버킷별로 산출해 합산한다. **미제공 시 현행 단일 경로와 완전히 동일하다.**
     */
    assetBuckets?: DeemedAssetBucket[];
  };
  // 지목변경 (지방세법 §7④)
  landCategory?: {
    prevCategory: LandCategory;     // 변경 전 지목 (법정 28종)
    newCategory: LandCategory;      // 변경 후 지목 (법정 28종)
    /**
     * **본칙** (§10의6①1호) — 「그 변경으로 증가한 가액에 해당하는 사실상취득가격」.
     * 제공되면 이 값이 곧 과세표준이고 아래 시가표준액은 보지 않는다.
     * §10의6②이 「①에도 불구하고 … **확인할 수 없는** 경우」이므로, 확인된 값이 있으면
     * 보충법의 요건 자체가 성립하지 않는다.
     */
    actualPrice?: number;
    /** **보충** (§10의6②1호·시행령 §18의6 1호 나목) — 변경 전 시가표준액 */
    prevStandardValue?: number;
    /** **보충** (§10의6②1호·시행령 §18의6 1호 가목) — 변경 이후 시가표준액 */
    newStandardValue?: number;
    /**
     * 사실상 지목변경 완료일 (YYYY-MM-DD)
     * 취득 시기 = actualChangeDate vs registrationDate 중 빠른 날 (지방세법 §20)
     * 미입력 시 공부 변경 등록일 기준
     */
    actualChangeDate?: string;
    /**
     * 공부(公簿) 지목 변경 등록일 (YYYY-MM-DD)
     * 사실상 변경 완료일과 공부 등록일 중 빠른 날이 취득 시기
     */
    registrationDate?: string;
  };
  // 건물 개수(改修) (지방세법 §10의6③ 과세표준)
  renovation?: {
    renovationType: "structural_change" | "use_change" | "major_repair";
    prevStandardValue: number;      // 개수 전 시가표준액
    newStandardValue: number;       // 개수 후 시가표준액
    /**
     * 사용승인일 (YYYY-MM-DD) — 사용승인서 발급일 또는 임시사용승인일
     * 취득 시기 = usageApprovalDate vs actualUsageDate 중 빠른 날 (지방세법 §20)
     */
    usageApprovalDate?: string;
    /**
     * 사실상 사용개시일 (YYYY-MM-DD)
     * 사용승인 전에 실제 사용을 개시한 경우 이 날이 취득 시기
     */
    actualUsageDate?: string;
  };
}

/**
 * 시가표준액 산정 입력
 */
export interface StandardPriceInput {
  propertyType: PropertyObjectType;
  // 주택: 주택공시가격
  housingPublicPrice?: number;
  // 토지: 개별공시지가(원/㎡) × 면적
  individualLandPrice?: number;   // 원/㎡
  landArea?: number;              // ㎡
  // 건물(비주거): 신축가격기준액 × 지수 × 잔가율 × 연면적
  newBuildingBasePrice?: number;  // 원/㎡ (행안부 고시)
  structureIndex?: number;        // 구조지수 (RC=1.0, 철골=0.9 등)
  usageIndex?: number;            // 용도지수
  locationIndex?: number;         // 위치지수
  elapsedYears?: number;          // 경과연수 (잔가율 산출)
  floorArea?: number;             // 연면적 ㎡
}

/**
 * 연부취득 회차 정보
 */
export interface InstallmentPayment {
  paymentDate: string;            // 지급일 (YYYY-MM-DD)
  amount: number;                 // 지급액 (원)
  label?: string;                 // 회차 라벨 (예: "계약금", "1차 중도금")
}

/**
 * 취득세 계산기 메인 입력 타입
 */
export interface AcquisitionTaxInput extends RentalReductionInput, ReplacementReductionInput, UrbanRedevReductionInput, AgriReductionInput, SeominHouseReductionInput, VeteranCalamityReductionInput, RegionalHousingReductionInput, BusinessReductionInput {
  // ─── 물건 정보 ───
  propertyType: PropertyObjectType;
  acquisitionCause: AcquisitionCause;

  // ─── 취득가액 ───
  /** 신고 취득가액 (유상: 실거래가, 무상: 0 또는 참고값) */
  reportedPrice: number;
  /** 시가인정액 (감정가·매매사례가액 — 무상취득·특수관계인 적용) */
  marketValue?: number;
  /** 시가표준액 입력 (주택공시가격 등 — 없으면 standardPriceInput으로 계산) */
  standardValue?: number;
  /** 시가표준액 산정 입력 (직접 입력하지 않는 경우) */
  standardPriceInput?: StandardPriceInput;

  // ─── 부담부증여 ───
  /** 승계 채무액 (부담부증여 시 입력) */
  encumbrance?: number;

  // ─── 원시취득 ───
  /** 공사비·설계비 합계 (신축·개축·증축 시) */
  constructionCost?: number;

  // ─── 연부취득 ───
  installments?: InstallmentPayment[];
  /**
   * 연부 매매계약일(YYYY-MM-DD) — 「2년 이상 분할 지급」(지방세법 §6 제20호) 판정 기산일.
   * 물건 종류와 무관하게 받는다(`saleContractDate`는 주택 매매 전용). 없으면 `saleContractDate`, 그것도 없으면 첫 회차.
   */
  installmentContractDate?: string;

  // ─── 취득자 정보 ───
  acquiredBy: AcquirerType;
  /**
   * 「지방세법 시행령」 §22 비영리사업자 해당 — 상속 외 무상취득 표준세율 1천분의 28(§11①2호 단서).
   * `acquiredBy === "nonprofit"`일 때만 반영한다(`isNonprofitBusinessOperatorInput`).
   */
  isNonprofitBusinessOperator?: boolean;
  /** 차량·기계장비·선박·항공기의 종류(§12①1~4호 세율 구분) — 이 물건들은 간주취득이 아니면 필수 */
  nonRealtyKind?: NonRealtyKind;
  /** 차량·기계장비 유상취득 — 신고가액이 시가표준액보다 적어도 사실상취득가격으로 하는 사유(영 §18의3①). 미입력 = 해당 없음. 경매·공매는 취득 원인으로 판정 */
  vehiclePriceException?: VehiclePriceException;
  /** 자동차 상속 — 사용할 수 없는 차량의 비과세 사유(§9⑦). 미입력 = 해당 없음 */
  inheritedVehicleExempt?: InheritedVehicleExempt;
  /** 말소등록일(YYYY-MM-DD) — 상속 뒤 폐차(§9⑦2호)의 기한 판정 */
  vehicleDeregistrationDate?: string;
  /** 외국에 주소를 둔 상속인이 있음 — §9⑦2호 말소등록 기한·§20① 상속 신고기한 9개월 */
  hasOverseasHeir?: boolean;
  /** 외국에 주소를 둔 피상속인 — 같은 9개월(피상속인만이면 2026.7.1. 이후 상속부터, 부칙 §5) */
  hasOverseasDecedent?: boolean;
  /** 주택의 부속토지만 취득 — 저가 거래 차액을 전체 주택으로 환산(영 §11의3·§18의2, 2026.6.1. 이후). standardValue(부속토지)·wholeHouseStandardValue(전체 주택) 필수. 증여는 §13의2② 3억원 판정이 갈릴 때 전체 주택 값 필수(영 §28의6①) */
  isHouseLandOnly?: boolean;
  /** 부속토지만 취득 — 신축·증축한 주택의 건물 소유자(배우자·직계존비속 포함)가 취득(§11④) */
  isHouseLandBuildingOwner?: boolean;
  /** 특수관계인 여부 (지방세기본법 §2④ 기준) */
  isRelatedParty?: boolean;

  // ─── 주택 관련 ───
  /**
   * 주거전용면적 ㎡ (농특세 85㎡ 이하 면제 판단) — 농어촌특별세법 시행령 §4⑤: 국민주택 규모 이하 + 배율 이내 부수토지가 서민주택.
   * 다가구주택은 가구당 전용면적이라 「가장 큰 가구」 면적을 넣는다. 단독주택은 「주택법 시행규칙」 §2 1호(지하실·분리된 창고·차고 제외).
   */
  areaSqm?: number;
  /** 농특세령 §4⑤ 서민주택 판정 — 주택 유형. 미전송 = 면적만 보는 종전 판정(legacy) + 「확인 필요」 고지 */
  natHousingKind?: "collective" | "single_family" | "multi_household";
  /** 단독·다가구 + 토지를 함께 취득하는 원인 — 부수토지가 주택바닥면적 × 용도지역 배율을 넘는가(true = 초과) */
  natHousingLandOverRatio?: boolean;
  /** 다가구 + 면적(가장 큰 가구) > 한도 — 국민주택규모 이하 가구가 있는가 */
  natHousingWithinUnitsExist?: boolean;
  /** 서민주택이 아닌 부분의 과세표준(원) — 사용자 직접 입력. 엔진은 면적·가액으로 나누지 않는다(자동 안분 금지) */
  natHousingNonScaleTaxBase?: number;
  /** 부담부증여(분리 계산) — 위 금액 중 유상분(채무 인수분) 몫. 무상분 = 전체 − 유상분 */
  natHousingNonScaleOnerousTaxBase?: number;
  /** 취득 후 주택 수 (취득 대상 포함) */
  houseCountAfter?: number;
  /** 조정대상지역 여부 (취득일 기준) */
  isRegulatedArea?: boolean;
  /** 사치성 재산 여부 (골프장·고급주택·고급오락장·고급선박; 별장 §13⑤1호는 2023.3.14 삭제) — 지방세법 §13⑤ */
  isLuxuryProperty?: boolean;

  // ─── 감면 ───
  /** 생애최초 주택 구매 여부 */
  isFirstHome?: boolean;
  /** 지특법 §36의5 출산·양육 감면 신청 — 주택 유상거래 · 자녀 출산일 필수 (계획서 acquisition-birth-jeonse-reduction) */
  isBirthChildcare?: boolean;
  /** §36의5① 자녀 출산일 (YYYY-MM-DD) */
  childBirthDate?: string;
  /** §36의5①2호 · 영 §17의4① 1가구 1주택 (취득일부터 3개월 내 포함) — 미체크는 불성립 */
  birthOneHomeHousehold?: boolean;
  /** 지특법 §36의4 전세사기피해자가 전세사기피해주택을 취득 */
  isJeonseFraudVictim?: boolean;
  /** 수도권 여부 (생애최초 감면 한도 구분) */
  isMetropolitan?: boolean;
  /**
   * 종전 지특법 §36의3①(2022.6.20. 이전 취득) — 취득자·배우자 합산소득 7천만원 이하.
   * 미입력 = 미충족(감면 없음 + 확인 필요). 2022.6.21. 이후 취득은 쓰지 않는다(법률 제19232호 부칙 제5조).
   */
  firstHomeIncomeWithin70M?: boolean;

  // ─── [P4] 부가세 정밀화 ───
  /**
   * [P4-4] 수도권 외 도시지역 외 읍·면 지역 여부 (농어촌특별세법 시행령 §4⑤ → 「주택법」 §2 6호 100㎡)
   * true 시 전용면적 100㎡ 이하 주택 농특세 비과세 (기본 85㎡에서 확대)
   */
  isRuralRegion?: boolean;
  /**
   * [P4-3] 생애최초 소형주택 여부 (지방세특례제한법 §36의3①1호)
   * true 시 생애최초 감면 한도 300만원 (기본 200만원에서 확대)
   * 전용면적 60㎡ 이하 등 소형주택 요건 충족 여부 — 가~다목(60㎡·3억/수도권 6억)은 엔진이 면적·가액과 대조
   */
  isSmallHouseFirstHome?: boolean;
  /**
   * 생애최초 인구감소지역 주택 (지방세특례제한법 §36의3①1호 라목 · 2026.1.1. 이후 취득) — 면적·가액 요건 없이 300만원
   */
  isDepopulationAreaFirstHome?: boolean;
  /** 생애최초 취득일 현재 40세 미만 (지특법 §36의3①1호 바목 · 2027.1.1. 이후 취득) — 300만원 한도 */
  isUnder40FirstHome?: boolean;
  /** 생애최초 대상 건물이 「주택법」 §2 4호 오피스텔 (지특법 §36의3① · 2027.1.1. 이후 취득) */
  isOfficetelFirstHome?: boolean;

  // ─── [P1] 다주택·중과 정밀화 ───
  /** [P1-4] 정비구역(재개발·재건축·소규모정비) 소재 여부 — 1억/2억 이하 중과 배제 시 제외 */
  isUrbanRegenerationArea?: boolean;
  /** [P1-5] 일시적 2주택 여부 (종전 주택 처분 예정) */
  isTemporaryTwoHouse?: boolean;
  /** [P1-5] 종전 주택 잔금/등기일 (일시적 2주택 처분기한 계산) */
  previousHouseAcquisitionDate?: string;
  /** [P1-5] 종전 주택 소재 지역 (조정/비조정) */
  previousHouseRegion?: "regulated" | "non_regulated";
  /** [P1-5] 신규 주택 소재 지역 (조정/비조정) */
  newHouseRegion?: "regulated" | "non_regulated";
  /** [P1-4] 전체 주택 시가표준액 (지분/부속토지 취득 시 1억/2억 이하 판정 기준) */
  wholeHouseStandardValue?: number;
  /** [P1-4 v3] 수도권 여부 (시행령 §28의2 1호 — 1억/2억 한도 결정) */
  isMetropolitanRegion?: boolean;

  // ─── [P1 v3·v4] 부담부증여·무상취득 관계 ───
  /** [P1-6] 증여자 관계 — burdened_gift 시 spouse_or_lineal이면 전체 무상 처리 (지법 §7⑫ 단서 → §7⑪) */
  giftRelation?: "spouse_or_lineal" | "other";
  /** [P1-3 v4 M4] 무상취득 단서 — 수증자 관점의 증여자 신분 (시행령 §28의6② 1호, 사실혼 모두 제외) */
  giftorRelation?:
    | "spouse"                  // 가목: 증여자가 수증자의 배우자
    | "lineal_ascendant"        // 나목 1: 직계존속 (부모·조부모)
    | "lineal_ascendant_spouse" // 나목 2: 직계존속의 배우자 (계부·계모)
    | "lineal_descendant"       // 다목 1: 직계비속 (자녀·손자녀)
    | "lineal_descendant_step"  // 다목 2: 의붓자녀 (혼인 중 배우자의 직계비속)
    | "other";
  /** 배우자·직계존비속 부담부증여 — 취득자 본인의 소득·재산(증여받는 부동산 제외)으로 인수한 채무를 갚을 수 있음이 증명되는지 (지법 §7⑪4호). true면 채무 부분은 유상 */
  giftDebtRepaymentProven?: boolean;
  /** 매매 — 매도인이 배우자·직계존비속인 경우(지법 §7⑪ 증여 간주). 미입력 = 해당 없음 */
  saleSellerRelation?: "spouse" | "lineal_ascendant" | "lineal_descendant";
  /** 배우자·직계존비속 매매 — 대가를 지급한 사실이 증명되는 금액(원 · 지법 §7⑪4호). 미입력·0이면 전체 증여 */
  saleProvenPayment?: number;
  /** [P1-3 v3] 증여자가 무상취득 직전 1세대 1주택자인지 (무상취득 단서 적용 필수) */
  giftorIs1HHHolder?: boolean;

  // ─── [P1 v3] 조정대상지역 지정 전 계약 보호 (§13의2④) ───
  /** 매매·분양계약일이 조정대상지역 지정고시일 이전인지 */
  contractDateBeforeRegulation?: boolean;
  /** 조정대상지역 지정고시일 */
  regulationDesignationDate?: string;
  /** 계약금 지급 증빙 보유 여부 — §13의2④·법률 제17473호 부칙 제6조 단서 공용 */
  hasContractDepositProof?: boolean;

  // ─── [E-6] 법률 제17473호 부칙 제6조 (2020.7.10. 이전 매매계약 경과조치) ───
  /** 매매계약일(공동주택 분양계약일 포함, YYYY-MM-DD) — 매매(`purchase`) 주택만 */
  saleContractDate?: string;
  /** 매매계약 당시 1세대가 국내에 주택을 1개 이상 소유했는지 (개인 — 부칙 제6조 「1세대」 요건) */
  ownedHouseAtSaleContract?: boolean;
  /**
   * 매매계약이 공동주택 분양계약인지 — 법률 제16855호 부칙 제14조 기한(분양 3년 / 매매 3개월).
   * 매매계약일 < 2020-01-01일 때만 의미가 있다.
   */
  isApartmentPresaleContract?: boolean;

  // ─── [P1 v3] 사치성 + 대도시 법인 중복 (§13⑦) ───
  /** 대도시 법인 중과(§13②) 적용 여부 */
  isCorpMetroSurcharge?: boolean;
  /** 사치성 재산 유형 (별장 폐지 판단 포함) */
  luxuryType?: "villa" | "golf_course" | "luxury_housing" | "luxury_entertainment" | "luxury_vessel";

  // ─── [P2] 법인·공장 중과 §13①② ───
  /** [P2-2] 과밀억제권역 소재 여부 (수도권정비계획법 §6①1호) */
  isMetropolitanCongestion?: boolean;
  /** [P2-2] 본점·주사무소 신증축 용도 여부 (§13①1호) */
  isHeadquarterNewBuild?: boolean;
  /** [P2-2] 공장 신설·증설 여부 (§13①·§13②2호) — 과밀억제권역일 때만 중과 */
  isNonUrbanFactory?: boolean;
  /** [P2-2] 비도시형 공장 구성요소 — 토지·건물 분리 (G22) */
  factoryComponent?: "land" | "building" | "combined";
  /** [P2-2] 법인 설립·대도시 전입 후 5년 이내 여부 (§13② 기산) */
  isWithin5YearsOfEstablishment?: boolean;
  /** [P2-2] §13②단서 중과제외업종 (9종 — 사회기반시설·은행업·해외건설 등) */
  excludedBusinessType?:
    | "infrastructure" | "bank" | "overseas_construction" | "housing_construction"
    | "telecom" | "high_tech" | "distribution" | "transport" | "gov_funded";
  /** [P2-3] 휴면법인 인수 여부 (과점주주 도달 시점 = 설립 시점으로 기산) */
  isDormantCorpAcquisition?: boolean;
  /** [P2-3] 휴면법인 유형 */
  dormantCorpType?:
    | "dissolved" | "deemed_dissolved" | "closed"
    | "re_registered_1yr" | "no_continue_reg_1yr" | "officer_50pct_change";
  /** [P2-3] 과점주주 도달일 (YYYY-MM-DD) — 휴면법인 5년 기산 시점 */
  majorShareholderDate?: string;

  // ─── [P2] 세율특례 §15① ───
  /** [P2-1] 세율특례 사유 (7종) — §15① 적용 시 basicRate - 2% */
  /** 법인 합병·분할에 따른 취득(§11⑤) — `acquisition-merger-division.ts` */
  isMergerOrDivision?: boolean;
  specialRateType?:
    | "redemption" | "inheritance_one_house" | "corp_merger"
    | "co_ownership_split" | "building_relocation" | "divorce_division"
    | "timber";
  /** [P2-1] 상속 1가구 1주택 여부 (§15①2호 가목 특례 적용) */
  isOneHouseHousehold?: boolean;
  /** [P2-1] 상속 자경농지 여부 (§15①2호 나목 — 지특법 §6① 감면대상 농지 상속) */
  isSelfCultivatedFarmlandInheritance?: boolean;

  // ─── [P2] 자경농지 50% 감면 지특법 §6 ───
  /** [P2-5] 2년 이상 영농 종사자 여부 */
  isSelfCultivatedFarmer?: boolean;
  /** [P2-5] 영농 종사 연수 */
  farmingYears?: number;
  /** [P2-5] 취득 농지 면적 (㎡) */
  farmlandArea?: number;
  /** [P2-5] 농지 소재지에서 거주지까지 거리 (km) */
  farmlandLocationDistance?: number;
  /** [R3-12] 농지 소재 시·군·구 또는 인접 시·군·구 거주 여부 (§3①2호 OR 거리요건) */
  residesInSameOrAdjacentJurisdiction?: boolean;
  /** §6① 후계농업경영인·청년창업형 후계농업경영인 — 2년 영농 요건 대신 */
  isSuccessorFarmer?: boolean;
  /** 지특령 §3①3호 직전 연도 농업 외 종합소득금액 기준 미만 */
  nonFarmIncomeBelowLimit?: boolean;
  /** 지특령 §3②1호 농지가 도시지역(개발제한구역·녹지지역 제외) 밖 */
  farmlandOutsideUrbanArea?: boolean;
  /**
   * 지특령 §3②3호 지목 구분 — 「논, 밭, 과수원」·「목장용지」(지방세법 시행령 §21 농지 → land_farmland)·
   * 「임야」(지특법 §6① 「농지를 조성하기 위하여 취득하는 임야」 → land). 미입력 + 농지 → 논·밭·과수원.
   */
  selfCultivationLandKind?: SelfCultivationLandKind;
  /** 지특령 §3②3호 본인·배우자가 이미 소유한, 취득 토지와 같은 지목(논·밭·과수원 / 목장용지 / 임야)의 면적(㎡) */
  existingFarmlandArea?: number;
  /** 지특령 §3②3호 괄호 농업진흥지역 안의 논·밭·과수원 (한도 20만㎡) */
  isFarmlandPromotionArea?: boolean;

  // ─── [P3] 주택 수 자동 산정 입력 (6차원 매트릭스) ───
  /**
   * [P3] 주택 수 자동 산정 입력
   * 제공 시 houseCountAfter를 자동 산정으로 대체.
   * 미제공 시 기존 houseCountAfter 직접 입력 값 사용.
   * import: lib/tax-engine/house-count/index.ts
   */
  houseCountInput?: import("./house-count-input.types").HouseCountInputRef;

  // ─── [P3 v4 D3] 취득 주택 공유지분 ───
  /**
   * [P3-7] 취득 주택의 지분율 (0~1, 단독이면 1.0)
   * 시행령 §28의4④: 공동소유 주택 카운트 판정에 사용
   */
  acquisitionOwnershipShare?: number;
  /**
   * [P3-7] 취득 주택의 공동소유자 모두 동일 1세대 여부
   * 1세대 내 공유 → 1주택 카운트, 별도세대 공유 → 각자 1주택
   */
  coOwnersAllInHousehold?: boolean;

  // ─── [P3 v4 D5] 분양권·입주권 권리취득일 소급 ───
  /**
   * [P3-9] 분양권·입주권으로 주택을 취득하는지 여부
   * §28의4①: 해당 시 rightAcquisitionDate를 주택 수 산정 기준일로 소급 사용
   */
  acquiredViaRight?: boolean;
  /**
   * [P3-9] 권리취득일 (YYYY-MM-DD)
   * 분양사업자 분양권: 분양계약일 / 입주권: 조합원 입주권 취득일
   */
  rightAcquisitionDate?: string;

  // ─── [P3 v3] 한시 특례 (취득 주택 자체 — §28의4②) ───
  /**
   * [P3-1.5] 취득 주택이 한시 특례 신축 여부 (§28의4② 1호)
   * 2024.1.10~2027.12.31 신축 60㎡·3억(수도권 6억) 이하
   */
  isHansiBenefitNewBuild?: boolean;
  /**
   * [P3-1.5] 취득 주택이 한시 특례 임대등록 여부 (§28의4② 2호)
   * 2024.1.10~2027.12.31 유상승계 + 임대사업자 등록
   */
  isHansiBenefitLeaseRegistered?: boolean;
  /**
   * [P3-1.5] 취득 주택이 한시 특례 미분양 아파트 여부 (§28의4② 3호)
   * 2024.1.10~2025.12.31 수도권 외 85㎡·6억 이하
   */
  isHansiBenefitUnsoldApt?: boolean;
  /**
   * 지방세법 시행령 §28의2 2~16·18·19호 — 취득하는 주택 자체가 해당하는 「중과세 대상으로 보지 않는」 호.
   * §13의2①(주택 유상거래 중과)만 뺀다. 판정: `acquisition-surcharge/acquired-house-exclusion.ts`
   */
  acquiredHouseExclusion?: AcquiredHouseExclusionCode;
  /**
   * [P3-1.5] 다가구주택 호별 전용면적 구분 기재 여부
   * 건축물대장 호수별 전용면적 기재된 경우만 60㎡ 한도 적용
   */
  isMultiHouseholdWithUnitArea?: boolean;

  // ─── [P3 v3] 세대 별도 인정 (단순 입력 — 상세는 houseCountInput.household 사용) ───
  /**
   * [P3-6] 세대 별도 인정 사유 (단순 입력용 — 자동 산정 없이 직접 지정)
   * 상세 자동 판정: houseCountInput.household를 통해 계산
   */
  separateHouseholdReason?: "under30_income" | "over65_cohabitation" | "overseas_90days" | "relocate_60days" | null;

  // ─── [P3] 신탁재산 위탁자 주택 수 가산 ───
  /**
   * [P3-5] 신탁재산 위탁자로서 보유 주택 수 (§13의3 1호)
   * 위탁자 명의의 신탁 주택 = 본인 보유로 간주
   */
  trustedHouseCount?: number;

  // ─── 간주취득 ───
  deemedInput?: DeemedAcquisitionInput;

  // ─── 취득 시기 ───
  /** 잔금 지급일 (YYYY-MM-DD) */
  balancePaymentDate?: string;
  /** 등기접수일 (YYYY-MM-DD) */
  registrationDate?: string;
  /** 계약일 (YYYY-MM-DD) — 증여·교환 */
  contractDate?: string;
  /** 사용승인서 발급일 (YYYY-MM-DD) — 신축 */
  usageApprovalDate?: string;
  /** 사실상 사용 개시일 (YYYY-MM-DD) — 사용승인 이전 사용 시 */
  actualUsageDate?: string;

  // ─── 계산 기준일 ───
  /** 세율 적용 기준일 (YYYY-MM-DD, 기본값: 취득일) */
  targetDate?: string;
}

// ============================================================
// 결과 타입
// ============================================================

/**
 * 과세표준 결정 결과
 */
export interface TaxBaseResult {
  method: TaxBaseMethod;
  taxBase: number;               // 최종 과세표준 (원 단위 — 취득세 과세표준 절사 규정 없음)
  rawTaxBase: number;            // 절사 전 과세표준
  breakdown?: {
    onerousTaxBase?: number;     // 부담부증여 유상 과세표준
    gratuitousTaxBase?: number;  // 부담부증여 무상 과세표준
  };
  /** 계산 과정 「과세표준」 단계의 산식 문구 — 없으면 method로 정한다 */
  formulaNote?: string;
  warnings: string[];
  legalBasis: string;
}

/**
 * 세율 결정 결과
 */
export interface TaxRateDecision {
  appliedRate: number;           // 적용 세율 (소수, 예: 0.01667)
  rateType: TaxRateType;
  isSurcharged: boolean;
  surchargeReason?: string;
  legalBasis: string;
  warnings: string[];
}

/**
 * 중과세 판정 결과
 */
export interface SurchargeDecision {
  isSurcharged: boolean;
  surchargeRate?: number;        // 중과세율 (예: 0.08, 0.12)
  surchargeReason?: string;
  // 적용된 분기 식별자 (P1 추가)
  appliedBranch?: "luxury_solo" | "luxury_multi" | "luxury_corp" | "villa_abolished"
    | "corp_housing" | "multi_house_8" | "multi_house_12" | "gift_12" | "basic";
  // 생애최초 감면
  firstHomeReduction?: {
    isEligible: boolean;
    reductionAmount: number;     // 감면액 (200만원 한도)
    /** 한도 — 2022.6.20. 이전 취득(종전 ①: 면제·50%)은 한도가 없어 undefined */
    maxReductionAmount?: number;
    /** §36의3 연혁 구간 (`acquisition-first-home-era.ts`) */
    regime?: FirstHomeRegime;
    /** 300만원 한도 근거 — ①1호 가~다목 소형주택 / 라목 인구감소지역 */
    smallTierBasis?: "small_house" | "officetel" | "depopulation_area" | "under_40";
    /** 감면 요건 충족으로 적용하지 않은 §13의2① 다주택 중과세율(지특법 §36의3① 괄호) */
    liftedSurchargeRate?: number;
    warnings: string[];          // 추징 주의사항
  };
  // 일시적 2주택 정보 (P1-5 추가)
  temporaryTwoHouseDeadlineDate?: string;   // 처분기한 날짜 (YYYY-MM-DD)
  temporaryTwoHouseDeadlineYears?: number;  // 처분기한 연수
  // §13의2④ 지정 전 계약 보호 (P1-6.5 추가)
  preRegulationContractApplied?: boolean;
  // 무상취득 단서 배제 사유 (P1-3 추가)
  giftExclusionReason?: string;
  exceptions: string[];          // 중과 배제 사유
  warnings: string[];
  legalBasis: string[];
}

/**
 * 부담부증여 세액 분리 내역
 */
export interface BurdenedGiftBreakdown {
  onerousTaxBase: number;        // 유상 과세표준 (채무액)
  onerousTax: number;            // 유상 취득세 (매매세율 적용)
  gratuitousTaxBase: number;     // 무상 과세표준 (초과분)
  gratuitousTax: number;         // 무상 취득세 (증여세율 적용)
  /** 유상분 적용 세율 (echo — 세액 산식 불변, 결과 화면 부분별 표시용 · V-3) */
  onerousRate?: number;
  /** 유상분 §13의2① 다주택 중과 적용 여부 */
  onerousSurcharged?: boolean;
  /** 무상분 적용 세율 (echo) */
  gratuitousRate?: number;
  /** 무상분 §13의2② 증여 중과 적용 여부 */
  gratuitousSurcharged?: boolean;
}

/**
 * 계산 단계별 내역 (결과 UI 상세 표시용)
 */
export interface AcquisitionCalculationStep {
  /** 단계명 (예: '과세표준', '적용세율') */
  label: string;
  /** 산식 설명 (예: '신고가액 × 세율') */
  formula: string;
  /** 결과 금액 (원) */
  amount: number;
  /** 법적 근거 조문 */
  legalBasis?: string;
}

/**
 * 취득세 계산 최종 결과
 */
export interface AcquisitionTaxResult {
  // ─── 입력 요약 ───
  propertyType: PropertyObjectType;
  acquisitionCause: AcquisitionCause;
  acquisitionValue: number;      // 실제 적용 취득가액
  /** 지분 취득 주택의 세율 판정 가액 — 전체 주택의 취득당시가액(지분 가액을 지분율로 나눈 값, 지방세법 §11①8호 후단). 지분 취득이 아니면 undefined */
  housingShareRateBasis?: number;
  /** 위 가액이 지분 환산이 아니라 부속토지만 취득의 환산이다(표시 문구) */
  isHouseLandRateBasis?: boolean;

  // ─── 과세표준 ───
  taxBase: number;               // 최종 과세표준 (원 단위 — 취득세 과세표준 절사 규정 없음)
  taxBaseMethod: TaxBaseMethod;

  // ─── 세율 ───
  appliedRate: number;           // 적용 세율 (소수점 5자리)
  rateType: TaxRateType;
  isSurcharged: boolean;
  surchargeReason?: string;

  // ─── 세액 ───
  acquisitionTax: number;        // 취득세 본세
  ruralSpecialTax: number;       // 농어촌특별세
  localEducationTax: number;     // 지방교육세
  totalTax: number;              // 총 납부세액 (감면 전)

  // ─── 감면 ───
  reductionType?: AcquisitionReductionType;
  reductionAmount: number;       // 감면액 (0이면 미적용) — 취득세 본세 감면분
  /** 지방교육세 감면액 — 지방세법 §151①1호 다목1) (감면율 있는 감면만) */
  localEducationTaxReduction?: number;
  /** 감면분 농어촌특별세 — 농어촌특별세법 §5①1호 감면세액 × 20% (비과세 제외) */
  ruralSpecialTaxOnReduction?: number;
  /** 농어촌특별세 부과분(§5①6호) 감면액 — 생애최초 감면 뒤 6호 과세표준 재산정 (`ruralSpecialTax`는 감면 전 유지) */
  ruralSpecialTaxReduction?: number;
  totalTaxAfterReduction: number; // 감면 후 최종 납부세액 (본세·교육세·6호 농특세 감면 차감, 감면분 농특세 가산)

  // ─── [P3] 주택 수 자동 산정 결과 상세 ───
  /**
   * [P3] 주택 수 자동 산정 결과 (houseCountInput 제공 시만 포함)
   * 제외 11종 + 한시 특례 + 공유지분 + 공동상속 + 권리취득일 + 세대 별도 통합
   */
  houseCountDetail?: {
    totalCount: number;
    effectiveCount: number;
    pendingAcquisitionIncluded: boolean;
    excludedDetails: import("../house-count/types").ExcludedItem[];
    referenceDate: string;
    separateHousehold?: import("../house-count/types").SeparateHouseholdInfo;
    temporaryTwoHouseWarning?: string;
    trustedHouseCount?: number;
    warnings: string[];
    legalBasis: string[];
  };

  // ─── [P2] 세율특례·법인 중과·자경농지 감면 상세 ───
  /** [P2-1] 세율특례 §15 적용 내역 */
  specialRateDetail?: {
    type: string;                  // SpecialRateType
    basicRate: number;             // 특례 전 기본세율
    appliedRate: number;           // 특례 적용 후 세율
    legalBasis: string;
    message: string;
  };
  /** [P2-2] 법인·공장 중과 §13① 적용 내역 */
  corpSurchargeDetail?: {
    surchargeType: string;         // CorpSurchargeResult.surchargeType
    basicRate: number;
    surchargeRate: number;
    reason: string;
    legalBasis: string[];
  };
  /** [P2-5] 자경농지 감면 §6 적용 내역 */
  selfCultivationReductionDetail?: {
    isEligible: boolean;
    reductionAmount: number;
    ineligibleReasons?: string[];
    warnings: string[];
    /** 근거 조문(§6① · 영 §3①②) — 이 필드가 생기기 전에 저장된 결과에는 없다 */
    legalBasis?: string[];
  };
  /** 민간임대사업자 감면(지특법 §31·§31의3·§177의2) 판정 — 토글을 켠 경우만 */
  privateRentalDetail?: PrivateRentalDetail;
  /** 토지수용 대체취득 감면(지특법 §73) 판정 — 토글을 켠 경우만 */
  replacementDetail?: ReplacementDetail;
  /** 주거환경개선·재개발 감면(지특법 §74④⑤) 판정 — 토글을 켠 경우만 */
  urbanRedevDetail?: UrbanRedevDetail;
  /** 농업용 시설 감면(지특법 §6②) 판정 — 토글을 켠 경우만 */
  agriFacilityDetail?: AgriReductionDetail;
  /** 귀농인 감면(지특법 §6④) 판정 — 토글을 켠 경우만 */
  returnFarmerDetail?: AgriReductionDetail;
  /** 서민주택 면제(지특법 §33②) 판정 — 토글을 켠 경우만 */
  seominHouseDetail?: SeominHouseDetail;
  /** 국가유공자 대부금 감면(지특법 §29①) 판정 — 토글을 켠 경우만 */
  veteranLoanDetail?: VeteranLoanDetail;
  /** 천재지변 등 피해 감면(지특법 §92①⑤) 판정 — 토글을 켠 경우만 */
  calamityDetail?: CalamityDetail;
  /** 인구감소지역 주택 감면(지특법 §75의5④~⑥) 판정 — 토글을 켠 경우만 */
  popDeclineDetail?: RegionalHousingDetail;
  /** 지방 준공 후 미분양 아파트 감면(지특법 §33의3④⑤) 판정 — 토글을 켠 경우만 */
  unsoldAptDetail?: RegionalHousingDetail;
  /** 농어촌 주택개량 감면(지특법 §16) 판정 — 토글을 켠 경우만 */
  ruralHousingDetail?: RegionalHousingDetail;
  /** 빈집 정비 감면(지특법 §75의6) 판정 — 토글을 켠 경우만 */
  vacantHouseDetail?: RegionalHousingDetail;
  /** 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 판정 — 토글을 켠 경우만 */
  knowledgeCenterDetail?: BusinessReductionDetail;
  startupDetail?: BusinessReductionDetail;
  factoryRelocDetail?: BusinessReductionDetail;
  /** §73 면제와 함께 적용된 다른 감면 1건(지특법 §180 단서) — 있으면 `reductionAmount`·감면 부가세는 §73분과의 합계 */
  stackedReduction?: StackedReduction;

  // ─── [P1] 중과 판정 상세 (결과 화면 표시용) ───
  /**
   * [P1] 중과세 판정 상세 — UI 결과 화면에서 판정 근거 표시에 사용.
   * 중과 미적용(isSurcharged=false) 시에도 배제 사유 표시를 위해 포함될 수 있음.
   */
  surchargeDetail?: {
    /** 일시적 2주택 처분기한 날짜 (YYYY-MM-DD) — P1-5 */
    temporaryTwoHouseDeadlineDate?: string;
    /** 일시적 2주택 처분기한 연수 (1·2·3) — P1-5 */
    temporaryTwoHouseDeadlineYears?: 1 | 2 | 3;
    /** §13의2④ 조정대상지역 지정 전 계약 보호 적용 여부 — P1-6.5 */
    preRegulationContractApplied?: boolean;
    /** 무상취득(증여) 단서 배제 사유 (시행령 §28의6② 기준) — P1-3 */
    giftExclusionReason?: "one_house_household" | "divorce_division";
    /** 중과 배제 사유 목록 (한국어, UI 표시용) */
    surchargeExceptions?: string[];
    /** 실효 주택 수 — houseCountInput 자동 산정 또는 houseCountAfter 직접 입력값 */
    effectiveHouseCount?: number;
  };

  // ─── [P4] 부가세 계산 상세 ───
  /**
   * [P4] 부가세 매트릭스 상세
   * 지방교육세 산출 방식 + 농특세 면제 사유 추적용
   */
  additionalTaxDetail?: {
    /** 농어촌특별세 */
    ruralSpecialTax: number;
    /** 지방교육세 */
    localEducationTax: number;
    /**
     * 지방교육세 산출 방식
     * - "housing_purchase": 주택 유상거래 — 취득세 본세 × 50% × 20% (§151①1나)
     * - "standard_rate_base": 그 외 — 과세표준 × 2% × 20%
     */
    eduTaxMethod: "housing_purchase" | "standard_rate_base";
    /**
     * 주택 유상거래 지방교육세 분기 적용 여부 (P4-1)
     * true = §151①1나 (본세 × 50% × 20%), false = 과세표준 × 0.4%
     */
    isHousingPurchaseEduRule?: boolean;
    /** 농특세 읍·면 지역 100㎡ 면제 적용 여부 (P4-4) */
    isRuralExemption?: boolean;
  };

  /**
   * 농특세 서민주택 판정 echo (농어촌특별세법 시행령 §4⑤) — 산식은 바뀌지 않고 화면·PDF가 읽기만 한다.
   * mode: legacy(유형 미전송 — 면적만) · none(전부 과세) · all(전부 서민주택) · partial(일부만 — 서민주택 아닌 부분만 과세)
   */
  natHousingScope?: {
    mode: "legacy" | "none" | "all" | "partial";
    housingKind?: "collective" | "single_family" | "multi_household";
    /** partial일 때 — 전체 과세표준·서민주택이 아닌 부분 과세표준 */
    taxBase?: number;
    nonScaleTaxBase?: number;
    /** 부담부증여 partial — 유상분 몫 */
    onerousNonScaleTaxBase?: number;
    /** partial 사유 — 부수토지 배율 초과·국민주택 규모 초과 가구(다가구 한도 초과 + 이하 가구 있음). 판정 줄 표시용 */
    partialReasons?: ("land_over_ratio" | "over_limit_units")[];
    /** 감면분 농특세(9호)·6호 감면에 과세표준 비율을 적용했는가 */
    reductionShareApplied?: boolean;
    /** 취득일 < 2023.1.1. → 시행령 §4④, 아니면 §4⑤ */
    legalBasis: string;
  };

  // ─── 간주취득 판정 상세 (결과 화면 표시용) ───
  /**
   * 간주취득 판정 상세 — 과점주주·지목변경·건물개수 결과를 UI 결과 카드에 표시할 때 사용.
   * 간주취득 원인(deemed_major_shareholder·deemed_land_category·deemed_renovation)인 경우만 포함.
   */
  deemedDetail?: {
    /** 간주취득 유형 */
    type: "major_shareholder" | "land_category" | "renovation";
    /** 과세 대상 여부 (비과세 사유 포함 시 false) */
    isSubjectToTax: boolean;
    /** 간주취득 과세표준 */
    deemedTaxBase: number;
    // 과점주주 전용 필드
    /** 취득 전 지분율 (0~1) */
    prevShareRatio?: number;
    /** 취득 후 지분율 (0~1) */
    newShareRatio?: number;
    /** 과세 지분율 (0~1) — 최초 과점주주: 취득 후 전체, 추가 취득: 증가분 */
    taxableRatio?: number;
    /** 법인 보유 부동산등 장부상 총가액 (§10의6④ · 과점주주 전용 — 결과 카드 산식 표시용) */
    corporateAssetValue?: number;
    /** §15② 단서 구분별 내역 (과점주주 버킷 입력 시) — 결과 카드가 행으로 표시 */
    buckets?: DeemedBucketBreakdown[];
    // 지목변경·건물개수 전용 필드
    /** 변경/개수 전 시가표준액 */
    prevStandardValue?: number;
    /** 변경/개수 후 시가표준액 */
    newStandardValue?: number;
    /** 지목변경 전용 — 과세표준 산정 근거가 본칙(§10의6①1호)인지 보충(§10의6②1호)인지 */
    taxBaseBasis?: LandTaxBaseBasis;
    /** 지목변경 전용 — 본칙 적용 시의 사실상취득가격 (결과 카드 산식 표시용) */
    actualPrice?: number;
    // 공통 필드
    /** 적용 법령 조문 (납세의무 근거 §7④⑤) */
    legalBasis: string;
    /**
     * **세율** 근거 조문 — 「지방세법」 §15② 본문 또는 단서.
     * ⚠️ `legalBasis`(§7)는 「취득으로 본다」는 납세의무 근거일 뿐 세율 근거가 아니다.
     */
    rateLegalBasis?: string;
    /** 주의사항·안내 메시지 */
    warnings: string[];
  };

  // ─── 부담부증여 분리 ───
  burdenedGiftBreakdown?: BurdenedGiftBreakdown;
  /** 배우자·직계존비속 매매(지법 §7⑪)의 처리 — 전체 증여 / 유상·증여 분리(`burdenedGiftBreakdown`에 부분별 세액) / 전체 유상 */
  familySaleOutcome?: "gift" | "split" | "onerous";
  /**
   * echo — §13의2 대신 종전 규정으로 계산한 이유. `before_enforcement` 2020.8.12. 전 취득(법률 제17473호
   * 부칙 제2조) · `addenda_6` 2020.7.10. 이전 매매계약(같은 법 부칙 제6조). 현행 체계면 undefined.
   * 결과 화면이 현행 §13의2 체계를 그리는 카드(중과 흐름도·주택 수별 세율표)를 숨기는 데 쓴다.
   */
  pre17473Regime?: "before_enforcement" | "addenda_6";
  /**
   * echo — §11①8호 연혁. `pre_16855` 2020.1.1. 전 취득(법률 제16855호 부칙 제3조) · `addenda_14`
   * 2019.12.31. 이전 매매계약 경과조치(같은 법 부칙 제14조). 6억 초과 9억 이하 주택이면 산식 대신 2%.
   */
  housingRateEra?: "pre_16855" | "addenda_14";

  // ─── 연부취득 회차별 신고 스케줄 ───
  /**
   * 연부취득 회차별 신고 스케줄 (각 회차 지급일 + 60일)
   * 연부취득인 경우에만 포함됨 (지방세법 §10 단서, 시행령 §20⑤)
   */
  installmentFilingSchedule?: Array<{
    paymentDate: string;          // 회차 지급일 (YYYY-MM-DD)
    deadline: string;             // 신고기한 (YYYY-MM-DD, 지급일 + 60일)
    label?: string;               // 회차 라벨
  }>;

  // ─── 취득 시기·신고 기한 ───
  acquisitionDate: string;       // 확정된 취득일 (YYYY-MM-DD)
  filingDeadline: string;        // 신고 기한 (YYYY-MM-DD)

  // ─── 비과세 ───
  isExempt: boolean;
  exemptionType?: AcquisitionExemptionType;

  // ─── 계산 과정 ───
  steps: AcquisitionCalculationStep[];

  // ─── 메타 ───
  appliedLawDate: string;
  warnings: string[];
  legalBasis: string[];
}

// ============================================================
// 과점주주 간주취득 결과
// ============================================================

export interface DeemedMajorShareholderResult {
  isSubjectToTax: boolean;
  deemedTaxBase: number;         // 간주취득 과세표준
  prevShareRatio: number;
  newShareRatio: number;
  taxableRatio: number;          // 과세 대상 지분율 (증가분 or 신규)
  corporateAssetValue?: number;  // 법인 보유 부동산등 장부상 총가액 (§10의6④ — 산식 표시용)
  /** §15② 단서 구분별 내역 (assetBuckets 제공 시) */
  buckets?: DeemedBucketBreakdown[];
  legalBasis: string;
  warnings: string[];
}

/** 버킷별 과세표준 내역 — 세액은 acquisition-tax.ts가 세율을 곱해 채운다 */
export interface DeemedBucketBreakdown {
  label?: string;
  bookValue: number;
  proviso: DeemedProviso;
  luxuryType?: string;
  /** 장부가액 × 과세 지분율 (§10의6④) */
  taxBase: number;
  /** §15② 본문·단서 세율 */
  rate?: number;
  /** floor(taxBase × rate) */
  tax?: number;
}
