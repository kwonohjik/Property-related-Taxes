/**
 * §41의2 사전증여 행(구법 비교·현행 정산) — ④ 변환 · ⑧ 검증 · ⑤ 표시 조건의 단일 소스.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { excessDividendDonor } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { isExcessDividendAnnualPrior } from "@/lib/tax-engine/gift-deemed/excess-dividend-annual";
import type { EdPriorGiftRow } from "@/components/calc/deemed-gift/deemed-form-rows";
import { toExcessDividendPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { belowThresholdPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import type { ExcessDividendPriorGift } from "@/lib/tax-engine/gift-deemed/types";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";

/** 「과세된 초과배당」으로 표시했고 §43② 합산 시기인 행 — 배당일을 바꿔 남은 표시는 싣지 않는다 */
function isMarkedAnnualPrior(dividendDate: string, row: EdPriorGiftRow): boolean {
  return !!row.isExcessDividend && isExcessDividendAnnualPrior(dividendDate, row.giftDate);
}

function validateAnnualPrior(form: DeemedFormState, row: EdPriorGiftRow, label: string): string | null {
  if (!isMarkedAnnualPrior(form.giftDate, row)) return null;
  if (form.edIncomeTaxMode !== "undetermined")
    return `${label}: 초과배당 1년 합산(§43②)은 합산 금액에 율표를 적용합니다. 소득세 상당액 유형을 「미확정(율표)」로 선택하세요`;
  const credited = parseAmount(row.creditedIncomeTax ?? "");
  if (credited <= 0) return `${label}: 그때 산출세액에서 공제한 소득세 상당액을 입력하세요`;
  if (credited > parseAmount(row.giftAmount)) return `${label}: 공제한 소득세 상당액은 초과배당금액보다 클 수 없습니다`;
  return null;
}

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
    ...(isMarkedAnnualPrior(form.giftDate, r) && { excessDividendCreditedIncomeTax: parseAmount(r.creditedIncomeTax ?? "") }),
  }));
}

/** §53 후단 — §47② 1천만원 미달로 합산에서 빠진 회차의 공제도 10년 한도에 들어간다(마법사 ⑧과 같은 술어) */
function validateBelowThresholdDeduction(form: DeemedFormState): string | null {
  if (!form.edDonorRelationship) return null;
  const context = {
    donorRelationship: form.edDonorRelationship,
    isGenerationSkip: form.edIsGenerationSkip,
    priorGifts: toExcessDividendPriorInput(form),
  };
  const amount = belowThresholdPriorNeedsUsedDeduction(
    toExcessDividendPriorGifts(context),
    form.giftDate,
    excessDividendDonor(context),
    form.edPriorDeductionApplied,
  );
  if (amount <= 0) return null;
  return (
    `사전증여 합계 ${amount.toLocaleString()}원이 1천만원 미만이라 합산되지 않지만, 그때 받은 증여재산공제는 10년 공제 한도에 ` +
    "들어갑니다. 「10년 내 기적용 공제 누계」에 그 회차에서 공제받은 금액을 입력하세요(없었으면 0). (상증법 §53 후단)"
  );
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
    const annualError = validateAnnualPrior(form, r, label);
    if (annualError) return annualError;
  }
  return validateBelowThresholdDeduction(form);
}
