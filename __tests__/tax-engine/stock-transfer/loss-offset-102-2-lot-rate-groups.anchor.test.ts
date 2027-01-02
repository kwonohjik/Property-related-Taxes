/**
 * anchor ST-41 — 다종목 통산은 (종목, 세율군) 단위 (영 §167의2① · 법 §102②)
 * anchor ST-43(+N-12) — 기본공제는 먼저 «매도»한 자산부터, 같은 날은 세액이 낮은 순서 (법 §103②)
 *
 * 설계: docs/02-design/features/stock-review-high-B.engine.design.md §4.3 · report.md ST-43·N-12
 * 전부 비상장 비중소 대주주. 단기 30% · 장기 20% (과세표준 3억 이하). 폼 → ④ → route.
 * 기대값은 손계산이며 각 케이스 옆에 식을 적었다.
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { majorForm, post } from "./carryover-route-fixture";

const LONG = "2024-01-10"; // 2026년 양도 기준 1년 이상
const SHORT = "2026-01-05"; // 1년 미만
const SALE = "2026-06-01";

/** [취득일, 1주당 취득가] — 1,000주 */
type Buy = [date: string, price: number];
/** [양도일, 주식수, 1주당 양도가] */
type Sell = [date: string, shares: number, price: number];

/** 분할 종목. `match`가 있으면 개별법 — [매도 순번, 매수 순번, 주식수] */
function split(
  buys: Buy[],
  sells: Sell[],
  match?: [number, number, number][],
  o: Partial<StockTransferFormData> = {},
): StockTransferFormData {
  return majorForm({
    lotsMode: "split",
    costAllocationMethod: match ? "specific" : "fifo",
    acquisitionLots: buys.map(([date, price], i) => ({
      ...createEmptyAcquisitionLot(),
      id: `a${i}`,
      acquisitionDate: date,
      shareCount: "1000",
      perShareAcquisitionPrice: String(price),
    })),
    transferLots: sells.map(([date, shares, price], i) => ({
      id: `t${i}`,
      transferDate: date,
      shareCount: String(shares),
      perShareTransferPrice: String(price),
    })),
    specificMatchings: (match ?? []).map(([t, a, n]) => ({
      transferLotId: `t${t}`,
      acquisitionLotId: `a${a}`,
      shareCount: String(n),
    })),
    ...o,
  });
}

/** 단건 1,000주 */
const one = (acq: string, buy: number, sell: number, date = SALE) =>
  majorForm({
    acquisitionDate: acq,
    transferDate: date,
    shareCount: "1000",
    perShareAcquisitionPrice: String(buy),
    perShareTransferPrice: String(sell),
  });

const aggregate = (...forms: StockTransferFormData[]) =>
  post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });
const single = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));

/** 세율군 행의 항등식 — 이익 행은 흡수만큼 줄고, 차손 행은 내보낸 것 + 소멸 = 차손 */
function expectPartIdentity(r: StockTransferResult) {
  for (const p of r.lossOffsetParts ?? []) {
    if (p.incomeBefore >= 0) {
      expect(p.incomeAfter).toBe(p.incomeBefore - p.fromSameGroup - p.fromOtherGroup);
    } else {
      expect(p.incomeAfter).toBe(0);
      expect(p.incomeBefore + p.givenAway + p.expired).toBe(0);
    }
  }
}
/** 종목 행 — 통산 후 = 통산 전 − 흡수 + 내보냄 + 소멸 (신고서 18 → 19) */
function expectItemIdentity(r: StockTransferResult) {
  expect(r.transferIncome).toBe(
    r.transferIncomeBeforeOffset! -
      (r.lossOffsetFromSameGroup ?? 0) -
      (r.lossOffsetFromOtherGroup ?? 0) +
      (r.lossOffsetGivenAway ?? 0) +
      (r.lossOffsetExpired ?? 0),
  );
}

