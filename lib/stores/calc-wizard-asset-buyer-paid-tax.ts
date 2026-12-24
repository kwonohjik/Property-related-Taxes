/**
 * 매수자 부담 양도소득세 합산 — 입력 슬라이스 · AssetForm이 extends (계획서 `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.6 ①②③)
 *
 * 수정신고·경정청구 진입은 옛 이력을 ③ 없이 읽는다 — 읽는 쪽은 모두 `=== true`(꺼짐이 기본)로 본다.
 */
import type { BuyerPaidTaxScope } from "@/lib/tax-engine/transfer-buyer-paid-tax";

export interface BuyerPaidTaxFormSlice {
  /** 매수자가 양도소득세를 부담하기로 약정 */
  buyerPaysTransferTax: boolean;
  /** 매수자가 부담하는 세금 — 미선택 `""`(⑧이 막는다) */
  buyerPaidTaxScope: BuyerPaidTaxScope | "";
}

export const BUYER_PAID_TAX_DEFAULTS: BuyerPaidTaxFormSlice = { buyerPaysTransferTax: false, buyerPaidTaxScope: "" };

export function migrateBuyerPaidTaxFields(a: Record<string, unknown>): void {
  a.buyerPaysTransferTax = a.buyerPaysTransferTax === true;
  if (a.buyerPaidTaxScope !== "with_surtaxes" && a.buyerPaidTaxScope !== "income_only") a.buyerPaidTaxScope = "";
}

/** 어느 자산이든 켜져 있는가 — 자산 순서가 바뀌면 켠 값이 둘째 카드로 갈 수 있다. */
export function buyerPaidTaxOn(form: { assets?: { buyerPaysTransferTax?: boolean }[] } | null | undefined): boolean {
  return form?.assets?.some((a) => a.buyerPaysTransferTax === true) ?? false;
}
