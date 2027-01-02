/**
 * 단기(30%)·장기(누진) 매수 건이 섞인 대주주 종목 — 종목 공통 필요경비는 양도가액 비율로 행에 나눈다 (결정 Q-25)
 *
 * 설계서: docs/02-design/features/stock-mixed-holding-expense.design.md §10
 * 공통: 코스닥 대주주 · 중소기업 외 · 양도 2026-04-20(50,000) · 건마다 1,000주 · 선입선출 · 기본공제 2,500,000(같은 날은 단기분부터)
 *   장기 = 2024-01-02 매수, 단기 = 2025-09-01 매수. 괄호 안 「종전」은 차익 비율로 나누던 때의 세액이다.
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { withLotDeducted } from "@/lib/tax-engine/stock-transfer/stock-carryover-gift-tax-cap";
import type { AcquisitionLot, CarryoverGiftTaxCap, MatchedSubLot, StockTransferInput, StockTransferResult, TransferLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { D, stock } from "./carryover-97-2-fixtures";
import { ratio } from "./fb-97-2-4-stock-fixtures";
import { passingBlockShareholderGate } from "./_block-shareholder-fixture";

const buy = (date: string, price: number, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D(date),
  shareCount: 1_000,
  perShareAcquisitionPrice: price,
  acquisitionCause: "purchase",
  ...o,
});
const long = (price: number, o: Partial<AcquisitionLot> = {}) => buy("2024-01-02", price, o);
const short = (price: number, o: Partial<AcquisitionLot> = {}) => buy("2025-09-01", price, o);
/** 2025-08-04 증여(평가 60,000) · 증여자 취득 2015-03-02라 장기 · 증여세 8,000,000 ÷ 과세가액 60,000,000 */
const gift = (donor: number, o: Partial<AcquisitionLot> = {}) =>
  buy("2025-08-04", 60_000, {
    acquisitionCause: "carryover_gift",
    donorAcquisitionDate: D("2015-03-02"),
    donorAcquisitionPrice: donor,
    donorRelation: "spouse",
    donorDeceased: false,
    donorGiftTaxAmount: 8_000_000,
    donorGiftTaxableValue: 60_000_000,
    ...o,
  });
const sale = (date: string, shareCount: number, price = 50_000, o: Partial<TransferLot> = {}): TransferLot => ({
  transferDate: D(date),
  shareCount,
  perShareTransferPrice: price,
  ...o,
});
type O = Partial<StockTransferInput>;
const item = (acquisitionLots: AcquisitionLot[], actualExpenses = 0, o: O = {}): StockTransferInput => {
  const transferLots = o.transferLots ?? [sale("2026-04-20", acquisitionLots.reduce((s, l) => s + l.shareCount, 0))];
  return stock({
    priorYearEndDate: D("2025-12-31"),
    acquisitionDate: acquisitionLots[0].acquisitionDate,
    transferDate: transferLots[0].transferDate,
    perShareTransferPrice: transferLots[0].perShareTransferPrice,
    shareCount: transferLots.reduce((s, t) => s + t.shareCount, 0),
    costAllocationMethod: "fifo",
    actualExpenses,
    acquisitionLots,
    ...o,
    transferLots,
  });
};
const one = (lots: AcquisitionLot[], expense = 0, o: O = {}) => calculateStockTransferTax(item(lots, expense, o));
const aggregate = (items: StockTransferInput[]) => calculateStockTransferTaxAggregate(items);
const many = (items: StockTransferInput[]) => aggregate(items).totalFinalTax;
/** 금액을 비율(양도가액)로 나눈다 — 누적 내림 */
const shares = (total: number, weights: number[]) => {
  const all = weights.reduce((s, w) => s + w, 0);
  let sum = 0;
  return weights.map((w) => {
    const before = Math.floor((total * sum) / all);
    sum += w;
    return Math.floor((total * sum) / all) - before;
  });
};
/** 매수 건마다 종목을 나눈 신고 — 같은 날 같은 단가로 팔았으므로 주식수가 곧 양도가액 비율이다 */
const split = (lots: AcquisitionLot[], expense: number, o: O = {}) => {
  const part = shares(expense, lots.map((l) => l.shareCount));
  return many(lots.map((l, i) => item([l], part[i], o)));
};
/** 매수 건 하나를 매도 한 번에 대응시킨 개별법 한 종목과, 그것을 나눈 종목들 */
const paired = (rows: { lot: AcquisitionLot; date: string; price?: number }[], expense: number) => {
  const price = (r: { price?: number }) => r.price ?? 50_000;
  const lots = rows.map((r, i) => ({ ...r.lot, id: `a${i}` }));
  const o: O = {
    costAllocationMethod: "specific",
    transferLots: rows.map((r, i) => sale(r.date, r.lot.shareCount, price(r), { id: `t${i}` })),
    specificMatchings: rows.map((r, i) => ({ transferLotId: `t${i}`, acquisitionLotId: `a${i}`, shareCount: r.lot.shareCount })),
  };
  const part = shares(expense, rows.map((r) => r.lot.shareCount * price(r)));
  return {
    whole: one(lots, expense, o),
    parts: many(rows.map((r, i) => item([r.lot], part[i], { transferLots: [sale(r.date, r.lot.shareCount, price(r))] }))),
  };
};
const rowShares = (r: StockTransferResult) => r.lotMatchingDetail!.matched.map((m) => m.commonExpense);

