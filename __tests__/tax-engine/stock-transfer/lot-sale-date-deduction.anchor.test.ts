/**
 * 기본공제(소득세법 §103②)를 매도일별 소득에 나눌 때의 매도일별 순차익 (결정 Q-26 · Q-27)
 *   = 행 차익 − 매수 건에 딸린 필요경비 − 공통 필요경비의 양도가액 비율 몫 − 의제취득일 전 매수 건의 ① 정산액
 *
 * 설계서: docs/02-design/features/stock-mixed-holding-expense.design.md §12
 * 공통: 코스닥 대주주 · 중소기업 외 · 선입선출. 장기 = 2024-01-02, 단기 = 2025-09-01 매수. 괄호 안 「종전」은 고치기 전 세액이다.
 * 「나눔」 = 매도 행마다 종목을 나누고 경비를 양도가액 비율(① 행이 있으면 주식수 비율을 먼저)로 적어 넣은 신고.
 */
import { describe, expect, it } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import type { AggregateStockItemInput } from "@/lib/tax-engine/stock-transfer/foreign-stock-aggregate-adapter";
import { holdingGroupGains } from "@/lib/tax-engine/stock-transfer/lot-allocation-tax";
import { saleDateGain } from "@/lib/tax-engine/stock-transfer/lot-deduction-units";
import type { ForeignStockInput } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import type { AcquisitionLot, StockTransferInput, StockTransferResult, TransferLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { D, stock } from "./carryover-97-2-fixtures";
import { passingBlockShareholderGate } from "./_block-shareholder-fixture";

type O = Partial<StockTransferInput>;
const buy = (date: string, price: number, shareCount = 1_000, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D(date),
  shareCount,
  perShareAcquisitionPrice: price,
  acquisitionCause: "purchase",
  ...o,
});
const long = (price: number, shareCount?: number) => buy("2024-01-02", price, shareCount);
const short = (price: number, shareCount?: number) => buy("2025-09-01", price, shareCount);
/** `std` = 양도 당시 1주당 기준시가(① 환산용) */
const sale = (date: string, perShareTransferPrice: number, shareCount = 1_000, std?: number): TransferLot => ({
  transferDate: D(date),
  shareCount,
  perShareTransferPrice,
  ...(std !== undefined ? { transferStdPricePerShare: std } : {}),
});
const item = (acquisitionLots: AcquisitionLot[], transferLots: TransferLot[], actualExpenses = 0, o: O = {}): StockTransferInput =>
  stock({
    priorYearEndDate: D("2025-12-31"),
    acquisitionDate: acquisitionLots[0].acquisitionDate,
    transferDate: transferLots[0].transferDate,
    perShareTransferPrice: transferLots[0].perShareTransferPrice,
    shareCount: transferLots.reduce((s, t) => s + t.shareCount, 0),
    costAllocationMethod: "fifo",
    actualExpenses,
    acquisitionLots,
    transferLots,
    ...o,
  });
const one = (i: StockTransferInput) => calculateStockTransferTax(i);
const file = (...items: AggregateStockItemInput[]) => calculateStockTransferTaxAggregate(items);
const tax = (...items: AggregateStockItemInput[]) => file(...items).totalFinalTax;
const splits = (...items: AggregateStockItemInput[]) => file(...items).items.map((i) => i.commonExpenseSplit);
const rows = (r: StockTransferResult) => r.lotMatchingDetail!.matched;

