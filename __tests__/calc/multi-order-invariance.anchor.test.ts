/**
 * anchor: 「다건」 화면에서 목록 순서만 바꾸면 총 납부세액이 달라졌다 — 실측 원인 5가지.
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md
 * 화면 ④(buildPropertyPayload) → route(⑫⑭) → 엔진. propertyId는 자산에 고정하고 목록 순서만 바꾼다.
 * 2026-12-30 양도(원인 4는 2026-07-01, 원인 5의 2건은 2024-12-20).
 */
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { mergeAmendment2027Notices, RETRO_SHORT_TERM_UNSETTLED, type Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";
import { C, D, houseForm } from "./_helpers/sr1225-e2-forms";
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
/** `date` — 그 자산의 양도일(없으면 신고의 공통 양도일) */
type Entry = { asset: J; form?: J; date?: string };

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100" };
const OWN = { type: "self_farming", farmingYears: "10" };
const INCORP = {
  type: "self_farming", farmingYears: "10", useSelfFarmingIncorporation: true, selfFarmingIncorporationDate: "2025-01-10", selfFarmingIncorporationZone: "residential",
  selfFarmingStandardPriceAtIncorporation: "100000000", selfFarmingStandardPriceAtAcquisition: "50000000", selfFarmingStandardPriceAtTransfer: "100000000",
};
/** 무신고 일반(20%) + 납부지연 3개월 */
const LATE = { enablePenalty: true, filingType: "none", penaltyReason: "normal", filingDate: "2027-08-31", paymentDeadline: "2027-05-31", actualPaymentDate: "2027-08-31" };

const bought = (acquisitionDate: string, sale: number, acq: number, extra: J = {}): J => ({
  ...LAND, acquisitionDate, actualSalePrice: String(sale), fixedAcquisitionPrice: String(acq), reductions: [], ...extra,
});
const expro = (sale: number, acq: number, selfCultivated: boolean, extra: J = {}): J =>
  bought("2015-01-01", sale, acq, {
    transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02",
    reductions: [{ type: "public_expropriation", expropriationCash: String(sale), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02", expropriationSelfCultivated: selfCultivated }],
    ...extra,
  });

const formOf = (assets: J[], transferDate: string, extra: J = {}) =>
  ({
    ...createDefaultTransferFormData(), transferDate, filingDate: "2027-02-28",
    isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
    ...extra,
  }) as unknown as TransferFormData;

async function multi(entries: Entry[], order: number[], transferDate = "2026-12-30") {
  const res = await MULTI_POST(new NextRequest("http://localhost/api/calc/transfer/multi", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      taxYear: Number(transferDate.slice(0, 4)), annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
      properties: order.map((i) => ({ propertyId: `p${i + 1}`, propertyLabel: `자산${i + 1}`, ...buildPropertyPayload(formOf([entries[i].asset], entries[i].date ?? transferDate, entries[i].form), false) })),
    }),
  }));
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data as J;
}

// 같은 날 순서 = 공제는 세액이 가장 많이 줄어드는 건부터(재일46014-1685), 감면 한도는 가산세가 가장 적은 순서(재산세과-355). 같으면 자산 내용 순
describe("원인 1 — 가산세 기준(예정신고 세액)의 같은 날 순서는 목록 위치를 타지 않는다", () => {
  it("자경 2건 중 1건만 무신고 — 가산세 자산이 기본공제 · 감면 한도를 먼저 쓴다", async () => {
    const own = bought("2015-01-01", 1_000_000_000, 400_000_000, { reductions: [OWN] });
    const entries = [{ asset: own, form: LATE }, { asset: own }];
    for (const order of [[0, 1], [1, 0]]) {
      const r = await multi(entries, order);
      expect([r.totalTax, r.determinedTax]).toEqual([293_606_867, 256_130_000]);
    }
  });
  it("둘 다 가산세 — 순서와 무관하다", async () => {
    const entries = [
      { asset: bought("2015-01-01", 500_000_000, 200_000_000), form: LATE },
      { asset: bought("2015-01-01", 300_000_000, 200_000_000), form: LATE },
    ];
    for (const order of [[0, 1], [1, 0]]) expect((await multi(entries, order)).totalTax).toBe(123_591_148);
  });
});

