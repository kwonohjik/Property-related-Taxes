/**
 * 단기(30%)·장기(누진) 매수 건이 섞인 대주주 종목 — 증여 건에 딸린 필요경비는 그 건의 행에서 뺀다 (결정 Q-24)
 *
 * 설계서: docs/02-design/features/stock-mixed-holding-expense.design.md §5
 * 공통: 코스닥 대주주 · 중소기업 외 · 양도 2026-04-20(50,000) · 건마다 1,000주 · 선입선출 · 기본공제 2,500,000(같은 날은 단기분부터)
 *   증여 2025-08-04(평가 60,000, 증여자 취득 2015-03-02 → 장기), 증여세 8,000,000 ÷ 과세가액 60,000,000
 *   매매 2025-09-01 20,000 → 단기, 차익 30,000,000
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { withLotDeducted } from "@/lib/tax-engine/stock-transfer/stock-carryover-gift-tax-cap";
import type { AcquisitionLot, CarryoverGiftTaxCap, MatchedSubLot, StockTransferInput, TransferLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { D, stock } from "./carryover-97-2-fixtures";
import { ratio } from "./fb-97-2-4-stock-fixtures";

const gift = (donor: number, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D("2025-08-04"),
  shareCount: 1_000,
  perShareAcquisitionPrice: 60_000,
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: D("2015-03-02"),
  donorAcquisitionPrice: donor,
  donorRelation: "spouse",
  donorDeceased: false,
  donorGiftTaxAmount: 8_000_000,
  donorGiftTaxableValue: 60_000_000,
  ...o,
});
const buy = (date: string, price: number, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D(date),
  shareCount: 1_000,
  perShareAcquisitionPrice: price,
  acquisitionCause: "purchase",
  ...o,
});
const shortBuy = (price = 20_000, o: Partial<AcquisitionLot> = {}) => buy("2025-09-01", price, o);
const longBuy = (price = 20_000, o: Partial<AcquisitionLot> = {}) => buy("2024-01-02", price, o);
const sale = (date: string, shareCount: number, price = 50_000, o: Partial<TransferLot> = {}): TransferLot => ({
  transferDate: D(date),
  shareCount,
  perShareTransferPrice: price,
  ...o,
});
const item = (acquisitionLots: AcquisitionLot[], o: Partial<StockTransferInput> = {}): StockTransferInput => {
  const transferLots = o.transferLots ?? [sale("2026-04-20", acquisitionLots.reduce((s, l) => s + l.shareCount, 0))];
  return stock({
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
const many = (items: StockTransferInput[]) => calculateStockTransferTaxAggregate(items).totalFinalTax;
/** 매수 건마다 종목을 나눈 신고 */
const split = (lots: AcquisitionLot[], o: Partial<StockTransferInput> = {}) => many(lots.map((l) => item([l], o)));

const T2 = () => [gift(30_000), shortBuy()];

