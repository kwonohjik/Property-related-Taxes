/**
 * §155⑳ 직전거주주택보유주택(B) × 다주택 중과 → 장기보유특별공제 배제 — 단건 route = 다건 route(자산 1건) (계획서 C-10 · V-2).
 *
 * 소득세법 §95② 괄호 「제104조제7항 각 호에 따른 자산은 제외」 — 사용자 결정 2026-11-04 D-2
 * (`docs/00-pm/rental-155-20-review-fixes.plan.md` PR-2). 다건은 ⑳ 슬롯을 단건 step 결과로 읽으므로 같은 세액이어야 한다.
 * 입력은 `__tests__/calc/rental-prhp-surcharge-unverified-notice.anchor.test.ts` N-1과 같다.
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
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import { rentalAForm } from "../_helpers/rental-a-lthd-forms";
import { rentalRoster } from "../_helpers/rental-a-lthd-forms";

type Form = ReturnType<typeof createDefaultTransferFormData>;
type Obj = Record<string, unknown>;

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, date) => loadFallbackTransferRates(date as Date) as Awaited<ReturnType<typeof preloadTaxRates>>);
});

function form(count: string, transferDate = "2026-08-01"): Form {
  const f = createDefaultTransferFormData();
  Object.assign(f, { transferDate, householdHousingCount: count, isOneHousehold: true, isRegulatedArea: true, wasRegulatedAtAcquisition: false, contractTotalPrice: "1,500,000,000" });
  Object.assign(f.assets[0], { assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2009-08-12", actualSalePrice: "1,500,000,000", fixedAcquisitionPrice: "489,000,000", useEstimatedAcquisition: false, residenceInputMode: "direct", residencePeriodMonthsAsset: "30" });
  f.assets[0].rentalHousingException = {
    ...f.assets[0].rentalHousingException,
    applyException: true,
    scenario: "B",
    rentalUnits: [{ ...makeDefaultRentalUnit(), businessRegistrationDate: "2019-03-01", rentalRegistrationDate: "2019-03-01", standardPriceAtRentalStart: "250,000,000", rentalInputMode: "direct" as const, rentalMonths: "80", requirementsConfirmed: true }],
    priorResidenceTransferDate: "2016-08-25",
    standardPriceAtAcquisitionForPhrp: "300,000,000",
    standardPriceAtPriorTransfer: "450,000,000",
    standardPriceAtTransferForPhrp: "500,000,000",
    postRegistrationResidenceMonths: "30",
    wasRegisteredRentalOrChildcare: true,
  };
  return f;
}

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
  handler(new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

async function single(f: Form): Promise<{ totalTax: number; lthd: number }> {
  const res = await post(SINGLE, "http://l/api/calc/transfer", await bodyOf(() => callTransferTaxAPI(f)));
  const json = (await res.json()) as { data: { result: { totalTax: number; longTermHoldingDeduction: number } } };
  expect(res.status).toBe(200);
  return { totalTax: json.data.result.totalTax, lthd: json.data.result.longTermHoldingDeduction };
}
async function multi(f: Form): Promise<number> {
  const mf = { taxYear: Number(f.transferDate.slice(0, 4)), annualBasicDeductionUsed: "0", basicDeductionAllocation: "EARLIEST_TRANSFER" } as MultiTransferFormData;
  const body = await bodyOf(() => callMultiTransferTaxAPI(mf, [{ propertyId: "p1", propertyLabel: "p1", form: f, completionPercent: 100 }]));
  const res = await post(MULTI, "http://l/api/calc/transfer/multi", body);
  const json = (await res.json()) as { data: { totalTax: number } };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data.totalTax;
}

describe("§155⑳ B × 다주택 중과 — 장특 배제 단건 = 다건", () => {
  // 🔄 2026-11-07 — 거주주택 2009-08-12 취득은 부칙 제9270호 §14① 위기취득 창 안이라 세율 중과(+20%p)는 빠지고 §95② 장특 배제만 남는다
  //   (명부 없는 fallback도 이제 본다 · 리뷰 US-08). 종전 510,362,600 − 332,976,600 = 과세표준 × 20% × 1.1 — 세율 가산만 빠졌다.
  it("C-8·C-10 주택 수 2 · 조정 · 2026-08-01 → 장특 0 · 332,976,600 (단건 = 다건 · 위기취득 세율 배제)", async () => {
    const s = await single(form("2"));
    expect(s).toEqual({ totalTax: 332_976_600, lthd: 0 });
    expect(await multi(form("2"))).toBe(332_976_600);
  });

  it("C-9 [짝] 주택 수 1(중과 없음) → 장특 그대로 · 216,673,182 (단건 = 다건)", async () => {
    const s = await single(form("1"));
    expect(s).toEqual({ totalTax: 216_673_182, lthd: 303_300_000 });
    expect(await multi(form("1"))).toBe(216_673_182);
  });
});

// 주의: A1의 3주택 중과는 명부 두 행에 2호 등록 사실이 없어 「모름 = 불성립」으로 3주택 중과가 된 시료다 — 같은 입력에 등록 사실(등록·사업자등록일 등)을 더하면 영 §167의3①10호로 중과 배제(77,935,000 · 장특 400,000,000, 실측)로 갈린다. 카드 사실의 중과 주택 집합 반영은 MS-12·MS-19 축(P-05-b)에서 다시 잰다 — 그때 값이 뒤집혀도 이 게이트(장특 = isSurchargeCase)의 회귀가 아니다.
// MHS2612-MS-18 — ⑳ A도 중과 대상이면 장특 배제(2021.2.17. 전 양도). 단건 route(④⑫⑭ 경유) · 다건 route 짝.
describe("MHS2612-MS-18 ⑳ A × 다주택 중과 — 장특 배제 단건 = 다건", () => {
  const roster = () => [rentalRoster("h1"), rentalRoster("h2")];
  const a1 = () => rentalAForm({ transferDate: "2020-08-03", acquisitionDate: "2015-01-01", count: 3, units: 2, houses: roster() });
  const a3 = () => rentalAForm({ transferDate: "2020-08-03", acquisitionDate: "2010-06-01", count: 3, units: 2, houses: roster() });

  it("A1 2020-08-03 · 3주택 중과 → 장특 0 · 234,410,000 (수정 전 장특 400,000,000 · 130,185,000) — 단건 = 다건", async () => {
    expect(await single(a1())).toEqual({ totalTax: 234_410_000, lthd: 0 });
    expect(await multi(a1())).toBe(234_410_000);
  });

  it("A3 2020-08-03 · 위기 취득(세율 기본) → 장특 0 · 146,960,000 (수정 전 장특 800,000,000 · 14,718,000)", async () => {
    expect(await single(a3())).toEqual({ totalTax: 146_960_000, lthd: 0 });
  });

  it("A2 [짝] 2021-06-01(13호 배제 — 중과 없음) → 장특 그대로 · 단건 = 다건", async () => {
    const f = () => rentalAForm({ transferDate: "2021-06-01", acquisitionDate: "2015-01-01", count: 3, units: 2, houses: roster() });
    const s = await single(f());
    expect(s.lthd).toBe(400_000_000);
    expect(await multi(f())).toBe(s.totalTax);
  });
});
