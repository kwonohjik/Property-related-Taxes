/**
 * RO2612 C2 — 부담부증여 결과 카드 표시
 *  view-gift-08 주식 부담부 양도세 「산식 상세」는 접혀 있어도 DOM에 남아 인쇄에서 펼친다(hidden print:block)
 *  view-gift-12 §114조의2 가산세 라벨에 법령명(legal-codes 상수 `TRANSFER.BUILDING_PENALTY`)
 *  view-gift-13 세부담 차이는 △·▼ 기호 대신 「단순증여 합계 − 부담부증여 합계」와 ±로 적는다
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { coerceDates } from "@/lib/api/date-coerce";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import { BurdenedTransferTaxResultCard } from "@/components/calc/results/BurdenedTransferTaxResultCard";
import { BurdenedGiftComparisonCard } from "@/components/calc/results/BurdenedGiftComparisonCard";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";

afterEach(cleanup);

function stockResult() {
  const item = {
    id: "s1",
    name: "삼성전자",
    category: "listed_stock",
    marketValue: 1_500_000_000,
    listedStockShares: 1000,
    assumedDebtForGift: 500_000_000,
    burdenedGiftStockTransferTax: { marketType: "kospi", acquisitionDate: "2015-03-02", acquisitionMode: "actual", actualAcquisitionPrice: 300_000_000 },
  } as unknown as EstateItem;
  const body = buildGiftStockBurdenedTransferBody(item, { giftDate: "2025-06-02" } as unknown as FormState);
  const parsed = addStockRefines(stockTransferInputSchema).parse(body);
  return calculateStockTransferTax(
    buildEngineInput(coerceDates(parsed as Record<string, unknown>, ["transferDate", "acquisitionDate", "filingDate", "priorYearEndDate", "listingDate"])),
  );
}

describe("view-gift-08 — 주식 부담부 양도세 산식 상세", () => {
  it("접힌 기본 상태에서도 산식 문단이 DOM에 있고 hidden print:block", () => {
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[stockResult()]} />);
    const title = screen.getByText("산식 상세 (소령 §159①1호 안분)");
    const box = title.parentElement!;
    expect(box.className).toContain("hidden");
    expect(box.className).toContain("print:block");
    expect(screen.getByTestId("burdened-stock-formula-actual")).toBeTruthy();
  });
});

describe("view-gift-12 — §114조의2 가산세 라벨", () => {
  it("「소득세법」 법령명을 붙인다", () => {
    const r = {
      transferGain: 150_000_000,
      taxableGain: 150_000_000,
      longTermHoldingDeduction: 0,
      longTermHoldingRate: 0,
      basicDeduction: 0,
      taxBase: 150_000_000,
      calculatedTax: 38_100_000,
      reductionAmount: 0,
      determinedTax: 38_100_000,
      penaltyTax: 4_285_714,
      localIncomeTax: 4_238_571,
      totalTax: 46_624_285,
      progressiveDeduction: 0,
      taxRate: 0.38,
      steps: [],
    } as unknown as TransferTaxResult;
    render(<BurdenedTransferTaxResultCard transferTaxResults={[r]} />);
    expect(screen.getByText("감정가액 또는 환산취득가액 적용 가산세 (소득세법 §114조의2①)")).toBeTruthy();
  });
});

describe("view-gift-13 — 세부담 차이 부호", () => {
  const card = (simple: number, gift: number, transfer: number) =>
    render(
      <BurdenedGiftComparisonCard
        simpleGiftResult={{ finalTax: simple } as GiftTaxResult}
        giftResult={{ finalTax: gift } as GiftTaxResult}
        transferTaxResults={[{ totalTax: transfer } as TransferTaxResult]}
      />,
    );

  it("부담부가 더 크면 − 금액, 라벨에 산식 방향", () => {
    const { container } = card(10_000_000, 5_000_000, 10_000_000);
    const text = container.textContent ?? "";
    expect(text).toContain("세부담 차이 (단순증여 합계 − 부담부증여 합계)");
    expect(text).toContain("− 5,000,000");
    expect(text).not.toMatch(/[△▼]/);
  });

  it("단순증여가 더 크면 부호 없는 금액", () => {
    const { container } = card(20_000_000, 5_000_000, 10_000_000);
    const text = container.textContent ?? "";
    expect(text).toContain("합계)5,000,000");
    expect(text).not.toMatch(/[△▼]/);
  });
});
