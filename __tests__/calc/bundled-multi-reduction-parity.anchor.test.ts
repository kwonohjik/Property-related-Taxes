/**
 * anchor: 같은 날 양도(§103②) 기본공제 순서 후보가 총 부담 · 결정세액으로 갈리지 않을 때 산출 · 감면세액이 화면마다 달랐고,
 * 원 미만 절사 잔액 1~2원이 그 순서를 골랐다. 합산 신고서의 자산별 감면세액 합이 합계 열과 달랐다.
 * 계획서: docs/02-design/features/transfer-bundled-multi-reduction-parity.plan.md
 * 화면 ⑧ → ④ → route(⑫⑭) → 엔진. 2026-12-30 양도 · 2015-01-01 취득 자경농지 · 2015-03-01 상속 비사업용 농지.
 */
import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { beatsTieScore, tieScoreOf } from "@/lib/tax-engine/transfer-tax-aggregate-tie-score";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100" };
const OWN = { type: "self_farming", farmingYears: "10" };
const INHERITED = { type: "self_farming", farmingYears: "3", decedentFarmingYears: "10", heirContinuedFarming1Year: true };
const INCORP = {
  type: "self_farming", farmingYears: "10", useSelfFarmingIncorporation: true, selfFarmingIncorporationDate: "2025-01-10", selfFarmingIncorporationZone: "residential",
  selfFarmingStandardPriceAtIncorporation: "100000000", selfFarmingStandardPriceAtAcquisition: "50000000", selfFarmingStandardPriceAtTransfer: "100000000",
};
const bought = (sale: number, acq: number, extra: J = {}) => ({
  ...LAND, acquisitionDate: "2015-01-01", fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale), reductions: [OWN], ...extra,
});
const inheritedNbl = (sale: number, value: number, reduction: J, extra: J = {}) => ({
  ...LAND, addressJibun: "강원 원주시 9-9", acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", isNonBusinessLand: true,
  acquisitionDate: "2015-03-01", publishedValueAtInheritance: String(value), fixedAcquisitionPrice: "", actualSalePrice: String(sale), reductions: [reduction], ...extra,
});

const formOf = (assets: J[]) =>
  ({
    ...createDefaultTransferFormData(), transferDate: "2026-12-30", filingDate: "2027-02-28",
    isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  }) as unknown as TransferFormData;

const post = (handler: typeof POST, url: string, body: unknown) =>
  handler(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

async function together(assets: J[]) {
  const f = formOf(assets);
  expect([0, 1, 2, 3, 4, 5, 6].flatMap((s) => collectStepIssues(s, f).map((i) => i.message))).toEqual([]);
  const res = await post(POST, "/api/calc/transfer", buildTransferTaxRequestBody(f));
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return { form: f, r: (json.data.aggregated ?? json.data.result ?? json.data) as J };
}
/** 같은 자산들을 「다건」 화면에 한 건씩 넣는다 — propertyId는 넣은 순서(p1, p2, …)다. */
async function multi(assets: J[]) {
  const res = await post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", {
    taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
    properties: assets.map((a, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `자산${i + 1}`, ...buildPropertyPayload(formOf([a]), false) })),
  });
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data as J;
}
const money = (r: J) => [r.calculatedTax, r.reductionAmount, r.determinedTax];

/** 두 화면 × 두 입력 순서 */
async function allPaths(a: J, b: J) {
  return [(await together([a, b])).r, (await together([b, a])).r, await multi([a, b]), await multi([b, a])].map(money);
}

describe("함께 양도 = 다건 — 총 부담이 같으면 §133 이력이 적은 순서", () => {
  it.each([
    { label: "자경 + 상속", a: bought(120_000_000, 80_000_000), b: inheritedNbl(270_000_000, 70_000_000, INHERITED), expected: 57_160_000 },
    { label: "자경 + 상속(소액)", a: bought(47_659_232, 9_759_485), b: inheritedNbl(162_558_428, 129_072_060, INHERITED), expected: 7_819_111 },
  ])("$label — 산출 · 감면 $expected", async ({ a, b, expected }) => {
    expect(await allPaths(a, b)).toEqual(Array(4).fill([expected, expected, 0]));
  });
});

