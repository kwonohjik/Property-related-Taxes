/**
 * anchor ST-40 + ST-46 — 자본조정(증자·감자)은 발생일에 남아 있는 주식에만 반영한다
 *
 * 설계: docs/02-design/features/stock-review-high-B.engine.design.md §3 (40-a~l)
 * 종전: 매도 뒤에 발생한 증자·감자까지 매수 건 전체를 먼저 환산해, 이미 판 주식의 취득가액이 바뀌었다.
 *
 * 손계산 (비상장 비중소 대주주, 장기 20%, 기본공제 250만)
 *   40-a 선입선출  : 500×50,000 + 1,000×25,000 = 5,000만 → (1.1억−5,000만−250만)×20% = 11,500,000
 *   40-b 이동평균  : 500×60,000 + 1,000×30,000 = 6,000만 → 9,500,000
 *   40-c 개별법 b  : 500×70,000 + 1,000×35,000 = 7,000만 → 7,500,000
 *   40-d           : 500×100,000 + 500×50,000 = 7,500만 → (1.5억−7,500만−250만)×20% = 14,500,000
 *   40-f           : 6,000만 + 800×33,333 = 86,666,400 → 74,833,600×20% = 14,966,720
 *   40-g           : 5,000만 + 500×100,000 = 1억 → (1.25억−1억−250만)×20% = 4,500,000
 *   40-i           : 500×30,000 + 500×15,000 = 2,250만 → (8,000만−2,250만−250만)×20% = 11,000,000
 *   40-j           : 증여자 자본적지출 100만 + 50만 → (5,500만−150만)×20% = 10,700,000
 *   40-l           : 1,000주 1억 → 2,000주 → (1.2억−1억−250만)×20% = 3,500,000
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { previewSplitAllocation } from "@/lib/calc/stock-split-preview";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "./carryover-route-fixture";

type Adj = StockTransferFormData["capitalAdjustments"][number];
type Method = "fifo" | "moving_avg" | "specific";

const lot = (id: string, acquisitionDate: string, shares: number, price: number, o: Partial<AcquisitionLotForm> = {}) => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate,
  shareCount: String(shares),
  perShareAcquisitionPrice: String(price),
  ...o,
});
const sale = (id: string, transferDate: string, shares: number, price: number) => ({
  id,
  transferDate,
  shareCount: String(shares),
  perShareTransferPrice: String(price),
});
const bonus = (eventDate: string, ratio: string): Adj => ({ type: "bonus_capital_reserve", eventDate, ratio, notes: "" });
const reduction = (eventDate: string, ratio: string): Adj => ({ type: "reduction_proportional", eventDate, ratio, notes: "" });

const split = (
  acquisitionLots: AcquisitionLotForm[],
  transferLots: ReturnType<typeof sale>[],
  capitalAdjustments: Adj[],
  o: Partial<StockTransferFormData> = {},
) =>
  majorForm({
    lotsMode: "split",
    costAllocationMethod: "fifo" as Method,
    acquisitionLots,
    transferLots,
    capitalAdjustments,
    ...o,
  });

const tax = async (form: StockTransferFormData) => (await post(buildStockTransferApiBody(form))).calculatedTax;
const fe8Errors = (form: StockTransferFormData) => validateAllSteps(form).filter((e) => e.severity === "error");
/** ⑫를 거치지 않는 엔진 직접 호출 */
const engine = (form: StockTransferFormData) =>
  calculateStockTransferTax(buildEngineInput(coerceDates(buildStockTransferApiBody(form), [...STOCK_DATE_FIELDS])));

// ── 시료 T ──
const T_LOTS = [lot("a", "2023-01-10", 1000, 50000), lot("b", "2023-06-10", 1000, 70000)];
const T_SALES = [sale("t1", "2026-03-02", 500, 100000), sale("t2", "2026-06-01", 1000, 60000)];
const T_BONUS = [bonus("2026-04-15", "1.0")];
const T = split(T_LOTS, T_SALES, T_BONUS);
const T_SPECIFIC = split(T_LOTS, T_SALES, T_BONUS, {
  costAllocationMethod: "specific",
  specificMatchings: [
    { transferLotId: "t1", acquisitionLotId: "b", shareCount: "500" },
    { transferLotId: "t2", acquisitionLotId: "b", shareCount: "1000" },
  ],
});

