/**
 * ST-21 — 순자산 단독 환산취득가도 BigInt로 나눈다 (가중평균·액면가 분기와 같은 식)
 *
 * 환산취득가 = 양도가액 × 취득 순자산 ÷ 양도 순자산 (영 §176의2②1호 · §165④3호)
 */

import { describe, it, expect } from "vitest";
import { calcUnlistedValuation } from "@/lib/tax-engine/stock-transfer/stock-valuation-unlisted";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const acquisitionPrice = (transferPrice: number, transferNa: number, acqNa: number, transferDate = "2026-06-01") => {
  const r = calcUnlistedValuation(
    {
      marketType: "unlisted",
      shareCount: 1,
      transferDate: new Date(`${transferDate}T00:00:00Z`),
      acquisitionDate: new Date("2008-06-01T00:00:00Z"),
      netAssetOnlyReason: "liquidation_or_owner_death",
      acquisitionNetAssetOnlyReason: "liquidation_or_owner_death",
      transferYearNetAssetPerShare: transferNa,
      acquisitionYearNetAssetPerShare: acqNa,
    } as StockTransferInput,
    transferPrice,
  );
  expect(r.method).toBe("net_asset_only");
  return r.totalAcquisitionPrice;
};

describe("ST-21 순자산 단독 환산", () => {
  it.each([
    ["G21-1", 20_000_000_001, 1_000_000, 999_998, 19_999_960_000], // 종전 19,999,960,001
    ["G21-2", 30_000_000_000, 700_000, 699_999, 29_999_957_142],
  ])("%s", (_id, price, transferNa, acqNa, expected) => {
    expect(acquisitionPrice(price, transferNa, acqNa)).toBe(expected);
  });

  it("취득 순자산이 0이면 0", () => {
    expect(acquisitionPrice(1_000, 10, 0)).toBe(0);
  });

  // 순자산 0 하한(상증령 §55① 후단)이 없던 2009.2.3. 이전 양도만 음수가 남는다 — 가중평균 분기와 같이 0 쪽으로 끊는다
  it("2009.2.3. 양도 · 취득 순자산 −1 → −(1,000 ÷ 3) = −333, 2009.2.4. 양도 → 0", () => {
    expect(acquisitionPrice(1_000, 3, -1, "2009-02-03")).toBe(-333);
    expect(acquisitionPrice(1_000, 3, -1, "2009-02-04")).toBe(0);
  });
});
