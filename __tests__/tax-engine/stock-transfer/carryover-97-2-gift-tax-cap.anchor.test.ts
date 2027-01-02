/**
 * §97의2①3호 증여세 상당액 한도(영 §163의2② 후단) — 증여 건마다 계산 (결정 Q-23)
 *
 * 설계서: docs/02-design/features/stock-carryover-gift-tax-cap.design.md §7.1
 * 공통: 비상장 비대주주 20% · 증여 2025-08-04(평가 60,000) · 양도 2026-04-20(50,000) · 건마다 1,000주 · 선입선출 · 기본공제 2,500,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { capLotGiftTax } from "@/lib/tax-engine/stock-transfer/stock-carryover-gift-tax-cap";
import type { AcquisitionLot, MatchedSubLot, StockTransferInput, TransferLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { D, stock } from "./carryover-97-2-fixtures";

const gift = (donor: number, tax = 8_000_000, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D("2025-08-04"),
  shareCount: 1_000,
  perShareAcquisitionPrice: 60_000,
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: D("2015-03-02"),
  donorAcquisitionPrice: donor,
  donorRelation: "spouse",
  donorDeceased: false,
  donorGiftTaxAmount: tax,
  donorGiftTaxableValue: 60_000_000,
  ...o,
});
const buy = (price: number, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D("2024-01-02"),
  shareCount: 1_000,
  perShareAcquisitionPrice: price,
  acquisitionCause: "purchase",
  ...o,
});
const sale = (date: string, shareCount: number, perShareTransferPrice: number, o: Partial<TransferLot> = {}): TransferLot => ({
  transferDate: D(date),
  shareCount,
  perShareTransferPrice,
  ...o,
});
const item = (acquisitionLots: AcquisitionLot[], o: Partial<StockTransferInput> = {}): StockTransferInput => {
  const transferLots = o.transferLots ?? [sale("2026-04-20", acquisitionLots.reduce((s, l) => s + l.shareCount, 0), 50_000)];
  return stock({
    marketType: "unlisted",
    isMajorShareholder: false,
    selfShareRatio: 0.001,
    selfMarketCap: 1_000_000,
    priorYearEndDate: D("2025-12-31"),
    acquisitionDate: acquisitionLots[0].acquisitionDate,
    transferDate: transferLots[0].transferDate,
    perShareTransferPrice: transferLots[0].perShareTransferPrice,
    shareCount: transferLots.reduce((s, t) => s + t.shareCount, 0),
    costAllocationMethod: "fifo",
    acquisitionLots,
    ...o,
    transferLots,
  });
};
const one = (lots: AcquisitionLot[], o: Partial<StockTransferInput> = {}) => calculateStockTransferTax(item(lots, o));
/** 매수 건마다 종목을 나눈 신고 — 공통 필요경비는 양도가액 비율(여기서는 주식수 비율과 같다)로 나누고 끝수는 마지막 종목 */
const split = (lots: AcquisitionLot[], expenses = 0) => {
  const total = lots.reduce((s, l) => s + l.shareCount, 0);
  let upTo = 0;
  const share = (l: AcquisitionLot) => {
    const before = Math.floor((expenses * upTo) / total);
    upTo += l.shareCount;
    return Math.floor((expenses * upTo) / total) - before;
  };
  return calculateStockTransferTaxAggregate(lots.map((l) => item([l], { actualExpenses: share(l) }))).totalFinalTax;
};
const caps = (r: ReturnType<typeof one>) => r.carryoverDetail?.giftTaxCaps?.map((c) => [c.cap, c.included]);
const unconfirmed = (r: ReturnType<typeof one>) => r.carryoverDetail?.units?.some((u) => u.giftTaxCap?.apportionUnconfirmed) ?? false;

