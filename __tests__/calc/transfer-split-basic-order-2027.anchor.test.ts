/**
 * 토지·건물 파트의 기본공제 배분 — 단건 = 다건 1건 = 함께 양도 (§103①·② · §104⑤).
 *
 * T27-04 파트 순서를 감면까지 끝낸 총 부담이 가장 작은 것으로(§103② 순차 공제 — 서면5팀-554 · 재일46014-1685)
 * T27-05 장기거주주택 초과분이 있을 때 주택 파트의 공제 합은 그 주택의 소득을 넘지 않는다
 * T27-06 다건 · 함께 양도도 단건과 같은 금액 — 주택 몫 한도는 건물 차손을 이미 뺀 값이라 그 차손을 한 번만 뺀다(§103① 단서)
 * T27-29 는 고치지 않는다(§103② 「순서대로」 — 250만원을 자산 중간에서 쪼개지 않는다). C29 현행값만 고정한다.
 *
 * 화면 경로(④→⑫→⑭→엔진)로 고정한다.
 */
import { describe, expect, it, vi } from "vitest";

const spy = vi.hoisted(() => ({ parts: [] as { kind: string; income: number; basic: number; excess: number; taxBase: number }[] }));
vi.mock("@/lib/db/tax-rates", async (imp) => {
  const a = await imp<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
// 파트 배분 확인용 — 응답에는 splitPartDetail 이 실리지 않는다. 「산출세액」 단계는 **채택된** 결과로 만든다.
vi.mock("@/lib/tax-engine/transfer-tax-split-rate", async (imp) => {
  const a = await imp<typeof import("@/lib/tax-engine/transfer-tax-split-rate")>();
  return {
    ...a,
    buildCalculatedTaxStep: (...args: Parameters<typeof a.buildCalculatedTaxStep>) => {
      const detail = (args[0] as ReturnType<typeof a.resolveSplitAwareTax>).splitPartDetail;
      if (detail) {
        spy.parts = detail.parts.map((p) => ({
          kind: p.kind, income: p.income, basic: p.allocatedBasicDeduction, excess: p.longResidenceBasic ?? 0, taxBase: p.taxBase,
        }));
      }
      return a.buildCalculatedTaxStep(...args);
    },
  };
});

import { buildMultiBody, postMulti, runMulti, runSingle } from "./_helpers/single-multi-route-parity";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세 최소 순서와 국세+지방 최소 순서가 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

// ───────────────────────── 읽기 ─────────────────────────
const singleData = async (f: J) => {
  const x = await runSingle(f as TransferFormData);
  expect(x.status).toBe(200);
  const d = (x.json as J).data;
  return d.result ?? d.aggregated ?? d;
};
const multiData = async (fs: J[]) => {
  const x = await runMulti(fs as TransferFormData[]);
  expect(x.status).toBe(200);
  return (x.json as J).data;
};
/** [결정세액, 지방소득세, 총세액] */
const T = (r: J) => [r.determinedTax, r.localIncomeTax, r.totalTax];

// ───────────────────────── T27-04 시료 ─────────────────────────
const G = "1168010600";
const other = (id: string) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2013-04-01", officialPrice: "800000000", region: "capital", regionCode: G });
const PEN = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2027-08-31", actualPaymentDate: "2027-12-31" };
interface HC { P: number; area: number; n?: number; rel?: string; td?: string }
const house = (c: HC): J => ({
  ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2016-07-01", addressJibun: "서울특별시 강남구 역삼동 31", regionCode: G,
  residenceInputMode: "direct", residencePeriodMonthsAsset: "0", actualSalePrice: String(c.P), fixedAcquisitionPrice: "300000000", surchargeReliefHouse: c.rel ?? "yes",
  buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same", acquisitionArea: String(c.area), transferArea: String(c.area),
  standardPricePerSqmAtAcq: String(140e6 / c.area), buildingStandardPriceAtAcq: "60000000", standardPriceAtAcq: "200000000",
  standardPricePerSqmAtTransfer: String(210e6 / c.area), buildingStandardPriceAtTransfer: "90000000", standardPriceAtTransfer: "300000000",
});
const surchargeForm = (c: HC, o: J = {}): J => {
  const n = c.n ?? 2;
  return {
    ...createDefaultTransferFormData(), transferDate: c.td ?? "2027-06-16", contractTotalPrice: String(c.P), isOneHousehold: true, householdHousingCount: String(n), isRegulatedArea: true,
    houses: Array.from({ length: n - 1 }, (_, i) => other(`h${i}`)), householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", filedFrom2027: "yes",
    residencePeriodMonths: "0", annualBasicDeductionUsed: "0", ...o, assets: [house(c)],
  };
};
/** 차익 0 토지 — 함께 양도 · 다건 2건의 동반 자산 */
const bareLand = (gain = 0): J => ({
  ...makeDefaultAsset(2), assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000",
  actualSalePrice: String(1e8 + gain), acquisitionArea: "100", transferArea: "100", addressJibun: "제주특별자치도 제주시 9-9", regionCode: "5011010100",
});
const bundledOf = (f: J, price: number): J => ({ ...f, assetSplitMode: "companion", contractTotalPrice: String(price + 1e8), assets: [f.assets[0], bareLand()] });
const landOnlyFormOf = (f: J): J => ({ ...f, contractTotalPrice: String(1e8), houses: [], householdHousingCount: "0", isOneHousehold: false, assets: [{ ...bareLand(), assetId: "asset-land" }] });

const A: HC = { P: 480e6, area: 800, n: 3, rel: "yes" };
const B: HC = { P: 540e6, area: 900, n: 2, rel: "no" };
const Cc: HC = { P: 320e6, area: 400, n: 2, rel: "yes" };
const D: HC = { P: 590e6, area: 900, n: 2, rel: "no" };

/** 비주택 토지·건물 분리 — 토지 2026-01-01(1년 이상 2년 미만 40%) · 건물 2015-03-01(장특 24%), 두 파트 모두 40% 구간 */
const buildingSplitForm = (): J => ({
  ...createDefaultTransferFormData(), transferDate: "2027-06-16", contractTotalPrice: "895400000", isOneHousehold: false, householdHousingCount: "0",
  householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", filedFrom2027: "yes", annualBasicDeductionUsed: "0",
  assets: [{
    ...makeDefaultAsset(1), assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", addressJibun: "서울 강남구 테스트동 5-1", regionCode: G,
    hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: "2026-01-01",
    landTransferPrice: "300000000", buildingTransferPrice: "595400000", landAcquisitionPrice: "200000000", buildingAcquisitionPrice: "200000000",
    landStandardPriceAtTransfer: "300000000", buildingStandardPriceAtTransfer: "595400000", fixedAcquisitionPrice: "400000000", actualSalePrice: "895400000",
    acquisitionArea: "200", transferArea: "200", standardPricePerSqmAtTransfer: "1500000", areaScenario: "same",
  }],
});

describe("T27-04 — 파트 기본공제 순서: 단건 = 다건 1건 = 함께 양도", () => {
  it.each([
    ["A", A, 44_657_500, 6_440_750],
    ["B", B, 78_465_000, 7_846_500],
    ["C", Cc, 1_988_000, 408_800],
  ] as const)("초과 토지 %s", async (_n, c, determined, local) => {
    const s = await singleData(surchargeForm(c));
    const m = await multiData([surchargeForm(c)]);
    const t = await singleData(bundledOf(surchargeForm(c), c.P));
    const m2 = await multiData([surchargeForm(c), landOnlyFormOf(surchargeForm(c))]);
    const want = [determined, local, determined + local];
    expect(T(s)).toEqual(want);
    expect(T(m)).toEqual(want);
    expect(T(t)).toEqual(want);
    expect(T(m2)).toEqual(want);
    const first = await postMulti({ ...(await buildMultiBody([surchargeForm(c)] as TransferFormData[])), basicDeductionAllocation: "FIRST" });
    expect(T((first.json as J).data)).toEqual(want);
  });

  it("비주택 토지·건물 분리 — 133,261,600 (단건 · 다건 · 함께 · 다건 2건 · 입력 순서)", async () => {
    const want = [133_261_600, 13_326_160, 146_587_760];
    expect(T(await singleData(buildingSplitForm()))).toEqual(want);
    expect(T(await multiData([buildingSplitForm()]))).toEqual(want);
    expect(T(await singleData(bundledOf(buildingSplitForm(), 895_400_000)))).toEqual(want);
    expect(T(await multiData([buildingSplitForm(), landOnlyFormOf(buildingSplitForm())]))).toEqual(want);
    const first = await postMulti({ ...(await buildMultiBody([buildingSplitForm()] as TransferFormData[])), basicDeductionAllocation: "FIRST" });
    expect(T((first.json as J).data)).toEqual(want);
  });

  it("가산세 기준 = 다건 결정세액 · 총액 일치 (초과 토지 D, 무신고)", async () => {
    // 101,596,665×20% = 20,319,333 · 101,596,665×122일×22/100,000 = 2,726,854 → 23,046,187
    const s = await singleData(surchargeForm(D, PEN));
    const m = await multiData([surchargeForm(D, PEN)]);
    const t = await singleData(bundledOf(surchargeForm(D, PEN), D.P));
    expect(T(s)).toEqual([101_596_665, 10_159_666, 136_968_558]);
    expect(T(m)).toEqual(T(s));
    expect(T(t)).toEqual(T(s));
    expect(m.properties[0].penaltyDetail.filingPenalty.penaltyBase).toBe(101_596_665);
  });

  it("가산세 기준 = 다건 결정세액 (비주택 분리, 무신고)", async () => {
    const s = await singleData({ ...buildingSplitForm(), ...PEN });
    const m = await multiData([{ ...buildingSplitForm(), ...PEN }]);
    expect(T(m)).toEqual(T(s));
    expect(s.totalTax).toBe(179_657_958);
    expect(m.determinedTax).toBe(133_261_600);
    expect(m.properties[0].penaltyDetail.filingPenalty.penaltyBase).toBe(133_261_600);
  });

  it("Σ파트 과표 = 과세표준 · Σ파트 공제 = 기본공제", async () => {
    for (const f of [surchargeForm(A), surchargeForm(B), surchargeForm(Cc), buildingSplitForm()]) {
      spy.parts = [];
      const s = await singleData(f);
      expect(spy.parts.length).toBeGreaterThan(1);
      expect(spy.parts.reduce((a, p) => a + p.taxBase, 0)).toBe(s.taxBase);
      expect(spy.parts.reduce((a, p) => a + p.basic, 0)).toBe(s.basicDeduction);
    }
  });
});

// ───────────────────────── 겸용주택 ─────────────────────────
const MIXED = {
  isMixedUseHouse: true, residentialFloorArea: "100", nonResidentialFloorArea: "60", mixedUseTotalLandArea: "900", mixedCommercialBaseArea: "200", buildingFootprintArea: "100",
  mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000", mixedAcqHousingPrice: "300000000",
  mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqHousingBuildingStdPrice: "50000000", mixedTransferHousingBuildingStdPrice: "100000000",
  mixedIsMetropolitanArea: true, mixedCommercialLocalStdPrice: "100000000", mixedBuildingUnit: "dong", mixedZoneType: "general_residential", areaScenario: undefined, acquisitionArea: "", transferArea: "",
};
const mixedForm = (sale: number, n: number): J => ({
  ...surchargeForm({ P: sale, area: 900, n, rel: "yes", td: "2027-06-01" }),
  assets: [{
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-06-01", fixedAcquisitionPrice: "400000000", actualSalePrice: String(sale),
    addressJibun: "서울특별시 강남구 역삼동 31", regionCode: G, residenceInputMode: "direct", residencePeriodMonthsAsset: "0", surchargeReliefHouse: "yes",
    appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, ...MIXED,
  }],
});

describe("T27-04 — 겸용주택은 국세 + 지방의 합이 가장 작은 순서", () => {
  it.each([
    [2150e6, 3, 534_014_641, 54_311_744],
    // 국세는 9,873 늘고 합계는 15,127 준다 (4,554,153 → 4,539,026)
    [450e6, 2, 4_099_441, 439_585],
  ])("양도가액 %d · %d주택", async (sale, n, determined, local) => {
    const s = await singleData(mixedForm(sale, n));
    expect([s.total.determinedTax, s.total.localTax]).toEqual([determined, local]);
  });
});

// ───────────────────────── 장기거주주택 (T27-05 · T27-06) ─────────────────────────
type LC = { price: number; lp: number; la: number; ba: number; area: number; d: string; extra?: J };
function lrForm(c: LC, companion = false): J {
  const bp = String(c.price - c.lp);
  const asset = {
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-04-01", addressJibun: "제주시 2-3", regionCode: "5011010100",
    residenceInputMode: "direct", residencePeriodMonthsAsset: "150", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" },
    hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: c.d,
    landTransferPrice: String(c.lp), buildingTransferPrice: bp, landAcquisitionPrice: String(c.la), buildingAcquisitionPrice: String(c.ba),
    landStandardPriceAtTransfer: String(c.lp), buildingStandardPriceAtTransfer: bp, fixedAcquisitionPrice: String(c.la + c.ba), actualSalePrice: String(c.price),
    acquisitionArea: String(c.area), transferArea: String(c.area), buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same",
    standardPricePerSqmAtTransfer: String(Math.round(c.lp / c.area)),
    ...(c.extra ?? {}),
  };
  const land = {
    ...makeDefaultAsset(2), assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "50000000",
    actualSalePrice: "50000000", acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 9-9", regionCode: "5011010100",
  };
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-09-15", contractTotalPrice: String(c.price + (companion ? 50_000_000 : 0)),
    isOneHousehold: true, householdHousingCount: "1", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    bundledSaleMode: "actual", annualBasicDeductionUsed: "0", ...(companion ? { assetSplitMode: "companion" } : {}),
    assets: companion ? [asset, land] : [asset],
  };
}

const EXT = { hasFootprintExtension: true, preExtensionFootprintArea: "95", footprintExtensionDate: "2026-05-01" };
const DEEMED = { transferCause: "public_expropriation", expropriationNoticeDate: "2015-01-01" };
const C06_EXT: LC = { price: 2_000_000_000, lp: 1_700_000_000, la: 1_664_000_000, ba: 321_000_000, area: 305, d: "2024-05-01", extra: EXT };
const C06_DEEMED: LC = { price: 2_000_000_000, lp: 1_200_000_000, la: 950_000_000, ba: 843_000_000, area: 305, d: "2006-03-03", extra: DEEMED };
const C07: LC = { price: 1_590_000_000, lp: 1_351_500_000, la: 808_995_420, ba: 335_428_262, area: 303, d: "2006-03-03", extra: { ...DEEMED, acquisitionDate: "2008-01-01" } };
const C05: LC = { price: 2_800_000_000, lp: 1_820_000_000, la: 1_634_000_000, ba: 989_000_000, area: 310, d: "2006-03-03", extra: DEEMED };
const H1: LC = { price: 1_600_000_000, lp: 720_000_000, la: 662_400_000, ba: 950_400_000, area: 800, d: "2026-12-01" };
const C29: LC = { price: 2_000_000_000, lp: 1_400_000_000, la: 450_000_000, ba: 550_000_000, area: 306.7, d: "2013-06-01" };

/** [과표, 기본공제, 산출, 지방, 총] */
const V = (r: J) => [r.taxBase, r.basicDeduction, r.calculatedTax, r.localIncomeTax, r.totalTax];
const three = async (c: LC) => [V(await singleData(lrForm(c))), V(await multiData([lrForm(c)])), V(await singleData(lrForm(c, true)))];

describe("T27-06 — 건물 차손을 주택 몫에서 한 번만 뺀다 (단건 = 다건 = 함께 양도)", () => {
  it("C06_EXT — 증축 부수토지 + 건물 차손 (종전 단건 총 0 · 다건 · 함께 양도 63,199)", async () => {
    // I 3,457,574 · C(주택+부수토지) 1,557,247 · 초과분 = C − (2,500,000 − (I − C)) = 957,574 → 공제 = I
    const want = [0, 3_457_574, 0, 0, 0];
    expect(await three(C06_EXT)).toEqual([want, want, want]);
  });

  it("C06_DEEMED — 수용 간주사업용 초과 토지 + 건물 차손 (종전 그대로)", async () => {
    // I − C = 2,868,852 ≥ 2,500,000 → 일반분은 초과 토지에서 모두 빠지고 초과분 = C 1,980,328
    const want = [368_852, 4_480_328, 22_131, 2_213, 24_344];
    expect(await three(C06_DEEMED)).toEqual([want, want, want]);
  });

  it("C07 — 초과 토지 3㎡ + 건물 차손 (초과 토지에 통산 뒤 금액을 쓰면 199,599)", async () => {
    // I 5,524,243 · C 1,764,310 · I − C = 3,759,933 ≥ 2,500,000 → 공제 = 2,500,000 + C
    const want = [1_259_933, 4_264_310, 75_595, 7_559, 83_154];
    expect(await three(C07)).toEqual([want, want, want]);
  });
});

describe("T27-05 — 주택 파트의 공제 합 ≤ 그 주택의 소득", () => {
  it("C05 — 주택 몫 14,914,286 · 남는 일반분은 초과 토지로, 세액 불변", async () => {
    spy.parts = [];
    const s = await singleData(lrForm(C05));
    expect(V(s)).toEqual([1_700_000, 17_414_286, 102_000, 10_200, 112_200]);
    expect(spy.parts.map((p) => [p.kind, p.income, p.basic, p.excess])).toEqual([
      ["land", 15_804_745, 14_914_286, 14_914_286],
      ["building", 0, 0, 0],
      ["non_business_land", 3_309_541, 2_500_000, 0],
    ]);
    expect(spy.parts.reduce((a, p) => a + p.taxBase, 0)).toBe(1_700_000);
    const houseShare = spy.parts.filter((p) => p.kind !== "non_business_land").reduce((a, p) => a + p.basic, 0);
    expect(houseShare).toBeLessThanOrEqual(14_914_286);
    expect(await three(C05)).toEqual([V(s), V(s), V(s)]);
  });
});

describe("T27-06 — 고지 · T27-29 현행 고정", () => {
  it("H1 — 양도차익 합계가 음수여도 과세소득이 있으면 단건에도 적용 고지", async () => {
    const s = await singleData(lrForm(H1));
    expect(V(s)).toEqual([37_500_000, 2_500_000, 21_250_000, 2_125_000, 23_375_000]);
    expect((s.lawChangeNotices ?? []).map((n: { id: string }) => n.id)).toContain("basic_deduction");
  });

  it("C29 — 250만원을 두 파트에 쪼개지 않는다(§103② 순차 공제)", async () => {
    const shortLand = {
      ...createDefaultTransferFormData(), transferDate: "2027-10-20", contractTotalPrice: "1000000000", isOneHousehold: true, householdHousingCount: "1",
      householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", annualBasicDeductionUsed: "0",
      assets: [{ ...makeDefaultAsset(1), assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2026-12-01", fixedAcquisitionPrice: "400000000", actualSalePrice: "1000000000", acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 9-9", regionCode: "5011010100" }],
    };
    const m = await multiData([lrForm(C29), shortLand]);
    expect([m.taxBase, m.basicDeduction, m.calculatedTax, m.localIncomeTax, m.totalTax]).toEqual([665_791_654, 25_000_000, 308_919_418, 30_891_941, 339_811_359]);
  });
});
