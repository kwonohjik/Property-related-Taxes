/**
 * ST-60 — 다종목 주식 이력에서 기타자산 종목을 골라 부동산과 합산한다 (소득세법 §102①1호 · §103①1호 · §104⑤)
 * 설계서 docs/02-design/features/stock-review-medium-J.design.md §3
 * 시료: 라목 A·B 각 1,000주 × (300,000 − 100,000), 비상장 C 차익 2억
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubCrossRoutes, runRe, rec, reInput } from "./_helpers/cross-104-5-outside-basic-deduction";
import { majorForm } from "../tax-engine/stock-transfer/carryover-route-fixture";
import { callStockTransferTaxAggregateAPI } from "@/lib/calc/stock-transfer-tax-api";
import { buildCrossInjection } from "@/lib/calc/cross-102-2-apply";
import { pickBestAllocation } from "@/lib/calc/cross-104-5-allocation";
import { extractOtherAssetSide, otherAssetItemsOf, type OtherAssetResult } from "@/lib/calc/cross-104-5-adapter";
import {
  buildOtherAssetCandidates, crossableYears, buildRealEstateCandidates, generalBasicDeductionOf, savedBasicDeductionUsed, selectOtherAssetItems,
} from "@/lib/calc/cross-104-5-history";
import { recalcOtherAsset } from "@/lib/calc/cross-104-5-recalc";
import type { CalculationRecord } from "@/lib/storage/types";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d) };
});

const calls: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  calls.length = 0;
  stubCrossRoutes();
  const route = globalThis.fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>;
  vi.stubGlobal("fetch", (u: string, i?: RequestInit) => {
    calls.push({ url: u, body: JSON.parse(String(i?.body)) });
    return route(u, i);
  });
});
afterEach(() => vi.unstubAllGlobals());

const stock = (securityName: string, o: Partial<StockTransferFormData> = {}) =>
  majorForm({
    securityName, acquisitionDate: "2020-01-02", transferDate: "2026-06-15", shareCount: "1000",
    perShareAcquisitionPrice: "100000", perShareTransferPrice: "300000", filingType: "final", filingDate: "2027-05-20", ...o,
  });
const heavy = (name: string, o: Partial<StockTransferFormData> = {}) => stock(name, { isHeavyRealEstateForRate: true, ...o });
const A = heavy("라목A"), B = heavy("라목B"), C = stock("비상장C");

const multi = async (...items: StockTransferFormData[]): Promise<CalculationRecord> =>
  rec("multi", "stock_transfer", { __multiStock: true, items }, await callStockTransferTaxAggregateAPI(items));
const sideOf = (r: OtherAssetResult) => {
  const ex = extractOtherAssetSide(r as unknown as Record<string, unknown>);
  if (!ex.ok) throw new Error(ex.reason);
  return ex.side;
};
const land = async (loss: boolean) => {
  const { form, properties } = reInput(2026, 0, { loss, house: false });
  return rec("re", "transfer", { __multiTransfer: true, ...form, properties }, await runRe(2026, 0, { loss, house: false }));
};

describe("후보 고르기", () => {
  it("라목 2 + 비상장 1 다종목 이력 — 기타자산 두 종목만 고를 수 있다", async () => {
    const [c, ...rest] = buildOtherAssetCandidates([await multi(C, A, B)]);
    expect(rest).toEqual([]);
    expect(c.items).toEqual([
      { index: 1, label: "라목A", transferDate: "2026-06-15" },
      { index: 2, label: "라목B", transferDate: "2026-06-15" },
    ]);
    expect(c.extract).toMatchObject({ ok: false, needsRecalc: true });
  });
  it("비과세 종목은 고를 수 없고, 이름이 없으면 「종목 n」", () => {
    const r = rec("x", "stock_transfer", { __multiStock: true, items: [A, { ...B, securityName: "" }] }, {
      items: [{ basicDeductionGroup: "real_estate_and_other_asset", isExempt: true }, { basicDeductionGroup: "real_estate_and_other_asset" }],
    });
    expect(buildOtherAssetCandidates([r])[0].items).toEqual([{ index: 1, label: "종목 2", transferDate: "2026-06-15" }]);
  });
  it("주식만 담은 다종목 · 국외주식 · 국외전출세 · 분류 값이 없는 옛 주식 — 후보도 연도도 없다", async () => {
    const records = [
      await multi(C, stock("비상장D")),
      rec("f", "stock_transfer", { marketType: "foreign_stock", transferDate: "2026-04-10" }, { incomeTax: 1 }),
      rec("e", "stock_transfer", { marketType: "exit_tax", transferDate: "2026-04-10" }, {}),
      rec("old", "stock_transfer", C, { calculatedTax: 1 }),
      rec("empty", "stock_transfer", { __multiStock: true, items: [] }, { items: [] }),
    ];
    const oa = buildOtherAssetCandidates(records);
    expect(oa).toEqual([]);
    expect(crossableYears(buildRealEstateCandidates([await land(false)]), oa)).toEqual([]);
  });
  it("분류 값이 없는 옛 라목 이력은 후보로 남아 다시 계산 대상이다", () => {
    const [c] = buildOtherAssetCandidates([rec("old", "stock_transfer", A, { calculatedTax: 1 })]);
    expect(c.extract.ok).toBe(false);
    expect(c.items).toBeUndefined();
  });
});

describe("다시 계산", () => {
  it("나중에 생긴 칸이 없는 옛 라목 이력 — 산출 55,110,000", async () => {
    const old: Record<string, unknown> = { ...A };
    delete old.fraudulentPortion;
    expect(sideOf(await recalcOtherAsset(rec("old", "stock_transfer", old, {})))).toMatchObject({ taxBase: 197_500_000, clause2Tax: 55_110_000 });
  });
  it("A·B를 고르면 그 둘만 보낸다 — 과세표준 397,500,000 · 산출 133,060,000", async () => {
    const all = await multi(C, A, B);
    calls.length = 0;
    const r = await recalcOtherAsset(selectOtherAssetItems(all, [1, 2]));
    expect(calls).toHaveLength(1);
    expect(calls[0].body.items).toHaveLength(2);
    expect(JSON.stringify(calls[0].body)).not.toContain("crossLossOffsetIncome");
    expect(sideOf(r)).toEqual({
      taxBase: 397_500_000, clause1TaxBase: 397_500_000, clause1Tax: 133_060_000, nblClauseTaxBase: 0, nblClauseTax: 0, clause2Tax: 133_060_000,
    });
    expect(generalBasicDeductionOf(r)).toBe(2_500_000);
  });
  it("A만 고르면 단건으로 보낸다 — 과세표준 197,500,000 · 산출 55,110,000", async () => {
    const all = await multi(C, A, B);
    calls.length = 0;
    const r = await recalcOtherAsset(selectOtherAssetItems(all, [1]));
    expect(calls[0].body.items).toBeUndefined();
    expect(sideOf(r)).toMatchObject({ taxBase: 197_500_000, clause2Tax: 55_110_000 });
  });
  it("합산 결과에 과세되는 기타자산이 하나면 그 종목을 단건처럼 읽는다", async () => {
    const all = await multi(C, A);
    expect(extractOtherAssetSide(all.resultData)).toMatchObject({ ok: true, side: { taxBase: 197_500_000, clause1Tax: 55_110_000 } });
  });
  it("종목이 없거나 통산 금액 수가 다르면 사유를 던진다", async () => {
    await expect(recalcOtherAsset(rec("e", "stock_transfer", { __multiStock: true, items: [] }, {}))).rejects.toThrow("저장된 입력이 없어");
    await expect(recalcOtherAsset(rec("m", "stock_transfer", { __multiStock: true, items: [A, B] }, {}), { crossLossOffsetIncomes: [1] }))
      .rejects.toThrow("종목 수");
  });
  it("기사용 기본공제 — 저장값은 종목 중 최댓값, 주입하면 모든 종목에 같은 값", async () => {
    const r = rec("m", "stock_transfer", { __multiStock: true, items: [{ ...A, realEstateGroupBasicDeductionUsed: "1,000,000" }, B] }, {});
    expect(savedBasicDeductionUsed(rec("re", "transfer", {}, {}), r).otherAsset).toBe(1_000_000);
    const out = await recalcOtherAsset(r, { realEstateGroupBasicDeductionUsed: 2_500_000 });
    expect((calls.at(-1)!.body.items as { realEstateGroupBasicDeductionUsed: number }[]).map((i) => i.realEstateGroupBasicDeductionUsed))
      .toEqual([2_500_000, 2_500_000]);
    expect([generalBasicDeductionOf(out), sideOf(out).taxBase]).toEqual([0, 400_000_000]);
  });
});

describe("신고 단위 값 — 일부 종목만 골라도 그대로", () => {
  const oaUsed = (r: CalculationRecord) => savedBasicDeductionUsed(rec("re", "transfer", {}, {}), r).otherAsset;
  const used = (v: string) => ({ realEstateGroupBasicDeductionUsed: v });

  it("기사용 기본공제를 적은 종목을 빼도 남은 종목에 최댓값이 남는다 — 원래 이력은 그대로", async () => {
    const all = await multi({ ...A, ...used("0") }, { ...B, ...used("1,000,000") });
    const before = structuredClone(all);
    const onlyA = selectOtherAssetItems(all, [0]);
    expect(oaUsed(onlyA)).toBe(1_000_000);
    expect(generalBasicDeductionOf(await recalcOtherAsset(onlyA))).toBe(1_500_000);
    expect(all).toEqual(before);
  });
  it("주식 종목에 남은 숨은 값은 읽지 않는다 — 전송 때도 0으로 보내는 칸이다", async () => {
    const all = await multi({ ...C, ...used("2,000,000") }, { ...A, ...used("0") }, B);
    expect(oaUsed(selectOtherAssetItems(all, [1]))).toBe(0);
  });
});

describe("산출세액과 무관한 신고 칸은 다시 계산을 막지 않는다", () => {
  /** 2026-02-20 · 2026-05-15로 나눠 판 라목 — 예정신고면 §105①1호 달 단위 게이트에 걸린다 */
  const splitHeavy = (o: Partial<StockTransferFormData> = {}) =>
    heavy("분할라목", {
      lotsMode: "split",
      acquisitionLots: [{ id: "a", acquisitionDate: "2020-01-02", acquisitionCause: "purchase", shareCount: "1000", perShareAcquisitionPrice: "100000" }],
      transferLots: ["2026-02-20", "2026-05-15"].map((transferDate, i) => ({ id: `t${i}`, transferDate, shareCount: "500", perShareTransferPrice: "300000" })),
      ...o,
    } as Partial<StockTransferFormData>);

  it("전체로는 기한이 지난 무신고인데 기타자산만 보면 기한 안인 이력", async () => {
    const late: Partial<StockTransferFormData> = { filingType: "preliminary", filingViolation: "non_report", filingDate: "2026-09-15" };
    const all = await multi(stock("비상장C", { transferDate: "2026-02-10", ...late }), heavy("라목A", { transferDate: "2026-07-10", ...late }));
    const before = structuredClone(all);
    const r = await recalcOtherAsset(selectOtherAssetItems(all, [1]));
    expect(sideOf(r)).toMatchObject({ taxBase: 197_500_000, clause2Tax: 55_110_000 });
    expect(all).toEqual(before);
  });

  it("가산세 선언·납부지연·예정신고 기납부가 있어도 산출세액 쪽 값은 선언이 없을 때와 같다", async () => {
    const declared: Partial<StockTransferFormData> = {
      filingViolation: "under_report", originalFiledTax: "1000000", unpaidTax: "5000000", paymentDeadline: "2027-05-31",
      actualPaymentDate: "2027-09-30", preliminaryPaidTax: "3000000", preliminaryPaidLocalTax: "300000",
    };
    const plain = await multi(A, B);
    const all = await multi({ ...A, ...declared }, { ...B, ...declared });
    expect(sideOf(all.resultData as unknown as OtherAssetResult)).toEqual(sideOf(plain.resultData as unknown as OtherAssetResult));
    const r = await recalcOtherAsset(all);
    expect(sideOf(r)).toEqual(sideOf(plain.resultData as unknown as OtherAssetResult));
  });

  it("2월·5월 분할 예정신고 단건 이력 — 다시 계산·배분·차손 통산이 모두 된다", async () => {
    // 저장된 결과는 확정신고로 낸 값과 같다(산출 55,110,000) — 게이트가 생기기 전의 예정신고 이력
    const saved = splitHeavy({ filingType: "preliminary", filingDate: "2026-04-30" });
    const expected = await recalcOtherAsset(rec("f", "stock_transfer", splitHeavy(), {}));
    const otherAssetRecord = rec("oa", "stock_transfer", saved, expected);
    expect(sideOf(await recalcOtherAsset(otherAssetRecord))).toEqual(sideOf(expected));
    expect(sideOf(expected).clause2Tax).toBe(55_110_000);

    for (const loss of [false, true]) {
      const out = await pickBestAllocation({ realEstateRecord: await land(loss), otherAssetRecord, taxYear: 2026 });
      expect([out.failures, out.crossLossSkipped]).toEqual([[], undefined]);
      expect(out.crossLoss !== null).toBe(loss);
      const final = await pickBestAllocation({
        realEstateRecord: await land(loss), otherAssetRecord: rec("oa", "stock_transfer", splitHeavy(), expected), taxYear: 2026,
      });
      expect(out.best.cross).toEqual(final.best.cross);
    }
  });
});

