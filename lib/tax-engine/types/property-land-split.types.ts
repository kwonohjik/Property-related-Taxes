/**
 * 재산세 토지 분류별 합산 과세 echo 타입 — `property.types.ts` 800줄 정책 분리(그 파일이 재수출한다).
 */
import type { LandDemolishedVerdictEcho } from "../separate-aggregate-land";
import type { SeparateTaxationCategory } from "../separate-taxation-classify";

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
  | "low_value_building_na"
  | "low_value_building_da"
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
