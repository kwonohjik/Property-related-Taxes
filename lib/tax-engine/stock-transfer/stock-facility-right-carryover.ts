/**
 * 시설물이용권(법 §94①4호 나목)의 이월과세 기간 — 법 §97의2①, 영 §163의2①.
 *
 * 증여일이 2023.1.1. 전이면 5년, 이후면 10년. 부동산과 같은 경계 상수를 쓴다.
 */
import { addYears } from "../utc-date";
import { TEN_YEAR_RULE_CUTOFF } from "../transfer-tax-carryover-eligibility";

export function facilityCarryoverYears(giftDate: Date): 5 | 10 {
  return giftDate < TEN_YEAR_RULE_CUTOFF ? 5 : 10;
}

export function isWithinFacilityCarryoverPeriod(giftDate: Date, transferDate: Date): boolean {
  return transferDate <= addYears(giftDate, facilityCarryoverYears(giftDate));
}
