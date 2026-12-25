/** 2027 귀속부터의 거주 여부·기본공제 타입 (종합부동산세법 §7①·§8①②) — comprehensive.types.ts가 re-export */

/**
 * 과세기준일(6.1.) 현재 그 주택에 거주하는가.
 * - unavoidable: 1년 이상 계속 거주했으나 취학·질병·근무 등 부득이한 사유로 거주하지 못함(§8② — 사유는 시행령 대기)
 */
export type ResidenceStatus = "resident" | "non_resident" | "unavoidable";

export interface HousingDeduction2027Detail {
  kind: "one_house" | "joint_separate" | "corporate" | "general";
  /** 납세의무 기준(§7①) — 이 금액을 초과해야 과세. null = 기준을 적용하지 않음(§10의2 특례) */
  threshold: number | null;
  /** 기준과 비교한 공시가격 합산액 (합산배제 주택 포함) */
  thresholdValue: number;
  exceedsThreshold: boolean;
  /** 기본공제액 */
  amount: number;
  /** 거주 공제를 적용했는가 */
  isResident: boolean;
  /** general만 — 거주주택가액 / 주택가액합계액 */
  residenceHouseValue?: number;
  totalHouseValue?: number;
}

/** 시행령·해석이 정해지지 않아 함께 보여 주는 주택분 세액(농어촌특별세 포함) */
export interface AlternativeHousingOutcome {
  /**
   * - excluded_houses_not_counted: 납세의무 기준 합산에서 합산배제 주택을 빼면
   * - deemed_one_house_threshold: §8⑤ 의제자에게 14억 기준을 쓰면
   * - unavoidable_as_resident: 부득이한 사유를 거주로 인정하면
   */
  id: "excluded_houses_not_counted" | "deemed_one_house_threshold" | "unavoidable_as_resident";
  totalHousingTax: number;
}

/** 2027 귀속부터의 1세대 1주택 기간 공제 (§9⑧⑨⑪) — comprehensive-period-credit.ts */
export interface OneHousePeriodCredit {
  /** 적용한 공제율의 근거. none = 거주·보유 모두 5년 미만이거나 미입력 */
  basis: "residence" | "holding" | "none";
  rate: number;
  /** 입력한 만 거주 연수 (미입력 = undefined) */
  residenceYears?: number;
  residenceRate: number;
  /** 2027 귀속만 — 2028부터 보유기간 공제가 없다 */
  holdingRate?: number;
}
