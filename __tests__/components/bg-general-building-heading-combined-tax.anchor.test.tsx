/**
 * anchor — 일반건물·묶음 부담부증여의 상세 명세서 소제목·자산별 산식 + 증여자·수증자 총 세액 카드 (교재 노량진 사례에서 발견 · 표시 전용).
 *
 * 수정 前(실측 2026-12-22):
 *  1. 일반건물 §159 명세는 자산별 echo가 아니라 결과 최상위(단건·묶음)·일반건물 자산 상세(연간 합산)에 있는데 소제목 판정이 자산별 echo만 읽어,
 *     기준시가·환산·감정가액이 모두 「자산별 실지거래가액 합계」·「자본적지출·양도비 합계」로 적혔다.
 *  2. 연간 합산은 자산별 산식도 최상위만 읽어 「0 × 200,000,000 / (…) = 50,000,000」 꼴 거짓 등식이 됐다.
 *  3. 두 납세의무자의 세액 합계가 화면에 없었다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { runSingle, buildMultiBody, postMulti } from "../calc/_helpers/single-multi-route-parity";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { aggregateToFilingResult, BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { BurdenedGiftCombinedTaxCard } from "@/components/calc/results/transfer/BurdenedGiftCombinedTaxCard";
import type { AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferBurdenedGiftBreakdown } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import type { BundledApportionmentResult } from "@/lib/tax-engine/types/bundled-sale.types";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()); });
afterEach(cleanup);

const BG = { transferType: "burdened_gift", transferCause: "general", bgDonorRelation: "lineal_descendant", acquisitionCause: "purchase", acquisitionDate: "2015-03-01" };
const STD = { bgValuationMode: "sangjeungbeop_standard", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "200,000,000", bgMortgageSetAmount: "200,000,000" };
const MARKET = { bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1,000,000,000", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "500,000,000", bgMortgageSetAmount: "500,000,000" };
/** 토지 100㎡ × 2,000,000 · 건물 2억(양도시) / 토지 1억 · 건물 1억(취득시) */
const gb = (id: number, o: Record<string, unknown>) => ({
  ...makeDefaultAsset(id), ...BG, assetId: `g${id}`, addressJibun: `서울 강남구 테스트동 ${id}-${id}`, assetKind: "general_building",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential",
  gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000", bgGiftBuildingStdPriceAtTransfer: "200,000,000",
  gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", gbBuildingAcquisitionCause: "purchase", ...o,
});
const house = (id: number) => ({
  ...makeDefaultAsset(id), ...BG, assetId: `h${id}`, addressJibun: `서울 강남구 테스트동 ${id}-${id}`, assetKind: "housing", bgValuationMode: "sangjeungbeop_standard",
  bgLendingDepositTotal: "100,000,000", bgMortgageDebtAmount: "100,000,000", standardPriceAtTransfer: "1,000,000,000", standardPriceAtAcq: "500,000,000",
});
const formOf = (assets: unknown[]) =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-03-01", filingDate: "2026-05-31", totalTransferExpense: "0", isOneHousehold: false, householdHousingCount: "2",
    contractTotalPrice: "", assets, ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}),
  }) as unknown as TransferFormData;

type Bundled = { aggregated: AggregateTransferResult; apportionment: BundledApportionmentResult; transferBurdenedGiftBreakdown?: TransferBurdenedGiftBreakdown };
type Row = { value: number; formula: unknown; perAsset?: { value: number; formula?: unknown }[] };

async function bundled(form: TransferFormData): Promise<Bundled> {
  const s = await runSingle(form);
  expect(s.status, JSON.stringify(s.json).slice(0, 300)).toBe(200);
  return s.json.data as Bundled;
}
function rows(agg: AggregateTransferResult, whole: TransferBurdenedGiftBreakdown | undefined, form: TransferFormData, map?: Map<string, TransferFormData>) {
  const meta = { properties: agg.properties, aggregated: agg, ...(map ? { propertyFormMap: map } : {}) } as unknown as AggregateMeta;
  const items = buildStatementItems({ ...aggregateToFilingResult(agg), transferBurdenedGiftBreakdown: whole }, form, undefined, meta, undefined);
  return { acq: items.get("acquisitionPrice") as unknown as Row, exp: items.get("expenses") as unknown as Row };
}
async function single(form: TransferFormData) {
  const d = await bundled(form);
  return rows(d.aggregated, d.transferBurdenedGiftBreakdown, form);
}
async function annual(form: TransferFormData) {
  const m = await postMulti(await buildMultiBody([form]));
  expect(m.status, JSON.stringify(m.json).slice(0, 300)).toBe(200);
  return rows(m.json.data as AggregateTransferResult, undefined, form, new Map([["p1", form]]));
}

const LUMP = "자산별 개산공제·양도비 합계";
const ACTUAL_EXP = "자산별 자본적지출·양도비 합계";
const CASES: [string, Record<string, unknown>, string, string][] = [
  ["기준시가", STD, "자산별 취득가액 합계 — 취득시 기준시가 × 채무비율 (시행령 §159①1호)", LUMP],
  ["시가 + 환산", { ...MARKET, bgAcquisitionMethod: "converted" }, "자산별 환산취득가 합계", LUMP],
  ["시가 + 감정가액", { ...MARKET, bgAcquisitionMethod: "appraisal", bgPresumedAcquisitionLand: "200,000,000", bgPresumedAcquisitionBuilding: "300,000,000" }, "자산별 감정가액 합계 — 시행령 §163⑫·§176의2③2호", "자산별 필요경비 합계 (환산취득가·감정가액"],
  // 아래 둘은 종전 문구가 맞다 — 실지, 그리고 §97②2호 단서로 자본적지출·양도비를 고른 환산(개산공제 미적용)
  ["시가 + 실지", { ...MARKET, bgAcquisitionMethod: "actual", bgActualAcquisitionLand: "150,000,000", bgActualAcquisitionBuilding: "150,000,000" }, "자산별 실지거래가액 합계", ACTUAL_EXP],
  ["시가 + 환산 · 단서(자본적지출) 채택", { ...MARKET, bgAcquisitionMethod: "converted", capitalExpenditure: "900,000,000", directExpenses: "900,000,000" }, "자산별 실지거래가액 합계", ACTUAL_EXP],
];

