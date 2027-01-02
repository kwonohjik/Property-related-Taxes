/**
 * route anchor — 조특법 양도기한이 지난 감면 임대주택은 다주택 중과 배제(영 §167의3①3호)가 아니다.
 *
 * 3호: 「「조세특례제한법」 제97조ㆍ제97조의2 및 제98조에 따라 양도소득세가 감면되는 임대주택으로서 5년 이상 임대한 국민주택」(MST 293911).
 * 그 세 조가 2027.1.1. 시행본에서 「2031년 12월 31일까지(수도권에 소재하는 아파트를 양도하는 경우에는 2029년 12월 31일까지) 양도하는 경우」를 요건으로 두었다
 * ⇒ 기한 뒤 양도는 감면되는 임대주택이 아니다. 보유 중인 주택도 일반주택의 양도일로 본다(대법원 2010두12675 — 비과세 사건의 판정 시점).
 * 직접 해석례는 확인하지 못해 결론을 가를 때 확인 필요를 알린다(사용자 결정 2027-01-01).
 *
 * 실측(강남 · 15억 양도 · 1995 취득 1억): 수정 전에는 2032년 양도도 412,071,000(배제)이었다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { saleDeadlinePassedFor } from "@/lib/tax-engine/transfer-reductions/capital-apartment-sale-deadline";
import { isTaxIncentiveRentalSaleDeadlinePassed } from "@/lib/tax-engine/multi-house-surcharge-count";
import type { HouseInfo } from "@/lib/tax-engine/types/multi-house-surcharge.types";

type Form = ReturnType<typeof createDefaultTransferFormData>;
type Obj = Record<string, unknown>;
type SellingTir = NonNullable<NonNullable<Form["sellingHouseExclusion"]>["taxIncentiveRental"]>;

const GANGNAM = "1168010100";

const general = (id: string): HouseEntry => ({
  id,
  region: "capital",
  regionCode: GANGNAM,
  acquisitionDate: "2014-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
});

/** 비아파트 국민주택 · 2000.7.1. 임대개시 — ⑪ 후단(등록 매입임대 아파트)이 걸리지 않는 3호 주택 */
const RENTAL: SellingTir = { isTaxIncentiveRental: true, rentalStartDate: "2000-07-01", isNationalSizeHousing: true, isApartment: false };
/** 건설임대 아파트 — ⑪ 후단은 매입임대만이라 조특법 양도기한만 걸린다 */
const APT: SellingTir = { ...RENTAL, isApartment: true, isTaxIncentiveRentalPurchase: false };
const held = (over: Partial<HouseEntry> = {}): HouseEntry => ({ ...general("r1"), ...RENTAL, acquisitionDate: "2000-06-01", ...over });
const BUSAN = "2635010500";

function form(houses: HouseEntry[], over: Partial<Form> = {}, transferDate = "2026-08-01"): Form {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0], noResidenceDeclared: true,
    assetKind: "housing",
    acquisitionDate: "1995-03-01",
    fixedAcquisitionPrice: "100,000,000",
    regionCode: GANGNAM,
  };
  return Object.assign(f, {
    transferDate,
    contractTotalPrice: "1,500,000,000",
    residencePeriodMonths: "0",
    householdHousingCount: String(houses.length + 1),
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: false,
    houses,
    ...over,
  });
}
const sellingTir = (tir: SellingTir): Partial<Form> => ({ sellingHouseExclusion: { taxIncentiveRental: tir } });

