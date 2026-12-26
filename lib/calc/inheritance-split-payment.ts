/**
 * 상속세 분납(상증법 §70②·상증령 §66②) — 결과 화면 분납 카드·별지9호 ㊹·⑧ 검증이 같은 값을 쓰는 단일 소스.
 *
 * 분납 한도는 결정세액에 달려 있어 계산 전에는 알 수 없다. 그래서 ⑧ 검증(`validateInheritanceSplitPaymentLimit`)은
 * 엔진 결과를 받은 뒤 결과 화면으로 넘어가기 전에 부른다.
 *
 * 기준 금액(`inheritancePayableBaseTax`) — 결정세액이 아니라 «§70①에 따라 납부할 금액»이다:
 *   - 상증법 §70① 「각 산출세액에서 다음 각 호의 어느 하나에 규정된 금액을 뺀 금액을 … 납부하여야 한다.
 *     1. 제69조제1항제1호 및 제2호에 규정된 금액 … 6. 제73조에 따라 물납을 신청한 금액」,
 *     §69①1호 「제74조에 따라 징수를 유예받은 금액」 → §74 문화유산 징수유예액을 뺀다.
 *   - §70② 「제1항에 따라 납부할 금액이 1천만원을 초과하는 경우에는 … 그 납부할 금액의 일부를 … 분할납부」 →
 *     분납 기준 = 결정세액 − 징수유예(0 하한) − 물납 신청액(별지9호 ㊸, 0 하한). 2001.1.1. 분납 신설 시행본부터 같은 구조.
 *   - 연부연납(§71① 「상속세 납부세액」)·물납(§73①2·3호 「상속세 납부세액」)의 요건도 같은 기준(징수유예 차감)을 쓴다.
 *     「납부세액」은 법률에 정의가 없다 — 재산상속46014-1877 「실제납부할 상속세액」·§74① 「징수를 유예한다」에 기댄
 *     해석이라 확인 필요. 2천만원 초과 요건은 물납 신청액을 빼기 전 납부세액으로 잰다.
 *   - 연부연납 «대상»에서는 물납 신청액을 뺀다 — §70①은 연부연납 신청액(4호)과 물납 신청액(6호)을 따로 빼고,
 *     재삼01254-2105 「전체 세액 중 일부는 연부연납, 나머지는 물납을 각각 신청할 수 있는 것」.
 *   - 가업상속 연부연납 비율(상증령 §68)·물납 한도① 비율(상증령 §73①)의 분자·분모에 문화유산 가액이 남는 문제는
 *     비례식을 고치지 않고 확인 필요 고지로만 남긴다(자동 안분 fallback 금지).
 *   - 결정세액(finalTax)에서는 징수유예를 빼지 않는다(대법원 98두3204 「징수만을 유보」) — 납부 단계에서만 뺀다.
 */
import { calcInstallmentSplit } from "@/lib/tax-engine/credits/installment-split";
import { isInstallmentEligible } from "@/lib/tax-engine/credits/installment-payment";
import { calcPaymentInKindAssessment } from "@/lib/tax-engine/credits/payment-in-kind";
import { derivePaymentInKindAssets } from "@/lib/tax-engine/credits/payment-in-kind";
import { netTaxAfterCulturalDeferral } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { INH } from "@/lib/tax-engine/legal-codes";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { parseAmount } from "@/lib/calc/number-parse";
import { getInheritanceFilingDueDates } from "./inheritance-gift-filing-deadline";
import { extendedFilingDeadline } from "./filing-deadline";
import { lateFilingSplitBlockReason } from "./inheritance-gift-filing-deadline";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";

type PayableBaseResult = Pick<InheritanceTaxResult, "finalTax" | "culturalHeritageDeferredTax">;

/**
 * 상속세 분납·연부연납·물납 기준 = 결정세액 − §74 징수유예(0 하한) [− 물납 신청액(분납 기준만), 0 하한].
 * 결과 카드·인쇄 게이트·별지9호 ㊸㊹·⑧ 검증이 모두 이 함수를 쓴다.
 */
export function inheritancePayableBaseTax(
  result: PayableBaseResult,
  opts?: { paymentInKindRequested?: number },
): number {
  const net = netTaxAfterCulturalDeferral(result.finalTax, result.culturalHeritageDeferredTax);
  return Math.max(0, net - (opts?.paymentInKindRequested ?? 0));
}

