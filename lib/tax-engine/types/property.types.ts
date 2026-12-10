/**
 * 재산세 계산 엔진 공유 타입 정의
 *
 * P1-01: PropertyTaxInput / PropertyTaxResult
 * P1-02: 서브엔진 4종 함수 시그니처 (구현은 각 파일)
 *
 * 하위 모듈 간 데이터 계약:
 *   - property-object.ts              (과세대상 판정)
 *   - property-land-classification.ts (토지 3분류)
 *   - property-house-scope.ts         (주택 범위·겸용·오피스텔)
 *   - property-tax-comprehensive-aggregate.ts (종합합산)
 *   - separate-aggregate-land.ts      (별도합산)
 *   - separate-taxation.ts            (분리과세)
 *   - property-tax.ts                 (메인 통합 엔진)
 */

import type {
  PropertyTaxpayerType,
  CoOwnershipShare,
  PropertyHeir,
} from "./property-object.types";
import type { LandDemolishedVerdictEcho } from "../separate-aggregate-land";
import type { PropertyJeonseFraudInput, PropertyJeonseFraudResultFields } from "./property-jeonse-fraud.types";
import type { SeparateTaxationCategory } from "../separate-taxation-classify";
import type { PropertyDemolishedKind } from "../property-separate-requirements";
import type { PropertyRequirementFact } from "../property-separate-requirements";

// ============================================================
// 1. 입력 타입 — PropertyTaxInput
// ============================================================

/**
 * 재산세 물건 유형 (지방세법 §104)
 * - housing   : 주택 (아파트·단독·연립·다세대)
 * - land      : 토지 (주택 외)
 * - building  : 건축물 (주거 외)
 * - vessel    : 선박
 * - aircraft  : 항공기
 */
export type PropertyObjectType =
  | "housing"
  | "land"
  | "building"
  | "vessel"
  | "aircraft";

/**
 * 건축물 세율 유형 (지방세법 §111①2호)
 * - general     : 일반 건축물 0.25%
 * - golf_course : 골프장 4%
 * - luxury      : 고급오락장 4%
 * - factory     : 공장 0.5% (도시지역 내 신·증설)
 */
export type BuildingTaxType = "general" | "golf_course" | "luxury" | "factory";

/**
 * 화재위험 건축물 등급 — 소방분 지역자원시설세 중과 (지방세법 §146③2호·2의2호, 시행령 §138)
 * - none             : 중과 없음 (×1)
 * - fire_hazard       : 화재위험 건축물 — §146③2호 ×2 (시행령 §138①: 4~10층·학원·극장·유흥장·숙박·공장·창고·주유소·위험물 등)
 * - large_fire_hazard : 대형 화재위험 건축물 — §146③2의2호 ×3 (시행령 §138②: 11층↑·대형마트·백화점·호텔·복합상영관·3만㎡↑ 복합건축물 등)
 */
export type FireHazardClass = "none" | "fire_hazard" | "large_fire_hazard";

/**
 * 토지 재산세 과세 유형 (지방세법 §106)
 * - comprehensive_aggregate : 종합합산과세대상 (§106①1호)
 * - separate_aggregate      : 별도합산과세대상 (§106①2호) — P4 구현
 * - separated               : 분리과세대상 (§106②) — P5 구현
 */
export type LandTaxType =
  | "comprehensive_aggregate"
  | "separate_aggregate"
  | "separated";

/**
 * 재산세 메인 계산 입력 (지방세법 §110)
 */
export interface PropertyTaxInput extends PropertyJeonseFraudInput {
  /** 물건 유형 */
  objectType: PropertyObjectType;

  /** 공시가격 (원) — 주택공시가격·개별공시지가·기준시가 등 */
  publishedPrice: number;

  /**
   * 직전연도 시가표준액(공시가격, 원) — 주택 과세표준상한제(지방세법 §110③) 계산용.
   * 미입력 시 상한 미작동(시행령 §109의2① 단서). objectType==="housing" 외에는 무시.
   */
  priorYearPublishedPrice?: number;

  /** 1세대 1주택 특례 적용 여부 (지방세법 §111의2) — 주택 전용 */
  isOneHousehold?: boolean;

  /** 도시지역 내 토지·건축물 여부 → 도시지역분(0.14%) 과세 (지방세법 §112) */
  isUrbanArea?: boolean;
  /** 도시지역 종합합산·별도합산 토지 — 과세기준일 현재 사실상 지목이 전·답·과수원·목장용지·임야인가(시행령 §111 1호). 「예」 = 도시지역분 제외, 「모름」·미입력 = 계산 + 확인 필요 */
  urbanExcludedLandCategory?: "yes" | "no" | "unknown";

  /** 건축물 세율 구분 — objectType==="building" 일 때 필수 */
  buildingType?: BuildingTaxType;

  /** 선박 유형 — objectType==="vessel" 전용. luxury=고급선박(§13⑤5호, 5%). 기본 general(0.3%) */
  vesselType?: "general" | "luxury";

  /**
   * 화재위험 건축물 등급 — 소방분 지역자원시설세 중과 (지방세법 §146③2호·2의2호).
   * objectType==="building" 전용. 미지정/"none"=중과 없음(×1).
   */
  fireHazardClass?: FireHazardClass;

