/**
 * 종합부동산세법 §10의2 부부 공동명의 1주택자 특례 — 결과 경고 문구 (집행기준 10의2-5의2-1).
 *
 * 세액 계산은 바꾸지 않는다. 엔진은 입력 공시가격·지분율 그대로 계산하므로,
 * 특례 대상 주택(합산배제·§8④ 의제가 아닌 일반주택)에 지분율 100% 미만이 들어오면
 * 배우자 지분이 빠진 채 계산된다(시행령 §5의2⑥⑦은 배우자 지분 합산). 부부 외 공유자 지분일 수도 있어
 * 막지 않고 경고만 한다.
 *
 * 납세의무자 문구는 시행령 §5의2③ 연혁을 따른다 — 2026년분부터 「합의로 정한 사람」,
 * 2025년분까지 「지분율이 높은 사람(같으면 합의)」(대통령령 제36132호 부칙 제6조).
 */
import { COMPREHENSIVE } from "./legal-codes";

/** 시행령 §5의2③ 「합의로 정한 사람」 개정이 처음 적용되는 과세연도 (2026.2.27. 시행 · 시행 이후 납세의무 성립분) */
export const JOINT_TAXPAYER_BY_AGREEMENT_FROM_YEAR = 2026;

/** 과세연도별 공동명의 1주택자(납세의무자) 정의 — 시행령 §5의2③ */
export function jointOwnershipTaxpayerLabel(assessmentYear: number): string {
  return assessmentYear >= JOINT_TAXPAYER_BY_AGREEMENT_FROM_YEAR
    ? "부부 중 공동 소유자간 합의로 정한 사람(지분율과 무관)"
    : "부부 중 지분율이 높은 사람(지분율이 같으면 공동 소유자간 합의로 정한 사람)";
}

export interface JointOwnershipHouse {
  ownershipRatio?: number;
  section8para4Type?: string;
  isExcluded: boolean;
}

export function jointOwnershipWarnings(houses: JointOwnershipHouse[], assessmentYear: number): string[] {
  const warnings = [
    `§10의2 부부 공동명의 1주택자 특례 적용 — 주택 공시가격은 배우자 지분 합산(전체 금액) 기준이며, 세액공제는 납세의무자의 연령·보유기간 기준입니다. 납세의무자는 ${jointOwnershipTaxpayerLabel(assessmentYear)}입니다 (${COMPREHENSIVE.JOINT_OWNERSHIP_DECREE}③). 특례 신청 기한은 해당 연도 9월 16일~30일입니다.`,
  ];
  const partial = houses.filter(
    (h) =>
      !h.isExcluded &&
      (h.section8para4Type ?? "none") === "none" &&
      h.ownershipRatio !== undefined &&
      h.ownershipRatio < 1,
  );
  for (const h of partial) {
    const pct = ((h.ownershipRatio ?? 1) * 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 });
    warnings.push(
      `부부 공동명의 특례 대상 주택의 지분율이 ${pct}%로 입력되어 배우자 지분이 빠진 채 계산되었을 수 있습니다. ` +
        `특례는 배우자 지분을 합산해 계산하므로(${COMPREHENSIVE.JOINT_OWNERSHIP_DECREE}⑥⑦) 부부 둘만 소유한 주택이면 지분율을 100으로 고쳐 다시 계산하세요. ` +
        `부부 외 공유자가 있는 주택에 특례가 적용되는지는 확인이 필요합니다.`,
    );
  }
  return warnings;
}
