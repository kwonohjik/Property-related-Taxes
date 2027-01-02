/**
 * 공통 필요경비 「확인 필요」 판정은 신고 전체를 다시 계산하지 않는다 (설계서 stock-mixed-holding-expense.design.md §11)
 * 종목마다 다시 계산하면 20종목 · 매도일 2개에서 응답이 약 20배 느려졌다.
 */
import { describe, expect, it, vi } from "vitest";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { evaluateSameDayOrder } from "@/lib/tax-engine/stock-transfer/stock-transfer-same-day-order";
import { D, stock } from "./carryover-97-2-fixtures";

vi.mock("@/lib/tax-engine/stock-transfer/stock-transfer-same-day-order", async (original) => {
  const actual = await original<typeof import("@/lib/tax-engine/stock-transfer/stock-transfer-same-day-order")>();
  return { ...actual, evaluateSameDayOrder: vi.fn(actual.evaluateSameDayOrder) };
});

const mixed = (price: number) =>
  stock({
    priorYearEndDate: D("2025-12-31"),
    acquisitionDate: D("2024-01-02"),
    transferDate: D("2026-04-20"),
    perShareTransferPrice: price,
    shareCount: 200,
    costAllocationMethod: "fifo",
    actualExpenses: 1_000_000,
    acquisitionLots: ["2024-01-02", "2025-09-01"].map((d) => ({
      acquisitionDate: D(d),
      shareCount: 100,
      perShareAcquisitionPrice: 20_000,
      acquisitionCause: "purchase" as const,
    })),
    transferLots: [{ transferDate: D("2026-04-20"), shareCount: 200, perShareTransferPrice: price }],
  });

describe("「확인 필요」 판정의 계산 횟수", () => {
  it("혼합 종목이 셋이어도 공제 순서 평가는 한 번이다", () => {
    const r = calculateStockTransferTaxAggregate([50_000, 50_100, 50_200].map(mixed));
    expect(r.items.every((i) => i.commonExpenseSplit)).toBe(true);
    expect(vi.mocked(evaluateSameDayOrder)).toHaveBeenCalledTimes(1);
  });
});