const E = 4_000_000;
const MAR = "2026-03-05";
const APR = "2026-04-20";
const JUN = "2026-06-20";
/** 장기 2,000주 @40,000 → 3/5 @42,000 · 6/20 @60,000, 경비 4,000,000 → 몫 1,647,058 · 2,352,942, 첫날 순차익 352,942, 소득 18,000,000 */
const X = (o: O = {}, expense = E, lots = [long(40_000, 2_000)]) => item(lots, [sale(MAR, 42_000), sale(JUN, 60_000)], expense, o);
/** X의 나눔 */
const XS = (o: O = {}) => [
  item([long(40_000)], [sale(MAR, 42_000)], 1_647_058, o),
  item([long(40_000)], [sale(JUN, 60_000)], 2_352_942, o),
];
/** 단기 1,000주 @40,000 → @50,000, 소득 10,000,000 */
const Y = (o: O = {}, date = APR) => item([short(40_000)], [sale(date, 50_000)], 0, o);
const SME: O = { isSmallMediumEnterprise: true };
const MINOR: O = { marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000 };
const MINOR_SME: O = { ...MINOR, ...SME };
/** 기타자산(소득세법 §94①4호 다목) */
const OTHER: O = { marketType: "unlisted", realEstateGroupBasicDeductionUsed: 0, ...passingBlockShareholderGate(D(APR)) };
const settled = (avg: number): O => ({ marketType: "kospi", preDeemedLotClause1: "estimated", acquisitionDatePriceAvg1Month: avg });
const old = (shareCount = 1_000) => buy("1980-06-01", 1_000, shareCount);

const SPLIT = { short: 0, long: E, saleDates: [{ date: MAR, amount: 1_647_058 }, { date: JUN, amount: 2_352_942 }] };

