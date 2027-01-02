/**
 * ST-55 — 가산세 신고 단위 축 병합 (국세기본법 §47의2~§47의4)
 *
 * 신고불성실 묶음(위반 선언)과 납부지연 묶음(미납·직접 입력)은 **서로 다른 종목**에서 올 수 있다
 * (§47의4①1호는 §47의2·§47의3 선언을 요건으로 하지 않는다). 설계 `stock-review-high-E.engine.design.md` 5.3.
 *
 * H+H 합산: 과세표준 400,000,000 − 2,500,000 = 397,500,000
 *   → 3억 × 20% + 97,500,000 × 25% = 84,375,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { dom, fx, UNPAID } from "./_helpers/filing-unit-inputs";

const lateOnly = dom({ ...UNPAID });
const underOnly = dom({ filingViolation: "under_report" });
const under = dom({ filingViolation: "under_report", originalFiledTax: 60_000_000, ...UNPAID });

describe("FA 축 병합", () => {
  it.each(["aggregate", "each_item"] as const)(
    "M8 [정상+납부지연, 과소신고] — 8,437,500 + 268,400 (%s)",
    (mode) => {
      const r = calculateStockTransferTaxAggregate([lateOnly, underOnly], mode);
      expect(r.totalUnderReportPenalty).toBe(mode === "aggregate" ? 8_437_500 : 7_900_000);
      expect(r.totalLatePaymentPenalty).toBe(268_400);
      // each_item은 기본공제가 종목마다라 산출 39,500,000 × 2 = 79,000,000
      expect(r.totalFinalTax).toBe(mode === "aggregate" ? 93_080_900 : 87_168_400);
    },
  );

  it("M8 순서를 뒤집어도 같다", () => {
    const a = calculateStockTransferTaxAggregate([lateOnly, underOnly]);
    const b = calculateStockTransferTaxAggregate([underOnly, lateOnly]);
    expect(b.totalFinalTax).toBe(a.totalFinalTax);
    expect(b.totalLatePaymentPenalty).toBe(268_400);
  });

  it("M3 과소 + 당초 60,000,000 + 미납 — 2,437,500 + 268,400 = 87,080,900", () => {
    const r = calculateStockTransferTaxAggregate([under, under]);
    expect(r.totalUnderReportPenalty).toBe(2_437_500);
    expect(r.totalLatePaymentPenalty).toBe(268_400);
    expect(r.totalFinalTax).toBe(87_080_900);
    expect(r.items.map((i) => [i.underReportPenalty, i.latePaymentPenalty])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });

  it("G4 국외 2종목 + 납부지연 직접 입력만 — 축이 잡혀 500,000이 더해진다", () => {
    const manual = { manualLatePaymentPenalty: 500_000 };
    const r = calculateStockTransferTaxAggregate([fx(100_000_000, manual), fx(30_000_000, manual)]);
    expect(r.totalCalculatedTax).toBe(25_500_000);
    expect(r.totalLatePaymentPenalty).toBe(500_000);
    expect(r.totalFinalTax).toBe(26_000_000);
  });
});
