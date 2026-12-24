/**
 * anchor — 역방향(첫 자산이 주택부수토지 · 함께 양도 주택) 배율 분리 × 상속 토지 취득가액(소령 §163⑨) 이중 공제 (V-17 T-8).
 *
 * 계획서 docs/00-pm/split-pre-deemed-inherited-land-double-deduction.plan.md §1.3 · Q-7 (a).
 * 화면은 ⑧이 이 순서를 막으므로 route 본문을 직접 만든다. 세율 mock.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = Record<string, any>;
const COMMON = {
  transferDate: "2026-02-16", expenses: 0, useEstimatedAcquisition: false, residencePeriodMonths: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, reductions: [], annualBasicDeductionUsed: 0, isOneHousehold: false, householdHousingCount: 2,
};
const ZONE = { buildingFootprintArea: 100, isUrbanArea: true, appurtenantLandZone: "metropolitan_residential" };
const body = (land: Record<string, unknown>) => ({
  ...COMMON, propertyType: "land", landNature: "appurtenant_to_housing", transferPrice: 500_000_000, acquisitionArea: 600, transferArea: 600,
  totalSalePrice: 1_000_000_000, standardPriceAtTransferForApportion: 500_000, standardPriceAtTransfer: 500_000_000, ...land,
  companionAssets: [{
    assetId: "h1", assetLabel: "주택", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-06-01", fixedAcquisitionPrice: 300_000_000,
    standardPriceAtTransfer: 500_000, directExpenses: 0, isOneHousehold: false, reductions: [], ...ZONE,
  }],
});
const POSTD = (d: string, v: number) => ({ mode: "post-deemed", inheritanceStartDate: d, assetKind: "land", reportedValue: v, reportedMethod: "supplementary", useSupplementaryHelper: true, landAreaM2: 600, publishedValueAtInheritance: v });
const PRED = (d: string, v: number) => ({ mode: "pre-deemed", inheritanceStartDate: d, assetKind: "land", reportedValue: v, standardPriceAtTransfer: 500_000_000 });

async function post(land: Record<string, unknown>) {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body(land)) }));
  const j = (await res.json()) as { data?: Body; error?: Body };
  expect(res.status, JSON.stringify(j.error)).toBe(200);
  const a = j.data!.aggregated as Body;
  const cards = (a.properties as Body[]).filter((p) => /__(appurtenant|excess)$/.test(String(p.propertyId)));
  return { tax: a.determinedTax as number, cards };
}

describe("V-17 역방향 — 첫 자산 부수토지 배율 분리 × 상속", () => {
  it("대조 R0 매매 2010 2억 — 121,060,000", async () => {
    const r = await post({ acquisitionCause: "purchase", acquisitionDate: "2010-06-01", acquisitionPrice: 200_000_000 });
    expect(r.tax).toBe(121_060_000);
    expect(r.cards.length).toBe(2);
  });

  it("T-8 R1 상속 2010 ① 2억 — 카드 각 1억 · 121,060,000", async () => {
    const r = await post({ acquisitionCause: "inheritance", acquisitionDate: "2010-06-01", decedentAcquisitionDate: "1970-01-01", acquisitionPrice: 0, inheritedAcquisition: POSTD("2010-06-01", 200_000_000) });
    expect(r.cards.map((c) => c.acquisitionPrice)).toEqual([100_000_000, 100_000_000]);
    expect(r.tax).toBe(121_060_000);
  });

  it("T-8 R2 상속 1980 ① 5천만 — 카드 각 2,500만 · 163,060,000", async () => {
    const r = await post({ acquisitionCause: "inheritance", acquisitionDate: "1980-05-01", decedentAcquisitionDate: "1970-01-01", acquisitionPrice: 0, inheritedAcquisition: PRED("1980-05-01", 50_000_000) });
    expect(r.cards.map((c) => c.acquisitionPrice)).toEqual([25_000_000, 25_000_000]);
    expect(r.tax).toBe(163_060_000);
  });
});
