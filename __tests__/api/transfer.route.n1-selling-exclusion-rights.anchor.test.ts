/**
 * anchor — MHS2612-N1: 주택 1 + 분양권 1 세대의 양도 주택 자체 배제 선언이 화면 게이트(⑤)와 route(⑫⑭)를 모두 지난다 (P-06 §8 N-1 · P06W-03 S1·S2).
 *
 * 폼 → ④ `callTransferTaxAPI`(본문 가로채기) → route → 엔진. 종전엔 네 게이트(`sellingHouse*Visible`)가 주택만 세어 1+권리 세대에서
 * 선언할 화면이 없었다(총세액 299,816,000 중과 — 양도가 8억·취득가 3억 시료). 어린이집 6년 사용 중을 선언하면 141,966,000(중과 배제)이다. route는 게이트와 무관해 수정 전에도 통과한다 — 수정 전 실패는 S1(⑤)이다. fallback 세율(P-06-V8).
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { beforeEach } from "vitest";
import { afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { sellingHouseExclusionVisible } from "@/lib/calc/house-count-inputs-scope";
import { sellingHouseTwoHouseExclusionVisible } from "@/lib/calc/house-count-inputs-scope";
import { sellingHouseLongTermRentalVisible } from "@/lib/calc/house-count-inputs-scope";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { buildCaseForm } from "../calc/one-house-rulings/harness";
import type { RulingCase } from "../calc/one-house-rulings/harness";
import { sellingHouseTaxIncentiveRentalVisible } from "@/lib/calc/tax-incentive-rental-scope";
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";

type Form = ReturnType<typeof createDefaultTransferFormData>;
type Obj = Record<string, unknown>;

const TRANSFER_DATE = "2026-07-01";
const GANGNAM = "1168010100";
const PRESALE: PresaleRightEntry = { id: "r1", type: "presale_right", acquisitionDate: "2022-01-01", region: "capital" };

function form(over: Partial<Form> = {}): Form {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300,000,000", regionCode: GANGNAM, addressJibun: "서울특별시 강남구 역삼동 1" };
  return Object.assign(f, {
    transferDate: TRANSFER_DATE,
    contractTotalPrice: "800,000,000",
    residencePeriodMonths: "0",
    householdHousingCount: "1",
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
    houses: [],
    presaleRights: [PRESALE],
    ...over,
  });
}

async function single(f: Form) {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await callTransferTaxAPI(f).catch(() => undefined);
  vi.unstubAllGlobals();
  const res = await SINGLE(new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
  const r = ((await res.json()) as { data: { result: { totalTax: number; determinedTax?: number } } }).data.result;
  return { body: body as Obj, r };
}

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date(TRANSFER_DATE)) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("MHS2612-N1 — 1+분양권 세대의 양도 주택 자체 배제", () => {
  it("S1 [⑤] 네 게이트가 모두 열린다 (종전 false) · 권리 0이면 닫힌다 (음성 짝)", () => {
    const f = form();
    expect(sellingHouseExclusionVisible(f)).toBe(true);
    expect(sellingHouseTwoHouseExclusionVisible(f)).toBe(true);
    expect(sellingHouseLongTermRentalVisible(f)).toBe(true);
    expect(sellingHouseTaxIncentiveRentalVisible(f)).toBe(true);
    const none = form({ presaleRights: [] });
    expect(sellingHouseExclusionVisible(none)).toBe(false);
    expect(sellingHouseTaxIncentiveRentalVisible(none)).toBe(false);
  });

  it("S2 [④⑫⑭] 중과 → 어린이집 6년 사용 중 선언 시 배제로 내려간다", async () => {
    const base = await single(form());
    const declared = await single(
      form({ sellingHouseExclusion: { isDayCareCenter: true, dayCareOperationYears: "6", dayCareInUse: true } }),
    );
    expect(base.r.totalTax).toBe(299_816_000);
    expect(declared.r.totalTax).toBe(141_966_000);
  });

  it("S3 [감면임대 주입] 1+분양권 · 3호 선언(유효 사실)이 ④에 실리고 중과 배제된다", async () => {
    const f = form({
      sellingHouseExclusion: {
        taxIncentiveRental: {
          isTaxIncentiveRental: true,
          rentalStartDate: "2015-01-01",
          isNationalSizeHousing: true,
          taxIncentiveRentalRegistrationType: "long_term_general",
        },
      } as never,
    });
    const { body, r } = await single(f);
    expect(JSON.stringify(body)).toContain('"isTaxIncentiveRental":true');
    expect(r.totalTax).toBe(141_966_000);
  });

  it("S4 [계획 시료 P06W-03 S1·S2] 양도가 15억·기준시가 9억·분양권 3억 — 결정세액 712,435,000 → 356,130,000", async () => {
    const DAYCARE = { isDayCareCenter: true, dayCareOperationYears: "6", dayCareInUse: true };
    const presale = { id: "p1", type: "presale_right", acquisitionDate: "2022-01-01", region: "capital", regionCode: "4121010100", rightValue: "300000000" };
    async function plan(se?: unknown) {
      const j = buildCaseForm({
        id: "p", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
        form: {
          transferDate: TRANSFER_DATE, contractTotalPrice: "1500000000", isOneHousehold: true,
          asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "900000000" },
          houses: [], presaleRights: [presale], ...(se ? { sellingHouseExclusion: se } : {}),
        },
      } as unknown as RulingCase);
      const patched = { ...createDefaultTransferFormData(), ...toTransferFormPatch(j, undefined, undefined, "surcharge") } as Form;
      patched.assets = patched.assets.map((a, i) => (i === 0 ? { ...a, fixedAcquisitionPrice: a.fixedAcquisitionPrice || "300000000" } : a));
      return { patched, out: await single(patched) };
    }
    const base = await plan();
    expect(sellingHouseExclusionVisible(base.patched)).toBe(true);
    expect(sellingHouseTwoHouseExclusionVisible(base.patched)).toBe(true);
    expect(sellingHouseLongTermRentalVisible(base.patched)).toBe(true);
    expect(sellingHouseTaxIncentiveRentalVisible(base.patched)).toBe(true);
    const declared = await plan(DAYCARE);
    expect(base.out.r.determinedTax).toBe(712_435_000);
    expect(declared.out.r.determinedTax).toBe(356_130_000);
  });
});
