/**
 * 파트 기본공제 순서의 나머지 경로 — `transfer-split-basic-order-2027.anchor.test.ts`의 구현 중 격자 대조에서 나온 것.
 *
 * | # | 사안 | 고치기 전 |
 * |---|---|---|
 * | X-1 | 다필지 단건 = 필지를 자산으로 나눈 다건(250만원이 1번째 필지를 쓰고 남는다) | 단건 129,448,000 |
 * | X-2 | 감면소득을 파트에 나눌 근거가 없는 자산(Q-①b)은 단건도 순서를 고르지 않는다 | 단건만 1,987,068 |
 * | X-3 | 소득금액 차감형(§99의3) — 감면 전 세액·순서 선택이 다건과 같은 순서다 | 단건 1,371,470 |
 * | X-4 | 함께 양도 — 파트 순서 후보가 상한에 잘려도 자산 카드 순서에 흔들리지 않고 자산 단위 순서보다 불리하지 않다 | 카드 순서에 따라 2,175,008 · 2,219,008 |
 * | X-5 | 함께 양도 × §99의3 — 감면 전 세액의 배분 행은 본 배분과 같은 모양이다 | 총액 1,765,413(자산 단위 1,619,493) |
 * | X-6 | 입력 순서(`FIRST`) × §99의3 — 자산 안 파트 순서의 후보가 자산 단위 조합을 포함한다 | 총액 358,680,710(자산 단위 358,669,043) |
 * | X-7 | 함께 양도 × §99의3 × §77 — 총액이 자산 단위 배분보다 크지 않다 | 총액 852,727(자산 단위 763,009) |
 * | X-8 | 감면 전 배분은 본 배분의 행 번호를 쓰지 않는다 — 본 배분에서 자산 한 행인 p1이 감면 전에는 파트로 펼쳐진다 | 카드 순서에 따라 250,501,241 · 250,546,595 |
 * |     | 파트 순서 후보가 상한에 잘리면 다건도 세율 · 소득 순 후보를 함께 평가한다 — 다건 = 함께 양도 | 다건 250,546,595 · 함께 250,501,241 |
 * | X-9 | 감면 후 소득 0(§99의3 전액 차감)이라 본 배분에 행이 없는 자산도 감면 전 배분 순서가 카드 순서와 무관하다 | 카드 순서에 따라 146,506,975 · 146,779,984 |
 * | X-10 | 파트 순서 후보가 상한에 잘리면 펼치지 않은 배분도 끝까지 계산한다 — 빼면 986원 크다 | 카드 순서에 따라 61,664,011 · 61,664,997 |
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (imp) => {
  const a = await imp<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { runMulti, runSingle } from "./_helpers/single-multi-route-parity";
import { rosterForDeclaredCount } from "./_helpers/roster-for-declared-count";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세 최소 순서와 국세+지방 최소 순서가 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const D = (s: string) => new Date(s);
let rates: Awaited<ReturnType<typeof loadFallbackTransferRates>>;
beforeAll(async () => { rates = await loadFallbackTransferRates(D("2027-06-16")); });

/** [결정세액, 지방소득세, 총세액] */
const T = (r: J) => [r.determinedTax, r.localIncomeTax, r.totalTax];
const singleOf = (input: TransferTaxInput) => T(calculateTransferTax(input, rates));
const multiOf = (input: TransferTaxInput) =>
  T(calculateTransferTaxAggregate({ taxYear: 2027, properties: [{ ...input, propertyId: "A", propertyLabel: "A" } as never], annualBasicDeductionUsed: 0 }, rates));

/** 토지·건물을 따로 취득한 2027.6.16. 양도 */
const splitInput = (land: [number, number, string], building: [number, number, string], o: J = {}): TransferTaxInput =>
  baseTransferInput({
    propertyType: "building", transferDate: D("2027-06-16"), isOneHousehold: false, householdHousingCount: 0, expenses: 0, annualBasicDeductionUsed: 0, isRegulatedArea: false, filedFrom2027: true,
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landTransferPrice: land[0], landStandardPriceAtTransfer: land[0], landAcquisitionPrice: land[1], landAcquisitionDate: D(land[2]),
    buildingTransferPrice: building[0], buildingStandardPriceAtTransfer: building[0], buildingAcquisitionPrice: building[1], acquisitionDate: D(building[2]),
    transferPrice: land[0] + building[0], acquisitionPrice: land[1] + building[1], ...o,
  } as unknown as Partial<TransferTaxInput>);