describe("Q-26 한 세율만 적용되는 종목 — 공통 필요경비를 양도가액 비율로 매도일에 나눈다", () => {
  describe("V1 단기·장기 한 종목 = 매수 건마다 두 종목 = 매도 행마다 세 종목", () => {
    const sales = [sale(MAR, 42_000), sale(JUN, 60_000, 2_000)];
    it.each([
      // 첫날 2,000,000 − 1,037,036 = 962,964. 18,518,518 × 20% + 36,981,482 × 30%
      ["경비 4,000,000 (종전 14,878,940)", 4_000_000, [1_037_036, 1_481_482, 1_481_482], 14_798_140],
      // 첫날 2,000,000 − 2,592,592 < 0 → 공제는 모두 단기에서. 15,703,704 × 20% + 33,796,296 × 30%
      ["경비 10,000,000 (종전 13,422,380)", 10_000_000, [2_592_592, 3_703_704, 3_703_704], 13_279_620],
    ])("%s", (_, expense, part, expected) => {
      expect(one(item([long(40_000, 2_000), short(20_000)], sales, expense)).finalTax).toBe(expected);
      const shortItem = item([short(20_000)], [sale(JUN, 60_000)], part[2]);
      expect(tax(item([long(40_000, 2_000)], [sale(MAR, 42_000), sale(JUN, 60_000)], part[0] + part[1]), shortItem)).toBe(expected);
      expect(tax(item([long(40_000)], [sale(MAR, 42_000)], part[0]), item([long(40_000)], [sale(JUN, 60_000)], part[1]), shortItem)).toBe(expected);
    });
  });

  it("V3 장기 + 단기 종목 (종전 6,013,620)", () => {
    // 공제 352,942 · 2,147,058. 17,647,058 × 20% + 7,852,942 × 30%
    expect(tax(X(), Y())).toBe(5_885_290);
    expect(tax(...XS(), Y())).toBe(5_885_290);
    expect(tax(X(SME), Y())).toBe(5_885_290);
  });
  it("V4 비대주주 20% + 중소기업 10% (종전 4,186,350)", () => {
    // 17,647,058 × 20% + 7,852,942 × 10%
    expect(tax(X(MINOR), Y(MINOR_SME))).toBe(4_314_700);
    expect(tax(...XS(MINOR), Y(MINOR_SME))).toBe(4_314_700);
  });
  it("V5 단기만 30% + 중소기업 10% (종전 5,822,720)", () => {
    // 17,647,058 × 30% + 7,852,942 × 10%
    expect(tax(X({}, E, [short(40_000, 2_000)]), Y(MINOR_SME))).toBe(6_079_400);
  });
  it("V6 차손인 날 — 이익이 난 날의 소득에 비례해서 줄인다 (종전 6,013,620)", () => {
    // 순차익 1,106,383 · −1,829,787 · 18,723,404. 첫날 18,000,000 × 1,106,383 ÷ 19,829,787 = 1,004,291. 16,995,709 × 20% + 8,504,291 × 30%
    const sales = [sale(MAR, 42_000), sale("2026-04-10", 39_000), sale(JUN, 60_000)];
    expect(tax(item([long(40_000, 3_000)], sales, 3_000_000), Y())).toBe(5_950_420);
    const part = [893_617, 829_787, 1_276_596];
    expect(tax(...sales.map((s, i) => item([long(40_000)], [s], part[i])), Y())).toBe(5_950_420);
  });
  it("V7 이동평균 · 무상증자 — V3과 같다 (종전 6,013,620)", () => {
    expect(tax(X({ costAllocationMethod: "moving_avg" }, E, [long(50_000), long(30_000)]), Y())).toBe(5_885_290);
    const bonus = item([long(40_000, 2_000)], [sale(MAR, 21_000, 2_000), sale(JUN, 30_000, 2_000)], E, {
      capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2025-12-01"), ratio: 1 }],
    });
    expect(tax(bonus, Y())).toBe(5_885_290);
  });
  it("V15 다른 종목의 차손 (종전 4,513,620)", () => {
    // 단기 차손 5,000,000은 같은 세율에서 먼저 뺀다. 17,647,058 × 20% + (5,000,000 − 2,147,058) × 30%
    expect(tax(X(), Y(), item([short(55_000)], [sale(APR, 50_000)]))).toBe(4_385_290);
  });
  it("V20 무작위 200건 — 한 종목과 나눔의 차이는 10원 미만을 버리는 횟수(50원 이하)뿐이다", () => {
    let a = 20270102;
    /** mulberry32 */
    const rnd = (min: number, max: number) => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return min + (((t ^ (t >>> 14)) >>> 0) % (max - min + 1));
    };
    for (let n = 0; n < 200; n++) {
      const cost = rnd(30, 50) * 1_000;
      const sales = [MAR, "2026-04-10", JUN].map((d) => sale(d, cost + rnd(-4, 14) * 1_000, rnd(1, 10) * 100));
      const expense = rnd(1, 6_000_000);
      const amounts = sales.map((s) => s.shareCount * s.perShareTransferPrice!);
      const all = amounts.reduce((s, v) => s + v, 0);
      let sum = 0;
      let given = 0;
      const parts = sales.map((s, i) => {
        sum += amounts[i];
        const share = Math.floor((expense * sum) / all) - given;
        given += share;
        return item([long(cost, s.shareCount)], [s], share);
      });
      const whole = item([long(cost, sales.reduce((s, t) => s + t.shareCount, 0))], sales, expense);
      const y = Y({}, [MAR, APR, JUN][rnd(0, 2)]);
      expect(Math.abs(tax(whole, y) - tax(...parts, y)), `#${n}`).toBeLessThanOrEqual(50);
    }
  });
});

