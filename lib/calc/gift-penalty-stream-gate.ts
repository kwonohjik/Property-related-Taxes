/**
 * 증여세 가산세·분납 — 폼 → 서식(신고)별 산정 게이트 입력 (⑧ 지점).
 *
 * 판정 술어는 엔진 단일 소스(`giftPenaltyStreamInputIssue`)다 — ⑩ Zod(`gift-tax-input-refine.ts`)·엔진도 같은 함수를
 * 부른다. 이 파일은 ④(`gift-api.ts`)가 엔진 입력으로 바꾸는 것과 **같은 변환**(가산세 3-state·법정신고기한·분납)으로
 * 폼에서 게이트 입력을 만든다 — ⑧이 보는 값 = API가 받는 값.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { resolveGiftStatutoryDeadline } from "@/lib/calc/gift-api";
import { buildFilingPenaltyInput } from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { giftPenaltyStreamInputIssue } from "@/lib/tax-engine/gift-penalty-streams";
import type { FormState } from "@/components/calc/gift-tax-form-shared";

/** 병존(일반분 + 합산배제·명의신탁·특례분)에서 서식별로 나눌 수 없는 입력이 있으면 차단 사유, 없으면 null */
export function giftPenaltyStreamFormIssue(form: FormState): string | null {
  const { filingPenalty } = buildFilingPenaltyInput(
    form.filingStatus,
    form,
    resolveGiftStatutoryDeadline(form),
  );
  return giftPenaltyStreamInputIssue({
    giftDate: form.giftDate,
    giftItems: [...form.giftItems, ...form.stockItems],
    specialTreatment: form.specialTreatment || undefined,
    filingPenalty,
    applyInstallmentSplit: form.splitPaymentEnabled,
    requestedSplitAmount: form.splitPaymentAmount ? parseAmount(form.splitPaymentAmount) : undefined,
  });
}
