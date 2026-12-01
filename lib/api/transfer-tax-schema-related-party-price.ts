/**
 * ⑨⑩⑫ 특수관계인 등 고가양도·저가양수 가격 조정 입력 — 소득세법 §96③ · 시행령 §163⑩
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §4.1 · §5.1 (PR-2)
 *
 * - `relatedPartyPriceShape` — 본문 키 10개. `propertyBaseShape`에 spread한다(단건·다건 공유 → 다건은 거부 규칙).
 *   🔴 키를 빠뜨리면 Zod가 조용히 strip한다 — ⑬ body spread · route 치환 · `RELATED_PARTY_PRICE_BODY_KEYS`와 같은 목록이다.
 * - `refineRelatedPartyPrice` — 범위·필수 입력 refine. 판정은 `evaluateRelatedPartyPrice`(lib/calc) **하나**다
 *   (⑧ validate · route 치환과 단일 소스).
 *
 * 상대방 미지정(undefined) = `"none"` — 기본값을 스키마에 두지 않는다(미전송 ≡ 해당 없음, ⑧·route도 `?? "none"`).
 */
import { z } from "zod";
import {
  evaluateRelatedPartyPrice,
  RELATED_PARTY_PRICE_BODY_KEYS,
  RELATED_PARTY_STRUCTURE_MESSAGES,
} from "@/lib/calc/related-party-price-scope";
import {
  RELATED_PARTY_COUNTERPARTIES,
  type RelatedPartyCounterparty,
} from "@/lib/tax-engine/related-party-price-adjustment";

const counterparty = z.enum(RELATED_PARTY_COUNTERPARTIES as [RelatedPartyCounterparty, ...RelatedPartyCounterparty[]]);
const fact = z.enum(["yes", "no", "unknown"]);
const justifiableReason = z.enum(["none", "exists", "unknown"]);

export const relatedPartyPriceShape = {
  /** 양도 상대방 — 해당 없음 / 특수관계법인 / 특수관계인(개인) / 특수관계 없는 개인(unrelated) / 특수관계 없는 법인(unrelated_corp) */
  rpSaleCounterparty: counterparty.optional(),
  /** 양도 시가(원) — 상대방을 골랐으면 필수(자동 채움 없음) */
  rpSaleMarketValue: z.number().int().nonnegative().optional(),
  /** 특수관계 없는 개인·법인 한정 — 거래관행상 정당한 사유(상증법 §35②). 미선택 = 400 */
  rpSaleJustifiableReason: justifiableReason.optional(),
  /** 특수관계법인(법 §96③1호) · 특수관계 없는 법인 + 2026.1.1. 이후 양도(법 §96③2호 나목) 한정 — 법인세법 §67 처분 유무. 미선택 = 400, 나목 «있음» = 400 */
  rpSaleCorpDisposition: fact.optional(),
  /** 취득 상대방 */
  rpAcqCounterparty: counterparty.optional(),
  /** 취득 시가(원) — 특수관계법인(영 §163⑩2호)은 선택 입력(계산에 쓰이지 않음), 그 밖은 필수 */
  rpAcqMarketValue: z.number().int().nonnegative().optional(),
  /** 특수관계 없는 개인·법인 한정 — 거래관행상 정당한 사유(상증법 §35②) */
  rpAcqJustifiableReason: justifiableReason.optional(),
  /** 특수관계인·비특수관계인 한정 — 증여세를 과세받았는지(영 §163⑩1호). 미선택 = 400 */
  rpAcqGiftTaxed: fact.optional(),
  /** 특수관계법인 한정 — 법인세법 §67 소득처분 금액 유무(영 §163⑩2호). 미선택 = 400 */
  rpAcqCorpDisposition: fact.optional(),
  /** 특수관계법인 + 소득처분 있음 — 처분금액(원, 사실 입력) */
  rpAcqCorpDispositionAmount: z.number().int().nonnegative().optional(),
};

/** 단건 스키마 superRefine 한 줄 호출 — issue마다 고칠 입력 칸을 path로 싣는다. */
export function refineRelatedPartyPrice(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  for (const i of evaluateRelatedPartyPrice(data).issues) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i.path], message: i.message });
  }
  // 함께 양도하는 자산 객체 안의 rp* 키는 조용히 지워지지 않게 400으로 막는다(일괄양도는 v1 범위 밖)
  const companions = Array.isArray(data.companionAssets) ? (data.companionAssets as Record<string, unknown>[]) : [];
  companions.forEach((c, idx) => {
    const key = RELATED_PARTY_PRICE_BODY_KEYS.find((k) => c[k] !== undefined && c[k] !== null);
    if (key) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["companionAssets", idx, key],
        message: RELATED_PARTY_STRUCTURE_MESSAGES.companion,
      });
    }
  });
}