describe("원인 1 — 같은 날 9건 이상에도 목록 위치가 결과를 정하지 않는다", () => {
  const penalty = (filingType: string, penaltyReason: string, filingDate: string, actualPaymentDate: string): J =>
    ({ enablePenalty: true, filingType, penaltyReason, filingDate, paymentDeadline: "2027-05-31", actualPaymentDate });
  const FRAUD = penalty("none", "fraudulent", "2027-11-30", "2027-11-30");
  const heir = (sale: number, inheritedValue: number): J => ({
    ...LAND, addressJibun: "강원 원주시 9-9", acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", isNonBusinessLand: true,
    acquisitionDate: "2015-03-01", publishedValueAtInheritance: String(inheritedValue), fixedAcquisitionPrice: "", actualSalePrice: String(sale),
    reductions: [{ type: "self_farming", farmingYears: "3", decedentFarmingYears: "10", heirContinuedFarming1Year: true }],
  });
  const heirLate = { asset: heir(444_831_645, 380_257_899), form: LATE };
  // 같은 자산 · 같은 신고 칸이되 가산세를 켜지 않은 것
  const heirOnTime = { asset: heirLate.asset, form: { ...LATE, enablePenalty: false } };
  const ownLoss = { asset: bought("2015-01-01", 383_785_509, 766_307_441, { reductions: [OWN] }) };
  const entries: Entry[] = [
    heirLate,
    heirLate,
    ownLoss,
    heirOnTime,
    { asset: expro(305_575_594, 231_196_296, false), form: penalty("correct", "normal", "2027-05-31", "2027-09-30") },
    ownLoss,
    heirOnTime,
    { asset: heir(643_385_497, 267_664_591), form: LATE },
    { asset: heir(444_831_645, 380_257_899), form: FRAUD },
    { asset: expro(1_071_286_723, 358_579_951, true), form: FRAUD },
  ];

  it("10건 — 세 가지 목록 순서가 같은 세액(수정 전 168,320,761 · 168,320,762)", async () => {
    const orders = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0], [2, 5, 7, 1, 6, 4, 3, 0, 9, 8]];
    const totals = [];
    for (const order of orders) totals.push((await multi(entries, order)).totalTax);
    // 감면 한도 순서까지 전수 탐색한 최소(종전 171,766,122는 한도를 공제와 같은 순서로 썼다)
    expect(totals).toEqual([168_515_495, 168_515_495, 168_515_495]);
  }, 60_000);

  it("20건 — 예정신고 세액 합계 몇천 원 때문에 가산세가 큰 한도 순서를 고르지 않는다", async () => {
    const many: Entry[] = Array.from({ length: 20 }, (_, i) => {
      const own = expro(900_000_000 + i * 7_001_000, 300_000_000 + i * 3_001, true);
      const asset = i < 7 ? { ...own, reductions: [own.reductions[0], OWN] } : expro(700_000_000 + i * 5_003_000, 200_000_000 + i * 2_003, i % 2 === 0);
      return { asset, form: { ...LATE, penaltyReason: i % 3 ? "normal" : "fraudulent" } };
    });
    const ids = many.map((_, i) => i);
    // 세액 합계를 먼저 견주면 4,846,884,484
    for (const order of [ids, [...ids].reverse()]) expect((await multi(many, order)).totalTax).toBe(4_834_054_688);
  }, 60_000);
});

describe("원인 2 — 동순위 후보가 24개를 넘어도 목록 위치가 결과를 정하지 않는다", () => {
  const entries = [
    bought("2026-03-01", 337_808_256, 336_583_046),
    bought("2025-06-15", 78_891_641, 77_864_063, { isNonBusinessLand: true }),
    bought("2026-03-01", 338_967_779, 338_957_638),
    expro(66_997_677, 64_840_318, false),
    bought("2015-01-01", 42_634_313, 28_568_329, { isNonBusinessLand: true, reductions: [INCORP] }),
    bought("2015-01-01", 302_437_132, 278_187_033, { isNonBusinessLand: true, reductions: [INCORP] }),
    bought("2015-01-01", 135_859_764, 127_120_300),
    bought("2025-06-15", 319_239_128, 318_865_954, { isNonBusinessLand: true }),
  ].map((asset) => ({ asset }));

  it("8건 — 네 가지 목록 순서가 같은 세액(수정 전 1,085,107 · 1,087,530)", async () => {
    const orders = [[3, 4, 6, 2, 1, 5, 0, 7], [0, 1, 2, 3, 4, 5, 6, 7], [7, 6, 5, 4, 3, 2, 1, 0], [5, 0, 7, 2, 4, 1, 6, 3]];
    const totals = [];
    for (const order of orders) totals.push((await multi(entries, order)).totalTax);
    expect(new Set(totals).size).toBe(1);
    expect(totals[0]).toBeLessThanOrEqual(1_085_107);
  });
});

