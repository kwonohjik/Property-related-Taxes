/**
 * 농업용 시설(지특법 §6②)·귀농인(§6④) 취득세 감면 — 취득일 연혁 단일 소스
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §2·D-7·D-8·D-18)
 *
 * 화면(귀농 기간 미리보기·위치 칸 노출)도 이 파일을 직접 import한다 — 구간 재정의 금지.
 * 날짜는 `YYYY-MM-DD` 문자열 비교(경계 당일은 새 체계) · 기간은 `utc-date`(응당일, 없으면 그 달 말일 — 민법 §157·§160).
 *
 * §6② 농업용 시설
 * | 취득일 | 바뀐 것 |
 * |---|---|
 * | ~2010.12.31. | 감면 판정 안 함 |
 * | 2011.1.1.~2018.12.31. | 영 §3④ 시설 기준 없음 |
 * | 2019.1.1.~2020.12.31. | 영 §3④ — 소재지 도시지역 밖 · 주소지 20km |
 * | 2021.1.1.~ | 주소지 30km · 영 §3⑤ 축산 시설 목록 |
 * | 2027.1.1.~ | 일몰(2026.12.31.까지) |
 *
 * §6④ 귀농인
 * | 취득일 | 바뀐 것 |
 * |---|---|
 * | 2011.1.1.~2021.12.31. | 귀농일부터 3년 이내 취득 농지·임야 · 영 §3② 기준 없음 |
 * | 2022.1.1.~ | 농업용 시설 추가 · 취득일부터 60일 이내 귀농 괄호 · 영 §3② 기준(농지·임야) / §3④ 기준(시설) |
 * | 2028.1.1.~ | 일몰(2027.12.31.까지) |
 */
import { ACQUISITION_AGRI_CONST as A, ACQUISITION_CONST } from "./legal-codes";
import { addDays, differenceInCalendarDays, format, isRealIsoDate, parseISO } from "./utc-date";
import { periodEndFromMonths } from "./civil-period";

export type AgriOutOfRange = "before_2011" | "sunset";

export interface AgriFacilityRegime {
  /** 판정 범위(2011.1.1.~2026.12.31.) 밖 */
  outOfRange?: AgriOutOfRange;
  /** 영 §3④ 시설 기준(소재지 도시지역 밖·주소지 거리) 적용 — 2019.1.1.~ */
  criteriaApplies: boolean;
  /** 주소지 거리 한도(km) — 2019~2020 20km · 2021~ 30km */
  maxKm: number;
  /** 영 §3⑤ 축산 시설 목록(사육시설·소독 및 방역 시설·착유실·집란실 등) — 2021.1.1.~ */
  livestockListed: boolean;
}

export function resolveAgriFacilityRegime(acquisitionDate: string): AgriFacilityRegime {
  const d = acquisitionDate.slice(0, 10);
  const km30 = d >= ACQUISITION_CONST.SELF_CULTIVATION_30KM_FROM;
  return {
    outOfRange: d < A.FROM ? "before_2011" : d > A.AGRI_FACILITY_UNTIL ? "sunset" : undefined,
    criteriaApplies: d >= A.FACILITY_CRITERIA_FROM,
    maxKm: km30 ? ACQUISITION_CONST.SELF_CULTIVATION_MAX_DISTANCE_KM : ACQUISITION_CONST.SELF_CULTIVATION_MAX_DISTANCE_KM_PRE_2021,
    livestockListed: km30,
  };
}

export interface ReturnFarmerRegime {
  outOfRange?: AgriOutOfRange;
  /** 대상에 농업용 시설 포함 · 영 §3② 기준(농지·임야)·영 §3④ 기준(시설) 적용 — 취득일 2022.1.1.~ */
  facilityAllowed: boolean;
  criteriaApplies: boolean;
  /** 취득일부터 60일 이내 귀농 괄호 — 취득일 또는 귀농일이 2022.1.1.~ (법률 제18656호 부칙 제3조②, 계획서 V-3) */
  parenthesisApplies: boolean;
}

/** `returnFarmDate`가 없으면 괄호는 취득일만으로 본다 */
export function resolveReturnFarmerRegime(acquisitionDate: string, returnFarmDate?: string): ReturnFarmerRegime {
  const d = acquisitionDate.slice(0, 10);
  const is2022 = d >= A.RETURN_FARMER_2022_FROM;
  const farmIs2022 = returnFarmDate !== undefined && returnFarmDate.slice(0, 10) >= A.RETURN_FARMER_2022_FROM;
  return {
    outOfRange: d < A.FROM ? "before_2011" : d > A.RETURN_FARMER_UNTIL ? "sunset" : undefined,
    facilityAllowed: is2022,
    criteriaApplies: is2022,
    parenthesisApplies: is2022 || farmIs2022,
  };
}

export type ReturnFarmPeriodKind = "within_3y" | "within_60d" | "outside" | "invalid_date";

export interface ReturnFarmPeriod {
  kind: ReturnFarmPeriodKind;
  /** within_3y: 귀농일 다음 날부터 센 경과일이 아니라 귀농일 ~ 취득일의 달력 일수 · within_60d: 취득일 ~ 귀농일 일수 */
  days?: number;
  /** within_3y 만료일(귀농일의 3년 응당일) */
  threeYearEnd?: string;
}

/** 귀농일과 취득일의 관계 — 3년 이내(귀농일 ≤ 취득일 ≤ 만료일 — 민법 §157·§160) · 60일 괄호(취득일 ≤ 귀농일 ≤ 취득일+60일, 괄호 적용 시) · 그 밖 */
export function resolveReturnFarmPeriod(acquisitionDate: string, returnFarmDate: string, parenthesisApplies: boolean): ReturnFarmPeriod {
  const acq = acquisitionDate.slice(0, 10);
  const farm = returnFarmDate.slice(0, 10);
  if (!isRealIsoDate(acq) || !isRealIsoDate(farm)) return { kind: "invalid_date" };
  const acqD = parseISO(acq);
  const farmD = parseISO(farm);
  // 「귀농일부터 3년」 만료일 — 민법 §157(초일 불산입)·§160②③(지방세기본법 §23)
  const threeYearEnd = format(periodEndFromMonths(farmD, A.RETURN_FARMER_YEARS * 12), "yyyy-MM-dd");
  if (farm <= acq) {
    return acq <= threeYearEnd
      ? { kind: "within_3y", days: differenceInCalendarDays(acqD, farmD), threeYearEnd }
      : { kind: "outside", threeYearEnd };
  }
  const limit = format(addDays(acqD, A.WITHIN_DAYS), "yyyy-MM-dd");
  if (parenthesisApplies && farm <= limit) return { kind: "within_60d", days: differenceInCalendarDays(farmD, acqD), threeYearEnd };
  return { kind: "outside", threeYearEnd };
}
