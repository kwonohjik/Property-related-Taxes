/**
 * 2027 귀속 이후 주택분 — 종합부동산세법 개정(법률 제22153호, 2026.12.22. 공포) 중 시행령을 기다리거나
 * 계산에 아직 들어가지 않은 것의 고지. 결과 경고와 1단계 연도 안내가 같은 문구를 쓴다.
 * 규칙이 반영되면 그 PR에서 해당 문구를 뺀다(docs/00-pm/comprehensive-2027-amendment.plan.md).
 */

import { PROPERTY, PROPERTY_CONST } from "./legal-codes/property";

const FIRST_YEAR = 2027;

export interface AmendmentNoticeContext {
  isCorporate: boolean;
  /** 직전연도 상당액을 자동 계산하는가 */
  usesPriorYearAuto?: boolean;
  /** 재산세 1세대 1주택 비율(43~45%)을 쓰는 경우인가 — 1세대 1주택자이고 주택이 1채 */
  isOneHouseSingle?: boolean;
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
  // 특례 비율이 새 연도분으로 개정돼 연도 목록에 들어가면 저절로 빠진다
  if (ctx.isOneHouseSingle && !PROPERTY_CONST.ONE_HOUSE_FMR_BRACKET_YEARS.includes(assessmentYear)) {
    notices.push(
      `1세대 1주택의 재산세 공정시장가액비율 43~45%(${PROPERTY.FAIR_MARKET_RATIO_ONE_HOUSE})는 2026년분까지만 정해져 있어, ` +
        `재산세와 재산세 공제액을 본칙 ${PROPERTY_CONST.FAIR_MARKET_RATIO_HOUSING * 100}%로 계산했습니다. ${assessmentYear}년분 특례가 정해지면 재산세와 종합부동산세가 달라질 수 있습니다 — 확인 필요.`,
    );
  }
  if (assessmentYear >= 2028 && ctx.usesPriorYearAuto) {
    notices.push(
      `세부담 상한의 직전연도 상당액은 직전연도(${assessmentYear - 1}년)의 법으로 계산했습니다. 거주 여부와 거주기간은 직전연도 6월 1일 현재로 보았습니다 — 시행령 §5②2호는 연령과 보유기간의 기준일만 정하고 있어 확인 필요.`,
    );
  }
  return notices;
}