describe("한 종목 = 매수 건마다 나눈 종목", () => {
  const cases: [string, AcquisitionLot[], number][] = [
    // (30,000,000 − 2,500,000) × 30% + (5,000,000 − 증여세 5,000,000)
    ["T1 증여자 45,000 (종전 7,821,420)", [gift(45_000), shortBuy()], 8_250_000],
    // 27,500,000 × 30% + (20,000,000 − 8,000,000) × 20%
    ["T2 증여자 30,000 (종전 10,170,000)", T2(), 10_650_000],
    // 27,500,000 × 30% + 9,000,000 × 20%
    ["T3 증여자 자본적지출 3,000,000 (종전 9,390,000)", [gift(30_000, { donorCapitalExpenditure: 3_000_000 }), shortBuy()], 10_050_000],
    // 증여 건 2,000,000 − 5,000,000 = 차손 3,000,000 → (30,000,000 − 3,000,000 − 2,500,000) × 30%
    ["T4 자본적지출로 차손이 난 증여 건 (종전 7,181,250)", [gift(48_000, { donorCapitalExpenditure: 5_000_000 }), shortBuy()], 7_350_000],
    // (30,000,000 − 5,000,000 − 2,500,000) × 30%
    ["T5 처음부터 차손인 증여 건 (불변)", [gift(55_000), shortBuy()], 6_750_000],
    // 증여 건이 단기: (12,000,000 − 2,500,000) × 30% + 30,000,000 × 20%
    ["T6 증여 건이 단기 · 매매 건이 장기 (종전 9,330,000)", [gift(30_000, { donorAcquisitionDate: D("2025-06-01") }), longBuy()], 8_850_000],
    // 27,500,000 × 30% + (12,000,000 + 0) × 20%
    ["T7 증여 두 건 (종전 9,940,900)", [gift(30_000), gift(45_000), shortBuy()], 10_650_000],
  ];
  it.each(cases)("%s", (_, lots, tax) => {
    expect(one(lots).finalTax).toBe(tax);
    expect(split(lots)).toBe(tax);
  });

  it("T8 개별법 — T2와 같다", () => {
    const r = one([gift(30_000, { id: "g" }), shortBuy(20_000, { id: "b" })], {
      costAllocationMethod: "specific",
      transferLots: [sale("2026-04-20", 2_000, 50_000, { id: "t" })],
      specificMatchings: [{ transferLotId: "t", acquisitionLotId: "b", shareCount: 1_000 }, { transferLotId: "t", acquisitionLotId: "g", shareCount: 1_000 }],
    });
    expect(r.finalTax).toBe(10_650_000);
  });

  it("T9 무상증자 100% — T2와 같다", () => {
    const r = one(T2(), {
      transferLots: [sale("2026-04-20", 4_000, 25_000)],
      capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2025-12-01"), ratio: 1 }],
    });
    expect(r.finalTax).toBe(10_650_000);
  });

  it("T10 한 증여 건이 단기·장기 행에 걸치면 산입한 증여세는 행마다 남은 차익까지만 뺀다 (종전 10,650,000)", () => {
    // 한도 10,000,000 → 비율대로면 5,000,000씩이지만 단기 행의 차익은 2,500,000이다. 넘친 2,500,000은 장기 행(차익 7,500,000)에서 뺀다
    // (40,000,000 − 2,500,000) × 30%
    const sold = gift(45_000, { donorAcquisitionDate: D("2025-06-01"), donorGiftTaxAmount: 15_000_000 });
    const half = { ...sold, shareCount: 500, donorGiftTaxAmount: 7_500_000, donorGiftTaxableValue: 30_000_000 };
    const [first, second] = [sale("2026-03-05", 500, 50_000), sale("2026-06-20", 1_500, 60_000)];
    const r = one([sold, shortBuy()], { transferLots: [first, second] });
    expect(r.lotMatchingDetail?.matched.map((m) => m.carryoverExpense?.deducted)).toEqual([2_500_000, 7_500_000, undefined]);
    expect(r.finalTax).toBe(11_250_000);
    // 같은 증여를 500주씩 두 줄로 · 세 종목으로 나누어 넣어도 같다
    expect(one([half, half, shortBuy()], { transferLots: [first, second] }).finalTax).toBe(11_250_000);
    const items = [item([half], { transferLots: [first] }), item([half], { transferLots: [{ ...second, shareCount: 500 }] }), item([shortBuy()], { transferLots: [{ ...second, shareCount: 1_000 }] })];
    expect(many(items)).toBe(11_250_000);
  });

  it("T11 매도일별 기본공제 — 첫 매도(증여 건)의 순차익이 0이라 다음 매도인 단기분에서 뺀다 (종전 14,269,230)", () => {
    // 27,500,000 × 30% + 30,000,000 × 20%
    const lots = [gift(45_000, { id: "g" }), shortBuy(20_000, { id: "s" }), longBuy(20_000, { id: "l" })];
    const dates = ["2026-03-05", "2026-04-20", "2026-06-20"];
    const r = one(lots, {
      costAllocationMethod: "specific",
      transferLots: dates.map((d, i) => sale(d, 1_000, 50_000, { id: `t${i}` })),
      specificMatchings: lots.map((l, i) => ({ transferLotId: `t${i}`, acquisitionLotId: l.id!, shareCount: 1_000 })),
    });
    expect(r.finalTax).toBe(14_250_000);
    expect(many(lots.map((l, i) => item([l], { transferLots: [sale(dates[i], 1_000)] })))).toBe(14_250_000);
  });

  it("T12 누진 3억 구간 (종전 292,250,000)", () => {
    // 597,500,000 × 30% + (520,000,000 × 25% − 15,000,000)
    const lots = [gift(20_000, { shareCount: 20_000, donorGiftTaxAmount: 80_000_000, donorGiftTaxableValue: 1_200_000_000 }), shortBuy(20_000, { shareCount: 20_000 })];
    expect(one(lots).finalTax).toBe(294_250_000);
    expect(split(lots)).toBe(294_250_000);
  });

  it("무작위 200건(증여 1건을 매도일 둘에 걸쳐 판다) — 한 줄로 넣든 매도일마다 나누어 넣든 같다", () => {
    let seed = 20270102;
    const rnd = (min: number, max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return min + ((seed >> 8) % (max - min + 1));
    };
    let compared = 0;
    for (let n = 0; n < 200; n++) {
      const tax = rnd(0, 20) * 1_000_000;
      const sold = gift(rnd(20, 60) * 1_000, { donorAcquisitionDate: D("2025-06-01"), donorGiftTaxAmount: tax });
      const half = { ...sold, shareCount: 500, donorGiftTaxAmount: tax / 2, donorGiftTaxableValue: 30_000_000 };
      const transferLots = [sale("2026-03-05", 500, rnd(40, 70) * 1_000), sale("2026-06-20", 1_500, rnd(40, 70) * 1_000)];
      const buyLot = shortBuy(rnd(10, 60) * 1_000);
      const whole = one([sold, buyLot], { transferLots });
      const halves = one([half, half, buyLot], { transferLots });
      // 한도가 건 단위라(Q-23) 산입액 자체가 달라지는 경우는 비교 대상이 아니다
      if (whole.transferIncome !== halves.transferIncome) continue;
      compared++;
      expect(Math.abs(whole.finalTax - halves.finalTax), `#${n}`).toBeLessThanOrEqual(50);
    }
    expect(compared).toBeGreaterThan(100);
  });

  it("무작위 200건(공통 필요경비 없음 · 매도 하루) — 차이는 10원 미만을 버리는 횟수(50원 이하)뿐이다", () => {
    let seed = 20270102;
    const rnd = (min: number, max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return min + (seed % (max - min + 1));
    };
    for (let n = 0; n < 200; n++) {
      const lots = Array.from({ length: rnd(2, 4) }, (_, k) => {
        const shareCount = rnd(1, 20) * 50;
        if (k === 0 || rnd(0, 2) === 0) {
          return gift(rnd(10, 55) * 1_000, {
            shareCount,
            donorGiftTaxAmount: rnd(0, 20) * 1_000_000,
            donorGiftTaxableValue: shareCount * 60_000,
            donorCapitalExpenditure: rnd(0, 3) * 1_000_000,
            donorAcquisitionDate: D(rnd(0, 1) ? "2015-03-02" : "2025-06-01"),
          });
        }
        return (rnd(0, 1) ? shortBuy : longBuy)(rnd(10, 60) * 1_000, { shareCount });
      });
      expect(Math.abs(one(lots).finalTax - split(lots)), `#${n}`).toBeLessThanOrEqual(50);
    }
  });
});

