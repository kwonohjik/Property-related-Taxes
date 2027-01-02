/**
 * §154⑧1호 통산 근거 줄은 함께 양도 결과의 자산 카드에도 나온다 — 종전에는 주 자산의 계산 단계에만 실리고,
 * 일괄 화면은 합산 단계와 카드만 그려 화면·인쇄 어디에도 없었다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()),
  preloadTaxRates: vi.fn(),
}));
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
const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { pdfTextsFromView } from "./_helpers/result-pdf-texts";
import { runCalc, redevAptForm, allIssues } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});
afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

const LINE = '[data-testid="self-rebuild-basis"]';
const LAND_PRICE = 300_000_000;
/** PDF 「계산 상세 주석」의 통산 근거 줄 — 줄 머리에 「※ 」와 자산 라벨이 붙는다. */
const PDF_LINE = "1세대1주택 보유·거주기간 — 헐린 주택 통산";

/** 헐고 다시 지은 주택(주 자산) + 나대지 — 구분 기재 함께 양도. */
function bundle(price: string, demolitionDate: string): TransferFormData {
  const base = redevAptForm({
    kind: "housing", price, count: "1", houses: [],
    assetOver: {
      acquisitionDate: "2022-09-01", regionCode: "1111010100", residencePeriods: [{ moveInDate: "2022-09-01", moveOutDate: "2023-03-20" }], fixedAcquisitionPrice: "500000000",
      sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2015-03-01",
      selfRebuildDemolitionDate: demolitionDate, selfRebuildPriorResidenceMonths: "30",
    },
    formOver: { transferDate: "2023-03-20", filingDate: "2023-12-31" } as never,
  });
  const land = {
    ...makeDefaultAsset(2), assetId: "land2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
    fixedAcquisitionPrice: "100000000", actualSalePrice: String(LAND_PRICE), addressJibun: "경상북도 구미시 송정동 9", landArea: "300", landNature: "standalone",
  };
  return {
    ...base,
    contractTotalPrice: String(Number(price) + LAND_PRICE),
    assetSplitMode: "companion",
    bundledSaleMode: "actual",
    assets: [{ ...base.assets[0], actualSalePrice: price }, land],
  } as unknown as TransferFormData;
}

async function show(price: string, demolitionDate: string) {
  const f = bundle(price, demolitionDate);
  expect(allIssues(f)).toEqual([]);
  const r = await runCalc(f);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  expect(r.json.data.mode).toBe("bundled");
  const props = r.json.data.aggregated.properties as PerPropertyBreakdown[];
  const c = render(
    <BundledAllocationCard apportionment={r.json.data.apportionment} aggregated={r.json.data.aggregated} formData={f} ownershipMap={new Map()} />,
  ).container;
  const lines = [...c.querySelectorAll(LINE)].map((e) => e.textContent ?? "");
  return { house: props.find((p) => p.propertyId === "primary")!, lines };
}

describe("함께 양도 자산 카드 — §154⑧1호 근거 줄", () => {
  it("고가주택 일부 과세 — 주택 카드에만 1개", async () => {
    const { house, lines } = await show("1500000000", "2021-03-01");
    expect(house.isExempt).toBe(false);
    expect(house.isPartialExempt).toBe(true);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("1세대1주택 보유·거주기간 — 헐린 주택 통산");
    expect(lines[0]).toContain("헐기 전 주택 취득일 2015-03-01");
    expect(lines[0]).toContain("⑧1호");
  }, 60_000);

  it("전액 비과세", async () => {
    const { house, lines } = await show("900000000", "2021-03-01");
    expect(house.isExempt).toBe(true);
    expect(lines).toHaveLength(1);
  }, 60_000);

  it("멸실일이 없어 통산하지 않으면 줄이 없다", async () => {
    const { lines } = await show("1500000000", "");
    expect(lines).toEqual([]);
  }, 60_000);
});

describe("함께 양도 「선택 항목 PDF」 — §154⑧1호 근거 줄", () => {
  it.each([
    ["고가주택 일부 과세", "1500000000"],
    ["전액 비과세", "900000000"],
  ])("%s — 주 자산 라벨이 붙은 줄 1개", async (_n, price) => {
    const { house } = await show(price, "2021-03-01");
    const lines = pdfTextsFromView(downloadMock).filter((t) => t.includes(PDF_LINE));
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith(`※ [${house.propertyLabel}] ${PDF_LINE}`)).toBe(true);
    expect(lines[0]).toContain("헐기 전 주택 취득일 2015-03-01");
    expect(lines[0]).toContain("⑧1호");
  }, 60_000);

  it("통산하지 않으면 줄이 없다", async () => {
    await show("1500000000", "");
    expect(pdfTextsFromView(downloadMock).filter((t) => t.includes(PDF_LINE))).toEqual([]);
  }, 60_000);
});