describe("X-1 — 다필지 단건의 파트 순서", () => {
  const P = (id: string, date: string, price: number, area: number): J => ({
    id, acquisitionDate: date, acquisitionMethod: "actual", acquisitionPrice: String(price), acquisitionArea: String(area), transferArea: String(area),
    standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "",
    useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "", compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same",
  });
  const land = (sale: number, asset: J): TransferFormData => rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false, contractTotalPrice: String(sale),
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [{
      ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-1", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", transferType: "regular",
      actualSalePrice: String(sale), fixedSalePrice: String(sale), standardPriceAtTransfer: String(sale), ...asset,
    }],
  })) as unknown as TransferFormData;
  const parcels = [P("p1", "2025-08-01", 99_000_000, 10), P("a", "2015-01-01", 364_743_590, 75), P("p3", "2025-01-01", 90_000_000, 15)];

  it("필지를 자산 3개로 나눈 다건과 같다 — 1번째 필지 100만 + 3번째 필지 150만", async () => {
    // p3 (6,000만 − 150만)×40% = 23,400,000 · a 3억50만×40% − 2,594만 = 94,260,000 · p1 0 → 117,660,000
    // (a에 150만을 주면 2억9,900만×38% − 1,994만 + 2,400만 = 117,680,000)
    const one = await runSingle(land(1_000_000_000, { acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "", acquisitionArea: "100", transferArea: "100", parcelMode: true, parcels }));
    const cards = await runMulti(parcels.map((p) =>
      land(Number(p.transferArea) * 10_000_000, { acquisitionDate: p.acquisitionDate, fixedAcquisitionPrice: p.acquisitionPrice, acquisitionArea: p.acquisitionArea, transferArea: p.transferArea })));
    expect([one.status, cards.status]).toEqual([200, 200]);
    expect([(one.r as J).determinedTax, one.totalTax, cards.totalTax]).toEqual([117_660_000, 129_426_000, 129_426_000]);
  });
});

it("X-2 — §77 감면 파트가 둘 이상이면 단건도 파트 순서를 고르지 않는다(다건과 같다)", () => {
  const input = splitInput([116_000_000, 81_605_645, "2012-01-01"], [191_000_000, 194_317_074, "2025-05-01"], {
    propertyType: "housing", householdHousingCount: 2, isRegulatedArea: true, surchargeReliefHouse: "yes", residencePeriodMonths: 60,
    buildingFootprintArea: 100, appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, acquisitionArea: 900, transferArea: 900, standardPricePerSqmAtTransfer: 128_889,
    reductions: [{ type: "public_expropriation", cashCompensation: 307_000_000, bondCompensation: 0, businessApprovalDate: D("2027-01-01") }],
  });
  const want = [1_695_547, 263_223, 2_018_612];
  expect(singleOf(input)).toEqual(want);
  expect(multiOf(input)).toEqual(want);
});

it("X-3 — §99의3 차감형: 농어촌특별세까지 합한 총액이 작은 순서를 단건도 고른다", () => {
  const input = splitInput([314_000_000, 236_693_346, "2004-03-01"], [120_000_000, 122_371_798, "2003-03-01"], {
    propertyType: "housing", householdHousingCount: 2, isRegulatedArea: true, surchargeReliefHouse: "no", residencePeriodMonths: 60,
    buildingFootprintArea: 100, appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, acquisitionArea: 305, transferArea: 305, standardPricePerSqmAtTransfer: 1_029_508,
    reductions: [{
      type: "new_99_3", contractDate993: D("2002-05-01"), standardPriceAtAcquisition993: 100_000_000, standardPriceAt5Years: 280_000_000, standardPriceAtTransfer993: 300_000_000,
      exclusiveAreaSqm993: 84, region993: "outside_speculation", acquisitionType993: "from_builder", firstContract993: "yes", isResident993: true, isHousingConstructionBusiness993: false,
    }],
  });
  const single = calculateTransferTax(input, rates);
  expect([single.determinedTax, single.localIncomeTax, single.totalTax]).toEqual([160_457, 16_045, 1_369_696]);
  expect(multiOf(input)).toEqual([160_457, 16_045, 1_369_696]);
});

