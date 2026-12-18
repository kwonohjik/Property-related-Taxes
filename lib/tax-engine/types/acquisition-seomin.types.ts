/**
 * 서민주택 취득세 면제(지특법 §33②) 입력·결과 타입
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4)
 *
 * 모두 optional — `isSeominHouseReduction`이 꺼져 있으면 후보를 만들지 않는다.
 * 면적·가액은 별도 입력 없이 기존 `areaSqm`·엔진 `taxBase`를 쓴다.
 */

/** 영 §15③ 1가구 1주택 — one_house: 취득일 현재 1주택 · sell_prior_within_60d: 취득일부터 60일 이내 종전 주택 매각 · other: 그 밖 */
export type SeominHousehold = "one_house" | "sell_prior_within_60d" | "other";

export interface SeominHouseReductionInput {
  /** 카드 토글 — 꺼져 있으면 후보 없음 */
  isSeominHouseReduction?: boolean;
  seominHousehold?: SeominHousehold;
  /** sell_prior_within_60d — 종전 주택 매각일(YYYY-MM-DD). 취득일 ≤ 매각일 ≤ 취득일+60일 */
  seominPriorSaleDate?: string;
  /** §33② 상시거주 목적(2019.1.1. 이후 취득) — 미확인이면 불성립 */
  seominResideIntent?: boolean;
}

/** 결과 — 결과 카드(⑦) 표시용 */
export interface SeominHouseDetail {
  isEligible: boolean;
  /** 취득세 면제세액 = 산출세액 전액(§177의2 85% 적용 안 함) */
  amount: number;
  /** 취득세 감면율(지방교육세 연동) — 1 */
  reductionRate?: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}