describe("ST-41 — (종목, 세율군) 통산", () => {
  // A: 장기 +1억 · 단기 +1억 / B: 단기 −1억
  const A = split([[LONG, 100_000], [SHORT, 100_000]], [[SALE, 2000, 200_000]]);
  const B = one(SHORT, 200_000, 100_000);

  it("41-a 단기 차손은 혼합 종목의 단기분에서 먼저 — (1억 − 250만) × 20% = 19,500,000", async () => {
    const r = await aggregate(A, B);
    const [a, b] = r.items as StockTransferResult[];
    expect(r.totalCalculatedTax).toBe(19_500_000);
    expect(a.calculatedTax).toBe(19_500_000);
    expect(a.lossOffsetFromSameGroup).toBe(100_000_000);
    expect(a.lossOffsetFromOtherGroup).toBe(0);
    expect(a.lossOffsetParts).toEqual([
      { holding: "short", incomeBefore: 100_000_000, fromSameGroup: 100_000_000, fromOtherGroup: 0, givenAway: 0, expired: 0, incomeAfter: 0 },
      { holding: "long", incomeBefore: 100_000_000, fromSameGroup: 0, fromOtherGroup: 0, givenAway: 0, expired: 0, incomeAfter: 100_000_000 },
    ]);
    expect(b.lossOffsetGivenAway).toBe(100_000_000);
    expect(b.lossOffsetParts).toBeUndefined();
    expect(r.lossOffset.stock).toEqual({ totalOffset: 100_000_000, unusedLoss: 0 });
    r.items.forEach(expectItemIdentity);
    expectPartIdentity(a);
  });

  it("41-a′ 필요경비 200만 — 단기 9,900만 흡수 뒤 남은 100만은 장기에서, (9,800만 − 250만) × 20% = 19,100,000", async () => {
    const r = await aggregate(
      split([[LONG, 100_000], [SHORT, 100_000]], [[SALE, 2000, 200_000]], undefined, { actualExpenses: "2000000" }),
      B,
    );
    expect(r.totalCalculatedTax).toBe(19_100_000);
    expect(r.items[0].lossOffsetFromSameGroup).toBe(99_000_000);
    expect(r.items[0].lossOffsetFromOtherGroup).toBe(1_000_000);
    r.items.forEach(expectItemIdentity);
  });

  // 병: 장기 +8,000만 · 단기 −6,000만 / 정: 단기 +6,000만
  const C = split([[LONG, 100_000], [SHORT, 240_000]], [[SALE, 2000, 180_000]]);

  it("41-b 혼합 종목의 단기 차손이 다른 종목 단기 이익으로 — (8,000만 − 250만) × 20% = 15,500,000", async () => {
    const r = await aggregate(C, one(SHORT, 100_000, 160_000));
    expect(r.totalCalculatedTax).toBe(15_500_000);
    const [c, d] = r.items as StockTransferResult[];
    expect(c.transferIncomeBeforeOffset).toBe(20_000_000);
    expect(c.transferIncome).toBe(80_000_000);
    expect(c.lossOffsetGivenAway).toBe(60_000_000);
    expect(d.lossOffsetFromSameGroup).toBe(60_000_000);
    r.items.forEach(expectItemIdentity);
    expectPartIdentity(c);
  });

  it("41-c 단기 매수 건만 판 개별법 종목은 30% 군 — (8,000만 − 250만) × 30% + 2,000만 × 20% = 27,250,000", async () => {
    const I = split([[LONG, 100_000], [SHORT, 100_000]], [[SALE, 1000, 180_000]], [[0, 1, 1000]]);
    const r = await aggregate(I, one(LONG, 160_000, 100_000), one(LONG, 100_000, 180_000));
    expect(r.totalCalculatedTax).toBe(27_250_000);
  });

  it("41-d 같은 날 혼합 2군 — 통산 후 공제는 30%분부터: 1,750만 × 30% + 8,000만 × 20% = 21,250,000", async () => {
    const E = split([[LONG, 100_000], [SHORT, 100_000]], [[SALE, 2000, 180_000]]);
    const r = await aggregate(E, one(SHORT, 180_000, 120_000));
    expect(r.totalCalculatedTax).toBe(21_250_000);
    expect(r.items[0].calculatedTax).toBe(21_250_000);
    expect(r.items[0].basicDeduction).toBe(2_500_000);
    expect(r.items[0].taxBase).toBe(97_500_000);
  });

  it("41-e 혼합 종목 1건 — (2,000만 − 250만) × 20% = 3,500,000 불변", async () => {
    expect((await single(C)).calculatedTax).toBe(3_500_000);
  });

  it("41-e′ 종목 간 통산이 없으면 echo 없음", async () => {
    const r = await aggregate(
      split([[LONG, 100_000], [SHORT, 100_000]], [[SALE, 2000, 180_000]]),
      one(SHORT, 100_000, 160_000),
    );
    expect(r.lossOffset).toBeUndefined();
    expect(r.items[0].lossOffsetFromSameGroup).toBeUndefined();
    expect(r.items[0].lossOffsetParts).toBeUndefined();
  });

  it("41-h 두 종목이 서로 주고받음 — (2,000만 − 250만) × 30% + 2,000만 × 20% = 9,250,000", async () => {
    // A: 단기 +5,000만 · 장기 −3,000만 / B: 단기 −3,000만 · 장기 +5,000만
    const r = await aggregate(
      split([[LONG, 130_000], [SHORT, 50_000]], [[SALE, 2000, 100_000]]),
      split([[LONG, 50_000], [SHORT, 130_000]], [[SALE, 2000, 100_000]]),
    );
    expect(r.totalCalculatedTax).toBe(9_250_000);
    expect(r.lossOffset.stock).toEqual({ totalOffset: 60_000_000, unusedLoss: 0 });
    for (const item of r.items as StockTransferResult[]) {
      expect(item.transferIncome).toBe(20_000_000);
      expect(item.lossOffsetFromSameGroup).toBe(30_000_000);
      expect(item.lossOffsetGivenAway).toBe(30_000_000);
      expectItemIdentity(item);
      expectPartIdentity(item);
    }
  });
});

