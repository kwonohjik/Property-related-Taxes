/**
 * 배우자등 이월과세 × 수용 — 화면 경로(폼 → ⑧ → ④ → route) anchor.
 *
 * ① 「소득세법」 §97의2②1호 — 사업인정고시일부터 소급하여 2년 이전에 증여받은 자산이 협의매수·수용되면 이월과세를 적용하지 않는다(날짜로 자동 판정).
 * ② 「조세특례제한법」 §77⑨ — 이월과세를 **적용하는** 계산의 취득일은 증여자 취득일이다. §77의2에는 의제가 없고 §77의3③은 상속만이라 실제 취득일
 *    (증여 등기접수일)이다. §97의2②3호 비교(A·B)와 최종 계산이 같은 날짜를 쓴다.
 *
 * 두 규정이 만나는 곳: 증여가 고시일 2년 이전이면 ①로 이월과세가 배제되고 §77은 증여 등기접수일로 성립한다. 2년 안이면 이월과세를 적용하고
 * §77은 증여자 취득일로 성립한다(미적용 계산에는 §77이 없다).
 *
 * 기대값은 손계산이다: 세율 38%·−19,940,000 / 40%·−25,940,000 / 42%·−35,940,000 · 기본공제 250만 · 지방소득세 10% · 감면세액의 20% 농어촌특별세.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (original) => {
  const actual = await original<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: string[], d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import {
  CARRYOVER_EXPROPRIATION_LEGACY_NOTICE,
  CARRYOVER_EXPROPRIATION_UNDETERMINED_NOTICE,
} from "@/lib/tax-engine/carryover-expropriation-exclusion";
import { cAsset, cForm } from "../calc/_helpers/split-carryover-c-form";
import { aAsset } from "../calc/_helpers/split-carryover-a-form";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const cash = (won: number, notice: string) => ({ type: "public_expropriation", expropriationCash: String(won), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: notice });
const landComp = (won: number) => ({ type: "replacement_land_comp", rlCashComp: "0", rlLandComp: String(won) });
const greenbelt = (designation: string, trigger: string) => ({ type: "gb_designated_land", gbBranch: "in_zone", gbPurchaseRoute: "negotiated", gbDesignationDate: designation, gbTriggerDate: trigger, gbReleasedDate: "", gbFreeEconZone: false, gbResided: true });
const taken = (notice: string) => ({ transferCause: "public_expropriation", expropriationNoticeDate: notice });

function form(transferDate: string, assets: J[], over: J = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate, isOneHousehold: false, householdHousingCount: "0", householdNoPresaleRightsConfirmed: true,
    householdNoOtherHousesConfirmed: true, bundledSaleMode: "actual", totalTransferExpense: "0",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), residenceInputMode: "direct", addressJibun: `제주시 ${i + 1}-1`, regionCode: "5011010100", ...a })),
  } as unknown as TransferFormData;
}
const land = (sale: number, o: J): J => ({ assetKind: "land", landNature: "standalone", actualSalePrice: String(sale), acquisitionArea: "420", transferArea: "420", areaScenario: "same", ...o });
const gift = (relation: string, date: string, donorDate: string, donorPrice: number, valuation: number, giftTax = 0, over: J = {}): J => ({
  acquisitionCause: "carryover_gift", acquisitionDate: date,
  carryover: { ...CARRYOVER_DEFAULTS, donorRelation: relation, donorSameHousehold: "no", giftRegistryDate: date, donorAcquisitionDate: donorDate, donorAcquisitionPrice: String(donorPrice), giftDateValuation: String(valuation), giftTaxAmount: String(giftTax), ...over },
});

async function post(handler: J, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
/** ⑧ 오류가 없어야 한다 — 단건(또는 함께 양도)과 다건(한 건)의 결과. */
async function both(f: TransferFormData): Promise<{ s: J; m: J }> {
  expect([0, 1, 2, 3].flatMap((step) => collectStepIssues(step, f).map((i) => i.message))).toEqual([]);
  const s = await post(SINGLE, buildTransferTaxRequestBody(f));
  const m = await post(MULTI, {
    taxYear: Number(f.transferDate.slice(0, 4)), annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
    properties: [{ ...(buildPropertyPayload(f) as J), propertyId: "p1", propertyLabel: "양도 1번" }],
  });
  return { s: s.result ?? s.aggregated, m };
}
const carryoverOf = (r: J) => r.carryoverTaxationDetail ?? r.properties.map((p: J) => p.carryoverTaxationDetail).find(Boolean);
const mentions = (r: J, text: string) => (r.warnings ?? []).filter((w: string) => w.includes(text)).length;

