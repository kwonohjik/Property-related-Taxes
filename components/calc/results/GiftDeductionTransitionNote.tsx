/**
 * 증여재산공제의 시기 경과 안내.
 *  - 법률 제6780호 부칙 §10 — 2003~2007 배우자 증여의 공제 한도가 3억원을 넘게 적용된 계산.
 *  - 합산 사전증여 중 당시 공제받지 못한 금액이 있어 이번 공제가 그만큼 적은 계산 (§53 후단).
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
  return (
    <>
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