async function bodyOf(send: () => Promise<unknown>): Promise<Obj> {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await send().catch(() => undefined);
  vi.unstubAllGlobals();
  return body as Obj;
}
const post = (handler: (req: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(
    new NextRequest(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

type Single = { totalTax: number; reasons: string; warnings: string[] };
async function singleBody(body: Obj): Promise<Single> {
  const res = await post(SINGLE, "http://l/api/calc/transfer", body);
  const json = (await res.json()) as { data: { result: Obj } };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  const r = json.data.result;
  const mh = r.multiHouseSurchargeEvaluation as
    | { exclusionReasons: { type: string }[]; warnings?: string[] }
    | undefined;
  return {
    totalTax: r.totalTax as number,
    reasons: (mh?.exclusionReasons ?? []).map((x) => x.type).join(","),
    warnings: mh?.warnings ?? [],
  };
}
const single = async (f: Form) => singleBody(await bodyOf(() => callTransferTaxAPI(f)));
async function multiTotal(f: Form): Promise<number> {
  const mf = {
    taxYear: Number(f.transferDate.slice(0, 4)),
    annualBasicDeductionUsed: "0",
    basicDeductionAllocation: "EARLIEST_TRANSFER",
  } as MultiTransferFormData;
  const body = await bodyOf(() =>
    callMultiTransferTaxAPI(mf, [{ propertyId: "p1", propertyLabel: "p1", form: f, completionPercent: 100 }]),
  );
  const res = await post(MULTI, "http://l/api/calc/transfer/multi", body);
  const json = (await res.json()) as { data: { totalTax: number } };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data.totalTax;
}


// 2029.1.1. 이후 배제(기본세율) 양도 — 표1은 거주기간만이라 거주 0이면 장특 0(PR-11): 1,397,500,000 × 45% − 65,940,000 = 562,935,000 × 1.1
const EXCLUDED_2029 = 619_228_500;
const DEADLINE_NOTICE = /양도기한\(조세특례제한법 §97①·§97의2①·§98①③.*확인 필요/;
const noticed = (r: Single) => r.warnings.filter((w) => DEADLINE_NOTICE.test(w));
const G1 = [general("g1")];
const G2 = [general("g1"), general("g2")];

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, date) => loadFallbackTransferRates(date) as never);
});
afterEach(() => vi.unstubAllGlobals());

describe("양도 주택이 감면 임대주택(3호)", () => {
  it.each([
    ["비아파트 2주택", RENTAL, G1, "2031-12-31", "2032-01-01", 926_678_500],
    ["비아파트 3주택", RENTAL, G2, "2031-12-31", "2032-01-01", 1_080_403_500],
    ["수도권 아파트 2주택", APT, G1, "2029-12-31", "2030-01-01", 926_678_500],
  ] as const)("%s — 기한 당일은 배제, 다음 날은 중과 + 고지 (다건도 같은 세액)", async (_n, tir, others, inside, outside, surcharged) => {
    const a = await single(form([...others], sellingTir(tir), inside));
    expect([a.totalTax, a.reasons]).toEqual([EXCLUDED_2029, "tax_incentive_rental"]);
    expect(noticed(a)).toEqual([]);
    const after = form([...others], sellingTir(tir), outside);
    const b = await single(after);
    expect([b.totalTax, b.reasons]).toEqual([surcharged, ""]);
    expect(noticed(b)).toHaveLength(1);
    expect(noticed(b)[0]).toMatch(/^양도 주택: /);
    expect(await multiTotal(after)).toBe(surcharged);
  });

  it("5년을 못 채운 주택은 기한이 아니라 기간 때문이다 — 중과이되 기한 고지 없음", async () => {
    const r = await single(form(G1, sellingTir({ ...RENTAL, rentalStartDate: "2028-01-01" }), "2032-01-01"));
    expect(r.totalTax).toBe(926_678_500);
    expect(noticed(r)).toEqual([]);
  });
});

describe("보유 중인 감면 임대주택(3호) — 다른 주택을 양도", () => {
  it.each([
    ["비아파트", held(), "2031-12-31", "2032-01-01"],
    ["수도권 아파트", held({ ...APT }), "2029-12-31", "2030-01-01"],
    ["비수도권(부산) 아파트", held({ ...APT, regionCode: BUSAN }), "2031-12-31", "2032-01-01"],
    ["의무임대기간 충족 전(④)", held({ acquisitionDate: "2000-06-01", rentalStartDate: "2029-06-01" }), "2031-12-31", "2032-01-01"],
  ] as const)("%s — 기한 안은 유일한 일반주택으로 배제, 지나면 중과 + 고지", async (_n, row, inside, outside) => {
    const a = await single(form([row], {}, inside));
    expect([a.totalTax, a.reasons]).toEqual([EXCLUDED_2029, "only_general_two_house"]);
    expect(noticed(a)).toEqual([]);
    const b = await single(form([row], {}, outside));
    expect([b.totalTax, b.reasons]).toEqual([926_678_500, ""]);
    expect(noticed(b)).toHaveLength(1);
    expect(noticed(b)[0]).toMatch(/^보유 주택\(2000-06-01 취득\): /);
  });

  it("결론을 가르지 않으면 고지하지 않는다 — 일반주택이 하나 더 있는 3주택", async () => {
    const r = await single(form([held(), general("g1")], {}, "2032-01-01"));
    expect(r.totalTax).toBe(1_080_403_500);
    expect(noticed(r)).toEqual([]);
  });
});

describe("기한 술어", () => {
  const d = (s: string) => new Date(s);
  it("경계일", () => {
    expect([d("2029-12-31"), d("2030-01-01"), d("2031-12-31"), d("2032-01-01")].map((x) => saleDeadlinePassedFor(x, true))).toEqual([false, true, true, true]);
    expect([d("2029-12-31"), d("2030-01-01"), d("2031-12-31"), d("2032-01-01")].map((x) => saleDeadlinePassedFor(x, false))).toEqual([false, false, false, true]);
  });
  it("수도권은 법정동코드로 본다 — 지역기준(region)과 다르다(양평군 = 수도권 · 부산 = 수도권 밖)", () => {
    const h = (regionCode: string, region: "capital" | "non_capital") => ({ isApartment: true, regionCode, region }) as HouseInfo;
    expect(isTaxIncentiveRentalSaleDeadlinePassed(h("4183025000", "non_capital"), d("2030-01-01"))).toBe(true);
    expect(isTaxIncentiveRentalSaleDeadlinePassed(h(BUSAN, "capital"), d("2030-01-01"))).toBe(false);
  });
});
