/**
 * 상증법 §57① 단서 토글(isSubstituteGift) — 증여자가 조부모일 때만 그린다(④ gift-api는 그 밖이면 걷어낸다 — 3중 패턴).
 * 주 건(gift-tax-form-shared Step0)과 동시증여 추가 건(SimultaneousGiftCard)이 같이 쓴다.
 *
 * 같은 사실이 조특법 §30의5① 괄호(「증여 당시 아버지나 어머니가 사망한 경우에는 그 사망한 아버지나 어머니의 부모를
 * 포함한다」)의 특례 증여자 요건 판정에도 쓰인다(엔진 gift-special-donor-gate.ts) — 사망자는 증여자 자신의 자녀여야 한다.
 * 가업승계는 2023.12.31. 이전 증여면 §30의6① 자체 괄호가 근거다(엔진 `donorLaw`와 같은 증여일 구분 — MST 251699 실독).
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";

export function GiftSubstituteGiftToggle({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <ToggleCard
      tone="rose"
      title="§57① 단서 — 증여자의 최근친 직계비속 사망 (할증 배제)"
      description={
        `증여자(조부모) 자신의 자녀(수증자의 아버지나 어머니)가 증여 전에 사망하여, 그 사망자의 자녀(손자녀)가 증여받은 ` +
        `경우에만 켜세요. 세대생략 할증(30%·40%)이 적용되지 않습니다(${GIFT.GENERATION_SKIP_PROVISO}). ` +
        `창업자금·가업승계 특례(${TAX_CREDIT.STARTUP_FUND_DONOR} 괄호 · 2023.12.31. 이전 가업승계 증여는 ` +
        `${TAX_CREDIT.FAMILY_BUSINESS_DONOR} 괄호)의 증여자 요건 판정에도 쓰입니다.`
      }
      checked={checked}
      onCheckedChange={onCheckedChange}
    />
  );
}