  /**
   * 주택 건축물 부분 시가표준액 (원) — 주택 소방분 지역자원시설세 과세표준(지방세법 §146④ 단서, §4② 지자체장 산정).
   * objectType==="housing" 전용·선택. 미입력 시 주택 소방분 미산출. 주택공시가격(publishedPrice=토지+건물)과 별개.
   */
  housingBuildingValue?: number;

  /**
   * 직전연도 재산세 본세(§112①1호) 세액 (원) — 본세 세부담상한 계산에 사용 (direct 모드, 시행령 §118 1호 가목·2호 가목 단서 · 선박·항공기는 §118 명문 없음).
   * 도시지역분·지방교육세·지역자원시설세는 넣지 않는다(도시지역분은 `previousYearUrbanTax`로 따로).
   * 미입력 시 세부담상한 생략 + warnings에 안내 추가
   */
  previousYearTax?: number;
  /**
   * 직전연도 도시지역분(§112①2호·②) 세액 (원) — 비주택(건축물·토지, 분리과세 저율 토지 제외) 도시지역분 세부담상한용(direct 모드).
   * 지방세법 §122 괄호 「제112조제1항 각 호 및 같은 조 제2항에 따른 각각의 세액」·시행령 §118 「각각 산출한 세액」 — 본세와 따로 150%.
   * 2011년 과세분은 종전 「지방세법」에 따른 2010년도 도시계획세액 상당액(법률 제10221호 부칙 제6조의2①).
   * recompute 모드에서는 읽지 않는다(직전 과세표준으로 재산정). 주택은 `previousYearHousingUrbanTax`.
   */
  previousYearUrbanTax?: number;
  /** 직전연도 과세표준 (원) — recompute 모드(§118 본문) 직전 세율 재산정용 (건축물·종합합산 등 · 선박·항공기는 §118 명문 없음 — 건축물 방법을 따름) */
  previousYearTaxBase?: number;
  /** 세부담상한 모드 — "direct"(직전 세액 직접입력, 기본) | "recompute"(직전 과세표준 재산정) */
  taxCapMode?: "direct" | "recompute";

  /**
   * [부칙 제15조 경과조치] 직전연도 주택 재산세 본세 (§112①1호, 고지서 '재산세' 항목).
   * objectType==="housing" 전용. 입력 시 2024~2028 종전 §122(공시 구간별 105/110/130%) 세부담상한 적용.
   * 미입력 시 상한 미적용 + warnings. 종부세 내부 호출은 미전달 → 회귀 0. (§118 단서: 직전 실제 과세 세액)
   */
  previousYearHousingBaseTax?: number;

  /**
   * [부칙 제15조 경과조치 v2] 직전연도 주택 도시지역분 세액(§112①2호, 고지서 '도시지역분' 항목).
   * objectType==="housing" + isUrbanArea 전용. 입력 시 2024~2028 종전 §122 세부담상한을 도시지역분에
   * **본세와 별개로 각각** 적용(시행령 §118 본문). capRate는 본세와 동일(공시 구간별 105/110/130%).
   * 미입력 시 도시지역분 상한 미적용. 종부세 내부 호출은 미전달 → 회귀 0. (§118 2호 가목 단서: 직전 실제 과세 세액)
   */
  previousYearHousingUrbanTax?: number;

  /** 계산 기준일 (YYYY-MM-DD, 기본: 과세기준일 6월 1일) */
  targetDate?: string;

  /**
   * 토지 과세 유형 — objectType==="land" 일 때 사용 (지방세법 §106)
   * - separate_aggregate : 별도합산 엔진 (P4) 호출
   * - 미입력/기타: 스텁 에러 (P5 이후 구현 예정)
   */
  landTaxType?: LandTaxType;

  /**
   * 분리과세 판정 입력 — landTaxType==="separated" 시 사용
   * assessedValue는 publishedPrice에서 자동 설정됨
   */
  separateTaxationItem?: {
    landCategory?: string;
    actualUsage?: string;
    isFarmland?: boolean;
    isLivestockFarm?: boolean;
    /** 목장용지 전체 면적 (㎡) — §102①3호 "…계산한 토지면적의 범위에서 소유하는 토지" */
    pastureTotalLandArea?: number;
    /** 축종 키 — §102①3호 [표] 9종 */
    pastureLivestockType?: string;
    /** 가축 마릿수 — **직전 연도 연중 최고** (양도세 별표1의3의 「과세기간 평균」과 다름) */
    pastureLivestockCount?: number;
    /** 부대시설·초지·사료포 보유 — 없는 시설의 몫은 기준면적에 얹지 않는다 */
    pastureHasFacility?: boolean;
    pastureHasGrassland?: boolean;
    pastureHasFodder?: boolean;
    /** §102⑨1호 — 도시지역 목장용지 여부 */
    pastureIsUrbanArea?: boolean;
    /** §102⑨1호 — 1989.12.31 이전부터 소유(1990.1.1 이후 상속·법인합병 포함) */
    pastureOwnedBefore1990?: boolean;
    isProtectedForest?: boolean;
    isFactoryLand?: boolean;
    factoryLocation?: "industrial_zone" | "urban" | "other";
    /** 공장 전체 부속토지 면적 (㎡) — §102①1호 "기준면적 범위의 토지" 판정 대상 */
    factoryTotalLandArea?: number;
    /** 공장건축물 **연면적** (㎡) — 바닥면적이 아니다 (별표6 2호가) */
    factoryFloorArea?: number;
    /** 업종별 기준공장면적률 (%) — 「공장입지 기준고시」 별표1 */
    factoryAreaRatePercent?: number;
    /** 별표6 3호가1) 「산집법」 §20① 제한지역 — 추가 인정한도 10%(3,000㎡) / 그 밖 20% */
    factoryIsRestrictedZone?: boolean;
    /** 별표6 3호나·다·라·바 추가 인정면적 (㎡). 마목 제외 — 부속토지 면적 쪽에 넣는다. */
    factoryAdditionalRecognizedArea?: number;
    /**
     * 별표6 3호바 종업원용 체육시설용지 — 종업원수·시설별 면적.
     * 표 기준면적(비고 2-나·다·라)과 10% 상한을 엔진이 산출한다 (E4-06).
     */
    factoryEmployeeSportsFacility?: {
      employeeCount?: number;
      entityType?: "corporation" | "individual";
      playgroundArea?: number;
      tennisCourtArea?: number;
      indoorFloorArea?: number;
      indoorZoneMultiplier?: number;
    };
    /** §102①1호 단서 — 허가·사용승인 미이행 → 분리과세 전량 제외 */
    factoryIsUnpermitted?: boolean;
    isSaltField?: boolean;
    isTerminalOrParking?: boolean;
    isGolfCourse?: boolean;
    golfCourseType?: "member" | "public" | "simple";
    isHighClassEntertainment?: boolean;
    area?: number;
    ownerType?: "individual" | "corporation";
  };

