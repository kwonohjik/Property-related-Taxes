/**
 * 주식 양도세 리뷰 I — 매수 건 배정의 날짜·수량(⑧·⑫)과 일자별 다건 자본조정 발생일 (ST-42·44·45·54)
 * 설계서 docs/02-design/features/stock-review-medium-I.design.md §1·§2. 비중소 상장 대주주 · 필요경비 0.
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { computeFormTransferPrice } from "@/lib/calc/stock-form-transfer-price";
import { validateStep1, validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "../tax-engine/stock-transfer/carryover-route-fixture";

type F = Partial<StockTransferFormData>;
type Sale = [id: string, date: string, shares: number, price: number];
type Match = [sale: string, lot: string, shares: number];
const lot = (id: string, date: string, shares: number, price: number): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(), id, acquisitionDate: date, shareCount: String(shares), perShareAcquisitionPrice: String(price),
});
const matchings = (m: Match[]) => m.map(([transferLotId, acquisitionLotId, n]) => ({ transferLotId, acquisitionLotId, shareCount: String(n) }));
const split = (acquisitionLots: AcquisitionLotForm[], sales: Sale[], o: F = {}) =>
  majorForm({
    marketType: "kospi", lotsMode: "split", costAllocationMethod: "fifo", acquisitionLots,
    transferLots: sales.map(([id, transferDate, n, p]) => ({ id, transferDate, shareCount: String(n), perShareTransferPrice: String(p) })),
    ...o,
  });
const lotsOnly = (acquisitionLots: AcquisitionLotForm[], [, transferDate, n, p]: Sale, o: F = {}) =>
  majorForm({
    marketType: "kospi", acquisitionActualInputMode: "lots", costAllocationMethod: "fifo", acquisitionDate: "2021-03-02",
    transferDate, shareCount: String(n), perShareTransferPrice: String(p), acquisitionLots, ...o,
  });
/** 같은 내용의 두 입력 방식 */
const both = [["분할", split], ["일자별 다건", lotsOnly]] as const;
const build = (mode: (typeof both)[number][1], l: AcquisitionLotForm[], sale: Sale, o: F = {}) =>
  mode === split ? split(l, [sale], o) : lotsOnly(l, sale, o);
const specific = (m: Match[]): F => ({ costAllocationMethod: "specific", specificMatchings: matchings(m) });
const adjust = (type: string, eventDate: string, ratio: string): F => ({ capitalAdjustments: [{ id: "c", type, eventDate, ratio }] as never });
const BONUS = adjust("bonus_capital_reserve", "2023-01-02", "0.5");

const errors = (f: StockTransferFormData) =>
  [...validateStep1(f), ...validateStep2(f)].filter((e) => e.severity === "error").map((e) => e.message);
const run = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));
async function blocked(f: StockTransferFormData, message: string) {
  expect(errors(f)).toContain(message);
  await expect(run(f)).rejects.toThrow(message);
}