describe("Q-27 의제취득일 전 매수 건의 ① 정산 — 매도일별 소득에 그 행의 정산액을 뺀다", () => {
  const sales = [sale(MAR, 21_000, 1_000, 10_500), sale(JUN, 50_000, 2_000, 25_000)];
  const lots = () => [old(), long(30_000), short(20_000)];
  it("V2 단건 혼합 종목 · 경비 0 (종전 12,529,520)", () => {
    // 첫날 1,000,000 − 개산공제 100,000 = 900,000. 20,000,000 × 20% + 28,400,000 × 30%
    expect(one(item(lots(), sales, 0, settled(10_000))).finalTax).toBe(12_520_000);
    const parts = [item([old()], [sales[0]], 0, settled(10_000)), item([long(30_000)], [sale(JUN, 50_000)], 0, { marketType: "kospi" }), item([short(20_000)], [sale(JUN, 50_000)], 0, { marketType: "kospi" })];
    expect(tax(...parts)).toBe(12_520_000);
  });
  it("V2b 경비 3,000,000 (종전 12,029,500)", () => {
    // ① 몫 1,000,000은 개산공제가 갈음, 나머지 행마다 1,000,000. 19,000,000 × 20% + 27,400,000 × 30%
    expect(one(item(lots(), sales, 3_000_000, settled(10_000))).finalTax).toBe(12_020_000);
    const parts = [item([old()], [sales[0]], 1_000_000, settled(10_000)), item([long(30_000)], [sale(JUN, 50_000)], 1_000_000, { marketType: "kospi" }), item([short(20_000)], [sale(JUN, 50_000)], 1_000_000, { marketType: "kospi" })];
    expect(tax(...parts)).toBe(12_020_000);
  });
  it("V8 모든 행이 ①인 한 세율 종목 + 단기 종목 (종전 8,509,350)", () => {
    // 첫날 900,000. 29,900,000 × 20% + 8,400,000 × 30%
    const [s1, s2] = [sale(MAR, 21_000, 1_000, 10_500), sale(JUN, 50_000, 1_000, 25_000)];
    expect(tax(item([old(2_000)], [s1, s2], 0, settled(10_000)), Y())).toBe(8_500_000);
    expect(tax(item([old()], [s1], 0, settled(10_000)), item([old()], [s2], 0, settled(10_000)), Y())).toBe(8_500_000);
  });
  const v9 = () => item(lots(), [sale(MAR, 17_000, 1_000, 8_500), sale(JUN, 60_000, 2_000, 30_000)], 45_000_000, settled(2_000));
  it("V9 단서(소득세법 §97②2호) — ① 몫 실비를 빼고 환산취득가액을 되돌린다 (종전 10,400,000)", () => {
    // 첫날 17,000,000 − 15,000,000 = 2,000,000. 15,000,000 × 20% + 24,500,000 × 30%
    const r = one(v9());
    expect(r.preDeemedLotsDetail?.clause1?.settlement?.swapApplied).toBe(true);
    expect(r.finalTax).toBe(10_350_000);
  });
  const v10 = () => item([old(2_000)], [sale(MAR, 12_000, 1_000, 6_000), sale(JUN, 60_000, 1_000, 20_000)], 20_000_000, settled(2_000));
  it("V10 단서 · 매도일마다 1주당 환산취득가액이 다르면 그 행이 뺀 금액을 되돌린다 (종전 12,900,000)", () => {
    // 되돌린 취득가액 4,000,000 · 6,000,000. 첫날 12,000,000 − 10,000,000 = 2,000,000. 50,000,000 × 20% + 9,500,000 × 30%
    const r = file(v10(), Y());
    expect(rows(r.items[0]).map((m) => m.saleDateExpense?.clause1)).toEqual([6_000_000, 4_000_000]);
    expect(r.totalFinalTax).toBe(12_850_000);
  });
  it("V21 이동평균 — 단기 행 순차익의 합이 단기 소득과, 전체가 양도소득금액과 원 단위까지 같다", () => {
    for (const expense of [0, 1_234_567, 30_000_001]) {
      const r = one(item([old(701), long(30_000, 1_103), short(20_000, 997)], [sale(MAR, 21_000, 901, 10_500), sale(JUN, 50_003, 1_900, 25_000)], expense, {
        ...settled(3_333),
        costAllocationMethod: "moving_avg",
      }));
      const sum = (only: boolean) => rows(r).filter((m) => !only || m.isShortTerm).reduce((s, m) => s + saleDateGain(m), 0);
      const gains = holdingGroupGains(r.lotMatchingDetail!, r.preDeemedLotsDetail?.clause1?.settlement);
      expect(sum(true)).toBe(gains.shortGain);
      expect(sum(false)).toBe(r.transferIncome);
    }
  });
});

