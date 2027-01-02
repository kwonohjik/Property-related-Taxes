/**
 * 주식 양도세 리뷰 I — 매칭 행 기산일 · 혼합 세율 echo · 보유 수량 판정과 매칭 엔진의 일치 (ST-42·47·48·53 · d)
 * 설계서 docs/02-design/features/stock-review-medium-I.design.md §1.3·§3·§4·§7
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { allocateLots } from "@/lib/tax-engine/stock-transfer/lot-allocation";
import { createLotCapitalCursor } from "@/lib/tax-engine/stock-transfer/lot-capital-adjustments";
import { checkHeldShares } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { stockCarryoverFigures } from "@/lib/tax-engine/stock-transfer/stock-carryover-units";
import type { MatchedSubLot, StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { majorForm, post } from "./carryover-route-fixture";

type F = Partial<StockTransferFormData>;
const METHODS = ["specific", "fifo", "moving_avg"] as const;
const lot = (id: string, date: string, shares: number, price: number, o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(), id, acquisitionDate: date, shareCount: String(shares), perShareAcquisitionPrice: String(price), ...o,
});
const split = (acquisitionLots: AcquisitionLotForm[], sales: [string, string, number, number][], o: F = {}) =>
  majorForm({
    lotsMode: "split", costAllocationMethod: "fifo", acquisitionLots,
    transferLots: sales.map(([id, transferDate, n, p]) => ({ id, transferDate, shareCount: String(n), perShareTransferPrice: String(p) })),
    ...o,
  });
const run = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));
const day = (d: string | Date) => String(d).slice(0, 10);

describe("d) 이월과세 매수 건의 기산일은 매도 행마다 그 매도일로 정한다", () => {
  const gift = lot("g", "2025-02-10", 200, 60_000, {
    acquisitionCause: "carryover_gift", donorAcquisitionDate: "2015-03-02", donorAcquisitionPrice: "20000", donorRelation: "spouse",
  });
  const sold = (second: string, costAllocationMethod: (typeof METHODS)[number]) =>
    run(split([gift], [["t1", "2026-01-10", 100, 180_000], ["t2", second, 100, 180_000]], {
      isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "1000000", costAllocationMethod,
      specificMatchings: [{ transferLotId: "t1", acquisitionLotId: "g", shareCount: "100" }, { transferLotId: "t2", acquisitionLotId: "g", shareCount: "100" }],
    }));

  it.each(METHODS)("%s — 1년이 지난 둘째 매도는 수증일부터 센다, 세액 5,100,000은 그대로", async (method) => {
    const r = await sold("2026-04-20", method);
    expect(r.calculatedTax).toBe(5_100_000);
    const rows = r.lotMatchingDetail.matched as MatchedSubLot[];
    expect(rows.map((m) => [day(m.acquisitionDate), m.holdingDays])).toEqual([["2015-03-02", 3_967], ["2025-02-10", 434]]);
    expect(r.holdingPeriodMonths).toBe(130); // 2015-03-02 ~ 2026-01-10
  });
  it.each([["2026-02-10", "2015-03-02"], ["2026-02-11", "2025-02-10"]])("둘째 매도일 %s → 기산일 %s", async (second, start) => {
    expect(day((await sold(second, "fifo")).lotMatchingDetail.matched[1].acquisitionDate)).toBe(start);
  });
});

describe("검증 지적 — 한 증여 건이 1년 안팎의 매도에 걸치면 1년이 지난 매도분의 계산 기준을 밝힌다", () => {
  const gift = (id: string, date: string) => lot(id, date, 200, 60_000, {
    acquisitionCause: "carryover_gift", donorAcquisitionDate: "2015-03-02", donorAcquisitionPrice: "20000", donorRelation: "spouse",
  });
  const minor: F = { isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "1000000" };
  const LINE = (who: string) => `증여받은 날부터 1년이 지나 판 주식(${who})에는 이월과세를 적용하지 않고, 취득가액 계산에는 증여받은 날의 평가액을, 보유기간 계산에는 증여받은 날을 썼습니다.`;
  const applied = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("이월과세 적용 —"));

  it.each(["fifo", "moving_avg"] as const)("%s — 둘째 매도 100주", async (costAllocationMethod) => {
    const r = await run(split([gift("g", "2025-02-10")], [["t1", "2026-01-10", 100, 180_000], ["t2", "2026-04-20", 100, 180_000]], { ...minor, costAllocationMethod }));
    expect(r.calculatedTax).toBe(5_100_000);
    expect(r.carryoverDetail.afterOneYearSales).toEqual([{ lotIndex: 0, shares: 100 }]);
    expect(applied(r)).toHaveLength(1);
    expect(applied(r)[0]).toContain(LINE("매수 건 #1 100주"));
  });
  it("이동평균은 다른 매수 건과 섞인 평균단가다 — 평가액이 그 평균에 들어간다", async () => {
    // 1월 매도 단가 (40,000 + 20,000) ÷ 2, 4월 매도 단가 (40,000 + 60,000) ÷ 2
    const r = await run(split([lot("a", "2024-03-02", 200, 40_000), gift("g", "2025-02-10")], [["t1", "2026-01-10", 300, 180_000], ["t2", "2026-04-20", 100, 180_000]], { ...minor, costAllocationMethod: "moving_avg" }));
    expect(r.lotMatchingDetail.matched.map((m: { perShareBuyPrice: number }) => m.perShareBuyPrice)).toEqual([30_000, 30_000, 50_000]);
    expect(applied(r)[0]).toContain(LINE("매수 건 #2 100주"));
  });
  it("모두 1년 안에 팔았으면 적지 않는다", async () => {
    const r = await run(split([gift("g", "2025-02-10")], [["t1", "2026-01-10", 100, 180_000], ["t2", "2026-02-10", 100, 180_000]], minor));
    expect(r.carryoverDetail.outcome).toBe("applied");
    expect(r.carryoverDetail.afterOneYearSales).toBeUndefined();
    expect(applied(r)[0]).not.toContain("1년이 지나 판");
  });
  it("증여 건이 둘이면 걸친 건만 번호로 적는다", async () => {
    // 선입선출 — 1건째 200주는 1월에 100주·4월에 100주, 2건째 200주는 4월에 모두(1년 안)
    const r = await run(split([gift("g", "2025-02-10"), gift("h", "2025-06-10")], [["t1", "2026-01-10", 100, 180_000], ["t2", "2026-04-20", 300, 180_000]], minor));
    expect(r.carryoverDetail.units.map((u: { outcome: string }) => u.outcome)).toEqual(["applied", "applied"]);
    expect(r.carryoverDetail.afterOneYearSales).toEqual([{ lotIndex: 0, shares: 100 }]);
  });
});

describe("ST-47 — 보유기간은 실제로 판 매수 건을 따른다 (1단계 취득일과 무관)", () => {
  // 2024-01-10 · 2026-01-05 각 1,000주@100,000, 2026-04-20에 한쪽 1,000주만 @200,000
  it.each([
    ["a", "2024-01-10", 27, false, 19_500_000],
    ["a", "2026-01-05", 27, false, 19_500_000],
    ["b", "2024-01-10", 3, true, 29_250_000],
    ["b", "2026-01-05", 3, true, 29_250_000],
  ] as const)("매수 %s만 양도 · 1단계 취득일 %s", async (sold, acquisitionDate, months, short, tax) => {
    const r = await run(majorForm({
      acquisitionActualInputMode: "lots", costAllocationMethod: "specific", acquisitionDate, transferDate: "2026-04-20",
      shareCount: "1000", perShareTransferPrice: "200000",
      acquisitionLots: [lot("a", "2024-01-10", 1_000, 100_000), lot("b", "2026-01-05", 1_000, 100_000)],
      specificMatchings: [{ transferLotId: "x", acquisitionLotId: sold, shareCount: "1000" }],
    }));
    expect(r).toMatchObject({ holdingPeriodMonths: months, isShortTermHolding: short, calculatedTax: tax });
  });
});

describe("ST-48 — 단기·장기 세율이 섞인 종목은 세율구분별 과세표준을 싣는다", () => {
  const kospi = (lots: AcquisitionLotForm[], date: string, shares: number, price: number) =>
    split(lots, [["t", date, shares, price]], { marketType: "kospi" });
  const MIXED = kospi([lot("l", "2020-01-02", 5_000, 9_000), lot("s", "2026-01-02", 5_000, 10_000)], "2026-04-20", 10_000, 30_000);
  /** 장기 차손 종목 */
  const loss = (amount: number) =>
    majorForm({
      marketType: "kospi", acquisitionDate: "2020-01-02", transferDate: "2026-04-20", shareCount: "1000",
      perShareAcquisitionPrice: String(amount / 1_000 + 10_000), perShareTransferPrice: "10000",
    });
  const aggregate = async (forms: StockTransferFormData[]) =>
    (await post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" })).items[0];

  it("단건 — 97,500,000 × 30% + 105,000,000 × 20% = 50,250,000", async () => {
    const r = await run(MIXED);
    expect(r).toMatchObject({ transferIncome: 205_000_000, appliedRate: 0, calculatedTax: 50_250_000 });
    expect(r.mixedRateDetail).toEqual({
      short: { taxBase: 97_500_000, rate: 0.3, tax: 29_250_000 },
      long: { taxBase: 105_000_000, rate: 0.2, progressiveDeduction: 0, tax: 21_000_000 },
    });
    expect(r.warnings).toContain("1년 미만 보유분(30%)과 1년 이상 보유분의 세율이 달라 나눠 계산했습니다 — 로트별 매칭 상세 참조");
    expect(JSON.stringify(r.warnings)).not.toContain("lotMatchingDetail");
  });
  it("장기분이 3억원을 넘으면 누진공제를 함께 싣는다 — 139,250,000", async () => {
    const r = await run(kospi([lot("l", "2020-01-02", 10_000, 10_000), lot("s", "2026-01-02", 2_000, 10_000)], "2026-04-20", 12_000, 60_000));
    expect(r.calculatedTax).toBe(139_250_000);
    expect(r.mixedRateDetail.long).toEqual({ taxBase: 500_000_000, rate: 0.25, progressiveDeduction: 15_000_000, tax: 110_000_000 });
  });
  it.each([
    // 2018.1.1. 이후 장기분은 누진(3억 이하 20%), 그 전은 20% 단일세율
    ["2018-02-20", "2015-01-02", "2017-06-02"],
    ["2017-02-20", "2015-01-02", "2016-06-02"],
  ])("양도일 %s — 47,500,000 × 30% + 50,000,000 × 20% = 24,250,000", async (date, long, short) => {
    const r = await run(kospi([lot("l", long, 1_000, 10_000), lot("s", short, 1_000, 10_000)], date, 2_000, 60_000));
    expect(r.calculatedTax).toBe(24_250_000);
    expect(r.mixedRateDetail).toMatchObject({ short: { taxBase: 47_500_000, rate: 0.3 }, long: { taxBase: 50_000_000, rate: 0.2, progressiveDeduction: 0 } });
  });
  it("다종목 — 통산 뒤 과세표준으로 바꿔 싣는다 (장기 차손 40,000,000 → 42,250,000)", async () => {
    const r = await aggregate([MIXED, loss(40_000_000)]);
    expect(r.calculatedTax).toBe(42_250_000);
    expect(r.mixedRateDetail).toMatchObject({ short: { taxBase: 97_500_000 }, long: { taxBase: 65_000_000, tax: 13_000_000 } });
  });
  it("다종목 — 통산으로 장기분이 사라지면 단독 계산의 값을 남기지 않는다 (차손 150,000,000 → 15,750,000)", async () => {
    const r = await aggregate([MIXED, loss(150_000_000)]);
    expect(r).toMatchObject({ calculatedTax: 15_750_000, appliedRate: 0.3 });
    expect(r.mixedRateDetail).toBeUndefined();
  });
  const NOTE = "1년 미만 보유분(30%)과 1년 이상 보유분의 세율이 달라 나눠 계산했습니다 — 로트별 매칭 상세 참조";
  const notes = (r: { warnings: string[] }) => r.warnings.filter((w) => w === NOTE).length;
  it.each([
    ["혼합이 남음", 40_000_000, 42_250_000, 1],
    ["장기분이 사라짐", 150_000_000, 15_750_000, 0],
    ["과세표준 0", 890_000_000, 0, 0],
  ])("다종목 — 「나눠 계산했습니다」 안내는 통산 뒤 결과를 따른다: %s", async (_l, amount, tax, count) => {
    const r = await aggregate([MIXED, loss(amount)]);
    expect(r.calculatedTax).toBe(tax);
    expect([notes(r), r.mixedRateDetail !== undefined]).toEqual([count, count === 1]);
  });
  it("다종목 — 단독으로는 공제로 단기분이 사라지던 종목이 통산 뒤 혼합이 되면 안내를 넣는다", async () => {
    // 단기 2,000,000 · 장기 10,000,000 — 기본공제 2,500,000을 앞서 판 종목이 쓰면 단기분이 남는다
    const small = kospi([lot("l", "2020-01-02", 1_000, 50_000), lot("s", "2026-01-02", 1_000, 58_000)], "2026-04-20", 2_000, 60_000);
    const earlier = majorForm({
      marketType: "kospi", acquisitionDate: "2020-01-02", transferDate: "2026-02-20", shareCount: "1000",
      perShareAcquisitionPrice: "10000", perShareTransferPrice: "20000",
    });
    const alone = await run(small);
    expect([notes(alone), alone.mixedRateDetail]).toEqual([0, undefined]);
    const r = await aggregate([small, earlier]);
    expect(r.calculatedTax).toBe(2_600_000); // 2,000,000 × 30% + 10,000,000 × 20%
    expect(notes(r)).toBe(1);
  });
  it("이월과세 비교표의 건별 세율은 그 행이 속한 세율구분을 쓴다", async () => {
    // 장기 이월과세 건 차익 500,000,000 → 과세표준도 25% 구간. 행 차익 구간이 아니라 mixedRateDetail을 읽는다
    const r = await run(MIXED);
    const rows = r.lotMatchingDetail.matched.map((m: MatchedSubLot, i: number) => ({ ...m, carryoverLotIndex: i, appliedRate: 0.25 }));
    const figures = stockCarryoverFigures({ ...r, lotMatchingDetail: { ...r.lotMatchingDetail, matched: rows } });
    expect([figures.ofLot(0).rates, figures.ofLot(1).rates]).toEqual([[0.2], [0.3]]);
  });
});

