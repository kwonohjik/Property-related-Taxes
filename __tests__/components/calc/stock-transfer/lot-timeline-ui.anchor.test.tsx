/**
 * @vitest-environment jsdom
 *
 * anchor ST-40·ST-41·ST-43·ST-46 ⑤⑦ — 자본조정 안내·환산 카드 · 분할 1단계 · 혼합 종목의 통산·세율·보유 표시 · 신고서 18-1행
 *
 * 설계: docs/02-design/features/stock-review-high-B.ui.design.md §4·§5
 * 결과 값은 화면과 같은 경로(④ → route)로 만들고, 기대값은 손계산이다.
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { LotCapitalAdjustmentsCard } from "@/components/calc/results/LotCapitalAdjustmentsCard";
import { LotMatchingDetailCard } from "@/components/calc/results/LotMatchingDetailCard";
import { StockAggregateSummaryCard } from "@/components/calc/results/StockAggregateSummaryCard";
import { buildRows, deriveColumns, type RowDef } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { SplitLotsBlock } from "@/components/calc/stock-transfer/SplitLotsBlock";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { majorForm, post } from "../../../tax-engine/stock-transfer/carryover-route-fixture";

afterEach(cleanup);

const LONG = "2024-01-10";
const SHORT = "2026-01-05";
const SALE = "2026-06-01";

const lot = (id: string, acquisitionDate: string, price: number, shares = 1000) => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate,
  shareCount: String(shares),
  perShareAcquisitionPrice: String(price),
});
const sale = (id: string, transferDate: string, shares: number, price: number) => ({
  id,
  transferDate,
  shareCount: String(shares),
  perShareTransferPrice: String(price),
});
const bonus = (eventDate: string) => ({ type: "bonus_capital_reserve" as const, eventDate, ratio: "1.0", notes: "" });
const split = (o: Partial<StockTransferFormData>) =>
  majorForm({ lotsMode: "split", costAllocationMethod: "fifo", ...o });
const single = (acq: string, buy: number, sell: number) =>
  majorForm({
    acquisitionDate: acq,
    transferDate: SALE,
    shareCount: "1000",
    perShareAcquisitionPrice: String(buy),
    perShareTransferPrice: String(sell),
  });
const mixed = (longBuy: number, shortBuy: number, sell: number) =>
  split({
    acquisitionLots: [lot("a", LONG, longBuy), lot("b", SHORT, shortBuy)],
    transferLots: [sale("t1", SALE, 2000, sell)],
  });
const aggregate = async (...forms: StockTransferFormData[]): Promise<StockTransferAggregateResult> =>
  post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });

describe("ST-40 환산 카드", () => {
  it("(매수 건 × 발생) 1행 — 매수 번호·취득일·발생일·발생일 잔여, 키 중복 없음", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post(
      buildStockTransferApiBody(
        split({
          acquisitionLots: [lot("a", "2023-01-10", 50_000), lot("b", "2023-06-10", 70_000)],
          transferLots: [sale("t1", "2026-03-02", 500, 100_000), sale("t2", SALE, 1000, 60_000)],
          capitalAdjustments: [bonus("2026-04-15"), bonus("2026-05-01")],
        }),
      ),
    );
    render(<LotCapitalAdjustmentsCard detail={r.lotCapitalAdjustmentsDetail} />);
    const rows = [...document.querySelectorAll("tbody tr")].map((tr) =>
      [...tr.querySelectorAll("td")].slice(0, 4).map((td) => td.textContent),
    );
    // a 는 첫 매도에서 500주를 팔고 남은 500주만 환산한다
    expect(rows).toEqual([
      ["매수 #1 · 2023-01-10", "2026-04-15", "500", "1,000"],
      ["매수 #1 · 2023-01-10", "2026-05-01", "1,000", "2,000"],
      ["매수 #2 · 2023-06-10", "2026-04-15", "1,000", "2,000"],
      ["매수 #2 · 2023-06-10", "2026-05-01", "2,000", "4,000"],
    ]);
    expect(document.body.textContent).toContain("발생일에 남아 있던 수량만 환산");
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();

    cleanup();
    render(<LotMatchingDetailCard detail={r.lotMatchingDetail} capitalAdjusted />);
    expect(document.body.textContent).toContain("환산 단가입니다");
  });
});

describe("ST-46 분할 1단계", () => {
  const base = (sold: number) =>
    split({
      acquisitionLots: [lot("a", "2023-01-10", 100_000)],
      transferLots: [sale("t1", SALE, sold, 60_000)],
      capitalAdjustments: [bonus("2026-04-15")],
    });

  it("1단계에 자본조정 칸이 있고, 안내는 매도 시점 주식수 기준이다", () => {
    render(<Step1 form={base(2000)} onChange={() => {}} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("무상증자·무상감자 (자본조정)");
    expect(text).toContain("발생일에 남아 있던 매수 건 주식에만 반영합니다");
    expect(text).toContain("개별법 배정 수량과 매도 주식수는 그 매도 시점 주식수 기준");
    expect(text).not.toContain("배정 수량은 매수 당시(원주) 기준");
  });

  it.each([
    [2000, false],
    [2001, true],
  ])("증자 반영 보유 2,000주 — %s주 매도", (sold, over) => {
    render(<SplitLotsBlock form={base(sold)} onChange={() => {}} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("자본조정 반영 전");
    expect(text.includes("그 시점 보유 수량")).toBe(over);
    expect(text).not.toContain("FIFO 매칭 불가");
  });
});

describe("E2E E-2 시료 (stock-transfer-split-capital)", () => {
  it("비대주주 · 매도 사이 증자 — 취득 7,500만 · 산출세액 14,500,000 · ⑧ 통과", async () => {
    const f = split({
      isMajorShareholder: false,
      selfShareRatio: "",
      selfMarketCap: "",
      acquisitionLots: [lot("a", "2024-01-10", 100_000)],
      transferLots: [sale("t1", "2026-03-02", 500, 200_000), sale("t2", SALE, 500, 100_000)],
      capitalAdjustments: [bonus("2026-05-01")],
    });
    expect(validateAllSteps(f).filter((e) => e.severity === "error")).toEqual([]);
    const r = await post(buildStockTransferApiBody(f));
    expect(r.acquisitionPrice).toBe(75_000_000);
    expect(r.calculatedTax).toBe(14_500_000);
  });
});

describe("ST-41 합산 요약 카드", () => {
  it("혼합 종목은 통산 줄을 단기분·장기분으로 나눈다", async () => {
    // A: 장기 +1억 · 단기 +1억 / B: 단기 −1억
    const r = await aggregate(mixed(100_000, 100_000, 200_000), single(SHORT, 200_000, 100_000));
    render(<StockAggregateSummaryCard aggregate={r} names={["A", "B"]} />);
    expect(screen.getByText("단기분 동일그룹 -100,000,000원")).toBeTruthy();
    expect(screen.queryByText(/^장기분/)).toBeNull();
  });

  it("단기·장기 세율이 섞인 종목의 세율은 「혼합」", async () => {
    // 장기 +8,000만 · 단기 +8,000만 / 단기 −6,000만
    const r = await aggregate(mixed(100_000, 100_000, 180_000), single(SHORT, 180_000, 120_000));
    render(<StockAggregateSummaryCard aggregate={r} names={["A", "B"]} />);
    const cells = [...document.querySelectorAll("tbody tr")[0].querySelectorAll("td")].map((td) => td.textContent);
    expect(cells[4]).toBe("혼합");
    expect(cells[5]).toBe("21,250,000원");
  });
});

describe("신고서 — 혼합 종목", () => {
  const table = (r: StockTransferAggregateResult) => {
    const meta = { items: r.items, aggregated: r };
    const result = r.items[r.items.length - 1];
    return buildRows(result, deriveColumns(result, meta).columns, meta);
  };
  const row = (rows: RowDef[], prefix: string) => rows.find((x) => x.label.startsWith(prefix))!.values;
  const num = (v: unknown) => (typeof v === "number" ? v : 0);

  it("두 종목이 서로 주고받으면 18-1행은 순액이고 18 + 18-1 = 19", async () => {
    // A: 단기 +5,000만 · 장기 −3,000만 / B: 단기 −3,000만 · 장기 +5,000만
    const r = await aggregate(mixed(130_000, 50_000, 100_000), mixed(50_000, 130_000, 100_000));
    const rows = table(r);
    for (const key of ["total", "stock0", "stock1"]) {
      expect(num(row(rows, "18-1.")[key])).toBe(0);
      expect(num(row(rows, "18. ")[key]) + num(row(rows, "18-1.")[key])).toBe(num(row(rows, "19.")[key]));
    }
    expect(row(rows, "19.").stock0).toBe(20_000_000);
  });

  it("05·06·23-1행 — 혼합 표시", async () => {
    const r = await aggregate(mixed(100_000, 100_000, 180_000), single(SHORT, 180_000, 120_000));
    const rows = table(r);
    expect(row(rows, "05.").stock0).toMatch(/개월 \(최장\)$/);
    expect(row(rows, "06.").stock0).toBe("일부 해당");
    expect(row(rows, "06.").stock1).toBe("해당");
    expect(row(rows, "23-1.").stock0).toBe("단기분 30% 그룹 · 장기분 20~25% 그룹");
  });

  it("단건 06행", async () => {
    const r = await post(buildStockTransferApiBody(mixed(100_000, 100_000, 180_000)));
    const rows = buildRows(r, deriveColumns(r).columns);
    expect(row(rows, "06.").total).toBe("일부 해당 (단기·장기 혼합)");
  });
});
