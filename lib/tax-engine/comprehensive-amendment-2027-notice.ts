/**
 * 2027 귀속 이후 주택분 — 종합부동산세법 개정(법률 제22153호, 2026.12.22. 공포) 중 계산에 아직 들어가지 않은 것의 고지.
 *
 * 결과 경고와 1단계 연도 안내가 같은 문구를 쓴다. 규칙이 반영되면 그 PR에서 해당 문구를 뺀다
 * (공제·납세의무 PR-3, 세액공제 PR-4, 공정시장가액비율 PR-10 — docs/00-pm/comprehensive-2027-amendment.plan.md).
 */

/** 개정 기본공제·세액공제 문구가 적용되는 첫 귀속연도 */
const FIRST_YEAR = 2027;

export function housingAmendment2027Notices(assessmentYear: number, isCorporate: boolean): string[] {
  if (assessmentYear < FIRST_YEAR) return [];
  const ratio =
    `공정시장가액비율은 시행령이 아직 개정되지 않아 개정 종합부동산세법(법률 제22153호) §8①의 하한 70%로 계산했습니다 — 확인 필요.` +
    (assessmentYear >= 2028
      ? " 정부 세제개편안은 2028년부터 3주택 이상 또는 조정대상지역 주택 보유자(1세대 1주택자 제외)에게 80%를 예고했습니다."
      : "");
  if (isCorporate) return [ratio];
  return [
    ratio,
    "개정 종합부동산세법(법률 제22153호) 중 거주 여부에 따른 기본공제(§8①), 납세의무 기준 14억원·9억원(§7①), " +
      "1세대 1주택 세액공제의 거주기간 기준과 금액 한도(§9⑤⑧⑨)는 아직 계산에 반영되지 않았습니다. 실제 세액과 다를 수 있습니다.",
  ];
}