describe("한 종목 = 매수 건마다 나눈 종목", () => {
  const cases: [string, AcquisitionLot[], number, number[][], number, boolean][] = [
    // (0 + 30,000,000 − 2,500,000) × 20%
    ["T1 증여 + 매매 20,000", [gift(45_000), buy(20_000)], 0, [[5_000_000, 5_000_000]], 5_500_000, false],
    // (0 + 40,000,000 − 2,500,000) × 20% — 종전 5,500,000
    ["T2 증여세 15,000,000 + 매매 10,000", [gift(45_000, 15_000_000), buy(10_000)], 0, [[5_000_000, 5_000_000]], 7_500_000, false],
    // (35,000,000 − 4,000,000 − 3,000,000 − 2,500,000) × 20%
    ["T3 공통 필요경비 4,000,000", [gift(45_000), buy(20_000)], 4_000_000, [[3_000_000, 3_000_000]], 5_100_000, true],
    // (35,000,000 − 13,000,000 − 2,500,000) × 20%
    ["T4 증여 두 건", [gift(45_000), gift(20_000)], 0, [[5_000_000, 5_000_000], [30_000_000, 8_000_000]], 3_900_000, false],
    ["T4 순서를 바꿔도", [gift(20_000), gift(45_000)], 0, [[30_000_000, 8_000_000], [5_000_000, 5_000_000]], 3_900_000, false],
    // (−5,000,000 + 30,000,000 − 2,500,000) × 20%
    ["T5 차익이 없는 증여 건", [gift(55_000), buy(20_000)], 0, [[0, 0]], 4_500_000, false],
    // 10,000,000 − 3,000,000 = 7,000,000 → (0 + 30,000,000 − 2,500,000) × 20%
    ["T7 증여자 자본적지출", [gift(40_000, 8_000_000, { donorCapitalExpenditure: 3_000_000 }), buy(20_000)], 0, [[7_000_000, 7_000_000]], 5_500_000, false],
    // (35,000,000 − 3,000,001 − 3,500,000 − 8,000,000 − 2,500,000) × 20% = 3,599,999.8 → 10원 미만 절사
    ["T9 끝수 1원", [gift(45_000), gift(20_000)], 3_000_001, [[3_500_000, 3_500_000], [28_499_999, 8_000_000]], 3_599_990, true],
  ];
  it.each(cases)("%s", (_, lots, actualExpenses, expectedCaps, tax, notice) => {
    const r = one(lots, { actualExpenses });
    expect(r.finalTax).toBe(tax);
    expect(split(lots, actualExpenses)).toBe(tax);
    expect(caps(r)).toEqual(expectedCaps);
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(unconfirmed(r)).toBe(notice);
  });

  it("T1 개별법도 같다", () => {
    const r = one([gift(45_000, 8_000_000, { id: "g" }), buy(20_000, { id: "b" })], {
      costAllocationMethod: "specific",
      transferLots: [sale("2026-04-20", 2_000, 50_000, { id: "t" })],
      specificMatchings: [{ transferLotId: "t", acquisitionLotId: "b", shareCount: 1_000 }, { transferLotId: "t", acquisitionLotId: "g", shareCount: 1_000 }],
    });
    expect(r.finalTax).toBe(5_500_000);
  });

  it("T6 다른 매수 건의 차손이 한도를 줄이지 않는다 — (−7,000,000 + 30,000,000 − 2,500,000) × 20% (종전 5,500,000)", () => {
    const lots = [gift(40_000), buy(59_000)];
    const r = calculateStockTransferTaxAggregate([item(lots), item([buy(20_000)])]);
    expect(r.totalFinalTax).toBe(4_100_000);
    expect(split([...lots, buy(20_000)])).toBe(4_100_000);
    // 첫 종목의 차손 7,000,000은 통산에 쓰인다 — 100,000,000 − 99,000,000 − 8,000,000
    expect(one(lots)).toMatchObject({ transferIncome: -7_000_000, expenses: 8_000_000, finalTax: 0 });
  });

  it("무작위 200건 — 차이는 종목을 합칠 때의 끝수(50원 이하)뿐이다", () => {
    let seed = 20270102;
    const rnd = (min: number, max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return min + (seed % (max - min + 1));
    };
    for (let n = 0; n < 200; n++) {
      const lots = Array.from({ length: rnd(2, 4) }, (_, k) => {
        const shareCount = rnd(1, 20) * 50;
        return k === 0 || rnd(0, 1) === 1
          ? gift(rnd(10, 55) * 1_000, rnd(0, 20) * 1_000_000, { shareCount, donorGiftTaxableValue: shareCount * 60_000, donorCapitalExpenditure: rnd(0, 3) * 1_000_000 })
          : buy(rnd(10, 60) * 1_000, { shareCount });
      });
      const expenses = rnd(0, 4) * 1_234_567;
      expect(Math.abs(one(lots, { actualExpenses: expenses }).finalTax - split(lots, expenses)), `#${n}`).toBeLessThanOrEqual(50);
    }
  });
});