const CARRY = {
  acquisitionCause: "carryover_gift" as const,
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse" as const,
  donorAcquisitionPrice: "30000",
};
const carryForm = (o: Partial<AcquisitionLotForm> = {}) =>
  split(
    [lot("g", "2025-06-01", 1000, 80000, { ...CARRY, ...o })],
    [sale("t1", "2025-09-01", 500, 100000), sale("t2", "2025-12-01", 500, 60000)],
    [bonus("2025-10-01", "1.0")],
    { priorYearEndDate: "2024-12-31", filingDate: "2026-02-28" },
  );

describe("40-a~d — 매도 사이의 증자", () => {
  it("40-a 선입선출", async () => {
    expect(fe8Errors(T)).toEqual([]);
    expect(await tax(T)).toBe(11_500_000);
  });
  it("40-b 이동평균", async () => {
    expect(await tax({ ...T, costAllocationMethod: "moving_avg" })).toBe(9_500_000);
  });
  it("40-c 개별법 — 배정 수량은 매도 시점 주식수", async () => {
    expect(fe8Errors(T_SPECIFIC)).toEqual([]);
    expect(await tax(T_SPECIFIC)).toBe(7_500_000);
  });
  it("40-c' 개별법 배정 입력 순서가 뒤집혀도 같다", async () => {
    const reversed = { ...T_SPECIFIC, specificMatchings: [...T_SPECIFIC.specificMatchings].reverse() };
    expect(await tax(reversed)).toBe(7_500_000);
    const r = await post(buildStockTransferApiBody(reversed));
    // matched 출력은 입력(배정) 순서를 따른다
    expect(r.lotMatchingDetail.matched.map((m: { saleShares: number }) => m.saleShares)).toEqual([1000, 500]);
  });
  it("40-d 절반 매도 → 증자 → 절반 매도", async () => {
    const f = split(
      [lot("a", "2024-01-10", 1000, 100000)],
      [sale("t1", "2026-03-02", 500, 200000), sale("t2", "2026-06-01", 500, 100000)],
      [bonus("2026-05-01", "1.0")],
    );
    expect(fe8Errors(f)).toEqual([]);
    expect(await tax(f)).toBe(14_500_000);
  });
});

describe("40-f~h — 리뷰 재현", () => {
  const lots = [lot("a", "2024-02-01", 2000, 50000)];
  const sales = [sale("t1", "2026-02-10", 1200, 90000), sale("t2", "2026-06-10", 800, 70000)];

  it.each(["fifo", "moving_avg"] as const)("40-f %s — 증자 0.5", async (m) => {
    expect(await tax(split(lots, sales, [bonus("2026-04-15", "0.5")], { costAllocationMethod: m }))).toBe(14_966_720);
  });
  it.each(["fifo", "moving_avg"] as const)("40-g %s — 감자 0.5", async (m) => {
    const f = split(
      lots,
      [sale("t1", "2026-02-10", 1000, 90000), sale("t2", "2026-06-10", 500, 70000)],
      [reduction("2026-04-15", "0.5")],
      { costAllocationMethod: m },
    );
    expect(fe8Errors(f)).toEqual([]);
    expect(await tax(f)).toBe(4_500_000);
  });
  it("40-h 전량 매도 뒤 증자 — 엔진은 반영하지 않고 알린다", () => {
    const r = engine(split(lots, [sale("t1", "2026-02-10", 2000, 90000)], [bonus("2026-04-15", "0.5")]));
    expect(r.calculatedTax).toBe(15_500_000);
    expect(r.warnings.join("\n")).toContain("마지막 매도일 뒤");
  });
});