const U2 = () => [long(30_000), short(20_000)];
const E = 4_000_000;

describe("한 종목 = 매수 건마다 나눈 종목", () => {
  const big = { shareCount: 20_000 };
  const cases: [string, () => AcquisitionLot[], number, number][] = [
    // (30,000,000 − 175,000 − 2,500,000) × 30% + (20,000,000 − 175,000) × 20%
    ["U1 경비 350,000 (종전 12,159,000)", U2, 350_000, 12_162_500],
    // 25,500,000 × 30% + 18,000,000 × 20%
    ["U2 경비 4,000,000 (종전 11,210,000)", U2, E, 11_250_000],
    // 25,500,000 × 30% + 3,000,000 × 20%
    ["U3 장기 45,000 (종전 8,107,140)", () => [long(45_000), short(20_000)], E, 8_250_000],
    // 500,000 × 30% + 28,000,000 × 20%
    ["U4 단기 45,000 (종전 5,892,850)", () => [long(20_000), short(45_000)], E, 5_750_000],
    // 577,500,000 × 30% + (380,000,000 × 25% − 15,000,000)
    ["U5 누진 3억 구간 (종전 253,050,000)", () => [long(30_000, big), short(20_000, big)], 40_000_000, 253_250_000],
    // 증여 건 5,000,000 − 2,000,000 = 한도 3,000,000 → 장기 0. 25,500,000 × 30%
    ["U6 증여자 45,000 (종전 7,475,000)", () => [gift(45_000), short(20_000)], E, 7_650_000],
    // 25,500,000 × 30% + (20,000,000 − 2,000,000 − 8,000,000) × 20%
    ["U7 증여자 30,000 (종전 9,564,280)", () => [gift(30_000), short(20_000)], E, 9_650_000],
    // 장기 1,000,000 − 2,000,000 = 차손 1,000,000 → (28,000,000 − 1,000,000 − 2,500,000) × 30%
    ["U8 경비가 장기 차익보다 크다 (종전 7,262,900)", () => [long(49_000), short(20_000)], E, 7_350_000],
    // 단기 차손 1,000,000 → (28,000,000 − 1,000,000 − 2,500,000) × 20%
    ["U9 경비가 단기 차익보다 크다 (불변)", () => [long(20_000), short(49_000)], E, 4_900_000],
    // (28,000,000 − 7,000,000 − 2,500,000) × 30%
    ["U10 처음부터 장기 차손 (불변)", () => [long(55_000), short(20_000)], E, 5_550_000],
  ];
  it.each(cases)("%s", (_, lots, expense, tax) => {
    expect(one(lots(), expense).finalTax).toBe(tax);
    expect(split(lots(), expense)).toBe(tax);
  });

  it("U11 매도일별 기본공제도 공통 몫까지 뺀 순차익으로 잡는다 (종전 13,843,540)", () => {
    // 첫날 장기 2,000,000 − 1,333,333 = 666,667 공제, 나머지 1,833,333은 단기에서. 26,833,334 × 30% + 28,666,666 × 20%
    const { whole, parts } = paired([{ lot: long(48_000), date: "2026-03-05" }, { lot: short(20_000), date: "2026-04-20" }, { lot: long(20_000), date: "2026-06-20" }], E);
    expect(rowShares(whole)).toEqual([1_333_333, 1_333_333, 1_333_334]);
    expect(whole.finalTax).toBe(13_783_330);
    expect(Math.abs(whole.finalTax - parts)).toBeLessThanOrEqual(20);
  });

  it("U12 매도 단가가 다르면 주식수가 아니라 양도가액 비율이다 (종전 18,357,140)", () => {
    // (10,000,000 − 1,333,333 − 2,500,000) × 20% + (60,000,000 − 2,666,667) × 30%
    const { whole, parts } = paired([{ lot: long(30_000), date: "2026-03-05", price: 40_000 }, { lot: short(20_000), date: "2026-06-20", price: 80_000 }], E);
    expect(rowShares(whole)).toEqual([1_333_333, 2_666_667]);
    expect(whole.finalTax).toBe(18_433_330);
    expect(parts).toBe(18_433_320);
  });

  it("U18 무상증자 100% — U2와 같다 (종전 11,210,000)", () => {
    const r = one(U2(), E, {
      transferLots: [sale("2026-04-20", 4_000, 25_000)],
      capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2025-12-01"), ratio: 1 }],
    });
    expect(r.finalTax).toBe(11_250_000);
  });

  it("U19 가업상속 매수 건 (종전 12,231,810)", () => {
    // 의제 취득가액 25,000. 25,500,000 × 30% + (25,000,000 − 2,000,000) × 20%
    const inherited = buy("2024-03-01", 40_000, {
      acquisitionCause: "inheritance",
      familyBusinessInheritance: { decedentAcquisitionPricePerShare: 10_000, fbRateBasis: ratio(1, 2) },
    });
    expect(one([inherited, short(20_000)], E, { marketType: "unlisted" }).finalTax).toBe(12_250_000);
  });

  it("U20 한 증여 건이 두 군에 걸치면 증여세는 공통 몫까지 뺀 여유 안에서 나눈다 (종전 10,450,860)", () => {
    // 행 여유 2,500,000 − 869,565 · 7,500,000 − 1,043,478 → 증여 두 행의 순차익 0. (40,000,000 − 2,086,957 − 2,500,000) × 30%
    const sold = gift(45_000, { donorAcquisitionDate: D("2025-06-01"), donorGiftTaxAmount: 15_000_000 });
    const half = { ...sold, shareCount: 500, donorGiftTaxAmount: 7_500_000, donorGiftTaxableValue: 30_000_000 };
    const [first, second] = [sale("2026-03-05", 500, 50_000), sale("2026-06-20", 1_500, 60_000)];
    const r = one([sold, short(20_000)], E, { transferLots: [first, second] });
    expect(rowShares(r)).toEqual([869_565, 1_043_478, 2_086_957]);
    expect(r.lotMatchingDetail!.matched.map((m) => m.carryoverExpense?.deducted)).toEqual([1_630_435, 6_456_522, undefined]);
    expect(r.finalTax).toBe(10_623_910);
    const items = [
      item([half], 869_565, { transferLots: [first] }),
      item([half], 1_043_478, { transferLots: [{ ...second, shareCount: 500 }] }),
      item([short(20_000)], 2_086_957, { transferLots: [{ ...second, shareCount: 1_000 }] }),
    ];
    expect(many(items)).toBe(10_623_910);
  });

  it("U24 끝수는 뒤 행이 흡수하고 몫의 합은 총액이다 (종전 19,476,660)", () => {
    // (30,000,000 + 25,000,000 − 666,668 − 2,500,000) × 30% + (20,000,000 − 333,333) × 20%
    const lots = [long(30_000), short(20_000), short(25_000)];
    const r = one(lots, 1_000_001);
    expect(rowShares(r)).toEqual([333_333, 333_334, 333_334]);
    expect(r.finalTax).toBe(19_483_330);
    expect(split(lots, 1_000_001)).toBe(19_483_310);
  });

  it("U28 무작위 200건(매도 하루) — 차이는 10원 미만을 버리는 횟수(50원 이하)뿐이다", () => {
    let a = 20270102;
    /** mulberry32 */
    const rnd = (min: number, max: number) => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return min + (((t ^ (t >>> 14)) >>> 0) % (max - min + 1));
    };
    let moved = 0;
    for (let n = 0; n < 200; n++) {
      const lots = Array.from({ length: rnd(2, 4) }, (_, k) => {
        const shareCount = rnd(1, 20) * 50;
        if (k > 0 && rnd(0, 2) > 0) return (rnd(0, 1) ? short : long)(rnd(10, 60) * 1_000, { shareCount });
        return gift(rnd(10, 55) * 1_000, {
          shareCount,
          donorGiftTaxAmount: rnd(0, 20) * 1_000_000,
          donorGiftTaxableValue: shareCount * 60_000,
          donorCapitalExpenditure: rnd(0, 3) * 1_000_000,
          donorAcquisitionDate: D(rnd(0, 1) ? "2015-03-02" : "2025-06-01"),
        });
      });
      const expense = rnd(1, 6_000_000);
      const r = one(lots, expense);
      if (r.lotMatchingDetail!.matched.some((m) => m.commonExpense !== undefined)) moved++;
      expect(Math.abs(r.finalTax - split(lots, expense)), `#${n}`).toBeLessThanOrEqual(50);
    }
    expect(moved).toBeGreaterThan(80);
  });
});

