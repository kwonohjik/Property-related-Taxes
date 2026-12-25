/**
 * 2027 귀속 이후 주택분 — 종합부동산세법 개정(법률 제22153호, 2026.12.22. 공포) 중 시행령을 기다리거나
 * 계산에 아직 들어가지 않은 것의 고지. 결과 경고와 1단계 연도 안내가 같은 문구를 쓴다.
 * 규칙이 반영되면 그 PR에서 해당 문구를 뺀다(docs/00-pm/comprehensive-2027-amendment.plan.md).
 */

const FIRST_YEAR = 2027;

export interface AmendmentNoticeContext {
  isCorporate: boolean;
  /** 1세대 1주택 세액공제 대상(실제·부부 특례·§8⑤ 의제) */
  isOneHouse?: boolean;
  isJointSpecial?: boolean;
  /** 직전연도 상당액을 자동 계산하는가 */
  usesPriorYearAuto?: boolean;
}

export function housingAmendment2027Notices(assessmentYear: number, ctx: AmendmentNoticeContext): string[] {
  if (assessmentYear < FIRST_YEAR) return [];
  const notices = [
    `공정시장가액비율은 시행령이 아직 개정되지 않아 개정 종합부동산세법(법률 제22153호) §8①의 하한 70%로 계산했습니다 — 확인 필요.` +
      (assessmentYear >= 2028
        ? " 정부 세제개편안은 2028년부터 3주택 이상 또는 조정대상지역 주택 보유자(1세대 1주택자 제외)에게 80%를 예고했습니다."
        : ""),
  ];
  if (ctx.isCorporate) return notices;
  notices.push(
    "거주 판정 기준과 공제금액 계산방법은 시행령(종합부동산세법 §8⑦ 위임)에서 정합니다. 아직 개정되지 않아 입력한 거주 여부와 공시가격(지분·감면 반영, 합산배제 제외)으로 계산했습니다 — 확인 필요.",
  );
  if (ctx.isOneHouse) {
    notices.push(
      "1세대 1주택 세액공제의 거주기간 기준과 금액 한도(개정 종합부동산세법 §9⑤⑧⑨ — 2027년 800만원, 2028년부터 600만원)는 아직 계산에 반영되지 않았습니다. 실제 세액과 다를 수 있습니다.",
    );
  }
  if (ctx.isJointSpecial) {
    notices.push(
      "부부 공동명의 1주택은 부부가 각각 낼 때의 세액 합계와 특례 세액 중 적은 금액으로 결정될 수 있습니다(개정 종합부동산세법 §10의2②). 이 결과는 특례 세액만 계산한 것입니다.",
    );
  }
  if (assessmentYear >= 2028 && ctx.usesPriorYearAuto) {
    notices.push(
      "세부담 상한의 직전연도 상당액에는 직전연도의 거주 여부별 기본공제와 세액공제 개정이 아직 반영되지 않았습니다. 상한이 적용된 세액은 실제와 다를 수 있습니다.",
    );
  }
  return notices;
}
