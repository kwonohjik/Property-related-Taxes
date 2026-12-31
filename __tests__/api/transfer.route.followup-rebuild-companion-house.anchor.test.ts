/**
 * anchor — 첫 자산이 토지이고 주택을 함께 양도하면 그 주택이 세대 기준 자산이다(NH-14). 화면은 그 주택에 「헐고 다시 지은 주택」 칸을 띄우므로
 * ④⑫⑭가 그 주택의 §154⑧1호 사실을 컴패니언 엔진 입력까지 실어야 한다. 같은 사실이면 자산 순서에 따라 결론이 갈리지 않는다.
 * (토지가 첫 자산인 주택 부수토지 묶음은 ⑧⑫가 막는다 — 여기서는 독립 토지만.)
 *
 * 공통 시료: 헐기 전 2012-05-01 · 사용승인 2022-01-01 · 2023-05-01 양도 8억 · 비조정 · 함께 양도 토지(차익 0원).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, blockedFields, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MEMBER = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2012-05-01", acquisitionDate: "2022-01-01" };
const SELF = { ...MEMBER, sellingHouseRebuildKind: "self_rebuild", selfRebuildDemolitionDate: "2020-06-01" };
const GENERAL_2022 = { acquisitionDate: "2022-01-01" };
const base = { transferDate: "2023-05-01", form: { isRegulatedArea: false }, n: 0 };

const house = (o: J) => HOUSE({ actualSalePrice: "800000000", buildingFootprintArea: "100", ...o });
const houseFirst = (h: J, land: J = {}, o: J = {}) => mkForm({ ...base, ...o, assets: [house(h), LAND(land)] });
const landFirst = (h: J, land: J = {}, o: J = {}) => mkForm({ ...base, ...o, assets: [LAND(land), house(h)] });

async function go(f: ReturnType<typeof mkForm>) {
  expect(blockedFields(f)).toEqual([]);
  return run(f);
}

const unlabeled = (warnings: string[]) => warnings.map((w) => w.replace(/^\[.*?\] /, ""));
/** 함께 양도 주택 — 요청 본문의 컴패니언 행 */
const sentHouse = (body: J): J => body.companionAssets.find((c: J) => c.assetKind === "housing");

describe("토지가 첫 자산일 때 함께 양도 주택의 §154⑧1호 통산", () => {
  it.each([["원조합원", MEMBER], ["자가 재건축", SELF]] as const)("%s — 주택을 먼저 넣은 것과 같다(0원)", async (_label, rebuild) => {
    const first = await go(houseFirst(rebuild));
    const second = await go(landFirst(rebuild));
    expect(first.tax).toBe(0);
    expect(second.tax).toBe(first.tax);
    expect(sentHouse(second.body).selfRebuiltHouse?.previousAcquisitionDate).toBe("2012-05-01");
    expect(second.body.selfRebuiltHouse).toBeUndefined();
    expect(unlabeled(second.warnings)).toEqual(unlabeled(first.warnings)); // 자산 이름표만 다르다
    expect(second.warnings.join("\n")).toContain("헐기 전 주택 취득일");
    // 대조 — 2022년에 새로 산 주택은 보유 2년이 안 된다
    expect((await go(landFirst(GENERAL_2022))).tax).toBeGreaterThan(0);
  }, 60_000);

  // 조정대상지역(강남)에서 2018년에 산 주택 — 「취득 당시」는 헐기 전 취득일이고, 헐린 주택 거주 24개월이 거주요건을 채운다.
  it("헐린 주택에서 거주한 개월과 「취득 당시」 조정대상지역도 함께 간다", async () => {
    const h = { ...SELF, sellingHouseExistingAcquisitionDate: "2018-05-01", selfRebuildPriorResidenceMonths: "24" };
    const at = { transferDate: "2024-05-01" };
    const first = await go(houseFirst(h, {}, at));
    const second = await go(landFirst(h, {}, at));
    expect(first.tax).toBe(0);
    expect(second.tax).toBe(0);
    expect(sentHouse(second.body)).toMatchObject({ wasRegulatedAtAcquisition: true, selfRebuiltHouse: { previousResidenceMonths: 24 } });
    const without = await go(landFirst({ ...h, selfRebuildPriorResidenceMonths: "" }, {}, at));
    expect(without.tax).toBeGreaterThan(0);
  }, 60_000);

  it("원조합원 — 헐기 전 취득일을 비우면 다른 주택·권리가 없어도 ⑧이 막는다", () => {
    const h = { sellingHouseRebuildKind: "original_member_house", acquisitionDate: "2022-01-01" };
    expect(blockedFields(landFirst(h))).toContain("sellingHouseExistingAcquisitionDate");
  });
});
