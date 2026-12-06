/**
 * ⑦ 별지 제84호서식 — 특수관계인 가격 조정 부기 행(07-3·11-3) + 행 수 가드 (PR-6)
 *
 * 07·11행은 조정 «후» 값(법 §96③ 본문 · 영 §163⑩)이고, 조정이 적용된 쪽만 «거래대가(조정 전)» 부기 행을 둔다.
 * 조건부 행을 늘리면 `expectedRows`도 함께 올려야 한다 — 안 그러면 콘솔 경고가 상시 발화해 진짜 행 누락 신호가 죽는다(파일 자신의 경고).
 * 서식 칸의 공식 기재 방식은 계획서 V-20(확인 필요)이라 07·11행 값은 바꾸지 않았다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { deriveColumns, buildRows } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(() => vi.restoreAllMocks());

const BASE = {
  marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1e8, isLargestShareholderGroup: false,
  combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2025-12-31"),
  isQualifyingBlockShareholder: false, isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false,
  isSmallMediumEnterprise: false, isMidsizeEnterprise: false, isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false,
  acquisitionDate: new Date("2020-01-01"), transferDate: new Date("2026-06-01"), shareCount: 1000, totalIssuedShares: 1_000_000,
  acquisitionCause: "purchase", transferPriceMode: "actual", transferActualInputMode: "total", transferTotalPrice: 500_000_000,
  acquisitionMode: "actual", acquisitionActualInputMode: "total", acquisitionTotalPrice: 100_000_000,
  expenseMode: "actual", filingType: "preliminary", filingDate: new Date("2026-08-31"), isElectronicFiling: false,
  filingViolation: "none", isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
};
const calc = (o: object) => calculateStockTransferTax({ ...BASE, ...o } as never) as unknown as StockTransferResult;
const rowsOf = (r: StockTransferResult) => buildRows(r, deriveColumns(r, undefined).columns);
const B = { rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" };
const C = { transferTotalPrice: 800_000_000, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" };

describe("별지 제84호 부기 행 07-3 · 11-3", () => {
  it("조정 없음 — 부기 행이 없다(기존 표 그대로)", () => {
    const rows = rowsOf(calc({}));
    expect(rows.some((r) => r.label.startsWith("07-3") || r.label.startsWith("11-3"))).toBe(false);
  });
  it("양도측 조정(B) — 07행은 조정 후 4억, 07-3에 조정 전 거래대가 5억", () => {
    const rows = rowsOf(calc(B));
    const r07 = rows.find((r) => r.label.startsWith("07. 양도가액"))!;
    const r073 = rows.find((r) => r.label.startsWith("07-3"))!;
    expect(Object.values(r07.values)).toContain(400_000_000);
    expect(Object.values(r073.values)).toContain(500_000_000);
    expect(r073.indent).toBe(true);
  });
  it("취득측 조정(C) — 11행은 가산 후 3.5억, 11-3에 가산 전 거래대가 1억", () => {
    const rows = rowsOf(calc(C));
    expect(Object.values(rows.find((r) => r.label.startsWith("11. 취득가액"))!.values)).toContain(350_000_000);
    expect(Object.values(rows.find((r) => r.label.startsWith("11-3"))!.values)).toContain(100_000_000);
  });
  it("행 수 가드 — 조정 0·1·2쪽 모두 «행 수 이상» 경고가 뜨지 않는다", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    rowsOf(calc({}));
    rowsOf(calc(B));
    rowsOf(calc(C));
    rowsOf(calc({ ...B, ...C, transferTotalPrice: 500_000_000 }));
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("행 수 이상"))).toEqual([]);
  });
});
