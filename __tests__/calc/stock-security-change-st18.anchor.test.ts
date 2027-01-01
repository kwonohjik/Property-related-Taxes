/**
 * ST-18 (Q-7) — 종목 코드가 바뀌면 그 종목에 딸린 값을 비운다
 *
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §4
 */

import { describe, it, expect } from "vitest";
import { isDifferentStock, stockChangeResetPatch } from "@/lib/calc/stock-security-change";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";

describe("isDifferentStock", () => {
  it.each([
    ["111111", "222222", true],
    ["0070X0", "007000", true],
    ["111111", "111111", false],
    ["", "222222", false], // 처음 들어간 코드 — 손으로 먼저 적은 같은 종목의 값일 수 있다
    ["11111", "222222", false],
    ["111111", "", true], // 완성된 코드를 지우거나 일부만 남김 — 남기면 다음 코드와 비교할 기준이 없다
    ["111111", "1111", true],
  ])("%s → %s: %s", (prev, next, expected) => {
    expect(isDifferentStock(prev, next)).toBe(expected);
  });
});

describe("stockChangeResetPatch", () => {
  const patch = stockChangeResetPatch({
    transferLots: [
      { id: "a", transferDate: "2026-01-05", shareCount: "10", perShareTransferPrice: "100", transferStdPricePerShare: "90" },
      { id: "b", transferDate: "2026-02-05", shareCount: "20", perShareTransferPrice: "200" },
    ],
  });

  it("G18-10 비운 값은 폼 초깃값과 같다", () => {
    const { transferLots: _lots, ...rest } = patch;
    const initial = createInitialStockFormData() as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(rest)) expect([key, value]).toEqual([key, initial[key]]);
  });

  it("비울 필드 목록", () => {
    expect(Object.keys(patch).sort()).toEqual(
      [
        "transferPriceDates", "transferPriceClosing", "transferDatePriceAvg1Month",
        "acquisitionPriceDates", "acquisitionPriceClosing", "acquisitionDatePriceAvg1Month",
        "listingDate", "listingPriceDates", "listingPriceClosing", "listingDatePriceAvg1Month",
        "listingPriceHasIncrease", "listingPriceIncreaseDate",
        "transferLots", "donorAcquisitionStdPrice",
        "totalIssuedShares", "selfMarketCap", "selfOwnedShares", "selfShareRatio",
        "combinedMarketCap", "combinedOwnedShares", "combinedShareRatio",
        "lentSharesCount", "pefIndirectSharesCount", "isMajorShareholder", "kiwoomTradingHalt", "kiwoomLastFetchedAt",
      ].sort(),
    );
  });

  it("G18-8 분할 매도는 건·수량·단가를 두고 기준시가만 비운다", () => {
    expect(patch.transferLots).toEqual([
      { id: "a", transferDate: "2026-01-05", shareCount: "10", perShareTransferPrice: "100", transferStdPricePerShare: "" },
      { id: "b", transferDate: "2026-02-05", shareCount: "20", perShareTransferPrice: "200", transferStdPricePerShare: "" },
    ]);
  });
});