describe("ST-42 · a) 매도일 뒤에 취득한 매수 건은 배정할 수 없다", () => {
  const AB = [lot("a", "2021-03-02", 1_000, 10_000), lot("b", "2026-05-15", 1_000, 10_000)];
  const SALE: Sale = ["t", "2026-04-20", 1_000, 50_000];

  it.each([
    ["분할", split, "개별법: 매수 #2(2026-05-15 취득)는 매도 #1의 매도일(2026-04-20) 뒤에 취득해 그 매도에 배정할 수 없습니다"],
    ["일자별 다건", lotsOnly, "개별법: 매수 #2(2026-05-15 취득)는 매도일(2026-04-20) 뒤에 취득해 그 매도에 배정할 수 없습니다"],
  ] as const)("%s — 500·500 배정을 ⑧·⑫가 막는다 (종전 양도가액 25,000,000)", async (_l, mode, message) => {
    const f = build(mode, AB, SALE, specific([["t", "a", 500], ["t", "b", 500]]));
    expect(errors(f)).toEqual([message]);
    await expect(run(f)).rejects.toThrow(message);
  });

  it.each(both)("%s — 자본조정이 있어도 막는다", async (_l, mode) => {
    const f = build(mode, AB, SALE, { ...BONUS, ...specific([["t", "a", 500], ["t", "b", 500]]) });
    expect(errors(f)).toHaveLength(1);
    expect(errors(f)[0]).toContain("매수 #2(2026-05-15 취득)");
    await expect(run(f)).rejects.toThrow("매수 #2(2026-05-15 취득)");
  });

  it("ST-42 [02a] 분할 — 매도 #1에 매수 #2를 배정하면 막는다 (종전 양도가액 66,000,000)", async () => {
    const two = (b: string) =>
      split([lot("a", "2023-03-02", 600, 40_000), lot("b", b, 600, 80_000)], [["t1", "2026-02-10", 600, 100_000], ["t2", "2026-06-10", 600, 110_000]],
        specific([["t1", "b", 600], ["t2", "a", 600]]));
    await blocked(two("2026-05-20"), "개별법: 매수 #2(2026-05-20 취득)는 매도 #1의 매도일(2026-02-10) 뒤에 취득해 그 매도에 배정할 수 없습니다");
    // 매수일이 매도일 앞이면 통과 — (12,000,000 − 2,500,000) × 30% + 42,000,000 × 20%
    expect(errors(two("2026-01-20"))).toEqual([]);
    expect(await run(two("2026-01-20"))).toMatchObject({ transferPrice: 126_000_000, calculatedTax: 11_250_000 });
  });

  it.each(both)("%s — 목록에 없는 매수 건 배정을 막는다 (종전 양도가액 25,000,000)", async (_l, mode) => {
    await blocked(build(mode, AB, SALE, specific([["t", "a", 500], ["t", "gone", 500]])), "개별법: 배정한 매수 건이 목록에 없습니다. 매수 건을 다시 선택하세요");
  });

  it.each(both)("%s — 취득일이 빈 매수 건은 일자 오류만 낸다", (_l, mode) => {
    const f = build(mode, [AB[0], lot("b", "", 1_000, 10_000)], SALE, specific([["t", "a", 500], ["t", "b", 500]]));
    expect(errors(f).filter((m) => m.startsWith("개별법"))).toEqual([]);
    expect(errors(f).some((m) => m.includes("취득일을 입력하세요"))).toBe(true);
  });

  it("⑫ — 개별법인데 배정이 아예 없는 요청도 막는다 (종전 200 · 양도가액 0)", async () => {
    const { specificMatchings: _omit, ...body } = buildStockTransferApiBody(split(AB, [SALE], specific([["t", "a", 1_000]]))) as Record<string, unknown>;
    await expect(post(body)).rejects.toThrow("매칭 합계(0)가 매도 수량(1000)과 다릅니다");
  });

  it("일자별 다건 — 한 매수 건을 두 행으로 나눠 배정해도 합계로 본다", async () => {
    const f = lotsOnly([lot("a", "2021-03-02", 1_000, 10_000), lot("b", "2022-03-02", 1_000, 10_000)], ["t", "2026-04-20", 1_500, 50_000], specific([["t", "a", 800], ["t", "a", 700]]));
    expect(errors(f)).toEqual(["개별법: 매수 lot에 배정한 수량(1500)이 해당 lot 보유 수량(1000)을 초과합니다"]);
    await expect(run(f)).rejects.toThrow("초과합니다");
  });
});

describe("ST-54 — 매도일과 같은 날 취득한 매수 건은 배정할 수 있다", () => {
  const cases = both.flatMap(([l, mode]) => (["specific", "fifo", "moving_avg"] as const).map((m) => [l, m, mode] as const));
  it.each(cases)("%s · %s — (60,000,000 − 2,500,000) × 30% = 17,250,000", async (_l, costAllocationMethod, mode) => {
    const f = build(mode, [lot("a", "2026-04-20", 1_000, 10_000)], ["t", "2026-04-20", 1_000, 70_000], { acquisitionDate: "2026-04-20", ...specific([["t", "a", 1_000]]), costAllocationMethod });
    expect(errors(f)).toEqual([]);
    const r = await run(f);
    expect(r.calculatedTax).toBe(17_250_000);
    expect(r.lotMatchingDetail.warnings).toEqual([]);
  });
});

