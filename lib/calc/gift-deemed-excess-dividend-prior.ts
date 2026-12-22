/**
 * §41의2 사전증여 행(구법 비교·현행 정산) — ④ 변환 · ⑧ 검증 · ⑤ 표시 조건의 단일 소스.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { excessDividendDonor } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { isExcessDividendAnnualPrior } from "@/lib/tax-engine/gift-deemed/excess-dividend-annual";
import type { EdPriorGiftRow } from "@/components/calc/deemed-gift/deemed-form-rows";
import { toExcessDividendPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { belowThresholdPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { giftPriorTimeBarredIssue } from "@/lib/calc/gift-required-inputs";
import { deceasedDonorPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { checkDeceasedDonorRule } from "@/lib/calc/prior-gift-deceased-rule";
import { roundMarriageBirthRequired } from "@/lib/calc/gift-round-marriage-birth";
import { ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE } from "@/lib/calc/gift-round-marriage-birth";
import { ROUND_MARRIAGE_BIRTH_LIMIT } from "@/lib/calc/gift-round-marriage-birth";
import { roundMarriageBirthRowIssue } from "@/lib/calc/gift-round-marriage-birth";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { GiftDonorRelation, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { r6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import type { R6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import type { ExcessDividendPriorGift } from "@/lib/tax-engine/gift-deemed/types";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";

/** 「과세된 초과배당」으로 표시했고 §43② 합산 시기인 행 — 배당일을 바꿔 남은 표시는 싣지 않는다 */
function isMarkedAnnualPrior(dividendDate: string, row: EdPriorGiftRow): boolean {
  return !!row.isExcessDividend && isExcessDividendAnnualPrior(dividendDate, row.giftDate);
}

function validateAnnualPrior(form: DeemedFormState, row: EdPriorGiftRow, label: string): string | null {
  if (!isMarkedAnnualPrior(form.giftDate, row)) return null;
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

/** 관계가 직계존속 — §47② 괄호 「그 직계존속의 배우자」 회차의 「증여자 사망일」 칸(⑤·④·⑧ 공용) */
export function excessDividendPriorAscendant(form: Pick<DeemedFormState, "edDonorRelationship">): boolean {
  return form.edDonorRelationship === "lineal_ascendant_adult" || form.edDonorRelationship === "lineal_ascendant_minor";
}

/**
 * 「그 회차 혼인·출산 공제액」이 필수인 행인가 — 증여세 마법사와 같은 술어(`roundMarriageBirthRequired`)를 엔진 증여자로 부른다.
 * 이번 의제 증여(§41의2)에는 §53의2④로 혼인·출산 공제가 없지만, 앞 회차(일반 증여)에서 받은 공제는 부표 3 ⑨로 다시 넣는다
 * (§53의2④ 대상은 「그 증여재산」 — 증여세 마법사·부담부증여와 같은 처리. 의제 증여에서의 재차감을 직접 다룬 해석례는 확인 필요).
 */
export function excessDividendRoundMarriageBirthRequired(form: DeemedFormState, row: Pick<EdPriorGiftRow, "giftDate" | "donorDeceasedDate">): boolean {
  if (!form.edDonorRelationship || !form.giftDate || !row.giftDate) return false;
  const donor = excessDividendDonor({ donorRelationship: form.edDonorRelationship, isGenerationSkip: form.edIsGenerationSkip });
  const deceased = excessDividendPriorAscendant(form) && row.donorDeceasedDate ? { donorDeceasedDate: row.donorDeceasedDate } : {};
  return roundMarriageBirthRequired({ giftDate: row.giftDate, donor, ...deceased }, donor, form.giftDate, false);
}

/**
 * ⑧·⑫ 공용 — 엔진 행(`toExcessDividendPriorGifts`)의 「그 회차 혼인·출산 공제액」 검증. 필수 행 공란 · 쓰이지 않는 행의 값 > 0 ·
 * 쓰이는 행 값의 합 > 1억(§53의2③ 통산 한도)을 막는다(증여세 마법사·부담부증여와 같은 규칙). 이 화면은 행이 모두 이번 증여자 그룹이라
 * (단일 증여자) ⑫도 필수 공란을 막는다. 첫 문제의 행 번호·문구, 없으면 undefined.
 */
export function excessDividendRoundMarriageBirthIssue(
  rows: readonly PriorGift[],
  donor: GiftDonorRelation,
  dividendDate: string,
): { index: number; message: string } | undefined {
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i];
    const required = roundMarriageBirthRequired(p, donor, dividendDate, false);
    if (required && p.roundMarriageBirthDeduction === undefined) return { index: i, message: ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE };
    const value = p.roundMarriageBirthDeduction ?? 0;
    if (!required && value > 0) {
      return {
        index: i,
        message:
          roundMarriageBirthRowIssue(p) ??
          "이 회차는 이번 증여에 합산되지 않거나(10년 합산 기간 밖·증여자 사망) 이번 증여의 관계가 직계존속이 아니어서 그 회차 혼인·출산 공제를 다시 빼지 않습니다. 입력한 혼인·출산 공제액을 지워 주세요.",
      };
    }
    sum += value;
    if (sum > ROUND_MARRIAGE_BIRTH_LIMIT) {
      return {
        index: i,
        message: `사전증여 행의 그 회차 혼인·출산 공제액 합계 ${sum.toLocaleString("ko-KR")}원이 통산 한도 1억원을 넘습니다 (${GIFT.MARRIAGE_CUMULATIVE_LIMIT}). 각 회차 입력값을 확인하세요.`,
      };
    }
  }
  return undefined;
}