describe("원 미만 절사 잔액은 순서를 고르지 않는다", () => {
  // 종전에는 잔액 0인 후보(산출 19,163,217 · 89,547,600 · 15,186,134)가 1원 때문에 이겼다
  it.each([
    { label: "R1", a: inheritedNbl(256_931_647, 179_488_298, INHERITED), b: bought(57_252_488, 5_797_435), expected: [18_874_264, 18_874_263, 1] },
    { label: "R2", a: bought(244_505_420, 112_588_043), b: inheritedNbl(261_738_947, 21_917_481, INHERITED), expected: [89_293_393, 89_293_392, 1] },
    { label: "R3", a: bought(141_105_900, 88_244_974), b: bought(131_596_476, 70_589_260, { addressJibun: "강원 원주시 5-5", isNonBusinessLand: true, reductions: [INCORP] }), expected: [14_956_116, 14_956_115, 1] },
  ])("$label — 두 화면 · 두 입력 순서 모두 같다", async ({ a, b, expected }) => {
    expect(await allPaths(a, b)).toEqual(Array(4).fill(expected));
  });
  it("대조 — 산출세액이 같으면 실제로 덜 내는 쪽(결정 0)이 남는다", async () => {
    const a = bought(62_568_880, 6_371_026, { acquisitionDate: "2015-06-10", isNonBusinessLand: true });
    const b = { ...inheritedNbl(38_973_528, 36_333_811, INHERITED), decedentAcquisitionDate: "1986-01-10", acquisitionDate: "2001-08-15" };
    expect(money((await together([a, b])).r)).toEqual([9_535_531, 9_535_531, 0]);
  });
});

/** 화면 입력으로는 두 기준이 갈리는 시료를 만들지 못해 술어로 고정한다. */
it("총 부담이 같으면 산출세액이 커도 §133 5년 한도를 덜 쓰는 후보", () => {
  const score = (calculatedTax: number, farming: number) =>
    tieScoreOf({
      totalTax: 0, determinedTax: 0, calculatedTax,
      reductionBreakdown: [{ type: "self_farming", cappedAggregateReduction: farming }, { type: "rental_97_main", cappedAggregateReduction: calculatedTax - farming }],
    }, 2026);
  const lessLimit = score(53_000_000, 3_000_000);
  const smallerTax = score(50_000_000, 10_000_000);
  expect([beatsTieScore(lessLimit, smallerTax), beatsTieScore(smallerTax, lessLimit)]).toEqual([true, false]);
});

/**
 * 금액이 같아도 **누구에게 배분했는가**가 두 화면에서 달랐다 — ① §103② 동률 순서(다건만 propertyId 사전순)
 * ② 원 미만 잔액이 붙는 자산(함께 양도 id `primary`가 사전순 마지막).
 */