describe("이어지는 계산", () => {
  it("T13 종목 공통 필요경비는 종전처럼 차익 비율이다 — 순차익 30,000,000 : 12,000,000 (종전 9,130,000)", () => {
    // 소득 38,000,000, 단기 floor(38,000,000 × 30 ÷ 42) = 27,142,857 → 24,642,857 × 30% + 10,857,143 × 20%
    expect(one(T2(), { actualExpenses: 4_000_000 }).finalTax).toBe(9_564_280);
  });

  it("T14 적용 여부 비교 — 적용 10,650,000 > 배제 10,500,000이라 적용한다 (종전 배제)", () => {
    // 배제: (7,500,000 + 30,000,000 − 2,500,000) × 30%
    const r = one([gift(30_000, { perShareAcquisitionPrice: 42_500, donorGiftTaxableValue: 42_500_000 }), shortBuy()]);
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", appliedTotalTax: 10_650_000, excludedTotalTax: 10_500_000 });
    expect(r.finalTax).toBe(10_650_000);
  });

  it("T15 적용 여부 비교 — 적용 8,850,000 < 배제 9,150,000이라 배제한다 (종전 적용 9,330,000)", () => {
    // 배제: (13,000,000 − 2,500,000) × 30% + 30,000,000 × 20%
    const r = one([gift(30_000, { donorAcquisitionDate: D("2025-06-01"), perShareAcquisitionPrice: 37_000, donorGiftTaxableValue: 37_000_000 }), longBuy()]);
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", appliedTotalTax: 8_850_000, excludedTotalTax: 9_150_000 });
    expect(r.finalTax).toBe(9_150_000);
  });

  it("T16 다른 종목의 단기 차손 20,000,000 (종전 4,170,000)", () => {
    // (30,000,000 − 20,000,000 − 2,500,000) × 30% + 12,000,000 × 20%
    const loss = shortBuy(70_000);
    expect(many([item(T2()), item([loss])])).toBe(4_650_000);
    expect(split([...T2(), loss])).toBe(4_650_000);
  });

  it("T17 다른 종목의 장기 차손 10,000,000 (종전 8,170,000)", () => {
    // 27,500,000 × 30% + (12,000,000 − 10,000,000) × 20%
    const loss = longBuy(60_000);
    expect(many([item(T2()), item([loss])])).toBe(8_650_000);
    expect(split([...T2(), loss])).toBe(8_650_000);
  });

  it("세율이 하나인 종목도 매도일별 몫은 순차익이다 — 다음 매도인 중소기업 종목에서 기본공제 (종전 8,500,000)", () => {
    // 비대주주 20% 종목 30,000,000 × 20% + 중소기업 10% 종목 (30,000,000 − 2,500,000) × 10%
    const minor = { marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000 } as const;
    const sme = item([longBuy()], { ...minor, isSmallMediumEnterprise: true });
    const mixed = item([gift(45_000, { id: "g" }), longBuy(20_000, { id: "b" })], {
      ...minor,
      costAllocationMethod: "specific",
      transferLots: [sale("2026-03-05", 1_000, 50_000, { id: "a" }), sale("2026-06-20", 1_000, 50_000, { id: "c" })],
      specificMatchings: [{ transferLotId: "a", acquisitionLotId: "g", shareCount: 1_000 }, { transferLotId: "c", acquisitionLotId: "b", shareCount: 1_000 }],
    });
    expect(many([mixed, sme])).toBe(8_750_000);
  });

  it("T18 과소신고 가산세 — 10,650,000 × 10% (종전 1,017,000)", () => {
    expect(one(T2(), { filingViolation: "under_report" }).underReportPenalty).toBe(1_065_000);
  });

  const withOld = (o: Partial<StockTransferInput> = {}) =>
    one([buy("1980-06-01", 1_000), ...T2()], {
      marketType: "kospi",
      transferLots: [sale("2026-04-20", 3_000, 50_000, { transferStdPricePerShare: 25_000 })],
      preDeemedLotClause1: "estimated",
      acquisitionDatePriceAvg1Month: 10_000, // ① 50,000 × 10,000 ÷ 25,000 = 20,000 · 개산공제 100,000
      ...o,
    });
  it("T19 의제취득일 전 매수 건의 ① 정산 (종전 16,329,620)", () => {
    // 27,500,000 × 30% + (30,000,000 − 100,000 + 12,000,000) × 20%
    expect(withOld().finalTax).toBe(16_630_000);
  });
  it("T19 + 증여자 자본적지출 3,000,000 — 증여 건에서 한 번만 뺀다", () => {
    // 27,500,000 × 30% + (29,900,000 + 20,000,000 − 3,000,000 − 8,000,000) × 20%
    const lots = [buy("1980-06-01", 1_000), gift(30_000, { donorCapitalExpenditure: 3_000_000 }), shortBuy()];
    expect(withOld({ acquisitionLots: lots }).finalTax).toBe(16_030_000);
  });
  it("T19 + 공통 필요경비 4,000,000 — ① 몫이 아닌 2,666,667을 주식수 비율로 나눈다(기존 결정 A안)", () => {
    // 단기 30,000,000 − 1,333,333 − 2,500,000 = 26,166,667 × 30% + 장기 (69,233,333 − 28,666,667) × 20%
    expect(withOld({ actualExpenses: 4_000_000 }).finalTax).toBe(15_963_330);
  });

  it("T20 가업상속 매수 건이 함께 있는 종목 (종전 15,330,000)", () => {
    // 의제 취득가액 10,000 × 1/2 + 40,000 × 1/2 = 25,000 → 27,500,000 × 30% + (25,000,000 + 12,000,000) × 20%
    const inherited = buy("2024-03-01", 40_000, {
      acquisitionCause: "inheritance",
      familyBusinessInheritance: { decedentAcquisitionPricePerShare: 10_000, fbRateBasis: ratio(1, 2) },
    });
    expect(one([inherited, ...T2()], { marketType: "unlisted" }).finalTax).toBe(15_650_000);
  });

  it("이동평균 — 단가는 그대로 두고 딸린 필요경비만 그 행에서 뺀다 (종전 9,750,000 · 6,000,000)", () => {
    // 평균 25,000: (25,000,000 − 2,500,000) × 30% + (25,000,000 − 8,000,000) × 20%
    expect(one(T2(), { costAllocationMethod: "moving_avg" }).finalTax).toBe(10_150_000);
    // 평균 32,500: (17,500,000 − 2,500,000) × 30% + (17,500,000 − 8,000,000) × 20%
    expect(one([gift(45_000), shortBuy()], { costAllocationMethod: "moving_avg" }).finalTax).toBe(6_400_000);
  });
});

