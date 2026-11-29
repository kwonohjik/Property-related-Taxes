/**
 * @vitest-environment jsdom
 *
 * ⑦ 주식 부담부증여 양도세 결과 카드 — 산식 표시 (표시만 · 세액 불변)
 *
 *   U-46  누진세율 구간(§104①11호 가목2) 3억 초과)은 누진공제를 함께 적는다 — 「과세표준 × 25%」만으로는
 *         397,500,000 × 25% = 99,375,000이라 산출세액 84,375,000이 나오지 않는다.
 *   U-47  환산 모드 상세는 「양도가액(채무액) × 취득 당시 기준시가 ÷ 양도 당시 기준시가」(소령 §176의2②1호)다 —
 *         당초 취득가액 입력이 없는데 「당초취득가 × 채무액/주식평가액」을 적었다.
 *
 * 경로: ④ buildGiftStockBurdenedTransferBody → ⑫ Zod → ⑭ buildEngineInput → 엔진 → 카드 렌더.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { coerceDates } from "@/lib/api/date-coerce";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { BurdenedGiftStockTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

afterEach(cleanup);

const DATE_FIELDS = ["transferDate", "acquisitionDate", "filingDate", "priorYearEndDate", "listingDate"];

function run(marketValue: number, debt: number, shares: number, bgt: Partial<BurdenedGiftStockTransferTaxInput>) {
  const item = {
    id: "s1",
    name: "삼성전자",
    category: "listed_stock",
    marketValue,
    listedStockShares: shares,
    assumedDebtForGift: debt,
    burdenedGiftStockTransferTax: { marketType: "kospi", acquisitionDate: "2015-03-02", ...bgt },
  } as unknown as EstateItem;
  const body = buildGiftStockBurdenedTransferBody(item, { giftDate: "2025-06-02" } as unknown as FormState);
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.path.join(".")).join(", "));
  return calculateStockTransferTax(buildEngineInput(coerceDates(parsed.data as Record<string, unknown>, DATE_FIELDS)));
}

function openDetail() {
  fireEvent.click(screen.getByRole("button"));
}

describe("U-46: 누진공제 표시", () => {
  it("대주주 3억 초과 → 라벨·상세에 누진공제 15,000,000 · 「과세표준 × 25% (§104①11)」 단독 줄 없음", () => {
    const r = run(1_500_000_000, 500_000_000, 1000, {
      acquisitionMode: "actual",
      actualAcquisitionPrice: 300_000_000,
      selfShareRatioPercent: 50,
      isMajorShareholder: true,
    });
    expect(r.taxBase).toBe(397_500_000);
    expect(r.appliedRate).toBe(0.25);
    expect(r.progressiveDeduction).toBe(15_000_000);
    expect(r.calculatedTax).toBe(84_375_000);
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[r]} />);
    expect(screen.getByText("산출세액 (세율 25% · 누진공제 15,000,000)")).toBeTruthy();
    openDetail();
    const line = screen.getByTestId("burdened-stock-tax-formula").textContent ?? "";
    expect(line).toContain("과세표준 397,500,000 × 25% − 누진공제 15,000,000 = 84,375,000");
    expect(document.body.textContent).not.toContain("과세표준 × 25% (§104①11)");
  });

  it("누진공제 0(비대주주 단일세율) → 종전 표시 그대로", () => {
    const r = run(1_500_000_000, 500_000_000, 1000, { acquisitionMode: "actual", actualAcquisitionPrice: 300_000_000 });
    expect(r.progressiveDeduction ?? 0).toBe(0);
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[r]} />);
    const rate = `${((r.appliedRate ?? 0) * 100).toFixed(0)}%`;
    expect(screen.getByText(`산출세액 (세율 ${rate})`)).toBeTruthy();
    openDetail();
    expect(screen.getByTestId("burdened-stock-tax-formula").textContent).toBe(`산출세액: 과세표준 × ${rate} (§104①11)`);
  });
});

describe("U-47: 취득 모드별 상세 산식", () => {
  it("환산 → 「양도가액(채무인수액) × 취득 당시 기준시가 ÷ 양도 당시 기준시가」 · 당초 취득가 문구 없음 · 라벨 환산취득가", () => {
    const r = run(2_000_000_000, 1_000_000_000, 10_000, {
      acquisitionMode: "estimated",
      acquisitionDatePriceAvg1Month: 92_000,
      transferDatePriceAvg1Month: 460_000,
    });
    expect(r.usedEstimatedAcquisition).toBe(true);
    expect(r.transferPrice).toBe(1_000_000_000);
    expect(r.acquisitionPrice).toBe(200_000_000);
    expect(r.estimatedBase).toBe(460_000_000);
    expect(r.estimatedDeduction).toBe(4_600_000);
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[r]} />);
    expect(screen.getByText("취득가액 (환산취득가)")).toBeTruthy();
    expect(screen.queryByText("취득가액 (채무비율 안분 후)")).toBeNull();
    openDetail();
    const text = screen.getByTestId("burdened-stock-formula-estimated").textContent ?? "";
    expect(text).toContain("취득가액 = 양도가액(채무인수액) ×");
    expect(text).toContain("§176의2②1호");
    expect(text).toContain("필요경비(개산공제) = 취득 당시 기준시가 ×");
    expect(document.body.textContent).not.toContain("당초");
  });

  it("실지 → 「당초 취득가액 × 채무액 ÷ 증여가액」 · 라벨 채무비율 안분 후", () => {
    const r = run(1_500_000_000, 500_000_000, 1000, { acquisitionMode: "actual", actualAcquisitionPrice: 300_000_000 });
    expect(r.usedEstimatedAcquisition).toBe(false);
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[r]} />);
    expect(screen.getByText("취득가액 (채무비율 안분 후)")).toBeTruthy();
    openDetail();
    const text = screen.getByTestId("burdened-stock-formula-actual").textContent ?? "";
    expect(text).toContain("취득가액 = 당초 취득가액 ×");
    expect(text).toContain("증여가액");
    expect(screen.queryByTestId("burdened-stock-formula-estimated")).toBeNull();
  });
});
