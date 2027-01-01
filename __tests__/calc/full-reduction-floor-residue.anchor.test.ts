/**
 * anchor: 감면대상소득이 과세표준을 전부 채우는 신고(전액 감면)에서 감면 유형·호별 원 미만 절사가 결정세액 1~2원을 남기면
 * 그 잔액이 §104⑤ 1호·2호 선택(「감면세액을 차감한 세액이 더 큰 경우의 산출세액」)을 뒤집었다.
 * 총 납부세액은 1원 차이인데(자경처럼 농특세 비과세일 때) 산출세액·감면세액(다음 해 조특법 §133 5년 이력)이 수백만 원 달라진다.
 * 고친 방식은 비교에서만 그 잔액을 빼는 것이다 — 감면세액 · 결정세액의 원 미만 절사는 그대로라, 채택된 경로에 잔액이 있으면 1~2원이 남는다.
 * 화면 ⑧ → ④ → route(⑫⑭) → 엔진. 기대값은 손계산이다(2026-12-30 양도 · 보유 11년 장특 22% · 기본공제 250만원).
 */
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { truncatedFullCoverageWon } from "@/lib/tax-engine/transfer-tax-aggregate-reduction-per-clause";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100" };
const OWN = { type: "self_farming", farmingYears: "10" };
const INHERITED = { type: "self_farming", farmingYears: "3", decedentFarmingYears: "10", heirContinuedFarming1Year: true };
const INCORP = {
  type: "self_farming", farmingYears: "10", useSelfFarmingIncorporation: true, selfFarmingIncorporationDate: "2025-01-10", selfFarmingIncorporationZone: "residential",
  selfFarmingStandardPriceAtIncorporation: "100000000", selfFarmingStandardPriceAtAcquisition: "50000000", selfFarmingStandardPriceAtTransfer: "100000000",
};
/** 본인이 2015-01-01에 사서 8년 이상 경작한 농지 */
const bought = (sale: number, acq: number, extra: J = {}) => ({
  ...LAND, acquisitionDate: "2015-01-01", fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale), reductions: [OWN], ...extra,
});
/** 2015-03-01에 상속받은 비사업용 농지(피상속인 2000-01-01 취득) */
const inheritedNbl = (sale: number, value: number, reduction: J, address = "강원 원주시 9-9") => ({
  ...LAND, addressJibun: address, acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", isNonBusinessLand: true,
  acquisitionDate: "2015-03-01", publishedValueAtInheritance: String(value), fixedAcquisitionPrice: "", actualSalePrice: String(sale), reductions: [reduction],
});

const formOf = (assets: J[], over: J = {}) =>
  ({
    ...createDefaultTransferFormData(), transferDate: "2026-12-30", filingDate: "2027-02-28",
    isOneHousehold: false, householdHousingCount: assets.some((x) => x.assetKind === "housing") ? "1" : "0", bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  }) as unknown as TransferFormData;

async function file(assets: J[], over: J = {}) {
  const f = formOf(assets, over);
  expect([0, 1, 2, 3, 4, 5, 6].flatMap((s) => collectStepIssues(s, f).map((i) => i.message))).toEqual([]);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(f)) }));
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  const data = json.data.aggregated ?? json.data.result ?? json.data;
  return { ...data, level: json.data.lawRevisionLevel ?? data.lawRevisionLevel } as J;
}
const money = (r: J) => [r.comparedTaxApplied, r.calculatedTax, r.reductionAmount, r.determinedTax, r.totalTax];
const byType = (r: J) => Object.fromEntries(r.reductionBreakdown.map((b: J) => [b.type, b.cappedAggregateReduction]));