/**
 * 기준 금액 설명(괄호 안) — 결정세액에서 뺀 것이 없으면 undefined(화면은 종전 「결정세액」 문구).
 * 예: 「결정세액 − 문화유산 징수유예」·「결정세액 − 문화유산 징수유예 − 물납 신청액」.
 */
export function inheritancePayableBaseLabel(
  result: PayableBaseResult,
  opts?: { paymentInKindRequested?: number },
): string | undefined {
  const parts = ["결정세액"];
  if ((result.culturalHeritageDeferredTax ?? 0) > 0) parts.push("문화유산 징수유예");
  if ((opts?.paymentInKindRequested ?? 0) > 0) parts.push("물납 신청액");
  return parts.length > 1 ? parts.join(" − ") : undefined;
}

/** 분납 카드 고지 — 징수유예·물납 신청액을 분납 기준에서 뺐을 때 1줄 */
export function inheritanceSplitBaseNotice(
  result: PayableBaseResult,
  opts?: { paymentInKindRequested?: number },
): string | undefined {
  const lines: string[] = [];
  if ((result.culturalHeritageDeferredTax ?? 0) > 0) {
    lines.push(
      `문화유산 등 징수유예세액(${INH.CULTURAL_HERITAGE_DEFERRAL})은 납부할 금액에서 빠지므로 분납 기준에서 뺐습니다(${TAX_CREDIT.PAYABLE_EXCLUDES_CULTURAL_DEFERRAL}·${TAX_CREDIT.FILING_CREDIT_CULTURAL_DEFERRAL}).`,
    );
  }
  if ((opts?.paymentInKindRequested ?? 0) > 0) {
    lines.push(`물납 신청액(별지 제9호서식 ㊸)도 분납 기준에서 뺐습니다(${TAX_CREDIT.PAYABLE_EXCLUDES_PAYMENT_IN_KIND}).`);
  }
  return lines.length > 0 ? lines.join(" ") : undefined;
}

/** 연부연납·물납 카드 고지 — 징수유예가 있을 때 1줄(「납부세액」 정의는 명문 없음 — 확인 필요) */
export function inheritanceDeferralPayableNotice(
  kind: "installment" | "payment_in_kind",
  opts?: { familyBusiness?: boolean },
): string {
  const head = `문화유산 등 징수유예세액(${INH.CULTURAL_HERITAGE_DEFERRAL})을 뺀 납부세액을 ${kind === "installment" ? "연부연납 대상" : "물납 요건·한도의 납부세액"}으로 보았습니다(${TAX_CREDIT.PAYABLE_EXCLUDES_CULTURAL_DEFERRAL}·${TAX_CREDIT.FILING_CREDIT_CULTURAL_DEFERRAL}). `;
  const law = kind === "installment" ? `${TAX_CREDIT.INSTALLMENT}①` : `${TAX_CREDIT.PAYMENT_IN_KIND}①`;
  const ratio =
    kind === "payment_in_kind"
      ? ` 한도①(${TAX_CREDIT.PAYMENT_IN_KIND_LIMIT}) 비율의 분자·분모에 문화유산 가액이 남는지도 확인 필요입니다.`
      : opts?.familyBusiness
        ? " 가업상속 연부연납 대상금액을 나누는 비율의 분모(총 상속재산가액)에 문화유산 가액이 남아 가업분이 적게 나뉠 수 있어 확인 필요입니다."
        : "";
  return `${head}${law} 「납부세액」에 징수유예가 빠지는지는 명문 규정 없이 해석례(재산상속46014-1877 「실제납부할 상속세액」)에 기댄 것이라 확인 필요입니다.${ratio}`;
}

/** 연부연납 카드 고지 — 물납 신청액을 연부연납 대상에서 뺐을 때 1줄 */
export function inheritanceInstallmentPaymentInKindNotice(paymentInKindRequested: number): string {
  return `물납 신청액 ${paymentInKindRequested.toLocaleString("ko-KR")}원(별지 제9호서식 ㊸)은 연부연납 대상에서 뺐습니다(${TAX_CREDIT.PAYABLE_EXCLUDES_PAYMENT_IN_KIND}, 재삼01254-2105 — 일부는 연부연납, 나머지는 물납). 물납을 신고기한에 낼 첫 회분에 쓰는 방식(재삼46014-1107)이면 회차별 금액이 달라집니다.`;
}

