/**
 * 매수자 부담 양도소득세 합산 — 폼 쪽 ④⑬ 변환 · ⑧ 검증 (계획서 `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.6)
 *
 * 판정은 ④가 실제로 보내는 본문을 `buyer-paid-tax-scope.ts`에 넣어서 한다 — ⑫·route와 같은 함수·같은 입력이다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { buyerPaidTaxOn } from "@/lib/stores/calc-wizard-asset-buyer-paid-tax";
import { buyerPaidTaxIssue } from "./buyer-paid-tax-scope";
import { fieldError } from "./transfer-tax-validate-field";

/** 켜졌을 때만 싣는다. 둘째 자산에 남은 값도 싣는다 — 떼어 내면 합산 없이 계산된다(⑧·⑫가 함께 양도로 막는다). */
export function buildBuyerPaidTaxPayload(form: TransferFormData): Record<string, unknown> {
  if (!buyerPaidTaxOn(form)) return {};
  const scope = form.assets.find((a) => a.buyerPaysTransferTax === true)?.buyerPaidTaxScope;
  return { buyerPaysTransferTax: true, ...(scope ? { buyerPaidTaxScope: scope } : {}) };
}

export function validateBuyerPaidTax(
  form: TransferFormData,
  label: string,
  buildBody: (form: TransferFormData) => Record<string, unknown>,
): string | null {
  if (!buyerPaidTaxOn(form)) return null;
  let body: Record<string, unknown>;
  try {
    body = buildBody(form);
  } catch {
    return null; // 본문을 만들 수 없는 폼은 다른 ⑧ 검사가 막는다
  }
  const found = buyerPaidTaxIssue(body);
  return found ? fieldError(found.path, `${label}: ${found.message}`) : null;
}
