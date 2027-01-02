/**
 * ST-38 — 주식 이월과세 시행일(2025.1.1. 이후 증여분) 경계를 매수 건이 여러 개인 입력에서 고정한다
 * 코스피 대주주 · 1,000주 · 증여자 20,000 · 증여일 평가 100,000 · 양도 2025-11-14 @160,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { D, acqLot, stock, xferLot } from "./carryover-97-2-fixtures";

describe.each([["일자별 다건", "lots"], ["분할", "per_share"]] as const)("%s", (_l, mode) => {
  describe.each(["fifo", "moving_avg"] as const)("%s", (method) => {
    const run = (giftDate: string) => {
      const gift = (shareCount: number) =>
        acqLot({
          shareCount,
          acquisitionDate: D(giftDate),
          perShareAcquisitionPrice: 100_000,
          acquisitionCause: "carryover_gift",
          donorAcquisitionDate: D("2015-03-01"),
          donorAcquisitionPrice: 20_000,
          donorRelation: "spouse",
          donorDeceased: false,
        });
      const sale = (shareCount: number) => xferLot({ shareCount, transferDate: D("2025-11-14"), perShareTransferPrice: 160_000 });
      return calculateStockTransferTax(
        stock({
          marketType: "kospi",
          shareCount: 1_000,
          acquisitionDate: D(giftDate),
          transferDate: D("2025-11-14"),
          perShareTransferPrice: 160_000,
          acquisitionActualInputMode: mode,
          acquisitionLots: [gift(400), gift(600)],
          transferLots: mode === "lots" ? [sale(1_000)] : [sale(300), sale(700)],
          costAllocationMethod: method,
        }),
      );
    };
    it("2024-12-31 증여 → 이월과세 없음: (60,000,000 − 2,500,000) × 30% = 17,250,000", () => {
      const r = run("2024-12-31");
      expect(r).toMatchObject({ acquisitionPrice: 100_000_000, finalTax: 17_250_000 });
      expect(r.carryoverDetail?.outcome).not.toBe("applied");
    });
    it("2025-01-01 증여 → 적용: (140,000,000 − 2,500,000) × 20% = 27,500,000", () => {
      const r = run("2025-01-01");
      expect(r).toMatchObject({ acquisitionPrice: 20_000_000, finalTax: 27_500_000 });
      expect(r.carryoverDetail?.outcome).toBe("applied");
    });
  });
});
