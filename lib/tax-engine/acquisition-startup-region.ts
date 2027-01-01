/**
 * 창업중소기업(지특법 §58의3①) 지역 판정 — 2027.1.1. 개정(법률 제22178호) · 부칙 제9조
 *
 * - 2026.12.31. 이전 취득: 「과밀억제권역 외의 지역에서 창업」(사용자 확인 칸)만 본다.
 * - 2027.1.1. 이후 취득: 「수도권 외의 지역(수도권 내 인구감소지역을 포함한다)」에서 창업하고 그 지역에서 취득(부칙 제9조①).
 *   다만 2027.1.1. 전에 과밀억제권역 외의 수도권에서 창업한 기업은 「각 호 외의 부분」만 종전 규정(부칙 제9조②) — 취득지 제한 없음.
 *   ①1호 단서(인구감소지역 취득 부동산 면제)는 경과조치 대상이 아니다.
 *
 * 화면(⑤④⑧)도 이 파일을 직접 import한다. 인구감소지역은 지특법 §2①5의2(「지방자치분권 및 균형성장에 관한 특별법」 지정)라
 * 세목별 수도권·광역시 제외를 두지 않은 지정 목록 전체를 본다(`classifyPopulationDeclineArea`가 빼는 광역시 자치구 포함).
 */
import { ACQUISITION_BUSINESS_CONST as C } from "./legal-codes";
import { classifyPopulationDeclineArea, taxFilteredPopulationDeclineDesignation, toSigunguCode } from "./data/population-decline-areas";

const CAPITAL_SIDO = ["11", "28", "41"];

/** 수도권(서울·인천·경기) 시·군·구 */
export function isCapitalSigungu(code: string): boolean {
  const sgg = toSigunguCode(code);
  return sgg !== null && CAPITAL_SIDO.includes(sgg.slice(0, 2));
}

/** 지특법상 인구감소지역 — `date` 현재 지정 */
export function isStartupDeclineArea(code: string, date: string): boolean {
  return classifyPopulationDeclineArea(code, date).kind === "decline"
    || taxFilteredPopulationDeclineDesignation(code, date)?.kind === "decline";
}

/** 「수도권 외의 지역(수도권 내 인구감소지역을 포함한다)」 */
export function isOutsideCapitalArea(code: string, date: string): boolean {
  return !isCapitalSigungu(code) || isStartupDeclineArea(code, date);
}

/** 2027.1.1. 개정 지역 요건이 걸리는 취득일인가 */
export function startupRegion2027Applies(acquisitionDate: string): boolean {
  return acquisitionDate.slice(0, 10) >= C.SU_REGION_FROM;
}

/** 「과밀억제권역 외의 지역에서 창업」 확인 칸이 필요한가 — 2027 이후 창업분은 수도권 외 요건이 대신한다 */
export function startupNeedsCongestionAnswer(foundedDate: string | undefined): boolean {
  return !foundedDate || foundedDate.slice(0, 10) < C.SU_REGION_FROM;
}
