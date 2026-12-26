/**
 * SR1225-05(Q-4 (가)) — 함께 양도 주택부수토지 카드가 있으면 주택 카드의 건물 정착면적이 ⑧ · ⑫ 필수다.
 * 비면 route가 짝 주택 정보(`primaryContextForCompanionRate`)를 만들지 않아 부수토지 카드가 주택 단위에서 빠지고 중과 판정도 받지 못했다
 * (종전 실측: 다른 주택 1채 779,135,000 · 2채 898,885,000 · 0채 94,660,000 · 사이에 일반 토지 793,575,000 — 모두 ⑧ 0건).
 *
 * 공통 시료: 서울 강남 2014-03-15 취득 · 2026-06-10 양도. 주택 16/4(양도 16억 · 취득 4억) + 부수토지 4/1(90㎡). 정착 100㎡ · 수도권 주거.
 * 채우면 한 장(20/5)과 같은 값이다. 크기 방향이 아니라 「빈칸은 ⑧ 오류 · API 400, 채우면 한 장 값」으로 단언한다(계획 D §4.4).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, mk, issues, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const FP = { buildingFootprintArea: "100", isUrbanArea: true, appurtenantLandZone: "metropolitan_residential" };
const L = (o: J = {}) =>
  LAND({ landNature: "appurtenant", assetId: "asset-L", actualSalePrice: "400000000", fixedAcquisitionPrice: "100000000", acquisitionArea: "90", transferArea: "90", ...o });
const H16 = (o: J = {}) => HOUSE({ actualSalePrice: "1600000000", fixedAcquisitionPrice: "400000000", ...o });
const H11 = (o: J = {}) => HOUSE({ actualSalePrice: "1100000000", fixedAcquisitionPrice: "300000000", ...o });
const S5 = { actualSalePrice: "500000000", fixedAcquisitionPrice: "100000000" };
const PL = LAND({ assetId: "asset-P", landNature: "standalone", actualSalePrice: "100000000", fixedAcquisitionPrice: "50000000", acquisitionArea: "50", transferArea: "50" });

describe("SR1225-05 부수토지 카드가 있으면 정착면적 필수", () => {
  it.each([
    // [이름, 정착 빈칸 자산, 정착 채운 자산, 다른 주택 수, 채운 값(= 한 장)]
    ["다른 주택 1채", [H16(), L()], [H16(FP), L()], 1, 907_435_000],
    ["다른 주택 2채", [H16(), L()], [H16(FP), L()], 2, 1_057_185_000],
    ["다른 주택 0채(11/3 + 5/1)", [H11(), L(S5)], [H11(FP), L(S5)], 0, 65_750_000],
    ["사이에 일반 토지", [H16(), PL, L()], [H16(FP), PL, L()], 1, 911_875_000],
  ] as [string, J[], J[], number, number][])("%s — 빈칸은 ⑧ 오류 · API 400, 채우면 한 장 값", async (_n, blank, filled, n, expected) => {
    const fb = mk({ assets: blank, n });
    const errs = issues(fb).filter((s) => s.includes(":buildingFootprintArea:"));
    expect(errs).toHaveLength(1);
    expect(errs[0]).toContain("건물 정착면적");
    const xb = await run(fb);
    expect(xb.status).toBe(400);
    expect(xb.err).toContain("buildingFootprintArea");

    const ff = mk({ assets: filled, n });
    expect(issues(ff)).toEqual([]);
    const xf = await run(ff);
    expect(xf.status).toBe(200);
    expect(taxOf(xf)).toBe(expected);
  }, 30_000);

  it("한 장 주택(부수토지 카드 없음)은 정착면적 빈칸이어도 막지 않는다", async () => {
    const f = mk({ assets: [HOUSE()], n: 1 });
    expect(issues(f).filter((s) => s.includes(":buildingFootprintArea:"))).toEqual([]);
    const x = await run(f);
    expect(x.status).toBe(200);
    expect(taxOf(x)).toBe(907_435_000);
  }, 30_000);
});
