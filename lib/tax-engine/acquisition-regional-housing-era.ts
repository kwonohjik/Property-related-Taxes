/**
 * 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) — 시점 게이트 단일 소스
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md D-9)
 *
 * 화면(카드 노출·토글)도 이 파일을 직접 import한다 — 구간 재정의 금지. 날짜는 `YYYY-MM-DD` 문자열 비교, 기간 계산은 `civil-period`.
 *
 * | 조문 | 구간 | 내용 |
 * |---|---|---|
 * | §75의5 | ~2024.12.31. | 없음 |
 * |  | 2025.1.1.~12.31. | ③ 체제 — 인구감소지역만 · 유상거래만(신축 없음) · 한도 없음 · 가액 3억 |
 * |  | 2026.1.1.~2028.12.31. | ④⑤⑥ 체제 — 관심지역·신축 추가 · 75만원/150만원 한도 · 12억 · 조정대상지역 제외 |
 * |  | 2029.1.1.~ | 일몰 |
 * | §33의3④ | 2025.12.31.~2026.12.31. | 적용 |
 * | §16 | ~2018.12.31. | 범위 밖(종전 전용 100㎡ 체제) |
 * |  | 2019.1.1.~2021.12.31. | 「취득일 현재 해당 시·군·구 거주」 요건 포함 |
 * |  | 2022.1.1.~2027.12.31. | 현행 |
 * | §75의6 | 철거일 ≥ 2026.1.1. | 취득일은 철거일부터 3년 이내이고 2028.12.31. 이전 |
 */
import { ACQUISITION_REGIONAL_CONST as C } from "./legal-codes";
import { periodEndFromMonths } from "./civil-period";
import { format, parseISO } from "./utc-date";

export type RegionalOutOfRange = "before_start" | "sunset";

export interface PopDeclineRegime {
  outOfRange?: RegionalOutOfRange;
  /** 2026.1.1.~ ④ 체제 — 관심지역·신축·한도·12억·조정대상지역 제외 */
  clause4: boolean;
}

export function resolvePopDeclineRegime(acquisitionDate: string): PopDeclineRegime {
  const d = acquisitionDate.slice(0, 10);
  return {
    outOfRange: d < C.POP_FROM ? "before_start" : d > C.POP_UNTIL ? "sunset" : undefined,
    clause4: d >= C.POP_CLAUSE4_FROM,
  };
}

export function resolveUnsoldAptRange(acquisitionDate: string): RegionalOutOfRange | undefined {
  const d = acquisitionDate.slice(0, 10);
  return d < C.UNSOLD_FROM ? "before_start" : d > C.UNSOLD_UNTIL ? "sunset" : undefined;
}

export interface RuralHousingRegime {
  outOfRange?: RegionalOutOfRange;
  /** 2019.1.1.~2021.12.31. — 취득일 현재 해당 시·군·구 거주 요건 */
  residentRequired: boolean;
}

export function resolveRuralHousingRegime(acquisitionDate: string): RuralHousingRegime {
  const d = acquisitionDate.slice(0, 10);
  return {
    outOfRange: d < C.RURAL_FROM ? "before_start" : d > C.RURAL_UNTIL ? "sunset" : undefined,
    residentRequired: d >= C.RURAL_FROM && d <= C.RURAL_RESIDENT_UNTIL,
  };
}

export type VacantRangeFailure = "demolished_before_start" | "acquired_before_demolition" | "after_three_years" | "sunset";

/**
 * §75의6① — 철거일 기준 시작(2026.1.1.) · 취득일이 철거일 뒤 · 「철거된 날부터 3년 이내」(민법 §157 초일 불산입 → 철거일의 36개월 뒤 응당일이 마지막 날) · 일몰.
 * @param sunsetUntil 일몰일(기본 현행) — 일몰이 연장되면 3년 요건이 먼저 걸릴 수 있어 단위 테스트가 가상 일몰을 넘긴다
 */
export function resolveVacantHouseRange(
  demolishDate: string,
  acquisitionDate: string,
  sunsetUntil: string = C.VACANT_UNTIL,
): { failure?: VacantRangeFailure; periodEnd: string } {
  const demolish = demolishDate.slice(0, 10);
  const acq = acquisitionDate.slice(0, 10);
  const periodEnd = format(periodEndFromMonths(parseISO(demolish), C.VACANT_PERIOD_MONTHS), "yyyy-MM-dd");
  if (demolish < C.VACANT_DEMOLISH_FROM) return { failure: "demolished_before_start", periodEnd };
  if (acq < demolish) return { failure: "acquired_before_demolition", periodEnd };
  // 일몰과 3년 중 먼저 오는 쪽을 사유로 쓴다
  if (acq > sunsetUntil && sunsetUntil <= periodEnd) return { failure: "sunset", periodEnd };
  if (acq > periodEnd) return { failure: "after_three_years", periodEnd };
  if (acq > sunsetUntil) return { failure: "sunset", periodEnd };
  return { periodEnd };
}