beforeEach(() => vi.clearAllMocks());

describe.each(["lineal", "spouse"])("이월과세를 적용한 토지의 감면 취득일 — %s", (relation) => {
  // 12억 − 증여자 3억(2012-05-01) = 9억 × 70% − 250만 = 627,500,000 → 227,610,000 / 미적용: 12억 − 7억 = 5억 × 94% − 250만 → 161,060,000
  const G = gift(relation, "2024-03-15", "2012-05-01", 300_000_000, 700_000_000);
  const NOTICE = "2025-02-01";

  it("§77 — 증여자 취득일로 성립한다: 감면 34,141,500 · 총 219,643,650 (비교용 A와 최종 계산이 같다)", async () => {
    const { s, m } = await both(form("2027-09-10", [land(1_200_000_000, { ...G, ...taken(NOTICE), reductions: [cash(1_200_000_000, NOTICE)] })]));
    expect(carryoverOf(s)).toMatchObject({ adoptedScenario: "A", scenarioA: { determinedTax: 193_468_500 }, scenarioB: { determinedTax: 161_060_000 } });
    expect(s).toMatchObject({ reductionAmount: 34_141_500, determinedTax: 193_468_500, totalTax: 219_643_650 });
    expect(m.totalTax).toBe(219_643_650);
  });

  it.each([
    ["§77의2 대토보상", { ...taken(NOTICE), reductions: [landComp(1_200_000_000)] }],
    ["§77의3 개발제한구역(지정 2015-01-01 — 증여자만 지정 전 취득)", { reductions: [greenbelt("2015-01-01", "2027-08-01")] }],
  ])("%s — 증여 등기접수일로 판정해 비교용 A에도 감면이 없다: 단건 = 다건 = 250,371,000", async (_n, o) => {
    const { s, m } = await both(form("2027-09-10", [land(1_200_000_000, { ...G, ...o })]));
    expect(carryoverOf(s)).toMatchObject({ adoptedScenario: "A", scenarioA: { determinedTax: 227_610_000 } });
    expect(s).toMatchObject({ reductionAmount: 0, totalTax: 250_371_000 });
    expect(m.totalTax).toBe(250_371_000);
  });

  it("함께 양도 둘째 자산도 §77이 성립한다 — 소득 740만 + 6.3억, 감면 34,340,606 · 총 222,883,254", async () => {
    const first = land(100_000_000, { acquisitionCause: "purchase", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: "90000000" });
    const f = form("2027-09-10", [first, land(1_200_000_000, { ...G, ...taken(NOTICE), reductions: [cash(1_200_000_000, NOTICE)] })]);
    const r = (await post(SINGLE, buildTransferTaxRequestBody(f))).aggregated;
    expect(r).toMatchObject({ calculatedTax: 230_718_000, reductionAmount: 34_340_606, totalTax: 222_883_254 });
  });

  it.each(["2015-01-01", "2024-01-01"])("주택 26.1억 × §77의3(지정일 %s) — 단건도 다건처럼 A: 결정세액 119,622,206", async (designation) => {
    // A: (26.1 − 11.97)억 × 14.1/26.1 × (1 − 40% − 12%) − 250만 / B: (26.1 − 17.72)억 × 14.1/26.1 × (1 − 12% − 12%) − 250만 → 110,684,643
    const house = { assetKind: "housing", actualSalePrice: "2610000000", residencePeriodMonthsAsset: "40", ...gift(relation, "2024-03-02", "2012-02-01", 1_197_000_000, 1_772_000_000), reductions: [greenbelt(designation, "2027-08-15")] };
    const { s, m } = await both(form("2027-10-16", [house], { isOneHousehold: true, householdHousingCount: "1" }));
    expect(carryoverOf(s)).toMatchObject({ adoptedScenario: "A", scenarioA: { determinedTax: 119_622_206 }, scenarioB: { determinedTax: 110_684_643 } });
    expect(carryoverOf(m).adoptedScenario).toBe("A");
    expect([s.determinedTax, s.totalTax, m.determinedTax, m.totalTax]).toEqual([119_622_206, 131_584_426, 119_622_206, 131_584_426]);
  });
});