describe("ST-44 · b) 자본조정이 있어도 그 시점 보유보다 많이 팔 수 없다 — 분할도 ⑫가 막는다", () => {
  const over = (total: number, held: number) => `총 매도 수량(${total})이 자본조정을 반영한 보유 수량을 초과합니다 — 매도 lot #1 시점 보유 ${held}주`;
  it.each([
    ["b) 증자 0.5 (종전 양도가액 75,000,000)", 1_000, 2_000, 50_000, BONUS, 1_500],
    ["ST-44 증자 0.5 (종전 240,000,000)", 2_000, 10_000, 80_000, BONUS, 3_000],
    ["감자 0.5 (종전 25,000,000)", 1_000, 1_000, 50_000, adjust("reduction_proportional", "2023-01-02", "0.5"), 500],
  ] as const)("%s", async (_l, bought, sold, price, adj, held) => {
    await blocked(split([lot("a", "2021-03-02", bought, 10_000)], [["t", "2026-04-20", sold, price]], adj), over(sold, held));
  });

  it("개별법 — 매수 건별 배정이 그 시점 보유를 넘으면 ⑫도 같은 문구로 막는다", async () => {
    const f = split([lot("a", "2021-03-02", 1_000, 10_000), lot("b", "2024-03-02", 1_000, 10_000)], [["t", "2026-04-20", 2_000, 50_000]],
      { ...BONUS, ...specific([["t", "a", 500], ["t", "b", 1_500]]) });
    await blocked(f, "매수 lot #2에 배정한 수량(1500)이 매도 lot #1 시점 보유 수량(1000)을 초과합니다 (C-20b)");
  });

  it.each(both)("%s — 늘어난 1,500주까지는 12,500,200이고, 증자일이 매도일과 같아도 같다", async (_l, mode) => {
    for (const adj of [BONUS, adjust("bonus_capital_reserve", "2026-04-20", "0.5")]) {
      const f = build(mode, [lot("a", "2021-03-02", 1_000, 10_000)], ["t", "2026-04-20", 1_500, 50_000], adj);
      expect(errors(f)).toEqual([]);
      // 75,000,000 − 1,500 × 6,666 − 2,500,000 = 62,501,000 × 20%
      expect((await run(f)).calculatedTax).toBe(12_500_200);
    }
  });
});

describe("ST-45 · c) 일자별 다건의 자본조정 발생일은 가장 이른 매수일과 비교한다", () => {
  const LOTS = [lot("a", "2022-02-07", 1_000, 10_000), lot("b", "2025-11-03", 1_000, 20_000)];
  const at = (eventDate: string, acquisitionDate: string) =>
    lotsOnly(LOTS, ["t", "2026-04-20", 2_000, 50_000], { acquisitionDate, ...adjust("bonus_capital_reserve", eventDate, "0.5") });

  it.each(["2025-11-03", "2022-02-07"])("1단계 취득일 %s — 통과하고 16,750,200", async (acquisitionDate) => {
    const f = at("2024-06-03", acquisitionDate);
    expect(errors(f)).toEqual([]);
    // a 1,500주 65,001,000(장기) · b 500주 15,000,000(단기) → 12,500,000 × 30% + 65,001,000 × 20%
    expect((await run(f)).calculatedTax).toBe(16_750_200);
  });
  it("가장 이른 매수일 당일은 막고 다음 날은 통과한다", () => {
    expect(errors(at("2022-02-07", "2025-11-03"))).toEqual(["자본조정 #1: 발생일이 가장 이른 매수일 이전입니다 — 반영할 주식이 없습니다"]);
    expect(errors(at("2022-02-08", "2025-11-03"))).toEqual([]);
  });
  it("단건은 종전대로 1단계 취득일과 비교한다", () => {
    const f = majorForm({
      marketType: "kospi", acquisitionDate: "2025-11-03", transferDate: "2026-04-20", shareCount: "1000",
      perShareAcquisitionPrice: "10000", perShareTransferPrice: "50000", ...adjust("bonus_capital_reserve", "2024-06-03", "0.5"),
    });
    expect(errors(f)).toEqual(["자본조정 #1: 발생일이 취득일 이전입니다 — 종전 보유자에게만 영향"]);
  });
});