describe("전액 감면 — 절사 잔액이 §104⑤ 선택을 뒤집지 않는다", () => {
  // 1호 3,120만 × 15% − 126만 = 3,420,000 · 8호 15,350만 → 53,740,000 · 합 57,160,000 > 전체 누진 50,246,000
  it("자경 + 상속 합산 — 큰 쪽(세율군별) 57,160,000이 남는다", async () => {
    const r = await file([bought(120_000_000, 80_000_000), inheritedNbl(270_000_000, 70_000_000, INHERITED)]);
    expect(money(r)).toEqual(["groups", 57_160_000, 57_160_000, 0, 0]);
    expect(byType(r)).toEqual({ self_farming: 3_420_000, self_farming_inherited: 53_740_000 });
    expect(r.level).toBeGreaterThanOrEqual(20);
  });
  // 1호 2,340만 → 2,250,000 · 8호 12,230만 → 39,595,000 · 합 41,845,000 > 전체 누진 35,555,000
  it("자경 + 편입(감면비율 100%) — 큰 쪽(세율군별) 41,845,000이 남는다", async () => {
    const r = await file([bought(110_000_000, 80_000_000), bought(250_000_000, 90_000_000, { addressJibun: "강원 원주시 5-5", isNonBusinessLand: true, reductions: [INCORP] })]);
    expect(money(r)).toEqual(["groups", 41_845_000, 41_845_000, 0, 0]);
  });
  // 전체 누진 29,000만 × 38% − 1,994만 = 90,260,000 > 세율군별 84,036,200 (8호를 두 유형이 나눠 절사하던 자리)
  it("반대 방향 — 전체 누진 90,260,000이 남는다", async () => {
    const r = await file([
      bought(232_000_000, 29_000_000),
      inheritedNbl(212_000_000, 69_000_000, OWN),
      inheritedNbl(102_000_000, 73_000_000, INHERITED, "강원 원주시 1-1"),
    ]);
    expect(money(r)).toEqual(["general", 90_260_000, 90_260_000, 0, 0]);
  });
  it("대조 — 함께 양도에서 지금도 맞던 결과(세율군별 9,535,531)는 그대로다", async () => {
    const r = await file([
      bought(62_568_880, 6_371_026, { acquisitionDate: "2015-06-10", isNonBusinessLand: true }),
      { ...inheritedNbl(38_973_528, 36_333_811, INHERITED), decedentAcquisitionDate: "1986-01-10", acquisitionDate: "2001-08-15" },
    ]);
    expect([r.calculatedTax, r.reductionAmount, r.determinedTax, r.totalTax]).toEqual([9_535_531, 9_535_531, 0, 0]);
  });
});

/** 유형이 둘이면 금액마다 절사 잔액이 생긴다 — 어느 금액에서도 감면 후 비교는 감면 전 큰 쪽을 남겨야 한다. */
it("전액 감면이면 잔액과 무관하게 감면 전 산출세액이 큰 쪽이 남는다", async () => {
  const wrong: [number, number, number, number][] = [];
  for (let k = 0; k < 12; k++) {
    const r = await file([bought(120_000_000 + k * 7_777_777, 80_000_000), inheritedNbl(270_000_000 + k * 3_333_333, 70_000_000, INHERITED)]);
    const larger = Math.max(r.calculatedTaxByGroups, r.calculatedTaxByGeneral);
    if (r.calculatedTax !== larger || r.determinedTax > 2) wrong.push([k, r.calculatedTax, larger, r.determinedTax]);
  }
  expect(wrong).toEqual([]);
});

/**
 * §97의2②3호 「적용하여 계산한 결정세액이 적용하지 않고 계산한 것보다 적은 경우」 — 둘 다 전액 감면(정확히 0원)이면 적은 쪽이 없어
 * 이월과세를 적용한다. 절사 잔액 1원으로 견주면 배제로 뒤집혀 산출 · 감면세액(§133 이력)이 52,704,400원이 된다.
 */
it("둘 다 전액 감면이면 이월과세는 절사 잔액 때문에 배제되지 않는다", async () => {
  const donated = bought(124_297_353, 62_714_637, {
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2024-03-04",
    reductions: [OWN],
    carryover: {
      ...CARRYOVER_DEFAULTS,
      giftRegistryDate: "2024-03-04",
      donorAcquisitionDate: "2005-01-10",
      donorAcquisitionPrice: "39337009",
      giftDateValuation: "62714637",
      donorRelation: "lineal",
    },
  });
  const r = await file([donated, inheritedNbl(236_528_234, 67_186_237, INHERITED)]);
  const detail = r.properties[0].carryoverTaxationDetail;
  expect(detail.adoptedScenario).toBe("A");
  // 두 시나리오 모두 잔액 1원만 남는다 — 「적은 경우」가 아니다
  expect(detail.filingUnitComparison).toEqual({ determinedTaxWithCarryover: 1, determinedTaxWithout: 1 });
  // §103② 같은 날 순서는 잔액을 뺀 총 부담이 같은 후보 중 §133 · 산출세액이 적은 쪽(일반 누진). 종전에는 1원 때문에 51,912,377이었다
  expect([r.comparedTaxApplied, r.calculatedTax, r.reductionAmount]).toEqual(["general", 51_902_419, 51_902_418]);
});

