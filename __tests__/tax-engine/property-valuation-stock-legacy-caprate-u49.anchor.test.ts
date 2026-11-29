/**
 * U-49 — V1 legacy 경로(weightedNetIncome 단일값)의 1주당 순손익가치 = floor(가중평균 순손익 ÷ (주식수 × 환원율)).
 *
 * 분모 주식수 × 0.1을 부동소수로 곱하면 정확한 정수 몫이 1원 모자랐다(3주 × 0.1 = 0.30000000000000004 → 9).
 * 환원율을 정수 분수 n/10^k로 바꿔 floor(순손익 × 10^k ÷ (주식수 × n))로 계산한다.
 * 이 경로는 구버전 저장값·직접 API(Zod가 deprecated weightedNetIncome을 받음)에서만 닿는다 — 화면은 3년치 칸만 쓴다.
 */
import { describe, it, expect } from "vitest";
import { calcUnlistedStockPerShareValue, evaluateUnlistedStock } from "@/lib/tax-engine/property-valuation-stock";
import type { EstateItem, UnlistedStockData } from "@/lib/tax-engine/types/inheritance-gift.types";

function legacy(totalShares: number, weightedNetIncome: number, netAssetValue = 0, capitalizationRate = 0.1): UnlistedStockData {
  return { totalShares, ownedShares: totalShares, weightedNetIncome, netAssetValue, capitalizationRate } as UnlistedStockData;
}

describe("U-49: legacy 순손익가치 — 정수 분수 분모", () => {
  it("3주 · 가중순손익 30,000 · 순자산 300,000 → 순손익가치 100,000 · 최종 100,000 (옛 99,999 · 99,999)", () => {
    const r = calcUnlistedStockPerShareValue(legacy(3, 30_000, 300_000), false);
    expect(r.perShareIncomeValue).toBe(100_000);
    expect(r.perShareFinalValue).toBe(100_000);
  });

  it("평가액 = 보유 3주 × 100,000 = 300,000 (옛 299,997)", () => {
    const item = {
      id: "u1",
      category: "unlisted_stock",
      unlistedStockData: legacy(3, 30_000, 300_000),
    } as unknown as EstateItem;
    expect(evaluateUnlistedStock(item).valuatedAmount).toBe(300_000);
  });

  it.each([3, 7, 123_457])("격자 — 주식수 %i × k(1~20,000) · 환원율 0.1 → 10k와 전건 일치", (n) => {
    const bad: string[] = [];
    for (let k = 1; k <= 20_000; k++) {
      const got = calcUnlistedStockPerShareValue(legacy(n, n * k), false).perShareIncomeValue;
      if (got !== 10 * k) bad.push(`k=${k} got=${got}`);
    }
    expect(bad.slice(0, 5), `${bad.length}건 불일치`).toEqual([]);
  });

  it("나누어떨어지지 않으면 단일 floor 그대로 — 7주 · 100 → floor(100 / 0.7) = 142", () => {
    expect(calcUnlistedStockPerShareValue(legacy(7, 100), false).perShareIncomeValue).toBe(142);
  });

  it("3년치 경로 회귀 없음 — 연도별 절사 → 가중평균 → ÷ 환원율", () => {
    const data = { ...legacy(3, 0, 300_000), netIncomeY1: 30_000, netIncomeY2: 30_000, netIncomeY3: 30_000 } as UnlistedStockData;
    expect(calcUnlistedStockPerShareValue(data, false).perShareIncomeValue).toBe(100_000);
  });
});
