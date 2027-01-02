/**
 * 부동산과의 §104⑤ 합산에서 영 §168② 차감(대주주로서 이미 낸 세액)을 잃지 않는다.
 * 설계서 docs/02-design/features/stock-review-followup-M.design.md §A-5 (TA1~TA9)
 * 시료: 다목 1,000주 × (300,000 − 100,000), 토지 차익 1억5천만(장기보유 12%) 또는 차손 3천만. 과세기간 2026.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { stubCrossRoutes, runRe, rec, reInput } from "./_helpers/cross-104-5-outside-basic-deduction";
import { majorForm } from "../tax-engine/stock-transfer/carryover-route-fixture";
import { callStockTransferTaxAPI, callStockTransferTaxAggregateAPI } from "@/lib/calc/stock-transfer-tax-api";
import { pickBestAllocation } from "@/lib/calc/cross-104-5-allocation";
import { extractOtherAssetSide, type CrossSide } from "@/lib/calc/cross-104-5-adapter";
import { callCross1045API } from "@/lib/calc/cross-104-5-api";
import { CrossResult } from "@/app/calc/cross-104-5/Cross1045Client";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

beforeEach(() => stubCrossRoutes());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const block = (credit: string, o: Partial<StockTransferFormData> = {}) =>
  majorForm({
    securityName: "다목", marketType: "other_asset", isQualifyingBlockShareholder: true,
    cumulativeTransferRatio: "60", blockShareholderRealEstateRatio: "60", blockShareholderOwnershipRatio: "60",
    aggregationFirstTransferDate: "2026-06-15", acquisitionDate: "2020-01-02", transferDate: "2026-06-15",
    shareCount: "1000", perShareAcquisitionPrice: "100000", perShareTransferPrice: "300000",
    filingType: "final", filingDate: "2027-05-20", priorMajorShareholderTax: credit, ...o,
  });
const heavy = majorForm({
  securityName: "라목", isHeavyRealEstateForRate: true, acquisitionDate: "2020-01-02", transferDate: "2026-06-15",
  shareCount: "1000", perShareAcquisitionPrice: "100000", perShareTransferPrice: "300000", filingType: "final", filingDate: "2027-05-20",
});
const ZERO: CrossSide = { taxBase: 0, clause1TaxBase: 0, clause1Tax: 0, nblClauseTaxBase: 0, nblClauseTax: 0, clause2Tax: 0 };
const sideOf = (r: object) => {
  const ex = extractOtherAssetSide(r as Record<string, unknown>);
  if (!ex.ok) throw new Error(ex.reason);
  return ex.side;
};
const alone = async (r: object) => callCross1045API({ taxYear: 2026, realEstate: ZERO, otherAsset: sideOf(r) });
const allocate = async (credit: string, loss: boolean) => {
  const shape = { loss, house: false };
  const { form, properties } = reInput(2026, 0, shape);
  const f = block(credit);
  const out = await pickBestAllocation({
    realEstateRecord: rec("re", "transfer", { __multiTransfer: true, ...form, properties }, await runRe(2026, 0, shape)),
    otherAssetRecord: rec("oa", "stock_transfer", f, await callStockTransferTaxAPI(f)),
    taxYear: 2026,
  });
  return { out, bySide: Object.fromEntries(out.candidates.map((c) => [c.side, c.cross])) };
};

describe("영 §168② 차감 — 부동산과의 §104⑤ 합산", () => {
  it("TA1: 부동산 0 — 주식 단독 산출 45,110,000과 같다", async () => {
    const r = await callStockTransferTaxAPI(block("10,000,000"));
    expect(r.calculatedTax).toBe(45_110_000);
    const c = await alone(r);
    expect([c.clause2Tax, c.clause168_2Deducted, c.calculatedTax, c.currentSum, c.difference])
      .toEqual([55_110_000, 10_000_000, 45_110_000, 45_110_000, 0]);
  });
  it("TA2·TA3: 토지 차익 — 105,860,000에서 한 번 빼 95,860,000", async () => {
    const { bySide } = await allocate("10,000,000", false);
    expect(bySide.real_estate).toMatchObject({ calculatedTax: 95_860_000, currentSum: 75_945_000, difference: 19_915_000 });
    expect(bySide.other_asset.calculatedTax).toBe(95_860_000);
  });
  it("TA4: 차감 입력이 다목 산출세액보다 크면 다목 몫까지만 — 부동산 몫은 깎지 않는다", async () => {
    const { out, bySide } = await allocate("100,000,000", false);
    expect(bySide.real_estate).toMatchObject({ clause168_2Deducted: 56_060_000, calculatedTax: 49_800_000 });
    expect(bySide.other_asset.calculatedTax).toBe(50_750_000);
    expect(out.best.side).toBe("real_estate");
  });
  it("TA5: 토지 차손 통산 뒤 — 33,710,000", async () => {
    const { out, bySide } = await allocate("10,000,000", true);
    expect(bySide.other_asset.calculatedTax).toBe(33_710_000);
    expect(bySide.real_estate.calculatedTax).toBe(34_660_000);
    expect(out.best.side).toBe("other_asset");
  });
  it("TA6: 9호 다목 — 74,860,000 − 10,000,000", async () => {
    const r = await callStockTransferTaxAPI(block("10,000,000", { nblRatioOfCorpAssets: "60" }));
    const c = await alone(r);
    expect([c.input.clause9TaxBase, c.clause2Tax, c.calculatedTax]).toEqual([197_500_000, 74_860_000, 64_860_000]);
    expect(c.input.otherClausesTax).toBe(0);
  });
  it("TA7: 다종목 다목+라목 — 단순합도 계산기가 낸 123,060,000", async () => {
    const r = await callStockTransferTaxAggregateAPI([block("10,000,000"), heavy]);
    const c = await alone(r);
    expect([c.clause2Tax, c.calculatedTax, c.currentSum]).toEqual([133_060_000, 123_060_000, 123_060_000]);
  });
  it("TA8: 1호가 이겨도 뺀다 — 비사업용 토지(8호) + 다목(1호)", async () => {
    const c = await callCross1045API({
      taxYear: 2026,
      realEstate: { ...ZERO, taxBase: 129_500_000, nblClauseTaxBase: 129_500_000, nblClauseTax: 42_835_000, clause2Tax: 42_835_000 },
      otherAsset: { ...ZERO, taxBase: 200_000_000, clause1TaxBase: 200_000_000, clause1Tax: 56_060_000, clause2Tax: 56_060_000, clause168_2Deducted: 10_000_000 },
    });
    expect([c.applied, c.clause1Tax, c.clause2Tax, c.calculatedTax]).toEqual(["clause1", 105_860_000, 98_895_000, 95_860_000]);
  });
  it("TA9: 차감이 없으면 새 키를 싣지 않는다", async () => {
    const side = sideOf(await callStockTransferTaxAPI(block("")));
    expect(side).not.toHaveProperty("clause168_2Deducted");
    const c = await callCross1045API({ taxYear: 2026, realEstate: ZERO, otherAsset: side });
    expect(c).not.toHaveProperty("clause168_2Deducted");
    expect(c.calculatedTax).toBe(55_110_000);
  });
  it("단순합은 주식 계산기가 낸 세액으로 더한다 — 차감액이 10원 단위가 아니어도 차이 0", async () => {
    const r = await callStockTransferTaxAPI(block("1,234,567"));
    expect(r.calculatedTax).toBe(53_875_430); // 55,110,000 − 1,234,567 = 53,875,433 → 10원 미만 절사
    const c = await alone(r);
    expect([c.calculatedTax, c.currentSum, c.difference]).toEqual([53_875_430, 53_875_430, 0]);
  });
  it("차감이 없으면 단순합은 종전 그대로다(절사하지 않는다)", async () => {
    const side = { ...ZERO, taxBase: 129_500_001, clause1TaxBase: 129_500_001, clause1Tax: 29_885_003, clause2Tax: 29_885_003 };
    expect((await callCross1045API({ taxYear: 2026, realEstate: ZERO, otherAsset: side })).currentSum).toBe(29_885_003);
  });
  it("화면 — 채택 금액(차감 전) · 차감 · 산출세액을 함께 보인다. 차감이 없으면 두 줄이 없다", async () => {
    const withCredit = await alone(await callStockTransferTaxAPI(block("10,000,000")));
    const a = render(<CrossResult result={withCredit} />).container.textContent ?? "";
    expect(a).toContain("2호 · 55,110,000");
    expect(a).toContain("대주주로서 납부한 세액 차감 (영 §168②)-10,000,000");
    expect(a).toContain("산출세액 (영 §168② 차감 후 · 10원 미만 절사)45,110,000");
    cleanup();
    const b = render(<CrossResult result={await alone(await callStockTransferTaxAPI(block("")))} />).container.textContent ?? "";
    expect(b).not.toContain("§168②");
  });
});
