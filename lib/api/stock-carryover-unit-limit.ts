/**
 * 이월과세 비교 단위 상한 — ⑫(단건 route · 합산 스키마)와 ⑧이 **④ body**로 함께 부른다.
 *
 * 단위는 신고 전체에서 센다. `addStockRefines`에 넣으면 합산 `items`가 종목마다 따로 세므로 넣지 않는다.
 */
import { z } from "zod";
import { coerceDates } from "./date-coerce";
import { STOCK_DATE_FIELDS } from "./stock-transfer-date-fields";
import { buildEngineInput } from "./stock-transfer-engine-input";
import type { AggregateStockItemInput } from "@/lib/tax-engine/stock-transfer/foreign-stock-aggregate-adapter";
import { carryoverUnitLimitMessage } from "@/lib/tax-engine/stock-transfer/stock-carryover-units";
import { countCarryoverUnits } from "@/lib/tax-engine/stock-transfer/stock-carryover-units";
import { MAX_CARRYOVER_UNITS } from "@/lib/tax-engine/stock-transfer/stock-carryover-units";

/** @returns 상한을 넘으면 안내 문구 */
export function stockCarryoverUnitLimitMessage(bodies: readonly Record<string, unknown>[]): string | undefined {
  try {
    const inputs = bodies.map((body) => {
      const coerced = coerceDates(body, STOCK_DATE_FIELDS);
      // 국외 종목은 필드 이름이 엔진 입력과 같다(날짜만 바꾼다)
      return (body.marketType === "foreign_stock" ? coerced : buildEngineInput(coerced)) as AggregateStockItemInput;
    });
    const count = countCarryoverUnits(inputs);
    return count > MAX_CARRYOVER_UNITS ? carryoverUnitLimitMessage(count) : undefined;
  } catch {
    // 날짜 등이 아직 비었거나 잘못됐다 — 그 칸의 검사가 따로 막고, 엔진도 상한을 다시 본다
    return undefined;
  }
}

export function addStockCarryoverUnitLimitIssue(
  bodies: readonly Record<string, unknown>[],
  ctx: z.RefinementCtx,
  path: (string | number)[],
): void {
  const message = stockCarryoverUnitLimitMessage(bodies);
  if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
}