describe("부동산과 합산", () => {
  it.each([
    ["A·B", [1, 2], 2],
    ["A만", [1], 1],
  ] as const)("%s + 부동산 — 과세표준 합계에 기본세율 1회", async (_, picked, count) => {
    const realEstateRecord = await land(false);
    const reIncome = (realEstateRecord.resultData as { properties: { income: number }[] }).properties[0].income;
    const out = await pickBestAllocation({
      realEstateRecord, otherAssetRecord: selectOtherAssetItems(await multi(C, A, B), picked), taxYear: 2026,
    });
    const base = reIncome + count * 200_000_000 - 2_500_000;
    // 소득세법 §55①: 3억 초과 5억 이하 40% − 25,940,000 · 5억 초과 10억 이하 42% − 35,940,000
    const tax = base > 500_000_000 ? (base * 42) / 100 - 35_940_000 : (base * 40) / 100 - 25_940_000;
    expect(base).toBeGreaterThan(300_000_000);
    expect(out.failures).toEqual([]);
    expect(out.candidates.map((c) => c.cross.calculatedTax)).toEqual([tax, tax]);
  });

  it("부동산 차손 3천만원 + 라목 2억 + 라목 −5천만 — 기타자산 1억2천만원만 남는다 (산출 25,685,000)", async () => {
    const realEstateRecord = await land(true);
    const gain = heavy("이익", { transferDate: "2026-03-15" });
    const loss = heavy("손실", { transferDate: "2026-06-15", perShareTransferPrice: "50000" });
    const otherAssetRecord = await multi(gain, loss);
    expect(extractOtherAssetSide(otherAssetRecord.resultData)).toMatchObject({ side: { clause2Tax: 36_185_000 } });

    const built = buildCrossInjection(
      realEstateRecord.resultData as never, otherAssetRecord.resultData as unknown as OtherAssetResult, ["이익", "손실"],
    );
    expect(built).toMatchObject({
      ok: true,
      injection: {
        realEstateExternalRows: [{ id: "other-asset-1", income: 200_000_000 }, { id: "other-asset-2", income: -50_000_000 }],
        otherAssetIncomes: [120_000_000, 0],
      },
    });
    const out = await pickBestAllocation({ realEstateRecord, otherAssetRecord, taxYear: 2026 });
    expect(out.crossLoss?.assets.map((a) => a.label).slice(-2)).toEqual(["기타자산 · 이익", "기타자산 · 손실"]);
    expect(out.best.cross.calculatedTax).toBe(25_685_000);
    expect(otherAssetItemsOf(out.best.otherAsset).map((i) => i.transferIncome)).toEqual([120_000_000, 0]);
  });
});
