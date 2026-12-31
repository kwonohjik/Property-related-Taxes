/**
 * SR1225-139 — 고가주택(12억 초과 부분과세) 단위에서 주택 카드에 토지·건물 구분이 없으면 기획재정부 재산세제과-915(2011.10.27.) 방식(기준면적 이내 토지분 =
 * 전체 부수토지 차익의 안분값 − 배율 초과분 차익)에 필요한 토지 차익을 알 수 없다. 세액은 바꾸지 않고(자동 안분 금지) 그 사실을 고지한다.
 *
 * 시료(계획서 D §4.4): 2013-07-10 취득 6억 · 양도 14억 · 2026-08-20 · 정착 80㎡ · 대지 400㎡(수도권 주거 3배 → 초과 160㎡).
 *   한 자산 48,503,162 · 주택 카드(240㎡) + 배율 초과 토지 카드(160㎡) 55,320,939(종전 고지 0건) · 주택 카드를 토지·건물로 나누면 48,503,162.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, mk, issues, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const STD = { standardPriceAtAcq: "350000000", standardPricePerSqmAtAcq: "500000", buildingStandardPriceAtAcq: "150000000", standardPricePerSqmAtTransfer: "1000000", buildingStandardPriceAtTransfer: "300000000", standardPriceAtTransfer: "700000000" };
const W = (o: J = {}): J =>
  HOUSE({
    acquisitionDate: "2013-07-10", fixedAcquisitionPrice: "600000000", actualSalePrice: "1400000000", buildingFootprintArea: "80", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true,
    areaScenario: "same", acquisitionArea: "400", transferArea: "400", surchargeReliefHouse: "no", ...STD, ...o,
  });
const P = (o: J = {}): J => W({ acquisitionArea: "240", transferArea: "240", actualSalePrice: "1080000000", fixedAcquisitionPrice: "462857143", standardPriceAtAcq: "270000000", standardPriceAtTransfer: "540000000", ...o });
const C = LAND({
  assetId: "asset-L", acquisitionDate: "2013-07-10", fixedAcquisitionPrice: "137142857", actualSalePrice: "320000000", acquisitionArea: "160", transferArea: "160", landNature: "appurtenant",
  standardPricePerSqmAtTransfer: "1000000", standardPriceAtTransfer: "160000000",
});
const SP: J = {
  hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2013-07-10", landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "205714286", buildingAcquisitionPrice: "257142857",
  saleSplitMode: "actual", landTransferPrice: "480000000", buildingTransferPrice: "600000000", landStandardPriceAtTransfer: "240000000", buildingStandardPriceAtTransfer: "300000000",
};
const NOTICE = "기획재정부 재산세제과-915(2011.10.27.) 회신 방식을 적용하지 못했습니다";

async function calc(assets: J[]): Promise<{ tax: number | undefined; warnings: string[] }> {
  const f = mk({ assets, n: 0, td: "2026-08-20" });
  expect(issues(f)).toEqual([]);
  const x = await run(f);
  expect(x.status, x.err).toBe(200);
  return { tax: taxOf(x), warnings: x.r?.warnings ?? [] };
}

describe("SR1225-139 915 방식을 못 쓴 사실 고지", () => {
  it("주택 카드(토지·건물 구분 없음) + 배율 초과 토지 카드 — 세액 그대로(55,320,939) · 고지 1건(확인 필요)", async () => {
    const r = await calc([P(), C]);
    expect(r.tax).toBe(55_320_939);
    const hits = r.warnings.filter((w) => w.includes(NOTICE));
    expect(hits).toHaveLength(1);
    expect(hits[0]).toContain("확인 필요");
  }, 30_000);

  it("주택 카드를 토지·건물로 나눈 묶음(48,503,162)과 한 자산(48,503,162)에는 고지가 없다", async () => {
    const split = await calc([P(SP), C]);
    expect(split.tax).toBe(48_503_162);
    expect(split.warnings.some((w) => w.includes(NOTICE))).toBe(false);
    const one = await calc([W()]);
    expect(one.tax).toBe(48_503_162);
    expect(one.warnings.some((w) => w.includes(NOTICE))).toBe(false);
  }, 60_000);
});
