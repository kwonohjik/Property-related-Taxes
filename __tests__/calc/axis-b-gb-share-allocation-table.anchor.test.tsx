/**
 * anchor — 일반건물 축 B(같은 물건 지분 분할) 「양도가액 안분」 표는 **지분별로 묶는다** (계획서 one-house-display-remaining-4 D4 · PR-3).
 *
 * 결함(실측): 지분마다 그 지분 안에서 토지·건물을 물건 기준시가로 다시 안분해(영 §166⑥) 행이 「지분 수 × 파트 수」다. 행 기준시가는
 *   물건 전체 값, 비율은 지분 안 비율(합 1)인데 표가 이를 이어 붙여 합계 기준시가가 지분 수 배(60/40 → 800,000,000 · 3지분 → 1,200,000,000),
 *   합계 비율 「100%」는 행 비율 합(200%·300%)과 어긋났고, 지분 양도가액이 표에 없어 행을 맞춰 볼 수 없었다.
 *
 * 수정(사용자 결정 P4-Q8 (a)·P4-Q9): 지분마다 머리 행 「자산 k (지분 r%)」(결과 블록 `shareName`과 같은 글자 · route echo `shareBlockEcho`)
 *   + 지분 양도가액(그 지분 카드 양도가액의 합 — route echo `shareFormulaEcho`는 부담부증여에서 1~2원 갈려 쓰지 않는다, D4-4) → 기존 행 → 소계(기준시가 = 지분 행 합 = 물건 기준시가 · 100% · 지분 양도가액). 맨 아래 합계는 양도가액만,
 *   기준시가·비율은 「—」. 세액·엔진·API 무변경.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | D4-1 | 60/40 | 머리 행 2 · 머리 양도가액 = echo = 지분 행 합(600,000,000 / 400,000,000) · 소계 기준시가 400,000,000 × 2 · 합계 기준시가 「—」 |
 * | D4-2 | 60/40 + 비사업용 초과분(바닥 20㎡) | 소계 = 160M + 40M + 200M = 400,000,000 |
 * | D4-3 | 50/30/20 | 합계 기준시가 1,200,000,000 없음 · 소계 3개 |
 * | D4-4 | 부담부증여 60/40 · 채무 500,000,001 | 머리 양도가액 = 소계(카드 값 합) · echo 200,000,001 아님 |
 * | G-2 | [픽스처] 지분마다 한 행 | 지분 배분 표 — 묶지 않음 |
 * | G-1 | 100% 단건(지분 축 없음) | 종전 표 — 머리·소계 없음 · 합계 기준시가 400,000,000 · 「100%」 |
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { runCalc } from "./_helpers/redev-one-house-route";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});
afterEach(() => {
  cleanup();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const TOTAL = 1_000_000_000;
const PROPERTY_LEVEL = {
  landArea: 100, buildingArea: 200, buildingFootprintArea: 50, transferLandPricePerSqm: 2_000_000, transferBuildingStdPrice: 200_000_000,
  zoneType: "general_residential" as const,
};
const valuation = (base: object, acqLand: number, acqBld: number) => ({
  ...base, acquisitionLandPricePerSqm: acqLand, acquisitionBuildingStdPrice: acqBld, buildingAcquisitionCause: "purchase" as const,
});
const share = (k: number, ratio: number, acq: string, base: object = PROPERTY_LEVEL) => ({
  shareId: `share-${k}`, shareLabel: `자산 ${k}`, ownershipRatio: ratio, acquisitionDate: acq, valuation: valuation(base, 1_000_000, 100_000_000),
});
const COMMON = {
  propertyType: "general_building" as const, transferDate: "2024-03-01", acquisitionPrice: 0, expenses: 0, useEstimatedAcquisition: true,
  householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false,
  isOneHousehold: false, reductions: [] as unknown[], annualBasicDeductionUsed: 0, residencePeriodMonths: 0,
};
const fractionalBody = (shares: Any[]) => ({
  ...COMMON, transferPrice: TOTAL, totalPropertyTransferPrice: TOTAL, acquisitionDate: shares[0].acquisitionDate,
  generalBuildingValuation: shares[0].valuation, generalBuildingShares: shares,
});

async function call(body: object) {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}

/** 화면 판정(`isFullFractionalBundle`)이 읽는 지분 칸만 채운 폼 — 계산은 위 route 본문으로 한다. */
function formOf(ratios: number[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2024-03-01",
    contractTotalPrice: String(TOTAL),
    assetSplitMode: ratios.length > 1 ? "fractional" : undefined,
    assets: ratios.map((r, i) => ({
      ...makeDefaultAsset(i + 1), assetId: `a${i}`, assetKind: "general_building",
      ...(ratios.length > 1 ? { ownershipNumerator: String(r * 100), ownershipDenominator: "100" } : {}),
    })),
  } as unknown as TransferFormData;
}