describe("ST-49 — 결과 전 양도가액은 분할이면 매도 건 합계다", () => {
  const f = (left: F) => split([lot("a", "2020-01-02", 2_000, 10_000)], [["t", "2026-04-20", 2_000, 30_000]], left);
  it.each([
    ["합계 300,000,000", { transferActualInputMode: "total", transferTotalPrice: "300000000" }],
    ["교환 180,000,000", { transferPriceMode: "exchange", exchangePropertyValue: "180000000" }],
  ] as const)("단일에서 남은 %s은 읽지 않는다 — 60,000,000", (_l, left) => {
    expect(computeFormTransferPrice(f(left as F))).toBe(60_000_000);
  });
  it("결과의 증권거래세 120,000(30,000 + 농특세 90,000)과 같은 기준이다", async () => {
    const r = await run(f({ transferActualInputMode: "total", transferTotalPrice: "300000000" }));
    expect(r).toMatchObject({ transferPrice: 60_000_000, securitiesTransactionTax: { totalTax: 120_000 } });
  });
});

describe("검증 지적 — 자본조정 행의 발생일·비율은 분할도 막는다", () => {
  const LOT = [lot("a", "2021-03-02", 1_000, 10_000)];
  const single = (o: F) =>
    majorForm({
      marketType: "kospi", acquisitionDate: "2021-03-02", transferDate: "2026-04-20", shareCount: "1000",
      perShareAcquisitionPrice: "10000", perShareTransferPrice: "50000", ...o,
    });
  const stepErrors = (list: { severity: string; message: string }[]) => list.filter((e) => e.severity === "error").map((e) => e.message);
  const DATE = "자본조정 #1: 발생일을 입력하세요";
  const RATIO = "자본조정 #1: 비율은 0보다 커야 합니다";
  const FULL = "자본조정 #1: 감자비율은 1 미만이어야 합니다 (100% 감자는 청산)";
  const CASES = [
    ["발생일 빈칸", adjust("bonus_capital_reserve", "", "0.5"), DATE],
    ["비율 빈칸", adjust("bonus_capital_reserve", "2023-01-02", ""), RATIO],
    ["비율 0", adjust("bonus_capital_reserve", "2023-01-02", "0"), RATIO],
    ["비례감자 1", adjust("reduction_proportional", "2023-01-02", "1"), FULL],
    ["자본환급 감자 1", adjust("reduction_capital_return", "2023-01-02", "1"), FULL],
  ] as const;

  it.each(CASES)("분할 — %s: 자본조정 카드가 있는 1·2단계에서 각각 한 번 막는다", (_l, adj, message) => {
    const f = split(LOT, [["t", "2026-04-20", 1_000, 50_000]], adj);
    for (const list of [validateStep1(f), validateStep2(f)]) expect(stepErrors(list).filter((m) => m === message)).toHaveLength(1);
    expect(stepErrors(validateStep1(f))[0]).toBe(message); // 수량 부족보다 먼저 알린다
  });
  it.each(CASES)("단건·일자별 다건 — %s: 2단계에서 한 번만 낸다", (_l, adj, message) => {
    for (const f of [single(adj), lotsOnly(LOT, ["t", "2026-04-20", 1_000, 50_000], adj)]) {
      expect(stepErrors(validateStep1(f))).not.toContain(message);
      expect(stepErrors(validateStep2(f)).filter((m) => m === message)).toHaveLength(1);
    }
  });
  it.each(["reduction_proportional", "reduction_capital_return"])("⑫ — %s 비율 1을 같은 문구로 막는다", async (type) => {
    const adj = adjust(type, "2023-01-02", "1");
    for (const f of [single(adj), ...both.map(([, mode]) => build(mode, LOT, ["t", "2026-04-20", 1_000, 50_000], adj))]) {
      await expect(run(f)).rejects.toThrow(FULL);
    }
  });
  it("다 채우면 통과한다 — 무상증자 비율 1은 감자가 아니다", async () => {
    const f = split(LOT, [["t", "2026-04-20", 1_000, 50_000]], BONUS);
    expect(errors(f)).toEqual([]);
    expect((await run(f)).calculatedTax).toBe(8_166_800);
    const one = split(LOT, [["t", "2026-04-20", 2_000, 50_000]], adjust("bonus_capital_reserve", "2023-01-02", "1"));
    expect(errors(one)).toEqual([]);
    expect((await run(one)).transferPrice).toBe(100_000_000);
  });
});