describe("ST-53 — 감자 뒤 0주 경고는 매수 건을 번호로 부른다", () => {
  it("9주에 감자 0.95", () => {
    const lots = [{ id: "내부-id", acquisitionDate: new Date("2021-03-02"), shareCount: 9, perShareAcquisitionPrice: 10_000, acquisitionCause: "purchase" as const, remaining: 9 }];
    const cursor = createLotCapitalCursor([{ type: "reduction_proportional", eventDate: new Date("2023-01-02"), ratio: 0.95 }]);
    cursor.advance(lots, new Date("2026-04-20"));
    expect(cursor.result().warnings).toEqual(["매수 #1 자본조정 후 주식수 0주 — 비율을 확인하세요."]);
  });
});

describe("보유 수량 판정 = 매칭 엔진이 매도 수량을 모두 매칭함", () => {
  it("무작위 1,500건에서 어긋나지 않는다", () => {
    let seed = 20270102;
    const int = (n: number) => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff, Math.floor((seed / 0x80000000) * n));
    const date = () => new Date(Date.UTC(2026, 0, 1 + int(12))); // 좁은 범위라 같은 날이 자주 겹친다
    const range = (n: number) => Array.from({ length: n }, (_, i) => i);
    let passed = 0;
    for (const _ of range(1_500)) {
      const method = METHODS[int(3)];
      const lots = range(1 + int(3)).map((i) => ({ id: `a${i}`, acquisitionDate: date(), shareCount: 1 + int(40), perShareAcquisitionPrice: 100, acquisitionCause: "purchase" as const }));
      const sales = range(1 + int(3)).map((i) => ({ id: `t${i}`, transferDate: date(), shareCount: 2 + int(20), perShareTransferPrice: 200 }));
      const adjustments: NonNullable<StockTransferInput["capitalAdjustments"]> = range(int(3)).map(() => ({
        type: int(2) ? "bonus_capital_reserve" : "reduction_proportional", eventDate: date(), ratio: [0.1, 0.33, 0.5][int(3)],
      }));
      const pick = () => `a${int(lots.length)}`;
      const specific = sales.flatMap((s) => {
        const first = 1 + int(s.shareCount - 1);
        return [first, s.shareCount - first].map((shareCount) => ({ transferLotId: s.id, acquisitionLotId: pick(), shareCount }));
      });
      const held = checkHeldShares(lots, adjustments, sales.map((s) => ({
        ...s, allocations: method === "specific" ? specific.filter((m) => m.transferLotId === s.id) : undefined,
      })));
      const ok = held.shortfalls.length + held.overAllocations.length + held.invalidAllocations.length === 0;
      const { matched } = allocateLots(lots, sales, method, true, false, specific, undefined, createLotCapitalCursor(adjustments));
      const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
      expect(ok).toBe(sum(matched.map((m) => m.saleShares)) === sum(sales.map((s) => s.shareCount)));
      if (ok) passed += 1;
    }
    expect(passed).toBeGreaterThan(200); // 통과·거부가 모두 충분히 나온다
    expect(passed).toBeLessThan(1_300);
  });
});
