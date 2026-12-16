/**
 * 직전연도 재산세상당액의 1세대 1주택 특례세율(지방세법 §111의2) 안내 게이트 — 화면 전용 술어.
 *
 * 적용 연도 범위의 단일 소스는 엔진 술어 `isOneHouseSpecialRateYear`(property-tax.ts — 재산세 계산기·종부세 당해·직전연도 공용).
 * 화면이 연도를 따로 적지 않는다.
 * 직전연도 = 과세연도 − 1.
 */

import { isOneHouseSpecialRateYear } from "@/lib/tax-engine/property-tax";

/** 과세연도의 직전연도 재산세상당액에 §111의2 특례세율이 쓰일 수 있는 연도인가 */
export function isPriorOneHouseSpecialRateYear(assessmentYear: number): boolean {
  return isOneHouseSpecialRateYear(assessmentYear - 1);
}