export function toExcessDividendPriorInput(form: DeemedFormState): ExcessDividendPriorGift[] {
  const needsSurcharge = excessDividendPriorNeedsSurcharge(form);
  const ascendant = excessDividendPriorAscendant(form);
  return (form.edPriorGifts ?? []).map((r) => ({
    giftDate: r.giftDate,
    giftAmount: parseAmount(r.giftAmount),
    giftTaxBase: parseAmount(r.giftTaxBase),
    computedTax: parseAmount(r.computedTax),
    ...(needsSurcharge && { additionalGenerationSkipSurcharge: parseAmount(r.surcharge) }),
    ...(isMarkedAnnualPrior(form.giftDate, r) && { excessDividendCreditedIncomeTax: parseAmount(r.creditedIncomeTax ?? "") }),
    // §58 R-6 — 3-state(공란 = 미입력 → 키 없음 · "0" = 공제 없음 보존)
    ...((r.roundPriorTaxCredit ?? "").trim() !== "" && { roundPriorTaxCredit: parseAmount(r.roundPriorTaxCredit ?? "") }),
    ...((r.roundGiftTaxableValue ?? "").trim() !== "" && { roundGiftTaxableValue: parseAmount(r.roundGiftTaxableValue ?? "") }),
    // 부표 3 ⑨ — 칸이 열리는(필수) 행만 3-state로 싣는다(남은 값 무시). 증여자 사망일은 직계존속일 때만 · 만료는 true만
    ...(excessDividendRoundMarriageBirthRequired(form, r) && (r.roundMarriageBirthDeduction ?? "").trim() !== "" && {
      roundMarriageBirthDeduction: parseAmount(r.roundMarriageBirthDeduction ?? ""),
    }),
    ...(ascendant && r.donorDeceasedDate ? { donorDeceasedDate: r.donorDeceasedDate } : {}),
    ...(r.giftTaxTimeBarred === true ? { giftTaxTimeBarred: true } : {}),
  }));
}