describe("§97의2②1호 — 고시일과 증여 등기접수일로 자동 판정", () => {
  // 8.8억 · 증여자 2001-04-02 1.5억 · 증여세 4천만 · 평가 6.5억. A: 6.9억 × 70% − 250만 → 166,260,000
  const T = "2027-03-15";
  const parcel = (date: string, o: J, declared = false) =>
    land(880_000_000, { ...gift("lineal", date, "2001-04-02", 150_000_000, 650_000_000, 40_000_000, { exclusionDeclared: { ...CARRYOVER_DEFAULTS.exclusionDeclared, expropriationWithin2Years: declared } }), ...o });
  const expropriated = (notice: string) => ({ ...taken(notice), reductions: [cash(880_000_000, notice)] });

  it("고시일 2년 이전 증여 → 선택 없이 배제: 총 57,434,870 · §77은 증여 등기접수일로 성립", async () => {
    const { s, m } = await both(form(T, [parcel("2023-02-01", expropriated("2025-08-01"))]));
    expect(carryoverOf(s)).toMatchObject({ isEligible: false, exclusionReason: "expropriation", expropriationExclusionSource: "auto" });
    expect(s).toMatchObject({ calculatedTax: 59_518_000, reductionAmount: 8_927_700, totalTax: 57_434_870 });
    expect(m.totalTax).toBe(57_434_870);
  });

  it("고시일 2년 안 증여 → 옛 선택값이 있어도 배제하지 않고, §77은 증여자 취득일로 성립: 166,260,000 × 85% → 총 160,440,900", async () => {
    const { s, m } = await both(form(T, [parcel("2024-05-01", expropriated("2025-08-01"), true)]));
    expect(carryoverOf(s)).toMatchObject({ isEligible: true, adoptedScenario: "A", scenarioA: { determinedTax: 141_321_000 }, scenarioB: { determinedTax: 66_510_000 } });
    expect(s).toMatchObject({ reductionAmount: 24_939_000, totalTax: 160_440_900 });
    expect(m.totalTax).toBe(160_440_900);
  });

  it("고시일 2년 안 증여 · 감면 신청 없음 → 총 182,886,000", async () => {
    const { s, m } = await both(form(T, [parcel("2024-05-01", { ...taken("2025-08-01"), reductions: [] }, true)]));
    expect([s.totalTax, m.totalTax]).toEqual([182_886_000, 182_886_000]);
  });

  it.each([
    ["2023-07-31", "expropriation", 59_121_690],
    ["2023-08-01", "expropriation", 59_121_690],
    ["2023-08-02", undefined, 160_440_900],
  ])("고시 2025-08-01의 2년 되는 날 경계 — 증여 %s", async (date, reason, total) => {
    const { s, m } = await both(form(T, [parcel(date, expropriated("2025-08-01"))]));
    expect(carryoverOf(s).exclusionReason).toBe(reason);
    // 어느 쪽이든 §77은 성립한다 — 배제면 증여 등기접수일, 적용이면 증여자 취득일.
    expect(s.publicExpropriationDetail.isEligible).toBe(true);
    expect([s.totalTax, m.totalTax]).toEqual([total, total]);
  });

  it("수용이 아니면 옛 선택값을 읽지 않는다 — 매매 182,886,000", async () => {
    const { s, m } = await both(form(T, [parcel("2023-02-01", {}, true)]));
    expect(carryoverOf(s)).toMatchObject({ isEligible: true, adoptedScenario: "A" });
    expect([s.totalTax, m.totalTax]).toEqual([182_886_000, 182_886_000]);
    expect(mentions(s, "② 1호")).toBe(0);
  });

  it("고시일이 비면 배제하지 않고 확인 필요 — 182,886,000 / 옛 선택값이 있으면 그 값으로 배제하고 확인 필요 — 65,469,800", async () => {
    const blank = await both(form(T, [parcel("2023-02-01", { ...taken(""), reductions: [] })]));
    expect([blank.s.totalTax, blank.m.totalTax]).toEqual([182_886_000, 182_886_000]);
    for (const r of [blank.s, blank.m]) expect(mentions(r, CARRYOVER_EXPROPRIATION_UNDETERMINED_NOTICE)).toBe(1);

    const legacy = await both(form(T, [parcel("2023-02-01", { ...taken(""), reductions: [] }, true)]));
    expect(carryoverOf(legacy.s)).toMatchObject({ exclusionReason: "expropriation", expropriationExclusionSource: "legacy_declaration" });
    expect([legacy.s.totalTax, legacy.m.totalTax]).toEqual([65_469_800, 65_469_800]);
    for (const r of [legacy.s, legacy.m]) expect(mentions(r, CARRYOVER_EXPROPRIATION_LEGACY_NOTICE)).toBe(1);
  });

  it("고시 전 양도 — 고시일(2027-06-01)부터 소급해 배제하고 확인 필요를 싣는다: 총 100,100,000", async () => {
    // ②1호에는 §77①의 고시 전 양도 괄호가 없다.
    const { s, m } = await both(form(T, [parcel("2025-04-01", expropriated("2027-06-01"))]));
    expect(carryoverOf(s)).toMatchObject({ exclusionReason: "expropriation", expropriationExclusionSource: "auto" });
    expect(s.publicExpropriationDetail.isEligible).toBe(false); // §77①은 양도일부터 소급 — 2025-03-15 이전 취득이 아니다
    expect(mentions(s, "고시 전 양도를 다룬 해석례는 확인하지 못했습니다")).toBe(1);
    // 8.8억 − 6.5억 = 2.3억, 보유 2년 미만 40%: 227,500,000 × 40% = 91,000,000
    expect([s.totalTax, m.totalTax]).toEqual([100_100_000, 100_100_000]);
  });

  it("지분 분할 — 둘째 지분은 첫 카드의 양도원인·고시일로 판정한다: 두 지분 합 57,434,870", async () => {
    const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
    const f = form(T, [
      parcel("2023-02-01", { ...half, ...taken("2025-08-01"), reductions: [cash(440_000_000, "2025-08-01")] }),
      parcel("2023-02-01", { ...half, reductions: [cash(440_000_000, "")] }),
    ], { assetSplitMode: "fractional", contractTotalPrice: "880000000" });
    const r = (await post(SINGLE, buildTransferTaxRequestBody(f))).aggregated;
    expect(r.properties.map((p: J) => p.carryoverTaxationDetail.exclusionReason)).toEqual(["expropriation", "expropriation"]);
    expect(r.totalTax).toBe(57_434_870);
  });
});