describe("ST-43 — 한 종목 안 기본공제는 매도 순", () => {
  const buys: Buy[] = [[LONG, 100_000], [SHORT, 100_000]];
  const twice: Sell[] = [["2026-03-02", 1000, 200_000], [SALE, 1000, 200_000]];

  it.each([
    // (1억 − 250만) × 20% + 1억 × 30%
    ["P2a 장기를 먼저 매도", split(buys, twice), 49_500_000],
    // (1억 − 250만) × 30% + 1억 × 20%
    ["P2b 단기를 먼저 매도", split(buys, twice, [[0, 1, 1000], [1, 0, 1000]]), 49_250_000],
    ["P3 같은 날 — 30%분부터", split(buys, [[SALE, 2000, 200_000]]), 49_250_000],
    // 단기 +1,000만 먼저, 장기 +1.9억 나중: 750만 × 30% + 1.9억 × 20%
    [
      "04d 작은 단기 이익을 먼저",
      split(buys, [["2026-03-02", 1000, 110_000], [SALE, 1000, 290_000]], [[0, 1, 1000], [1, 0, 1000]]),
      40_250_000,
    ],
    // 단기 +100만 먼저(공제 100만), 남은 150만은 나중 장기에서: (1억 − 150만) × 20%
    [
      "첫 매도 소득이 250만 미만이면 다음 매도로",
      split(buys, [["2026-03-02", 1000, 101_000], [SALE, 1000, 200_000]], [[0, 1, 1000], [1, 0, 1000]]),
      19_700_000,
    ],
  ] as const)("%s", async (_l, form, tax) => {
    const r = await single(form);
    expect(r.calculatedTax).toBe(tax);
    expect(r.basicDeduction).toBe(2_500_000);
    // 다종목 경로(타 종목은 손익 0)도 같은 값
    const m = await aggregate(form, one(LONG, 100_000, 100_000));
    expect(m.totalCalculatedTax).toBe(tax);
  });
});

describe("N-12 — 다종목 공제 순서는 매도 건 단위", () => {
  const small: Buy[] = [[LONG, 100_000], [LONG, 100_000]];

  it("가(장기 02-10 +100만 · 06-10 +5,000만) + 나(단기 04-10 +5,000만) = 24,550,000", async () => {
    // 가 100만 → 나 150만: 5,000만 × 20% + 4,850만 × 30%
    const r = await aggregate(
      split(small, [["2026-02-10", 1000, 101_000], ["2026-06-10", 1000, 150_000]]),
      one(SHORT, 100_000, 150_000, "2026-04-10"),
    );
    expect(r.totalCalculatedTax).toBe(24_550_000);
    expect(r.items[0].basicDeduction).toBe(1_000_000);
    expect(r.items[1].basicDeduction).toBe(1_500_000);
    expect(r.basicDeductionByGroup.stock).toBe(2_500_000);
  });

  it("V10 가(장기 01-12 +100만 · 06-15 +6,000만) + 나(단기 03-16 +6,000만) = 29,550,000", async () => {
    // 5,850만 × 30% + 6,000만 × 20%
    const r = await aggregate(
      split(small, [["2026-01-12", 1000, 101_000], ["2026-06-15", 1000, 160_000]]),
      one(SHORT, 100_000, 160_000, "2026-03-16"),
    );
    expect(r.totalCalculatedTax).toBe(29_550_000);
  });

  it("같은 날은 30% 매도 건부터 — 두 혼합 종목의 단기분 100만씩, 나머지 50만은 장기", async () => {
    // 각 종목 단기 +100만 · 장기 +1억: (1억×2 − 50만) × 20%
    const mixed = () => split([[LONG, 100_000], [SHORT, 199_000]], [[SALE, 2000, 200_000]]);
    const r = await aggregate(mixed(), mixed());
    expect(r.totalCalculatedTax).toBe(39_900_000);
  });

  it("같은 날 매도 건이 많아 후보 한도를 넘어도 30% 매도 건부터 — 혼합 종목 12개", async () => {
    // 단기 (100만 × 12 − 250만) × 30% = 2,850,000 · 장기 12억 × 25% − 1,500만 = 285,000,000
    const forms = Array.from({ length: 12 }, () => split([[LONG, 100_000], [SHORT, 199_000]], [[SALE, 2000, 200_000]]));
    const r = await aggregate(...forms);
    expect(r.totalCalculatedTax).toBe(287_850_000);
  });
});
