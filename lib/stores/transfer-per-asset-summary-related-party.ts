/**
 * ⑥ 사이드바 — 특수관계인 등 고가양도·저가양수 가격 조정 후 양도가액·취득가액 (소득세법 §96③ · 소득세법 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.5 (PR-4)
 *
 * 입력만으로 계산할 수 있는 경우에만 값을 낸다 — 판정은 ⑧·⑫와 같은 술어(`relatedPartyFormScope`)이고, 범위 밖·필수 입력 미완(이슈 있음)·
 * 미적용(요건 미충족·모름)이면 undefined라 사이드바는 종전 입력값을 그대로 보인다. 0원이면 사이드바 규약(값 > 0)이 알아서 숨긴다.
 * 첫 자산만 — ④가 첫 자산만 싣는다.
 */
import type { TransferFormData } from "./calc-wizard-store";
import { relatedPartyFormScope, relatedPartyRequested } from "@/lib/calc/related-party-price-form-scope";

export interface RelatedPartySummaryPrices {
  /** 조정 후 양도가액 — 양도측이 조정된 경우만 */
  sale?: number;
  /** 조정 후 취득가액 — 취득측이 조정된 경우만 */
  acq?: number;
}

export function relatedPartySummaryPrices(form: TransferFormData): RelatedPartySummaryPrices | null {
  if (!relatedPartyRequested(form)) return null;
  const ev = relatedPartyFormScope(form).evaluation;
  if (!ev || ev.issues.length > 0) return null;
  const out: RelatedPartySummaryPrices = {};
  if (ev.sale?.status === "applied") out.sale = ev.sale.adjustedPrice;
  if (ev.purchase?.status === "applied") out.acq = ev.purchase.adjustedPrice;
  return out.sale === undefined && out.acq === undefined ? null : out;
}
