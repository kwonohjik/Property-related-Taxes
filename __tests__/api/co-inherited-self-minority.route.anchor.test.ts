/**
 * route anchor — MHS2612-COINH: 양도 주택이 공동상속 소수지분이면 `POST /api/calc/transfer`의 세액에서 다주택 중과(+20%p·+30%p)와
 * 장기보유특별공제 배제가 풀린다(계획서 §7.2 · §8). fallback 세율표 기준 · `totalTax`는 지방소득세 포함.
 *
 * API 직접 호출 경로 — 화면 폼이 만든 본문의 양도 행에 사실만 덧붙여 route를 통과시킨다. 화면 경로(3지선다 칸 → ④)는 `co-inherited-self-screen-route.anchor`가 본다.
 * 공통: 양도 2026-09-18 · 양도가 20억 · 취득가 3억 · 강남 조정 · 2015-01-01 취득.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST as TRANSFER } from "@/app/api/calc/transfer/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { makeHouse } from "../calc/one-house-rulings/harness";

const GANGNAM = "1168010100";
const TRANSFER_DATE = "2026-09-18";
type Obj = Record<string, unknown>;

const rowOf = (id: string) => makeHouse(id, { acquisitionDate: "2018-01-01", regionCode: GANGNAM, officialPrice: "300000000" });

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date(TRANSFER_DATE)) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => vi.unstubAllGlobals());

async function totalTax(opts: { acquisitionDate: string; decedentAcquisitionDate: string; others: string[]; sellingFacts?: Obj }) {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionCause: "inheritance",
    acquisitionDate: opts.acquisitionDate,
    inheritanceDate: opts.acquisitionDate,
    decedentAcquisitionDate: opts.decedentAcquisitionDate,
    fixedAcquisitionPrice: "300,000,000",
    regionCode: GANGNAM,
  };
  Object.assign(f, {
    transferDate: TRANSFER_DATE,
    contractTotalPrice: "2,000,000,000",
    residencePeriodMonths: "0",
    householdHousingCount: String(opts.others.length + 1),
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
    houses: opts.others.map(rowOf),
  });
  let body: Obj = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await callTransferTaxAPI(f).catch(() => undefined);
  vi.unstubAllGlobals();
  const houses = (body.houses as Obj[]).map((h) => (h.id === "selling" ? { ...h, ...(opts.sellingFacts ?? {}) } : h));
  const res = await TRANSFER(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...body, houses }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return json.data.result as any;
}

const MINOR = { isCoInherited: true, isLargestCoInheritedShareholder: false };

describe("MHS2612-COINH route — 양도 주택 공동상속 소수지분 세액", () => {
  it("[R1] A(소수지분)+B+C — 중과·장특 배제 해소 · totalTax 582,598,500", async () => {
    const r = await totalTax({ acquisitionDate: "2015-01-01", decedentAcquisitionDate: "2014-12-31", others: ["b", "c"], sellingFacts: MINOR });
    expect(r.multiHouseSurchargeDetail.exclusionReasons.map((x: { type: string }) => x.type)).toEqual(["co_inherited_minor_share_house"]);
    expect(r.totalTax).toBe(582_598_500);
  }, 60_000);
  it("[R2] A+B+C+D — totalTax 582,598,500", async () => {
    const r = await totalTax({ acquisitionDate: "2015-01-01", decedentAcquisitionDate: "2014-12-31", others: ["b", "c", "d"], sellingFacts: MINOR });
    expect(r.totalTax).toBe(582_598_500);
  }, 60_000);
  it("[R3] 2010 취득 A+B+C — 장특 복원 · totalTax 515,278,500", async () => {
    const r = await totalTax({ acquisitionDate: "2010-06-01", decedentAcquisitionDate: "2010-05-31", others: ["b", "c"], sellingFacts: MINOR });
    expect(r.totalTax).toBe(515_278_500);
  }, 60_000);
  it("[R4] 대조군 — 최대지분 A+B+C는 중과 유지 · totalTax 1,327,903,500", async () => {
    const r = await totalTax({
      acquisitionDate: "2015-01-01",
      decedentAcquisitionDate: "2014-12-31",
      others: ["b", "c"],
      sellingFacts: { isCoInherited: true, isLargestCoInheritedShareholder: true },
    });
    expect(r.totalTax).toBe(1_327_903_500);
  }, 60_000);
  it("[R5] 「모름」 표지 — 산입·중과(R4와 같은 세액) + 확인 필요 1건", async () => {
    const r = await totalTax({
      acquisitionDate: "2015-01-01",
      decedentAcquisitionDate: "2014-12-31",
      others: ["b", "c"],
      sellingFacts: { isCoInherited: true, coInheritedShareStatusUnconfirmed: true },
    });
    expect(r.totalTax).toBe(1_327_903_500);
    const d = r.multiHouseSurchargeDetail;
    expect(d.exclusionReasons.map((x: { type: string }) => x.type)).not.toContain("co_inherited_minor_share_house");
    expect(d.warnings.filter((w: string) => w.includes("소수지분 상속인인지 소유로 보는 상속인인지"))).toHaveLength(1);
  }, 60_000);
});
