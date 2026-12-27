/**
 * SR1225-136 — 상가를 주택으로 바꾼 겸용주택을 「함께 양도」의 둘째 자산(토지 먼저)으로 넣어도 단건과 같은 세액이어야 한다.
 *
 * 바꾼 부분의 거주요건(「소득세법 시행령」 §154① — 취득 당시 조정대상지역)은 용도변경일로 본다(같은 영 §154⑤ 단서 · 서면-2020-부동산-5098).
 * 단건 겸용 주 자산은 법정동코드를 받아 엔진이 날짜마다(당초 주택분 = 취득일 · 바꾼 부분 = 용도변경일) 판정한다. 컴패니언은 #4905 뒤
 * 자기 코드를 받지 못해 ④가 취득일 하나로 판정한 불리언만 남았고, 마포(2015 취득 = 비조정 · 2020 용도변경 = 조정)에서 바꾼 부분이
 * 비과세로 남았다(일부 주택 · 전부 상가 모두). ④가 겸용 컴패니언에 자기 법정동코드를 싣고 ⑭가 그 item에 넘긴다.
 *
 * 나중에 취득한 토지(보유 2년 미만) × 바꾼 부분 × 다주택 중과 — 단건은 바꾼 부분 한 파트에 토지 연수를 써 건물 바꾼 부분에도 단기세율
 * 비교를 걸었다. 주택분처럼(SR1225-23 · 결정 Q-11) 토지 · 건물로 갈라 함께 양도(바꾼 부분 카드 두 장)와 같게 한다.
 *
 * 시료: 마포 겸용(주거 200㎡ · 상가 100㎡) · 건물 2015-03-15 환산취득 · 2026-06-10 양도 · 거주 0 · 짝 토지는 차익 0원.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, mkForm, other, run, shares, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1", acquisitionDate: "2015-03-15" };
/** 취득 때 주거 100㎡ · 상가 200㎡ */
const PART = { partialChangeAcqResidentialArea: "100", partialChangeAcqCommercialArea: "200", mixedAcqHousingPrice: "200000000" };
/** 취득 때 전부 상가 */
const ALL_COMMERCIAL = { partialChangeAcqResidentialArea: "0", partialChangeAcqCommercialArea: "300", mixedAcqHousingPrice: "" };
const C2H = (date: string, o: J = {}): J =>
  MIX({
    ...MAPO, useEstimatedAcquisition: true, fixedAcquisitionPrice: "", hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house",
    partialChangeDate: date, ...o,
  });
type F = ReturnType<typeof mkForm>;
const withLand = (f: F, lo: J = {}) =>
  ({ ...f, assets: [...f.assets, LAND(lo)], contractTotalPrice: String(Number(f.contractTotalPrice) + 100_000_000) }) as F;
/** 토지 먼저 — 겸용이 둘째 자산(컴패니언) */
const landFirst = (f: F, lo: J = {}) => {
  const b = withLand(f, lo);
  return { ...b, assets: [{ ...b.assets[1], assetId: "asset-land1" }, { ...b.assets[0], assetId: "asset-mix2" }] } as F;
};
const NOT_REGULATED = { isRegulatedArea: false };
const NEW_HOUSE = [other("n1", { acquisitionDate: "2025-02-01" })];
const MAPO_LAND = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 9" };