describe("원인 3 — §104⑤ 감면 후 비교를 절사 1원이 뒤집지 않는다", () => {
  it("§77 수용 3건 — 여섯 목록 순서가 같은 세액(수정 전 592,005 · 592,170 — 조각 순서를 정해 감면 절사도 1원 준다)", async () => {
    const entries = [
      expro(321_094_581, 305_531_771, false),
      expro(201_335_585, 200_737_693, true),
      expro(25_921_963, 25_750_458, false, { isNonBusinessLand: true }),
    ].map((asset) => ({ asset }));
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      expect((await multi(entries, order)).totalTax).toBe(592_004);
    }
  });
});

describe("원인 4 — 원 미만 잔액의 자리는 자산 내용이 정한다", () => {
  it("일반건물 + 직접 경작 토지 — 잔액이 농특세를 늘리지 않는 쪽", async () => {
    const building = {
      ...expro(1_749_450_693, 110_781_294, false), assetKind: "general_building", gbBuildingAcquisitionCause: "purchase", addressJibun: "서울특별시 종로구 청운동 1-1", regionCode: "",
      acquisitionDate: "2009-03-01", useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", gbLandArea: "100", gbBuildingArea: "200",
      gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "900,000,000", gbAcqLandPricePerSqm: "1,500,000",
      gbAcqBuildingValue: "50,000,000", gbZoneType: "general_residential",
    };
    const land = expro(46_031_870, 12_408_799, true, { acquisitionDate: "2018-05-05" });
    const entries = [{ asset: building }, { asset: land }];
    for (const order of [[0, 1], [1, 0]]) expect((await multi(entries, order, "2026-07-01")).totalTax).toBe(445_328_556);
  });
});

describe("원인 5 — 신고 세액이 같은 감면 선택(§127⑦)은 가산세가 적은 조합이다", () => {
  const dual = (sale: number, noticeDate = "2025-01-02"): J => {
    const a = expro(sale, 150_000_000, true, { expropriationNoticeDate: noticeDate });
    return { ...a, reductions: [{ ...a.reductions[0], expropriationApprovalDate: noticeDate }, OWN] };
  };

  it("3건 — 여섯 목록 순서가 같은 세액(감면 조합 전수의 최솟값)", async () => {
    const entries = [
      { asset: dual(900_000_000) },
      { asset: dual(800_000_000), form: LATE },
      { asset: expro(12_000_000_000, 500_000_000, true) },
    ];
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      expect((await multi(entries, order)).totalTax).toBe(4_592_078_106);
    }
  });

  it("2024년 2건 — 두 목록 순서가 같은 세액(수정 전 401,556,891 · 417,533,431)", async () => {
    const late = { ...LATE, paymentDeadline: "2025-05-31", filingDate: "2025-08-31", actualPaymentDate: "2025-08-31" };
    const entries = [{ asset: dual(900_000_000, "2023-01-02") }, { asset: dual(800_000_000, "2023-01-02"), form: late }];
    for (const order of [[0, 1], [1, 0]]) expect((await multi(entries, order, "2024-12-20")).totalTax).toBe(401_556_891);
  });

  it("20건(같은 세액 조합이 많아 일부만 비교) — 순서와 무관하고 비교가 모자라면 알린다", async () => {
    const entries = Array.from({ length: 20 }, (_, i) => ({ asset: dual(900_000_000 - i * 23_000_000), form: i % 4 === 0 ? LATE : undefined }));
    const ids = entries.map((_, i) => i);
    for (const order of [ids, [...ids].reverse()]) {
      const r = await multi(entries, order);
      expect([r.totalTax, r.penaltyTax]).toEqual([3_813_333_913, 103_324_504]);
      expect(r.warnings.filter((w: string) => w.includes("가산세를 모두 비교하지 못했습니다"))).toHaveLength(1);
    }
  }, 60_000);
});

const ORDERS3 = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const dualOf = (sale: number, acq: number, extra: J = {}): J => {
  const a = expro(sale, acq, true, extra);
  return { ...a, reductions: [a.reductions[0], OWN] };
};
const ownOf = (sale: number, acq: number) => bought("2015-01-01", sale, acq, { reductions: [OWN] });
const NBL = { isNonBusinessLand: true };
const partialPenaltyNotices = (r: J) => r.warnings.filter((w: string) => w.includes("가산세를 모두 비교하지 못했습니다")).length;

