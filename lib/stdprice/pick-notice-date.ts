/**
 * 고시일자 선택 — 순수 함수(클라이언트·서버 공용).
 *
 * `load-partition.ts`는 `fs`를 import하므로 클라이언트에서 쓸 수 없다.
 * 모달이 시점을 계산해야 해서 이 함수만 별도 모듈로 뒀다(재수출은 load-partition에서).
 */

/**
 * 기준일 이하 고시일자 중 최대. 없으면 null.
 *
 * **기존 헬퍼와의 관계 (dual-truth 회피)** — `lib/hooks/useStandardPriceLookup.ts:35`의
 * `getDefaultPriceYear`는 **달력 cutoff**(토지 5/31·주택 4/30)로 공시연도를 *추정*한다.
 * 그 데이터에는 고시일이 없기 때문이다. 상가 기준시가는 **고시일자가 데이터에 실재**하므로
 * 추정이 불필요하다 — 두 헬퍼는 대상이 달라 dual-truth가 아니다.
 *
 * ⚠️ `getDefaultPriceYear`·`recommendLandPriceYear` 재사용 금지 — 시행 6/1·4/30 전제의
 *    보정이 들어 있는데 기준시가는 **시행 1/1**이라 보정이 없어야 한다.
 *
 * 법령 근거: 소득세법 시행령 §164③ — "새로운 기준시가가 고시되기 전에 취득 또는 양도하는
 * 경우에는 직전의 기준시가에 의한다." 고시 시점 = 시행일 1/1
 * (「2025년 오피스텔 및 상업용 건물에 대한 기준시가 고시」 국세청고시 제2024-39호, [시행 2025.1.1.]).
 */
export function pickNoticeDate(
  availableDates: readonly string[],
  refDate: string,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refDate)) return null;
  let best: string | null = null;
  for (const d of availableDates) {
    if (d <= refDate && (best === null || d > best)) best = d;
  }
  return best;
}

/**
 * 고시일자 목록을 아직 모를 때의 1차 추정 — 기준일 연도의 1월 1일.
 * 전 고시가 1/1 시행이므로 그 해 고시분이 존재하면 항상 맞다. 존재하지 않으면
 * 응답의 `availableDates`로 `pickNoticeDate` 재계산이 필요하다.
 */
export function guessNoticeDate(refDate: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(refDate) ? `${refDate.slice(0, 4)}-01-01` : null;
}

/**
 * 「최초고시」 시점의 고시일자 — 그 시군구에서 처음 고시된 고시일(`availableDates` 최소값). 없으면 null.
 *
 * 영 §164⑥은 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」를 쓴다. 호별 최초 고시일은 2005-01-01
 * (국세청 최초 고시)로 고정할 수 없다 — 2005~2022년에는 특별·광역시·세종·경기만 고시됐고 지방은 2023-01-01부터다
 * (`StdPriceNotice.sigungus`). 그래서 2005-01-01 고시분이 있는 시군구는 그날, 없으면 그 시군구의 첫 고시일이 된다.
 * 이 시군구 안에서 이 **호**가 처음 나오는 고시일은 더 늦을 수 있다 — `findUnitFirstNotice`.
 * `onOrBefore`(양도일)보다 늦은 첫 고시일은 null이다 — 호출부가 「양도일 전 고시분 없음」으로 안내한다.
 */
export function pickFirstDisclosureNotice(
  availableDates: readonly string[],
  /** 이 날짜 이하 고시분만 최초고시로 인정한다(양도일) — 양도 이후에야 처음 고시된 값은 양도 시점의 최초고시가 아니다. */
  onOrBefore?: string,
): string | null {
  let first: string | null = null;
  for (const d of availableDates) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && (first === null || d < first)) first = d;
  }
  if (first !== null && onOrBefore && first > onOrBefore) return null;
  return first;
}
