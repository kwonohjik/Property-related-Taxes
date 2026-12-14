/**
 * 증여재산공제의 시기 경과 안내.
 *  - 법률 제6780호 부칙 §10 — 2003~2007 배우자 증여의 공제 한도가 3억원을 넘게 적용된 계산.
 *  - 합산 사전증여 중 당시 공제받지 못한 금액이 있어 이번 공제가 그만큼 적은 계산 (§53 후단).
 *  - 합산 사전증여 회차에서 이미 공제받은 혼인·출산 공제를 이번 증여재산공제에 다시 뺀 계산(별지 제10호서식 부표 3 ⑨) —
 *    증여자가 다른 회차(부 ↔ 모)가 섞였으면 「확인 필요」 안내 1곳.
 * 값은 엔진 breakdown(`result.breakdown`)의 해당 행을 그대로 읽는다.
 */
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { DEDUCTIBLE_VALUE_STEP_LABEL } from "@/lib/tax-engine/deductions/gift-deductions";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";

export function GiftDeductionTransitionNote({ result }: { result: GiftTaxResult }) {
  const transition = result.breakdown?.find((b) => b.lawRef === GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA);
  const deductible = result.breakdown?.find((b) => b.label === DEDUCTIBLE_VALUE_STEP_LABEL);
  const reapplied = result.deductionDetail?.priorMarriageBirthReapplied ?? 0;
  return (
    <>
      {reapplied > 0 && (
        <div data-testid="gift-prior-marriage-birth-reapply-note">
          <ToneCard tone="sky" title={`앞 회차 혼인·출산 공제 ${formatKRW(reapplied)}원을 다시 뺌`}>
            <p className="text-xs">
              앞 회차 증여가 이번 합산 과세가액에 들어 있어, 그 회차에서 이미 공제받은 혼인·출산 증여재산공제를 이번
              증여재산공제에 다시 넣었습니다(별지 제10호서식 부표 3 ⑨ + ⑭ · {GIFT.MARRIAGE_CUMULATIVE_LIMIT}). 혼인·출산 공제는 이번 몫과
              합쳐 통산 1억원을 한도로 합니다.
            </p>
          </ToneCard>
        </div>
      )}
      {reapplied > 0 && result.deductionDetail?.priorMarriageBirthCrossDonor && (
        <div data-testid="gift-prior-marriage-birth-cross-donor-note">
          <ToneCard tone="amber" title="확인 필요 — 증여자가 다른 앞 회차의 혼인·출산 공제를 함께 뺌">
            <p className="text-xs">
              다시 뺀 앞 회차 가운데 증여자가 이번 증여자와 다른 사람(부 ↔ 모)이 있습니다. 직계존속의 배우자는 동일인으로 보아
              합산하므로(상증법 §47②) 그 회차의 혼인·출산 공제도 함께 뺐습니다. 부표 3 작성방법 4는 「동일한 증여자로부터 공제받은
              때부터 10년 이내에 이미 공제받은 금액」이라고 적고 있어, 부와 모를 같은 증여자로 보는 것이 맞는지는 확인이 필요합니다.
            </p>
          </ToneCard>
        </div>
      )}
      {transition && (
        <div data-testid="gift-spouse-transition-note">
          <ToneCard tone="sky" title={`배우자 증여재산공제 한도 ${formatKRW(transition.amount)}원 적용`}>
            <p className="text-xs">
              {transition.note} 인정합니다 ({GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA}).
            </p>
          </ToneCard>
        </div>
      )}
      {deductible && (
        <div data-testid="gift-prior-undeducted-note">
          <ToneCard tone="sky" title={`증여재산공제 대상 증여가액 ${formatKRW(deductible.amount)}원`}>
            <p className="text-xs">
              {deductible.note}. 합산하는 사전증여에서 당시 공제받지 못한 금액은 이후 한도가 늘어도 다시
              공제하지 않습니다 (상증법 §53).
            </p>
          </ToneCard>
        </div>
      )}
    </>
  );
}
