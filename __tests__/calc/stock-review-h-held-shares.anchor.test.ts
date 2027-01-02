/**
 * 주식 양도세 리뷰 H 검증 지적 — 일자별 다건 + 자본조정의 보유 수량 검사(⑧ 2단계·⑫) · 상한의 팔지 않은 증여 건 · 교환 → 분할
 * (설계서 docs/02-design/features/stock-review-medium-H.design.md §15)
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { seedSalePriceFromSingle } from "@/lib/calc/stock-lot-seed-from-single";
import { validateStep1, validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "../tax-engine/stock-transfer/carryover-route-fixture";

type F = Partial<StockTransferFormData>;
const lot = (id: string, date: string, shares: number, price: number, o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate: date,
  shareCount: String(shares),
  perShareAcquisitionPrice: String(price),
  ...o,
});
const lots = (acquisitionLots: AcquisitionLotForm[], o: F = {}) =>
  majorForm({
    marketType: "kospi",
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    acquisitionDate: "2021-03-02",
    transferDate: "2026-04-20",
    acquisitionLots,
    ...o,
  });
const errors = (f: StockTransferFormData) => [...validateStep1(f), ...validateStep2(f)].filter((e) => e.severity === "error");

describe("일자별 다건 + 자본조정 — 보유 주식보다 많이 팔 수 없다", () => {
  const BONUS: F = { capitalAdjustments: [{ id: "c", type: "bonus_capital_reserve", eventDate: "2023-01-02", ratio: "0.5" }] as never };
  const EXCHANGE: F = { transferPriceMode: "exchange", exchangePropertyValue: "100000000", exchangeDebtRelief: "50000000", exchangeCash: "30000000" };
  const MSG = "양도 주식수(2000)가 자본조정을 반영한 보유 수량(1500)을 초과합니다";

  it.each(["fifo", "moving_avg"] as const)("%s — 1,000주가 1,500주가 됐는데 2,000주를 팔면 ⑧ 2단계·⑫가 막는다 (종전 양도가액 135,000,000)", async (costAllocationMethod) => {
    const f = lots([lot("a", "2021-03-02", 1_000, 100_000)], { ...BONUS, ...EXCHANGE, shareCount: "2000", costAllocationMethod });
    expect(validateStep1(f).filter((e) => e.severity === "error")).toEqual([]);
    expect(validateStep2(f).filter((e) => e.severity === "error")).toEqual([{ field: "shareCount", message: MSG, severity: "error" }]);
    await expect(post(buildStockTransferApiBody(f))).rejects.toThrow(MSG);
  });
  it("늘어난 범위 안의 1,500주는 통과하고 양도가액은 180,000,000이다", async () => {
    const f = lots([lot("a", "2021-03-02", 1_000, 150_000)], { ...BONUS, ...EXCHANGE, shareCount: "1500" });
    expect(errors(f)).toEqual([]);
    // (180,000,000 − 1,500 × 100,000 − 2,500,000) × 20%
    expect(await post(buildStockTransferApiBody(f))).toMatchObject({ transferPrice: 180_000_000, finalTax: 5_500_000 });
  });
  it("분할에서 남은 매도 행은 보지 않는다", () => {
    const f = lots([lot("a", "2021-03-02", 1_000, 100_000)], {
      ...BONUS, ...EXCHANGE, shareCount: "1500",
      transferLots: [{ id: "t", transferDate: "2026-04-20", shareCount: "9000", perShareTransferPrice: "1" }],
    });
    expect(errors(f)).toEqual([]);
  });
  it("개별법 — 매수 건별 배정이 그 시점 보유를 넘으면 막는다", async () => {
    const two = [lot("a", "2021-03-02", 1_000, 100_000), lot("b", "2024-03-02", 1_000, 100_000)];
    const specific = (a: number, b: number) =>
      lots(two, {
        ...BONUS, ...EXCHANGE, shareCount: String(a + b), costAllocationMethod: "specific",
        specificMatchings: [{ transferLotId: "x", acquisitionLotId: "a", shareCount: String(a) }, { transferLotId: "x", acquisitionLotId: "b", shareCount: String(b) }],
      });
    expect(errors(specific(1_500, 1_000))).toEqual([]);
    const over = "개별법: 매수 lot #2에 배정한 수량(1500)이 자본조정을 반영한 보유 수량(1000)을 초과합니다";
    expect(errors(specific(500, 1_500)).map((e) => e.message)).toEqual([over]);
    await expect(post(buildStockTransferApiBody(specific(500, 1_500)))).rejects.toThrow(over);
  });
});

describe("이월과세 상한 — 이번에 팔지 않은 증여 건은 세지 않는다", () => {
  it("매수 100주 + 증여 11건에서 100주만 팔면 ⑧·⑫를 지나 2,900,000", async () => {
    const gifts = Array.from({ length: 11 }, (_, i) =>
      lot(`g${i}`, "2025-08-04", 100, 40_000, { acquisitionCause: "carryover_gift", donorAcquisitionDate: "2015-03-02", donorAcquisitionPrice: "10000", donorRelation: "spouse" }),
    );
    const f = lots([lot("buy", "2020-01-02", 100, 10_000), ...gifts], { shareCount: "100", perShareTransferPrice: "180000" });
    expect(errors(f)).toEqual([]);
    expect((await post(buildStockTransferApiBody(f))).finalTax).toBe(2_900_000);
  });
});

describe("단일 → 분할 — 화면에 없는 1주당 양도가액은 옮기지 않는다", () => {
  it.each([
    ["교환", { transferPriceMode: "exchange" }, ""],
    ["합계", { transferActualInputMode: "total" }, ""],
    ["1주당", {}, "180000"],
  ] as const)("%s", (_l, o, expected) => {
    expect(seedSalePriceFromSingle(majorForm({ perShareTransferPrice: "180000", ...(o as F) }))).toBe(expected);
  });
});
