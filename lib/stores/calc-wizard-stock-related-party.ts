/**
 * 주식 양도세 — 특수관계인 등 고가양도·저가양수 가격 조정 입력 슬라이스 (①②③)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.1 · §5.2 (PR-6)
 * 법령: 소득세법 §96③(양도가액 조정) · 소득세법 시행령 §163⑩(취득가액 가산)
 *
 * - ① `StockTransferFormData`가 이 슬라이스를 extends 한다 — 필드 정의는 여기가 단일 소스다.
 * - ② `STOCK_RELATED_PARTY_DEFAULTS`를 `createInitialStockFormData`가 spread 한다.
 * - ③ `normalizeStockRelatedPartyFields`를 `normalizeStockFormData`가 spread 한다(구 sessionStorage·이력 호환).
 *
 * 3중 패턴 — 상대방 미지정은 `"none"`이다. initial = normalize = ④(`|| "none"`) = ⑧(④ body 경유) = UI(`|| "none"`).
 * 3-state(정당한 사유·소득처분·증여세 과세) 기본값은 «미선택»(빈 문자열)이다 — 자동으로 «없음»을 채우지 않는다.
 * 미선택은 ⑧이 «선택하세요» 오류로 막는다(자동 안분·자동 채움 금지).
 */

/** 거래 상대방 — 해당 없음 / 특수관계법인 / 특수관계인(개인) / 특수관계 없는 개인(`unrelated`) / 특수관계 없는 법인(`unrelated_corp`) */
export type StockRelatedKind = "none" | "related_corp" | "related_person" | "unrelated" | "unrelated_corp";
/** 사실 유무 3-state — 모름은 조정하지 않고 확인 필요로 고지한다. 빈 문자열 = 미선택 */
export type StockRelatedFact = "" | "yes" | "no" | "unknown";
/** 거래관행상 정당한 사유(상증법 §35②) 3-state — 빈 문자열 = 미선택 */
export type StockJustifiableReason = "" | "none" | "exists" | "unknown";

import { RELATED_PARTY_COUNTERPARTIES } from "@/lib/tax-engine/related-party-price-adjustment";
import { STOCK_ACQ_VENUES, type StockAcqVenue } from "@/lib/tax-engine/stock-transfer/stock-related-party-acq-venue";
import type { BargainGiftHistorySource } from "@/lib/calc/bargain-gift-history";
import { normalizeBargainGiftHistorySource } from "@/lib/calc/bargain-gift-history";

/** 상장주식 취득 거래 장소(상증령 §26①2호) — 빈 문자열 = 미선택(⑧이 «선택하세요»로 막는다, 자동 채움 없음) */
export type StockAcqTradeVenue = "" | StockAcqVenue;

export interface StockRelatedPartyFormSlice {
  /** 양도 상대방 → API `rpSaleCounterparty` */
  transferRelatedKind: StockRelatedKind;
  /** 양도 시가(원 — 정수 문자열) → `rpSaleMarketValue` */
  transferMarketValue: string;
  /** 특수관계 없는 개인·법인 한정 — 정당한 사유 → `rpSaleJustifiableReason` */
  transferJustifiableReason: StockJustifiableReason;
  /** 특수관계법인 · 특수관계 없는 법인(2026.1.1. 이후 양도, 법 §96③2호 나목) 한정 — 법인세법 §67 처분 유무 → `rpSaleCorpDisposition` */
  transferCorpDisposition: StockRelatedFact;

