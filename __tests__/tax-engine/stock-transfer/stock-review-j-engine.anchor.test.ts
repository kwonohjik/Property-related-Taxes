/**
 * 주식 양도세 리뷰 J — 전자신고 세액공제(신고 단위 1회·한도)와 통산 뒤 「단기30%」 (ST-63 · 묶음 I 잔여)
 * 설계서 docs/02-design/features/stock-review-medium-J.design.md §6·§8.1
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import type { ForeignStockInput } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { majorForm, post } from "./carryover-route-fixture";

type F = Partial<StockTransferFormData>;
/** 차익 `gain`(음수 가능) — 1,000주, 취득 1주 500,000 */
const item = (gain: number, o: F = {}) =>
  majorForm({
    acquisitionDate: "2020-01-02", transferDate: "2026-03-10", shareCount: "1000",
    perShareAcquisitionPrice: "500000", perShareTransferPrice: String(500_000 + gain / 1_000), ...o,
  });
const aggregate = async (forms: StockTransferFormData[], deductionMode = "aggregate"): Promise<StockTransferAggregateResult> =>
  post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode });

describe("ST-63 전자신고 세액공제 — 신고 한 건에 한 번, 납부할 세액까지만 (조특법 §104의8①)", () => {
  const minor: F = { isMajorShareholder: false, selfShareRatio: "1", selfMarketCap: "100000000", isElectronicFiling: true };

  it("2종목 예정·전자신고 — 종목에는 남지 않고 합계만 20,000", async () => {
    const r = await aggregate([item(200_000_000, minor), item(200_000_000, { ...minor, transferDate: "2026-04-10" })]);
    expect(r.items.map((i) => [i.electronicFilingCredit, i.calculatedTax, i.determinedTax, i.finalTax])).toEqual([
      [0, 39_500_000, 39_500_000, 39_500_000],
      [0, 40_000_000, 40_000_000, 40_000_000],
    ]);
    expect(r).toMatchObject({
      electronicFilingCredit: 20_000, totalDeterminedTax: 79_480_000, totalFinalTax: 79_480_000, totalLocalIncomeTax: 7_950_000,
    });
  });

  it.each([
    ["산출세액 합계 10,000", 50_000, 10_000],
    ["산출세액 합계 0", 0, 0],
  ])("%s — 공제도 그만큼", async (_, second, credit) => {
    // 첫 종목 차익 2,500,000은 기본공제로 모두 사라진다
    const r = await aggregate([item(2_500_000, minor), item(second, { ...minor, transferDate: "2026-04-10" })]);
    expect([r.totalCalculatedTax, r.electronicFilingCredit, r.totalFinalTax]).toEqual([credit, credit, 0]);
  });

  it("한 종목만 담은 합산 경로도 같은 한도", async () => {
    const r = await aggregate([item(2_550_000, minor)]);
    expect([r.totalCalculatedTax, r.electronicFilingCredit, r.totalFinalTax]).toEqual([10_000, 10_000, 0]);
    expect(r.items[0]).toMatchObject({ electronicFilingCredit: 0, finalTax: 10_000 });
  });

  it("외국납부세액공제를 먼저 뺀 나머지가 한도다 — 산출 200,000 − 외국납부 190,000 = 10,000", () => {
    const domestic = buildEngineInput(coerceDates(buildStockTransferApiBody(item(2_500_000, minor)), [...STOCK_DATE_FIELDS]));
    const foreign = {
      marketType: "foreign_stock", yearsResidentInKorea: 10, isListedForeignCorp: true, stockName: "Corp", countryCode: "US",
      shareCount: 1, transferDate: new Date("2026-04-10"), transferPriceMode: "total", totalTransferPriceForeign: 2_000_000,
      transferCurrencyCode: "USD", transferExchangeRate: 1, acquisitionDate: new Date("2021-01-02"), acquisitionMode: "actual",
      perShareAcquisitionPriceForeign: 1_000_000, acquisitionCurrencyCode: "USD", acquisitionExchangeRate: 1,
      capitalExpenditureForeign: 0, transferCostForeign: 0, hasForeignTax: true, foreignTaxPaidForeign: 190_000,
      foreignTaxCurrencyCode: "USD", foreignTaxExchangeRate: 1, foreignTaxMethod: "credit", isElectronicFiling: true,
    } as ForeignStockInput;
    const r = calculateStockTransferTaxAggregate([domestic, foreign]);
    expect([r.totalCalculatedTax, r.electronicFilingCredit, r.totalFinalTax]).toEqual([200_000, 10_000, 0]);
    expect(r.items[1]).toMatchObject({ electronicFilingCredit: 0, determinedTax: 10_000, finalTax: 10_000 });
  });

  it("확정신고는 공제 0과 안내", async () => {
    const r = await aggregate([item(200_000_000, { ...minor, filingType: "final" }), item(200_000_000, { ...minor, filingType: "final" })]);
    expect(r.electronicFilingCredit).toBe(0);
    expect(r.electronicFilingCreditNotice).toBeDefined();
  });

  it("단건 계산은 그대로 20,000", async () => {
    const r: StockTransferResult = await post(buildStockTransferApiBody(item(200_000_000, minor)));
    expect([r.calculatedTax, r.electronicFilingCredit, r.finalTax]).toEqual([39_500_000, 20_000, 39_480_000]);
  });
});

