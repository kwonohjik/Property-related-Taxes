/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) — 시점 게이트 단일 소스
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md D-9)
 *
 * 화면(카드 노출·토글)도 이 파일을 직접 import한다 — 구간 재정의 금지. 날짜는 `YYYY-MM-DD` 문자열 비교, 기간 계산은 `civil-period`.
 *
 * | 조문 | 구간 | 내용 |
 * |---|---|---|
 * | §58의2 | 취득일 2017.1.1.~2017.12.31. | ① 50%(부칙 제14477호 제10조) · ② 50% |
 * |  | 2018.1.1.~2022.12.31. | ① 35% · ② 50% |
 * |  | 2023.1.1.~2025.12.31. | ① 35% · ② 35% |
 * |  | 2026.1.1.~2028.12.31. | ① 35%(수도권·인구감소지역 제외 + 설립승인일 ≥ 2026.1.1.이면 15%) · ② 35% |
 * | §58의3 | 창업일 2021.1.1.~2026.12.31. | 취득일은 창업일(벤처는 확인일)부터 4년(청년 5년) 이내 · 벤처는 취득일 2024.1.1. 이후 |
 * | §80 | 취득일·이전일 2022.1.1.~2027.12.31. | 최소납부는 2019.1.1.부터라 이 구간에서는 항상 적용 |
 */
import { ACQUISITION_BUSINESS_CONST as C } from "./legal-codes";
import { periodEndFromMonths } from "./civil-period";
import { format, parseISO } from "./utc-date";

export type BusinessOutOfRange = "before_start" | "sunset";

/** `iso`한 날부터 `months`개월 — 만료일(초일 불산입 · 민법 §157·§160) `YYYY-MM-DD` */
export function periodEndIso(iso: string, months: number): string {
  return format(periodEndFromMonths(parseISO(iso.slice(0, 10)), months), "yyyy-MM-dd");
}

export interface KnowledgeCenterRegime {
  outOfRange?: BusinessOutOfRange;
  /** ① 설립자 기본 감면율 — 2017년 취득은 50%(부칙 제14477호 제10조) */
  founderRate: number;
  /** ② 최초 분양 입주자 감면율 — 2023.1.1. 전은 50% */
  firstBuyerRate: number;
  /** ① 수도권 15% 판정이 필요한 취득일(2026.1.1. 이후) — 소재지·설립승인일 입력 대상 */
  capitalTierApplies: boolean;
}

export function resolveKnowledgeCenterRegime(acquisitionDate: string): KnowledgeCenterRegime {
  const d = acquisitionDate.slice(0, 10);
  return {
    outOfRange: d < C.KC_FROM ? "before_start" : d > C.KC_UNTIL ? "sunset" : undefined,
    founderRate: d <= C.KC_2017_UNTIL ? C.KC_RATE_50 : C.KC_RATE_35,
    firstBuyerRate: d < C.KC_SECOND_35_FROM ? C.KC_RATE_50 : C.KC_RATE_35,
    capitalTierApplies: d >= C.KC_CAPITAL_FROM,
  };
}

/** §58의3 창업일 게이트 — 창업일 2021.1.1.~2026.12.31. */
export function resolveStartupFounded(foundedDate: string): BusinessOutOfRange | undefined {
  const d = foundedDate.slice(0, 10);
  return d < C.SU_FOUNDED_FROM ? "before_start" : d > C.SU_FOUNDED_UNTIL ? "sunset" : undefined;
}

/** §58의3 — 창업일(벤처는 확인일)부터 4년(청년 5년) 이내 만료일 */
export function startupPeriodEnd(baseDate: string, youth: boolean): string {
  return periodEndIso(baseDate, youth ? C.SU_PERIOD_MONTHS_YOUTH : C.SU_PERIOD_MONTHS);
}

export function resolveFactoryRelocRange(acquisitionDate: string): BusinessOutOfRange | undefined {
  const d = acquisitionDate.slice(0, 10);
  return d < C.FR_FROM ? "before_start" : d > C.FR_UNTIL ? "sunset" : undefined;
}

/** §80 최소납부(§177의2) 적용 취득일 — 2019.1.1. 이후 */
export function factoryMinTaxApplies(acquisitionDate: string): boolean {
  return acquisitionDate.slice(0, 10) >= C.FR_MIN_TAX_FROM;
}
