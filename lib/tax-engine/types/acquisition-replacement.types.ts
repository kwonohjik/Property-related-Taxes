/**
 * 토지수용 등 대체취득 취득세 감면 입력·결과 타입 — 지방세특례제한법 §73
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §4)
 *
 * 모두 optional — `isReplacementReduction`이 꺼져 있으면 후보를 만들지 않는다.
 * 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ · Zod ⑫ 몫). 빈칸을 0·false로 메꾸지 않는다.
 */

/** replacement: §73① 대체취득 · repurchase: §73③ 환매권 행사 매수 */
export type ReplacementPath = "replacement" | "repurchase";
/** 대체취득 기간의 시기 — 사업인정고시일 또는 그 전 협의매수 계약일(운영 예규 법73-1) */
export type ReplacementStartKind = "project_notice" | "negotiated_contract";
/** 「보상금을 마지막으로 받은 날」과 괄호 예외 3종 */
export type ReplacementBasisKind = "last_payment" | "operator_reason" | "land_compensation" | "bond_maturity";
/** 대체 부동산 소재 — 종전 부동산이 있는 시·도 / 연접 시·군·구 / 연접 시·도 / 그 밖 */
export type ReplacementRegion = "same_sido" | "adjacent_sigungu" | "adjacent_sido" | "other";
/** price_minus_compensation: 취득가격(과세표준) − 보상금 · standard_value_diff: 새 시가표준액 − 종전 수용 당시 시가표준액(2018.12.31. 이전 비입증) */
export type ReplacementExcessMethod = "price_minus_compensation" | "standard_value_diff";

export interface ReplacementReductionInput {
  /** 카드 토글 — 꺼져 있으면 후보 없음 */
  isReplacementReduction?: boolean;
  replacementPath?: ReplacementPath;
  replacementStartKind?: ReplacementStartKind;
  /** 사업인정고시일 또는 그 전 협의매수 계약일(YYYY-MM-DD) */
  replacementStartDate?: string;
  /** 보상금 합계(원) */
  replacementCompensationTotal?: number;
  /** 이미 다른 대체취득에 충당한 보상금(원) — 없으면 0을 직접 입력(빈칸≠0) */
  replacementCompensationUsed?: number;
  replacementBasisKind?: ReplacementBasisKind;
  /** 마지막 보상금을 받은 날 또는 괄호 예외의 날(YYYY-MM-DD) */
  replacementBasisDate?: string;
  /** 매매·공매·교환: 대체 부동산 계약일 · 신축: 건축허가일 */
  replacementContractDate?: string;
  /** 건축 중인 주택 분양 */
  replacementIsPresale?: boolean;
  replacementPresaleDate?: string;
  replacementRegion?: ReplacementRegion;
  /** 연접 시·도·그 밖 지역일 때 「소득세법」 §104의2① 지정지역 소재 */
  replacementInDesignatedArea?: boolean;
  /** 농지 — 「지방세특례제한법」 §6① 자경농민 요건(미충족=1년) */
  replacementIsSelfFarmer?: boolean;
  /** 종전 부동산 기준 부재부동산 소유자(영 §34②) — yes면 불성립 */
  replacementAbsentee?: "yes" | "no";
  /** 취득일 2018.12.31. 이전 — 사실상 취득가격 입증 취득(영 §34①1호 각 목) 여부 */
  replacementPriceProven?: boolean;
  /** 취득일 2018.12.31. 이전 + 입증 아님 — 사업인정고시일 현재 종전 부동산 시가표준액(원) */
  replacementOldStandardValue?: number;
}

/** 결과 — 결과 카드(⑦) 표시용 */
export interface ReplacementDetail {
  isEligible: boolean;
  path?: ReplacementPath;
  /** 취득세 감면세액(= 산출세액 − 초과액 세액 · 환매권은 전액) */
  amount: number;
  /** 초과액 — 환매권 경로는 undefined */
  excess?: number;
  /** 초과액에 부과하는 취득세 */
  excessTax?: number;
  excessMethod?: ReplacementExcessMethod;
  /** 사용 가능 보상금 = 보상금 합계 − 이미 충당한 보상금 */
  usableCompensation?: number;
  /** 대체취득 기한(YYYY-MM-DD) */
  deadline?: string;
  /** 초과액 재계산으로 줄어드는 지방교육세·농특세 6호분 */
  localEducationTaxReduction: number;
  ruralSpecialTaxReduction: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}

/**
 * §73 면제와 함께 적용된 다른 감면 1건 — 지방세특례제한법 §180 단서(2011.1.1. 이후 현행 모두 §73은 다른 특례와 함께 적용)
 * §73로 먼저 면제하고 남은 초과액 세액에 거는 순차 적용(사용자 결정 2026-12-17 · 해석례 없음 — 확인 필요).
 * 최상위 `reductionAmount`·감면 부가세 3종은 §73분과 이 감면분의 합계다.
 */
export interface StackedReduction {
  type: "first_home" | "self_cultivation" | "birth_childcare" | "jeonse_fraud" | "private_rental" | "urban_redev" | "agri_facility" | "return_farmer" | "seomin_house" | "veteran_loan" | "population_decline" | "unsold_apt" | "rural_housing" | "vacant_house" | "knowledge_center" | "startup" | "factory_relocation";
  label: string;
  legalBasis: string;
  /** 남은 초과액 세액에 대한 취득세 감면세액 */
  amount: number;
  /** §73 면제 뒤 남은 초과액 세액(이 감면의 산출세액) */
  remainingTax: number;
  formula?: string;
  localEducationTaxReduction: number;
  ruralSpecialTaxReduction: number;
  ruralSpecialTaxOnReduction: number;
}
