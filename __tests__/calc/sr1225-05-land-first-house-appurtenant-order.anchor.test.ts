/**
 * SR1225-05 관련 추가 결정 7(2026-12-25 · 21건 밖 관찰) — 주택과 부수토지 카드를 함께 양도하는데 **토지가 첫 자산**이면 ⑧ · ⑫에서 막고
 * 주택을 첫 자산으로 넣게 한다. 입력 순서만 다른 같은 사실이 종전 793,575,000(토지 먼저 — 정착면적을 채워도 같다)과
 * 911,875,000(주택 먼저 · 정착 100㎡)으로 갈렸다. 주택을 첫 자산으로 넣은 값은 `sr1225-05-appurtenant-card-footprint-required` anchor가 고정한다.
 *
 * ⑫ 예외: 부수토지 첫 자산 + 일반 주택 1건(주택 카드에 정착면적 있음 — 직접 호출)은 route가 주택 먼저와 같게 계산하는 G1 역방향 경로라
 * API에서는 막지 않는다(`reverseAppurtenantWireHouse`). ⑧은 종전대로 막는다(`reverseAppurtenantHouseAssetId`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, mk, issues, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const FP = { buildingFootprintArea: "100", isUrbanArea: true, appurtenantLandZone: "metropolitan_residential" };
const H = (o: J = {}) => HOUSE({ assetId: "asset-H", actualSalePrice: "1600000000", fixedAcquisitionPrice: "400000000", acquisitionArea: "200", transferArea: "200", ...FP, ...o });
const AL = (o: J = {}) => LAND({ assetId: "asset-L", landNature: "appurtenant", actualSalePrice: "400000000", fixedAcquisitionPrice: "100000000", acquisitionArea: "50", transferArea: "50", ...o });
const PL = (o: J = {}) => LAND({ assetId: "asset-P", landNature: "standalone", actualSalePrice: "100000000", fixedAcquisitionPrice: "50000000", acquisitionArea: "50", transferArea: "50", ...o });

describe("SR1225-05 결정 7 — 주택 + 부수토지 카드 묶음에서 토지가 첫 자산이면 막는다", () => {
  it("일반 토지 첫 자산 + 주택 + 부수토지 — ⑧ 오류 · API 400", async () => {
    const f = mk({ assets: [PL(), H(), AL()], n: 1 });
    const errs = issues(f).filter((s) => s.startsWith("0:landNature:") && s.includes("주택을 첫 자산으로"));
    expect(errs).toHaveLength(1);
    const x = await run(f);
    expect(x.status).toBe(400);
    expect(x.err).toContain("주택을 첫 자산으로");
  }, 30_000);

  it("같은 사실을 주택 먼저 넣으면 911,875,000", async () => {
    const f = mk({ assets: [H(), PL(), AL()], n: 1 });
    expect(issues(f)).toEqual([]);
    expect(taxOf(await run(f))).toBe(911_875_000);
  }, 30_000);

  it("부수토지 첫 자산 + 주택 2건 — ⑧ 오류 · API 400", async () => {
    const f = mk({ assets: [AL({ assetId: "asset-l1" }), H({ assetId: "asset-h2" }), H({ assetId: "asset-h3", actualSalePrice: "500000000" })], n: 1 });
    expect(issues(f).filter((s) => s.startsWith("0:landNature:") && s.includes("주택을 첫 자산으로"))).toHaveLength(1);
    const x = await run(f);
    expect(x.status).toBe(400);
  }, 30_000);

  it("G1 역방향(부수토지 첫 자산 + 일반 주택 1건) — ⑧은 막고, API는 주택 카드에 정착면적이 실리면(직접 호출) 주택 먼저와 같은 값", async () => {
    const f = mk({ assets: [AL({ assetId: "asset-l1" }), H({ assetId: "asset-h2" })], n: 1 });
    expect(issues(f).filter((s) => s.startsWith("0:landNature:"))).toHaveLength(1);
    // 화면 본문(④)은 함께 양도 주택 카드의 정착면적을 싣지 않는다 → 짝 주택을 정하지 못하는 구성이라 ⑫ 400
    expect((await run(f)).status).toBe(400);
    // 직접 호출 — 주택 카드에 정착면적을 실으면 route G1이 단위를 만든다
    const x = await run(f, (b) => {
      b.companionAssets[0].buildingFootprintArea = 100;
    });
    expect(x.status).toBe(200);
    const y = await run(mk({ assets: [H(), AL()], n: 1 }));
    expect(taxOf(x)).toBe(taxOf(y));
    expect(taxOf(y)).toBe(907_435_000);
  }, 30_000);

  it("주택이 없는 토지 묶음(일반 토지 + 부수토지 카드)은 이 검사로 막지 않는다", () => {
    const f = mk({ assets: [PL(), AL()], n: 1 });
    expect(issues(f).filter((s) => s.includes("주택을 첫 자산으로"))).toEqual([]);
  });
});