  /**
   * 별도합산 단일 필지 데이터 — landTaxType==="separate_aggregate" 시 필수
   * 복수 필지 인별 합산은 API Orchestrator에서 직접 calculateSeparateAggregateTax() 호출
   */
  separateAggregateItem?: {
    id: string;
    jurisdictionCode: string;
    landArea: number;
    officialLandPrice: number;
    /**
     * 용도지역 — 「지방세법 시행령」 §101② 적용배율 결정. `ZoningDistrict`와 동일 집합.
     * 배율을 읽을 때만 필수(비철거 — 허가 «예» 또는 허가 칸이 없는 시행본(`propertyBuildingChain().areaInputs`, PSA-S2) · 철거 건축물 ∧ 2024.6.1.~ ∧ 앞 요건 통과 — `propertyDemolishedChain().asked.buildingFloorArea`) — 주택·그 전 시행본·앞 답이 접힘을 확정한 철거는 요구 0(PSA-E2 Q-8 · PSA-S1).
     */
    zoningDistrict?:
      | "exclusive_residential"
      | "semi_residential"
      | "commercial"
      | "general_residential"
      | "industrial"
      | "green"
      | "unplanned"
      | "management"
      | "agricultural"
      | "nature_preserve";
    buildingFloorArea?: number;
    isFactory?: boolean;
    factoryStandardArea?: number;
    demolished?: boolean;
    demolishedDate?: string;
    /** 철거된 것의 종류(PSA-E2) — 사슬이 읽을 때(철거일이 가장 긴 한시 기간 안일 때)만 필수(⑧·⑫가 막는다). 빈집 3년은 주택, 바닥면적 × 배율 범위는 건축물에만 */
    demolishedKind?: PropertyDemolishedKind;
    /** 철거 사실 칸 5종 — 사슬 걷기(`propertyDemolishedChain`)가 읽는 칸만 엔진이 읽는다(앞 답이 접힘을 확정한 뒤 칸 등 그 밖의 값은 무시) */
    demolishedPermit?: PropertyRequirementFact;
    demolishedOtherUse?: PropertyRequirementFact;
    demolishedVacantHouse?: PropertyRequirementFact;
    demolishedPublicUse?: PropertyRequirementFact;
    demolishedPublicUsePaid?: PropertyRequirementFact;
    /**
     * 본 경로(비철거) 건축물의 허가·사용승인 요건(PSA-E3 · 영 §101① 단서 — 과세기준일 2011.6.1.~) — `propertyBuildingPermitRequired(s)`일 때만 읽는다.
     * `yes` = 단서에 걸리지 않음 · `no` = 허가 등 미취득 또는 사용승인 없이 사용 중 · `unknown` = 모름. `yes`가 아니면 별도합산에서 접어 종합합산으로 이관한다 — 이 접힘은 용도지역·바닥면적 읽기보다 앞이라 그 칸이 비어 있어도 같다(PSA-S2).
     */
    buildingPermit?: PropertyRequirementFact;
  };

  /**
   * 같은 지방자치단체 관할구역에서 이 필지 외에 소유한 **별도합산**과세대상 토지 공시가액 합계(원, 0 이상 정수 — 0 = 없음).
   * 지방세법 §113①2호 합산 단위. 이 필지가 별도합산분을 가질 때만 읽는다(요구 술어 `propertyLandSplitRequired`).
   */
  otherSeparateAggregateValue?: number;
  /**
   * 같은 지방자치단체 관할구역에서 이 필지 외에 소유한 **종합합산**과세대상 토지 공시가액 합계(원, 0 이상 정수 — 0 = 없음).
   * 지방세법 §113①1호 합산 단위. 이 필지가 종합합산분(이관분 또는 직접 선택)을 가질 때만 읽는다.
   */
  otherComprehensiveValue?: number;

