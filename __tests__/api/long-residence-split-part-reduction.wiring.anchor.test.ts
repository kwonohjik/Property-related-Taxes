/**
 * anchor(배선): 장기거주 1세대1주택 기본공제 초과분 × 토지·건물 중 한쪽만 취득 시기 요건을 채운 수용 감면(조특법 §77) — 화면 → ④ → ⑫ → ⑭ → 엔진
 *
 * 초과분은 과세표준에서만 빠진다. 감면소득(B − C)의 합이 과세표준을 넘는 만큼은 그 주택의 감면소득에서 빠진 것이라 감면율이 낮은 현금분부터 뺀다.
 * 종전 다건 · 함께 양도는 «산출세액 × 가장 높은 감면율»로만 막아 현금과 채권이 섞이면 감면이 컸다(첫 사례 6,518,800). 단건 · 다건 · 함께 양도가 같아야 한다.
 */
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

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const single = async (f: TransferFormData) => {
  const d = await post(SINGLE, buildTransferTaxRequestBody(f));
  return d.result ?? d.aggregated;
};
const multi = (f: TransferFormData) =>
  post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: [], properties: [{ ...(buildPropertyPayload(f) as J), propertyId: "p1", propertyLabel: "주택" }] });

const LAND = {
  assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 9-9", regionCode: "5113010100",
};
/** 차익이 없는 토지 — 함께 양도로 신고하게만 한다 */
const NO_GAIN = { ...LAND, acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "50000000", actualSalePrice: "50000000" };
const E77 = (cash: number, bond: number, notice: string, years = "none") => ({
  type: "public_expropriation", expropriationCash: String(cash), expropriationBond: String(bond), expropriationBondHoldingYears: years, expropriationApprovalDate: notice,
});
interface House { date: string; land: [price: number, cost: number, acquired: string]; building: [price: number, cost: number, acquired: string]; area: number; notice: string; cash: number; years?: string }
/** 본인 1주택 · 거주 126개월 · 장기거주 요건 모두 확인 */
function form(h: House, others: J[] = []): TransferFormData {
  const [lp, la, ld] = h.land;
  const [bp, ba, bd] = h.building;
  const price = lp + bp;
  const cash = Math.round(price * h.cash);
  const house = {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: bd, fixedAcquisitionPrice: String(la + ba), actualSalePrice: String(price), addressJibun: "경기 수원시 1-1", regionCode: "4111110100",
    residenceInputMode: "direct", residencePeriodMonthsAsset: "126", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" },
    hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: ld,
    landTransferPrice: String(lp), buildingTransferPrice: String(bp), landAcquisitionPrice: String(la), buildingAcquisitionPrice: String(ba),
    landStandardPriceAtTransfer: String(lp), buildingStandardPriceAtTransfer: String(bp), standardPricePerSqmAtTransfer: String(Math.round(lp / h.area)),
    acquisitionArea: String(h.area), transferArea: String(h.area), buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same",
    transferCause: "public_expropriation", expropriationNoticeDate: h.notice, reductions: [E77(cash, price - cash, h.notice, h.years)],
  };
  const assets = [house, ...others];
  return {
    ...createDefaultTransferFormData(), transferDate: h.date, filingDate: "2027-11-10", isOneHousehold: true, householdHousingCount: "1", bundledSaleMode: "actual",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, totalTransferExpense: "0",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), ...(others.length > 0 ? { assetSplitMode: "companion" } : {}),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
const amounts = (r: J) => [r.taxBase, r.calculatedTax, r.reductionAmount, r.totalTax];
const three = async (h: House) => [await single(form(h)), await multi(form(h)), await single(form(h, [NO_GAIN]))];

/** 토지만 고시일(2015-05-05) 2년 이전 취득. 과세소득 토지 161,200,000 · 건물 1,040,000 → 과세표준 162,240,000 − 25,000,000 = 137,240,000 × 35% − 15,440,000 */
const LAND_ONLY: House = { date: "2027-08-20", land: [2_100_000_000, 550_000_000, "2007-07-07"], building: [400_000_000, 390_000_000, "2016-03-03"], area: 240, notice: "2015-05-05", cash: 0.4 };

describe("한쪽 파트만 감면대상이고 현금·채권이 섞인 수용 주택", () => {
  it("토지만 요건 충족 — 감면 6,037,632 (현금 40% · 채권 60%)", async () => {
    // 감면소득 161,200,000 − 137,240,000 = 23,960,000을 현금분 64,480,000에서 뺀다: 40,520,000 × 15% + 96,720,000 × 20% = 25,422,000
    // 32,594,000 × 25,422,000 ÷ 137,240,000 = 6,037,632
    const all = await three(LAND_ONLY);
    for (const r of all) expect(amounts(r)).toEqual([137_240_000, 32_594_000, 6_037_632, 30_419_530]);
    // 결과 카드의 산식도 과세표준과 맞는다
    for (const r of all.slice(1)) {
      const [b] = r.reductionBreakdown;
      expect([b.eligibleIncomeBeforeRate, b.basicDeductionApplied, b.reducibleIncomeAfterBasicDeduction]).toEqual([161_200_000, 23_960_000, 25_422_000]);
    }
  });
  it("5년 만기 특약 채권 — 40,520,000 × 15% + 96,720,000 × 45% = 49,602,000 → 11,780,294", async () => {
    for (const r of await three({ ...LAND_ONLY, years: "5" })) expect(amounts(r)).toEqual([137_240_000, 32_594_000, 11_780_294, 25_251_134]);
  });
  it("건물만 요건 충족 · 현금과 채권 절반 — 감면 718,083", async () => {
    // 토지 10,228,951(감면 없음) · 건물 48,935,303 → 과세표준 59,164,254 − 25,000,000 = 34,164,254. 건물에서 14,771,049가 빠진다
    // 현금 (24,467,651 − 14,771,049) × 15% + 채권 24,467,652 × 20% = 6,348,020 → 3,864,638 × 6,348,020 ÷ 34,164,254
    const h: House = { date: "2027-09-15", land: [1_091_000_000, 1_066_000_000, "2025-01-10"], building: [940_000_000, 342_000_000, "2015-01-10"], area: 200, notice: "2026-08-01", cash: 0.5 };
    for (const r of await three(h)) expect(amounts(r).slice(0, 3)).toEqual([34_164_254, 3_864_638, 718_083]);
  });
  it("다른 감면을 받는 토지와 함께 양도 — 감면소득의 합이 과세표준과 같고, 초과분은 주택의 감면소득에서 빠진다", async () => {
    // 자경 농지 5,000만 × 70% = 35,000,000 → 과세표준 197,240,000 − 25,000,000 = 172,240,000 × 38% − 19,940,000 = 45,511,200
    // 주택 25,422,000 ÷ 172,240,000 → 6,717,288 · 농지 35,000,000 ÷ 172,240,000 → 9,248,095
    const farm = { ...LAND, acquisitionDate: "2010-01-01", fixedAcquisitionPrice: "150000000", actualSalePrice: "200000000", reductions: [{ type: "self_farming", farmingYears: "12", decedentFarmingYears: "0" }] };
    const r = await single(form(LAND_ONLY, [farm]));
    expect([r.taxBase, r.calculatedTax]).toEqual([172_240_000, 45_511_200]);
    expect(Object.fromEntries(r.reductionBreakdown.map((b: J) => [b.type, b.rawAggregateReduction]))).toEqual({ public_expropriation: 6_717_288, self_farming: 9_248_095 });
    expect(r.reductionBreakdown.reduce((s: number, b: J) => s + b.eligibleIncomeBeforeRate - b.basicDeductionApplied, 0)).toBe(172_240_000);
  });
  it("세율의 호마다 계산하는 신고도 같다 — 한 호의 두 감면소득 합이 그 호의 과세표준과 같다", async () => {
    // 보유 1년 미만 토지 5,000만 − 2,500,000(일반분) = 47,500,000 × 50%. 1호: 197,240,000 − 22,500,000 = 174,740,000 × 38% − 19,940,000 = 46,461,200
    // 주택 161,200,000 + 농지 35,000,000 − 174,740,000 = 21,460,000을 현금분에서 뺀다: 43,020,000 × 15% + 19,344,000 = 25,797,000 → 6,859,102
    const farm = { ...LAND, acquisitionDate: "2010-01-01", fixedAcquisitionPrice: "150000000", actualSalePrice: "200000000", reductions: [{ type: "self_farming", farmingYears: "12", decedentFarmingYears: "0" }] };
    const short = { ...LAND, addressJibun: "강원 원주시 8-8", acquisitionDate: "2027-02-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "150000000" };
    const r = await single(form(LAND_ONLY, [farm, short]));
    expect(r.calculatedTax).toBe(46_461_200 + 23_750_000);
    const rows = r.reductionBreakdown.flatMap((b: J) => b.clauseRows);
    expect(rows.map((x: J) => [x.taxBase, x.raw])).toEqual([[174_740_000, 6_859_102], [174_740_000, 9_306_066]]);
    expect(rows.reduce((s: number, x: J) => s + x.eligibleIncomeBeforeRate - x.basicDeductionApplied, 0)).toBe(174_740_000);
  });
  it("대조 — 감면이 없는 소득이 초과분을 다 덮으면 감면소득에서 빼지 않는다", async () => {
    // 감면 없는 토지 소득 35,000,000 · 과세표준은 위와 같다. 161,200,000 → 64,480,000 × 15% + 96,720,000 × 20% = 29,016,000 → 7,666,935
    const plain = { ...LAND, acquisitionDate: "2010-01-01", fixedAcquisitionPrice: "150000000", actualSalePrice: "200000000" };
    const r = await single(form(LAND_ONLY, [plain]));
    expect([r.taxBase, r.calculatedTax, r.reductionAmount]).toEqual([172_240_000, 45_511_200, 7_666_935]);
  });
  it("대조 — 현금만 받으면 종전 값 그대로다", async () => {
    // 32,594,000 × 15% = 4,889,100
    for (const r of await three({ ...LAND_ONLY, cash: 1 })) expect(r.reductionAmount).toBe(4_889_100);
  });
});