describe("토지·건물 파트 이월과세 · 일반건물", () => {
  const DATE = { transferDate: "2027-06-30", filingDate: "2027-08-31" } as Partial<TransferFormData>;
  const NOTICE = "2024-06-01"; // 소급 2년 = 2022-06-01, 증여 2023-03-01은 2년 안

  it("통째 이월과세 × §77 — 두 파트 모두 증여자 취득일로 성립하고, 토지만 배제된 뒤에는 건물분만 감면한다", async () => {
    // 둘 다 적용: 288,375,600 × 85% = 245,119,260 < 토지만 미적용: 277,371,600 − 18,141,927(건물분 325,280,000 × 15%) = 259,229,673 → 토지는 ②3호로 미적용
    const { s, m } = await both(cForm(DATE, cAsset({ ...taken(NOTICE), reductions: [cash(1_200_000_000, NOTICE)] })));
    expect(s.splitDetail.land.carryover).toMatchObject({ judgment: "excluded", exclusionReason: "tax_comparison", comparison: { determinedTaxWithCarryover: 245_119_260, determinedTaxWithout: 259_229_673 } });
    expect(s.splitDetail.building.carryover.judgment).toBe("applied");
    expect(s).toMatchObject({ reductionAmount: 18_141_927, determinedTax: 259_229_673, totalTax: 288_781_025 });
    expect([m.reductionAmount, m.totalTax]).toEqual([18_141_927, 288_781_025]);
  });

  it("통째 이월과세 × §77의2 · §77의3(지정 2010-01-01) — 증여 등기접수일이라 감면이 없고 감면을 고르지 않은 것과 같다: 317,213,160", async () => {
    const none = await both(cForm(DATE, cAsset({ ...taken(NOTICE), reductions: [] })));
    const comp = await both(cForm(DATE, cAsset({ ...taken(NOTICE), reductions: [landComp(1_200_000_000)] })));
    const belt = await both(cForm(DATE, cAsset({ reductions: [greenbelt("2010-01-01", "2027-06-01")] })));
    expect([none, comp, belt].flatMap(({ s, m }) => [s.totalTax, m.totalTax])).toEqual(Array(6).fill(317_213_160));
  });

  it("토지만 이월과세 × §77의2 — 본인이 산 건물분만 감면하고 단건 = 다건: 402,110,726", async () => {
    const { s, m } = await both(cForm(DATE, aAsset("purchase", { ...taken(NOTICE), reductions: [landComp(1_200_000_000)] })));
    // 건물 1억 × 88% × 40% = 35,200,000 → 384,110,000 × 35,200,000 ÷ 과세표준
    expect([s.reductionAmount, s.totalTax, m.reductionAmount, m.totalTax]).toEqual([22_678_081, 402_110_726, 22_678_081, 402_110_726]);
  });

  it("토지만 이월과세 × §77 — 증여자 취득일로 토지만 요건을 채우면 기본공제는 감면이 없는 건물에서 먼저 뺀다(소득세법 §103②): 400,170,000", async () => {
    // 건물 2026-03-01 매수 → 1년 이상 2년 미만 주택 60%. 토지 7억 − 1억 − 2천만 = 5.8억 × 60% = 348,000,000 · 건물 (1억 − 250만) × 60% = 58,500,000
    // 감면 5.8억 × 15% × 60% = 52,200,000 → 결정세액 354,300,000 + 35,430,000 + 10,440,000. 토지에서 빼면 감면이 51,975,000이 된다.
    const asset = aAsset("purchase", { ...taken(NOTICE), acquisitionDate: "2026-03-01", reductions: [cash(1_200_000_000, NOTICE)] });
    const { s, m } = await both(cForm(DATE, asset));
    expect(s.splitDetail.land.carryover.judgment).toBe("applied");
    expect([s.reductionAmount, s.totalTax, m.reductionAmount, m.totalTax]).toEqual([52_200_000, 400_170_000, 52_200_000, 400_170_000]);
  });

  it("파트 이월과세도 고시일로 배제한다(두 파트 같은 판정) · 고시일이 비면 고지는 한 번", async () => {
    const ex = await both(cForm(DATE, cAsset({ ...taken("2025-06-01"), reductions: [cash(1_200_000_000, "2025-06-01")] })));
    for (const k of ["land", "building"]) expect(ex.s.splitDetail[k].carryover).toMatchObject({ judgment: "excluded", exclusionReason: "expropriation" });
    expect([ex.s.totalTax, ex.m.totalTax]).toEqual([76_356_590, 76_356_590]);
    const blank = await both(cForm(DATE, cAsset({ ...taken(""), reductions: [] })));
    expect(mentions(blank.s, CARRYOVER_EXPROPRIATION_UNDETERMINED_NOTICE)).toBe(1);
  });

  // 토지·건물 각 5억 양도 · 증여자 2009-03-01 각 1억 · 평가 각 3억. 적용: 8억 × 70% − 250만 → 198,210,000 / 미적용: 4억 × 92% − 250만 → 120,260,000
  const part = { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-03-01", donorRelation: "lineal", donorAcquisitionDate: "2009-03-01", donorAcquisitionPrice: "100000000", giftDateValuation: "300000000", giftTaxAmount: "0" };
  const building = (o: J) => ({
    assetKind: "general_building", acquisitionCause: "carryover_gift", gbBuildingAcquisitionCause: "carryover_gift", acquisitionDate: "2023-03-01", landAcquisitionDate: "2023-03-01",
    useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", actualSalePrice: "1000000000", carryover: part, buildingCarryover: part,
    gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000", gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", gbZoneType: "general_residential", ...o,
  });

  it("일반건물 카드 — §77 감면 29,731,500(191,272,650) · §77의2 감면 없음(218,031,000) · 고시일 2년 이전 증여면 배제(116,050,900)", async () => {
    const cases: [string, J[], number, number][] = [
      [NOTICE, [cash(1_000_000_000, NOTICE)], 29_731_500, 191_272_650],
      [NOTICE, [landComp(1_000_000_000)], 0, 218_031_000],
      ["2025-06-01", [cash(1_000_000_000, "2025-06-01")], 18_039_000, 116_050_900],
    ];
    for (const [notice, reductions, reduction, total] of cases) {
      const { s, m } = await both(form("2027-06-30", [building({ ...taken(notice), reductions })]));
      expect([s.reductionAmount, s.totalTax, m.totalTax]).toEqual([reduction, total, total]);
    }
  });

  it("일반건물 지분 분할 — 고시일 칸이 없는 둘째 지분도 첫 카드 고시일로 배제한다", async () => {
    const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
    const f = form("2027-06-30", [building({ ...half, ...taken("2025-06-01"), reductions: [cash(1_000_000_000, "2025-06-01")] }), building({ ...half, reductions: [cash(1_000_000_000, "")] })], { assetSplitMode: "fractional", contractTotalPrice: "1000000000" });
    const r = (await post(SINGLE, buildTransferTaxRequestBody(f))).aggregated;
    expect(r.properties.map((p: J) => p.carryoverTaxationDetail.exclusionReason)).toEqual(Array(4).fill("expropriation"));
    expect(r.totalTax).toBe(116_050_900);
  });
});