describe("행이 갈리는 경우", () => {
  it("T8 1년이 지난 매도는 한도식에 넣지 않는다 — 25,000,000 − 22,500,000, 세액 (5,000,000 − 2,500,000) × 20% (종전 200,000)", () => {
    const r = one([gift(45_000)], { transferLots: [sale("2026-04-20", 500, 50_000), sale("2026-10-20", 500, 70_000)] });
    expect(r.finalTax).toBe(500_000);
    expect(r.carryoverDetail?.giftTaxCaps).toMatchObject([{ lotIndex: 0, saleAmount: 25_000_000, acquisitionAmount: 22_500_000, cap: 2_500_000, apportioned: 4_000_000, included: 2_500_000 }]);
  });
  it("같은 증여 건이 1년 안의 두 매도에 나뉘면 합쳐서 한도 하나다 — 차손 난 매도가 한도를 줄인다", () => {
    // 500주 × (60,000 − 45,000) + 500주 × (40,000 − 45,000) = 5,000,000 · 매매 30,000,000은 그대로
    const r = one([gift(45_000, 8_000_000, { id: "g" }), buy(20_000, { id: "b" })], {
      costAllocationMethod: "specific",
      transferLots: [sale("2026-04-20", 500, 60_000, { id: "a" }), sale("2026-05-20", 1_500, 40_000, { id: "c" })],
      specificMatchings: [{ transferLotId: "a", acquisitionLotId: "g", shareCount: 500 }, { transferLotId: "c", acquisitionLotId: "g", shareCount: 500 }, { transferLotId: "c", acquisitionLotId: "b", shareCount: 1_000 }],
    });
    expect(caps(r)).toEqual([[5_000_000, 5_000_000]]);
    expect(r.finalTax).toBe(3_500_000); // (0 + 20,000,000 − 2,500,000) × 20%
  });
  it("양도가액 합계 100,000,001 — 끝수 1원은 마지막 행(증여 건)에 들어가 한도 5,000,001", () => {
    const r = one([gift(45_000), buy(20_000)], {
      acquisitionActualInputMode: "lots",
      transferActualInputMode: "total",
      transferTotalPrice: 100_000_001,
    });
    expect(r.transferPrice).toBe(100_000_001);
    expect(caps(r)).toEqual([[5_000_001, 5_000_001]]);
    expect(r.finalTax).toBe(5_500_000);
  });
  it("T14 무상증자 100% — T1과 같다", () => {
    const r = one([gift(45_000), buy(20_000)], {
      transferLots: [sale("2026-04-20", 4_000, 25_000)],
      capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2025-12-01"), ratio: 1 }],
    });
    expect(caps(r)).toEqual([[5_000_000, 5_000_000]]);
    expect(r.finalTax).toBe(5_500_000);
  });
});

describe("「확인 필요」 조건", () => {
  it("T10 한도에 여유가 있으면 표시하지 않는다 — (60,000,000 − 4,000,000 − 8,000,000 − 2,500,000) × 20%", () => {
    const r = one([gift(20_000), buy(20_000)], { actualExpenses: 4_000_000 });
    expect(caps(r)).toEqual([[28_000_000, 8_000_000]]);
    expect(r.finalTax).toBe(9_100_000);
    expect(unconfirmed(r)).toBe(false);
  });
  it("T11 증여 건만 있으면 나눌 것이 없다 — 소득 0", () => {
    const r = one([gift(45_000)], { actualExpenses: 4_000_000 });
    expect(caps(r)).toEqual([[1_000_000, 1_000_000]]);
    expect(r).toMatchObject({ transferIncome: 0, finalTax: 0 });
    expect(unconfirmed(r)).toBe(false);
  });
  it("배제된 건도 「적용했을 때」를 본다 — 적용 5,100,000 · 미적용 6,700,000", () => {
    // 적용 (39,000,000 − 4,000,000 − 7,000,000 − 2,500,000) × 20% · 미적용 (40,000,000 − 4,000,000 − 2,500,000) × 20%
    const r = one([gift(41_000, 8_000_000, { perShareAcquisitionPrice: 40_000, donorGiftTaxableValue: 40_000_000 }), buy(20_000)], { actualExpenses: 4_000_000 });
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", appliedTotalTax: 5_100_000, excludedTotalTax: 6_700_000 });
    expect(r.carryoverDetail?.giftTaxCaps).toBeUndefined();
    expect(r.carryoverDetail?.units?.[0].giftTaxCap).toMatchObject({ cap: 7_000_000, included: 7_000_000, apportionUnconfirmed: true });
  });
  it("한도가 줄어 두 결정세액이 같아지면 적용한다 — 5,100,000 (종전 배제, 적용했을 때 4,100,000)", () => {
    const r = one([gift(45_000, 8_000_000, { perShareAcquisitionPrice: 48_000, donorGiftTaxableValue: 48_000_000 }), buy(20_000)], { actualExpenses: 4_000_000 });
    expect(r.finalTax).toBe(5_100_000);
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", appliedTotalTax: 5_100_000, excludedTotalTax: 5_100_000 });
  });
});