async function renderTable(body: object, ratios: number[]) {
  const data = await call(body);
  const c = render(
    <BundledAllocationCard apportionment={data.apportionment} aggregated={data.aggregated} formData={formOf(ratios)} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
  ).container;
  const table = [...c.querySelectorAll("table")].find((t) => (t.closest("div")?.querySelector("h3")?.textContent ?? "") === "양도가액 안분")!;
  const cells = (sel: string) => [...table.querySelectorAll(sel)].map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").trim()));
  return { data, table, heads: cells("tr[data-share-head]"), subtotals: cells("tr[data-share-subtotal]"), foot: cells("tfoot tr")[0] };
}
const won = (n: number) => n.toLocaleString("ko-KR");
const sumOf = (rows: Any[], k: number) => rows.filter((a) => a.assetId.endsWith(`#${k}`)).reduce((s, a) => s + a.allocatedSalePrice, 0);

describe("일반건물 축 B — 양도가액 안분 표를 지분별로 묶는다", () => {
  it("D4-1 60/40 → 머리 행·소계 · 머리 양도가액 = echo = 지분 행 합 · 합계 기준시가 「—」", async () => {
    const { data, heads, subtotals, foot } = await renderTable(fractionalBody([share(1, 0.6, "2009-03-01"), share(2, 0.4, "2015-03-01")]), [0.6, 0.4]);
    const echo = data.aggregated.generalBuildingValuationDetail.shareFormulaEcho;
    expect([echo["0"].shareTransferPrice, echo["1"].shareTransferPrice]).toEqual([600_000_000, 400_000_000]);
    const rows = data.apportionment.apportioned;
    expect([sumOf(rows, 0), sumOf(rows, 1)]).toEqual([600_000_000, 400_000_000]);
    expect(heads).toEqual([
      ["자산 1 (지분 60%)", won(600_000_000)],
      ["자산 2 (지분 40%)", won(400_000_000)],
    ]);
    expect(subtotals).toEqual([
      ["소계", won(400_000_000), "100%", won(600_000_000)],
      ["소계", won(400_000_000), "100%", won(400_000_000)],
    ]);
    expect(foot).toEqual(["합계", "—", "—", won(TOTAL)]);
  });

  it("D4-2 60/40 비사업용 초과분 → 지분 소계 160M + 40M + 200M = 400,000,000", async () => {
    const NBL = { ...PROPERTY_LEVEL, buildingFootprintArea: 20 };
    const { data, subtotals } = await renderTable(fractionalBody([share(1, 0.6, "2009-03-01", NBL), share(2, 0.4, "2015-03-01", NBL)]), [0.6, 0.4]);
    expect(data.apportionment.apportioned.filter((a: Any) => a.assetId.endsWith("#0")).map((a: Any) => a.standardPriceAtTransfer).sort()).toEqual(
      [160_000_000, 200_000_000, 40_000_000].sort(),
    );
    expect(subtotals.map((r) => r[1])).toEqual([won(400_000_000), won(400_000_000)]);
  });

  it("D4-3 50/30/20 → 소계 3개 · 합계 기준시가 1,200,000,000 없음", async () => {
    const { table, heads, subtotals, foot } = await renderTable(
      fractionalBody([share(1, 0.5, "2009-03-01"), share(2, 0.3, "2012-03-01"), share(3, 0.2, "2015-03-01")]),
      [0.5, 0.3, 0.2],
    );
    expect(heads.map((h) => h[0])).toEqual(["자산 1 (지분 50%)", "자산 2 (지분 30%)", "자산 3 (지분 20%)"]);
    expect(subtotals.map((r) => r[3])).toEqual([won(500_000_000), won(300_000_000), won(200_000_000)]);
    expect(table.textContent).not.toContain(won(1_200_000_000));
    expect(foot).toEqual(["합계", "—", "—", won(TOTAL)]);
  });

  it("D4-4 부담부증여 60/40 · 채무 500,000,001 → 머리 양도가액 = 소계(카드 값 합) — route echo(200,000,001)가 아니다", async () => {
    // 픽스처: `__tests__/api/transfer.route.gb-burdened-gift-shares.anchor.test.ts` K5(시가 · 환산) — 채무만 끝수가 나게 바꿨다(Fable 실측 B2).
    const gbForm = (id: number, over: Record<string, unknown>) => ({
      ...makeDefaultAsset(id), assetKind: "general_building", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", gbBuildingAcquisitionCause: "purchase",
      gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", ...over,
    });
    const f = {
      ...createDefaultTransferFormData(),
      transferDate: "2026-03-01", filingDate: "2026-05-31", houses: [], presaleRights: [], contractTotalPrice: "1,000,000,000", totalTransferExpense: "0",
      householdHousingCount: "2", isOneHousehold: false, assetSplitMode: "fractional",
      assets: [
        gbForm(1, {
          addressJibun: "서울 강남구 테스트동 1-1", gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential",
          gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000", bgGiftBuildingStdPriceAtTransfer: "200,000,000",
          transferType: "burdened_gift", transferCause: "general", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1,000,000,000",
          bgDonorRelation: "lineal_descendant", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "500,000,001", bgMortgageSetAmount: "500,000,001",
          bgAcquisitionMethod: "converted", ownershipNumerator: "60", ownershipDenominator: "100",
        }),
        gbForm(2, { ownershipNumerator: "40", ownershipDenominator: "100" }),
      ],
    } as unknown as TransferFormData;
    const r = await runCalc(f);
    expect(r.issues).toEqual([]);
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    const data = r.json.data;
    expect(data.aggregated.generalBuildingValuationDetail.shareFormulaEcho["1"].shareTransferPrice).toBe(200_000_001);
    const c = render(
      <BundledAllocationCard apportionment={data.apportionment} aggregated={data.aggregated} formData={f} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
    ).container;
    const rowsOf = (sel: string) => [...c.querySelectorAll(sel)].map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").trim()));
    const heads = rowsOf("tr[data-share-head]");
    const subs = rowsOf("tr[data-share-subtotal]");
    expect(heads.map((h) => h[0])).toEqual(["자산 1 (지분 60%)", "자산 2 (지분 40%)"]);
    expect(heads.map((h) => h[1])).toEqual(subs.map((s) => s[3]));
    expect(heads.map((h) => h[1])).toEqual([won(sumOf(data.apportionment.apportioned, 0)), won(sumOf(data.apportionment.apportioned, 1))]);
  });

  it("G-2 [픽스처] echo는 있으나 지분마다 한 행(지분 배분 표) → 묶지 않음", async () => {
    const data = await call(fractionalBody([share(1, 0.6, "2009-03-01"), share(2, 0.4, "2015-03-01")]));
    const apportionment = { ...data.apportionment, apportioned: data.apportionment.apportioned.filter((a: Any) => a.assetId.startsWith("land#")) };
    expect(apportionment.apportioned).toHaveLength(2);
    const c = render(
      <BundledAllocationCard apportionment={apportionment} aggregated={data.aggregated} formData={formOf([0.6, 0.4])} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
    ).container;
    expect([...c.querySelectorAll("h3")].map((h) => h.textContent)).toContain("양도가액 지분 배분");
    expect(c.querySelectorAll("tr[data-share-head], tr[data-share-subtotal]")).toHaveLength(0);
  });

  it("G-1 100% 단건 → 종전 표(머리·소계 없음 · 합계 기준시가 400,000,000 · 100%)", async () => {
    const s = share(1, 1, "2009-03-01");
    const body = { ...COMMON, transferPrice: TOTAL, acquisitionDate: s.acquisitionDate, generalBuildingValuation: s.valuation };
    const { heads, subtotals, foot } = await renderTable(body, [1]);
    expect(heads).toEqual([]);
    expect(subtotals).toEqual([]);
    expect(foot).toEqual(["합계", won(400_000_000), "100%", won(TOTAL)]);
  });
});
