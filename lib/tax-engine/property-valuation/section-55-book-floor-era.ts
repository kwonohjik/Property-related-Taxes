/**
 * 상증령 §55① 후단 장부가액 하한 연혁 게이트 (계획 V-8 — KoreanLaw 실독 2026-12-17).
 *
 * - 2003.10.1. 시행본(MST 60433) §55①에는 후단이 없다.
 * - 대통령령 제18177호(2003.12.30. 공포, 2004.1.1. 시행, MST 58826)가 후단 전체(「장부가액(취득가액에서
 *   감가상각비를 차감한 가액…)」 정의 괄호와 「정당한 사유」 단서 포함)를 한 번에 신설했다.
 * - 부칙 <제18177호> 제2조: 「이 영 시행후 상속이 개시되거나 증여하는 분부터 적용한다.」
 * - 2009.2.4. 개정(제21292호)은 전단 0원 하한만 넣었다 → 시기별 문언은 1종이라 boolean으로 충분하다.
 */

/** §55① 후단 시행일 (UTC 자정) — 평가기준일이 이 날 이후면 장부가액 하한 */
export const SECTION_55_BOOK_FLOOR_FROM = new Date(Date.UTC(2004, 0, 1));

/**
 * 평가기준일에 §55① 후단 장부가액 하한이 있는지.
 * 날짜를 모르면(간편 미리보기 등) 현행 규정으로 본다 — `hasSection56PaidInRule`과 같은 관례.
 */
export function hasSection55BookFloorRule(evaluationDate: Date | undefined): boolean {
  if (!evaluationDate || isNaN(evaluationDate.getTime())) return true;
  return evaluationDate.getTime() >= SECTION_55_BOOK_FLOOR_FROM.getTime();
}