describe("통산 뒤 「단기30%」는 30%가 실제로 쓰인 종목에만 남는다", () => {
  const SHORT: F = { acquisitionDate: "2026-01-05" };
  const ruleCount = (r: StockTransferResult) => r.appliedRules.filter((x) => x === "단기30%").length;
  /** 장기 1,000주 · 단기 1,000주를 한 번에 180,000에 판 종목 */
  const mixed = (longPrice: number, shortPrice: number) =>
    majorForm({
      lotsMode: "split",
      acquisitionLots: [
        { ...createEmptyAcquisitionLot(), id: "l", acquisitionDate: "2023-01-10", shareCount: "1000", perShareAcquisitionPrice: String(longPrice) },
        { ...createEmptyAcquisitionLot(), id: "s", acquisitionDate: "2026-01-05", shareCount: "1000", perShareAcquisitionPrice: String(shortPrice) },
      ],
      transferLots: [{ id: "t", transferDate: "2026-04-01", shareCount: "2000", perShareTransferPrice: "180000" }],
    });

  it("차손 3억원과 통산해 과세표준이 0이면 없다", async () => {
    const [r] = (await aggregate([item(200_000_000, SHORT), item(-300_000_000)])).items;
    expect([r.taxBase, r.calculatedTax, ruleCount(r)]).toEqual([0, 0, 0]);
  });
  it("통산이 없으면 그대로 있다", async () => {
    const [r] = (await aggregate([item(200_000_000, SHORT), item(100_000_000)])).items;
    expect([r.appliedRate, ruleCount(r)]).toEqual([0.3, 1]);
  });
  it("혼합 종목의 단기분이 단기 차손으로 사라지면 없다", async () => {
    const [r] = (await aggregate([mixed(100_000, 100_000), item(-80_000_000, SHORT)])).items;
    expect([r.appliedRate, r.mixedRateDetail, ruleCount(r)]).toEqual([0.2, undefined, 0]);
  });
  it("혼합 종목의 장기분이 장기 차손으로 사라지면 한 번만 있다", async () => {
    const [r] = (await aggregate([mixed(100_000, 100_000), item(-80_000_000)])).items;
    expect([r.appliedRate, ruleCount(r)]).toEqual([0.3, 1]);
  });
  it("두 군이 모두 남으면 한 번만 있다", async () => {
    const [r] = (await aggregate([mixed(100_000, 100_000), item(-10_000_000)])).items;
    expect([r.mixedRateDetail !== undefined, ruleCount(r)]).toEqual([true, 1]);
  });
});