  /**
   * 납세의무자(지방세법 §107) 판정 입력 — 선택. 미입력 시 납세의무자 판정 생략(계산 100% 불변).
   * 특수 케이스(신탁·상속 미등기·공유·사실상소유자 불일치)에만 추가 필드 입력.
   */
  taxpayerInfo?: {
    /** 공부상 소유자 식별자 (§107②1호 fallback) */
    registeredOwner: string;
    /** 사실상 소유자 — 공부와 불일치 시 납세의무자(§107①본문) */
    actualOwner?: string;
    /** 신탁재산 여부 (§107②5호) */
    isTrust?: boolean;
    /** 신탁 유형 (자익/타익) */
    trustType?: "self" | "other";
    /** 위탁자(신탁 설정자) — isTrust 시 납세의무자(§107②5호, 현행법) */
    settlor?: string;
    /** 상속 미등기 여부 (§107②2호) */
    isInheritanceUnregistered?: boolean;
    /** 상속인 목록 (상속 미등기 시) — §107②2호 주된 상속자 판정(지분 최대 → 동률 시 연장자) */
    heirs?: PropertyHeir[];
    /** 공유 지분 목록 (§107①1호) — 2인 이상 시 지분별 안분 */
    coOwnershipShares?: CoOwnershipShare[];
    /** 종중재산 미신고 (§107②3호) → 공부상 소유자 */
    isClanProperty?: boolean;
    /** 연부 매매계약자 (§107②4호) — 국가 등과 연부매매 + 무상 사용권 */
    installmentBuyer?: string;
    /** 환지 체비지·보류지 사업시행자 (§107②6호) */
    projectOperator?: string;
    /** 외국인 항공기·선박 수입자 (§107②7호) */
    importer?: string;
    /** 파산재단 재산 (§107②8호) → 공부상 소유자 */
    isBankruptcyEstate?: boolean;
    /** 소유권 귀속 불명 시 사용자 (§107③) */
    ownershipUnclearUser?: string;

    // ── §107①2호: 주택 건물·부속토지 소유자 분리 ──
    /**
     * 주택 건물·부속토지 소유자 분리 여부 (지방세법 §107①2호).
     * true 시 buildingOwner·landOwner·landStdValue 모두 입력 필수.
     * 건물 시가표준액은 PropertyTaxInput.housingBuildingValue(§146④ 재사용) — 여기 넣지 않음.
     */
    isHouseSplit?: boolean;
    /** 건축물 소유자 식별자 (§107①2호) */
    buildingOwner?: string;
    /** 부속토지 소유자 식별자 (§107①2호) */
    landOwner?: string;
    /**
     * 부속토지 시가표준액 (원, §4① 개별공시지가 × 면적).
     * §107①2호 안분 기준. objectType==="housing" 전용.
     */
    landStdValue?: number;
  };
}

// ============================================================
// 2. 결과 타입 — PropertyTaxResult
// ============================================================

/**
 * 부가세 상세 (지방교육세·도시지역분·지역자원시설세)
 */
export interface PropertySurtaxDetail {
  /** 지방교육세 = 재산세 × 20% (지방세법 §151) */
  localEducationTax: number;
  /** 도시지역분 = 과세표준 × 0.14% (지방세법 §112, 도시지역만) */
  urbanAreaTax: number;
  /** 지역자원시설세 — 화재위험 중과 적용 후 최종 (지방세법 §146) */
  regionalResourceTax: number;
  /** 중과 전 §146③1호 base 소방분 (building + 화재위험 중과 시에만 노출) */
  regionalResourceTaxBeforeSurcharge?: number;
  /** 화재위험 중과 배율 — 2(§146③2호) 또는 3(§146③2의2호) (building + 중과 시에만) */
  fireHazardMultiplier?: number;
  /** 주택 건물분 소방분 과세표준 = 건물분가액 × 공정시장가액비율 (지방세법 §146④ 단서, housing 산출 시에만) */
  housingFireServiceTaxBase?: number;
}

/**
 * 분납 안내 (지방세법 §115)
 */
