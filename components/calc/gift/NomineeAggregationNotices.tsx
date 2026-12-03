/**
 * 2004.1.1.~2018.12.31. 의제분 명의신탁 증여의제(일반 스트림) 입력 안내 모음.
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.ui.design.md §2
 *
 * 노출 판정은 호출부가 엔진 술어 `isNomineeGeneralStreamFiling`으로 한다(범위 hint만 증여세 공통).
 */

import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";

/** §2.1 — 증여 정보: 증여자 선택 아래 */
export function NomineeDonorNotice() {
  return (
    <div data-testid="gift-nominee-donor-notice">
      <ToneCard tone="violet">
        <p className="text-xs">
          명의신탁 증여의제에서 증여자는 실제소유자, 수증자는 명의자입니다. 명의자를 기준으로 실제소유자와의
          관계를 고르세요. 증여재산공제는 적용되지 않지만, 관계는 사전증여 합산(§47②)과 세대생략 할증(§57)
          판정에 쓰입니다.
        </p>
      </ToneCard>
    </div>
  );
}

/** §2.2(a) — 사전증여: 증여세 모드 공통 (명의신탁을 사전증여 행으로 넣는 기준) */
export function NomineePriorScopeHint() {
  return (
    <div data-testid="gift-prior-nominee-scope-hint">
      <CollapsibleHintCard
        tone="slate"
        summary="명의신탁 증여의제를 사전증여로 넣는 경우 — 2019.1.1. 이후 의제분은 입력하지 않습니다"
      >
        <div className="space-y-1">
          <p>
            2004.1.1.~2018.12.31. 의제분 명의신탁은 합산배제증여재산이 아니므로, 같은 실제소유자로부터 10년 내
            받은 것이면 사전증여로 입력합니다(§47② · 대법원 2019.6.13. 2018두47974).
          </p>
          <p>
            2019.1.1. 이후 의제분은 합산배제증여재산이라 입력하지 않습니다(§47① · §47② 단서). 다만 2019.1.1.
            전에 소유권을 취득하고 명의개서를 하지 않아 이후에 의제된 분은 종전 규정을 따릅니다(2018.12.31. 개정
            부칙 §6).
          </p>
          <p>이력에서 조회로 불러온 행도 같은 기준으로 확인하세요.</p>
        </div>
      </CollapsibleHintCard>
    </div>
  );
}

/** §2.2(b) — 사전증여: 명의신탁 일반 스트림일 때 접지 않는 입력 방법 */
export function NomineePriorInputGuide() {
  return (
    <div data-testid="gift-nominee-prior-guide">
      <ToneCard tone="sky" title="명의신탁 증여의제 합산 — 입력 방법">
        <ol className="list-decimal space-y-1 pl-4 text-xs">
          <li>
            같은 실제소유자로부터 10년 내 받은 증여만 입력합니다(§47② 동일인 — 직계존속이면 그 배우자 포함). 관계
            선택이 같아도 동일인이 아니면 넣지 않습니다.
          </li>
          <li>가장 최근 회차의 과세표준 ⑤·산출세액 ⑦은 그 회차 신고서·결정 내역의 합산 후 누적 금액입니다.</li>
          <li>
            그 회차가 합산한 더 이전 증여는, 지금 합산기간(10년, 1999.1.1. 전 증여분은 5년)이 지났더라도 각각
            행으로 남깁니다.
          </li>
          <li>증여재산공제 등을 적용받은 회차가 있으면 이 합산 계산은 지원하지 않습니다.</li>
          <li>⑤·⑦은 자동으로 채우지 않습니다.</li>
        </ol>
      </ToneCard>
    </div>
  );
}

/** §2.5 — 공제·세액공제 단계 */
export function NomineeDeductionNotice() {
  return (
    <div data-testid="gift-nominee-deduction-notice">
      <ToneCard tone="amber">
        <p className="text-xs">
          명의신탁 증여의제의 과세표준에는 증여재산공제(§53), 혼인·출산 증여재산공제(§53의2), 재해손실공제(§54)가
          적용되지 않습니다(§55①1호). 해당 칸에 입력해도 계산에 반영되지 않습니다.
        </p>
      </ToneCard>
    </div>
  );
}