  /** 취득 상대방 → `rpAcqCounterparty` */
  acqRelatedKind: StockRelatedKind;
  /** 상장 3시장 + 취득 상대방을 고른 경우 한정(특수관계법인 `related_corp`은 제외 — 영 §163⑩2호는 §35 무관) — 취득 거래 장소 → `rpAcqVenue`. 양도 거래 장소(`isOnMarketTransaction`)와 별개 */
  acqTradeVenue: StockAcqTradeVenue;
  /** 특수관계인·특수관계 없는 개인·법인 한정(상증법 §35 경로) — 그 거래로 취득한 주식을 이번에 모두 양도하는가 → `rpAcqWholeSold`. 빈 문자열 = 미선택(⑧이 막는다) · 「아니오」면 자동 가산하지 않는다(상증법 §43②) */
  acqWholeSold: "" | "yes" | "no";
  /** 취득 시가(원) → `rpAcqMarketValue` */
  acqMarketValue: string;
  /** 특수관계 없는 개인·법인 한정 — 정당한 사유 → `rpAcqJustifiableReason` */
  acqJustifiableReason: StockJustifiableReason;
  /** 특수관계인·특수관계 없는 개인·법인 한정 — 증여세 과세 여부(영 §163⑩1호) → `rpAcqGiftTaxed` */
  acqGiftTaxed: StockRelatedFact;
  /** 특수관계법인 한정 — 법인세법 §67 소득처분 금액 유무(영 §163⑩2호) → `rpAcqCorpDisposition` */
  acqCorpDisposition: StockRelatedFact;
  /** 특수관계법인 + 소득처분 있음 — 처분금액(원, 사실 입력) → `rpAcqCorpDispositionAmount` */
  acqCorpDispositionAmount: string;
  /** 증여이익 계산기 이력에서 자동 채운 출처(PR-8) — 배지용 UI 메타(엔진·API로 가지 않는다). 수정하면 지운다. 옵션 — initial은 undefined */
  transferHistorySource?: BargainGiftHistorySource;
  acqHistorySource?: BargainGiftHistorySource;
}

export const STOCK_RELATED_PARTY_DEFAULTS: StockRelatedPartyFormSlice = {
  transferRelatedKind: "none",
  transferMarketValue: "",
  transferJustifiableReason: "",
  transferCorpDisposition: "",
  acqRelatedKind: "none",
  acqTradeVenue: "",
  acqWholeSold: "",
  acqMarketValue: "",
  acqJustifiableReason: "",
  acqGiftTaxed: "",
  acqCorpDisposition: "",
  acqCorpDispositionAmount: "",
};

const KINDS: readonly StockRelatedKind[] = RELATED_PARTY_COUNTERPARTIES;
const FACTS: readonly StockRelatedFact[] = ["", "yes", "no", "unknown"];
const VENUES: readonly StockAcqTradeVenue[] = ["", ...STOCK_ACQ_VENUES];
const WHOLE_SOLD: readonly StockRelatedPartyFormSlice["acqWholeSold"][] = ["", "yes", "no"];
const REASONS: readonly StockJustifiableReason[] = ["", "none", "exists", "unknown"];

/** sessionStorage·이력에서 누락·오염된 값을 기본값으로 채운다(③). */
export function normalizeStockRelatedPartyFields(d: Record<string, unknown>): StockRelatedPartyFormSlice {
  const def = STOCK_RELATED_PARTY_DEFAULTS;
  const pick = <T extends string>(v: unknown, valid: readonly T[], fallback: T): T =>
    typeof v === "string" && (valid as readonly string[]).includes(v) ? (v as T) : fallback;
  // 금액 칸은 숫자(·콤마)만 — 변조·손상된 저장값(음수·문자)은 빈 칸으로 돌려 ⑤ 렌더·⑧이 던지지 않게 한다
  const amountStr = (v: unknown): string => (typeof v === "string" && /^[\d,]*$/.test(v) ? v : "");
  return {
    transferRelatedKind: pick(d.transferRelatedKind, KINDS, def.transferRelatedKind),
    transferMarketValue: amountStr(d.transferMarketValue),
    transferJustifiableReason: pick(d.transferJustifiableReason, REASONS, def.transferJustifiableReason),
    transferCorpDisposition: pick(d.transferCorpDisposition, FACTS, def.transferCorpDisposition),
    acqRelatedKind: pick(d.acqRelatedKind, KINDS, def.acqRelatedKind),
    acqTradeVenue: pick(d.acqTradeVenue, VENUES, def.acqTradeVenue),
    acqWholeSold: pick(d.acqWholeSold, WHOLE_SOLD, def.acqWholeSold),
    acqMarketValue: amountStr(d.acqMarketValue),
    acqJustifiableReason: pick(d.acqJustifiableReason, REASONS, def.acqJustifiableReason),
    acqGiftTaxed: pick(d.acqGiftTaxed, FACTS, def.acqGiftTaxed),
    acqCorpDisposition: pick(d.acqCorpDisposition, FACTS, def.acqCorpDisposition),
    acqCorpDispositionAmount: amountStr(d.acqCorpDispositionAmount),
    transferHistorySource: normalizeBargainGiftHistorySource(d.transferHistorySource),
    acqHistorySource: normalizeBargainGiftHistorySource(d.acqHistorySource),
  };
}
