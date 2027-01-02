/**
 * @vitest-environment jsdom
 *
 * 공통 필요경비를 나눈 기준의 「확인 필요」 카드 (결정 Q-25·Q-26)
 * 설계서: docs/02-design/features/stock-mixed-holding-expense.design.md §10.5·§12.5 · 결과 값은 화면과 같은 경로(④ → route)로 만든다.
 */
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { majorForm, post } from "../../../tax-engine/stock-transfer/carryover-route-fixture";

afterEach(cleanup);

type F = Partial<StockTransferFormData>;
const buy = (id: string, acquisitionDate: string, price: number, o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate,
  shareCount: "1000",
  perShareAcquisitionPrice: String(price),
  ...o,
});
const gift = (donor: string) =>
  buy("g", "2025-08-04", 60_000, {
    acquisitionCause: "carryover_gift",
    donorAcquisitionDate: "2015-03-02",
    donorAcquisitionPrice: donor,
    donorRelation: "spouse",
    donorGiftTaxAmount: "8000000",
    donorGiftTaxableValue: "60000000",
  });
const long = (price: number) => buy("l", "2024-01-02", price);
const short = (price: number) => buy("s", "2025-09-01", price);
const form = (acquisitionLots: AcquisitionLotForm[], o: F = {}) =>
  majorForm({
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    acquisitionDate: acquisitionLots[0].acquisitionDate,
    transferDate: "2026-04-20",
    perShareTransferPrice: "50000",
    shareCount: String(acquisitionLots.length * 1_000),
    actualExpenses: "4000000",
    acquisitionLots,
    ...o,
  });
const calc = (f: StockTransferFormData): Promise<StockTransferResult> => post(buildStockTransferApiBody(f));
const show = (result: StockTransferResult) => render(<StockTransferTaxResultView result={result} shareCount={2_000} />);
const cards = () => screen.queryAllByTestId("common-expense-split").map((c) => c.textContent ?? "");
const capNote = () => screen.queryByTestId("carryover-gift-tax-cap-note");
const comparedNote = () => screen.queryByTestId("carryover-common-expense-note");
const CAP = "증여 건마다 구한 증여세 상당액의 한도에도 같은 기준을 썼습니다(소득세법 시행령 §163의2②).";