describe("의제취득일 전 매수 건의 ① 정산 · 이동평균", () => {
  const old = buy("1980-06-01", 1_000);
  const settled = (lots: AcquisitionLot[], expense: number, o: O = {}) =>
    one(lots, expense, { marketType: "kospi", preDeemedLotClause1: "estimated", acquisitionDatePriceAvg1Month: 10_000, ...o });
  const twoDays = [sale("2026-03-05", 2_000, 50_000, { transferStdPricePerShare: 25_000 }), sale("2026-06-20", 1_000, 80_000, { transferStdPricePerShare: 40_000 })];
  const three = () => [old, long(30_000), short(20_000)];
  const u13 = (expense: number, o: O = {}) => settled(three(), expense, { transferLots: twoDays, ...o });

  it("U13 ① 몫은 주식수 비율로 먼저 가르고(A안), 그 외 몫 2,666,667만 양도가액 비율로 나눈다 (종전 26,813,330)", () => {
    // 50,000,000 : 80,000,000 → 1,025,641 · 1,641,026. (29,900,000 + 20,000,000 − 1,025,641 − 2,500,000) × 20% + 58,358,974 × 30%
    const r = u13(E);
    expect(rowShares(r)).toEqual([undefined, 1_025_641, 1_641_026]);
    expect(r.finalTax).toBe(26_782_560);
  });
  it("U14 경비가 0이면 개산공제만 있으므로 바뀌지 않는다", () => {
    // (49,900,000 − 2,500,000) × 20% + 60,000,000 × 30%
    expect(u13(0).finalTax).toBe(27_480_000);
  });
  it("U15 이동평균은 그 외 몫을 모든 행에 나눈다 — 개산공제는 싣지 않는다 (종전 26,521,340)", () => {
    // 49,285,852 × 20% + 55,448,481 × 30%
    const r = u13(E, { costAllocationMethod: "moving_avg" });
    expect(rowShares(r)).toEqual([740_740, 740_741, 1_185_186]);
    expect(r.finalTax).toBe(26_491_710);
    expect(u13(0, { costAllocationMethod: "moving_avg" }).finalTax).toBe(27_143_560);
  });
  it("U16 단서(법 §97②2호) — ① 몫 실비와 되돌린 취득가액은 행에 싣지 않는다 (종전 24,500,000)", () => {
    // (50,000,000 − 10,000,000 + 20,000,000 − 7,692,307 − 2,500,000) × 20% + (60,000,000 − 12,307,693) × 30%
    const r = u13(30_000_000, { acquisitionDatePriceAvg1Month: 2_000 });
    expect(r.preDeemedLotsDetail?.clause1?.settlement?.swapApplied).toBe(true);
    expect(rowShares(r)).toEqual([undefined, 7_692_307, 12_307_693]);
    expect(r.finalTax).toBe(24_269_230);
  });
  it("U17 이동평균 — 단가는 평균 그대로, 공통 몫만 양도가액 비율 (종전 17,885,710)", () => {
    // 평균 25,000: (15,000,000 − 1,333,333 − 2,500,000) × 20% + (55,000,000 − 2,666,667) × 30%
    const r = one(U2(), E, { costAllocationMethod: "moving_avg", transferLots: [sale("2026-03-05", 1_000, 40_000), sale("2026-06-20", 1_000, 80_000)] });
    expect(r.finalTax).toBe(17_933_330);
  });
  it("U26 단가가 같은 하루 매도는 불변", () => {
    // 평균 25,000: 20,500,000 × 30% + 23,000,000 × 20%
    expect(one(U2(), E, { costAllocationMethod: "moving_avg" }).finalTax).toBe(10_750_000);
    // 26,166,667 × 30% + (69,233,333 − 28,666,667) × 20%
    const o: O = { transferLots: [sale("2026-04-20", 3_000, 50_000, { transferStdPricePerShare: 25_000 })] };
    expect(settled([old, gift(30_000), short(20_000)], E, o).finalTax).toBe(15_963_330);
  });

  it("「확인 필요」 — ① 정산이 있으면 기준을 함께 싣고, 그 외 몫이 한 군의 하루뿐이면 싣지 않는다", () => {
    const o: O = { transferLots: [sale("2026-04-20", 3_000, 50_000, { transferStdPricePerShare: 25_000 })] };
    expect(settled([old, gift(30_000), short(20_000)], E, o).commonExpenseSplit).toEqual({ short: 1_333_334, long: 1_333_333, basis: "shares_and_sale" });
    const two = settled([old, short(20_000)], E, { transferLots: [{ ...o.transferLots![0], shareCount: 2_000 }] });
    // (30,000,000 − 2,000,000 − 2,500,000) × 30% + 29,900,000 × 20%
    expect(two.finalTax).toBe(13_630_000);
    expect(two.commonExpenseSplit).toBeUndefined();
  });
  it("U30 그 외 몫이 단기분뿐이어도 매도일이 둘이면 싣는다 — 매도일별 몫이 기본공제 배분을 바꾼다 (종전 12,984,340)", () => {
    const r = settled([old, { ...short(20_000), shareCount: 2_000 }], 3_000_000, {
      transferLots: [
        sale("2026-03-05", 1_500, 22_000, { transferStdPricePerShare: 11_000 }),
        sale("2026-06-20", 1_500, 50_000, { transferStdPricePerShare: 25_000 }),
      ],
    });
    expect(r.finalTax).toBe(13_005_580);
    expect(r.commonExpenseSplit).toEqual({ short: 2_000_000, long: 0, basis: "shares_and_sale" });
  });
});

