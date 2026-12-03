/**
 * §41의2 구법 사전증여 행 — ④ 변환 · ⑧ 검증 · ⑤ 표시 조건의 단일 소스.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { excessDividendDonor } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import type { ExcessDividendPriorGift } from "@/lib/tax-engine/gift-deemed/types";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";

/** 조부모 증여(직계존속 + 세대생략) — 사전증여의 당시 §57 할증세액이 필요하다 */
export function excessDividendPriorNeedsSurcharge(form: DeemedFormState): boolean {
  return (
    !!form.edDonorRelationship &&
    excessDividendDonor({ donorRelationship: form.edDonorRelationship, isGenerationSkip: form.edIsGenerationSkip }) ===
      "grandparent"
  );
}

export function toExcessDividendPriorInput(form: DeemedFormState): ExcessDividendPriorGift[] {
  const needsSurcharge = excessDividendPriorNeedsSurcharge(form);
  return (form.edPriorGifts ?? []).map((r) => ({
    giftDate: r.giftDate,
    giftAmount: parseAmount(r.giftAmount),
    giftTaxBase: parseAmount(r.giftTaxBase),
    computedTax: parseAmount(r.computedTax),
    ...(needsSurcharge && { additionalGenerationSkipSurcharge: parseAmount(r.surcharge) }),
  }));
}

export function validateExcessDividendPriorGifts(form: DeemedFormState): string | null {
  const needsSurcharge = excessDividendPriorNeedsSurcharge(form);
  for (const [i, r] of (form.edPriorGifts ?? []).entries()) {
    const label = `사전증여 ${i + 1}`;
    if (!r.giftDate) return `${label}: 증여일을 입력하세요`;
    if (form.giftDate && r.giftDate > form.giftDate) return `${label}: 증여일이 배당 지급일보다 늦습니다`;
    if (parseAmount(r.giftAmount) <= 0) return `${label}: 증여재산가액을 입력하세요`;
    if (r.giftTaxBase.trim() === "") return `${label}: 당시 과세표준을 입력하세요 (없으면 0)`;
    if (r.computedTax.trim() === "") return `${label}: 당시 산출세액을 입력하세요 (없으면 0)`;
    if (parseAmount(r.computedTax) > 0 && parseAmount(r.giftTaxBase) <= 0)
      return `${label}: 산출세액이 있으면 과세표준도 0보다 커야 합니다`;
    if (needsSurcharge && r.surcharge.trim() === "") return `${label}: 당시 세대생략 할증세액을 입력하세요 (없으면 0)`;
  }
  return null;
}