describe("공통 필요경비 「확인 필요」 카드", () => {
  it("이월과세가 없는 혼합 종목 — 나눈 금액과 기준을 적는다 (11,250,000)", async () => {
    const r = await calc(form([long(30_000), short(20_000)]));
    expect(r.finalTax).toBe(11_250_000);
    show(r);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toContain("확인 필요 — 종목 전체 필요경비를 나눈 기준");
    expect(cards()[0]).toContain("나눈 공통 필요경비 4,000,000 = 단기분 2,000,000 + 장기분 2,000,000");
    expect(cards()[0]).toContain("필요경비를 양도가액 비율로 나눠 1년 미만 보유분과 1년 이상 보유분에서 각각 뺐습니다.");
    expect(cards()[0]).not.toContain("증여세");
  });

  it("증여세 한도의 「확인 필요」와 겹치면 이 카드가 함께 알리고 이월과세 카드의 문구는 없다 (7,650,000)", async () => {
    const r = await calc(form([gift("45000"), short(20_000)]));
    expect(r.finalTax).toBe(7_650_000);
    show(r);
    expect(screen.getByTestId("carryover-gift-tax-cap")).toBeTruthy();
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toContain(CAP);
    expect(capNote()).toBeNull();
    expect(comparedNote()).toBeNull();
  });

  it("세율군이 하나인 종목은 이월과세 카드의 문구만 나온다", async () => {
    show(await calc(form([gift("45000"), long(20_000)])));
    expect(cards()).toEqual([]);
    expect(capNote()).toBeTruthy();
  });

  it("견주기만 한 세액이 혼합이면 이월과세 카드가 알린다 — 배제 5,799,900 · 적용 5,750,000", async () => {
    const g = { ...gift("20000"), perShareAcquisitionPrice: "29167", donorGiftTaxAmount: "", donorGiftTaxableValue: "" };
    const r = await calc(form([g, short(45_000)]));
    expect(r.finalTax).toBe(5_799_900);
    show(r);
    expect(cards()).toEqual([]);
    expect(comparedNote()?.textContent).toContain("필요경비를 양도가액 비율로 보유기간이나 매도일에 따라 나눠 구한 것이 있습니다.");
  });

  it("한 군의 몫만 매도일에 나눴으면 매도일마다 뺐다고 적는다", async () => {
    const r = await calc(form([long(30_000), short(20_000)]));
    show({ ...r, commonExpenseSplit: { short: 2_000_000, long: 0, basis: "shares_and_sale" } });
    expect(cards()[0]).toContain("양도가액 비율로 나눠 매도일마다 뺐습니다.");
    expect(cards()[0]).not.toContain("각각 뺐습니다");
  });

  it("① 정산이 있으면 주식수 비율로 먼저 갈랐다고 적는다", async () => {
    const r = await calc(form([long(30_000), short(20_000)]));
    show({ ...r, commonExpenseSplit: { ...r.commonExpenseSplit!, basis: "shares_and_sale" } });
    expect(cards()[0]).toContain("의제취득일 전 매수 건의 몫은 양도 주식수 비율로 먼저 가르고, 나머지는 양도가액 비율로 나눠 1년 미만");
  });

  it("다종목 — 마지막이 아닌 종목의 카드도 종목 이름과 함께 나온다", async () => {
    const agg: StockTransferAggregateResult = await post({
      items: [form([long(30_000), short(20_000)]), form([long(20_000)])].map((f) => buildStockTransferApiBody(f)),
      deductionMode: "aggregate",
    });
    render(<StockTransferTaxResultView result={agg.items[1]} aggregate={{ items: agg.items, aggregated: agg }} shareCount={1_000} />);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toContain("종목 1 (");
  });

  describe("한 세율만 적용되는 종목 — 매도일마다 나눈 금액 (결정 Q-26)", () => {
    const sale = (id: string, transferDate: string, price: number) => ({ id, transferDate, shareCount: "1000", perShareTransferPrice: String(price) });
    const twoDays = (lot: AcquisitionLotForm) =>
      form([{ ...lot, shareCount: "2000" }], {
        lotsMode: "split",
        shareCount: "2000",
        transferLots: [sale("t1", "2026-03-05", 42_000), sale("t2", "2026-06-20", 60_000)],
      });
    const showWithShort = async (f: StockTransferFormData) => {
      const agg: StockTransferAggregateResult = await post({
        items: [f, form([short(40_000)], { actualExpenses: "0" })].map((i) => buildStockTransferApiBody(i)),
        deductionMode: "aggregate",
      });
      render(<StockTransferTaxResultView result={agg.items[1]} aggregate={{ items: agg.items, aggregated: agg }} shareCount={1_000} />);
      return agg;
    };

    it("매도일별 산식과 양도소득금액이 바뀌지 않는다는 안내를 적는다 (5,885,290)", async () => {
      expect((await showWithShort(twoDays(long(40_000)))).totalFinalTax).toBe(5_885_290);
      expect(cards()).toHaveLength(1);
      expect(cards()[0]).toContain("종목 1 (");
      expect(cards()[0]).toContain("나눈 공통 필요경비 4,000,000 = 2026-03-05 매도분 1,647,058 + 2026-06-20 매도분 2,352,942");
      expect(cards()[0]).toContain("이 종목의 양도소득금액은 바뀌지 않습니다.");
      expect(cards()[0]).not.toContain("1년 미만 보유분");
      // 세율이 같아도 외국납부세액 · 대주주로서 낸 세액 때문에 나올 수 있어 세율을 이유로 적지 않는다
      expect(cards()[0]).toContain("다른 종목과 함께 신고하므로 나누는 기준에 따라 전체 세액이 달라질 수 있습니다.");
      expect(cards()[0]).not.toContain("세율이 다른 종목");
    });

    it("이월과세가 배제되어 견주기만 한 세액에 쓰였으면 비교 카드가 알린다 — 적용 6,385,290 · 배제 6,450,000", async () => {
      const g = { ...gift("38000"), perShareAcquisitionPrice: "42000", donorGiftTaxAmount: "2000000", donorGiftTaxableValue: "84000000" };
      expect((await showWithShort(twoDays(g))).totalFinalTax).toBe(6_450_000);
      expect(cards()).toEqual([]);
      expect(comparedNote()?.textContent).toContain("보유기간이나 매도일에 따라 나눠 구한 것이 있습니다.");
    });
  });

  it("새 필드가 없는 옛 결과는 카드가 없고 이월과세 카드의 문구가 그대로 나온다", async () => {
    const { commonExpenseSplit: _, ...old } = await calc(form([gift("45000"), short(20_000)]));
    show(old);
    expect(cards()).toEqual([]);
    expect(capNote()).toBeTruthy();
  });
});