describe("40-e — 마지막 매도 뒤 발생은 ⑧·⑫가 같이 막는다", () => {
  const f = split([lot("a", "2024-01-10", 1000, 100000)], [sale("t1", "2026-03-02", 1000, 200000)], [bonus("2026-05-01", "1.0")]);
  const lotsOnly = majorForm({
    transferDate: "2026-03-02",
    shareCount: "1000",
    perShareTransferPrice: "200000",
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    acquisitionLots: [lot("a", "2024-01-10", 1000, 100000)],
    capitalAdjustments: [bonus("2026-05-01", "1.0")],
  });

  it("분할", async () => {
    expect(fe8Errors(f).map((e) => e.field)).toContain("capitalAdjustments[0].eventDate");
    await expect(tax(f)).rejects.toThrow(/route 400[\s\S]*capitalAdjustments/);
    expect(engine(f).calculatedTax).toBe(19_500_000);
  });
  it("일자별 다건", async () => {
    expect(fe8Errors(lotsOnly).map((e) => e.field)).toContain("capitalAdjustments[0].eventDate");
    await expect(tax(lotsOnly)).rejects.toThrow(/route 400[\s\S]*capitalAdjustments/);
    expect(engine(lotsOnly).calculatedTax).toBe(19_500_000);
  });
  it("발생일 = 마지막 매도일은 통과하고 먼저 반영한다", async () => {
    const same = split([lot("a", "2024-01-10", 1000, 100000)], [sale("t1", "2026-03-02", 2000, 60000)], [bonus("2026-03-02", "1.0")]);
    expect(fe8Errors(same)).toEqual([]);
    expect(await tax(same)).toBe(3_500_000);
  });
});

describe("40-i·j — 이월과세 매수 건", () => {
  it("40-i 잔여분의 증여자 단가도 환산한다", async () => {
    const f = carryForm();
    expect(fe8Errors(f)).toEqual([]);
    expect(await tax(f)).toBe(11_000_000);
  });
  it("40-j 증여자 자본적지출은 잔여분에 남은 총액으로 나눈다", async () => {
    const r = await post(buildStockTransferApiBody(carryForm({ donorCapitalExpenditure: "2000000" })));
    expect(r.calculatedTax).toBe(10_700_000);
    expect(r.lotMatchingDetail.carryoverDonorCapex).toBe(1_500_000);
  });
});

describe("40-k — 발생이 모두 첫 매도 전이면 종전과 같다", () => {
  it.each(["fifo", "moving_avg"] as const)("%s", async (m) => {
    // 전 매수 건 2배 → 취득가액 500×25,000 + 1,000×25,000 = 3,750만 → 7,000만 × 20%
    const f = split(T_LOTS, T_SALES, [bonus("2025-01-02", "1.0")], { costAllocationMethod: m });
    expect(await tax(f)).toBe(m === "fifo" ? 14_000_000 : 12_500_000);
  });
});

describe("40-n — 이동평균: 선입선출로 다 소진한 매수 건도 풀 단가는 환산한다", () => {
  it("원가가 보존된다(6,000만 + 6,000만)", async () => {
    const f = split(
      T_LOTS,
      [sale("t1", "2026-03-02", 1000, 100000), sale("t2", "2026-06-01", 2000, 60000)],
      T_BONUS,
      { costAllocationMethod: "moving_avg" },
    );
    const r = await post(buildStockTransferApiBody(f));
    expect(r.lotMatchingDetail.totalAcquisitionPrice).toBe(120_000_000);
    expect(r.calculatedTax).toBe(19_500_000); // (2.2억 − 1.2억 − 250만) × 20%
  });
});