describe("이어지는 계산", () => {
  const other9 = (o: O = {}) => item([long(30_000)], [sale(APR, 50_000)], 0, { ...OTHER, ...o, nblRatioOfCorpAssets: 0.6 });
  /** 국외주식 20% · 소득 10,000,000 */
  const foreign = (foreignTaxPaidForeign: number): ForeignStockInput => ({
    marketType: "foreign_stock",
    yearsResidentInKorea: 10,
    isListedForeignCorp: true,
    stockName: "Anchor Corp",
    countryCode: "US",
    shareCount: 1,
    transferDate: D(APR),
    transferPriceMode: "total",
    totalTransferPriceForeign: 11_000_000,
    transferCurrencyCode: "USD",
    transferExchangeRate: 1,
    acquisitionDate: D("2020-01-02"),
    acquisitionMode: "actual",
    perShareAcquisitionPriceForeign: 1_000_000,
    acquisitionCurrencyCode: "USD",
    acquisitionExchangeRate: 1,
    capitalExpenditureForeign: 0,
    transferCostForeign: 0,
    hasForeignTax: foreignTaxPaidForeign > 0,
    ...(foreignTaxPaidForeign > 0 ? { foreignTaxPaidForeign, foreignTaxExchangeRate: 1 } : {}),
    foreignTaxMethod: "credit",
    isElectronicFiling: false,
  });

  it("V11 기타자산 — 세율이 다른 두 종목 (종전 4,718,630)", () => {
    // 17,647,058 × 15% − 1,260,000 + 17,852,942 × 25% − 1,260,000
    const r = file(X(OTHER), other9());
    expect(r.totalFinalTax).toBe(4_590_280);
    expect(r.items.map((i) => i.commonExpenseSplit)).toEqual([SPLIT, undefined]);
    // 부동산이 공제를 모두 썼으면 나눌 공제가 없다
    const used: O = { realEstateGroupBasicDeductionUsed: 2_500_000 };
    expect(splits(X({ ...OTHER, ...used }), other9(used))).toEqual([undefined, undefined]);
  });
  it("V12 국외주식의 외국납부세액 공제한도가 따라온다 (종전 3,272,720)", () => {
    // 17,647,058 × 20%. 국외 산출세액 7,852,942 × 20% = 1,570,580은 공제로 0
    const r = file(X(MINOR), foreign(3_000_000));
    expect(r.totalFinalTax).toBe(3_529_410);
    expect(r.items.map((i) => i.commonExpenseSplit)).toEqual([SPLIT, undefined]);
    // 외국세가 없으면 세율이 같아 불변이다. 17,647,058 × 20% + 7,852,942 × 20%
    const none = file(X(MINOR), foreign(0));
    expect(none.totalFinalTax).toBe(5_099_990);
    expect(none.items[0].commonExpenseSplit).toBeUndefined();
  });
  it("V13 이월과세 적용 여부 비교가 뒤집힌다 — 적용 6,385,290 < 배제 6,450,000 (종전 적용 6,500,000)", () => {
    // 적용: 첫날 4,000,000 − 1,647,058 − 1,000,000 = 1,352,942. 18,647,058 × 20% + 8,852,942 × 30% / 배제: 21,500,000 × 30%
    const gift = buy("2025-08-04", 42_000, 2_000, {
      acquisitionCause: "carryover_gift",
      donorAcquisitionDate: D("2015-03-02"),
      donorAcquisitionPrice: 38_000,
      donorRelation: "spouse",
      donorDeceased: false,
      donorGiftTaxAmount: 2_000_000,
      donorGiftTaxableValue: 84_000_000,
    });
    const r = file(X({}, E, [gift]), Y());
    expect(r.totalFinalTax).toBe(6_450_000);
    expect(r.items[0].carryoverDetail).toMatchObject({
      outcome: "excluded",
      appliedTotalTax: 6_385_290,
      excludedTotalTax: 6_450_000,
      figures: { commonExpenseBasis: "sale" },
    });
    expect(r.items[0].commonExpenseSplit).toBeUndefined();
  });
  it("V14 과소신고 가산세는 바뀐 산출세액을 따른다 (종전 601,360)", () => {
    const under: O = { filingViolation: "under_report" };
    const r = file(X(under), Y(under));
    expect(r.totalCalculatedTax).toBe(5_885_290);
    expect(r.totalUnderReportPenalty).toBe(588_520);
  });
});

