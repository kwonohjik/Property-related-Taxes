/**
 * U-51 (비상장주식 리뷰 2026-11-28) — 간편평가(V1) 자본환원율 = 상증칙 §17 법정 연 10% 고정.
 *
 * 상증칙 §17: 「영 제54조제1항의 계산식에서 … 이자율이란 연간 100분의 10을 말한다」.
 * 엔진은 저장된 capitalizationRate를 읽지 않는다(read-side ignore — 저장값은 지우지 않는다).
 *
 * 시료: 발행 10,000주 · 순자산 10억 · 3년 순손익 각 3억 · 보유 5,000주.
 *   저장 환원율 8%: 종전 1주당 272,581 · 총 1,362,905,000 → 법정 10% 227,581 · 총 1,137,905,000 (−225,000,000).
 */
import { describe, it, expect } from "vitest";
import { calcUnlistedStockPerShareValue } from "@/lib/tax-engine/property-valuation-stock";
import { computeStockValuation } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import type { EstateItem, UnlistedStockData } from "@/lib/tax-engine/types/inheritance-gift.types";

const data = (capitalizationRate: number): UnlistedStockData => ({
  totalShares: 10_000,
  ownedShares: 5_000,
  weightedNetIncome: 0,
  netIncomeY1: 300_000_000,
  netIncomeY2: 300_000_000,
  netIncomeY3: 300_000_000,
  capitalizationRate,
  netAssetValue: 1_000_000_000,
});

describe("U-51 — 간편평가 환원율 법정 10% 고정", () => {
  it("저장 8% → 법정 10%로 1주당 227,581 · 총 1,137,905,000 (종전 272,581 · 1,362,905,000)", () => {
    const r = calcUnlistedStockPerShareValue(data(0.08), false, new Date("2026-06-01"));
    expect(r.perShareIncomeValue).toBe(300_000);
    expect(r.perShareFinalValue).toBe(227_581);
    const item = {
      id: "u51", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "simple",
      unlistedStockData: data(0.08),
    } as unknown as EstateItem;
    expect(computeStockValuation(item, "2026-06-01")).toBe(1_137_905_000);
  });

  it("저장 10%·150%·0 모두 같은 값 — 저장값은 결과에 닿지 않는다", () => {
    const base = calcUnlistedStockPerShareValue(data(0.1), false).perShareFinalValue;
    expect(base).toBe(227_581);
    expect(calcUnlistedStockPerShareValue(data(1.5), false).perShareFinalValue).toBe(base);
    expect(calcUnlistedStockPerShareValue(data(0), false).perShareFinalValue).toBe(base);
  });
});