describe("바뀌지 않는 것", () => {
  const plain = () => [longBuy(30_000), shortBuy()];
  it.each<[string, () => AcquisitionLot[], Partial<StockTransferInput>, number]>([
    // 27,500,000 × 30% + 20,000,000 × 20%
    ["N1 이월과세 없음", plain, {}, 12_250_000],
    // 소득 46,000,000, 단기 × 3/5 = 27,600,000 → 25,100,000 × 30% + 18,400,000 × 20%
    ["N2 N1 + 공통 필요경비 4,000,000", plain, { actualExpenses: 4_000_000 }, 11_210_000],
    // 평균 25,000 → 군마다 23,000,000: 20,500,000 × 30% + 23,000,000 × 20%
    ["N3 N2 이동평균", plain, { actualExpenses: 4_000_000, costAllocationMethod: "moving_avg" }, 10_750_000],
    // (42,000,000 − 2,500,000) × 20%
    ["N4 T2 중소기업", T2, { isSmallMediumEnterprise: true }, 7_900_000],
    // (12,000,000 + 30,000,000 − 2,500,000) × 20%
    ["N5 모두 장기", () => [gift(30_000), longBuy()], {}, 7_900_000],
    // 같은 소득 × 30%
    ["N5 모두 단기", () => [gift(30_000, { donorAcquisitionDate: D("2025-06-01") }), shortBuy()], {}, 11_850_000],
  ])("%s", (_, lots, o, tax) => {
    expect(one(lots(), o).finalTax).toBe(tax);
  });

  it("매칭 표의 차익은 필요경비를 빼기 전 금액 그대로다", () => {
    expect(one(T2()).lotMatchingDetail).toMatchObject({ shortTermGain: 30_000_000, longTermGain: 20_000_000, totalGain: 50_000_000 });
  });
});