describe("바뀌지 않는 것", () => {
  it("V16 단건 · 중소기업 단건 · 종목마다 계산(each_item)", () => {
    // (18,000,000 − 2,500,000) × 20%
    expect(one(X()).finalTax).toBe(3_100_000);
    expect(one(X(SME)).finalTax).toBe(3_100_000);
    const each = calculateStockTransferTaxAggregate([X(), Y()], "each_item");
    expect(each.totalFinalTax).toBe(5_350_000);
    for (const r of [one(X()), one(X(SME)), ...each.items]) expect(r.commonExpenseSplit).toBeUndefined();
  });
  it("V17 단기 종목을 X의 매도 기간 밖이나 첫날에 팔면 공제가 한쪽으로 간다", () => {
    // 모두 X: 15,500,000 × 20% + 10,000,000 × 30% / 모두 Y: 18,000,000 × 20% + 7,500,000 × 30%
    expect(tax(X(), Y({}, "2026-07-01"))).toBe(6_100_000);
    expect(splits(X(), Y({}, "2026-07-01"))).toEqual([undefined, undefined]);
    expect(tax(X(), Y({}, "2026-02-02"))).toBe(5_850_000);
    expect(splits(X(), Y({}, "2026-02-02"))).toEqual([undefined, undefined]);
    expect(tax(X(), Y({}, MAR))).toBe(5_850_000);
    expect(splits(X(), Y({}, MAR))).toEqual([SPLIT, undefined]);
  });
  it("V18 같은 세율 종목끼리", () => {
    // 25,500,000 × 20%
    const same = item([long(40_000)], [sale(APR, 50_000)]);
    expect(tax(X(), same)).toBe(5_100_000);
    expect(splits(X(), same)).toEqual([undefined, undefined]);
  });
  it("V19 경비 0", () => {
    // 첫날 2,000,000을 먼저 공제. 20,000,000 × 20% + 9,500,000 × 30%
    expect(tax(X({}, 0), Y())).toBe(6_850_000);
    expect(splits(X({}, 0), Y())).toEqual([undefined, undefined]);
  });
});

describe("행에 싣는 자리 — 세액을 구하는 `commonExpense`에는 싣지 않는다", () => {
  it.each<[string, O]>([["한 세율 대주주", {}], ["기타자산", OTHER]])("V21 %s", (_, o) => {
    const matched = rows(one(X(o)));
    for (const m of matched) expect(m).not.toHaveProperty("commonExpense");
    expect(matched.map((m) => m.saleDateExpense)).toEqual([{ common: 1_647_058 }, { common: 2_352_942 }]);
  });
  it("혼합 종목은 `commonExpense`만, 경비가 0이면 아무것도 싣지 않는다", () => {
    const sales = [sale(MAR, 42_000), sale(JUN, 60_000)];
    for (const m of rows(one(item([long(40_000), short(20_000)], sales, E)))) {
      expect(m.commonExpense).toBeGreaterThan(0);
      expect(m).not.toHaveProperty("saleDateExpense");
    }
    for (const m of rows(one(X({}, 0)))) expect(m).not.toHaveProperty("saleDateExpense");
  });
});