describe("가산세 입력은 감면 선택의 세액(가산세 제외)을 바꾸지 않는다 — 조합 128개 초과 탐색", () => {
  const penalty = (penaltyReason: string, actualPaymentDate: string): J => ({ ...LATE, penaltyReason, actualPaymentDate });
  const entries: Entry[] = [
    { asset: dualOf(376_000_000, 244_378_566) },
    { asset: dualOf(22_001_000, 6_272_500) },
    { asset: dualOf(129_002_000, 96_272_375, NBL), form: penalty("normal", "2028-08-31") },
    { asset: ownOf(103_003_000, 47_655_120) },
    { asset: dualOf(309_004_000, 249_461_499) },
    { asset: dualOf(310_005_000, 183_569_667), form: penalty("fraudulent", "2027-08-31") },
    { asset: ownOf(239_006_000, 211_360_382) },
    { asset: expro(66_007_000, 26_973_044, true) },
    { asset: expro(330_008_000, 107_287_556, false) },
    { asset: dualOf(345_009_000, 148_343_588) },
    { asset: dualOf(248_010_000, 58_655_093) },
    { asset: dualOf(411_011_000, 339_463_132) },
  ];

  it("12건 — 가산세를 켜도 끈 신고와 같은 총액(6번 = 자경 · 가산세 0)", async () => {
    const ids = entries.map((_, i) => i);
    const off = await multi(entries.map((e) => ({ asset: e.asset })), ids);
    expect(off.totalTax).toBe(233_862_545);
    for (const order of [ids, [...ids].reverse()]) {
      const r = await multi(entries, order);
      expect([r.totalTax, r.penaltyTax]).toEqual([233_862_545, 0]);
    }
  });
});

