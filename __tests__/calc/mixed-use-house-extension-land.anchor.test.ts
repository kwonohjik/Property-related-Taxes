/**
 * 겸용주택 주택 부분 증축 — 늘어난 주택부수토지는 증축일부터 1세대1주택 보유요건(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md` §11).
 *
 * 폼 → ⑧ → ④ → ⑫ → ⑭ → 엔진. 시료: 2019-02-01 매매 · 2023-03-20 양도 10억(고가 아님) · 강남(조정 — 거주 4년) · 토지 200㎡ · 정착 100㎡ ·
 * 주택 100㎡ > 상가 60㎡(건물 전부 주택 — §154③ 본문) · 증축 전 주택 50㎡(< 상가 → 증축으로 전부 주택이 됨 · Q-11 a) · 층만 올림.
 * 늘어난 면적 = min(200, 100 × 3) − min(200 × 50 ÷ 160 = 62.50, 100 × 50 ÷ 110 = 45.45 × 3) = 200 − 62.50 = 137.50㎡.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { runCalc, postTransfer, redevAptForm } from "./_helpers/redev-one-house-route";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const ACQ = "2019-02-01";
const TRANSFER = "2023-03-20";
const MIXED = {
  isMixedUseHouse: true, mixedCommercialBaseArea: "99999", residentialFloorArea: "100", nonResidentialFloorArea: "60", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
  mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "300000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000",
  mixedAcqHousingBuildingStdPrice: "50000000", mixedTransferHousingBuildingStdPrice: "100000000", mixedIsMetropolitanArea: true,
};
const EXT = (date: string) => ({
  hasFootprintExtension: true,
  preExtensionResidentialFloorArea: "50",
  preExtensionFootprintArea: "100",
  footprintExtensionDate: date,
});

function form(over: Record<string, unknown> = {}) {
  return redevAptForm({
    kind: "housing", price: "1000000000", count: "1", houses: [],
    assetOver: { ...MIXED, acquisitionDate: ACQ, regionCode: "1168010100", residencePeriods: [{ moveInDate: ACQ, moveOutDate: TRANSFER }], ...over },
    formOver: { transferDate: TRANSFER, filingDate: "2023-12-31" } as never,
  });
}
const issuesText = (r: Awaited<ReturnType<typeof runCalc>>) => JSON.stringify(r.issues);
type MixedBody = { mixedUse: { houseExtension?: Record<string, unknown> } & Record<string, unknown> };
const mixedOf = (r: Awaited<ReturnType<typeof runCalc>>) => (r.body as unknown as MixedBody).mixedUse;

describe("겸용 주택 부분 증축 — 늘어난 주택부수토지 보유요건", () => {
  it("증축 후 6개월 → 늘어난 137.50㎡ 몫이 주택분·상가분 토지에서 비과세 제외", async () => {
    const plain = await runCalc(form());
    expect(plain.result.total.determinedTax).toBe(0);

    const r = await runCalc(form(EXT("2022-09-20")));
    expect(r.issues, issuesText(r)).toEqual([]);
    expect(r.status).toBe(200);
    // ④ — 겸용 페이로드 안에만 싣는다(일반 주택 축 `houseFootprintExtension`은 없다)
    expect(mixedOf(r).houseExtension).toEqual({ extensionDate: "2022-09-20", preExtensionResidentialFloorArea: 50, preExtensionFootprintArea: 100 });
    expect(r.body.houseFootprintExtension).toBeUndefined();
    const hp = r.result.housingPart;
    const cp = r.result.commercialPart;
    expect(hp.extensionLandPart).toMatchObject({ addedArea: 137.5, withinLimitArea: 200 });
    expect(hp.extensionLandPart.gain).toBe(Math.floor((hp.landTransferGain * 137.5) / 200));
    expect(hp.proratedTaxableGain).toBe(hp.extensionLandPart.gain);
    expect(cp.extensionLandGain).toBe(Math.floor((cp.landTransferGain * 137.5) / 200));
    expect(r.result.total.determinedTax).toBeGreaterThan(0);
    expect(r.result.warnings.some((w: string) => w.includes("주택 부분 증축으로 늘어난 주택부수토지 137.50㎡"))).toBe(true);
  });

  it("짝 — 증축 후 3년 2개월이면 보유요건 충족 → 세액 0", async () => {
    const r = await runCalc(form(EXT("2020-01-01")));
    expect(r.issues, issuesText(r)).toEqual([]);
    expect(r.result.housingPart.extensionLandPart).toBeUndefined();
    expect(r.result.total.determinedTax).toBe(0);
  });

  it("짝 — 토글 끔이면 칸 값이 남아 있어도 전송·요구하지 않는다", async () => {
    const r = await runCalc(form({ ...EXT("2022-09-20"), hasFootprintExtension: false }));
    expect(r.issues, issuesText(r)).toEqual([]);
    expect(mixedOf(r).houseExtension).toBeUndefined();
    expect(r.result.total.determinedTax).toBe(0);
  });

  it.each([
    [{ preExtensionResidentialFloorArea: "" }, "preExtensionResidentialFloorArea"],
    [{ preExtensionResidentialFloorArea: "100" }, "preExtensionResidentialFloorArea"],
    [{ preExtensionFootprintArea: "" }, "preExtensionFootprintArea"],
    [{ preExtensionFootprintArea: "120" }, "preExtensionFootprintArea"],
    [{ footprintExtensionDate: "" }, "footprintExtensionDate"],
    [{ footprintExtensionDate: "2019-01-31" }, "footprintExtensionDate"],
    [{ footprintExtensionDate: "2023-03-21" }, "footprintExtensionDate"],
  ])("⑧ — %o 이면 %s 칸으로 막는다", async (over, field) => {
    const r = await runCalc(form({ ...EXT("2022-09-20"), ...over }));
    expect(r.issues.some((i) => i.field === field), issuesText(r)).toBe(true);
  });

  it.each([
    [{ preExtensionResidentialFloorArea: 100 }],
    [{ preExtensionFootprintArea: 120 }],
    [{ extensionDate: "2019-01-31" }],
    [{ extensionDate: "2023-03-21" }],
  ])("⑫ — 직접 API %o 이면 400", async (over) => {
    const r0 = await runCalc(form(EXT("2022-09-20")));
    const m = mixedOf(r0);
    const res = await postTransfer({ ...r0.body, mixedUse: { ...m, houseExtension: { ...m.houseExtension, ...over } } });
    expect(res.status).toBe(400);
  });
});
