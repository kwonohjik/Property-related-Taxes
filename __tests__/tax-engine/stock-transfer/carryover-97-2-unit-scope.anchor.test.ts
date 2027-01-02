/**
 * §97의2②3호 비교 단위의 범위와 비교표 값 — 리뷰 H 검증 지적 반영 (설계서 stock-review-medium-H §15)
 *
 * 이번에 팔지 않은 증여 건 · 1년이 지나 판 증여 건 · 개산공제를 택했을 때의 자본적지출 · 증여세 한도 · 자본조정 뒤 기준
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { countCarryoverUnits } from "@/lib/tax-engine/stock-transfer/stock-carryover-units";
import { isHeldUnderOneYear } from "@/lib/tax-engine/stock-transfer/stock-transfer-helpers";
import { isWithinCarryoverPeriod } from "@/lib/tax-engine/data/carryover-scope-era";
import type { AcquisitionLot, StockTransferInput, TransferLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { D, acqLot, carryover, stock } from "./carryover-97-2-fixtures";

const gift = (acquisitionDate: string, shareCount: number, donor: number | undefined, valuation: number, o: Partial<AcquisitionLot> = {}) =>
  acqLot({
    acquisitionDate: D(acquisitionDate),
    shareCount,
    perShareAcquisitionPrice: valuation,
    acquisitionCause: "carryover_gift",
    donorAcquisitionDate: D("2015-03-02"),
    donorAcquisitionPrice: donor,
    donorRelation: "spouse",
    donorDeceased: false,
    ...o,
  });
const sale = (transferDate: string, shareCount: number, price: number, id?: string): TransferLot => ({
  id,
  transferDate: D(transferDate),
  shareCount,
  perShareTransferPrice: price,
});
const item = (acquisitionLots: AcquisitionLot[], transferLots: TransferLot[], o: Partial<StockTransferInput> = {}) =>
  stock({
    marketType: "unlisted", // 비대주주 20% 단일세율
    isMajorShareholder: false,
    selfShareRatio: 0.001,
    selfMarketCap: 1_000_000,
    acquisitionDate: acquisitionLots[0].acquisitionDate,
    transferDate: transferLots[0].transferDate,
    priorYearEndDate: D("2025-12-31"),
    shareCount: transferLots.reduce((s, t) => s + t.shareCount, 0),
    costAllocationMethod: "fifo",
    acquisitionLots,
    transferLots,
    ...o,
  });
const ymd = (d: Date) => d.toISOString().slice(0, 10);

describe("증여자 자본적지출 — 실제로 필요경비에 들어간 금액만 싣는다", () => {
  const estimated = (donorAcquisitionStdPrice: number, donorCapitalExpenditure: number) =>
    calculateStockTransferTax(
      carryover({
        acquisitionDate: D("2025-08-04"),
        transferDate: D("2026-04-20"),
        priorYearEndDate: D("2025-12-31"),
        donorAcquisitionPrice: undefined,
        donorAcquisitionMethod: "estimated",
        donorAcquisitionStdPrice,
        transferDatePriceAvg1Month: 50_000,
        donorCapitalExpenditure,
      }),
    );
  it("개산공제(§97②2호 본문) — 적용 · 133,875,000 · 산입 0", () => {
    const r = estimated(20_000, 10_000_000);
    expect(r).toMatchObject({ finalTax: 133_875_000, expenses: 2_000_000 });
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", donorCapexIncluded: 0, figures: { applied: { donorCapex: 0 } } });
  });
  it("개산공제 — 배제돼도 「적용」 열은 0", () => {
    const r = estimated(39_000, 10_000_000);
    expect(r.finalTax).toBe(59_250_000);
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", donorCapexIncluded: 0, figures: { applied: { donorCapex: 0 } } });
  });
  it("실비가 더 커서 단서로 바뀌면 405,000,000이 그대로 들어간다 — 133,125,000", () => {
    const r = estimated(20_000, 405_000_000);
    expect(r).toMatchObject({ finalTax: 133_125_000, expenses: 405_000_000 });
    expect(r.carryoverDetail).toMatchObject({ donorCapexIncluded: 405_000_000, figures: { applied: { donorCapex: 405_000_000 } } });
  });
});

describe("이번에 팔지 않은 증여 건은 비교 단위가 아니다", () => {
  const buy = acqLot({ id: "buy", acquisitionDate: D("2020-01-02"), shareCount: 100, perShareAcquisitionPrice: 10_000 });
  const gifts = Array.from({ length: 11 }, (_, i) => gift("2025-08-04", 100, 10_000, 40_000, { id: `g${i}` }));
  const SALE = [sale("2026-04-20", 100, 180_000, "t")];

  it("선입선출 — 매수 100주만 팔면 증여 11건이 있어도 2,900,000", () => {
    const input = item([buy, ...gifts], SALE);
    expect(countCarryoverUnits([input])).toBe(0);
    const r = calculateStockTransferTax(input);
    expect(r.finalTax).toBe(2_900_000); // (17,000,000 − 2,500,000) × 20%
    expect(r.carryoverDetail).toBeUndefined();
  });
  it("개별법 — 배정한 증여 건만 센다", () => {
    const specific = (acquisitionLotId: string) =>
      item([buy, ...gifts], SALE, { costAllocationMethod: "specific", specificMatchings: [{ transferLotId: "t", acquisitionLotId, shareCount: 100 }] });
    expect(countCarryoverUnits([specific("buy")])).toBe(0);
    expect(countCarryoverUnits([specific("g3")])).toBe(1);
    expect(calculateStockTransferTax(specific("g3")).carryoverDetail?.units?.map((u) => u.lotIndex)).toEqual([4]);
  });
  it("자본조정으로 늘어난 주식수로 배정한다 — 무상증자 100%면 매수 100주가 200주라 증여 건이 팔리지 않는다", () => {
    const two = [sale("2026-04-20", 200, 90_000)];
    expect(countCarryoverUnits([item([buy, ...gifts], two)])).toBe(1);
    expect(countCarryoverUnits([item([buy, ...gifts], two, { capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2025-12-01"), ratio: 1 }] })])).toBe(0);
  });
  it("이동평균은 팔지 않은 건도 단가에 들어가므로 종전대로 센다", () => {
    expect(countCarryoverUnits([item([buy, ...gifts], SALE, { costAllocationMethod: "moving_avg" })])).toBe(11);
  });
});

describe("증여받은 날부터 1년이 지난 매도에서만 팔린 증여 건", () => {
  const buy = acqLot({ acquisitionDate: D("2020-01-02"), shareCount: 100, perShareAcquisitionPrice: 10_000 });
  const old = gift("2025-02-10", 100, 20_000, 60_000);
  const SALES = [sale("2026-01-10", 100, 180_000), sale("2026-04-20", 100, 180_000)];

  it("첫 매도(1년 이내)가 매수 건이면 단위가 아니다 — 요건 미충족, 세액은 같다", () => {
    const input = item([buy, old], SALES);
    expect(countCarryoverUnits([input])).toBe(0);
    const r = calculateStockTransferTax(input);
    expect(r.finalTax).toBe(5_300_000); // (17,000,000 + 12,000,000 − 2,500,000) × 20%
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", appliedTotalTax: 0, excludedTotalTax: 0 });
    expect(r.warnings.join()).toContain("요건 미충족");
    expect(r.warnings.join()).not.toContain("승계");
  });
  it("한 건이 1년 안팎의 두 매도에 걸치면 종전대로 단위다", () => {
    const r = calculateStockTransferTax(item([{ ...old, shareCount: 200 }], SALES));
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", units: [{ lotIndex: 0, soldShares: 200 }] });
  });

  it("대상 증여 건과 한 종목에 있으면 매칭 기산일은 증여받은 날이고, 비교하지 않은 건을 알린다", () => {
    for (const method of ["fifo", "moving_avg"] as const) {
      const r = calculateStockTransferTax(item([gift("2025-01-10", 100, 20_000, 60_000), gift("2025-08-04", 100, 20_000, 60_000)], [sale("2026-04-20", 200, 180_000)], { costAllocationMethod: method }));
      expect(r.lotMatchingDetail!.matched.map((m) => ymd(m.acquisitionDate))).toEqual(["2025-01-10", "2015-03-02"]);
      expect(r.finalTax).toBe(5_100_000); // (12,000,000 + 16,000,000 − 2,500,000) × 20%
      expect(r.carryoverDetail?.units?.map((u) => u.lotIndex)).toEqual([1]);
      expect(r.warnings.join()).toContain("매수 건 #1: §97의2① 요건을 충족하지 않아");
    }
  });
  it("기산일이 바뀌어도 단기 30%는 생기지 않는다 — 1년이 지난 매도는 수증일로도 1년 이상 보유다", () => {
    for (const g of ["2025-02-10", "2024-02-28", "2024-02-29", "2024-03-01", "2025-12-31"]) {
      const edge = D(g);
      edge.setUTCFullYear(edge.getUTCFullYear() + 1);
      for (let d = -3; d <= 3; d++) {
        const t = new Date(edge.getTime() + d * 86_400_000);
        if (!isWithinCarryoverPeriod(D(g), t, "stock")) expect(isHeldUnderOneYear(D(g), t)).toBe(false);
      }
    }
  });
});

describe("건별 비교값", () => {
  it("선입선출 — 이 건을 켜도 다른 건의 증여세 한도는 그대로다", () => {
    const r = calculateStockTransferTax(
      item(
        [gift("2025-08-04", 500, 10_000, 90_000, { donorGiftTaxAmount: 40_000_000, donorGiftTaxableValue: 45_000_000 }), gift("2025-08-04", 500, 120_000, 90_000)],
        [sale("2026-04-20", 1_000, 100_000)],
      ),
    );
    // 종전 −5,000,000(둘째 건의 차손이 종목 한도를 줄였다) → 첫 건 한도는 500주 × 90,000 = 45,000,000 그대로(결정 Q-23)
    expect(r.carryoverDetail?.units?.[1].figures.applied.giftTax).toBe(0);
  });
  it("이동평균 — 이 건을 켜서 평균단가가 오르면 다른 건의 한도가 줄어 음수다", () => {
    const r = calculateStockTransferTax(
      item(
        [gift("2025-08-04", 1_000, 10_000, 40_000, { donorGiftTaxAmount: 30_000_000, donorGiftTaxableValue: 40_000_000 }), gift("2025-08-04", 1_000, 70_000, 40_000)],
        [sale("2026-04-20", 2_000, 50_000)],
        { costAllocationMethod: "moving_avg" },
      ),
    );
    // 첫 건 한도: 평균 25,000이면 25,000,000 · 둘째 건도 켜면 평균 40,000이라 10,000,000
    expect(r.carryoverDetail?.units?.[1].figures.applied.giftTax).toBe(-15_000_000);
    expect(r.finalTax).toBe(4_500_000); // 둘째 건 배제 — (50,000,000 − 25,000,000 − 2,500,000) × 20%
  });

  it("자본조정이 있으면 증여 주식수·1주당 금액·이번 양도 주식수가 모두 조정 뒤 기준이다", () => {
    const r = calculateStockTransferTax(
      item([gift("2025-08-04", 500, 10_000, 40_000), gift("2025-08-04", 500, 20_000, 40_000)], [sale("2026-04-20", 1_500, 50_000)], {
        capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2025-12-01"), ratio: 1 }],
      }),
    );
    expect(r.carryoverDetail?.units).toMatchObject([
      { shareCount: 1_000, soldShares: 1_000, donorAcquisitionPricePerShare: 5_000, giftDateValuationPerShare: 20_000, capitalAdjusted: true },
      { shareCount: 1_000, soldShares: 500, donorAcquisitionPricePerShare: 10_000, giftDateValuationPerShare: 20_000, capitalAdjusted: true },
    ]);
  });
  it("조정 전에 일부를 판 건은 판 주식과 남아 늘어난 주식의 합이다", () => {
    const r = calculateStockTransferTax(
      item([gift("2025-08-04", 1_000, 10_000, 40_000)], [sale("2026-01-10", 400, 100_000), sale("2026-04-20", 900, 50_000)], {
        capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2026-02-02"), ratio: 1 }],
      }),
    );
    expect(r.carryoverDetail?.units).toMatchObject([{ shareCount: 1_600, soldShares: 1_300, donorAcquisitionPricePerShare: 5_000 }]);
  });
  it("자본조정이 없으면 종전 값 그대로다", () => {
    const u = calculateStockTransferTax(item([gift("2025-08-04", 500, 10_000, 40_000)], [sale("2026-04-20", 300, 100_000)])).carryoverDetail!.units![0];
    expect(u).toMatchObject({ shareCount: 500, soldShares: 300, donorAcquisitionPricePerShare: 10_000, giftDateValuationPerShare: 40_000 });
    expect(u).not.toHaveProperty("capitalAdjusted");
  });
});

describe("취득시점 장부분실 — 환산취득가액을 평가액이라고 쓰지 않는다", () => {
  const lost = (o: Partial<StockTransferInput>) =>
    calculateStockTransferTax(
      carryover({
        marketType: "unlisted",
        acquisitionDate: D("2025-08-04"),
        transferDate: D("2026-04-20"),
        priorYearEndDate: D("2025-12-31"),
        acquisitionMode: "estimated",
        expenseMode: "estimated",
        perShareAcquisitionPrice: undefined,
        donorAcquisitionPrice: undefined,
        acqFaceValueOnly: true,
        acqFaceValuePerShare: 5_000,
        transferYearNetIncomePerShare: 10_000,
        transferYearNetAssetPerShare: 50_000,
        ...o,
      }),
    );
  it("적용 — 환산취득가액으로 계산했다고 적는다", () => {
    const r = lost({ isSmallMediumEnterprise: true });
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", priceInherited: false, acquisitionEstimated: true });
    const text = r.warnings.join();
    expect(text).toContain("증여자 취득가액이 입력되지 않아 취득가액은 환산취득가액으로 계산했고");
    expect(text).not.toContain("증여받은 날의 평가액");
  });
  it("배제 — 취득가액은 환산취득가액이다", () => {
    const r = lost({});
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", acquisitionEstimated: true });
    expect(r.warnings.join()).toContain("취득가액은 환산취득가액이고");
    expect(r.warnings.join()).not.toContain("증여 당시 평가액");
  });
});
