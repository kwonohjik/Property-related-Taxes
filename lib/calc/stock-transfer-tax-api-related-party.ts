/**
 * 주식 양도세 ④ — 특수관계인 등 고가양도·저가양수 가격 조정 입력 → API body 키 10개 (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.1 · §4.2 · §5.2 (PR-6)
 *
 * `stock-transfer-tax-api.ts`(746줄)에서 갈라낸 sibling이다(800줄 정책). 키 10개는 ⑫ 스키마
 * (`relatedPartyPriceShape`)·`RELATED_PARTY_PRICE_BODY_KEYS`와 같은 목록이다 — 빠지면 Zod가 조용히 지운다.
 *
 * ## 노출 범위(`stockRelatedPartyFormScope`) — ⑤ 노출 · ④ 전송 · ⑧ 판정이 같은 술어를 쓴다
 * - `hidden` — 국외주식·국외전출세·분할(lotsMode split) → 섹션을 그리지 않고 **보내지 않는다**.
 * - `listed_regular` — 상장 3시장을 증권시장(**양도 거래 장소 장내**)에서 양도 → 상증령 §26①2호 가목으로 양도측은 §35 대상이 아니다(Q-8) →
 *   **양도측**은 상대방을 특수관계법인(법 §96③1호 — §35 무관, 사용자 결정 2026-12-02)으로만 고를 수 있다. 섹션은 그리되 선택지를
 *   「해당 없음 · 특수관계법인」으로 제한한다(⑤). 남아 있는 다른 상대방 값은 ④가 그대로 싣고 ⑧·⑫가 같은 문구로 막는다 — 사용자는 선택지에서 고칠 수 있다.
 *   취득측은 별개의 거래라 열려 있고, 취득 거래 장소(`acqTradeVenue` → `rpAcqVenue`)로 따로 판정한다.
 * - `open` — 그 밖(비상장·기타자산·상장 장외 양도). 상대방을 고른 쪽만 보낸다.
 *
 * ## 3중 패턴 — 상대방 미지정(undefined·빈 문자열)은 `"none"`이다(⑤ · ④ · ⑧ 모두 `|| "none"`)
 * 3-state 미선택(빈 문자열)은 키를 싣지 않는다 → ⑧·⑫가 «선택하세요»로 막는다. 자동으로 «없음»을 채우지 않는다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { isUnrelatedCounterparty } from "@/lib/tax-engine/related-party-price-adjustment";
import { isListedStockMarketType } from "@/lib/tax-engine/stock-transfer/stock-related-party-acq-venue";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

export type StockRelatedPartyFormScope = "hidden" | "listed_regular" | "open";

/**
 * 상장 3시장 + 취득 상대방이 §35 대상일 수 있는 쪽(개인·비특수 개인·비특수 법인)인가 — 취득 거래 장소를 묻는 조건(⑤ 노출 · ④ 전송이 같은 술어를 쓴다).
 * 특수관계법인(영 §163⑩2호 — 법인세법 §67 소득처분 가산)은 §35와 무관해 묻지 않는다 — 숨은 값은 ④가 싣지 않고 ⑫·엔진도 무시한다.
 */
export function stockAsksAcqTradeVenue(form: StockTransferFormData): boolean {
  const kind = form.acqRelatedKind || "none";
  return isListedStockMarketType(form.marketType) && kind !== "none" && kind !== "related_corp";
}

/**
 * 취득 상대방이 상증법 §35 경로(특수관계인·특수관계 없는 개인·법인)인가 — «이 거래로 취득한 주식을 모두 양도»를 묻는 조건(⑤ 노출 · ④ 전송이 같은 술어).
 * 특수관계법인(영 §163⑩2호)은 묻지 않는다 — 숨은 값은 ④가 싣지 않고 ⑫·엔진도 무시한다.
 */
export function stockAsksAcqWholeSold(form: StockTransferFormData): boolean {
  const kind = form.acqRelatedKind || "none";
  return kind !== "none" && kind !== "related_corp";
}