/**
 * 잔액을 빼는 것은 전액 감면인 호뿐이라, 구성이 다른 두 시나리오에서는 한쪽만 1원 줄 수 있다. 결정세액이 56,517원으로 같으면
 * 「적은 경우」가 아니다 — 잔액을 뺀 값만 보면 배제로 뒤집혀 산출세액이 86,982,637원에서 68,516,044원이 된다.
 */
it("결정세액이 같으면 잔액을 뺀 값이 한쪽만 작아도 이월과세를 배제하지 않는다", async () => {
  const gifted = (sale: number, value: number, donorDate: string, donorPrice: number, giftTax: number, extra: J) =>
    bought(sale, value, {
      acquisitionCause: "carryover_gift", acquisitionDate: "2025-09-01", ...extra,
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: "2025-09-01", donorAcquisitionDate: donorDate, donorAcquisitionPrice: String(donorPrice),
        giftDateValuation: String(value), giftTaxAmount: String(giftTax), donorRelation: "lineal",
      },
    });
  const r = await file([
    { ...inheritedNbl(252_379_021, 66_420_651, INHERITED), isNonBusinessLand: false, acquisitionDate: "2025-05-01", transferExpense: "144293" },
    gifted(34_232_711, 24_386_999, "2015-01-10", 24_186_836, 34_833, {
      transferExpense: "919552", reductions: [{ ...INCORP, selfFarmingStandardPriceAtIncorporation: "85204785" }],
    }),
    gifted(211_901_873, 173_711_295, "2005-01-10", 59_258_135, 25_791_014, { addressJibun: "강원 원주시 4-4" }),
  ]);
  const detail = r.properties[2].carryoverTaxationDetail;
  expect(detail.adoptedScenario).toBe("A");
  expect(detail.filingUnitComparison).toEqual({ determinedTaxWithCarryover: 56_517, determinedTaxWithout: 56_517 });
  expect([r.calculatedTax, r.reductionAmount, r.determinedTax]).toEqual([86_982_637, 86_926_120, 56_517]);
});

/** 조특법 §97 단서 임대주택 — 100% 감면이면서 감면세액의 20%가 농어촌특별세다 */
const PROVISO = {
  type: "rental_97_proviso", rentalStartDate: "2000-01-01", registrationDate: "", isTaxRegistered: false, rentIncreaseViolationMode: "",
  rentHistory: [], vacancyPeriods: [], constructionYear: "1999", isNationalHousing: true, provisoCase: "c_10years", hasVacancyOverGrace: false, hasMin5RentalUnits: true,
  isMultiUnitHousing: null, isUnoccupiedAt1986: null, isUnoccupiedAtAcquisition: null, belowMin5UnitsPeriods: [],
};

/**
 * 감면 후 세액이 1호 · 2호 모두 0이면 어느 쪽도 「더 큰 경우」가 아니다 — 총 납부세액이 적은 쪽이다(사용자 결정 2027-01-01).
 * 감면이 클수록 농특세(감면세액 × 20%)가 커지므로 감면 전 작은 쪽이 남는다. 지방소득세도 같은 쪽이라 0원이다.
 */
it("감면 후 동률이면 농특세가 적은 쪽 — 함께 양도(주택 §97 · 자경 · 비사업용 자경)", async () => {
  const r = await file([
    bought(240_000_000, 80_000_000, { assetKind: "housing", addressJibun: "강원 원주시 1-2", acquisitionDate: "1999-03-01", reductions: [PROVISO] }),
    bought(110_000_000, 80_000_000, { addressJibun: "강원 원주시 3-7" }),
    bought(150_000_000, 80_000_000, { addressJibun: "강원 원주시 5-5", isNonBusinessLand: true }),
  ]);
  // 세율군별 43,879,000 < 전체 누진 51,310,000. 감면 43,878,999 + 잔액 1원 → 농특세 5,120,711(동률을 감면 전 큰 쪽으로 두면 5,993,008)
  expect([r.comparedTaxApplied, r.calculatedTax, r.determinedTax, r.localIncomeTax, r.ruralSurtax, r.totalTax]).toEqual(["groups", 43_879_000, 1, 0, 5_120_711, 5_120_712]);
  expect(r.comparedTaxByTotalBurden).toBe(true);
  expect(r.warnings.filter((w: string) => w.includes("총 납부세액(지방소득세 · 농어촌특별세 포함)이 적은 쪽"))).toHaveLength(1);
});

