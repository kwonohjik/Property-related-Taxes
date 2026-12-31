/**
 * SR1225-29(Q-15) — 토지 자산에 「주택·건물에 딸린 부수토지」를 골랐는데 묶음에 주택도 건물도 없으면 ⑧이 토지 성격 칸에서 막는다.
 * 주택에 딸린 토지만 파는 경우는 주택 자산 「본인 양도분은 토지뿐」(SR-140)으로, 주택이 아닌 건물에 딸린 토지만이면 「독립 나대지」로 입력하게 안내한다.
 * 같은 토지를 지분으로 나눈 묶음도 막는다. ⑫ 짝은 두지 않는다(API 본문은 토지가 무엇에 딸렸는지 알려 주지 않고, 일반 토지 계산이 비주택 건물의 부수토지에는 맞다).
 *
 * 시료(계획서 D §4.4): 부수토지 단독 10/2.5 — 종전 다른 주택 0 · 1 · 2채 모두 202,410,000 · ⑧ 0건.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { LAND, mk, issues, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const L = (o: J = {}): J => LAND({ landNature: "appurtenant", actualSalePrice: "1000000000", fixedAcquisitionPrice: "250000000", acquisitionArea: "90", transferArea: "90", ...o });
const HALF = { ownershipNumerator: "50", ownershipDenominator: "100" };
const BLD: J = {
  ...makeDefaultAsset(1), assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2014-03-15", regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 3",
  actualSalePrice: "500000000", fixedAcquisitionPrice: "200000000", acquisitionArea: "100", transferArea: "100",
};
const blocked = (f: ReturnType<typeof mk>) => issues(f).filter((s) => s.includes(":landNature:") && s.includes("독립 나대지"));

describe("SR1225-29 부수토지 단독", () => {
  it.each([0, 1, 2])("부수토지 단독(다른 주택 %i채) — ⑧ 토지 성격 오류(주택 「본인 양도분은 토지뿐」 · 비주택 건물이면 「독립 나대지」 안내)", (n) => {
    const errs = blocked(mk({ assets: [L()], n }));
    expect(errs).toHaveLength(1);
    expect(errs[0]).toContain("본인 양도분은 토지뿐");
  });

  it("같은 토지를 지분으로 나눈 묶음도 막는다", () => {
    const second = { ...makeDefaultAsset(2), acquisitionCause: "purchase", acquisitionDate: "2014-03-15", fixedAcquisitionPrice: "250000000", ...HALF };
    const f = mk({ assets: [L(HALF), second], n: 1, form: { assetSplitMode: "fractional", contractTotalPrice: "1000000000" } });
    expect(blocked(f).length).toBeGreaterThan(0);
  });

  it("「독립 나대지」로 바꾸면 통과하고 세액은 종전 부수토지 단독과 같다(202,410,000)", async () => {
    const f = mk({ assets: [L({ landNature: "standalone" })], n: 1 });
    expect(issues(f)).toEqual([]);
    expect(taxOf(await run(f))).toBe(202_410_000);
  }, 30_000);

  it("상가(일반 건물) + 부수토지 카드는 막지 않는다(298,170,000)", async () => {
    const f = mk({ assets: [BLD, L({ assetId: "asset-L2" })], n: 1 });
    expect(issues(f)).toEqual([]);
    expect(taxOf(await run(f))).toBe(298_170_000);
  }, 30_000);
});