describe("검증 지적 — 수량이 빈 배정 행", () => {
  const LOTS = [lot("a", "2021-03-02", 1_000, 10_000), lot("b", "2022-03-02", 1_000, 10_000)];
  const withBlank = (mode: (typeof both)[number][1], allocated: number, blank: string) =>
    build(mode, LOTS, ["t", "2026-04-20", 1_000, 50_000], {
      costAllocationMethod: "specific",
      specificMatchings: [...matchings([["t", "a", allocated]]), { transferLotId: "t", acquisitionLotId: "b", shareCount: blank }],
    });
  it.each(both.flatMap(([l, mode]) => ["", "0"].map((blank) => [l, blank, mode] as const)))("%s · 「%s」 — 그 행은 보내지 않고 계산한다", async (_l, blank, mode) => {
    const f = withBlank(mode, 1_000, blank);
    expect(errors(f)).toEqual([]);
    expect(buildStockTransferApiBody(f).specificMatchings).toHaveLength(1);
    expect((await run(f)).calculatedTax).toBe(7_500_000);
  });
  it.each(both)("%s — 빠진 수량은 합계 검사가 드러낸다", async (_l, mode) => {
    const f = withBlank(mode, 600, "");
    expect(errors(f).filter((m) => m.includes("합계(600)"))).toHaveLength(1);
    await expect(run(f)).rejects.toThrow("매칭 합계(600)가 매도 수량(1000)과 다릅니다");
  });
});

describe("검증 지적 — 목록에 없는 매도 건을 가리키는 배정", () => {
  const MESSAGE = "개별법: 배정한 매도 건이 목록에 없습니다. 매도 건을 다시 선택하거나 그 배정 행을 지우세요";
  const LOT = [lot("a", "2021-03-02", 1_000, 10_000)];
  const SALE: Sale = ["t", "2026-04-20", 1_000, 50_000];
  const stale = (shares: string): F => ({
    costAllocationMethod: "specific",
    specificMatchings: [{ transferLotId: "__synth_single_transfer__", acquisitionLotId: "old", shareCount: shares }, ...matchings([["t", "a", 1_000]])],
  });
  it("분할 — ⑧·⑫가 같은 문구로 막는다 (종전 200 · 결과에 내부 식별자)", async () => {
    const f = split(LOT, [SALE], stale("1000"));
    expect(errors(f)).toEqual([MESSAGE]);
    await expect(run(f)).rejects.toThrow(MESSAGE);
  });
  it("수량이 빈 행은 보내지 않으므로 막지 않는다", async () => {
    const f = split(LOT, [SALE], stale(""));
    expect(errors(f)).toEqual([]);
    expect((await run(f)).calculatedTax).toBe(7_500_000);
  });
  it("개별법이 아니면 배정을 쓰지 않으므로 막지 않는다", () => {
    expect(errors(split(LOT, [SALE], { ...stale("1000"), costAllocationMethod: "fifo" }))).toEqual([]);
  });
  it("일자별 다건 — 배정은 모두 매도 1건의 것이라 막지 않는다", async () => {
    const f = lotsOnly(LOT, SALE, specific([["다른-id", "a", 1_000]]));
    expect(errors(f)).toEqual([]);
    expect((await run(f)).calculatedTax).toBe(7_500_000);
  });
});