/** 동률이어도 부담까지 같으면(자경은 농특세 비과세) 감면 전 큰 쪽 그대로다 — 고지도 없다. */
it("부담이 같으면 감면 전 큰 쪽", async () => {
  const r = await file([bought(120_000_000, 80_000_000), inheritedNbl(270_000_000, 70_000_000, INHERITED)]);
  expect([r.comparedTaxApplied, r.calculatedTax, r.comparedTaxByTotalBurden]).toEqual(["groups", 57_160_000, undefined]);
  expect(r.warnings.some((w: string) => w.includes("총 납부세액(지방소득세 · 농어촌특별세 포함)"))).toBe(false);
});

/** 자산 하나를 토지 · 건물로 나눈 계산도 같다 — 토지(양도 1년 2개월 전 취득)만 단기 세율이라 1호 · 2호가 갈린다. */
it("감면 후 동률이면 농특세가 적은 쪽 — 토지를 따로 취득한 §97 주택", async () => {
  const r = await file([
    bought(1_000_000_000, 80_000_000, {
      assetKind: "housing", addressJibun: "강원 원주시 1-2", acquisitionDate: "1999-03-01", reductions: [PROVISO],
      hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2025-10-01", landAcquisitionPrice: "40000000", buildingAcquisitionPrice: "40000000",
      standardPriceAtAcq: "50000000", standardPricePerSqmAtAcq: "250000", acquisitionArea: "200", buildingStdPriceAtAcquisition: "30000000",
      standardPriceAtTransfer: "400000000", standardPricePerSqmAtTransfer: "1000000", transferArea: "200", buildingStandardPriceAtTransfer: "200000000",
    }),
  ]);
  // 1호(합산 누진) 291,450,000 < 2호(토지 60% + 건물) 377,360,000 — 농특세 58,290,000 < 75,472,000
  expect([r.calculatedTax, r.determinedTax, r.localIncomeTax, r.ruralSurtax, r.totalTax]).toEqual([291_450_000, 0, 0, 58_290_000, 58_290_000]);
  expect(r.warnings.filter((w: string) => w.includes("총 납부세액(지방소득세 · 농어촌특별세 포함)이 적은 쪽"))).toHaveLength(1);
});

/** 비교에서 빼는 것은 «전액 감면인데 절사로 남은 원»뿐이다 — 부분 감면 · §133 한도에 잘린 세액은 실제로 남는 세액이다. */
/**
 * 지방 중과율이 국세와 갈리는 신고(2027년 §104⑧ 완화)에서는 국세의 1호 · 2호 선택이 지방소득세를 바꾼다 — 동률 부담에 지방소득세를 넣는다.
 * 농특세만 보면 첫 시료는 국세는 큰 쪽에 남고 지방만 갈려 7,531,512원, 둘째 시료는 작은 쪽을 골라 3,621,836원의 지방소득세가 새로 생긴다.
 */