describe("의제취득일 전 매수 건의 ① 정산 · 이동평균", () => {
  const withOld = (o: Partial<StockTransferInput> = {}) =>
    one([buy(1_000, { acquisitionDate: D("1980-06-02") }), gift(45_000)], {
      marketType: "kospi",
      isMajorShareholder: true,
      selfShareRatio: 0.1,
      selfMarketCap: 10_000_000_000,
      transferLots: [sale("2026-04-20", 2_000, 50_000, { transferStdPricePerShare: 25_000 })],
      preDeemedLotClause1: "estimated",
      acquisitionDatePriceAvg1Month: 10_000, // ① 50,000 × 10,000 ÷ 25,000 = 20,000 · 개산공제 100,000
      actualExpenses: 4_000_000,
      ...o,
    });
  it("T12 선입선출 — ① 몫이 아닌 실비 2,000,000만 증여 건에 온다", () => {
    const r = withOld();
    expect(caps(r)).toEqual([[3_000_000, 3_000_000]]);
    expect(r.finalTax).toBe(5_480_000); // (30,000,000 − 100,000 + 5,000,000 − 2,000,000 − 3,000,000 − 2,500,000) × 20%
    // 실비를 어떻게 가르느냐에 따라 산입액이 1,000,000 ~ 5,000,000이다
    expect(r.carryoverDetail?.units?.[0].giftTaxCap).toMatchObject({ apportionUnconfirmed: true, apportionBasis: "shares" });
  });
  it("매도단가가 달라도 ① 몫은 주식수 비율이다 — 몫 2,000,000 · 한도 0 · 확인 필요(양도가액 비율이면 1,372,263)", () => {
    const r = withOld({
      transferLots: [sale("2026-04-20", 1_000, 90_000, { transferStdPricePerShare: 25_000 }), sale("2026-04-21", 1_000, 47_000, { transferStdPricePerShare: 25_000 })],
    });
    expect(r.finalTax).toBe(10_280_000); // (90,000,000 − 36,000,000 − 100,000 + 2,000,000 − 2,000,000 − 2,500,000) × 20%
    expect(r.carryoverDetail?.units?.[0].giftTaxCap).toMatchObject({ commonExpense: 2_000_000, cap: 0, included: 0, apportionUnconfirmed: true, apportionBasis: "shares" });
  });
  it("그 외 행이 더 있으면 주식수 비율로 가른 뒤 양도가액 비율로 나눈다", () => {
    const r = withOld({
      acquisitionLots: [buy(1_000, { acquisitionDate: D("1980-06-02") }), gift(45_000), buy(20_000, { acquisitionDate: D("2025-09-01") })],
      transferLots: [sale("2026-04-20", 3_000, 50_000, { transferStdPricePerShare: 25_000 })],
    });
    // 그 외 몫 4,000,000 − 1,333,333 = 2,666,667 → 증여 건 1,333,333
    expect(r.carryoverDetail?.units?.[0].giftTaxCap).toMatchObject({ commonExpense: 1_333_333, cap: 3_666_667, apportionUnconfirmed: true, apportionBasis: "shares_and_sale" });
  });
  it("실비가 없거나 한도에 여유가 있으면 ① 정산이 있어도 표시하지 않는다", () => {
    expect(unconfirmed(withOld({ actualExpenses: 0 }))).toBe(false);
    expect(unconfirmed(withOld({ acquisitionLots: [buy(1_000, { acquisitionDate: D("1980-06-02") }), gift(20_000)] }))).toBe(false);
  });
  it("T13 이동평균 — 정산한 필요경비 2,100,000을 모든 행에 나눈다", () => {
    const r = withOld({ costAllocationMethod: "moving_avg" });
    expect(caps(r)).toEqual([[16_450_000, 8_000_000]]); // 50,000,000 − 32,500,000 − 1,050,000
    expect(r.finalTax).toBe(4_480_000); // (35,000,000 − 2,100,000 − 8,000,000 − 2,500,000) × 20%
    expect(unconfirmed(r)).toBe(false);
  });
  it("이동평균 ① 정산 — 한도가 걸리면 두 비율을 함께 적는다", () => {
    const r = withOld({
      costAllocationMethod: "moving_avg",
      acquisitionLots: [buy(1_000, { acquisitionDate: D("1980-06-02") }), gift(45_000, 30_000_000, { perShareAcquisitionPrice: 80_000, donorGiftTaxableValue: 80_000_000 })],
    });
    expect(r.carryoverDetail?.units?.[0].giftTaxCap).toMatchObject({ cap: 16_450_000, included: 16_450_000, apportionUnconfirmed: true, apportionBasis: "shares_and_sale" });
  });
  it("T15 이동평균 — 취득가액은 실제로 뺀 평균단가 그대로다(설계서 §8 질문 1 미정 · 종전과 같은 4,900,000)", () => {
    const r = one([gift(45_000), buy(20_000)], { costAllocationMethod: "moving_avg" });
    expect(r.carryoverDetail?.giftTaxCaps).toMatchObject([{ acquisitionAmount: 32_500_000, cap: 17_500_000, included: 8_000_000, averageCost: true }]);
    expect(r.finalTax).toBe(4_900_000); // (35,000,000 − 8,000,000 − 2,500,000) × 20%
  });
  it("이동평균도 한도는 증여 건마다다 — 증여세 30,000,000이면 17,500,000까지, 세액 3,000,000 (종전 손계산 500,000)", () => {
    // 평가 80,000이면 미적용 차익이 0이라 적용이 남는다
    const r = one([gift(45_000, 30_000_000, { perShareAcquisitionPrice: 80_000, donorGiftTaxableValue: 80_000_000 }), buy(20_000)], { costAllocationMethod: "moving_avg" });
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", excludedTotalTax: 0 });
    expect(caps(r)).toEqual([[17_500_000, 17_500_000]]);
    expect(r.finalTax).toBe(3_000_000); // (35,000,000 − 17,500,000 − 2,500,000) × 20%
  });
});

