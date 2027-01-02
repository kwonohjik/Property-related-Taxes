/**
 * 일자별 다건 취득 — 합계·교환 총액이 양도가액의 정본이다 (ST-30·ST-32 · 결정 Q-10·Q-11 · 소득세법 §96①).
 *
 * 종전에는 ④가 합계를 1주당으로 반올림해 되곱해 ±(주식수 − 1)원이 어긋났고, 교환은 합성 매도 건 단가가 0이라 400이었다.
 * 폼 → ④ → ⑫ → ⑭ → 엔진 경로로 잰다.
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { previewSplitAllocation } from "@/lib/calc/stock-split-preview";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { majorForm, post } from "./carryover-route-fixture";
import { ratio, unlisted } from "./fb-97-2-4-stock-fixtures";
import { acqLot, stock, xferLot, D } from "./carryover-97-2-fixtures";

const lot = (id: string, date: string, shares: number, price: number): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate: date,
  shareCount: String(shares),
  perShareAcquisitionPrice: String(price),
});

const form = (shares: number, o: Partial<StockTransferFormData>): StockTransferFormData =>
  majorForm({
    marketType: "kospi",
    transferDate: "2026-04-20",
    shareCount: String(shares),
    transferActualInputMode: "total",
    lotsMode: "single",
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    ...o,
  });

describe("합계 입력 — 총액이 그대로 양도가액이 된다", () => {
  it.each([
    // [주식수, 합계, 취득 1주당, 세액] — 종전 211,925,000 · 134,375,000 · 61,775,000
    [300_000, 1_000_100_000, 300, 211_900_000],
    [200_000, 1_000_090_000, 2_000, 134_397_500],
    [900_000, 400_000_000, 100, 61_875_000],
  ])("%i주 · 합계 %i · 취득 %i → %i", async (shares, total, buy, tax) => {
    const r = await post(
      buildStockTransferApiBody(
        form(shares, { transferTotalPrice: String(total), acquisitionLots: [lot("a", "2021-03-02", shares, buy)] }),
      ),
    );
    expect(r.transferPrice).toBe(total);
    expect(r.finalTax).toBe(tax);
  });

  it("합계가 주식수보다 작아도 계산한다 — 1,000주 · 합계 400 (종전 1주당 0으로 400 오류)", async () => {
    const body = buildStockTransferApiBody(
      form(1_000, { transferTotalPrice: "400", acquisitionLots: [lot("a", "2021-03-02", 1_000, 1)] }),
    );
    expect((body.transferLots as object[])[0]).not.toHaveProperty("perShareTransferPrice");
    const r = await post(body);
    expect(r.transferPrice).toBe(400);
    expect(r.transferIncome).toBe(-600);
    expect(r.finalTax).toBe(0);
  });

  const TWO = {
    transferTotalPrice: "1000100000",
    acquisitionLots: [lot("a", "2020-01-02", 100_000, 300), lot("b", "2025-08-04", 200_000, 300)],
  };
  it.each(["fifo", "moving_avg"] as const)("%s — 행 합계가 총액과 같고 끝수는 마지막 행에 든다", async (method) => {
    const f = form(300_000, { ...TWO, costAllocationMethod: method });
    const r = await post(buildStockTransferApiBody(f));
    expect(r.lotMatchingDetail.matched.map((m: { saleAmount: number }) => m.saleAmount)).toEqual([333_366_666, 666_733_334]);
    expect(r.transferPrice).toBe(1_000_100_000);
    expect(r.finalTax).toBe(242_111_660); // 종전 242,140,000
    expect(previewSplitAllocation(f)?.totalTransferPrice).toBe(1_000_100_000);
  });

  it("개별법 — 배정한 순서대로 나누고 합계는 총액이다", async () => {
    const r = await post(
      buildStockTransferApiBody(
        form(300_000, {
          ...TWO,
          costAllocationMethod: "specific",
          specificMatchings: [
            { transferLotId: "x", acquisitionLotId: "b", shareCount: "200000" },
            { transferLotId: "x", acquisitionLotId: "a", shareCount: "100000" },
          ],
        }),
      ),
    );
    expect(r.lotMatchingDetail.matched.map((m: { saleAmount: number }) => m.saleAmount)).toEqual([666_733_333, 333_366_667]);
    expect(r.transferPrice).toBe(1_000_100_000);
  });
});

describe("교환 — 부동산 + 채무면제 + 현금이 양도가액이다", () => {
  const EXCHANGE = {
    transferPriceMode: "exchange" as const,
    exchangePropertyValue: "100000000",
    exchangeDebtRelief: "50000000",
    exchangeCash: "30000000",
    acquisitionLots: [lot("a", "2021-03-02", 1_000, 100_000)],
  };
  it("1억 + 0.5억 + 0.3억 · 1,000주 → 180,000,000 / 15,500,000", async () => {
    const f = form(1_000, EXCHANGE);
    const r = await post(buildStockTransferApiBody(f));
    expect(r.transferPrice).toBe(180_000_000);
    expect(r.finalTax).toBe(15_500_000);
    expect(r.transferPriceBreakdown).toEqual({ property: 100_000_000, debt: 50_000_000, cash: 30_000_000 });
    expect(previewSplitAllocation(f)?.totalTransferPrice).toBe(180_000_000);
  });
  it("세 값이 모두 비면 400 · 미리보기도 없다", async () => {
    const f = form(1_000, { ...EXCHANGE, exchangePropertyValue: "", exchangeDebtRelief: "", exchangeCash: "" });
    await expect(post(buildStockTransferApiBody(f))).rejects.toThrow(/교환 양도가액/);
    expect(previewSplitAllocation(f)).toBeNull();
  });
  it("분할 양도의 교환은 종전대로 400", async () => {
    const f = form(1_000, {
      ...EXCHANGE,
      lotsMode: "split",
      transferLots: [{ id: "t", transferDate: "2026-04-20", shareCount: "1000", perShareTransferPrice: "180000" }],
    });
    await expect(post(buildStockTransferApiBody(f))).rejects.toThrow(/교환을 지원하지 않습니다/);
  });
});

describe("단가가 필요한 매도 건은 단가 없이 통과하지 않는다", () => {
  it("1주당 입력인 일자별 다건 · 분할 모두 400", async () => {
    const single = buildStockTransferApiBody(
      form(1_000, { transferActualInputMode: "per_share", perShareTransferPrice: "180000", acquisitionLots: [lot("a", "2021-03-02", 1_000, 100_000)] }),
    );
    expect((await post(single)).finalTax).toBe(15_500_000);
    const noPrice = { id: "t", transferDate: "2026-04-20", shareCount: 1_000 };
    await expect(post({ ...single, transferLots: [noPrice] })).rejects.toThrow(/매도 lot #1의 1주당 양도가액/);
    await expect(post({ ...single, acquisitionActualInputMode: "per_share", transferLots: [noPrice] })).rejects.toThrow(/매도 lot #1의 1주당 양도가액/);
  });
});

describe("총액 × 특례 매수 건 (엔진)", () => {
  const sale = { transferLots: [{ ...xferLot({ shareCount: 3 }), perShareTransferPrice: undefined }], transferActualInputMode: "total" as const, acquisitionActualInputMode: "lots" as const, costAllocationMethod: "fifo" as const, shareCount: 3 };
  it("의제취득일 전 매수 건 ① 환산은 총액 ÷ 주식수를 한 번에 절사한다", () => {
    const r = calculateStockTransferTax(
      stock({
        ...sale,
        transferTotalPrice: 1_000_000,
        preDeemedLotClause1: "estimated",
        acquisitionDatePriceAvg1Month: 700,
        transferLots: [{ ...sale.transferLots[0], transferStdPricePerShare: 100 }],
        acquisitionLots: [acqLot({ shareCount: 3, acquisitionDate: D("1985-06-01"), perShareAcquisitionPrice: 100 })],
      }),
    );
    // 1,000,000 × 700 ÷ (100 × 3) = 2,333,333 (1주당 333,333으로 먼저 절사하면 2,333,331)
    expect(r.lotMatchingDetail?.matched[0].preDeemedClause1PerShare).toBe(2_333_333);
    expect(r.transferPrice).toBe(1_000_000);
  });
  it("가업상속 매수 건(취득원가 총액 정본)도 양도가액은 총액이다", () => {
    const r = calculateStockTransferTax(
      unlisted({
        acquisitionCause: "purchase",
        transferActualInputMode: "total",
        transferTotalPrice: 800_000_001,
        acquisitionActualInputMode: "lots",
        perShareAcquisitionPrice: undefined,
        acquisitionDate: D("2024-03-01"),
        transferDate: D("2026-06-01"),
        shareCount: 10_000,
        costAllocationMethod: "fifo",
        transferLots: [{ id: "t", transferDate: D("2026-06-01"), shareCount: 10_000 }],
        acquisitionLots: [
          {
            id: "b", acquisitionDate: D("2024-03-01"), shareCount: 10_000, perShareAcquisitionPrice: 50_000, acquisitionCause: "inheritance",
            familyBusinessInheritance: { decedentAcquisitionPricePerShare: 5_000, fbRateBasis: ratio(8, 10) },
          },
        ],
      }),
    );
    expect(r.lotMatchingDetail?.matched[0]).toMatchObject({ saleAmount: 800_000_001, buyCost: 140_000_000, perLotGain: 660_000_001 });
  });
});
