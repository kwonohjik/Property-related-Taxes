/**
 * SR1225-28 — 재개발 완공 아파트 + 함께 양도 주택부수토지 카드는 일반 주택 + 부수토지 카드와 같게 계산한다(결정 없음 — 계획 D §4.2).
 * 겸용주택 + 부수토지 카드는 ⑧ · ⑫에서 막고 겸용주택의 전체 토지면적에 합쳐 한 자산으로 넣게 한다(Q-14 (가)).
 *
 * 시료: 재개발 완공 아파트(원조합원 · 2005-03-01 종전주택 취득 · 2020-06-01 준공) 20억(차익 15억) + 부수토지 10억(취득 2.5억 · 50㎡),
 * 정착 150㎡ · 수도권 주거 · 2026-06-10 양도. 종전: 카드가 단위·중과에서 빠져 0채 380,826,000 · 1채 1,110,895,000 · 2채 1,260,645,000.
 * 기대(계획 probe 06의 «단위 + 중과 echo 주입» 값): 0채 374,274,000 · 1채 1,394,935,000(= 일반 주택 짝) · 2채 1,619,685,000(= 일반 주택 짝).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { APT, HOUSE, LAND, MIX, mk, issues, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const F = { buildingFootprintArea: "150", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, acquisitionArea: "100", transferArea: "100" };
const AL = (o: J = {}) =>
  LAND({ assetId: "asset-L", landNature: "appurtenant", actualSalePrice: "1000000000", fixedAcquisitionPrice: "250000000", acquisitionArea: "50", transferArea: "50", ...o });

describe("SR1225-28 재개발 완공 아파트 + 부수토지 카드 = 일반 주택 짝", () => {
  it.each([
    [0, 374_274_000],
    [1, 1_394_935_000],
    [2, 1_619_685_000],
  ])("다른 주택 %i채 — %i", async (n, expected) => {
    const f = mk({ assets: [APT(F), AL()], n });
    expect(issues(f)).toEqual([]);
    const x = await run(f);
    expect(x.status).toBe(200);
    expect(taxOf(x)).toBe(expected);
  }, 30_000);

  it("일반 주택 짝과 같은 값(1채 · 2채)", async () => {
    for (const [n, expected] of [[1, 1_394_935_000], [2, 1_619_685_000]]) {
      const x = await run(mk({ assets: [HOUSE(F), AL()], n }));
      expect(taxOf(x)).toBe(expected);
    }
  }, 30_000);

  it("SR1225-05와 같이 — 재개발 완공 아파트도 부수토지 카드가 있으면 정착면적 필수(⑧ · ⑫)", async () => {
    const f = mk({ assets: [APT({ ...F, buildingFootprintArea: "" }), AL()], n: 1 });
    expect(issues(f).filter((s) => s.startsWith("0:buildingFootprintArea:"))).toHaveLength(1);
    const x = await run(f);
    expect(x.status).toBe(400);
    expect(x.err).toContain("buildingFootprintArea");
  }, 30_000);

  it("재개발 완공 아파트와 함께 양도하는 토지는 토지 성격 필수", () => {
    const f = mk({ assets: [APT(F), AL({ landNature: undefined })], n: 1 });
    expect(issues(f).some((s) => s.startsWith("0:landNature:") || s.includes(":landNature:"))).toBe(true);
  });
});

describe("SR1225-28 겸용주택 + 부수토지 카드는 막는다(Q-14 (가))", () => {
  const L2 = (o: J = {}) => AL({ actualSalePrice: "400000000", fixedAcquisitionPrice: "100000000", ...o });
  it.each([
    ["겸용 첫 자산 + 부수토지 카드", () => [MIX(), L2()]],
    ["부수토지 첫 자산 + 겸용", () => [L2({ assetId: "asset-l1" }), MIX({ assetId: "asset-m2" })]],
  ] as [string, () => J[]][])("%s — ⑧ 오류 · API 400", async (_n, assets) => {
    for (const n of [0, 1]) {
      const f = mk({ assets: assets(), n });
      const errs = issues(f).filter((s) => s.includes("겸용주택의 전체 토지면적에 합쳐"));
      expect(errs.length).toBeGreaterThan(0);
      const x = await run(f);
      expect(x.status).toBe(400);
      expect(x.err).toContain("겸용주택의 전체 토지면적에 합쳐");
    }
  }, 30_000);

  it("겸용 + 독립 나대지 카드는 막지 않는다", async () => {
    const f = mk({ assets: [MIX(), L2({ landNature: "standalone" })], n: 0 });
    expect(issues(f).filter((s) => s.includes("겸용주택의 전체 토지면적에 합쳐"))).toEqual([]);
    expect((await run(f)).status).toBe(200);
  }, 30_000);
});