describe("40-l — 증자분까지 파는 정상 입력 (ST-46)", () => {
  const f = split([lot("a", "2023-01-10", 1000, 100000)], [sale("t1", "2026-06-01", 2000, 60000)], T_BONUS);

  it("⑧ 통과 · 3,500,000", async () => {
    expect(fe8Errors(f)).toEqual([]);
    expect(await tax(f)).toBe(3_500_000);
  });
  it("반영 뒤 보유 수량을 넘으면 ⑧이 막는다", () => {
    const over = { ...f, transferLots: [sale("t1", "2026-06-01", 2001, 60000)] };
    expect(fe8Errors(over).map((e) => e.message).join("\n")).toContain("보유 수량");
  });
  it("증자 전 매도분이 증자분을 쓸 수는 없다", () => {
    const over = { ...f, transferLots: [sale("t1", "2026-03-02", 1500, 60000), sale("t2", "2026-06-01", 500, 60000)] };
    expect(fe8Errors(over).map((e) => e.message).join("\n")).toContain("보유 수량");
  });
  it("개별법 — 그 매도 시점 보유를 넘는 배정은 C-20b", () => {
    const over = {
      ...T_SPECIFIC,
      transferLots: [T_SALES[0], sale("t2", "2026-06-01", 1200, 60000)],
      specificMatchings: [
        { transferLotId: "t1", acquisitionLotId: "b", shareCount: "500" },
        { transferLotId: "t2", acquisitionLotId: "b", shareCount: "1200" }, // b 잔여 500 → 증자 후 1,000
      ],
    };
    expect(fe8Errors(over).map((e) => e.message).join("\n")).toContain("C-20b");
  });
  it("자본조정이 없으면 종전 문구 그대로", () => {
    const plain = { ...f, capitalAdjustments: [] };
    expect(fe8Errors(plain).map((e) => e.message)).toContain("총 매도 수량(2000)이 총 매수 수량(1000)을 초과합니다");
  });
});

describe("echo·미리보기", () => {
  it("(매수 건 × 발생) 1행 — 발생일 잔여 기준", async () => {
    const r = await post(buildStockTransferApiBody(T));
    expect(r.lotCapitalAdjustmentsDetail).toMatchObject([
      { lotId: "a", eventDate: "2026-04-15", beforeShares: 500, afterShares: 1000, baseTotalCost: 25_000_000, adjustedPerShareCost: 25_000 },
      { lotId: "b", eventDate: "2026-04-15", beforeShares: 1000, afterShares: 2000, baseTotalCost: 70_000_000, adjustedPerShareCost: 35_000 },
    ]);
  });
  it("미리보기 = 엔진", () => {
    expect(previewSplitAllocation(T)?.totalAcquisitionPrice).toBe(50_000_000);
    expect(previewSplitAllocation({ ...T, costAllocationMethod: "moving_avg" })?.totalAcquisitionPrice).toBe(60_000_000);
    expect(previewSplitAllocation(T_SPECIFIC)?.totalAcquisitionPrice).toBe(70_000_000);
  });
});

describe("이동평균 총원가 보존 — 1주 미만이 생기는 비율", () => {
  const run = (method: Method, shares: number, price: number, sold: number, adj: Adj[], rest: number) =>
    engine(
      split(
        [lot("a", "2023-01-10", shares, price)],
        [sale("t1", "2026-02-10", sold, 2_000_000), sale("t2", "2026-06-10", rest, 2_000_000)],
        adj,
        { costAllocationMethod: method },
      ),
    );

  it("101주 @1,000,000 → 50주 매도 → 증자 0.5(51 → 76주) → 76주 매도: 50,000,000 + 76 × 671,052 = 100,999,952", () => {
    for (const m of ["fifo", "moving_avg"] as const) {
      const r = run(m, 101, 1_000_000, 50, [bonus("2026-04-15", "0.5")], 76);
      expect(r.acquisitionPrice).toBe(100_999_952);
      expect(r.calculatedTax).toBe(29_700_000); // (252,000,000 − 100,999,952 − 2,500,000) × 20%
    }
  });

  it("매수 건이 하나면 이동평균 = 선입선출", () => {
    const cases: [number, number, number, Adj[], number][] = [
      [999, 300_000, 500, [bonus("2026-04-15", "0.33")], 499 + 164],
      [1_001, 100_000, 334, [bonus("2026-04-15", "0.07")], 667 + 46],
      [1_001, 100_000, 334, [reduction("2026-04-15", "0.3")], 400],
      [101, 1_000_000, 50, [bonus("2026-03-15", "0.5"), bonus("2026-04-15", "0.5")], 76 + 38],
    ];
    for (const c of cases) {
      expect(run("moving_avg", ...c).acquisitionPrice).toBe(run("fifo", ...c).acquisitionPrice);
    }
  });
});