describe("가산세 비교 상한 — 가산세 물건의 감면 배정이 다른 조합을 빠뜨리지 않는다", () => {
  const T = "2026-06-01";
  const carried = (): J => ({
    ...dualOf(900_000_000, 500_000_000), acquisitionCause: "carryover_gift", acquisitionDate: "2025-09-01",
    carryover: { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2025-09-01", donorAcquisitionDate: "2015-01-01", donorAcquisitionPrice: "500000000", useEstimatedAcquisition: false, giftTaxAmount: "0", donorCapitalExpenditure: "", giftDateValuation: "630000000", donorRelation: "spouse", donorSameHousehold: "no" },
  });
  const entries: Entry[] = [
    { asset: dualOf(12_000_000_000, 100_000_000), form: { ...LATE, filingType: "under", priorPaidTax: "10000000", originalFiledTax: "10000000" }, date: T },
    { asset: dualOf(12_000_000_000, 100_000_000), form: { ...LATE, unpaidTaxMode: "manual", unpaidTax: "0" }, date: T },
    { asset: carried(), date: T },
    { asset: carried(), date: T },
    { asset: dualOf(12_000_000_000, 150_000_000, NBL), date: T },
    { asset: bought("2026-03-01", 900_000_000, 100_000_000, NBL), form: { ...LATE, penaltyReason: "fraudulent" }, date: T },
    { asset: dualOf(12_000_000_000, 150_000_000, NBL), date: T },
  ];

  it("7건 — 동률 조합을 전부 계산한 값과 같다", async () => {
    for (const order of [[0, 1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1, 0]]) expect((await multi(entries, order)).totalTax).toBe(22_213_155_822);
  }, 60_000);
});

describe("가산세 비교를 다 못 했다는 고지는 더 적어질 수 있을 때만", () => {
  it("동률 조합이 많아도 가산세가 0이면 알리지 않는다", async () => {
    const entries = Array.from({ length: 6 }, (_, i) => ({ asset: dualOf(20_000_000 + i * 1000, 19_700_000), form: LATE }));
    const r = await multi(entries, [0, 1, 2, 3, 4, 5]);
    expect([r.penaltyTax, partialPenaltyNotices(r)]).toEqual([0, 0]);
  });

  it("가산세 자산에 감면이 없고 다른 자산보다 먼저 양도했으면 알리지 않는다", async () => {
    const entries: Entry[] = [
      ...Array.from({ length: 19 }, (_, i) => ({ asset: dualOf(900_000_000 - i * 23_000_000, 150_000_000) })),
      { asset: bought("2015-01-01", 500_000_000, 200_000_000), form: LATE, date: "2026-03-02" },
    ];
    const r = await multi(entries, entries.map((_, i) => i));
    expect([r.totalTax, r.penaltyTax, partialPenaltyNotices(r)]).toEqual([3_711_839_130, 14_982_927, 0]);
  }, 60_000);

  const overlap19 = Array.from({ length: 19 }, (_, i) => ({ asset: dualOf(900_000_000 - i * 23_000_000, 150_000_000) }));

  it.each([
    ["같은 날", "2026-12-30", 3_709_032_844, 12_432_955],
    ["더 늦게", "2026-12-31", 3_705_613_962, 12_022_008],
  ])("가산세 자산에 감면이 하나도 없으면 %s 양도해도 알리지 않는다", async (_label, date, total, penalty) => {
    const entries: Entry[] = [...overlap19, { asset: bought("2015-01-01", 500_000_000, 200_000_000), form: LATE, date }];
    const r = await multi(entries, entries.map((_, i) => i));
    expect([r.totalTax, r.penaltyTax, partialPenaltyNotices(r)]).toEqual([total, penalty, 0]);
  }, 60_000);

  it("가산세 자산에 감면이 하나라도 있으면 다른 자산의 배정이 감면한도(§133)로 닿을 수 있어 알린다", async () => {
    const entries: Entry[] = [...overlap19, { asset: ownOf(500_000_000, 200_000_000), form: LATE, date: "2026-12-31" }];
    const r = await multi(entries, entries.map((_, i) => i));
    expect([r.penaltyTax > 0, partialPenaltyNotices(r)]).toEqual([true, 1]);
  }, 60_000);
});

describe("직접 입력한 미납세액만 다른 두 자산 — 감면 귀속이 목록 순서를 타지 않는다", () => {
  const manual = (unpaidTax: string): J => ({ ...LATE, unpaidTaxMode: "manual", unpaidTax });
  const entries: Entry[] = [
    { asset: dualOf(900_000_000, 150_000_000), form: manual("0") },
    { asset: dualOf(900_000_000, 150_000_000), form: manual("5000000") },
    { asset: expro(12_000_000_000, 500_000_000, true) },
  ];

  it("자산별 감면 유형과 가산세 합계가 같다", async () => {
    const seen = [];
    for (const order of [[0, 1, 2], [1, 0, 2]]) {
      const r = await multi(entries, order);
      const byId = Object.fromEntries(r.properties.map((p: J) => [p.propertyId, [p.reductionType, p.reductionAmount]]));
      seen.push([r.totalTax, r.penaltyTax, byId.p1, byId.p2]);
    }
    expect(seen[1]).toEqual(seen[0]);
  });
});

describe("§97의2②3호 이월과세 — 판정이 끝나기 전에 끊기지 않고 목록 순서를 타지 않는다", () => {
  const gifted = (sale: number, valuation: number, donorPrice: number, giftTax: number, giftDate: string, extra: J = {}): J => ({
    asset: {
      ...bought(giftDate, sale, 0, extra), acquisitionCause: "carryover_gift", fixedAcquisitionPrice: "",
      carryover: { ...CARRYOVER_DEFAULTS, giftRegistryDate: giftDate, donorAcquisitionDate: "2015-01-01", donorAcquisitionPrice: String(donorPrice), useEstimatedAcquisition: false, giftTaxAmount: String(giftTax), donorCapitalExpenditure: "", giftDateValuation: String(valuation), donorRelation: "spouse", donorSameHousehold: "no" },
    },
  });

  it.each([
    ["2027-07-01", [gifted(1_050_000_000, 819_000_000, 720_720_000, 0, "2025-09-01"), gifted(126_000_000, 56_700_000, 27_216_000, 0, "2026-02-01", NBL), gifted(152_000_000, 71_440_000, 35_720_000, 3_572_000, "2026-09-01", NBL)], 175_065_000],
    ["2026-07-01", [gifted(820_000_000, 638_000_000, 560_000_000, 0, "2024-09-01"), gifted(84_000_000, 37_800_000, 18_000_000, 0, "2025-02-01", NBL), gifted(111_000_000, 52_200_000, 27_000_000, 2_610_000, "2025-09-01", NBL)], 131_373_000],
  ] as const)("%s 3건 — 여섯 목록 순서 모두 적용 배제 3건", async (date, entries, total) => {
    for (const order of ORDERS3) expect((await multi([...entries] as Entry[], order, date)).totalTax).toBe(total);
  });

  // 자산마다의 2항 비교를 모두 만족하는 배정이 둘인 신고 — 어느 쪽인지는 자산 내용 순이 정한다(§97의2②3호 해석 사항 · 계획서).
  it.each([
    [[gifted(255_000_000, 145_283_218, 102_003_241, 0, "2024-09-01", NBL), gifted(438_000_000, 179_217_184, 150_821_203, 0, "2025-02-01", NBL), gifted(310_000_000, 135_579_782, 123_238_095, 0, "2025-09-01")], 254_857_433],
    [[gifted(915_000_000, 440_224_130, 296_245_185, 22_011_206, "2024-09-01"), gifted(313_000_000, 206_917_373, 133_755_350, 0, "2025-09-01", NBL), gifted(638_000_000, 294_739_323, 254_560_015, 0, "2025-02-01", NBL)], 426_131_197],
  ] as const)("고정점이 둘인 신고 %# — 여섯 목록 순서가 같은 배정", async (entries, total) => {
    for (const order of ORDERS3) expect((await multi([...entries] as Entry[], order, "2026-07-01")).totalTax).toBe(total);
  });
});

describe("표시 — 목록 순서를 타지 않는다", () => {
  it("단기세율이 이긴 주택과 완화 세율을 쓴 주택 — 두 사실과 확인 필요 문장이 모두 남는다", async () => {
    const house = (acq: string) => houseForm(acq, "2026-11-30", [C(), D()], { filedFrom2027: "yes" }, { surchargeReliefHouse: "yes" });
    const forms = { s: house("2025-05-30"), l: house("2015-05-30") };
    const seen: string[] = [];
    for (const order of [["s", "l"], ["l", "s"]] as const) {
      const res = await MULTI_POST(new NextRequest("http://localhost/api/calc/transfer/multi", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
          properties: order.map((id) => ({ propertyId: id, propertyLabel: `주택 ${id}`, ...buildPropertyPayload(forms[id], false) })) }),
      }));
      const json: J = await res.json();
      expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
      seen.push(json.data.lawChangeNotices.find((n: J) => n.id === "surcharge_relief_applied").text);
    }
    expect(seen[1]).toBe(seen[0]);
    const [longPart, shortPart] = seen[0].split("주택 s: ");
    expect(longPart).toMatch(/^주택 l: .*이 가산율로 계산했습니다\./);
    expect(shortPart).toContain("단기세율을 적용했습니다");
    expect(shortPart).toContain(RETRO_SHORT_TERM_UNSETTLED);
  });

  it("같은 항목의 다른 문구는 길이로 버리지 않는다 — 어느 순서든 같은 글", () => {
    const n = (id: Amendment2027Notice["id"], text: string): Amendment2027Notice => ({ id, label: id, text, legalBasis: `근거 ${text}` });
    const [a, b, c] = ["가 사유로 250만원.", "나 사유로 250만원. 확인이 필요합니다.", "다 사유."].map((t) => n("basic_deduction", t));
    const merged = [[a, b, c], [c, b, a], [b, a, c], [a, c, b]].map((list) => mergeAmendment2027Notices(list.map((x) => [x]))![0]);
    for (const m of merged) expect([m.text, m.legalBasis]).toEqual([`${a.text} ${b.text} ${c.text}`, `${a.legalBasis} · ${b.legalBasis} · ${c.legalBasis}`]);
    const [x, y] = [n("purchased_rental_apartment", "종전 특례로 계산합니다."), n("purchased_rental_apartment", "새 특례를 반영하지 않습니다. 확인이 필요합니다.")];
    for (const list of [[x, y], [y, x]]) expect(mergeAmendment2027Notices(list.map((v) => [v]))![0].text).toContain(x.text);
  });

  it("참고 산출세액의 원 미만 끝자리", async () => {
    const entries = [{ asset: bought("2015-01-01", 1_317_000_000, 100_000_000) }, { asset: bought("2026-01-01", 151_777_000, 100_000_000) }];
    const seen = [];
    for (const order of [[0, 1], [1, 0]]) {
      const r = await multi(entries, order, "2027-07-01");
      seen.push(Object.fromEntries(r.properties.map((p: J) => [p.propertyId, [p.refCalculatedTax, p.refDeterminedTax]])));
    }
    expect(seen[1]).toEqual(seen[0]);
  });
});
