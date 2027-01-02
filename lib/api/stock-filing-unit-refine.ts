/**
 * 주식 ⑫ — 가산세 입력의 신고 단위 검사 (`stock-review-high-E.engine.design.md` 2.5)
 *
 * 판정은 엔진 leaf `stockFilingUnitConflicts`가 한다. 화면은 store 동기화로 같은 값만 보내므로,
 * 여기 걸리는 것은 직접 API 호출이다.
 *
 * 🔑 `addStockRefines`에 넣지 않는다 — 종목 사이의 비교라 합산 스키마에서만 부른다.
 */
import { z } from "zod";
import { stockFilingUnitConflicts } from "@/lib/tax-engine/stock-transfer/stock-filing-unit";
import type { FilingAxisFields } from "@/lib/tax-engine/stock-transfer/stock-transfer-finalize";

export const STOCK_FILING_UNIT_CONFLICT_MESSAGE =
  "종목마다 가산세 입력이 다릅니다. 신고서 1건에는 같은 값을 보내세요";

export const STOCK_MANUAL_FILING_WITHOUT_VIOLATION =
  "신고불성실가산세 직접 입력은 신고 위반(과소신고 또는 무신고)이 전제됩니다. 신고 위반 여부를 선택하세요.";

export function addStockFilingUnitIssues(
  items: readonly Record<string, unknown>[],
  ctx: z.RefinementCtx,
): void {
  for (const { index, field } of stockFilingUnitConflicts(items as unknown as FilingAxisFields[])) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["items", index, field],
      message: STOCK_FILING_UNIT_CONFLICT_MESSAGE,
    });
  }
}