describe("자산별 · 유형별 배분도 두 화면이 같다 — 같은 순서로 넣으면", () => {
  const plain = (sale: number, acq: number, extra: J = {}) => bought(sale, acq, { reductions: [], ...extra });
  const expro = (sale: number, acq: number, selfCultivated: boolean) =>
    bought(sale, acq, {
      transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02",
      reductions: [{ type: "public_expropriation", expropriationCash: String(sale), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02", expropriationSelfCultivated: selfCultivated }],
    });
  /** 일반건물 — 토지 · 건물 카드 두 장(`land#<자산 id>` · `building#<자산 id>`)으로 펼친다. */
  const building = (sale: number, acq: number) => ({
    ...expro(sale, acq, false), assetKind: "general_building", gbBuildingAcquisitionCause: "purchase", addressJibun: "서울특별시 종로구 청운동 1-1", regionCode: "",
    acquisitionDate: "2009-03-01", useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", gbLandArea: "100", gbBuildingArea: "200",
    gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "900,000,000", gbAcqLandPricePerSqm: "1,500,000",
    gbAcqBuildingValue: "50,000,000", gbZoneType: "general_residential",
  });
  const attribution = (r: J) => ({
    total: [r.calculatedTax, r.reductionAmount, r.determinedTax, r.ruralSurtax, r.totalTax],
    assets: r.properties.map((p: J) => [
      p.allocatedBasicDeduction, p.lossOffsetFromSameGroup, p.lossOffsetFromOtherGroup, p.taxBaseShare, p.refCalculatedTax, p.reductionAggregated, p.refDeterminedTax,
    ]),
    types: r.reductionBreakdown.map((b: J) => [b.type, b.cappedAggregateReduction]),
    groups: r.groupTaxes.map((g: J) => [g.groupTaxBase, g.groupCalculatedTax]),
  });

  /** 배우자·직계 이월과세 토지 + 인수 채무 — 채무분이 `…__purchased` 카드로 갈라져 목록 끝에 붙는다. */
  const debtGift = {
    ...LAND, addressJibun: "강원 원주시 1-1", acquisitionCause: "carryover_gift", acquisitionDate: "2023-06-01", actualSalePrice: "1000000000", reductions: [],
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2000-06-01", donorAcquisitionPrice: "100000000", giftDateValuation: "800000000",
      giftTaxAmount: "0", donorRelation: "lineal", donorSameHousehold: "no", giftDebtAssumed: true, giftAssumedDebt: "400000000",
    },
  };

  it.each([
    { label: "이월과세 채무분 + 같은 소득 토지 + 차손 — 매입분 카드는 부모 자리", assets: [debtGift, plain(500_000_000, 400_000_000, { acquisitionDate: "2023-06-01" }), plain(200_000_000, 230_000_014)] },
    { label: "감면 없는 토지 2건(2억 · 9억)", assets: [plain(200_000_000, 150_000_000), plain(900_000_000, 300_000_000)] },
    { label: "자경 2건 — 감면 배분 잔액", assets: [bought(150_000_000, 80_000_000), bought(130_000_000, 80_000_000)] },
    { label: "§77 직접 경작 + 미경작 — 잔액이 농특세를 가른다", assets: [expro(150_000_000, 31_015_845, true), expro(333_333_333, 63_000_001, false)] },
    { label: "차손 통산 잔액", assets: [plain(200_000_000, 100_000_000), plain(200_000_000, 100_000_000), plain(100_000_000, 150_000_001)] },
    { label: "토지 + 일반건물 — 카드 id가 자산 순서를 바꾸지 않는다", assets: [expro(453_223_934, 374_773_877, true), building(602_755_272, 328_265_472)] },
    { label: "같은 금액 3건", assets: [bought(150_000_000, 80_000_000), bought(150_000_000, 80_000_000), bought(150_000_000, 80_000_000)] },
  ])("$label", async ({ assets }) => {
    for (const order of [assets, [...assets].reverse()]) {
      expect(attribution(await multi(order))).toEqual(attribution((await together(order)).r));
    }
  });

  it("같은 날 5건 이상 — 한계세율 순 후보를 함께 봐 다건도 함께 양도와 같은 총 납부세액을 낸다", async () => {
    const of = (sale: number, acq: number, acquisitionDate: string, isNonBusinessLand = false) => plain(sale, acq, { acquisitionDate, isNonBusinessLand });
    const assets = [
      of(308_936_094, 308_332_440, "2015-01-01"), of(158_328_776, 156_378_697, "2022-02-02", true), of(151_194_511, 149_926_347, "2026-03-01"),
      of(341_675_720, 340_874_612, "2022-02-02"), of(137_639_692, 135_637_207, "2022-02-02"), of(204_226_290, 202_978_487, "2026-03-01", true),
    ];
    const m = await multi(assets);
    expect(m.totalTax).toBe(525_847); // 수정 전 다건 1,038,347
    expect(attribution(m)).toEqual(attribution((await together(assets)).r));
  });

  it("일반건물 1건 — 카드별 감면 잔액의 자리가 단건 계산기와 같다", async () => {
    const one = {
      ...building(1_924_832_690, 238_291_220), gbTransferLandPricePerSqm: "1,361,163", gbTransferBuildingValue: "944,177,048",
      gbAcqLandPricePerSqm: "1,902,752", gbAcqBuildingValue: "114,669,232",
    };
    const cards = (r: J) => Object.fromEntries(r.properties.map((p: J) => [p.propertyId.split("#")[0], p.reductionAggregated]));
    const single = (await together([one])).r;
    expect(cards(single)).toEqual({ land: 3_874_290, building: 65_755_043 });
    expect(cards(await multi([one]))).toEqual(cards(single));
  });

  it("일반건물 1건 — 세액이 같으면 단건 계산기처럼 소득이 큰 카드가 기본공제를 받는다", async () => {
    const one = {
      ...building(895_664_954, 298_554_984), transferCause: "general", expropriationNoticeDate: "", reductions: [], gbTransferLandPricePerSqm: "2,142,617",
      gbTransferBuildingValue: "280,421,053", gbAcqLandPricePerSqm: "1,061,798", gbAcqBuildingValue: "161,381,684",
    };
    const cards = (r: J) => Object.fromEntries(r.properties.map((p: J) => [p.propertyId.split("#")[0], p.allocatedBasicDeduction]));
    const single = (await together([one])).r;
    expect(cards(single)).toEqual({ land: 0, building: 2_500_000 });
    expect(cards(await multi([one]))).toEqual(cards(single));
  });

  it("세액이 같으면 두 화면 모두 한계세율이 높은 자산이 기본공제를 받는다", async () => {
    const assets = [plain(200_000_000, 150_000_000), plain(900_000_000, 300_000_000)];
    for (const r of [(await together(assets)).r, await multi(assets)]) {
      expect(r.properties.map((p: J) => p.allocatedBasicDeduction)).toEqual([0, 2_500_000]);
    }
  });
});

describe("합산 신고서 — 자산별 감면세액의 합 = 합계", () => {
  const columnsOf = (r: J, form: TransferFormData, label: string) => {
    const rows = buildAggregateRows(aggregateToFilingResult(r), { properties: r.properties, aggregated: r, ownershipMap: new Map(), landNatureMap: new Map() }, form);
    return rows.find((x) => x.label === label)!.values as unknown as Record<string, number>;
  };
  it("산출세액(참고)은 자산 단독 누진이라 감면 칸이 그보다 클 수 있다 — 결정 0", async () => {
    const { r, form } = await together([bought(150_000_000, 80_000_000), bought(130_000_000, 80_000_000, { addressJibun: "강원 원주시 5-5" })]);
    const row = (label: string) => Object.entries(columnsOf(r, form, label)).filter(([k]) => k !== "total").map(([, v]) => v);
    // 원 미만 잔액 1원은 배분 가중치가 큰 자산(첫 자산)이 받는다 — 목록 위치로 정하지 않는다(종전 9,592,916 · 6,852,084)
    expect([row("산출세액"), row("감면세액"), row("결정세액")]).toEqual([[6_744_000, 4_590_000], [9_592_917, 6_852_083], [0, 0]]);
  });
  const second = (sale: number, acq: number, extra: J = {}) => bought(sale, acq, { addressJibun: "강원 원주시 5-5", ...extra });
  it.each([
    { label: "자경 2건 전액 감면", assets: [bought(150_000_000, 80_000_000), second(130_000_000, 80_000_000)] },
    { label: "자경 + 감면 없는 토지", assets: [bought(150_000_000, 80_000_000), second(300_000_000, 80_000_000, { reductions: [] })] },
    { label: "§133 한도", assets: [bought(800_000_000, 80_000_000), second(600_000_000, 80_000_000), bought(100_000_000, 80_000_000, { addressJibun: "강원 원주시 6-6" })] },
  ])("$label — 함께 양도 · 다건", async ({ assets }) => {
    const bundled = await together(assets);
    for (const r of [bundled.r, await multi(assets)]) {
      const { total, ...columns } = columnsOf(r, bundled.form, "감면세액");
      expect(total).toBe(r.reductionAmount);
      expect(Object.values(columns).reduce((s, v) => s + (v ?? 0), 0)).toBe(total);
    }
  });
});
