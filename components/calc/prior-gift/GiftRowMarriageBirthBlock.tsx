"use client";

/**
 * GiftRowMarriageBirthBlock — 상속세 사전증여 행의 §53의2 혼인·출산 증여재산공제 (800줄 정책 분리)
 *
 * 게이트: 피상속인의 직계비속(자녀 등) 수증 + 사전증여일 2024.1.1. 이후(증여일 입력 전 포함).
 * 2024.1.1. 전 증여일에 값이 남아 있으면 칸을 유지하고 ⑧ 문구·지우기를 보인다(⑧·⑫와 같은 규칙).
 * giftTaxBase 입력 건(이력 행·직접 입력)은 과세표준에 반영된 금액을 받는다 — 같은 수증자 합산 1억 한도 소비용(과세표준은 그대로).
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isInheritancePriorGiftMarriageBirthEligible } from "@/lib/calc/prior-gift-marriage-birth-rule";
import { checkMarriageBirthGiftRule } from "@/lib/calc/prior-gift-marriage-birth-rule";
import { isBeforeMarriageBirthEra } from "@/lib/calc/gift-deduction-era-notes";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

interface Props {
  gift: PriorGift;
  set: (patch: Partial<PriorGift>) => void;
}

export function GiftRowMarriageBirthBlock({ gift, set }: Props) {
  const beforeEra = isBeforeMarriageBirthEra(gift.giftDate);
  const hasValue = (gift.marriageBirthDeduction ?? 0) > 0;
  // 시행 전 증여일은 남은 값이 있을 때만(관계와 무관 — ⑧이 막는다), 그 밖은 적격 관계일 때만
  if (beforeEra ? !hasValue : !isInheritancePriorGiftMarriageBirthEligible(gift.doneeRelation)) {
    return null;
  }

  // 과세표준을 직접 입력한 행(이력 행 포함)은 그 회차가 받은 §53의2를 받는다 — 과세표준에는 이미 반영돼 있으므로 다시 빼지 않고,
  // 같은 수증자 다른 회차의 합산 1억 한도에서만 뺀다(2026-12-14 사전증여 리뷰 4번 별건 ②)
  const explicitBase = gift.giftTaxBase != null;
  const input = (
    <CurrencyInput
      label={
        explicitBase
          ? "§53의2 적용액 — 이 회차 과세표준에 반영된 금액"
          : "§53의2 적용액 (혼인·출산 합산 최대 1억)"
      }
      value={hasValue ? String(gift.marriageBirthDeduction) : ""}
      onChange={(v) => set({ marriageBirthDeduction: parseAmount(v) || undefined })}
      hint={
        explicitBase
          ? "이 회차 신고 때 받은 혼인·출산 공제액. 직접 입력한 과세표준은 그대로 두고, 같은 수증자의 다른 회차가 쓸 수 있는 합산 1억 한도에서 뺍니다."
          : "직계존속으로부터 혼인일 전후 2년 / 출생·입양 2년 내 증여에 적용된 §53의2 공제액. 합산 1억 한도."
      }
    />
  );

  return (
    <ToneCard tone="sky" sectionNum="§53의2" title="혼인·출산 증여재산공제 (직계존속 한정)" bodyClassName="space-y-2">
      {beforeEra ? (
        <>
          <div data-testid="prior-gift-marriage-birth-before-era">
            <ToneCard tone="rose">
              <p className="text-xs">{checkMarriageBirthGiftRule(gift)}</p>
              <button
                type="button"
                onClick={() => set({ marriageBirthDeduction: undefined })}
                className="rounded-md border border-rose-300 bg-rose-100/60 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200"
              >
                혼인·출산 공제 입력 지우기
              </button>
            </ToneCard>
          </div>
          {input}
        </>
      ) : (
        input
      )}
      {/* MBC-07 — 수동 경로(doneeId 없음) — 같은 「수증자 이름」 행끼리만 합산 1억 캡을 통산한다(priorGiftDoneeKey) */}
      {!beforeEra && !gift.doneeId && hasValue && (
        <p className="text-caption text-sky-700 dark:text-sky-400">
          ⓘ 동일 수증자에게 혼인·출산을 여러 건 입력할 때는 위 <strong>수증자 선택</strong>으로 지정하거나 같은
          <strong> 수증자 이름</strong>을 적으세요. 둘 다 없으면 합산 1억 한도가 건별로 적용됩니다(§53의2③).
        </p>
      )}
    </ToneCard>
  );
}