export interface InstallmentInfo {
  /** 분납 가능 여부 (산출세액 > 200,000) */
  eligible: boolean;
  /** 1차 납부액 — 주택: 7월 / 비주택: 납부기한까지 납부할 세액 */
  firstPayment: number;
  /** 2차 납부액 — 주택: 9월 / 비주택: 분할납부세액(납부기한이 지난 날부터 과세연도별 기간 이내 — `splitPeriodText`) */
  secondPayment: number;
  /**
   * 분납 근거 echo (세액 무관 — 결과 화면 문구 분기용, RO2612 view-acq-prop-comp-07).
   * housing = §115①3호 7·9월 1/2 / non_housing = §118 분할납부(납부기한이 지난 날부터 과세연도별 기간 이내 — `splitPeriodText`).
   * 이 필드 이전에 저장된 이력에는 없다.
   */
  basis?: "housing" | "non_housing";
  /**
   * 비주택 분할납부세액 산정 기준 echo — 분할납부 대상(eligible) 비주택에만 싣는다.
   * - "decree_116_1_incl_urban": 기준 세액 = 재산세 본세 + §112 도시지역분(지방세법 §112①·운영예규 법118-1 1.①).
   *   firstPayment = 납부기한까지 납부할 세액, secondPayment = 시행령 §116① 분할납부세액(구간 이하: 기준액 초과 금액 /
   *   구간 초과: 100분의 50 — 최대 금액). 기준액·구간·기간은 아래 split* echo(과세연도별).
   * - "decree_116_1": 종전 이력(본세만 기준) — 금액이 새 기준과 달라 화면이 금액을 싣지 않고 기준 문구만 그린다.
   * 필드가 없는 비주택 이력은 종전 1/2 균등 금액이라 마찬가지로 금액을 싣지 않는다.
   */
  splitAmountRule?: "decree_116_1" | "decree_116_1_incl_urban";
  /**
   * 분할납부 기준 세액 = 재산세 본세 + 도시지역분 — decree_116_1_incl_urban 비주택, 기준액 이하 비주택(같은 시·군·구 합산 안내용),
   * 각 기분 재산세액이 기준액 이하인 §115 주택(연 재산세액 — 합산 안내용). 이 필드 이전 이력의 비대상 결과에는 없다.
   */
  splitBase?: number;
  /** 분할납부 기준 세액에 포함된 §112 도시지역분 (decree_116_1_incl_urban 비주택) */
  splitUrbanAreaTax?: number;
  /**
   * 과세연도별 법 §118 기준액 — 납부세액이 이 금액을 「초과」하면 분할납부 (2011~2017·2018~2019: 500만원 / 2020~: 250만원).
   * 기준액 이하 비주택·§118 안내 플래그 없는 §115 주택에도 싣는다(같은 시·군·구 합산 안내용 — 2011년 전 과세연도는 없음).
   */
  splitThreshold?: number;
  /** 과세연도별 시행령 §116① 구간 경계 (1천만원 또는 500만원) */
  splitUpper?: number;
  /** 과세연도별 분할납부기간 문구 — 납부기한이 지난 날부터 N 이내 ("45일"·"2개월"·"3개월") */
  splitPeriodText?: string;
  /**
   * 주택 §118 안내 플래그 — 각 기분 재산세액(본세 + 도시지역분, 홀수 원은 1차)이 그 연도 기준액을 넘을 때만 true.
   * 금액은 계산하지 않는다(판정 단위 — 기분별·연세액 — 근거 미확보). 7월·9월 1/2(§115①3호) 금액은 그대로.
   */
  housingSplitNotice?: true;
  /** 소방분 지역자원시설세 §147② 준용 안내 대상(2022년분부터) — 건축물·선박, 주택은 건물분 소방분(§146④ 단서)이 산출되고 `housingSplitNotice`일 때 */
  fireServiceSplitNotice?: true;
  /** 2011년 전 과세연도 — §118 분할납부 기준 근거 미확보로 안내·금액을 싣지 않았다(확인 필요) */
  splitEraUnverified?: true;
}

/**
 * 납세의무자 판정 결과 (지방세법 §107) — taxpayerInfo 입력 시에만 PropertyTaxResult에 포함.
 */
export interface PropertyTaxpayerInfo {
  /** 납세의무자 유형 (§107 각 호) */
  type: PropertyTaxpayerType;
  /** 납세의무자 식별자 (공유는 대표=지분 최대자) */
  name: string;
  /** 법령 근거 */
  legalBasis: string;
  /** 납세의무자 판정 관련 경고 (공유 대표·신탁 위탁자 미입력 등) */
  warnings: string[];
}

/**
 * 공유재산 지분별 세액 안분 (지방세법 §107①1호) — co_owner + 지분 2인 이상 시.
 * 본세(determinedTax)와 부가세 포함 고지액(totalPayable) 두 기준을 모두 제공.
 */
export interface PropertyCoOwnershipDistribution {
  distributions: Array<{
    /** 공유자 식별자 */
    ownerId: string;
    /** 지분율 */
    shareRatio: number;
    /** 본세(determinedTax) 지분 안분액 (원) — floor 잔액은 마지막 공유자 흡수 */
    taxAmount: number;
    /** 부가세 포함 고지액(totalPayable) 지분 안분액 (원) */
    totalAmount: number;
  }>;
  /** 안분 합산 오차 (본세 기준, 0이어야 정상) */
  roundingDiff: number;
}

/**
 * §107①2호 주택 건물·부속토지 소유자 분리 세액 안분 결과.
 * objectType==="housing" + taxpayerInfo.isHouseSplit===true 시에만 PropertyTaxResult에 포함.
 *
 * 안분 알고리즘 (BigInt 전체 연산 — overflow 방지):
 *   buildingTaxAmount = floor(determinedTax × buildingStdValue / sum)
 *   landTaxAmount     = determinedTax − buildingTaxAmount  (잔액 흡수)
 *   동일 패턴으로 totalPayable 안분
 */
export interface PropertyHouseSplitDistribution {
  /** 건축물 소유자 식별자 */
  buildingOwner: string;
  /** 건축물 시가표준액 (원, §4② — housingBuildingValue 재사용) */
  buildingStdValue: number;
  /** 건축물 소유자 귀속 본세 (determinedTax 안분액, 원) */
  buildingTaxAmount: number;
  /** 건축물 소유자 귀속 고지액 (totalPayable 안분액, 원) */
  buildingTotalAmount: number;
  /** 부속토지 소유자 식별자 */
  landOwner: string;
  /** 부속토지 시가표준액 (원, §4① 개별공시지가 × 면적) */
  landStdValue: number;
  /** 부속토지 소유자 귀속 본세 (determinedTax 잔액 흡수, 원) */
  landTaxAmount: number;
  /** 부속토지 소유자 귀속 고지액 (totalPayable 잔액 흡수, 원) */
  landTotalAmount: number;
  /** 건물 안분 비율 = buildingStdValue / (buildingStdValue + landStdValue) — 표시용 */
  buildingRatio: number;
}

