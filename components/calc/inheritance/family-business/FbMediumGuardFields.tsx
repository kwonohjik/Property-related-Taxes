"use client";

/**
 * 중견기업 200% 판정 (상증법 §18의2② · 상증령 §15⑥⑦) — 자동 계산 안내와 직접 입력.
 * 비워 두면 엔진이 상속인별 배부표에서 구한다. 직접 넣으면 그 금액으로 판정한다(0도 0원).
 */
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

const optionalAmount = (v: string) => (v === "" ? undefined : parseAmount(v));

export function FbMediumGuardFields({
  familyBusiness: fb,
  deathDate,
  onChange,
}: {
  familyBusiness: FamilyBusinessInheritanceInput;
  deathDate?: string;
  onChange: (patch: Partial<FamilyBusinessInheritanceInput>) => void;
}) {
  return (
    <div
      className="rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 dark:border-amber-700 p-3 space-y-2"
      data-testid="fb-medium-guard"
    >
      <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">{shortArticle(inheritanceDeductionArticles(deathDate).mediumGuard)} 200% 한도 산정 (중견기업 한정)</p>
      <p className="text-micro text-amber-700 dark:text-amber-300">
        가업상속인의 가업상속재산 외의 상속재산이 그 사람이 부담할 상속세의 200%를 넘으면 중견기업 가업재산은 공제하지 않습니다. 비워 두면
        협의분할·채무·사전증여에서 자동으로 계산해 결과에서 판정합니다.
      </p>
      <CurrencyInput
        label="가업상속재산 외의 상속재산 (직접 입력, 원)"
        value={fb.heirOtherEstateValue != null ? String(fb.heirOtherEstateValue) : ""}
        onChange={(v) => onChange({ heirOtherEstateValue: optionalAmount(v), ...(v === "" ? { heirDebt: undefined } : {}) })}
        hint="자동 계산과 다르게 볼 때만 넣습니다. 가업상속인이 미리 받은 증여재산과 주식가액 중 사업무관자산 몫을 포함합니다 (상증령 §15⑥)."
      />
      {fb.heirOtherEstateValue !== undefined && (
        <CurrencyInput
          label="위 금액에서 뺄 채무 (원)"
          value={fb.heirDebt != null ? String(fb.heirDebt) : ""}
          onChange={(v) => onChange({ heirDebt: optionalAmount(v) })}
          hint="가업상속인이 맡는 채무 (상증령 §15⑥1호). 가업재산에서 이미 뺀 담보채무는 넣지 않습니다."
        />
      )}
    </div>
  );
}
