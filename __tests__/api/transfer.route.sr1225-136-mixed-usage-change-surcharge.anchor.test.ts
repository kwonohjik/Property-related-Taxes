/**
 * SR1225-136(사용자 결정 14) — 일부가 이미 주택이던 겸용주택에서 상가를 주택으로 바꾼 부분이 §154① 요건 미달로 과세되면, 당초 주택분이
 * 1세대1주택 의제(§155① · §155②)로 비과세되더라도 바꾼 부분은 「소득세법 시행령」 §167의10①15호의 「같은 항의 요건을 모두 충족하는 주택」이 아니다
 * → 바꾼 부분에만 다주택 중과(+20%p · 장특 배제). 한시 유예(같은 항 12의2)와 15호 밖 배제(9호 1억원 이하 등)는 그대로 본다.
 *
 * 시료: 강남 2014-03-15 환산취득, 2026-06-10 11억 양도, 양도 때 주거 200㎡ · 상가 100㎡(취득 때 주거 100㎡ · 상가 200㎡).
 * 단건 = 함께 양도(겸용 + 차익 0원 토지) · 지분 60/40은 카드 금액 절사로 1원 다를 수 있다(종전 대조와 같은 크기).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, count, mkForm, other, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const PART = { partialChangeAcqResidentialArea: "100", partialChangeAcqCommercialArea: "200", mixedAcqHousingPrice: "200000000" };
const C2H = (date: string, o: J = {}): J =>
  MIX({
    useEstimatedAcquisition: true, fixedAcquisitionPrice: "", hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house",
    partialChangeDate: date, actualSalePrice: "1100000000", ...PART, ...o,
  });
/** §155① 일시적 2주택 — 신규주택 2025-02-01 */
const temp2 = (date: string, transferDate?: string, o: J = {}, form: J = {}) =>
  mkForm({ assets: [C2H(date, o)], houses: [other("n1", { acquisitionDate: "2025-02-01" })], transferDate, form });
/** §155② 상속주택(별도세대 · 상속개시 2020-05-01) + 일반주택 양도 */
const inherited = () =>
  mkForm({
    assets: [C2H("2026-01-10")],
    houses: [other("n1", { isInherited: true, inheritedDate: "2020-05-01", acquisitionDate: "2020-05-01", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true })],
  });
const withLand = (f: ReturnType<typeof mkForm>) =>
  ({ ...f, assets: [...f.assets, LAND()], contractTotalPrice: String(Number(f.contractTotalPrice) + 100_000_000) }) as ReturnType<typeof mkForm>;
const split6040 = (f: ReturnType<typeof mkForm>) =>
  ({
    ...f,
    assets: [
      { ...f.assets[0], ownershipNumerator: "60", ownershipDenominator: "100" },
      { ...f.assets[0], ownershipNumerator: "40", ownershipDenominator: "100", assetId: "asset-2b" },
    ],
  }) as ReturnType<typeof mkForm>;

const NOTICE = "「같은 항의 요건을 모두 충족하는 주택」을 다주택 중과에서 빼는 규정";
const SMALL = { mixedTransferHousingPrice: "50000000", mixedTransferCommercialBuildingPrice: "10000000", mixedTransferLandPricePerSqm: "100000" };

describe("SR1225-136 결정 14 — 바꾼 부분은 15호에서 빼지 않는다", () => {
  it.each<[string, () => ReturnType<typeof mkForm>, number, number]>([
    ["§155① · 용도변경 2026-01-10", () => temp2("2026-01-10"), 118_607_175, 118_607_176],
    ["§155① · 용도변경 2023-01-10 · 거주 0개월", () => temp2("2023-01-10"), 118_607_175, 118_607_176],
  ])("%s — 단건 = 함께 양도 = 지분", async (_l, f, tax, shareTax) => {
    const form = f();
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.housingPart.isExempt).toBe(true);
    expect(single.result.usageChangeSurcharge).toMatchObject({ applied: true, lthdExcluded: true, surchargeAddon: 0.2 });
    expect(single.result.housingPart.usageChangePart).toMatchObject({ landDeduction: 0, buildingDeduction: 0, surchargeLthdExcluded: true });
    // 바꾼 부분만 §104⑦1호 세율 — 당초 주택분 · 상가는 기본세율
    expect(single.result.total.partRateClauses.map((p: J) => `${p.kind}:${p.rateClause}`)).toEqual([
      "housing:104-1-1", "housing_usage_change:104-7-1", "commercial_land:104-1-1", "commercial_building:104-1-1",
    ]);
    expect(count(single.warnings, NOTICE)).toBe(1);
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(count(bundled.warnings, NOTICE)).toBe(1);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  it("고지 — 당초 주택분이 빠진 배제 사유(§155① · 15호)를 인용하고 확인 필요를 단다", async () => {
    const r = await run(temp2("2026-01-10"));
    const notice = r.warnings.find((w) => w.includes(NOTICE))!;
    expect(notice).toContain("§167의10①15호·§155①");
    expect(notice).toContain("가산세율 20%p");
    expect(notice).toContain("장기보유특별공제는 표1 대신 배제");
    expect(notice).toContain("확인 필요");
  });

  it("§155② 상속주택 보유 일반주택 — 단건도 바꾼 부분 중과(15호 · §155② 인용)", async () => {
    const r = await run(inherited());
    expect(r.tax).toBe(118_607_175);
    expect(r.warnings.find((w) => w.includes(NOTICE))).toContain("§155②");
  });

  it.each<[string, () => ReturnType<typeof mkForm>, number, number]>([
    // 같은 항 12의2 가목 — 2026.5.9.까지 양도(보유 2년 이상)는 중과 자체가 없다 · 바꾼 부분 표1 22%
    ["한시 유예 — 2026-03-10 양도 · 용도변경 2025-06-10", () => temp2("2025-06-10", "2026-03-10"), 71_229_126, 71_229_127],
    // 9호 — 건물 전체 기준시가 7,600만원(1억원 이하) · 차손이라 세액 0
    ["9호 1억원 이하", () => temp2("2026-01-10", undefined, SMALL, { sellingHouseExclusion: { redevelopmentZoneAnswer: "no" } }), 0, 0],
    ["다른 주택 없음 — 중과 대상 아님", () => mkForm({ assets: [C2H("2026-01-10")], n: 0 }), 68_867_097, 68_867_098],
  ])("%s — 바꾼 부분도 중과 없음(단건 = 함께 양도 = 지분)", async (_l, f, tax, shareTax) => {
    const form = f();
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.usageChangeSurcharge?.applied).toBe(false);
    expect(single.result.total.partRateClauses?.some((p: J) => p.kind === "housing_usage_change") ?? false).toBe(false);
    expect(count(single.warnings, NOTICE)).toBe(0);
    expect((await run(withLand(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });
});