/**
 * 종합합산 이관 사유 — 별도합산 선택 필지의 이관분(PSA-E4 · 철거 요건 사유 `permit`·`other_use`·`public_use_unpaid`는 PSA-E2).
 * `factory_area_excess`·`pasture_area_excess`는 **분리과세** 선택 필지의 면적 한도 초과분(PSE — 영 §102①1호·3호). `area_excess`(바닥면적 × 배율 초과)와 의미가 달라 재사용하지 않는다.
 */
export type PropertyLandSplitTransferReason =
  | "no_building"
  | "demolished_period"
  | "permit"
  | "other_use"
  | "public_use_unpaid"
  | "building_permit"
  | "area_excess"
  | "factory_area_excess"
  | "pasture_area_excess"
  | "direct_type";

/** 토지 한 분류(별도합산 또는 종합합산)의 합산 과세 내역 — 이 필지 몫 + 같은 관할구역 합산 echo. */
export interface PropertyLandSplitClass {
  /** 이 필지의 이 분류 공시가액 */
  ownValue: number;
  /** 같은 관할구역 타 토지 공시가액 합계(입력) */
  otherValue: number;
  /** 합산 가액 = ownValue + otherValue */
  combinedValue: number;
  /** 합산 과세표준 = 합산 가액 × 공정시장가액비율 */
  combinedTaxBase: number;
  /** 합산 산출세액(누진세율 1회 적용) */
  combinedGrossTax: number;
  /** 이 필지 몫 = floor(합산 산출세액 × ownValue / combinedValue) */
  share: number;
  /** 합산 과세표준이 속한 구간의 세율 */
  appliedRate: number;
  /** 그 구간의 누진공제액 */
  progressiveDeduction: number;
  /** 이 필지 자기 과세표준 = ownValue × 공정시장가액비율 (도시지역분 기준) */
  ownTaxBase: number;
}

/** 분리과세 필지의 면적 한도 echo — 결과 카드가 «왜 갈렸나»를 판정과 같은 값으로 말한다. */
export interface PropertyLandSplitAreaLimit {
  kind: "factory" | "pasture";
  /** 부속토지(목장용지) 전체 면적 ㎡ */
  totalArea: number;
  /** 공장입지기준면적(별표6) 또는 가축별 기준면적(영 §102①3호 [표]) ㎡ */
  standardArea: number;
  /** 분리과세 인정면적 = min(전체, 기준) ㎡ */
  recognizedArea: number;
  /** 종합합산 이관 면적 ㎡ */
  excessArea: number;
}

/** 분리과세분(한도 안) 세액 echo — 종전 `calculateSeparateTax` 값 그대로. */
export interface PropertyLandSplitSeparated {
  category: SeparateTaxationCategory;
  /** 0.0007(저율·목장) | 0.002(일반·공장) */
  appliedRate: number;
  /** 인정분 시가표준액 */
  ownValue: number;
  /** 인정분 과세표준 = ownValue × 공정시장가액비율(70%) */
  ownTaxBase: number;
  /** 인정분 산출세액 = ownTaxBase × appliedRate */
  tax: number;
  areaLimit: PropertyLandSplitAreaLimit;
}

/**
 * 토지(별도합산·종합합산) 분류별 합산 과세 결과 — echo. 합계·판정은 최상위 필드가 유지한다.
 * 별도합산 선택 필지의 별도합산 인정분(`separate`)·종합합산 이관분(`comprehensive`), 직접 종합합산 선택은 `comprehensive`만.
 */
export interface PropertyLandSplitResult {
  /** 별도합산 선택 필지의 별도합산 인정분(합산 과세) — 분리과세분은 `separated`(이름 혼동 주의) */
  separate?: PropertyLandSplitClass;
  /**
   * 분리과세 선택 필지의 한도 안(인정분) — 단일세율·합산 없음(법 §113①3호). 공장용지·목장용지가 면적 한도를 넘을 때만 있다(PSE).
   * 넘는 부분은 `comprehensive`(종합합산 이관분)가 싣는다.
   */
  separated?: PropertyLandSplitSeparated;
  comprehensive?: PropertyLandSplitClass & { transferReasons: PropertyLandSplitTransferReason[] };
  /** 세부담상한 전 이 필지 합계(별도합산분 몫 + 종합합산분 몫) */
  taxBeforeCap: number;
  /** 세부담상한 계산 내역 — 직전 기준을 구한 경우에만 */
  cap?: {
    applied: boolean;
    capRate: number;
    basisTax: number;
    /** 별도합산분 직전 재산정액(별도합산 선택 전용) */
    basisTaxSeparate?: number;
    /** 분리과세분 직전 재산정액(분리과세 선택 + recompute 전용 — `basisTaxSeparate`와 다른 키) */
    basisTaxSeparated?: number;
    basisTaxComprehensive?: number;
  };
  /** 합산 단위 라벨 — 「지방세법」 §113① «해당 지방자치단체 관할구역» */
  jurisdictionBasis: string;
  /**
   * 철거ㆍ멸실 특례 판정 echo(PSA-E2 · 영 §103의2) — 철거 필지에서만. 접힘 사유·적용 기간·읽은 칸 집합(화면이 «왜 이 칸이 필요했나»를 같은 값으로 말한다). 판정·세액 불변.
   */
  demolishedVerdict?: LandDemolishedVerdictEcho;
}

