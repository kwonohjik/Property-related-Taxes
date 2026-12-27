/**
 * anchor: 배우자등 이월과세 × 수용 감면(조특법 §77)을 신고 전체로 모으는 계산 — 화면 경로(폼 → ⑧ → ④ → route).
 *
 * 취득 시기 요건은 자산마다 정해지고(이월과세를 적용하면 증여자 취득일 — §77⑨, 「소득세법」 §97의2②1호로 배제되면 증여 등기접수일), 감면세액은
 * 신고 전체 산출세액으로 모아 §133 한도를 한 번 적용한다. 단건 · 다건 한 건 · 함께 양도가 같아야 한다.
 *
 * 기대값은 손계산이다: 45% − 65,940,000 · 기본공제 250만 · 현금보상 15% · 지방소득세 10% · 감면세액의 20% 농어촌특별세.
 */
import { describe, expect, it, vi } from "vitest";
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
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const FARM = { type: "self_farming", farmingYears: "15", decedentFarmingYears: "0" };
const E77 = (cash: number, bond: number, notice: string) => ({ type: "public_expropriation", expropriationCash: String(cash), expropriationBond: String(bond), expropriationBondHoldingYears: "none", expropriationApprovalDate: notice });
const taken = (notice: string) => ({ transferCause: "public_expropriation", expropriationNoticeDate: notice });
const land = (sale: number, o: J): J => ({
  assetKind: "land", landNature: "standalone", actualSalePrice: String(sale), acquisitionArea: "420", transferArea: "420", areaScenario: "same", regionCode: "5011010100", ...o,
});
/** 직계존비속 이월과세 토지 — 증여자 2012-05-01 취득 · 증여세 0 · 전액 현금보상 */
const giftLand = (sale: number, gifted: string, valuation: number, notice = "2025-02-01", farm = false): J => land(sale, {
  acquisitionCause: "carryover_gift", acquisitionDate: gifted, ...taken(notice), reductions: [...(farm ? [FARM] : []), E77(sale, 0, notice)],
  carryover: { ...CARRYOVER_DEFAULTS, donorRelation: "lineal", donorSameHousehold: "no", giftRegistryDate: gifted, donorAcquisitionDate: "2012-05-01", donorAcquisitionPrice: "300000000", giftDateValuation: String(valuation), giftTaxAmount: "0" },
});
/** 차익이 없는 토지 — 함께 양도로 신고하게만 한다 */
const NO_GAIN = land(50_000_000, { acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "50000000" });

