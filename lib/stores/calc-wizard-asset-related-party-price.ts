/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 입력 슬라이스 (소득세법 §96③ · 소득세법 시행령 §163⑩) · AssetForm이 extends
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.1 · §5.1 (PR-4)
 *
 * 필드 이름은 API 본문 키(`RELATED_PARTY_PRICE_BODY_KEYS`)와 같다 — ④ 변환이 값만 옮긴다.
 * 3중 패턴(skill `mirror-pattern`): 상대방 기본값 `"none"`은 ② initial에 명시하고, 옛 저장본의 undefined는 ③ normalize ·
 * ④ 변환 · ⑧ validate가 모두 `?? "none"`으로 읽는다. 3-state(정당한 사유·소득처분·과세받음)는 미선택이 `""`이다 — 「모름」은 값이다.
 */
import type { RelatedPartyCounterparty, RelatedPartyFact, RelatedPartyJustifiableReason } from "@/lib/tax-engine/related-party-price-adjustment";
import { relatedPartyCounterpartyOf } from "@/lib/tax-engine/related-party-price-adjustment";
import type { BargainGiftHistorySource } from "@/lib/calc/bargain-gift-history";
import { normalizeBargainGiftHistorySource } from "@/lib/calc/bargain-gift-history";

export interface RelatedPartyPriceFormSlice {
  /** 양도 상대방 — 해당 없음 / 특수관계법인 / 특수관계인(개인) / 특수관계 없는 개인(`unrelated`) / 특수관계 없는 법인(`unrelated_corp`) */
  rpSaleCounterparty: RelatedPartyCounterparty;
  /** 양도 시가(원, 문자열) — 상대방을 골랐으면 필수 */
  rpSaleMarketValue: string;
  /** 특수관계 없는 개인·법인 한정 — 거래관행상 정당한 사유(상증법 §35②) 3-state · 미선택 `""` */
  rpSaleJustifiableReason: RelatedPartyJustifiableReason | "";
  /** 특수관계법인 · 특수관계 없는 법인(2026.1.1. 이후 양도, 법 §96③2호 나목) 한정 — 법인세법 §67 처분 유무 3-state · 미선택 `""` */
  rpSaleCorpDisposition: RelatedPartyFact | "";
  /** 취득 상대방 */
  rpAcqCounterparty: RelatedPartyCounterparty;
  /** 취득 시가(원, 문자열) */
  rpAcqMarketValue: string;
  /** 특수관계 없는 개인·법인 한정 — 거래관행상 정당한 사유(상증법 §35②) 3-state */
  rpAcqJustifiableReason: RelatedPartyJustifiableReason | "";
  /** 특수관계인·특수관계 없는 개인·법인 한정 — 증여세를 과세받았는지(영 §163⑩1호) 3-state */
  rpAcqGiftTaxed: RelatedPartyFact | "";
  /** 특수관계법인 한정 — 법인세법 §67 소득처분 금액 유무(영 §163⑩2호) 3-state */
  rpAcqCorpDisposition: RelatedPartyFact | "";
  /** 특수관계법인 + 소득처분 있음 — 처분금액(원, 문자열) */
  rpAcqCorpDispositionAmount: string;
  /**
   * 증여이익 계산기 이력에서 자동 채운 출처(PR-8) — 배지 표시용 UI 메타. ④가 키를 골라 싣고 ⑫가 모르는 키라 엔진·API로 가지 않는다.
   * 사용자가 상대방·시가·정당한 사유를 고치면 섹션이 지운다. 옵션 필드 — initial은 undefined(②에 키를 두지 않는다).
   */
  rpSaleHistorySource?: BargainGiftHistorySource;
  rpAcqHistorySource?: BargainGiftHistorySource;
}

export const RELATED_PARTY_PRICE_DEFAULTS: RelatedPartyPriceFormSlice = {
  rpSaleCounterparty: "none",
  rpSaleMarketValue: "",
  rpSaleJustifiableReason: "",
  rpSaleCorpDisposition: "",
  rpAcqCounterparty: "none",
  rpAcqMarketValue: "",
  rpAcqJustifiableReason: "",
  rpAcqGiftTaxed: "",
  rpAcqCorpDisposition: "",
  rpAcqCorpDispositionAmount: "",
};

const FACTS: readonly string[] = ["yes", "no", "unknown"];
const REASONS: readonly string[] = ["none", "exists", "unknown"];

/** 상대방 읽기 — 옛 저장본·이력의 undefined·알 수 없는 값은 `"none"`(③ · ④ · ⑧ · ⑤가 모두 이 함수를 쓴다). */
export function rpCounterpartyOf(v: unknown): RelatedPartyCounterparty {
  return relatedPartyCounterpartyOf(v);
}

/** sessionStorage·이력에서 누락된 필드를 기본값으로 채운다 */
export function migrateRelatedPartyPriceFields(a: Record<string, unknown>): void {
  a.rpSaleCounterparty = rpCounterpartyOf(a.rpSaleCounterparty);
  a.rpAcqCounterparty = rpCounterpartyOf(a.rpAcqCounterparty);
  if (typeof a.rpSaleMarketValue !== "string") a.rpSaleMarketValue = "";
  if (typeof a.rpAcqMarketValue !== "string") a.rpAcqMarketValue = "";
  if (typeof a.rpAcqCorpDispositionAmount !== "string") a.rpAcqCorpDispositionAmount = "";
  if (typeof a.rpSaleJustifiableReason !== "string" || !REASONS.includes(a.rpSaleJustifiableReason)) a.rpSaleJustifiableReason = "";
  if (typeof a.rpAcqJustifiableReason !== "string" || !REASONS.includes(a.rpAcqJustifiableReason)) a.rpAcqJustifiableReason = "";
  if (typeof a.rpSaleCorpDisposition !== "string" || !FACTS.includes(a.rpSaleCorpDisposition)) a.rpSaleCorpDisposition = "";
  if (typeof a.rpAcqGiftTaxed !== "string" || !FACTS.includes(a.rpAcqGiftTaxed)) a.rpAcqGiftTaxed = "";
  if (typeof a.rpAcqCorpDisposition !== "string" || !FACTS.includes(a.rpAcqCorpDisposition)) a.rpAcqCorpDisposition = "";
  for (const k of ["rpSaleHistorySource", "rpAcqHistorySource"] as const) {
    const src = normalizeBargainGiftHistorySource(a[k]);
    if (src) a[k] = src;
    else delete a[k];
  }
}