describe("「확인 필요」 — 나누는 기준이 세액을 바꿀 수 있는 한 세율 종목에만 싣는다", () => {
  it("V3 — 세율이 다른 종목의 매도가 X의 매도 기간 안에 있다", () => {
    expect(splits(X(), Y())).toEqual([SPLIT, undefined]);
  });
  it("어떤 기준으로 나누어도 X가 먼저 공제 한도를 다 쓰면 싣지 않는다", () => {
    // 첫날 22,000,000 − 경비 전액 4,000,000 ≥ 2,500,000. (58,000,000 − 2,500,000) × 20% + 10,000,000 × 30%
    const low = X({}, E, [long(20_000, 2_000)]);
    expect(tax(low, Y())).toBe(14_100_000);
    expect(splits(low, Y())).toEqual([undefined, undefined]);
  });
  it("먼저 판 다른 종목이 공제 한도를 다 쓰면 싣지 않는다", () => {
    expect(splits(item([long(40_000)], [sale("2026-02-02", 50_000)]), X(), Y())).toEqual([undefined, undefined, undefined]);
  });
  it("공통 몫이 있는 매도일이 하나뿐이거나 없으면 싣지 않는다 · ① 정산이 있으면 기준을 함께 싣는다", () => {
    const sales = [sale(MAR, 21_000, 1_000, 10_500), sale(JUN, 50_000, 1_000, 25_000)];
    // 그 외 몫이 6/20 하루에만 있다
    expect(splits(item([old(), long(30_000)], sales, E, settled(10_000)), Y())).toEqual([undefined, undefined]);
    expect(splits(item([old(2_000)], sales, E, settled(10_000)), Y())).toEqual([undefined, undefined]);
    // ① 몫 500/2,000 → 1,000,000, 그 외 3,000,000을 10,500,000 : 50,000,000으로
    const both = splits(item([old(500), long(20_000, 1_500)], sales, E, settled(10_000)), Y());
    expect(both).toEqual([
      { short: 0, long: 3_000_000, saleDates: [{ date: MAR, amount: 520_661 }, { date: JUN, amount: 2_479_339 }], basis: "shares_and_sale" },
      undefined,
    ]);
  });
  it("대주주로서 낸 세액(소득세법 시행령 §168②)이 있으면 세율이 같은 종목끼리도 싣는다", () => {
    // 차감은 그 종목의 산출세액까지만 된다. 첫날 몫 전액 → 5,600,010, 0원 → 6,245,000 (종전 5,727,280)
    const paid: O = { ...OTHER, priorTransferPrice: 150_000_000, priorAcquisitionPrice: 50_000_000 };
    const loss = (prior: number) => item([long(60_000)], [sale(APR, 50_000)], 0, { ...paid, priorMajorShareholderTax: prior });
    const r = file(X(OTHER), loss(18_685_000));
    expect(r.totalFinalTax).toBe(6_160_300);
    expect(r.items[0].lossOffsetRateKey).toBe(r.items[1].lossOffsetRateKey);
    expect(r.items.map((i) => i.commonExpenseSplit)).toEqual([SPLIT, undefined]);
    // 낸 세액이 없으면 같은 세율이라 공제가 어디로 가든 전체 세액이 같다
    expect(splits(X(OTHER), loss(0))).toEqual([undefined, undefined]);
  });
  it("종목마다 산출세액을 대주주로서 낸 세액으로 다 빼도 비교과세(소득세법 §104⑤)로 세액이 남으면 싣는다", () => {
    // 첫날 몫 전액 → 4,460,010, 0원 → 4,805,000 (종전 4,532,740)
    const paid: O = { ...OTHER, priorMajorShareholderTax: 90_000_000 };
    const r = file(X(paid), item([long(60_000)], [sale(APR, 50_000)], 0, { ...paid, priorTransferPrice: 150_000_000, priorAcquisitionPrice: 50_000_000 }));
    expect(r.items.map((i) => i.calculatedTax)).toEqual([0, 0]);
    expect(r.totalFinalTax).toBe(4_773_250);
    expect(r.items.map((i) => i.commonExpenseSplit)).toEqual([SPLIT, undefined]);
  });
  it("기본공제를 받지 않는 종목에는 싣지 않는다 — 비과세 · 통산 뒤 소득 0", () => {
    // 비과세: 단기 종목만 7,500,000 × 30%
    const exempt = X({ marketType: "kospi", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000 });
    const r = file(exempt, Y());
    expect(r.items[0].isExempt).toBe(true);
    expect(r.totalFinalTax).toBe(2_250_000);
    expect(r.items.map((i) => i.commonExpenseSplit)).toEqual([undefined, undefined]);
    // 소득 0: 차손 21,000,000을 단기 30,000,000에서 뺀다 → (9,000,000 − 2,500,000) × 30%
    const zero = [item([long(60_000, 2_000)], [sale(MAR, 42_000), sale(JUN, 61_000)], E), item([short(40_000, 3_000)], [sale(APR, 50_000, 3_000)])];
    expect(tax(...zero)).toBe(1_950_000);
    expect(splits(...zero)).toEqual([undefined, undefined]);
  });
  it("비과세 종목의 몫은 다른 종목의 이월과세 비교에 번지지 않는다", () => {
    const exempt = X({ marketType: "kospi", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000 });
    const gift = buy("2025-08-04", 42_000, 1_000, {
      acquisitionCause: "carryover_gift",
      donorAcquisitionDate: D("2015-03-02"),
      donorAcquisitionPrice: 38_000,
      donorRelation: "spouse",
      donorDeceased: false,
      donorGiftTaxAmount: 1_000_000,
      donorGiftTaxableValue: 42_000_000,
    });
    const detail = file(exempt, Y(), item([gift], [sale(APR, 60_000)])).items[2].carryoverDetail;
    expect(detail?.figures).toBeDefined();
    expect(detail?.figures?.commonExpenseBasis).toBeUndefined();
  });
  it("차익이 난 매도일이 하루뿐이면 싣지 않는다 — 소득이 늘 그날에 놓인다", () => {
    // 첫날 −1,000,000 − 몫, 소득 15,000,000. 15,000,000 × 20% + 7,500,000 × 30%
    const oneDay = item([long(40_000, 2_000)], [sale(MAR, 39_000), sale(JUN, 60_000)], E);
    expect(tax(oneDay, Y())).toBe(5_250_000);
    expect(splits(oneDay, Y())).toEqual([undefined, undefined]);
  });
  it("기신고분을 합산하면 차익이 난 매도일이 하루뿐이어도 싣는다 — 몫이 차익보다 크면 소득이 마지막 매도일로 간다", () => {
    // 이번 회차 차익 2,000,000(3/5) · −5,000,000(6/20), 소득 3,000,000. 첫날 몫이 2,000,000 이상이면 4/20 종목이 공제를 먼저 받는다
    // 3,000,000 × 6% + (17,500,000 × 25% − 1,260,000). 첫날 몫이 그보다 적으면 500,000 × 6% + (20,000,000 × 25% − 1,260,000) = 3,770,000
    const prior = item([long(40_000, 2_000)], [sale(MAR, 42_000), sale(JUN, 35_000)], E, {
      ...OTHER,
      priorTransferPrice: 150_000_000,
      priorAcquisitionPrice: 140_000_000,
    });
    const r = file(prior, item([long(30_000)], [sale(APR, 50_000)], 0, { ...OTHER, nblRatioOfCorpAssets: 0.6 }));
    expect(r.totalFinalTax).toBe(3_295_000);
    expect(r.items[0].commonExpenseSplit?.saleDates).toHaveLength(2);
    expect(r.items[1].commonExpenseSplit).toBeUndefined();
  });
  it("혼합 종목은 지금처럼 단기·장기 금액만 싣는다", () => {
    const mixed = item([long(40_000, 2_000), short(20_000)], [sale(MAR, 42_000), sale(JUN, 60_000, 2_000)], E);
    expect(splits(mixed, Y())[0]).toEqual({ short: 1_481_482, long: 2_518_518 });
  });
});
