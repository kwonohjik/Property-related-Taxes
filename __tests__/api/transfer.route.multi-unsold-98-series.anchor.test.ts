/**
 * anchor — 연간 합산(다건)이 미분양주택 감면(조특법 §98·§98의2~§98의8·§99의2)을 계산한다(2027-01-01 차단 해제).
 *
 * 종전에는 ⑧·⑫가 「합산 계산은 세율 특칙을 반영하지 못합니다」로 막았다. 그 소실은 리뷰 US-39(사용자 결정 Q-9 b)에서 집계 엔진이 고쳤다.
 *
 * | # | 주장 |
 * |---|---|
 * | U1 | 자산 1건: 단건 route = 다건 route — 조문 × 양도 시기(단기·5년 이내·5년 뒤·2026) × 차익 (결정세액·농특세·지방소득세·총세액) |
 * | U2 | 자산 2건: 손계산과 같다(20% 분리 · 소득금액 차감 + 농특세 · 세액감면 · 차손 통산) |
 * | U3 | §98 20% 주택 + 다른 건의 세액감면: 감면세액을 20% 주택과 나눠 산정한다(재산세과-3820 · 사용자 결정 2027-01-02) — 연간 합산 = 함께 양도 |
 * | U4 | ④: 화면 폼의 감면 입력이 단건과 같은 값으로 실린다 |
 *
 * 세율표 = 로컬 fallback 시드(양도일 시행본).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { buildMultiBody, runSingle } from "../calc/_helpers/single-multi-route-parity";

type Obj = Record<string, unknown>;
interface Totals { determinedTax: number; ruralSurtax?: number; localIncomeTax: number; totalTax: number }

const std = (k: string) => ({ [`standardPriceAtAcquisition${k}`]: 200_000_000, [`standardPriceAt5Years${k}`]: 300_000_000, [`standardPriceAtTransfer${k}`]: 500_000_000 });
/** 조문 → [취득일, 감면 입력] — 요건을 모두 채운 시료 */
const CASES: Record<string, [string, Obj]> = {
  "§98": ["1996-06-15", { type: "unsold_98", contractDate98: "1996-06-01", isResident98: true, isNationalScale98: true, isOutsideSeoul98: true, isUnsoldConfirmed98: true, isNotRentalHousing98: true, isFirstBuyerNoOccupancy98: true, rentedFor5Years98: true }],
  "§98의2": ["2010-01-15", { type: "unsold_98_2", contractDate982: "2009-06-01", isResident982: true, isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" }],
  "§98의3": ["2010-01-15", { type: "unsold_98_3", residencyType983: "resident", houseType983: "purchased", contractDate983: "2009-06-15", isOutsideSeoulNotDesignated983: true, isOverconcentration983: true, landAreaSqm983: 400, floorAreaSqm983: 120, isUnsoldConfirmed983: true, isFirstContract983: true, isNotOccupiedAtContract983: true, isNotRecontract983: true, ...std("983") }],
  "§98의4": ["2010-01-15", { type: "unsold_98_4", isNonResidentNoPe984: true, isNotUnsold983House984: true, contractDate984: "2009-06-15" }],
  "§98의5": ["2011-01-15", { type: "unsold_98_5", contractDate985: "2010-06-15", priceReductionRatePct985: 5, isNonCapitalUnsoldAtCutoff985: true, isFirstContract985: true, isNotOccupiedAtContract985: true, isNotRecontract985: true, ...std("985") }],
  "§98의6": ["2011-12-01", { type: "unsold_98_6", hoType986: "seller_rented", isEligibleSubject986: true, stdPriceSumAtBase986: 500_000_000, floorAreaSqm986: 84, isUnsoldAfterCompletion986: true, isFirstContract986: true, isNotOccupiedAfterCompletion986: true, isNotRecontract986: true, sellerRented2Years986: true, ...std("986") }],
  "§98의7": ["2013-01-15", { type: "unsold_98_7", isDomestic987: true, contractDate987: "2012-10-15", acquisitionPrice987: 500_000_000, isUnsoldAtCutoff987: true, isFirstContract987: true, isNotOccupiedAtContract987: true, isNotRecontract987: true, ...std("987") }],
  "§98의8": ["2016-01-01", { type: "unsold_98_8", isResident988: true, contractDate988: "2015-06-01", acquisitionPrice988: 500_000_000, exclusiveAreaSqm988: 84.5, rentalContractDate988: "2015-12-20", rentalStartDate988: "2016-01-01", businessRegistrationDate988: "2015-12-10", rentalRegistrationDate988: "2015-12-10", isUnsoldAfterCompletion988: true, isFirstContract988: true, isNotRecontract988: true, ...std("988") }],
  "§99의2": ["2013-08-01", { type: "unsold_99_2", houseType992: "new_or_unsold", contractDate992: "2013-05-01", acquisitionPrice992: 500_000_000, exclusiveAreaSqm992: 84, meetsHouseTypeRequirement992: true, isNotRecontract992: true, hasConfirmationSeal992: true, isOfficetel992: false, ...std("992") }],
};

const prop = (id: string, td: string, acq: string, sale: number, buy: number, over: Obj = {}) => ({
  propertyId: id, propertyLabel: id, propertyType: "housing", transferDate: td, acquisitionDate: acq, transferPrice: sale, acquisitionPrice: buy, expenses: 0,
  useEstimatedAcquisition: false, householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false,
  isOneHousehold: false, reductions: [] as Obj[], residencePeriodMonths: 0, annualBasicDeductionUsed: 0, ...over,
});
const house = (k: string, td: string, sale = 800_000_000) => prop("h", td, CASES[k][0], sale, 500_000_000, { reductions: [CASES[k][1]] });
const land = (td: string, acq: string, sale: number, over: Obj = {}) => prop("l", td, acq, sale, 1_000_000_000, { propertyType: "land", ...over });

const post = (h: (r: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  h(new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
async function single(p: ReturnType<typeof prop>) {
  const res = await post(SINGLE, "http://l/api/calc/transfer", p);
  const json = (await res.json()) as { data: { result: Totals } };
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.data.result;
}
async function multi(properties: ReturnType<typeof prop>[], annualBasicDeductionUsed = 0) {
  const res = await post(MULTI, "http://l/api/calc/transfer/multi", { taxYear: Number(properties[0].transferDate.slice(0, 4)), annualBasicDeductionUsed, properties });
  const json = (await res.json()) as { data?: Totals; error?: { fieldErrors?: Record<string, string[]> } };
  return { status: res.status, json, data: json.data as Totals };
}
const four = (r: Totals) => [r.determinedTax, r.ruralSurtax ?? 0, r.localIncomeTax, r.totalTax];
const addMonths = (d: string, m: number) => {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + m);
  return x.toISOString().slice(0, 10);
};

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

describe("U1 자산 1건 — 단건 = 다건", () => {
  it.each(Object.keys(CASES))("%s: 보유 7·18개월 · 4년 · 6년 · 2015-12-31 · 2018-06-01 · 2026-06-01", async (k) => {
    const acq = CASES[k][0];
    const dates = [...[7, 18, 48, 72].map((m) => addMonths(acq, m)), "2015-12-31", "2018-06-01", "2026-06-01"].filter((d) => d > acq && d >= "2000-01-01");
    let effective = 0;
    for (const td of dates) for (const sale of [800_000_000, 2_000_000_000, 400_000_000]) {
      const p = house(k, td, sale);
      const [s, none, m] = [await single(p), await single({ ...p, reductions: [] }), await multi([p])];
      expect(m.status, `${td} ${JSON.stringify(m.json).slice(0, 300)}`).toBe(200);
      expect(four(m.data), `${td} 양도가 ${sale}`).toEqual(four(s));
      if (s.totalTax !== none.totalTax) effective++;
    }
    // 감면이 실제로 걸린 시료가 있어야 위 대조가 뜻이 있다.
    expect(effective).toBeGreaterThan(0);
  });
});

describe("U2 자산 2건 — 손계산", () => {
  // 토지 2억 차익(보유 30개월 — 장기보유특별공제 없음)
  const gainLand = land("2026-09-01", "2024-03-01", 1_200_000_000);

  it("§98 20%: (210,000,000 − 2,500,000) × 20% + 토지 200,000,000 × 38% − 19,940,000 = 97,560,000", async () => {
    const { data } = await multi([house("§98", "2026-06-01"), gainLand]);
    expect(data.determinedTax).toBe(41_500_000 + 56_060_000);
  });
  it("§98의7 5년 뒤: 소득 222,000,000 − 차감 74,000,000 + 200,000,000 − 2,500,000 = 345,500,000 · 농특세 = 차감 전후 세액 차 × 20%", async () => {
    const { data } = await multi([house("§98의7", "2026-06-01"), gainLand]);
    const after = 345_500_000 * 0.4 - 25_940_000;
    const before = 419_500_000 * 0.4 - 25_940_000;
    expect(data.determinedTax).toBe(after);
    expect(data.ruralSurtax).toBe((before - after) * 0.2);
  });
  it("§98의4 10%: 산출세액 137,060,000 × 210,000,000 ÷ 407,500,000 × 10% — 기본공제는 감면 없는 토지가 먼저 흡수", async () => {
    const { data } = await multi([house("§98의4", "2026-06-01"), gainLand]);
    expect(data.determinedTax).toBe(137_060_000 - 7_063_214);
    expect(data.ruralSurtax).toBe(1_412_642);
  });
  it("§98 + 차손 1억 토지: (210,000,000 − 100,000,000 − 2,500,000) × 20% = 21,500,000", async () => {
    const { data } = await multi([house("§98", "2026-06-01"), land("2026-09-01", "2024-03-01", 900_000_000)]);
    expect(data.determinedTax).toBe(21_500_000);
  });
});

describe("U3 §98 20% + 다른 건의 세액감면 — 20% 주택과 나눠 산정", () => {
  const cash = (sale: number, date = "2026-03-01") => ({ reductions: [{ type: "public_expropriation", cashCompensation: sale, bondCompensation: 0, businessApprovalDate: date }] });
  const expropriated = land("2026-09-01", "2021-09-01", 1_200_000_000, cash(1_200_000_000));

  it("수용 토지: 토지 산출세액 180,000,000 × 38% − 19,940,000 = 48,460,000의 15% = 7,269,000 (종전 합산식 6,268,180)", async () => {
    const { status, data } = await multi([house("§98", "2026-06-01"), expropriated]);
    expect(status).toBe(200);
    expect(data.determinedTax).toBe(41_500_000 + 48_460_000 - 7_269_000);
    expect(data.ruralSurtax).toBe(1_453_800);
  });
  it("§98의4: 주택 산출세액 210,000,000 × 38% − 19,940,000 = 59,860,000의 10% = 5,986,000", async () => {
    const { status, data } = await multi([house("§98", "2026-06-01"), { ...house("§98의4", "2026-09-01"), propertyId: "l" }]);
    expect(status).toBe(200);
    expect(data.determinedTax).toBe(41_500_000 + 59_860_000 - 5_986_000);
  });
  // §98 주택을 먼저 팔면 기본공제 250만원이 그 주택에 닿는다 ⇒ 합산 = §98만의 신고 + 나머지만의 신고(기본공제 기사용).
  it.each([2018, 2020, 2024, 2026])("%i년: 합산 = §98만의 신고 + 나머지 신고(비사업용·단기 토지가 섞여도)", async (y) => {
    const td = `${y}-09-01`;
    const [old, short] = [`${y - 5}-09-01`, `${y - 2}-11-01`];
    const L = (id: string, acq: string, sale: number, over: Obj) => prop(id, td, acq, sale, 300_000_000, { propertyType: "land", ...over });
    for (const sale of [350_000_000, 600_000_000, 1_500_000_000]) for (const others of [
      [L("a", old, sale, cash(sale, `${y}-03-01`))],
      [L("a", old, sale, { ...cash(sale, `${y}-03-01`), isNonBusinessLand: true }), L("b", old, 500_000_000, {})],
      [L("a", old, sale, cash(sale, `${y}-03-01`)), L("b", short, 500_000_000, {})],
    ]) {
      const h = house("§98", `${y}-06-01`);
      const [all, own, rest] = [await multi([h, ...others]), await multi([h]), await multi(others, 2_500_000)];
      expect([all.status, own.status, rest.status]).toEqual([200, 200, 200]);
      const sum = four(own.data).map((v, i) => v + four(rest.data)[i]);
      expect(four(all.data).slice(0, 2), `${y} ${sale}`).toEqual(sum.slice(0, 2));
      // 지방소득세는 신고마다 원 미만을 버려 1원 갈릴 수 있다.
      expect(Math.abs(all.data.localIncomeTax - sum[2])).toBeLessThanOrEqual(1);
    }
  });
  it("함께 양도(단건 계산기)도 같은 감면세액이다 — 같은 날 양도한 연간 합산과 대조", async () => {
    const f = createDefaultTransferFormData();
    Object.assign(f, { transferDate: "2026-06-01", contractTotalPrice: "2000000000", householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual" });
    const base = { acquisitionCause: "purchase" as const };
    f.assets = [
      { ...makeDefaultAsset(1), ...base, assetKind: "housing", acquisitionDate: "1996-06-15", fixedAcquisitionPrice: "500000000", actualSalePrice: "800000000", reductions: [CASES["§98"][1]] as never },
      { ...makeDefaultAsset(2), ...base, assetKind: "land", acquisitionDate: "2021-06-01", fixedAcquisitionPrice: "1000000000", actualSalePrice: "1200000000",
        reductions: [{ type: "public_expropriation", expropriationCash: "1200000000", expropriationBond: "0", expropriationApprovalDate: "2026-03-01" }] as never },
    ];
    const s = await runSingle(f);
    expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
    const agg = (s.json.data as { aggregated: Totals & { reductionBreakdown: Obj[] } }).aggregated;
    const m = await multi([house("§98", "2026-06-01"), land("2026-06-01", "2021-06-01", 1_200_000_000, cash(1_200_000_000))]);
    expect(four(agg)).toEqual(four(m.data));
    expect(agg.determinedTax).toBe(41_500_000 + 48_460_000 - 7_269_000);
  });
});

describe("U4 ④ — 화면 폼의 감면 입력", () => {
  it.each(Object.keys(CASES))("%s: 다건 본문의 reductions = 단건 본문의 reductions(빈 값 아님)", async (k) => {
    const [acq, red] = CASES[k];
    const f = createDefaultTransferFormData();
    Object.assign(f, { transferDate: "2026-06-01", contractTotalPrice: "800000000", householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true });
    const asForm = Object.fromEntries(Object.entries(red).map(([key, v]) => [key, typeof v === "number" ? String(v) : v]));
    f.assets = [{ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: acq, fixedAcquisitionPrice: "500000000", actualSalePrice: "800000000", reductions: [asForm] as never }];
    const s = (await runSingle(f)).body;
    const m = ((await buildMultiBody([f])).properties as Obj[])[0];
    expect((s.reductions as Obj[])[0]).toMatchObject({ type: red.type });
    expect(Object.keys((s.reductions as Obj[])[0]).length).toBeGreaterThan(2);
    expect(m.reductions).toEqual(s.reductions);
  });
});
