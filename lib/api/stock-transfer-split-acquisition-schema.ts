/**
 * ⑫ 주식 양도세 — 분할로 취득한 주식의 1주당 취득원가 입력 (소득세법 시행령 §163①5호 · 집행기준 97-163-9)
 *
 * 🔴 `stockTransferInputSchema`(단건)·`acquisitionLotSchema`(lot) 양쪽에 이 객체가 없으면 Zod가 조용히 strip한다.
 * 값 판정은 `splitAcquisitionInputIssue`(엔진 leaf) **하나**다 — 엔진 · ⑧ validate와 단일 소스.
 */
import { z } from "zod";
import {
  activeLotSplitAcquisition,
  splitAcquisitionInputIssue,
  splitLotSharesExceedDelivered,
  splitLotSharesExceedMessage,
} from "@/lib/tax-engine/stock-transfer/stock-split-acquisition";
import type { SplitAcquisitionInput } from "@/lib/tax-engine/stock-transfer/types/stock-split-acquisition.types";

export const splitAcquisitionSchema = z.object({
  preSplitTotalCost: z.number().int().nonnegative(),
  preSplitShares: z.number().int().positive(),
  reducedShares: z.number().int().positive(),
  deliveredShares: z.number().int().positive(),
  // 미입력 = 0(「해당 없음」) — ④가 빈칸이면 키를 싣지 않고 엔진·⑧도 undefined를 0으로 읽는다
  deemedDividendAmount: z.number().int().nonnegative().optional(),
  cashReceived: z.number().int().nonnegative().optional(),
});

/**
 * `addStockRefines` 안에서 한 줄 호출.
 *  · 단건 — 취득원인 합병·분할 ∧ 실가 모드 ∧ lot 입력 없음일 때만 값을 본다(엔진 게이트 `activeSplitAcquisition`과 같다. 그 밖은 inert).
 *  · lot  — 취득원인 합병·분할 ∧ 실가 모드 lot의 값(엔진 leaf `activeLotSplitAcquisition` 게이트 — 그 밖은 inert) + lot 주식수 ≤ 교부주식수.
 */
export function refineSplitAcquisition(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  const lots = Array.isArray(data.acquisitionLots) ? (data.acquisitionLots as Record<string, unknown>[]) : [];
  const single = data.splitAcquisition as SplitAcquisitionInput | undefined;
  if (single && lots.length === 0 && data.acquisitionMode === "actual" && data.acquisitionCause === "merger_split") {
    const issue = splitAcquisitionInputIssue(single);
    if (issue) ctx.addIssue({ code: "custom", path: ["splitAcquisition", issue.field], message: issue.message });
  }
  lots.forEach((lot, i) => {
    const split = activeLotSplitAcquisition(
      { acquisitionCause: lot.acquisitionCause as string | undefined, splitAcquisition: lot.splitAcquisition as SplitAcquisitionInput | undefined },
      data.acquisitionMode as string | undefined,
    );
    if (!split) return;
    const issue = splitAcquisitionInputIssue(split);
    if (issue) {
      ctx.addIssue({ code: "custom", path: ["acquisitionLots", i, "splitAcquisition", issue.field], message: `매수 lot #${i + 1}: ${issue.message}` });
    } else if (typeof lot.shareCount === "number" && splitLotSharesExceedDelivered(lot.shareCount, split.deliveredShares)) {
      ctx.addIssue({
        code: "custom",
        path: ["acquisitionLots", i, "splitAcquisition", "deliveredShares"],
        message: `매수 lot #${i + 1}: ${splitLotSharesExceedMessage(lot.shareCount, split.deliveredShares)}`,
      });
    }
  });
}
