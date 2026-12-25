/**
 * SR1225-22 — 함께 양도·지분 경로의 겸용 카드도 단건 겸용과 같은 «양도 당시 기준시가»(건물 전체 — 집행기준 104-167의10-6)로 소형주택·지방 저가 중과배제를 판정한다.
 *
 * 종전에는 카드가 명부 양도 행을 그대로 물려받아 기준시가가 0(미입력)이라, 단건은 배제인데 함께 양도만 중과였다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, count, mkForm, run, shares, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

/** 건물 전체 기준시가 1억(주택 7,000만 + 상가건물 1,400만 + 160㎡ × 10만) */
const SMALL = {
  mixedTransferHousingPrice: "70000000", mixedTransferCommercialBuildingPrice: "14000000", mixedTransferLandPricePerSqm: "100000",
  mixedAcqHousingPrice: "50000000", mixedAcqCommercialBuildingPrice: "10000000", mixedAcqLandPricePerSqm: "70000",
};
/** 전주 — 건물 전체 3억(2.4억 + 4,400만 + 1,600만) */
const JEONJU = {
  regionCode: "5211113600", addressJibun: "전북특별자치도 전주시 완산구 효자동1가 1",
  mixedTransferHousingPrice: "240000000", mixedTransferCommercialBuildingPrice: "44000000", mixedTransferLandPricePerSqm: "100000",
};

const PATHS: [string, (o: J) => J[]][] = [
  ["단건", (o) => [MIX(o)]],
  ["함께 양도", (o) => [MIX(o), LAND()]],
  ["토지가 첫 자산", (o) => [LAND(), MIX({ ...o, assetId: "asset-2b" })]],
  ["지분 60/40", (o) => shares(MIX(o))],
];

function form(assets: J[], answer?: string, transferDate?: string) {
  const isShare = assets.every((a) => a.ownershipNumerator === "60" || a.ownershipNumerator === "40");
  return mkForm({
    assets, transferDate,
    form: {
      ...(answer ? { sellingHouseExclusion: { redevelopmentZoneAnswer: answer } } : {}),
      ...(isShare ? { contractTotalPrice: "2000000000" } : {}), // 지분 카드는 물건 전체 양도가액 하나를 나눈다
    },
  });
}

describe("SR1225-22 겸용 양도 주택 기준시가 — 모든 경로가 단건과 같다", () => {
  it.each(PATHS)("%s — 전체 1억 · 정비구역 아님이면 중과배제", async (label, assets) => {
    const r = await run(form(assets(SMALL), "no"));
    expect(r.tax).toBe(label.startsWith("지분") ? 445_935_001 : 445_935_000); // 지분은 두 카드로 나눠 절사 자리가 1원 다르다
    // 기준시가 범위 고지는 자산당 한 번 — 지분은 두 자산이다
    expect(count(r.warnings, "겸용주택 — 주택 연면적이 주택 외 부분보다 커 건물 전체")).toBe(label.startsWith("지분") ? 2 : 1);
  });
  it.each(PATHS)("%s — 정비구역이면 중과", async (_l, assets) => {
    expect((await run(form(assets(SMALL), "yes"))).tax).toBe(725_406_236);
  });
  it.each(PATHS)("%s — 정비구역 «모름»이면 중과 + 확인 필요", async (_l, assets) => {
    const r = await run(form(assets(SMALL), "unknown"));
    expect(r.tax).toBe(725_406_236);
    const all = [...new Set([...r.warnings, ...r.cards.flatMap((c) => c.multiHouseSurchargeDetail?.warnings ?? [])])];
    expect(count(all, "정비구역·사업시행구역에 소재하는지 확인되지 않아")).toBe(1);
  });
  it.each(PATHS.slice(0, 2))("%s — 전주 전체 3억(1호)이면 중과배제", async (_l, assets) => {
    const r = await run(form(assets(JEONJU), undefined, "2022-03-01"));
    expect(r.tax).toBe(510_628_548);
  });
});
