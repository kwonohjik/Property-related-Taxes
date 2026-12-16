/**
 * 직전연도 재산세상당액의 1세대 1주택 특례세율(지방세법 §111의2) 안내 게이트 — 화면 전용 술어.
 *
 * 적용 연도 범위의 단일 소스는 엔진 상수 `PROPERTY_CONST.ONE_HOUSE_SPECIAL_FIRST_YEAR`·`LAST_YEAR`
 * (엔진 `calcPreviousYearEquivalent`의 `specialRateYear`와 같은 범위 — 화면이 연도를 따로 적지 않는다).
 * 직전연도 = 과세연도 − 1.
 */

import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";

/** 과세연도의 직전연도 재산세상당액에 §111의2 특례세율이 쓰일 수 있는 연도인가 */
export function isPriorOneHouseSpecialRateYear(assessmentYear: number): boolean {
  const priorYear = assessmentYear - 1;
  return (
    priorYear >= PROPERTY_CONST.ONE_HOUSE_SPECIAL_FIRST_YEAR &&
    priorYear <= PROPERTY_CONST.ONE_HOUSE_SPECIAL_LAST_YEAR
  );
}