/** 폼 수준 노출 범위 — body 구조 판정(`stockRelatedParty*StructureIssue`)과 별개의 «섹션을 아예 그리는가» 기준 */
export function stockRelatedPartyFormScope(form: StockTransferFormData): StockRelatedPartyFormScope {
  if (form.marketType === "foreign_stock" || form.marketType === "exit_tax" || form.marketType === "") return "hidden";
  if ((form.lotsMode || "single") !== "single") return "hidden"; // 3중 패턴 default "single"
  if (isListedStockMarketType(form.marketType) && (form.isOnMarketTransaction ?? true) !== false) return "listed_regular"; // 3중 패턴 default true
  return "open";
}

/** 상대방을 고른 쪽의 body 키를 싣는다 — 범위 밖이면 아무것도 싣지 않는다(미전송 ≡ 해당 없음). */
export function appendRelatedPartyBody(body: Record<string, unknown>, form: StockTransferFormData): void {
  const scope = stockRelatedPartyFormScope(form);
  if (scope === "hidden") return;

  // 양도측 — 상장 + 양도 장내(`listed_regular`)도 상대방을 고른 값을 싣는다(특수관계법인만 통과 — 판정은 body 구조 판정이 한다)
  const saleKind = form.transferRelatedKind || "none";
  if (saleKind !== "none") {
    body.rpSaleCounterparty = saleKind;
    const marketValue = parseIntOrUndef(form.transferMarketValue ?? "");
    if (marketValue !== undefined) body.rpSaleMarketValue = marketValue;
    // 상대방별 3-state — 해당하는 칸만 싣는다(다른 상대방일 때 남은 값은 inert)
    if (isUnrelatedCounterparty(saleKind) && form.transferJustifiableReason) body.rpSaleJustifiableReason = form.transferJustifiableReason;
    // 특수관계법인(법 §96③1호) · 특수관계 없는 법인(2026.1.1. 이후 양도 법 §96③2호 나목 — 이전 양도는 leaf가 무시한다)
    if ((saleKind === "related_corp" || saleKind === "unrelated_corp") && form.transferCorpDisposition) body.rpSaleCorpDisposition = form.transferCorpDisposition;
  }

  const acqKind = form.acqRelatedKind || "none";
  if (acqKind !== "none") {
    body.rpAcqCounterparty = acqKind;
    // 취득 거래 장소 — 상장 3시장만. 미선택(빈 문자열)은 싣지 않는다 → ⑧·⑫가 «선택하세요»로 막는다(자동 채움 없음)
    if (stockAsksAcqTradeVenue(form) && form.acqTradeVenue) body.rpAcqVenue = form.acqTradeVenue;
    // 전량 양도 여부 — 상증법 §35 경로(특수관계법인 제외)만. 미선택은 싣지 않는다 → ⑧·⑫가 «선택하세요»로 막는다(자동 채움 없음)
    if (stockAsksAcqWholeSold(form) && form.acqWholeSold) body.rpAcqWholeSold = form.acqWholeSold;
    const marketValue = parseIntOrUndef(form.acqMarketValue ?? "");
    if (marketValue !== undefined) body.rpAcqMarketValue = marketValue;
    if (isUnrelatedCounterparty(acqKind) && form.acqJustifiableReason) body.rpAcqJustifiableReason = form.acqJustifiableReason;
    if ((acqKind === "related_person" || isUnrelatedCounterparty(acqKind)) && form.acqGiftTaxed) body.rpAcqGiftTaxed = form.acqGiftTaxed;
    if (acqKind === "related_corp" && form.acqCorpDisposition) {
      body.rpAcqCorpDisposition = form.acqCorpDisposition;
      if (form.acqCorpDisposition === "yes") {
        const amount = parseIntOrUndef(form.acqCorpDispositionAmount ?? "");
        if (amount !== undefined) body.rpAcqCorpDispositionAmount = amount;
      }
    }
  }
}