it("X-4 — 함께 양도 3자산 × 2파트: 상한에 잘려도 카드 순서와 무관하다", () => {
  const each = (landAcq: string, bldAcq: string, id: string) => ({
    ...splitInput([502_100_000, 500_000_000, landAcq], [502_100_000, 500_000_000, bldAcq]), propertyId: id, propertyLabel: id,
  });
  const p = [each("2015-01-01", "2026-09-01", "p1"), each("2026-09-01", "2025-09-01", "p2"), each("2015-01-01", "2015-01-01", "p3")];
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const totals = orders.map((o) => calculateTransferTaxAggregate(
    { taxYear: 2027, properties: o.map((i) => p[i]) as never, annualBasicDeductionUsed: 0, sameDayEqualTaxOrder: "marginalRateThenAssetNumber" }, rates).totalTax);
  expect(totals).toEqual(orders.map(() => 2_175_008));
});

it("X-5 — 함께 양도 × §99의3: 총액이 자산 단위 배분보다 크지 않다(화면 경로)", async () => {
  const common = (i: number): J => ({
    ...makeDefaultAsset(i), assetKind: "housing", acquisitionCause: "purchase", addressJibun: `서울 강남구 테스트동 ${i}-1`, regionCode: "1168010600", areaScenario: "same",
    buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true,
    standardPriceAtAcq: "200000000", buildingStandardPriceAtAcq: "60000000", standardPricePerSqmAtAcq: "116667", standardPricePerSqmAtTransfer: "116667", buildingStandardPriceAtTransfer: "60000000",
  });
  const a1 = {
    ...common(1), isPrimaryForHouseholdFlags: true, acquisitionDate: "2003-03-01", actualSalePrice: "1991599846", fixedAcquisitionPrice: "1951604463",
    acquisitionArea: "1200", transferArea: "1200", standardPriceAtTransfer: "319000000", surchargeReliefHouse: "yes",
    reductions: [{
      ...getReductionDefault("new_99_3"), contractDate993: "2002-05-01", standardPriceAtAcquisition993: "82,000,000", standardPriceAt5Years: "211,000,000", standardPriceAtTransfer993: "319,000,000",
      exclusiveAreaSqm993: "84", region993: "outside_speculation", acquisitionType993: "from_builder", firstContract993: "yes", isResident993: true, isHousingConstructionBusiness993: false, houseType993: "apartment",
    }],
  };
  const a2 = {
    ...common(2), acquisitionDate: "2022-11-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2026-05-15", landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual",
    landTransferPrice: "3831265", buildingTransferPrice: "1641971", landAcquisitionPrice: "4224873", buildingAcquisitionPrice: "1003886", landStandardPriceAtTransfer: "3831265", buildingStandardPriceAtTransfer: "1641971",
    actualSalePrice: "5473236", fixedAcquisitionPrice: "5228759", acquisitionArea: "900", transferArea: "900", surchargeReliefHouse: "no", standardPriceAtTransfer: "300000000",
  };
  const r = await runSingle(rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-08-15", filingDate: "", contractTotalPrice: "1997073082", isOneHousehold: true, householdHousingCount: "3",
    householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", annualBasicDeductionUsed: "0", assetSplitMode: "companion", assets: [a1, a2],
  }) as never));
  const agg = ((r.json as J).data as J).aggregated;
  expect([r.status, agg.determinedTax, agg.localIncomeTax, agg.ruralSurtax, agg.totalTax]).toEqual([200, 1_170_395, 117_039, 332_059, 1_619_493]);
});