function form(assets: J[], over: J = {}): TransferFormData {
  const f = {
    ...createDefaultTransferFormData(), transferDate: "2027-09-10", isOneHousehold: false, householdHousingCount: "0", householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true,
    bundledSaleMode: "actual", totalTransferExpense: "0", contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), residenceInputMode: "direct", addressJibun: `제주시 ${i + 1}-1`, ...a })),
  } as unknown as TransferFormData;
  expect([0, 1, 2, 3].flatMap((step) => collectStepIssues(step, f).map((i) => i.message))).toEqual([]);
  return f;
}
async function post(handler: J, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
const single = async (f: TransferFormData): Promise<J> => {
  const d = await post(SINGLE, buildTransferTaxRequestBody(f));
  return d.result ?? d.aggregated;
};
const multi = (fs: TransferFormData[]): Promise<J> =>
  post(MULTI, {
    taxYear: 2027, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: fs[0].priorReductionUsage ?? [],
    properties: fs.map((f, i) => ({ ...(buildPropertyPayload(f) as J), propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번` })),
  });
/** 단건 · 다건 한 건 · 차익 없는 토지와 함께 양도 */
const three = async (asset: J, over: J = {}): Promise<J[]> => [await single(form([asset], over)), await multi([form([asset], over)]), await single(form([asset, NO_GAIN], over))];
const carryoverOf = (r: J) => r.carryoverTaxationDetail ?? r.properties[0].carryoverTaxationDetail;
const amounts = (r: J) => [r.calculatedTax, r.reductionAmount, r.determinedTax, r.totalTax];
const remainderNotices = (r: J) => (r.lawChangeNotices ?? []).filter((n: J) => n.id === "farming_limit_remainder").length;

describe("이월과세를 적용한 수용 토지 두 건을 같은 해에 양도", () => {
  const pairs = async (a: J, b: J) => [
    await multi([form([a]), form([b])]),
    await multi([form([a], { transferDate: "2027-06-10" }), form([b])]),
    await single(form([a, b])),
  ];

  it("감면 합산액이 §133 한도 2억원을 넘으면 신고 전체에서 한 번 깎는다 — 감면 200,000,000 · 총 1,617,328,500", async () => {
    // (30억 − 3억) × 70% × 2건 − 250만 = 3,777,500,000 → 1,633,935,000 × 15% = 245,090,250
    const a = giftLand(3_000_000_000, "2024-03-15", 2_000_000_000);
    for (const r of await pairs(a, a)) {
      expect(r.properties.map((p: J) => p.carryoverTaxationDetail.adoptedScenario)).toEqual(["A", "A"]);
      expect(r.reductionBreakdown.map((b: J) => [b.type, b.rawAggregateReduction, b.cappedAggregateReduction])).toEqual([["public_expropriation", 245_090_250, 200_000_000]]);
      expect(amounts(r)).toEqual([1_633_935_000, 200_000_000, 1_433_935_000, 1_617_328_500]);
      // 비교에 쓴 «적용한» 세액이 최종 결정세액이다 — 비교와 최종 계산이 같은 취득일과 같은 한도를 쓴다
      expect(r.properties.map((p: J) => p.carryoverTaxationDetail.filingUnitComparison.determinedTaxWithCarryover)).toEqual([1_433_935_000, 1_433_935_000]);
    }
  });

  it("한도 안 — 두 토지 모두 증여자 취득일로 성립한다: 감면 74,990,250 · 총 482,437,275", async () => {
    // (12억 − 3억) × 70% × 2건 − 250만 = 1,257,500,000 → 499,935,000 × 15%
    const a = giftLand(1_200_000_000, "2024-03-15", 700_000_000);
    for (const r of await pairs(a, a)) expect(amounts(r)).toEqual([499_935_000, 74_990_250, 424_944_750, 482_437_275]);
  });

  it("한 토지는 §97의2②1호로 배제 · 한 토지는 적용 — 둘 다 §77이 성립한다: 감면 63,515,250 · 총 408,614,775", async () => {
    // 배제: (12억 − 7억) × 92%(증여부터 4년) = 460,000,000 · 적용: 630,000,000 → 1,087,500,000 → 423,435,000 × 15%
    for (const r of await pairs(giftLand(1_200_000_000, "2023-01-15", 700_000_000), giftLand(1_200_000_000, "2024-03-15", 700_000_000))) {
      expect(r.properties.map((p: J) => p.carryoverTaxationDetail.exclusionReason)).toEqual(["expropriation", undefined]);
      expect(amounts(r)).toEqual([423_435_000, 63_515_250, 359_919_750, 408_614_775]);
    }
  });
});

describe("신고 형태가 달라도 같은 세액", () => {
  it("단건 = 다건 한 건 = 함께 양도 — 이월과세 적용 × §133 5년 한도(2026년에 2억원을 감면받아 남은 1억원) — 총 771,778,500", async () => {
    // 1,890,000,000 − 250만 = 1,887,500,000 → 783,435,000 × 15% = 117,515,250 → 1억원
    const prior = { priorReductionUsage: [{ year: 2026, type: "public_expropriation", amount: 200_000_000 }] };
    for (const r of await three(giftLand(3_000_000_000, "2024-03-15", 2_000_000_000), prior)) {
      expect(carryoverOf(r).adoptedScenario).toBe("A");
      expect(amounts(r)).toEqual([783_435_000, 100_000_000, 683_435_000, 771_778_500]);
    }
  });

  it("단건 = 다건 한 건 — 토지만 배우자 이월과세인 장기거주 1주택 — 토지를 증여자 취득일에 산 것과 같다: 감면 6,037,632 · 총 30,419,530", async () => {
    // 토지 과세소득 161,200,000(고시일 2년 이전 취득) · 건물 1,040,000 → 과세표준 137,240,000 → 32,594,000. 초과분은 감면율이 낮은 현금분에서 뺀다
    // (`long-residence-split-part-reduction.wiring.anchor.test.ts`의 첫 사례와 같은 물건). 토지 파트 이월과세는 함께 양도를 ⑧이 막는다.
    const NOTICE = "2015-05-05";
    const house = {
      assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2016-03-03", actualSalePrice: "2500000000", regionCode: "4111110100",
      residencePeriodMonthsAsset: "126", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" },
      hasSeperateLandAcquisitionDate: true, landCauseHost: "purchase", landAcquisitionCause: "carryover_gift", landAcquisitionDate: "2023-03-01",
      landCarryover: { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-03-01", donorRelation: "spouse", donorAcquisitionDate: "2007-07-07", donorAcquisitionPrice: "550000000", giftTaxCalculated: "0", giftTaxBase: "2000000000" },
      landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landTransferPrice: "2100000000", buildingTransferPrice: "400000000",
      landAcquisitionPrice: "2000000000", buildingAcquisitionPrice: "390000000", landStandardPriceAtTransfer: "2100000000", buildingStandardPriceAtTransfer: "400000000", standardPricePerSqmAtTransfer: "8750000",
      acquisitionArea: "240", transferArea: "240", buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same",
      ...taken(NOTICE), reductions: [E77(1_000_000_000, 1_500_000_000, NOTICE)],
    };
    const f = form([house], { transferDate: "2027-08-20", filingDate: "2027-11-10", isOneHousehold: true, householdHousingCount: "1" });
    for (const r of [await single(f), await multi([f])]) {
      expect((r.splitDetail ?? r.properties[0].splitDetail).land.carryover.judgment).toBe("applied");
      expect([r.taxBase, r.calculatedTax, r.reductionAmount, r.totalTax]).toEqual([137_240_000, 32_594_000, 6_037_632, 30_419_530]);
    }
  });
});

describe("§97의2②1호로 배제된 토지에 자경농지 감면(§69)과 §77을 함께 고른 신고", () => {
  // 20억 − 평가액 5억 = 15억 × 92% − 250만 = 1,377,500,000 → 553,935,000. §69는 한도 1억원, §77은 15% = 83,090,250
  it("§69를 한도까지 적용하고 «한도를 넘은 부분» 확인 필요를 한 번 싣는다 — 총 499,328,500", async () => {
    for (const r of await three(giftLand(2_000_000_000, "2023-01-15", 500_000_000, "2025-02-01", true))) {
      expect(carryoverOf(r)).toMatchObject({ isEligible: false, exclusionReason: "expropriation", expropriationExclusionSource: "auto" });
      expect(amounts(r)).toEqual([553_935_000, 100_000_000, 453_935_000, 499_328_500]);
      expect(remainderNotices(r)).toBe(1);
    }
  });

  it("고시 전 양도라 배제되고 §77은 양도일 2년 안 취득이면 싣지 않는다", async () => {
    // ②1호는 고시일(2027-12-01)부터, §77①은 양도일(2027-09-10)부터 소급한다 — 2025-10-01 증여는 배제이면서 §77 불성립
    for (const r of await three(giftLand(2_000_000_000, "2025-10-01", 500_000_000, "2027-12-01", true))) {
      expect(carryoverOf(r)).toMatchObject({ isEligible: false, exclusionReason: "expropriation" });
      expect(r.reductionAmount).toBe(100_000_000);
      expect(remainderNotices(r)).toBe(0);
    }
  });
});
