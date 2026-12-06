/**
 * 주식에는 「기준시가」 평가 방법이 없다 — 상증법 §63①1호(상장 가목 평균액 · 비상장 나목 순손익·순자산)가
 * 보충적 평가 방법이다. 주식 카드에 standardPrice가 실려 와도(화면 입력 경로 없음 — API 직접 호출) §63 평가로 간다.
 * 종전: 엔진(resolveEstateItemValue)은 standardPrice를 §63보다 먼저 써서 카드(computeEffectiveValuation)와 갈렸다.
 */
import { describe, it, expect } from "vitest";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = "2026-06-01";
const unlistedV1 = {
  id: "u1",
  category: "unlisted_stock",
  name: "비상장",
  unlistedValuationMode: "simple",
  unlistedStockData: {
    totalShares: 10_000,
    ownedShares: 10_000,
    weightedNetIncome: 100_000_000,
    netAssetValue: 500_000_000,
    capitalizationRate: 0.1,
  },
} as unknown as EstateItem;
const listed = {
  id: "l1",
  category: "listed_stock",
  name: "상장",
  listedStockAvgPrice: 100_000,
  listedStockShares: 10,
} as unknown as EstateItem;

describe("주식 standardPrice 무시 — §63 보충평가", () => {
  it("[stock-std-unlisted] 비상장 간편 + standardPrice 3,000,000 → §63 평가액 그대로 · 보충적 평가", () => {
    const base = evaluateAllEstateItems([unlistedV1], D)[0];
    const withStd = { ...unlistedV1, standardPrice: 3_000_000 } as EstateItem;
    const r = evaluateAllEstateItems([withStd], D)[0];
    expect(r.valuatedAmount).toBe(base.valuatedAmount);
    expect(r.method).toBe("standard_price");
    expect(r.breakdown[0].label).toBe("비상장주식 평가액(간편)");
    expect(resolveEstateItemValue(withStd, D)).toBe(base.valuatedAmount);
    expect(computeEffectiveValuation(withStd, D)).toBe(base.valuatedAmount);
  });

  it("[stock-std-listed] 상장 평균단가 + standardPrice → 평균액 × 주수 · 시가", () => {
    const withStd = { ...listed, standardPrice: 3_000_000 } as EstateItem;
    const r = evaluateAllEstateItems([withStd], D)[0];
    expect(r.valuatedAmount).toBe(1_000_000);
    expect(r.method).toBe("market_value");
    expect(computeEffectiveValuation(withStd, D)).toBe(1_000_000);
  });

  it("[stock-std-real-estate-unchanged] 부동산 standardPrice는 그대로 쓴다", () => {
    const land = { id: "r1", category: "real_estate_land", name: "토지", standardPrice: 3_000_000 } as unknown as EstateItem;
    expect(resolveEstateItemValue(land, D)).toBe(3_000_000);
  });
});
