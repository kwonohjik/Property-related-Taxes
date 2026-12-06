/**
 * ⑫ 주식 양도세 — 특수관계인 등 고가양도·저가양수 가격 조정 입력 refine (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §5.2 (PR-3)
 *
 * - 키 10개·enum은 부동산과 **같은 `relatedPartyPriceShape`**(단일 소스) + 주식 전용 `rpAcqVenue` 1개를 `stockTransferInputSchema`에 spread한다.
 *   🔴 키를 빠뜨리면 Zod가 조용히 strip한다 — ⑭ `buildEngineInput` 매핑과 같은 `RELATED_PARTY_PRICE_BODY_KEYS` 목록이다.
 * - 범위·필수 입력 판정은 `evaluateStockRelatedPartyPrice`(lib/calc) **하나**다 — 엔진 STEP 훅·(PR-6) ⑧ validate와 단일 소스.
 *
 * 상대방 미지정(undefined) = `"none"` — 기본값을 스키마에 두지 않는다(미전송 ≡ 해당 없음).
 */
import { z } from "zod";
import { evaluateStockRelatedPartyPrice } from "@/lib/calc/stock-related-party-price-scope";
import { STOCK_ACQ_VENUES } from "@/lib/tax-engine/stock-transfer/stock-related-party-acq-venue";
import { relatedPartyPriceShape } from "./transfer-tax-schema-related-party-price";

/**
 * 부동산과 공유하는 10키 + 주식 전용 `rpAcqVenue` — 상장주식 **취득 거래 장소**(상증령 §26①2호).
 * 상장 3시장 + 취득 상대방을 고른 경우에만 의미가 있다(비상장·기타자산은 값이 와도 무시). 미전송 = 미선택 → refine이 400으로 막는다.
 */
export const stockRelatedPartyPriceShape = {
  ...relatedPartyPriceShape,
  rpAcqVenue: z.enum(STOCK_ACQ_VENUES).optional(),
  /** 상증법 §35 경로 취득 상대방 한정 — 그 거래로 취득한 주식을 이번에 모두 양도하는가. 미전송 = 미선택 → 400 · «no» = 400(수동 영 §163⑩1호 칸으로) */
  rpAcqWholeSold: z.enum(["yes", "no"]).optional(),
};

/** `addStockRefines` 안에서 한 줄 호출 — issue마다 고칠 입력 칸을 path로 싣는다. */
export function refineStockRelatedPartyPrice(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  for (const i of evaluateStockRelatedPartyPrice(data).issues) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i.path], message: i.message });
  }
}
