"use client";

/**
 * 외국납부세액공제 (§29) 입력 섹션 — Step4Deductions에서 분리(800줄 정책).
 *
 * 요건은 「거주자의 사망으로 상속세를 부과하는 경우」다. 피상속인이 비거주자면 칩이 값이 있을 때만 남고
 * (isForeignTaxChipVisible), 값이 있으면 ⑧·⑫가 막는다(foreignTaxResidencyIssue).
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { isBeforeForeignCreditTaxBaseRatio } from "@/lib/tax-engine/credits/foreign-tax-credit";
import { FOREIGN_CREDIT_PRE_TAX_BASE_RATIO_NOTICE } from "@/lib/tax-engine/credits/foreign-tax-credit";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import type { FormState, FormSet } from "./shared";

export function ForeignTaxCreditSection({ form, set }: { form: FormState; set: FormSet }) {
  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 space-y-3 dark:bg-violet-950/40">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">외국납부세액공제 (§29)</p>
        <LawArticleModal legalBasis="상속세및증여세법 §29" label="§29" />
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400">
        거주자가 사망한 경우, 해외 소재 상속재산에 외국 법령에 따라 부과된 상속세를 공제합니다. 한도는 산출세액 ×{" "}
        <Frac top="국외 상속재산 과세표준" bottom="상속세 과세표준" />
        으로 계산됩니다 (상증령 §21①).
      </p>
      {form.decedentType === "non_resident" && (
        <ToneCard tone="amber" className="py-2">
          <p data-testid="foreign-credit-non-resident-notice" className="text-xs">
            피상속인이 비거주자이면 외국납부세액공제를 적용하지 않습니다(상증법 §29 「거주자의 사망으로 상속세를 부과하는
            경우」). 위 체크리스트에서 선택을 해제하거나 입력값을 지워야 계산할 수 있습니다.
          </p>
        </ToneCard>
      )}
      {isBeforeForeignCreditTaxBaseRatio(form.deathDate) && (
        <ToneCard tone="amber" className="py-2">
          <p data-testid="foreign-credit-pre-1997-notice" className="text-xs">
            {FOREIGN_CREDIT_PRE_TAX_BASE_RATIO_NOTICE}
          </p>
        </ToneCard>
      )}
      <FieldCard
        label="외국에서 납부한 상속세액"
        hint="외국 법령에 따라 부과된 상속세액 (한도 비교 대상). 세금을 납부한 날의 기준환율 또는 재정환율로 환산한 원화 금액이고, 가산세는 뺍니다."
      >
        <CurrencyInput
          label="외국에서 납부한 상속세액"
          hideLabel
          value={form.foreignTaxPaid}
          onChange={(v) => set({ foreignTaxPaid: v })}
        />
      </FieldCard>
      <CollapsibleHintCard tone="violet" summary="환산 환율과 가산세 제외의 근거">
        <p data-testid="foreign-credit-fx-penalty-note" className="leading-snug">
          환율은 외국납부세액공제신청서(상증칙 별지 제7호서식) 작성방법에 따릅니다 — 상속재산을 평가하는 날이 아니라 외국에 세금을 납부한 날의
          환율입니다. 가산세 제외는 증여세 회신(재산세과-517, 2010.7.14. 「부과받은 증여세액(가산세는 제외)」)을 상속세에 준용해 읽은
          것입니다. 증여세도 {TAX_CREDIT.INH_FOREIGN_LIMIT}을 준용하지만, 상속세를 직접 다룬 회신은 확인하지 못했습니다(확인 필요).
        </p>
      </CollapsibleHintCard>
      <FieldCard
        label="국외 상속재산 과세표준"
        hint="외국에서 상속세가 부과된 상속재산의 과세표준 (한도식 분자) — 해당 외국의 법령에 따른 상속세 과세표준(상증령 §21① 괄호)이며, 국내 상속공제를 뺀 값이 아닙니다. 외국에서 납부한 상속세액을 넣었으면 반드시 입력합니다. 전체 상속세 과세표준(분모)은 자동 계산됩니다."
      >
        <CurrencyInput
          label="국외 상속재산 과세표준"
          hideLabel
          value={form.foreignInheritanceTaxBase}
          onChange={(v) => set({ foreignInheritanceTaxBase: v })}
        />
      </FieldCard>
    </div>
  );
}
