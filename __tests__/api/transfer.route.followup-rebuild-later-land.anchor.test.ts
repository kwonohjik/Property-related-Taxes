/**
 * anchor — 자가 재건축의 §154⑧1호 통산은 「멸실된 주택과 재건축한 주택」의 기간이다. 헐기 전 주택을 산 **뒤** 에 취득한 부수토지까지
 * 2년 보유요건을 풀지 않는다(그 토지의 취득일부터 센다 · 주택이 없던 공사기간 제외). 분리취득 단건 · 함께 양도 부수토지 카드.
 * 겸용주택은 통산 대상이 아니라(`selfRebuiltHousePayload`) 여기서 다루지 않는다.
 * 나중 취득 토지의 거주요건(유추)은 세액을 바꾸지 않고, 헐기 전 날짜로 보면 빠지는 경우 「확인 필요」를 낸다.
 *
 * 공통 시료: 헐기 전 2012-05-01 · 멸실 2020-06-01 · 사용승인 2022-01-01 · 2023-05-01 양도 · 비조정 · 거주 0.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, blockedFields, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const REBUILD = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2012-05-01", selfRebuildDemolitionDate: "2020-06-01", acquisitionDate: "2022-01-01" };
const GENERAL_2012 = { acquisitionDate: "2012-05-01" };
const SEP = (l: string): J => ({
  hasSeperateLandAcquisitionDate: true, landAcquisitionDate: l, landAcquisitionPrice: "100000000", buildingAcquisitionPrice: "400000000",
});
const base = { transferDate: "2023-05-01", form: { isRegulatedArea: false }, n: 0 };
const RESIDENCE_CHECK = "헐기 전 주택을 산 뒤에 조정대상지역에서 취득한 부수토지";
const HOLDING_NOTE = "헐기 전 주택을 산 뒤에 취득한 부수토지";

const single = (house: J, land: string) =>
  mkForm({
    ...base,
    assets: [HOUSE({
      ...SEP(land), actualSalePrice: "800000000", standardPricePerSqmAtTransfer: "1000000", acquisitionArea: "100", transferArea: "100",
      buildingStandardPriceAtTransfer: "300000000", ...house,
    })],
  });
const card = (house: J, land: string) =>
  mkForm({
    ...base,
    assets: [
      HOUSE({ actualSalePrice: "600000000", buildingFootprintArea: "100", ...house }),
      LAND({ landNature: "appurtenant", acquisitionDate: land, actualSalePrice: "200000000", appurtenantLandZone: "metropolitan_residential" }),
    ],
  });

async function go(f: ReturnType<typeof mkForm>) {
  expect(blockedFields(f)).toEqual([]);
  const r = await run(f);
  return { ...r, text: JSON.stringify(r.result) };
}

describe("헐기 전 주택보다 나중에 취득한 부수토지 — 2년 보유요건", () => {
  // 토지 2021-09-01 · 2021-12-31: 공사 중 취득 — 주택부수토지 보유는 사용승인일부터(1년 4개월)
  it.each(["2021-09-01", "2021-12-31"])("분리취득 단건 · 토지 %s — 일반 2012년 취득 주택과 같이 토지분 과세", async (land) => {
    const rebuilt = await go(single(REBUILD, land));
    const general = await go(single(GENERAL_2012, land));
    expect(general.tax).toBeGreaterThan(0);
    expect(rebuilt.tax).toBe(general.tax);
    expect(rebuilt.text).toContain("헐기 전 주택 취득 후 취득한 부수토지(보유 1년 4개월)");
    expect(rebuilt.warnings.join("\n")).toContain("§154⑧1호");
  }, 60_000);

  // 카드의 취득일은 사용자가 직접 넣은 날짜다 — 사용승인일과 같은 2022-01-01도 따로 산 토지다.
  it.each(["2021-09-01", "2021-12-31", "2022-01-01", "2022-01-02"])("함께 양도 부수토지 카드 · 토지 %s — 토지 카드만 과세", async (land) => {
    const rebuilt = await go(card(REBUILD, land));
    expect(rebuilt.cards.map((c: J) => c.isExempt)).toEqual([true, false]);
    expect(rebuilt.tax).toBe((await go(card(GENERAL_2012, land))).tax);
  }, 60_000);

  it("함께 양도 부수토지 카드 · 토지 2022-01-01(사용승인일) — 통산 대상이 아닌 이유를 알린다", async () => {
    const r = await go(card(REBUILD, "2022-01-01"));
    expect(r.warnings.filter((w) => w.includes(HOLDING_NOTE))).toHaveLength(1);
  }, 60_000);

  // 멸실 전 취득 — 공사기간을 빼고 5개월 + 16개월(2020-01-01) · 17개월 + 16개월(2019-01-01)
  it("토지 보유에서도 공사기간을 뺀다", async () => {
    expect((await go(single(REBUILD, "2020-01-01"))).tax).toBeGreaterThan(0);
    expect((await go(single(REBUILD, "2019-01-01"))).tax).toBe(0);
  }, 60_000);

  it("대조 — 헐기 전 주택 취득일 이전부터 가진 토지는 주택을 따른다(0)", async () => {
    for (const make of [single, card]) expect((await go(make(REBUILD, "2012-04-01"))).tax).toBe(0);
  }, 60_000);
});

/** 멸실 전에 산 토지 — 공사기간을 빼는지에 따라 2년이 갈리면 직접 해석이 없다는 것을 알린다(세액은 공사기간 제외 그대로). */
describe("멸실 전에 따로 산 부수토지 — 공사기간 제외가 2년 결론을 가르면 확인 필요", () => {
  const GAP = "공사기간을 빼지 않으면 보유요건을 채워 결론이 달라집니다";
  it.each([["단건", single], ["카드", card]] as const)("%s · 토지 2020-01-01", async (_label, make) => {
    const r = await go(make(REBUILD, "2020-01-01"));
    expect(r.tax).toBeGreaterThan(0);
    expect(r.warnings.filter((w) => w.includes(GAP) && w.includes("확인 필요"))).toHaveLength(1);
    // 공사 중에 산 토지 — 주택이 없던 기간이라 말하지 않는다
    expect((await go(make(REBUILD, "2021-09-01"))).warnings.join("\n")).not.toContain(GAP);
  }, 60_000);

  it("대조 — 공사기간을 넣어도 2년이 안 되면 말하지 않는다", async () => {
    // 2021-08-01 취득 · 2021-09-01 멸실 · 2023-05-01 양도 — 취득일부터 1년 9개월
    const r = await go(single({ ...REBUILD, selfRebuildDemolitionDate: "2021-09-01" }, "2021-08-01"));
    expect(r.warnings.join("\n")).toContain("§154⑧1호");
    expect(r.warnings.join("\n")).not.toContain(GAP);
  }, 60_000);
});

describe("나중 취득 토지의 거주요건(유추) — 세액은 그대로 두고 확인 필요", () => {
  it.each([["단건", single], ["카드", card]] as const)("%s · 토지 2018-01-01(조정대상지역)", async (_label, make) => {
    const rebuilt = await go(make(REBUILD, "2018-01-01"));
    expect(rebuilt.tax).toBe(0);
    expect(rebuilt.warnings.filter((w) => w.includes(RESIDENCE_CHECK))).toHaveLength(1);
    // 헐기 전부터 가진 토지에는 말하지 않는다
    expect((await go(make(REBUILD, "2012-04-01"))).warnings.join("\n")).not.toContain(RESIDENCE_CHECK);
  }, 60_000);
});
