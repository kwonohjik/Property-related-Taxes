/**
 * 파트별 세율(소득세법 §104⑤) 자산의 파트별 적용 호 echo — 신고서 ③ 세율구분 코드 표시 전용(세액 무영향).
 *
 * 파트 판정(`SplitPartRateResult`)이 이미 계산한 값을 옮겨 싣기만 한다(재판정 없음).
 * 1호(합산 누진)가 이겨도 파트 자기 호를 싣는다 — 별지 제84호서식 작성방법 8.은 가·나 비교로 ⑩ 산출세액만 정하고 ③을 바꾸지 않는다
 * (겸용주택 `mixedPartRateClauses`와 같은 규약 · 계획서 `split-part-filing-rate-code.plan.md` Q-2).
 */
import { surchargeClauseBeatenByShortTerm, surchargeReliefEcho, type RateClause, type SurchargeRateClause } from "./transfer-tax-rate-clause";
import type { SplitPartRateResult, SplitRatePart } from "./transfer-tax-split-rate";

export interface SplitPartRateClause {
  kind: SplitRatePart["kind"];
  /** 그 파트에 적용된 §104 호 — 단정할 수 없으면 undefined(빈 칸) */
  rateClause?: RateClause;
  /** §104⑦ 후단에서 단기세율이 이긴 주택 중과 파트의 중과 후보 호 */
  surchargeShortTermClause?: SurchargeRateClause;
  /** §104① 후단에서 단기세율이 이긴 비사업용 토지 파트 */
  nonBusinessLandShortTerm?: true;
  /** §104⑧ 완화 가산율이 적용된 주택 파트 */
  surchargeReliefRate?: number;
  /** 과세분이 있는가 — 파트 양도소득금액(파트 차손 통산 후) > 0. 0이면 신고서 칸을 비운다(겸용 「과세분 0 열」과 같은 축) */
  taxed: boolean;
}

export function splitPartRateClauses(detail: SplitPartRateResult | undefined): SplitPartRateClause[] | undefined {
  if (!detail || detail.parts.length === 0) return undefined;
  return detail.parts.map((p) => {
    const surcharge = surchargeClauseBeatenByShortTerm(p);
    return {
      kind: p.kind,
      ...(p.rateClause ? { rateClause: p.rateClause } : {}),
      ...(surcharge ? { surchargeShortTermClause: surcharge } : {}),
      ...(p.nonBusinessLandShortTerm ? { nonBusinessLandShortTerm: true as const } : {}),
      ...surchargeReliefEcho(p),
      taxed: p.income > 0,
    };
  });
}
