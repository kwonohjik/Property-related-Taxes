/**
 * anchor — 해당 호가 다른 토지·건물 파트는 세율이 우연히 같아도 따로 계산한다 (개정 리뷰 T27-21 · 결정 Q-6 (가) 2026-12-26)
 *
 * 「소득세법」 §104⑤2호: 과세표준은 «동일한 호의 세율이 적용»되는 자산끼리 합산한다. 종전에는 두 파트의 확정 세율 · 누진공제가 같으면
 * 해당 호가 달라도(토지 = 중과 ⑦ + 단기 ①2호, 건물 = ⑦) 자산 한 덩어리로 계산해, 건물 차익 1원 차이로 산출세액이 65,940,000 갈렸다.
 *
 * 화면 경로(폼 → ④ body → route)로 «단건 = 다건 1건 = 함께 양도(차익 0원 토지와)»를 고정한다. 기대 금액은 과세표준에서 손으로 계산했다.
 * 종전 값은 각 시료 주석에 적었다.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { runMulti } from "./_helpers/single-multi-route-parity";
import { runCalc } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const REGION = "1168010600";
const other = (id: string) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2005-03-01", officialPrice: "900000000", region: "capital", regionCode: REGION });

/** 토지·건물을 따로 산 주택 — 토지 취득 1억 · 건물 취득 1억, 양도가액은 «차익 + 1억»이다. */
const house = (o: { land: string; building: string; landGain: number; buildingGain: number; extra?: J }): J => {
  const lp = o.landGain + 100_000_000;
  const bp = o.buildingGain + 100_000_000;
  return {
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", addressJibun: "서울특별시 강남구 역삼동 1", regionCode: REGION,
    residenceInputMode: "direct", residencePeriodMonthsAsset: "0", surchargeReliefHouse: "",
    acquisitionDate: o.building, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: o.land,
    saleSplitMode: "actual", actualSalePrice: String(lp + bp), landTransferPrice: String(lp), buildingTransferPrice: String(bp),
    landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "100000000", buildingAcquisitionPrice: "100000000", fixedAcquisitionPrice: "200000000",
    landStandardPriceAtTransfer: String(lp), buildingStandardPriceAtTransfer: String(bp), standardPriceAtTransfer: String(lp + bp),
    landStandardPriceAtAcq: "100000000", buildingStandardPriceAtAcq: "100000000", standardPriceAtAcq: "200000000",
    areaScenario: undefined, buildingFootprintArea: "", acquisitionArea: "", transferArea: "",
    ...o.extra,
  };
};
/** 배율(비도시 10배) 안 600㎡ · 초과 600㎡ */
const EXCESS = {
  areaScenario: "same", buildingFootprintArea: "60", acquisitionArea: "1200", transferArea: "1200", appurtenantLandZone: "non_urban", isUrbanArea: false,
  standardPricePerSqmAtAcq: "200000", buildingStandardPriceAtAcq: "120000000", standardPricePerSqmAtTransfer: "800000", buildingStandardPriceAtTransfer: "400000000",
};
/** 차익 0원 토지 — 주택을 «함께 양도» 경로에 태우는 짝 */
const ZERO_LAND: J = {
  ...makeDefaultAsset(2), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2010-01-04", fixedAcquisitionPrice: "100000000",
  actualSalePrice: "100000000", addressJibun: "서울특별시 강남구 역삼동 9", regionCode: REGION, acquisitionArea: "100", transferArea: "100",
  landNature: "standalone", standardPricePerSqmAtTransfer: "1000000",
};

const form = (transferDate: string, others: number, assets: J[]): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), transferDate, contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    isOneHousehold: true, householdHousingCount: String(others + 1), isRegulatedArea: true,
    houses: Array.from({ length: others }, (_, i) => other(`h${i}`)), householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", assets,
  }) as unknown as TransferFormData;

/** 세 경로의 [산출세액, 지방소득세] — 단건 · 다건 1건 · 함께 양도 */
async function three(transferDate: string, others: number, asset: J) {
  const single = await runCalc(form(transferDate, others, [asset]));
  const multi = await runMulti([form(transferDate, others, [asset])]);
  const bundled = await runCalc(form(transferDate, others, [asset, ZERO_LAND]));
  expect([single.status, multi.status, bundled.status], JSON.stringify([single.json, bundled.json]).slice(0, 400)).toEqual([200, 200, 200]);
  expect([single.issues, bundled.issues]).toEqual([[], []]);
  const pick = (r: J) => [r.calculatedTax, r.localIncomeTax];
  return {
    single: pick(single.result),
    multi: pick((multi.json.data as J)),
    bundled: pick(bundled.json.data.aggregated),
    clauses: single.result.splitPartRateClauses?.map((p: J) => `${p.kind}:${p.rateClause}`),
  };
}

