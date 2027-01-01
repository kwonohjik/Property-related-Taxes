/**
 * 재산세 별도합산 타입 — `separate-aggregate-land.ts` 800줄 정책 분리(그 파일이 재수출한다).
 */
import type {
  PropertyDemolishedKind,
  PropertyDemolishedVerdict,
  PropertyRequirementFact,
} from "./property-separate-requirements";

// ============================================================
// 타입 정의
// ============================================================

/**
 * 용도지역 코드 — 「지방세법 시행령」 제101조 제2항 [표] 구분.
 *
 * 배율 정본은 `local-tax-zone-multiplier.ts`. 주거지역은 전용(5배)·일반(4배)·준주거(3배)가
 * 모두 달라 통합 `residential` 키로는 배율을 결정할 수 없으므로 **세분 값만 허용**한다.
 */
export type ZoningDistrict =
  | "exclusive_residential" // 전용주거지역 5배
  | "semi_residential"      // 준주거지역 3배
  | "commercial"            // 상업지역 3배
  | "general_residential"   // 일반주거지역 4배
  | "industrial"            // 공업지역 4배
  | "green"                 // 녹지지역 7배
  | "unplanned"             // 미계획지역 4배
  | "management"            // 관리지역 (도시지역 외) 7배
  | "agricultural"          // 농림지역 (도시지역 외) 7배
  | "nature_preserve";      // 자연환경보전지역 (도시지역 외) 7배

/** 단일 필지 입력 */
export interface SeparateAggregateLandItem {
  /** 필지 식별자 */
  id: string;
  /** 관할 지자체 코드 */
  jurisdictionCode: string;
  /** 토지 면적 (㎡) */
  landArea: number;
  /** 개별공시지가 (원/㎡) */
  officialLandPrice: number;
  /** 용도지역 — 배율을 읽을 때만 필수(비철거 · 철거 건축물 ∧ 2024.6.1.~ — PSA-E2 Q-8). 읽는데 없으면 입구(⑧·⑫)가 막고 엔진은 던진다 */
  zoningDistrict?: ZoningDistrict;
  /** 건축물 바닥면적 (㎡) — 기준면적 계산 기초 */
  buildingFloorArea?: number;
  /** 공장용지 여부 */
  isFactory?: boolean;
  /** 공장입지기준면적 (㎡) — 공장용지의 별도합산 한도 */
  factoryStandardArea?: number;
  /** 건축물 철거 여부 */
  demolished?: boolean;
  /** 철거일 (YYYY-MM-DD) */
  demolishedDate?: string;
  /**
   * 철거 요건 입력(PSA-E2 · 영 §103의2) — 철거된 것의 종류와 사실 칸 5종. `demolished`일 때 `demolishedKind`는 필수(없으면 종합합산 + 확인 필요).
   * 사실 칸은 사슬 걷기(`propertyDemolishedChain`)가 읽는 칸만 읽는다(앞 답이 접힘을 확정한 뒤 칸 등 읽히지 않은 칸의 stale 값은 판정을 바꾸지 못한다).
   */
  demolishedKind?: PropertyDemolishedKind;
  demolishedPermit?: PropertyRequirementFact;
  demolishedOtherUse?: PropertyRequirementFact;
  demolishedVacantHouse?: PropertyRequirementFact;
  demolishedPublicUse?: PropertyRequirementFact;
  demolishedPublicUsePaid?: PropertyRequirementFact;
  /**
   * 본 경로(비철거) 건축물의 허가·사용승인 요건(PSA-E3 · 영 §101① 단서 — 공장용·영업용 건축물 공통). 과세기준일 2011.6.1.~에서 `yes`가 아니면
   * 별도합산 불성립 → 종합합산 이관(미선택·모름 포함 — 엔진 직접 호출은 던지지 않고 접는다. 입구 차단은 ⑧·⑫). 철거 필지는 `demolishedPermit`이 맡아 읽지 않는다.
   */
  buildingPermit?: PropertyRequirementFact;
  /** 건축물 시가표준액(원) — 영 §101①2호 나목·다목 비율 판정 */
  buildingStandardValue?: number;
  /** 토지 법인 소유 여부 — 다목(2% 이상 5% 미만)에서만 읽는다 */
  corporateOwned?: PropertyRequirementFact;
  /** 그 건축물을 사업장(법 §85①10호)으로 사용하는지 — 다목에서만 읽는다 */
  usedAsWorkplace?: PropertyRequirementFact;
  /** 부속토지 시가표준액(원) — 엔진이 입력한 공시가격 합계를 싣는다(요청 본문에는 없다) */
  landStandardValue?: number;
  /** 과세기준일 (YYYY-MM-DD, 기본: 당해년도 6월 1일) */
  taxBaseDate?: string;
}