describe("이어지는 계산", () => {
  it("U21 이월과세 적용 여부 비교가 뒤집힌다 — 적용 8,650,000 > 배제 8,550,000 (종전 배제)", () => {
    // 적용: 25,500,000 × 30% + (15,000,000 − 2,000,000 − 8,000,000) × 20% / 배제: (35,000,000 − 4,000,000 − 2,500,000) × 30%
    const r = one([gift(35_000, { perShareAcquisitionPrice: 45_000, donorGiftTaxableValue: 45_000_000 }), short(20_000)], E);
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", appliedTotalTax: 8_650_000, excludedTotalTax: 8_550_000 });
    expect(r.finalTax).toBe(8_650_000);
  });

  it("U22 장기의 순차익이 0이면 기본공제가 먼저 판 다른 종목으로 간다 (종전 8,800,000)", () => {
    // 28,000,000 × 30% + (10,000,000 − 2,500,000) × 10%
    const mixed = {
      o: {
        costAllocationMethod: "specific",
        transferLots: [sale("2026-03-05", 1_000, 50_000, { id: "a" }), sale("2026-06-20", 1_000, 50_000, { id: "b" })],
        specificMatchings: [{ transferLotId: "a", acquisitionLotId: "l", shareCount: 1_000 }, { transferLotId: "b", acquisitionLotId: "s", shareCount: 1_000 }],
      } satisfies O,
    };
    const sme = item([long(40_000)], 0, { marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000, isSmallMediumEnterprise: true });
    expect(many([item([long(48_000, { id: "l" }), short(20_000, { id: "s" })], E, mixed.o), sme])).toBe(9_150_000);
    const parts = [item([long(48_000)], 2_000_000, { transferLots: [sale("2026-03-05", 1_000)] }), item([short(20_000)], 2_000_000, { transferLots: [sale("2026-06-20", 1_000)] }), sme];
    expect(many(parts)).toBe(9_150_000);
  });

  it("U23 다른 종목의 차손 (종전 5,210,000 · 9,210,000)", () => {
    const parts = [item([long(30_000)], 2_000_000), item([short(20_000)], 2_000_000)];
    // 단기 차손 20,000,000: (28,000,000 − 20,000,000 − 2,500,000) × 30% + 18,000,000 × 20%
    expect(many([item(U2(), E), item([short(70_000)])])).toBe(5_250_000);
    expect(many([...parts, item([short(70_000)])])).toBe(5_250_000);
    // 장기 차손 10,000,000: 25,500,000 × 30% + 8,000,000 × 20%
    expect(many([item(U2(), E), item([long(60_000)])])).toBe(9_250_000);
    expect(many([...parts, item([long(60_000)])])).toBe(9_250_000);
  });

  it("3억 구간 합산 · 과소신고 가산세가 따라온다 (종전 72,130,000 · 1,121,000)", () => {
    // 25,500,000 × 30% + (318,000,000 × 25% − 15,000,000)
    expect(many([item(U2(), E), item([long(20_000, { shareCount: 10_000 })])])).toBe(72_150_000);
    expect(one(U2(), E, { filingViolation: "under_report" }).underReportPenalty).toBe(1_125_000);
  });
});