it("X-6 — 입력 순서(FIRST) × §99의3: 총액이 자산 단위 배분보다 크지 않다", () => {
  const sold = (id: string, o: J) => ({
    ...baseTransferInput({
      propertyType: "housing", transferDate: D("2027-06-16"), isOneHousehold: false, householdHousingCount: 2, expenses: 0, annualBasicDeductionUsed: 0, isRegulatedArea: true, filedFrom2027: true,
      ...o,
    } as unknown as Partial<TransferTaxInput>), propertyId: id, propertyLabel: id,
  });
  const p1 = sold("p1", {
    ...splitInput([329_142_564, 300_893_160, "2003-03-01"], [1_129_282_004, 901_471_710, "2003-03-01"]), isRegulatedArea: true, householdHousingCount: 2, propertyType: "housing",
    surchargeReliefHouse: "yes", buildingFootprintArea: 100, appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, acquisitionArea: 900, transferArea: 900, standardPricePerSqmAtTransfer: 365_714,
    reductions: [{
      type: "new_99_3", contractDate993: D("2002-05-01"), standardPriceAtAcquisition993: 81_000_000, standardPriceAt5Years: 273_000_000, standardPriceAtTransfer993: 320_000_000,
      exclusiveAreaSqm993: 84, region993: "outside_speculation", acquisitionType993: "from_builder", firstContract993: "yes", isResident993: true, isHousingConstructionBusiness993: false,
    }],
  });
  const p2 = sold("p2", { transferPrice: 2_070_490_631, acquisitionPrice: 1_504_433_651, acquisitionDate: D("2016-07-01"), surchargeReliefHouse: "no" });
  const r = calculateTransferTaxAggregate({ taxYear: 2027, properties: [p1, p2] as never, annualBasicDeductionUsed: 0, basicDeductionAllocation: "FIRST" }, rates);
  expect([r.determinedTax, r.localIncomeTax, r.totalTax]).toEqual([318_668_509, 31_866_850, 358_669_043]);
});

it("X-7 — 함께 양도 × §99의3 × §77: 총액이 자산 단위 배분보다 크지 않다", () => {
  const sold = (id: string, land: [number, number, string], building: [number, number, string], o: J) => ({
    ...splitInput(land, building, { propertyType: "housing", householdHousingCount: 3, isRegulatedArea: true, surchargeReliefHouse: "no", filedFrom2027: false, transferDate: D("2026-08-15"), ...o }),
    propertyId: id, propertyLabel: id,
  });
  const p1 = sold("p1", [48_811_159, 30_252_295, "2016-07-01"], [1_469_219, 1_326_229, "2003-03-01"], {
    reductions: [{
      type: "new_99_3", contractDate993: D("2002-05-01"), standardPriceAtAcquisition993: 111_000_000, standardPriceAt5Years: 269_000_000, standardPriceAtTransfer993: 320_000_000,
      exclusiveAreaSqm993: 84, region993: "outside_speculation", acquisitionType993: "from_builder", firstContract993: "yes", isResident993: true, isHousingConstructionBusiness993: false,
    }],
  });
  const p2 = sold("p2", [6_267_216, 4_105_578, "2025-09-01"], [4_275_651, 3_003_865, "2024-05-01"], {
    buildingFootprintArea: 100, appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, acquisitionArea: 550, transferArea: 550, standardPricePerSqmAtTransfer: 11_395,
    reductions: [{ type: "public_expropriation", cashCompensation: 5_271_433, bondCompensation: 5_271_434, bondHoldingYears: 3, businessApprovalDate: D("2023-02-01") }],
  });
  const r = calculateTransferTaxAggregate(
    { taxYear: 2026, properties: [p1, p2] as never, annualBasicDeductionUsed: 0, sameDayEqualTaxOrder: "marginalRateThenAssetNumber" }, rates);
  expect([r.determinedTax, r.localIncomeTax, r.totalTax]).toEqual([554_876, 55_487, 763_009]);
});

/** 조정대상지역 3주택 · 토지·건물을 따로 취득한 주택 1건 — `value993`이 있으면 §99의3 [취득 · 5년 되는 날 · 양도] 기준시가 */
const threeHouses = (
  id: string, date: string, land: [number, number, string], building: [number, number, string], relief: "yes" | "no", value993?: [number, number], area?: number,
) => ({
  ...splitInput(land, building, {
    propertyType: "housing", householdHousingCount: 3, isRegulatedArea: true, surchargeReliefHouse: relief, transferDate: D(date), filedFrom2027: date >= "2027",
    ...(area ? { buildingFootprintArea: 100, appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, acquisitionArea: area, transferArea: area, standardPricePerSqmAtTransfer: Math.round(land[0] / area) } : {}),
    ...(value993 ? {
      reductions: [{
        type: "new_99_3", contractDate993: D("2002-05-01"), standardPriceAtAcquisition993: value993[0], standardPriceAt5Years: value993[1], standardPriceAtTransfer993: 320_000_000,
        exclusiveAreaSqm993: 84, region993: "outside_speculation", acquisitionType993: "from_builder", firstContract993: "yes", isResident993: true, isHousingConstructionBusiness993: false,
      }],
    } : {}),
  }),
  propertyId: id, propertyLabel: id,
});
const permutationsOf = <V,>(xs: V[]): V[][] =>
  xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutationsOf(xs.filter((_, j) => j !== i)).map((rest) => [x, ...rest]));