/** 별도합산 계산 입력 */
export interface SeparateAggregateInput {
  /** 납세자 식별자 */
  taxpayerId: string;
  /** 과세연도 */
  targetYear: number;
  /** 전국 보유 별도합산 대상 토지 목록 */
  landList: SeparateAggregateLandItem[];
  /** 전년도 세부담 상당세액 (세부담상한용, 없으면 상한 미적용) */
  previousYearTax?: number;
}

/** 단일 필지 별도합산 판정 결과 */
export interface LandSeparateCheckResult {
  landId: string;
  /** 별도합산 인정 여부 */
  isSeparateAggregate: boolean;
  /** 별도합산 인정 면적 (㎡) */
  recognizedArea: number;
  /** 종합합산 이관 초과 면적 (㎡) */
  excessArea: number;
  /** 적용 기준면적 (㎡) */
  baseArea: number;
  /** 적용 배율 (공장: 0 = 공장입지기준면적 직접 적용) */
  multiplier: number;
  /** 철거 특례 적용 여부 */
  demolishedGraceApplied: boolean;
  /** 판정 근거 법령 상수 */
  legalBasis: string;
  /** 경고 메시지 */
  warnings: string[];
  /** 저가 건축물 부속토지 제외(영 §101①2호) — `na` 2% 미달 · `da` 2~5% 법인·사업장 미사용. 제외되지 않으면 없음 */
  lowValueExclusion?: "na" | "da";
  /** 본 경로 허가·사용승인 요건에 걸려 종합합산으로 접었는가(PSA-E3 · 영 §101① 단서) — 비철거 필지에서만 true */
  buildingPermitFolded?: boolean;
  /** 철거 특례 판정 echo(PSA-E2) — 철거 필지에서만. 접힘 사유·적용 기간·읽은 칸 집합(UI 결과 표시용 — 판정 불변) */
  demolishedVerdict?: LandDemolishedVerdictEcho;
}

/** `judgePropertyDemolishedLand` 결과 중 화면·이관 사유 매핑이 읽는 부분 */
export type LandDemolishedVerdictEcho = Pick<
  PropertyDemolishedVerdict,
  "kind" | "foldReason" | "inputAt" | "periodMonths" | "periodAllKinds" | "areaClauseApplied" | "vacantHouseExtensionUnconfirmed" | "required"
>;

/** 지자체별 안분 결과 */
export interface JurisdictionSeparateAllocation {
  jurisdictionCode: string;
  /** 해당 지자체 별도합산 인정분 공시지가 합계 */
  allocatedOfficialValue: number;
  /** 안분 비율 (0~1) */
  allocationRatio: number;
  /** 안분 세액 (원) */
  allocatedTax: number;
}

/** 면적·가액 분리 결과 */
export interface SplitResult {
  landId: string;
  /** 별도합산 인정분 공시지가 (원) */
  separateOfficialValue: number;
  /** 종합합산 이관분 공시지가 (원) */
  excessOfficialValue: number;
}

/** 별도합산과세 계산 최종 결과 */
export interface SeparateAggregateResult {
  // ── 필지별 판정 ──
  landChecks: LandSeparateCheckResult[];

  // ── 별도합산 집계 ──
  /** 별도합산 인정분 공시지가 합계 */
  totalSeparateOfficialValue: number;
  /** 종합합산 이관분 공시지가 합계 (초과분) */
  totalExcessOfficialValue: number;
  /** 공정시장가액비율 (0.70) */
  fairMarketValueRatio: number;
  /** 전국 합산 별도합산 과세표준 (원) */
  taxBase: number;

  // ── 세액 계산 ──
  /** 산출세액 (누진세율 적용) */
  grossTax: number;
  /** 세부담상한 적용 후 세액 */
  taxAfterCap: number;
  /** 적용 상한율 (1.50, 미적용 시 undefined) */
  appliedCapRate?: number;

  // ── 지자체별 안분 ──
  jurisdictionAllocation: JurisdictionSeparateAllocation[];

  // ── 메타 ──
  legalBasis: string[];
  warnings: string[];
}