describe("이동평균 · 증여 두 건 — 건별 산입액", () => {
  it("건별 산입액의 합이 종목 산입액이다 — 20,000,000 + 5,000,000, 세액 2,500,000", () => {
    const r = one([gift(20_000, 25_000_000), gift(40_000, 5_000_000)], { costAllocationMethod: "moving_avg" });
    // 평균 30,000 → 건마다 한도 20,000,000 · (40,000,000 − 25,000,000 − 2,500,000) × 20%
    expect(r.finalTax).toBe(2_500_000);
    expect(r.carryoverDetail?.giftTaxIncluded).toBe(25_000_000);
    expect(r.carryoverDetail?.units?.map((u) => [u.outcome, u.giftTaxCap?.included])).toEqual([["applied", 20_000_000], ["applied", 5_000_000]]);
    // 켰을 때와 껐을 때의 종목 산입액 차이 — 다른 건의 산입액이 움직인 금액까지 들어 있다
    expect(r.carryoverDetail?.units?.map((u) => u.figures.applied.giftTax)).toEqual([25_000_000, 15_000_000]);
  });
});

describe("capLotGiftTax — 나누기", () => {
  const row = (saleShares: number, price: number, o: Partial<MatchedSubLot> = {}) => ({ saleShares, perShareSalePrice: price, perLotGain: saleShares * price, ...o }) as MatchedSubLot;
  const g = (lotIndex: number) => ({ carryoverLotIndex: lotIndex, carryoverExpense: { donorCapex: 0, giftTax: 1 } });
  it("나눈 몫의 합은 총액과 같고 끝수는 마지막 행에 들어간다", () => {
    const r = capLotGiftTax({ matched: [row(1, 1, g(0)), row(1, 1, g(1)), row(1, 1, g(2))], commonExpenses: 100, donorCapexDeducted: true, averageCost: false });
    expect(r.map((c) => c.commonExpense)).toEqual([33, 33, 34]);
  });
  it("양도가액이 0이면 나누지 않고, 자본적지출이 필요경비에 안 들어갔으면 빼지 않는다", () => {
    expect(capLotGiftTax({ matched: [row(1, 0, g(0))], commonExpenses: 100, donorCapexDeducted: true, averageCost: false })[0].commonExpense).toBe(0);
    const capex = row(1, 1_000, { carryoverLotIndex: 0, carryoverExpense: { donorCapex: 300, giftTax: 5_000 } });
    const cap = (donorCapexDeducted: boolean) => capLotGiftTax({ matched: [capex], commonExpenses: 0, donorCapexDeducted, averageCost: false })[0].cap;
    expect([cap(true), cap(false)]).toEqual([700, 1_000]);
  });
});