/**
 * 재산세 메인 계산 결과
 *
 * ※ 종부세 연동 핵심 필드:
 *   - taxBase       : 재산세 과세표준 → 종부세 비율 안분에 사용
 *   - determinedTax : 재산세 부과세액 → 종부세 재산세공제에 사용
 */
export interface PropertyTaxResult extends PropertyJeonseFraudResultFields {
  // ── 과세표준 ──
  /** 공정시장가액비율 적용 전 공시가격 */
  publishedPrice: number;
  /** 공정시장가액비율 (주택 0.60 / 토지·건축물 0.70 / 선박·항공기 1 — 비율 미적용) */
  fairMarketRatio: number;
  /** 선박·항공기 — 과세표준 = 시가표준액(지방세법 §110②), 공정시장가액비율 미적용. 결과 카드·PDF가 비율 행 대신 이 근거를 표시 */
  fairMarketRatioNotApplied?: true;
  /** 과세표준 = 공시가격 × 공정시장가액비율 → 천원 절사 (지방세법 §110). 주택은 §110③ 과세표준상한 적용 후 값 */
  taxBase: number;

  // ── 과세표준상한 (주택, 지방세법 §110③ — housing 적용 시에만) ──
  /** 과세표준상한 적용 전 당해연도 과세표준 (= calcTaxBase 원값) */
  taxBaseBeforeCap?: number;
  /** §110③ 과세표준상한 실제 적용 여부 (상한액 < 당해 과세표준일 때만 true) */
  taxBaseCapApplied?: boolean;
  /** 과세표준상한액 = 직전연도 과세표준 상당액 + (당해 과세표준 × 5%) */
  taxBaseCapLimit?: number;
  /** 직전연도 과세표준 상당액 = 직전 시가표준액 × 당해 공정시장가액비율 (시행령 §109의2①) */
  priorYearTaxBaseEquivalent?: number;
  /** 과세표준상한율 (시행령 §109의2② — 0.05) */
  taxBaseCapRate?: number;

  // ── 산출세액 ──
  /** 적용 세율 (소수, 예: 0.001 = 0.1%) */
  appliedRate: number;
  /** 산출세액 (세율 적용 후 원 미만 절사) */
  calculatedTax: number;

  // ── 세부담상한 ──
  /** 세부담상한 적용 전 산출세액 */
  calculatedTaxBeforeCap: number;
  /** 세부담상한율 (예: 1.05 = 105%) — 미적용 시 1 */
  taxCapRate: number;
  /** 세부담상한 적용 후 확정세액 */
  determinedTax: number;
  /** 세부담상한 산정 모드 — direct(직전 세액 직접입력) | recompute(직전 과표 재산정, §118 본문). 미적용 시 undefined */
  taxCapMode?: "direct" | "recompute";
  /** 세부담상한(§122) 기준 직전연도 세액상당액 (cap 비교 기준값) */
  taxCapBasisTax?: number;
  /** recompute 모드 재산정 상세 (direct·미적용 시 undefined) */
  recomputeDetail?: {
    /** 직전 연도 (taxYear - 1) */
    priorYear: number;
    /** 직전 과세표준 (= previousYearTaxBase) */
    priorTaxBase: number;
    /** 직전 단일세율 (건축물·선박·항공기). 누진 토지는 undefined */
    appliedRate?: number;
    /** 재산정 직전 세액상당액 (= taxCapBasisTax) */
    recomputedTax: number;
  };

  /**
   * 주택 세부담상한 경과조치(부칙 제15조) 적용 결과 — objectType==="housing" + 경과조치 적용 시에만.
   * v1 본세. 도시지역분(§112①2호) 상한은 v2.
   */
  housingTransitionalCap?: {
    /** 경과조치 상한 실제 적용 여부 */
    applied: boolean;
    /** 공시가격 구간별 상한율 (1.05/1.10/1.30) */
    capRate: number;
    /** 직전연도 본세 (입력값, §118 단서) */
    previousYearBaseTax: number;
    /** 본세 상한 한도 = floor(직전본세 × capRate) */
    baseCapLimit: number;
    /** 상한 적용 전 산출세액 */
    baseCalculatedTax: number;
    /** 결정 본세 (= determinedTax) */
    baseDeterminedTax: number;
    /** 법령 근거 (부칙 제15조) */
    legalBasis: string;

    // ── [v2 §118 본문 "각각 산출"] 도시지역분(§112①2호) 세부담상한 — isUrbanArea + 직전 도시지역분 입력 + 적용 시에만 ──
    /** 도시지역분 상한 실제 적용 여부 */
    urbanApplied?: boolean;
    /** 직전연도 도시지역분 (입력값, §118 2호 가목 단서) */
    previousYearUrbanTax?: number;
    /** 상한 전 도시지역분 산출 = floor(과세표준 × 0.14%) */
    urbanCalculatedTax?: number;
    /** 도시지역분 상한 한도 = floor(직전 도시지역분 × capRate) — 본세와 동일 capRate */
    urbanCapLimit?: number;
    /** 결정 도시지역분 (= surtax.urbanAreaTax, 상한 적용 후) */
    urbanDeterminedTax?: number;
  };

