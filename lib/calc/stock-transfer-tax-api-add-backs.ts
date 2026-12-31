/**
 * 주식 양도세 ④⑬ — 취득가액에 더하거나 빼는 입력 묶음 (`stock-transfer-tax-api.ts` 800줄 정책 분리 sibling)
 *
 * 순서가 있다: 본 가감(§163⑩1호)은 «구조 키(원인·lot·자본조정)와 앞의 두 묶음이 실린 body»로 노출 범위를 판정한다.
 * 그래서 `buildStockTransferApiBody`의 마지막에서 부른다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { appendRelatedPartyBody } from "./stock-transfer-tax-api-related-party";
import { appendDeemedProfit453Body } from "./stock-deemed-profit-45-3-form";
import { appendExitTaxReentryBody } from "./stock-exit-tax-reentry-form";
import { appendTaxedGiftBody } from "./stock-transfer-tax-api-taxed-gift";

export function appendAcquisitionAddBackBody(body: Record<string, unknown>, form: StockTransferFormData): void {
  appendRelatedPartyBody(body, form); // 특수관계인 가격 조정 키 10개(노출 범위 안 · 상대방을 고른 쪽만)
  appendDeemedProfit453Body(body, form); // §163⑩1호 §45의3~§45의5 증여의제이익 가산(카드가 보이고 켜졌을 때만)
  appendExitTaxReentryBody(body, form); // §118의17⑤ 국외전출세를 납부한 주식(카드가 보이고 켜졌을 때만)
  appendTaxedGiftBody(body, form); // §163⑩1호 과세받은 증여재산가액 가산·차감(카드가 보이고 켜졌을 때만)
}
