/**
 * ⑫ 주식 양도세 — 특수관계인 등 고가양도·저가양수 가격 조정 입력 refine (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §5.2 (PR-3)
 *
 * - 키 10개·enum은 부동산과 **같은 `relatedPartyPriceShape`**(단일 소스)를 `stockTransferInputSchema`에 spread한다.
 *   🔴 키를 빠뜨리면 Zod가 조용히 strip한다 — ⑭ `buildEngineInput` 매핑과 같은 `RELATED_PARTY_PRICE_BODY_KEYS` 목록이다.
 * - 범위·필수 입력 판정은 `evaluateStockRelatedPartyPrice`(lib/calc) **하나**다 — 엔진 STEP 훅·(PR-6) ⑧ validate와 단일 소스.
 *
 * 상대방 미지정(undefined) = `"none"` — 기본값을 스키마에 두지 않는다(미전송 ≡ 해당 없음).
 */
import { z } from "zod";
import { evaluateStockRelatedPartyPrice } from "@/lib/calc/stock-related-party-price-scope";

export { relatedPartyPriceShape as stockRelatedPartyPriceShape } from "./transfer-tax-schema-related-party-price";

/** `addStockRefines` 안에서 한 줄 호출 — issue마다 고칠 입력 칸을 path로 싣는다. */
export function refineStockRelatedPartyPrice(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  for (const i of evaluateStockRelatedPartyPrice(data).issues) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i.path], message: i.message });
  }
}
