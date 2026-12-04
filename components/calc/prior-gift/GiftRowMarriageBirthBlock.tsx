"use client";

/**
 * GiftRowMarriageBirthBlock — 상속세 사전증여 행의 §53의2 혼인·출산 증여재산공제 (800줄 정책 분리)
 *
 * 게이트: 피상속인의 직계비속(자녀 등) 수증 + 사전증여일 2024.1.1. 이후(증여일 입력 전 포함).
 * 2024.1.1. 전 증여일에 값이 남아 있으면 칸을 유지하고 ⑧ 문구·지우기를 보인다(⑧·⑫와 같은 규칙).
 * giftTaxBase 입력 건은 §53의2 이미 반영 → 입력칸 대신 안내.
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

  const input = (
    <CurrencyInput
      label="§53의2 적용액 (혼인·출산 합산 최대 1억)"
      value={hasValue ? String(gift.marriageBirthDeduction) : ""}
      onChange={(v) => set({ marriageBirthDeduction: parseAmount(v) || undefined })}
      hint="직계존속으로부터 혼인일 전후 2년 / 출생·입양 2년 내 증여에 적용된 §53의2 공제액. 합산 1억 한도."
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
      ) : gift.giftTaxBase != null ? (
        <p className="text-caption text-sky-700 dark:text-sky-400">
          ⓘ 과세표준을 직접 입력한 경우 §53의2는 이미 반영된 것으로 간주합니다.
        </p>
      ) : (
        input
      )}
      {/* MBC-07 — 수동 경로(doneeId 없음)는 동일 수증자 합산 1억 캡 보장 불가 안내 */}
      {!beforeEra && !gift.doneeId && hasValue && (
        <p className="text-caption text-sky-700 dark:text-sky-400">
          ⓘ 동일 수증자에게 혼인·출산을 여러 건 입력할 때는 위 <strong>수증자 선택</strong>으로
          지정하세요. 수증자를 지정하지 않으면 합산 1억 한도가 건별로 적용됩니다(§53의2③).
        </p>
      )}
    </ToneCard>
  );
}
