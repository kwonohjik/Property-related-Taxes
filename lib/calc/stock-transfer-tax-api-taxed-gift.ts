/**
 * 주식 양도세 ④⑬ — 과세받은 증여재산가액의 취득가액 가산·차감 (소득세법 시행령 §163⑩1호)
 *
 * 노출 범위는 엔진 leaf `taxedGiftScopeIssue(taxedGiftBodyScopeFacts(body))` 하나다(재정의 금지).
 * 범위 밖이거나 꺼져 있으면 키를 싣지 않는다 — 카드가 숨은 뒤 남은 값(stale)은 보내지 않는다.
 *
 * ⚠️ 여기서 `buildStockTransferApiBody`를 부르면 재귀한다 — 조립 중인 body를 받는다.
 *    ⑤⑥⑧ 화면 평가는 `stock-taxed-gift-163-10-form.ts`(완성된 body를 읽는 쪽)에 있다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { TAXED_GIFT_DEFAULT_DIRECTION } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftBodyScopeFacts } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftScopeIssue } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { parseFloatOrUndef } from "./stock-transfer-tax-api-parse";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

export function appendTaxedGiftBody(body: Record<string, unknown>, form: StockTransferFormData): void {
  if (form.taxedGiftOn !== true) return;
  if (taxedGiftScopeIssue(taxedGiftBodyScopeFacts(body)) !== null) return;
  const amount = parseIntOrUndef(form.taxedGiftAmount);
  // 주식수의 소수는 절사하지 않고 그대로 보낸다 — ⑧·⑫가 막는다
  const targetShares = parseFloatOrUndef(form.taxedGiftTargetShares);
  body.taxedGiftAdjustment = {
    // 미입력은 키를 싣지 않는다(자동 채움 없음) — ⑧·⑫가 막는다
    ...(form.taxedGiftProvision ? { provision: form.taxedGiftProvision } : {}),
    direction: form.taxedGiftDirection || TAXED_GIFT_DEFAULT_DIRECTION, // 3중 패턴 default
    ...(amount !== undefined ? { amount } : {}),
    ...(targetShares !== undefined ? { targetShares } : {}),
  };
}