describe("T21 withLotDeducted — 행에서 실제로 뺀 금액", () => {
  const row = (carryoverLotIndex: number | undefined, giftTax: number, { gain = 1_000, donorCapex = 0 } = {}) =>
    ({ perLotGain: gain, saleAmount: 1_000, ...(carryoverLotIndex === undefined ? {} : { carryoverLotIndex, carryoverExpense: { donorCapex, giftTax } }) }) as MatchedSubLot;
  const cap = (lotIndex: number, apportioned: number, included: number, commonExpense = 0) => ({ lotIndex, apportioned, included, commonExpense }) as CarryoverGiftTaxCap;
  const deducted = (rows: MatchedSubLot[]) => rows.map((m) => m.carryoverExpense?.deducted);

  it("산입액을 행 증여세 비율로 나누고 끝수는 마지막 행 — 몫의 합은 산입액이다", () => {
    const rows = [row(0, 100), row(1, 50), row(0, 100), row(undefined, 0), row(0, 100)];
    const out = withLotDeducted(rows, [cap(0, 300, 100), cap(1, 50, 50)], true);
    expect(deducted(out)).toEqual([33, 50, 33, undefined, 34]);
    expect(deducted(rows)).toEqual([undefined, undefined, undefined, undefined, undefined]); // 입력은 그대로
  });
  it("자본적지출은 필요경비에 들어갔을 때만 뺀다 — 증여세가 없어도 뺀다", () => {
    const rows = [row(0, 100, { donorCapex: 7 }), row(1, 0, { donorCapex: 5 })];
    expect(deducted(withLotDeducted(rows, [cap(0, 100, 60)], true))).toEqual([67, 5]);
    expect(deducted(withLotDeducted(rows, [cap(0, 100, 60)], false))).toEqual([60, 0]);
  });
  it("행에 남은 차익을 넘는 금액은 같은 증여 건의 다른 행에 다시 증여세 비율로 나눈다", () => {
    // 100씩 → 첫 행 10에서 멈추고 90을 1:1로 → 145씩인데 둘째 행은 120에서 멈춘다 → 나머지는 마지막 행
    const rows = [row(0, 100, { gain: 10 }), row(0, 100, { gain: 120 }), row(0, 100)];
    expect(deducted(withLotDeducted(rows, [cap(0, 300, 300)], true))).toEqual([10, 120, 170]);
    // 다른 증여 건의 여유는 쓰지 않는다 · 차손 행에서는 빼지 않는다
    const loss = [row(0, 100, { gain: -50 }), row(1, 100), row(0, 100)];
    expect(deducted(withLotDeducted(loss, [cap(0, 200, 200), cap(1, 100, 100)], true))).toEqual([0, 100, 200]);
  });
  it("남은 차익은 증여자 자본적지출을 뺀 금액이다 — 필요경비에 들어갔을 때만", () => {
    const rows = [row(0, 100, { gain: 100, donorCapex: 40 }), row(0, 100)];
    expect(deducted(withLotDeducted(rows, [cap(0, 200, 200)], true))).toEqual([100, 140]);
    expect(deducted(withLotDeducted(rows, [cap(0, 200, 200)], false))).toEqual([100, 100]);
  });
  it("안분 증여세가 0원인 행에만 여유가 남아도 산입액을 다 나눈다", () => {
    expect(deducted(withLotDeducted([row(0, 100, { gain: 30 }), row(0, 0)], [cap(0, 100, 100)], true))).toEqual([30, 70]);
  });
});
