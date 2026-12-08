/**
 * RO2612 A1 — 이력 드로어 맨 위 금액이 카드와 같은 정본 leaf를 실제로 쓰는가 (history-restore-03·04·09).
 *
 * 정본 leaf(`extractTotalTax`·`extractStockValuationTotal`)만 부르는 anchor는 드로어가 다시 사본을 쓰거나
 * 분기가 빠져도 실패하지 않는다 — 여기서는 드로어 컴포넌트를 렌더해 `drawer-headline-value`를 읽는다.
 */
import "fake-indexeddb/auto";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import type { CalculationRecord } from "@/lib/storage/types";
import { HistoryDetailDrawer } from "@/components/history/HistoryDetailDrawer";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

const record = (taxType: CalculationRecord["taxType"], resultData: Record<string, unknown>): CalculationRecord => ({
  id: "r1",
  userId: "local-user" as never,
  taxType,
  title: "시험",
  inputData: {},
  resultData,
  taxLawVersion: "2026-06-01",
  linkedCalculationId: null,
  clientId: null,
  createdAt: "2026-12-08T00:00:00.000Z",
  updatedAt: "2026-12-08T00:00:00.000Z",
});

function renderDrawer(rec: CalculationRecord) {
  render(<HistoryDetailDrawer record={rec} taxTypeLabel="시험" onClose={() => {}} onDelete={async () => {}} onTitleUpdate={async () => {}} />);
  const value = screen.getByTestId("drawer-headline-value");
  return { value: value.textContent, label: value.previousElementSibling?.textContent };
}

const stockBase = (o: Partial<StockTransferInput> = {}): StockTransferInput => ({
  marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0, selfMarketCap: 0, isLargestShareholderGroup: false,
  combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2023-12-31"), isQualifyingBlockShareholder: false,
  isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
  isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: new Date("2021-01-01"),
  transferDate: new Date("2024-06-01"), shareCount: 100, totalIssuedShares: 1_000_000, acquisitionCause: "purchase",
  transferPriceMode: "actual", perShareTransferPrice: 500_000, acquisitionMode: "actual", perShareAcquisitionPrice: 100_000,
  acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0,
  filingType: "preliminary", filingDate: new Date("2024-08-31"), isElectronicFiling: false, filingViolation: "none",
  isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0, ...o,
} as StockTransferInput);

describe("이력 드로어 헤드라인 — 카드와 같은 정본 leaf", () => {
  it("겸용주택(mode:mixed-use · result.total.totalPayable): 「-」가 아니라 납부세액", () => {
    const h = renderDrawer(record("transfer", { mode: "mixed-use", result: { total: { totalPayable: 241_893_287 } } }));
    expect(h.label).toBe("납부세액");
    expect(h.value).toBe((241_893_287).toLocaleString());
  });

  it("주식 다종목(실제 엔진 결과 · settlement 중첩): 합산 결정세액 + 합산 지방소득세", () => {
    const agg = calculateStockTransferTaxAggregate(
      [stockBase({ transferDate: new Date("2024-02-01") }), stockBase({ transferDate: new Date("2024-09-01"), filingDate: new Date("2024-11-30") })],
      "aggregate",
    );
    const h = renderDrawer(record("stock_transfer", JSON.parse(JSON.stringify(agg))));
    expect(h.value).not.toBe("-");
    expect(h.value).toBe((agg.totalFinalTax + agg.totalLocalIncomeTax).toLocaleString());
  });

  it("주식 평가(stock_valuation): 라벨 「평가액」 · 총 평가액", () => {
    const h = renderDrawer(record("stock_valuation", { totalValuationAmount: 123_456_789 }));
    expect(h.label).toBe("평가액");
    expect(h.value).toBe((123_456_789).toLocaleString());
  });
});
