"use client";

/**
 * GiftDeductionEraFields — 증여일에 따라 열리고 닫히는 증여재산공제 입력 (⑤)
 *
 * `GiftCreditChecklist`(주 건)와 `SimultaneousGiftCard`(추가 건)가 같이 쓴다. ⑧이 차단할 수 있는
 * 칸이라 추가 건에서는 접힘 섹션 **밖**에 둔다.
 * 표시 조건은 ⑧·⑫와 같은 술어(`lib/calc/gift-required-inputs.ts`). 관계는 ④처럼 증여자에서 도출한다.
 */

import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { spouseDeductedBefore2003Required } from "@/lib/calc/gift-required-inputs";
import { parseSpouseDeductedBefore2003 } from "@/lib/calc/gift-required-inputs";
import { SPOUSE_BEFORE_2003_MAX } from "@/lib/calc/gift-required-inputs";
import { SPOUSE_BEFORE_2003_OVER_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { formatDeductionLimit, isBeforeMarriageBirthEra } from "@/lib/calc/gift-deduction-era-notes";
import { GIFT } from "@/lib/tax-engine/legal-codes";

interface Props {
  form: FormState;
  set: (p: Partial<FormState>) => void;
}

/** 법률 제6780호 부칙 §10 — 배우자 · 증여일 2003~2007일 때만. 칩 없이 항상 보인다. */
export function SpouseBefore2003Field({ form, set }: Props) {
  if (!form.donor) return null;
  const relation = deriveDonorRelation(form.donor, resolveIsMinorDonee(form));
  if (!spouseDeductedBefore2003Required([...form.giftItems, ...form.stockItems], relation, form.giftDate)) {
    return null;
  }
  const over = (parseSpouseDeductedBefore2003(form.spouseDeductedBefore2003) ?? 0) > SPOUSE_BEFORE_2003_MAX;
  return (
    <div data-testid="gift-spouse-before-2003">
      <ToneCard tone="amber" title="2002.12.31. 이전 배우자 증여의 공제 (부칙 §10)">
        <CurrencyInput
          label="2002.12.31. 이전 배우자 증여에서 공제받은 금액"
          required
          value={form.spouseDeductedBefore2003}
          onChange={(v) => set({ spouseDeductedBefore2003: v })}
          hint={`합산기간 내 2002.12.31. 이전 배우자 증여의 공제액입니다. 최대 ${formatDeductionLimit(SPOUSE_BEFORE_2003_MAX)} 원, 없으면 0을 입력하세요. (${GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA})`}
        />
        {over && (
          <p className="text-xs text-rose-700 dark:text-rose-300">{SPOUSE_BEFORE_2003_OVER_MESSAGE}</p>
        )}
      </ToneCard>
    </div>
  );
}

/**
 * §53의2 혼인·출산 공제 입력. 2024.1.1. 전 증여일에 값이 남아 있으면 칸을 유지하고 안내·지우기를 보인다
 * (값이 없으면 호출부가 칩과 이 블록을 내지 않는다).
 */
export function MarriageBirthBlock({ form, set }: Props) {
  const beforeEra = isBeforeMarriageBirthEra(form.giftDate);
  return (
    <div
      className="rounded-lg border border-sky-200 bg-sky-50/40 p-4 space-y-3 dark:bg-sky-950/40"
      data-testid="gift-marriage-birth-block"
    >
      <h4 className="text-sm font-semibold text-sky-700 dark:text-sky-300">
        혼인·출산 공제 (§53의2, 최대 1억원)
      </h4>
      {beforeEra && (
        <div data-testid="gift-marriage-birth-before-era">
          <ToneCard tone="rose">
            <p className="text-xs">{MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE}</p>
            <button
              type="button"
              onClick={() =>
                set({ marriageExemption: "", birthExemption: "", priorUsedMarriageBirthDeduction: "" })
              }
              className="rounded-md border border-rose-300 bg-rose-100/60 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200"
            >
              혼인·출산 공제 입력 지우기
            </button>
          </ToneCard>
        </div>
      )}
      <p className="text-xs text-gray-600 dark:text-gray-400">
        직계존속으로부터 증여 시 적용. 혼인신고일 전후 2년 이내 / 자녀 출생일로부터 2년 이내 증여분. 합산 1억 한도.
      </p>
      <CurrencyInput
        label="혼인공제"
        value={form.marriageExemption}
        onChange={(v) => set({ marriageExemption: v })}
      />
      <CurrencyInput
        label="출산공제"
        value={form.birthExemption}
        onChange={(v) => set({ birthExemption: v })}
      />
      <CurrencyInput
        label="이미 공제받은 혼인·출산 공제액 (§53의2③)"
        value={form.priorUsedMarriageBirthDeduction}
        onChange={(v) => set({ priorUsedMarriageBirthDeduction: v })}
        hint="수증자가 기간 제한 없이 직계존속으로부터 이미 공제받은 혼인·출산 공제의 총액입니다. 이번 증여에서 혼인·출산 공제를 받으려면 사전증여 행에 입력한 「그 회차 혼인·출산 공제액」 합계 이상이어야 합니다."
      />
    </div>
  );
}