  /**
   * 비주택 도시지역분(§112①2호·②) 세부담상한 echo (지방세법 §122 괄호 「각각의 세액」·시행령 §118) —
   * 도시지역 + 상한 대상(건축물·토지, 분리과세 저율 토지 제외) + 직전 도시지역분(직접 입력 또는 재산정)이 있을 때만.
   */
  nonHousingUrbanCap?: {
    /** direct = 직전 도시지역분 직접 입력 · recompute = 직전 과세표준 × 1천분의 1.4 재산정 */
    mode: "direct" | "recompute";
    /** 직전 연도 도시지역분 상당액(입력값 또는 재산정값) */
    priorUrbanTax: number;
    /** recompute — 직전 과세표준 */
    priorTaxBase?: number;
    /** 상한 전 도시지역분 산출 = floor(과세표준 × 0.14%) */
    urbanCalculatedTax: number;
    /** 상한 한도 = floor(직전 도시지역분 상당액 × 150%) */
    urbanCapLimit: number;
    /** 결정 도시지역분 (= surtax.urbanAreaTax) */
    urbanDeterminedTax: number;
    /** 상한으로 실제 줄었는가 (urbanDeterminedTax < urbanCalculatedTax) */
    capped: boolean;
  };

  // ── 부가세 ──
  /** 부가세 상세 */
  surtax: PropertySurtaxDetail;
  /** 합산 부가세 */
  totalSurtax: number;

  // ── 최종 납부세액 ──
  /** 총 납부세액 = determinedTax + totalSurtax */
  totalPayable: number;

  // ── 분납 안내 ──
  installment: InstallmentInfo;

  // ── 메타 ──
  /** 1세대1주택 특례 적용 여부 */
  oneHouseSpecialApplied: boolean;
  /** 계산 근거 법령 목록 */
  legalBasis: string[];
  /** 경고 메시지 (전년도 세액 미입력 등) */
  warnings: string[];
  /** 계산 기준일 */
  targetDate: string;

  /** 토지(별도합산·종합합산 선택) 분류별 합산 과세 내역 — 해당 경로에서만 */
  landSplit?: PropertyLandSplitResult;

  // ── 납세의무자 (지방세법 §107) — taxpayerInfo 입력 시에만 ──
  /** 납세의무자 판정 결과 */
  taxpayer?: PropertyTaxpayerInfo;
  /** 공유재산 지분별 안분 (co_owner + 지분 2인 이상) */
  coOwnershipDistribution?: PropertyCoOwnershipDistribution;
  /**
   * §107①2호 주택 건물·부속토지 소유자 분리 세액 안분.
   * objectType==="housing" + taxpayerInfo.isHouseSplit===true + 시가표준액 양쪽 입력 시에만 존재.
   * 대표 납세의무자(taxpayer.type)는 시가표준액 큰 쪽(building_owner 또는 land_owner).
   */
  houseSplitDistribution?: PropertyHouseSplitDistribution;
}

// ============================================================
// 3. 서브엔진 함수 시그니처 (P1-02) — 구현은 각 파일에 있음
// ============================================================

/**
 * 과세대상 판정 서브엔진 인터페이스 (P2 구현)
 * property-object.ts의 determinePropertyTaxObject()
 */
export interface PropertyObjectDetermination {
  /** 과세 대상 여부 */
  isSubjectToTax: boolean;
  /** 비과세 여부 (§109) */
  isExempt: boolean;
  /** 비과세 사유 */
  exemptReason?: string;
  /** 감면율 (0~1) */
  reductionRate?: number;
  /** 최종 공시가격 (겸용·부속토지 분리 후) */
  adjustedPrice: number;
  /** 법령 근거 */
  legalBasis: string[];
  /** 경고 */
  warnings: string[];
}

/**
 * 종합합산 토지 세액 계산 서브엔진 인터페이스 (P3 구현)
 * property-tax-comprehensive-aggregate.ts의 calculateComprehensiveAggregate()
 */
export interface ComprehensiveAggregateTaxResult {
  /** 인별 전국 합산 과세표준 */
  totalTaxBase: number;
  /** 산출세액 */
  calculatedTax: number;
  /** 세부담상한 적용 후 확정세액 */
  determinedTax: number;
  /** 지자체별 안분세액 목록 */
  jurisdictionAllocation: Array<{
    jurisdiction: string;
    allocationRatio: number;
    allocatedTax: number;
  }>;
  legalBasis: string[];
  warnings: string[];
}

/**
 * 별도합산 토지 세액 계산 서브엔진 인터페이스 (P4 구현)
 * separate-aggregate-land.ts의 calculateSeparateAggregateTax()
 */
export interface SeparateAggregateTaxResult {
  /** 기준면적 이내 과세표준 */
  recognizedTaxBase: number;
  /** 기준면적 초과분 (종합합산 이관) */
  excessTaxBase: number;
  /** 산출세액 */
  calculatedTax: number;
  /** 확정세액 */
  determinedTax: number;
  legalBasis: string[];
  warnings: string[];
}

/**
 * 분리과세 토지 세액 계산 서브엔진 인터페이스 (P5 구현)
 * separate-taxation.ts의 calculateSeparateTaxationTax()
 */
export interface SeparateTaxationTaxResult {
  /** 분리과세 유형 (low_rate | general | heavy) */
  category: "low_rate" | "general" | "heavy";
  /** 적용 세율 */
  appliedRate: number;
  /** 산출세액 */
  calculatedTax: number;
  /** 종부세 배제 여부 */
  excludedFromComprehensive: boolean;
  legalBasis: string[];
  warnings: string[];
}