const TD = "2027-06-01";
const LATER = { land: "2025-12-01", building: "2014-01-02" }; // 토지 1년 6개월 · 건물 13년

describe("Q-6 — 3주택, 토지는 1~2년 전 · 건물은 10년 넘게 보유", () => {
  // 토지 (12억 − 250만) × 45% − 6,594만 + 30%p = 832,185,000 · 건물 10억 × 42% − 3,594만 + 30%p = 684,060,000
  it("건물 차익 10억원 — 1원 더해도 끊기지 않는다 (종전: 1,516,245,000 → 1,582,185,000)", async () => {
    const at = await three(TD, 2, house({ ...LATER, landGain: 1_200_000_000, buildingGain: 1_000_000_000 }));
    const over = await three(TD, 2, house({ ...LATER, landGain: 1_200_000_000, buildingGain: 1_000_000_001 }));
    for (const r of [at, over]) {
      expect(r.clauses).toEqual(["land:104-7-3", "building:104-7-3"]);
      expect(r.single).toEqual([1_516_245_000, 151_624_500]);
      expect(r.multi).toEqual(r.single);
      expect(r.bundled).toEqual(r.single);
    }
  });

  // 토지 (3억 − 250만) × 38% − 1,994만 + 30%p = 182,360,000 · 건물 3억 × 38% − 1,994만 + 30%p = 184,060,000
  it("건물 차익 3억원 부근도 같다 (종전: 394,260,000 → 366,420,000)", async () => {
    for (const buildingGain of [300_000_000, 300_000_001]) {
      const r = await three(TD, 2, house({ ...LATER, landGain: 300_000_000, buildingGain }));
      expect(r.single).toEqual([366_420_000, 36_642_000]);
      expect(r.multi).toEqual(r.single);
      expect(r.bundled).toEqual(r.single);
    }
  });

  // 지방세법에는 완화가 없어 완화 「해당」의 지방소득세는 원칙 가산율로 파트를 다시 판정한다.
  it("완화 「해당」 — 지방소득세의 절벽도 없다 (종전: 71,832,000 → 75,718,500)", async () => {
    const yes = (buildingGain: number) => three(TD, 2, house({ ...LATER, landGain: 600_000_000, buildingGain, extra: { surchargeReliefHouse: "yes" } }));
    const [at, over] = [await yes(500_000_000), await yes(500_000_001)];
    // 완화(지방세법 §103의3⑪): 토지 지방 = max((누진 + 10%p)의 10%, 6%) = 35,850,000 · 건물 = (5억 × (40% + 10%p) − 2,594만)의 10% = 22,406,000
    expect([at.single[1], over.single[1]]).toEqual([58_256_000, 58_256_000]);
    for (const r of [at, over]) {
      expect(r.multi).toEqual(r.single);
      expect(r.bundled).toEqual(r.single);
    }
  });
});

describe("Q-6 — 2주택 +10%p(2018~2021)와 배율 초과 비사업용 토지(8호)", () => {
  const sample = (landGain: number) => house({ land: "2014-04-01", building: "2014-04-01", landGain, buildingGain: 500_000_000, extra: EXCESS });
  // 토지(배율 이내 5억) + 건물 5억 = ⑦ 997,500,000 × 42% − 3,540만 + 10%p = 483,300,000
  // 8호 파트는 중과 주택이어도 장기보유특별공제 표1(6년 12% · 5억 × 12% = 6,000만 — SR1225-27 Q-13)을 받아 4.4억 × 40% − 2,540만 + 10%p = 194,600,000
  it("토지 차익 1원 차이로 끊기지 않고, 8호 파트는 주택 파트와 합치지 않는다 (종전: 743,300,000 → 707,900,000 → SR1225-27 배율 초과분 표1 677,900,000)", async () => {
    const at = await three("2020-06-01", 1, sample(1_000_000_000));
    const over = await three("2020-06-01", 1, sample(1_000_000_001));
    for (const r of [at, over]) {
      expect(r.clauses).toEqual(["land:104-7-1", "building:104-7-1", "non_business_land:104-1-8"]);
      expect(r.multi).toEqual(r.single);
      expect(r.bundled).toEqual(r.single);
    }
    expect([at.single[0], over.single[0]]).toEqual([677_900_000, 677_900_000]);
  });
});
