/**
 * 법률 제6780호 부칙 §10 반영 안내 — 2003~2007 배우자 증여의 공제 한도가 3억원을 넘게 적용된 계산.
 * 값은 엔진 breakdown(`result.breakdown`)의 한도 행을 그대로 읽는다.
 */
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";

export function GiftDeductionTransitionNote({ result }: { result: GiftTaxResult }) {
  const step = result.breakdown?.find((b) => b.lawRef === GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA);
  if (!step) return null;
  return (
    <div data-testid="gift-spouse-transition-note">
      <ToneCard tone="sky" title={`배우자 증여재산공제 한도 ${formatKRW(step.amount)}원 적용`}>
        <p className="text-xs">
          {step.note} 인정합니다 ({GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA}).
        </p>
      </ToneCard>
    </div>
  );
}