describe.each([
  { label: "큰 쪽 유지", landSale: 273_900_917, house: [548_763_645, 219_505_458, 9_874_525, 23_040_561], calc: 257_519_567, rural: 37_840_214 },
  { label: "작은 쪽이 농특세만 적음", landSale: 402_566_574, house: [410_151_119, 246_090_671, 83_097_679, 83_097_680], calc: 184_394_669, rural: 16_973_928 },
])("지방 중과율이 갈리는 감면 후 동률 — $label", ({ landSale, house: [sale, landStd, landAcq, buildingAcq], calc, rural }) => {
  it("총 납부세액에 지방소득세를 넣어 지방 0원이 남는 쪽을 쓴다", async () => {
    const other = { ...createHouseEntry("h0"), acquisitionOrigin: "general", acquisitionDate: "2013-04-01", officialPrice: "800000000", region: "capital", regionCode: "1168010600" };
    const r = await file(
      [
        bought(sale, landAcq + buildingAcq, {
          assetKind: "housing", addressJibun: "서울특별시 강남구 역삼동 31", regionCode: "1168010600", acquisitionDate: "1999-03-01", reductions: [PROVISO], surchargeReliefHouse: "yes",
          hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-01-01", landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual",
          landTransferPrice: String(landStd), buildingTransferPrice: String(sale - landStd), landAcquisitionPrice: String(landAcq), buildingAcquisitionPrice: String(buildingAcq),
          landStandardPriceAtTransfer: String(landStd), buildingStandardPriceAtTransfer: String(sale - landStd), standardPricePerSqmAtTransfer: "1500000",
        }),
        bought(landSale, 30_000_000, { addressJibun: "제주특별자치도 제주시 9-9", regionCode: "5011010100" }),
      ],
      { transferDate: "2027-06-16", filingDate: "2027-08-31", householdHousingCount: "2", isRegulatedArea: true, houses: [other], filedFrom2027: "yes" },
    );
    expect([r.calculatedTax, r.determinedTax, r.localIncomeTax, r.ruralSurtax]).toEqual([calc, 1, 0, rural]);
    expect(r.comparedTaxByTotalBurden).toBeUndefined();
    // 국세는 큰 쪽 그대로지만 지방은 작은 쪽을 골랐다 — 고지한다.
    expect(r.warnings.filter((w: string) => w.includes("총 납부세액(지방소득세 · 농어촌특별세 포함)이 적은 쪽"))).toHaveLength(1);
  });
});

/** 동률은 신고 전체로 가른다 — 함께 낸 자산 하나가 혼자 전액 감면이어도 그 자산에 「적은 쪽 적용」 고지를 붙이지 않는다. */
it("다건의 자산별 계산은 동률을 가르지 않는다", async () => {
  const house = bought(1_000_000_000, 80_000_000, {
    assetKind: "housing", addressJibun: "강원 원주시 1-2", acquisitionDate: "1999-03-01", reductions: [PROVISO],
    hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2025-10-01", landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual",
    landTransferPrice: "500000000", buildingTransferPrice: "500000000", landAcquisitionPrice: "40000000", buildingAcquisitionPrice: "40000000",
    landStandardPriceAtTransfer: "300000000", buildingStandardPriceAtTransfer: "300000000", standardPricePerSqmAtTransfer: "1000000",
  });
  const r = await file([house, bought(900_000_000, 80_000_000, { reductions: [] })]);
  expect(r.totalTax).toBe(388_334_070);
  expect(r.warnings.filter((w: string) => w.includes("총 납부세액"))).toEqual([]);
  expect(r.properties[0].reductionAmount).toBe(378_860_000);
});

/**
 * 두 파트가 같은 중과 호면 호 버킷이 하나라 다건 계산이 비교 전에 빠져나갔다 — 같은 주택이 단건 28,212,000원 · 다건 44,912,000원이 됐다.
 */
const SPLIT = {
  hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-01-01", landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual",
  landTransferPrice: "400000000", buildingTransferPrice: "100000000", landAcquisitionPrice: "40000000", buildingAcquisitionPrice: "40000000",
  landStandardPriceAtTransfer: "400000000", buildingStandardPriceAtTransfer: "100000000", standardPricePerSqmAtTransfer: "1500000",
};
it.each([
  { label: "호가 하나인 분리 주택은 감면 후 동률을 가른다", extra: SPLIT, acq: 80_000_000, calc: 141_060_000, total: 28_212_000, notices: 1 },
  { label: "파트 없는 중과 주택 1채는 §104⑤ 대상이 아니다", extra: {}, acq: 100_000_000, calc: 212_560_000, total: 42_512_000, notices: 0 },
])("$label — 단건과 다건(1건)이 같다", async ({ extra, acq, calc, total, notices }) => {
  const other = { ...createHouseEntry("h0"), acquisitionOrigin: "general", acquisitionDate: "2013-04-01", officialPrice: "800000000", region: "capital", regionCode: "1168010600" };
  const over = { householdHousingCount: "2", isRegulatedArea: true, houses: [other] };
  const assets = [
    bought(500_000_000, acq, {
      assetKind: "housing", addressJibun: "서울특별시 강남구 역삼동 31", regionCode: "1168010600", acquisitionDate: "1999-03-01", reductions: [PROVISO],
      ...extra,
    }),
  ];
  const single = await file(assets, over);
  const res = await MULTI_POST(new NextRequest("http://localhost/api/calc/transfer/multi", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taxYear: 2026, annualBasicDeductionUsed: 0, properties: [{ propertyId: "p1", propertyLabel: "주택", ...buildPropertyPayload(formOf(assets, over), false) }] }),
  }));
  const multi: J = await res.json();
  expect(res.status, JSON.stringify(multi).slice(0, 500)).toBe(200);
  for (const r of [single, multi.data]) {
    expect([r.calculatedTax, r.totalTax]).toEqual([calc, total]);
    expect((r.warnings ?? []).filter((w: string) => w.includes("총 납부세액"))).toHaveLength(notices);
  }
});

