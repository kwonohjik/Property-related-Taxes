/**
 * 상속세 분납(상증법 §70②·상증령 §66②) — 결과 화면 분납 카드·별지9호 ㊹·⑧ 검증이 같은 값을 쓰는 단일 소스.
 *
 * 분납 한도는 결정세액에 달려 있어 계산 전에는 알 수 없다. 그래서 ⑧ 검증(`validateInheritanceSplitPaymentLimit`)은
 * 엔진 결과를 받은 뒤 결과 화면으로 넘어가기 전에 부른다.
 */
import { calcInstallmentSplit } from "@/lib/tax-engine/credits/installment-split";
import { parseAmount } from "@/lib/calc/number-parse";
import { getInheritanceFilingDueDates } from "./inheritance-gift-filing-deadline";

export interface InheritanceSplitPaymentSlice {
  installmentEnabled: boolean;
  splitPaymentEnabled: boolean;
  /** 분납 희망액(빈칸이면 최대 분납액) */
  splitPaymentAmount: string;
  /** 상속개시일 — 신고기한이 분납 신설(2001.1.1.) 전이면 분납 없음. 미전달이면 시기 판정 안 함 */
  deathDate?: string;
  /** §67④ 비거주자 9개월 */
  decedentType?: "resident" | "non_resident";
}

/** 분납 카드(SplitPaymentCard)와 같은 calcInstallmentSplit 호출 — 연부연납 ON·분납 OFF면 null */
export function inheritanceSplitPaymentResult(finalTax: number, slice: InheritanceSplitPaymentSlice) {
  if (slice.installmentEnabled || !slice.splitPaymentEnabled) return null;
  return calcInstallmentSplit({
    payableTax: finalTax,
    applyInstallmentSplit: true,
    requestedSplitAmount: slice.splitPaymentAmount ? parseAmount(slice.splitPaymentAmount) : undefined,
    filingDeadline: getInheritanceFilingDueDates(slice.deathDate, slice.decedentType).filing,
  });
}

/** 별지9호 ㊹ 분납액 = 분납 카드의 2차 분납액(한도 조정값). 분납이 성립하지 않으면 undefined. */
export function inheritanceSplitPaymentFilingAmount(
  finalTax: number,
  slice: InheritanceSplitPaymentSlice,
): number | undefined {
  const split = inheritanceSplitPaymentResult(finalTax, slice);
  return split?.applied ? split.secondPayment : undefined;
}