export interface InheritanceSplitPaymentSlice {
  installmentEnabled: boolean;
  splitPaymentEnabled: boolean;
  /** 분납 희망액(빈칸이면 최대 분납액) */
  splitPaymentAmount: string;
  /** 상속개시일 — 신고기한이 분납 신설(2001.1.1.) 전이면 분납 없음. 미전달이면 시기 판정 안 함 */
  deathDate?: string;
  /** §67④ 비거주자 9개월 */
  decedentType?: "resident" | "non_resident";
  /** §67④ 외국에 주소를 둔 상속인 9개월 — 빠뜨리면 6개월로 계산되므로 키를 생략할 수 없다 */
  foreignAddressHeir: boolean | undefined;
  /** 기한 후 신고일(정기신고면 빈칸) — 분납기한보다 뒤면 분납 없음(`lateFilingSplitBlockReason`) */
  lateFilingDate?: string;
}

/**
 * 분납 카드(SplitPaymentCard)와 같은 calcInstallmentSplit 호출 — 연부연납 ON·분납 OFF·기한 후 신고일이 분납기한 뒤면 null.
 * `payableTax` = `inheritancePayableBaseTax(result, { paymentInKindRequested: ㊸ })` (결정세액이 아니다).
 */
export function inheritanceSplitPaymentResult(payableTax: number, slice: InheritanceSplitPaymentSlice) {
  if (slice.installmentEnabled || !slice.splitPaymentEnabled) return null;
  const due = getInheritanceFilingDueDates(slice.deathDate, { decedentType: slice.decedentType, foreignAddressHeir: slice.foreignAddressHeir });
  if (lateFilingSplitBlockReason(due.installment, slice.lateFilingDate)) return null;
  return calcInstallmentSplit({
    payableTax,
    applyInstallmentSplit: true,
    requestedSplitAmount: slice.splitPaymentAmount ? parseAmount(slice.splitPaymentAmount) : undefined,
    filingDeadline: due.filing,
  });
}

/** 별지9호 ㊹ 분납액 = 분납 카드의 2차 분납액(한도 조정값). 분납이 성립하지 않으면 undefined. */
export function inheritanceSplitPaymentFilingAmount(
  payableTax: number,
  slice: InheritanceSplitPaymentSlice,
): number | undefined {
  const split = inheritanceSplitPaymentResult(payableTax, slice);
  return split?.applied ? split.secondPayment : undefined;
}

export interface PaymentInKindApplicationSlice {
  paymentInKindApplicationDate: string;
  /** 기한 후 신고일(정기신고면 빈칸) — 물납은 신고와 함께 신청한다(상증령 §70①·§67①) */
  lateFilingDate: string;
  /** 무신고 — 결정통지 뒤 신청하므로 신고기한을 신청일로 볼 수 없다 */
  isUnfiled: boolean;
  deathDate: string | undefined;
  decedentType: "resident" | "non_resident" | undefined;
  foreignAddressHeir: boolean | undefined;
}

export interface InheritancePaymentInKindSlice extends PaymentInKindApplicationSlice {
  paymentInKindEnabled: boolean;
  /** 처음부터 부적당한 재산(§71) */
  paymentInKindIneligibleAmount: string;
  /** 상속 뒤에 부적당해진 재산(§73③) — 빠뜨리면 0원으로 계산되므로 키를 생략할 수 없다 */
  paymentInKindLaterIneligibleAmount: string;
  paymentInKindRequestedAmount: string;
}

/** 물납 신청일 — 화면에서 넣은 날 > 기한 후 신고일 > 신고기한(국세기본법 §5①로 늘어난 날 — 신고서 ㊺ 주석과 같은 날). 무신고면 undefined(현행 규정 + 고지). 요건·한도의 적용 시기 판정용 */
export function inheritancePaymentInKindApplicationDate(slice: PaymentInKindApplicationSlice): string | undefined {
  if (isRealIsoDate(slice.paymentInKindApplicationDate)) return slice.paymentInKindApplicationDate;
  if (slice.isUnfiled) return undefined;
  if (isRealIsoDate(slice.lateFilingDate)) return slice.lateFilingDate;
  const { filing } = getInheritanceFilingDueDates(slice.deathDate, {
    decedentType: slice.decedentType,
    foreignAddressHeir: slice.foreignAddressHeir,
  });
  return filing ? extendedFilingDeadline(filing) : undefined;
}