/** 카드 순열마다의 [결정세액, 지방소득세, 농어촌특별세, 총세액] 중 서로 다른 값 */
const everyOrderOf = (taxYear: number, assets: unknown[], extra: J = {}) =>
  [...new Set(permutationsOf(assets).map((order) => {
    const r = calculateTransferTaxAggregate({ taxYear, properties: order as never, annualBasicDeductionUsed: 0, ...extra }, rates);
    return JSON.stringify([r.determinedTax, r.localIncomeTax, r.ruralSurtax, r.totalTax]);
  }))].map((k) => JSON.parse(k));

it("X-8 — 감면 전 세액의 배분: 본 배분과 행 번호가 어긋나도 카드 순서와 무관하다", () => {
  const assets = [
    threeHouses("p1", "2027-06-16", [529_056_555, 302_957_338, "2024-05-01"], [427_411_090, 301_126_400, "2003-03-01"], "yes", [116_000_000, 273_000_000]),
    threeHouses("p2", "2027-06-16", [5_587_394, 3_038_878, "2025-09-01"], [4_750_541, 2_436_572, "2003-03-01"], "yes", [95_000_000, 250_000_000]),
    threeHouses("p3", "2027-06-16", [2_841_755_808, 1_500_725_562, "2003-03-01"], [3_611_215, 3_516_692, "2003-03-01"], "no", [83_000_000, 219_000_000], 900),
  ];
  const want = [[164_536_229, 16_453_622, 69_511_390, 250_501_241]];
  expect(everyOrderOf(2027, assets, { sameDayEqualTaxOrder: "marginalRateThenAssetNumber" })).toEqual(want);
  expect(everyOrderOf(2027, assets)).toEqual(want);
});

it("X-9 — 감면 후 소득 0인 자산이 있어도 감면 전 배분은 카드 순서와 무관하다", () => {
  const assets = [
    threeHouses("p1", "2026-08-15", [2_644_528, 1_234_802, "2024-05-01"], [3_504_115, 1_761_698, "2012-01-01"], "yes", undefined, 900),
    threeHouses("p2", "2026-08-15", [1_947_824_806, 900_052_561, "2025-09-01"], [107_633_082, 101_819_920, "2003-03-01"], "no", [89_000_000, 320_000_000]),
  ];
  const totals = everyOrderOf(2026, assets).map((r: number[]) => r[3]);
  expect(totals).toEqual([146_506_975]);
});

it("X-10 — 3자산 × 2파트: 상한에 잘리면 펼치지 않은 배분이 더 유리한지도 본다(다건 · 함께 양도)", () => {
  const assets = [
    threeHouses("p0", "2027-06-16", [2_018_262, 605_478, "2025-09-01"], [1_488_332, 1_413_915, "2012-01-01"], "yes", undefined, 900),
    threeHouses("p1", "2027-06-16", [1_939_258, 1_066_591, "2016-07-01"], [1_666_775_803, 1_033_400_997, "2003-03-01"], "yes", [99_000_000, 252_000_000], 900),
    threeHouses("p2", "2027-06-16", [1_628_962, 1_547_513, "2003-03-01"], [17_026_909, 10_556_683, "2016-07-01"], "yes", undefined, 900),
  ];
  // 후보 집합을 행 내용으로 만들면서 지방소득세가 74원 적은 배분(p0 1,412,784 · p2 1,087,216)도 본다 — 종전 3,433,521 · 61,664,011
  const want = [[34_314_805, 3_433_447, 23_915_685, 61_663_937]];
  expect(everyOrderOf(2027, assets)).toEqual(want);
  expect(everyOrderOf(2027, assets, { sameDayEqualTaxOrder: "marginalRateThenAssetNumber" })).toEqual(want);
}, 30_000); // 순열 12회 계산 — CI 러너에서 5초를 넘는다