describe("바뀌지 않는 것 — 행에 몫을 싣지 않는다", () => {
  const minor: O = { marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000 };
  it.each<[string, () => AcquisitionLot[], O, number]>([
    // (46,000,000 − 2,500,000) × 20% / 30%
    ["U25 중소기업 대주주", U2, { isSmallMediumEnterprise: true }, 8_700_000],
    ["U25 단기만", () => [short(30_000), short(20_000)], {}, 13_050_000],
    ["U25 장기만", () => [long(30_000), long(20_000)], {}, 8_700_000],
    ["U25 비대주주", U2, minor, 8_700_000],
  ])("%s", (_, lots, o, tax) => {
    const r = one(lots(), E, o);
    expect(r.finalTax).toBe(tax);
    expect(rowShares(r)).toEqual([undefined, undefined]);
    expect(r.commonExpenseSplit).toBeUndefined();
  });

  it("경비가 0이면 혼합 종목에도 싣지 않는다", () => {
    const r = one(U2());
    expect(r.finalTax).toBe(12_250_000);
    expect(rowShares(r)).toEqual([undefined, undefined]);
  });

  it("U27 기신고분을 합산하는 기타자산 — 이번 회차 순차익이 0 이하여도 세액이 남는다", () => {
    const r = one(U2(), 60_000_000, {
      marketType: "unlisted",
      totalIssuedShares: 100_000,
      realEstateGroupBasicDeductionUsed: 0,
      ...passingBlockShareholderGate(D("2026-04-20")),
      priorTransferPrice: 200_000_000,
      priorAcquisitionPrice: 100_000_000,
      priorExpenses: 0,
      priorShareCount: 1_000,
      priorAggregationSourceCount: 1,
    });
    expect(r.taxCategory).toContain("other_asset");
    expect(r.transferIncome).toBe(90_000_000);
    // (100,000,000 − 10,000,000 − 2,500,000) × 24% − 5,760,000 — 구현 전 엔진에서 잰 값과 같다
    expect(r.finalTax).toBe(15_240_000);
    expect(rowShares(r)).toEqual([undefined, undefined]);
  });
});