/** 물납 요건·한도의 적용 시기 — 빠뜨리면 현행 규정으로 계산되므로 키를 생략할 수 없다 */
export interface PaymentInKindTiming {
  /** `inheritancePaymentInKindApplicationDate` */
  applicationDate: string | undefined;
  /** 상속개시일 — 비상장주식 물납 제한(2008.1.1. 이후 개시분) */
  deathDate: string | undefined;
}

/**
 * 상속세 물납 판정(§73) — 물납 카드와 별지9호 ㊸이 같은 조립을 쓰는 단일 소스.
 * 요건2·3·허용한도·§73④ 비상장 캡의 「납부세액」 = 결정세액 − §74 징수유예(`inheritancePayableBaseTax`).
 */
export function inheritancePaymentInKindAssessment(
  result: InheritanceTaxResult,
  estateItems: EstateItem[],
  ineligible: { fromStart: number; later: number },
  requestedAmount: number | undefined,
  timing: PaymentInKindTiming,
) {
  return calcPaymentInKindAssessment({
    finalTax: inheritancePayableBaseTax(result),
    grossEstateValue: result.grossEstateValue,
    exemptAmount: result.exemptAmount,
    priorGiftToHeirTotal: result.priorGiftToHeirTotal ?? 0,
    taxableEstateValue: result.taxableEstateValue,
    assets: derivePaymentInKindAssets(estateItems, result, ineligible.fromStart, ineligible.later),
    gifts: result.paymentInKindGifts,
    giftsAllDonees: result.paymentInKindGiftsAllDonees,
    presumedTotal: result.presumedInheritanceDetail?.total,
    requestedAmount,
    ...timing,
  });
}

/**
 * 별지9호 ㊸ 물납액 (§73) — min(희망액, 허용한도). 물납 카드와 같은 판정(`inheritancePaymentInKindAssessment`).
 * 요건 미충족이면 undefined (IG-081 — 허가될 수 없는 물납액을 신고서에 찍지 않는다).
 * 분납 기준(§70①6호)에서 빼는 물납 신청액도 이 값이다 — 결과 화면과 ⑧ 검증이 함께 쓴다.
 */
export function inheritancePaymentInKindFilingAmount(
  result: InheritanceTaxResult,
  estateItems: EstateItem[],
  slice: InheritancePaymentInKindSlice,
): number | undefined {
  return inheritancePaymentInKindFiling(result, estateItems, slice)?.amount;
}

/** 별지9호 ㊸ 금액과 신고서 항목 주석(허용한도가 이 금액을 정했을 때만 — 한도를 정한 가정) */
export function inheritancePaymentInKindFiling(
  result: InheritanceTaxResult,
  estateItems: EstateItem[],
  slice: InheritancePaymentInKindSlice,
): { amount: number; note?: string } | undefined {
  if (!slice.paymentInKindEnabled) return undefined;
  const d = inheritancePaymentInKindAssessment(
    result,
    estateItems,
    { fromStart: parseAmount(slice.paymentInKindIneligibleAmount), later: parseAmount(slice.paymentInKindLaterIneligibleAmount) },
    slice.paymentInKindRequestedAmount ? parseAmount(slice.paymentInKindRequestedAmount) : undefined,
    { applicationDate: inheritancePaymentInKindApplicationDate(slice), deathDate: slice.deathDate },
  );
  if (!d.eligible) return undefined;
  const amount = d.acceptedRequest ?? d.allowedLimit;
  const note = amount === d.allowedLimit ? d.limitNotices.join(" ") : undefined;
  return { amount, ...(note ? { note } : {}) };
}

/**
 * 상속 연부연납 카드(`InstallmentScheduleCard`)가 그려지는가 — 카드 렌더와 결과뷰 인쇄 선택 등록(installment-guide)이
 * 함께 쓰는 술어(둘이 갈리면 카드는 보이는데 인쇄 목록에 없거나 그 반대가 된다).
 * 적격(기준 2천만원 초과)이면 안내·일정표, 부적격이어도 신청 ON이면 부적격 사유 카드.
 */
export function inheritanceInstallmentCardShown(result: PayableBaseResult, installmentEnabled: boolean): boolean {
  return installmentEnabled || isInstallmentEligible(inheritancePayableBaseTax(result));
}