describe("SR1225-136 — 겸용이 함께 양도의 둘째 자산이어도 바꾼 부분의 거주요건을 용도변경일로 본다", () => {
  it.each<[string, J, string, J[], number]>([
    // [시료, 모양, 양도가액, 명부, 단건 세액] — 병합 전(첫 자산 코드 사용)과 단건 값이 같다
    ["일부 주택 · 11억 · 1주택", PART, "1100000000", [], 71_229_126],
    ["일부 주택 · 11억 · §155① 신규주택", PART, "1100000000", NEW_HOUSE, 119_023_710],
    ["일부 주택 · 20억 · 1주택", PART, "2000000000", [], 163_784_366],
    ["일부 주택 · 20억 · §155① 신규주택", PART, "2000000000", NEW_HOUSE, 258_557_553],
    // 전부 상가였던 건물 — 주택분 전체가 바꾼 부분(파트 카드의 `nonHousingToHousingConversion` 판정)
    ["전부 상가 · 11억 · 1주택", ALL_COMMERCIAL, "1100000000", [], 97_337_063],
    ["전부 상가 · 11억 · §155① 신규주택", ALL_COMMERCIAL, "1100000000", NEW_HOUSE, 218_115_634],
    ["전부 상가 · 20억 · 1주택", ALL_COMMERCIAL, "2000000000", [], 207_024_850],
    ["전부 상가 · 20억 · §155① 신규주택", ALL_COMMERCIAL, "2000000000", NEW_HOUSE, 434_816_067],
  ])("%s — 용도변경 2020-01-10(마포 조정) · 거주 0: 단건 = 첫째 = 둘째", async (_l, shape, price, houses, tax) => {
    const f = mkForm({ assets: [C2H("2020-01-10", { ...shape, actualSalePrice: price })], houses, form: NOT_REGULATED });
    expect((await run(f)).tax).toBe(tax);
    expect((await run(withLand(f))).tax).toBe(tax);
    expect((await run(landFirst(f))).tax).toBe(tax);
    // 짝 토지가 같은 마포여도 같다(종전엔 첫 자산 코드로 우연히 맞았다)
    expect((await run(landFirst(f, MAPO_LAND))).tax).toBe(tax);
  });

  it("④ — 겸용 컴패니언에만 자기 법정동코드를 싣는다(토지 컴패니언 · 겸용이 아닌 주택 컴패니언은 싣지 않는다)", async () => {
    const f = mkForm({ assets: [C2H("2020-01-10", PART)], n: 0, form: NOT_REGULATED });
    const second = await run(landFirst(f, MAPO_LAND));
    const mixed = second.body.companionAssets.find((c: J) => c.mixedUse);
    expect(mixed.regionCode).toBe("1144010100");
    const land = await run(withLand(f, MAPO_LAND));
    expect(land.body.companionAssets[0].regionCode).toBeUndefined();
  });
});

describe("SR1225-136 × SR1225-23 — 나중에 취득한 토지(보유 2년 미만)의 단기세율을 바꾼 부분 건물에 옮기지 않는다", () => {
  /** 토지 2025-01-10 따로 취득 · 용도변경 2026-01-10 · §155① 신규주택 2025-02-01 */
  const LATER = (price: string, change = "2026-01-10", houses: J[] = NEW_HOUSE) =>
    mkForm({
      assets: [
        C2H(change, {
          ...PART, actualSalePrice: price, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2025-01-10", mixedAcqPerPartMode: false,
          mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", mixedLandPricePerSqmAtBuildingAcq: "1000000",
        }),
      ],
      houses,
      form: NOT_REGULATED,
    });

  it.each<[string, string, number, number]>([
    // [시료, 양도가액, 단건 = 함께 양도, 지분 60/40(카드 금액 절사로 1~2원)] — 종전 단건 230,588,259 · 430,436,242
    ["11억", "1100000000", 210_107_914, 210_107_915],
    ["20억", "2000000000", 406_798_136, 406_798_138],
  ])("%s — 단건 = 함께 양도(첫째 · 둘째) ≈ 지분", async (_l, price, tax, shareTax) => {
    const f = LATER(price);
    expect((await run(f)).tax).toBe(tax);
    expect((await run(withLand(f))).tax).toBe(tax);
    expect((await run(landFirst(f))).tax).toBe(tax);
    expect((await run({ ...f, assets: shares(f.assets[0]) } as F)).tax).toBe(shareTax);
  });

  // 첫 지적의 «보유 사유» 행 — 토지 보유 2년 미만으로 주택 토지가 비과세에서 빠지고, 바꾼 부분은 용도변경일(마포 조정) 거주요건으로 떼인다(종전 둘째 167,355,057)
  it("용도변경 2020-01-10 · 1주택 · 11억 — 단건 = 둘째", async () => {
    const f = LATER("1100000000", "2020-01-10", []);
    expect((await run(f)).tax).toBe(188_789_838);
    expect((await run(landFirst(f))).tax).toBe(188_789_838);
  });

  it("단건 파트 — 바꾼 부분도 토지(단기세율 비교) · 건물(중과)로 갈린다", async () => {
    const { result } = await run(LATER("1100000000"));
    expect(result.total.partRateClauses.map((p: J) => [p.kind, p.rateClause, p.surchargeShortTermClause ?? null])).toEqual([
      ["housing_land", "104-1-2", null],
      ["housing_building", "104-1-1", null],
      ["housing_usage_change_land", "104-1-2", "104-7-1"],
      ["housing_usage_change_building", "104-7-1", null],
      ["commercial_land", "104-1-2", null],
      ["commercial_building", "104-1-1", null],
    ]);
    expect(result.total.clause2Terms.reduce((s: number, x: J) => s + x.tax, 0)).toBe(result.total.transferTax);
  });
});