/** 한 주택을 지분 카드 두 장으로 적어도 §104⑤의 「둘 이상의 자산」이 아니다 — 동률 규칙이 중과를 빼 산출세액이 236,682,000원이 됐다. */
it("중과 주택을 지분 카드로 나눠 적어도 한 장과 같다", async () => {
  const other = { ...createHouseEntry("h0"), acquisitionOrigin: "general", acquisitionDate: "2013-04-01", officialPrice: "800000000", region: "capital", regionCode: "1168010600" };
  const over = { householdHousingCount: "2", isRegulatedArea: true, houses: [other] };
  const house = (extra: J) =>
    bought(1_629_000_000, 977_400_000, { assetKind: "housing", addressJibun: "서울특별시 강남구 역삼동 31", regionCode: "1168010600", acquisitionDate: "1999-03-01", reductions: [PROVISO], ...extra });
  const share = (n: string, sale: string) => house({ ownershipNumerator: n, ownershipDenominator: "100", actualSalePrice: sale });
  const whole = await file([house({})], over);
  const shares = await file([share("60", "977400000"), share("40", "651600000")], { ...over, assetSplitMode: "fractional", contractTotalPrice: "1629000000" });
  for (const r of [whole, shares]) expect([r.calculatedTax, r.totalTax]).toEqual([366_502_000, 73_300_400]);
});

/** 국세에 낼 세액이 남는 동률(같은 기준선)에서는 지방을 가르지 않는다 — 국세의 감면액을 지방의 다른 쪽에서 빼 지방소득세가 0원이 됐다. */
it("국세 결정세액이 남으면 지방소득세는 그 10%다", async () => {
  const r = await file([
    bought(7_626_201, 4_315_060, { reductions: [] }),
    bought(34_394_433, 24_717_153, { reductions: [], addressJibun: "강원 원주시 4-4" }),
    inheritedNbl(3_679_965, 1_132_335, INHERITED),
  ]);
  expect([r.determinedTax, r.localIncomeTax]).toEqual([457_858, 45_785]);
});

describe("truncatedFullCoverageWon", () => {
  const won = (numerators: number[], raws: number[], capped: number[] = raws) =>
    truncatedFullCoverageWon({
      rawByType: new Map(raws.map((v, i) => [`t${i}`, v])),
      cappedByType: new Map(capped.map((v, i) => [`t${i}`, v])),
      numeratorOf: (type) => numerators[Number(type.slice(1))],
      clauseByType: new Map(),
      calculatedTax: 100,
      taxBase: 3,
    });
  // 산출 100 · 과세표준 3 · 유형 셋이 1씩 — 33 + 33 + 33 = 99
  it("전부 채우면 남은 원을 센다", () => expect(won([1, 1, 1], [33, 33, 33])).toBe(1));
  it("일부만 감면이면 세지 않는다", () => expect(won([1, 1], [33, 33])).toBe(0));
  it("§133 한도에 잘린 유형이 끼면 세지 않는다", () => {
    expect(won([1, 1, 1], [33, 33, 33], [33, 33, 20])).toBe(0);
    expect(won([1, 1, 1], [33, 33, 33], [20, 33, 33])).toBe(0);
  });
});