describe("일반건물 부담부증여 — 상세 명세서 소제목은 실제 산정방식", () => {
  it.each(CASES)("%s — 단건 = 연간 합산", async (_n, o, acq, exp) => {
    const form = formOf([gb(1, o)]);
    const [s, a] = [await single(form), await annual(form)];
    for (const r of [s, a]) {
      expect(String(r.acq.formula).startsWith(acq), String(r.acq.formula)).toBe(true);
      expect(String(r.exp.formula).startsWith(exp), String(r.exp.formula)).toBe(true);
    }
    // 연간 합산의 자산별 산식 = 단건의 자산별 산식(종전 「0 × …」 · 「0 - 토지 …」)
    for (const k of ["acq", "exp"] as const) {
      expect(a[k].perAsset?.length).toBe(2);
      expect(a[k].perAsset?.map((p) => p.formula)).toEqual(s[k].perAsset?.map((p) => p.formula));
    }
  }, 60_000);

  it.each([
    ["일반건물 + 일반건물", [gb(1, STD), gb(2, STD)]],
    ["주택 + 일반건물", [house(1), gb(2, STD)]],
    ["주택 + 주택", [house(1), house(2)]],
  ])("함께 부담부증여 묶음(%s · 기준시가)", async (_n, assets) => {
    const r = await single(formOf(assets));
    expect(String(r.acq.formula)).toBe(CASES[0][2]);
    expect(String(r.exp.formula).startsWith(LUMP)).toBe(true);
  }, 60_000);
});

describe("주택 자산 행 — 개산공제를 「양도비」로 적지 않는다", () => {
  const NUM = /= ([0-9,]+)(?=\n|$)/g;
  const last = (f: unknown) => Number([...String(f).matchAll(NUM)].pop()![1].replace(/,/g, ""));
  // 양도가 10억 · 취득시 5억 · 채무 2억(묶음은 채무가 자산가액 비율로 재배분된다)
  it.each([
    ["주택 + 주택", [house(1), house(2)], [0, 1]],
    ["주택 + 일반건물", [house(1), gb(2, STD)], [0]],
  ] as const)("함께 부담부증여(%s)", async (_n, assets, idx) => {
    const r = await single(formOf([...assets]));
    for (const i of idx) {
      const [a, e] = [r.acq.perAsset![i], r.exp.perAsset![i]];
      expect(String(e.formula)).toContain("× 3% (개산공제, 소령 §163⑥)");
      expect(String(e.formula)).not.toContain("양도비 합계");
      expect(String(a.formula)).toContain("취득시 자산기준시가 × 채무액 / 증여재산 평가액");
      expect(last(a.formula)).toBe(a.value); // 적힌 산식의 끝 값 = 행 값
      expect(last(e.formula)).toBe(e.value);
    }
  }, 60_000);

  it("연간 합산도 같은 산식", async () => {
    const r = await annual(formOf([house(1)]));
    expect(String(r.exp.perAsset![0].formula)).toContain("× 3% (개산공제, 소령 §163⑥)");
    expect(last(r.exp.perAsset![0].formula)).toBe(r.exp.perAsset![0].value);
    expect(last(r.acq.perAsset![0].formula)).toBe(r.acq.perAsset![0].value);
  }, 60_000);

  it("부담부증여가 아닌 주택은 종전 문구", async () => {
    const plain = { ...house(1), transferType: "general", bgValuationMode: undefined, useEstimatedAcquisition: false, fixedAcquisitionPrice: "300,000,000", directExpenses: "3,000,000" };
    const form = Object.assign(formOf([plain]), { contractTotalPrice: "500,000,000" });
    const r = await annual(form);
    expect(String(r.exp.perAsset![0].formula)).not.toContain("개산공제");
    expect(String(r.acq.perAsset![0].formula)).not.toContain("채무액");
  }, 60_000);
});

describe("증여자·수증자 총 세액 카드", () => {
  const digits = (el: Element | null) => Number((el?.textContent ?? "").replace(/[^0-9]/g, ""));

  it("일괄 결과뷰 — 합계 = 양도소득세 총 납부세액 + 증여세 결정세액", async () => {
    const form = formOf([gb(1, STD)]);
    const d = await bundled(form);
    const gift = d.transferBurdenedGiftBreakdown!.giftTax!.finalTax;
    expect(d.aggregated.totalTax).toBeGreaterThan(0);
    expect(gift).toBeGreaterThan(0);
    const { getByTestId } = render(
      <BundledAllocationCard apportionment={d.apportionment} aggregated={d.aggregated} formData={form} transferBurdenedGiftBreakdown={d.transferBurdenedGiftBreakdown} />,
    );
    expect(digits(getByTestId("bg-combined-tax-total"))).toBe(d.aggregated.totalTax + gift);
  }, 60_000);

  it("증여세 명세가 없으면(무상이전분 0 · 부담부증여 아님) 그리지 않는다", () => {
    const { container } = render(<BurdenedGiftCombinedTaxCard transferTotalTax={1_000} breakdown={undefined} />);
    expect(container.innerHTML).toBe("");
    expect(render(<BurdenedGiftCombinedTaxCard transferTotalTax={1_000} breakdown={{}} />).container.innerHTML).toBe("");
  });
});