/** §58 R-6 판정 입력 — ④가 싣는 관계·세대생략·사전증여 행과 같은 값(관계 미선택이면 undefined) */
function excessDividendR6Context(form: DeemedFormState) {
  if (!form.edDonorRelationship) return undefined;
  const context = {
    donorRelationship: form.edDonorRelationship,
    isGenerationSkip: form.edIsGenerationSkip,
    priorGifts: toExcessDividendPriorInput(form),
  };
  return { donor: excessDividendDonor(context), priorGifts: toExcessDividendPriorGifts(context) };
}

/** ⑤ — 「그 회차 납부세액공제」·「그 회차 증여세 과세가액」 칸을 여는 증여일(⑧·⑫·증여세 마법사와 같은 판정) */
export function excessDividendR6InputDates(form: DeemedFormState): R6PriorInputDates {
  const ctx = excessDividendR6Context(form);
  return ctx ? r6PriorInputDates(form.giftDate, ctx.donor, ctx.priorGifts) : { roundCreditDates: [], taxableValueDates: [] };
}

/**
 * §58 R-6 — 증여세 마법사와 같은 차단(재산세과-602 「그 회차 납부세액공제」·더 이른 증여·「그 회차 증여세 과세가액」).
 * 이 화면의 구법 비교·현행 정산 증여세는 증여세 마법사를 거치지 않는다. ⑫ excess_dividend refine과 같은 함수.
 */
function validateExcessDividendR6(form: DeemedFormState): string | null {
  const ctx = excessDividendR6Context(form);
  if (!ctx || !form.giftDate) return null;
  return (
    giftDropoutPriorDeductionIssue(form.giftDate, ctx.donor, ctx.priorGifts) ??
    giftPriorTimeBarredIssue(form.giftDate, ctx.donor, ctx.priorGifts) ??
    null
  );
}

/** 부표 3 ⑨ — ⑫와 같은 술어(`excessDividendRoundMarriageBirthIssue`)를 ④ 행으로 */
function validateRoundMarriageBirth(form: DeemedFormState): string | null {
  const ctx = excessDividendR6Context(form);
  if (!ctx || !form.giftDate) return null;
  const issue = excessDividendRoundMarriageBirthIssue(ctx.priorGifts, ctx.donor, form.giftDate);
  return issue ? `사전증여 ${issue.index + 1}: ${issue.message}` : null;
}

/** §53 후단 — 증여자 사망으로 합산에서 빠진 회차의 공제도 10년 한도에 들어간다(조심2011서0221 — 증여세 마법사 ⑧과 같은 술어) */
function validateDeceasedUsedDeduction(form: DeemedFormState): string | null {
  const ctx = excessDividendR6Context(form);
  if (!ctx || !form.giftDate) return null;
  const amount = deceasedDonorPriorNeedsUsedDeduction(ctx.priorGifts, form.giftDate, ctx.donor, form.edPriorDeductionApplied);
  if (amount <= 0) return null;
  return (
    `증여자 사망으로 합산되지 않는 10년 내 사전증여 ${amount.toLocaleString("ko-KR")}원도 그때 받은 증여재산공제는 10년 공제 한도에 ` +
    "들어갑니다. 「10년 내 기적용 공제 누계」에 그 회차에서 공제받은 금액을 입력하세요(없었으면 0). (상증법 §53 후단)"
  );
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
    `사전증여 합계 ${amount.toLocaleString("ko-KR")}원이 1천만원 미만이라 합산되지 않지만, 그때 받은 증여재산공제는 10년 공제 한도에 ` +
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
    if (excessDividendPriorAscendant(form) && r.donorDeceasedDate !== undefined) {
      const deceasedError = checkDeceasedDonorRule({ giftDate: r.giftDate, donorDeceasedDate: r.donorDeceasedDate });
      if (deceasedError) return `${label}: ${deceasedError}`;
    }

    const annualError = validateAnnualPrior(form, r, label);
    if (annualError) return annualError;
  }
  return (
    validateRoundMarriageBirth(form) ??
    validateBelowThresholdDeduction(form) ??
    validateDeceasedUsedDeduction(form) ??
    validateExcessDividendR6(form)
  );
}
