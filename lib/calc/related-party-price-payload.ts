/**
 * ④⑬ 특수관계인 등 고가양도·저가양수 가격 조정 — 폼 → API 본문 키 (소득세법 §96③ · 소득세법 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.1 · §5.1 (PR-4)
 *
 * - 상대방이 `none`(미선택·옛 저장본 포함 — 3중 패턴 `rpCounterpartyOf`)이면 그 쪽 키를 **하나도 싣지 않는다**(미전송 ≡ 해당 없음).
 * - 상대방을 골랐으면 그 상대방에 쓰이는 칸만 싣는다 — 다른 상대방일 때 남은 숨은 값(정당한 사유·소득처분)은 싣지 않는다.
 * - 범위(구조) 밖은 이 함수가 걸러내지 않는다. 키를 싣고 ⑧(`validateRelatedPartyPrice`)·⑫가 같은 술어(`evaluateRelatedPartyPrice`)로 막는다 —
 *   조용히 떼어내면 사용자가 고른 상대방이 계산에 반영되지 않은 채 결과가 나온다.
 * - 다건(연간 합산)·함께 양도 카드는 싣지 않는다(⑧ `validateMultiSupportedMode`·구조 판정이 막는다).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rpCounterpartyOf } from "@/lib/stores/calc-wizard-asset-related-party-price";
import { isUnrelatedCounterparty } from "@/lib/tax-engine/related-party-price-adjustment";
import { parseAmount } from "./number-parse";
import { isPartialAreaScenario } from "./transfer-pre1990-housing-land-bridge";

type Body = Record<string, unknown>;

export function buildRelatedPartyPricePayload(a: AssetForm): Body {
  const out: Body = {};

  const saleCp = rpCounterpartyOf(a.rpSaleCounterparty);
  if (saleCp !== "none") {
    out.rpSaleCounterparty = saleCp;
    out.rpSaleMarketValue = parseAmount(a.rpSaleMarketValue ?? "");
    if (isUnrelatedCounterparty(saleCp) && a.rpSaleJustifiableReason) out.rpSaleJustifiableReason = a.rpSaleJustifiableReason;
    // 특수관계법인(법 §96③1호) · 특수관계 없는 법인(2026.1.1. 이후 양도 법 §96③2호 나목 — 이전 양도는 leaf가 무시한다)
    if ((saleCp === "related_corp" || saleCp === "unrelated_corp") && a.rpSaleCorpDisposition) out.rpSaleCorpDisposition = a.rpSaleCorpDisposition;
  }

  const acqCp = rpCounterpartyOf(a.rpAcqCounterparty);
  if (acqCp !== "none") {
    out.rpAcqCounterparty = acqCp;
    out.rpAcqMarketValue = parseAmount(a.rpAcqMarketValue ?? "");
    if (isUnrelatedCounterparty(acqCp) && a.rpAcqJustifiableReason) out.rpAcqJustifiableReason = a.rpAcqJustifiableReason;
    if (acqCp !== "related_corp" && a.rpAcqGiftTaxed) out.rpAcqGiftTaxed = a.rpAcqGiftTaxed;
    // 일부 양도 사실 — §35 경로(특수관계법인 제외)만 싣는다. ⑧·⑫가 같은 구조 술어(`acq_partial_area`)로 막는다(상증법 §43② 거래 단위)
    if (acqCp !== "related_corp" && isPartialAreaScenario(a)) out.rpAcqPartialArea = true;
    if (acqCp === "related_corp" && a.rpAcqCorpDisposition) {
      out.rpAcqCorpDisposition = a.rpAcqCorpDisposition;
      if (a.rpAcqCorpDisposition === "yes") out.rpAcqCorpDispositionAmount = parseAmount(a.rpAcqCorpDispositionAmount ?? "");
    }
  }
  return out;
}
