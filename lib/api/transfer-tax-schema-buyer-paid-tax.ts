/**
 * ⑨⑫ 매수자 부담 양도소득세 합산 입력 (계획서 `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.6)
 *
 * 함께 양도하는 자산 스키마에는 두지 않는다 — 함께 양도가 있으면 주 자산의 값으로 막는다. 판정은 `buyerPaidTaxIssue` 하나다(⑧·route 공용).
 */
import { z } from "zod";
import { buyerPaidTaxIssue } from "@/lib/calc/buyer-paid-tax-scope";

export const buyerPaidTaxShape = {
  /** 매수자가 양도소득세를 부담하기로 약정 — 켜면 `transferPrice`는 매매대금이고 route가 부담세액을 더한다 */
  buyerPaysTransferTax: z.boolean().optional(),
  /** 부담하는 세금 — 지방소득세 등 딸린 세금 전부 / 양도소득세만. 미선택 = 400 */
  buyerPaidTaxScope: z.enum(["with_surtaxes", "income_only"]).optional(),
};

export function refineBuyerPaidTax(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  const found = buyerPaidTaxIssue(data);
  if (found) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [found.path], message: found.message });
}
