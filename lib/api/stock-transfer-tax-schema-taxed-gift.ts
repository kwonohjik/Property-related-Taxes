/**
 * ⑫ 주식 양도세 — 과세받은 증여재산가액의 취득가액 가산·차감 입력 (소득세법 시행령 §163⑩1호)
 *
 * 계획서: `docs/01-plan/features/stock-163-10-taxed-gift-addback.plan.md` §5.1
 *
 * 🔴 `stockTransferInputSchema`에 이 객체가 없으면 Zod가 조용히 strip한다.
 * 범위·값 판정은 `taxedGiftBodyIssue`(엔진 leaf) **하나**다 — 엔진 STEP · ⑧ validate와 단일 소스.
 */
import { z } from "zod";
import {
  TAXED_GIFT_DEFAULT_DIRECTION,
  TAXED_GIFT_DIRECTIONS,
  TAXED_GIFT_PROVISIONS,
  taxedGiftBodyIssue,
} from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";

export const stockTaxedGiftAdjustmentSchema = z.object({
  provision: z.enum(TAXED_GIFT_PROVISIONS),
  // 3중 패턴 default: 가산
  direction: z.enum(TAXED_GIFT_DIRECTIONS).default(TAXED_GIFT_DEFAULT_DIRECTION),
  amount: z.number().int().positive(),
  targetShares: z.number().int().positive(),
});

/** `addStockRefines` 안에서 한 줄 호출 — issue path는 고칠 입력 칸을 가리킨다 */
export function refineStockTaxedGift(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  const issue = taxedGiftBodyIssue(data);
  if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: issue.path.split("."), message: issue.message });
}