describe("「확인 필요」 — 단기·장기 두 군에 모두 몫이 있고 산출세액이 있으면 싣는다", () => {
  it.each<[string, () => AcquisitionLot[]]>([
    ["U2", U2],
    ["U9 경비가 단기 차익보다 크다", () => [long(20_000), short(49_000)]],
    ["U10 장기 차손", () => [long(55_000), short(20_000)]],
  ])("싣는다 — %s", (_, lots) => {
    expect(one(lots(), E).commonExpenseSplit).toEqual({ short: 2_000_000, long: 2_000_000 });
  });
  it("U29 전부 단기 · 전부 장기에 둔 세액이 지금과 같아도 종전 차익 비율(8,443,130)과 다르면 싣는다", () => {
    const r = one([long(48_000), short(48_800), buy("2025-10-13", 20_000)], 2_400_000, {
      transferLots: [sale("2026-03-05", 2_000), sale("2026-06-20", 1_000)],
    });
    // 첫날 순차익 단기 400,000 · 장기 1,200,000이 공제를 먼저 받는다. (29,600,000 − 1,300,000) × 30%
    expect(r.finalTax).toBe(8_490_000);
    expect(r.commonExpenseSplit).toEqual({ short: 1_600_000, long: 800_000 });
  });
  it.each<[string, () => AcquisitionLot[], number]>([
    ["경비 0", U2, 0],
    ["세액 0", () => [long(47_000), short(47_000)], E],
  ])("싣지 않는다 — %s", (_, lots, expense) => {
    expect(one(lots(), expense).commonExpenseSplit).toBeUndefined();
  });
  it("다종목은 주식 전체의 산출세액으로 정한다 — 이 종목의 세액이 0이어도 다른 종목에 세액이 있으면 싣는다", () => {
    const zero = item([long(47_000), short(47_000)], E, { transferLots: [sale("2026-03-05", 2_000)] });
    const r = aggregate([zero, item([long(20_000)])]);
    expect(r.items[0].calculatedTax).toBe(0);
    expect(r.items.map((i) => i.commonExpenseSplit)).toEqual([{ short: 2_000_000, long: 2_000_000 }, undefined]);
    expect(aggregate([zero, item([long(50_000)])]).items[0].commonExpenseSplit).toBeUndefined();
  });
  it("U31 적용 세액만 혼합이고 이월과세가 배제되면 비교표에 기준을 싣는다 (종전 적용 5,892,850)", () => {
    const r = one([gift(20_000, { perShareAcquisitionPrice: 29_167, donorGiftTaxAmount: 0 }), short(45_000)], E);
    expect(r.finalTax).toBe(5_799_900);
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", appliedTotalTax: 5_750_000, figures: { commonExpenseBasis: "sale" } });
    expect(r.commonExpenseSplit).toBeUndefined();
  });
  it("견준 두 세액이 모두 혼합이 아니거나 경비가 0이면 비교표에도 싣지 않는다", () => {
    expect(one([gift(20_000)], E).carryoverDetail?.figures).not.toHaveProperty("commonExpenseBasis");
    expect(one([gift(20_000), short(45_000)]).carryoverDetail?.figures).not.toHaveProperty("commonExpenseBasis");
  });
  it("종목이 하나인 합산도 단건과 같다", () => {
    expect(aggregate([item(U2(), E)]).items[0].commonExpenseSplit).toEqual({ short: 2_000_000, long: 2_000_000 });
  });
});

it("withLotDeducted — 행 여유에서 공통 몫도 뺀다", () => {
  const row = (commonExpense: number) =>
    ({ perLotGain: 100, saleAmount: 1_000, commonExpense, carryoverLotIndex: 0, carryoverExpense: { donorCapex: 0, giftTax: 100 } }) as MatchedSubLot;
  const cap = { lotIndex: 0, apportioned: 200, included: 120 } as CarryoverGiftTaxCap;
  expect(withLotDeducted([row(70), row(10)], [cap], true).map((m) => m.carryoverExpense?.deducted)).toEqual([30, 90]);
});
