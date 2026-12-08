/**
 * route anchor — 화면 경로: 양도 주택 공동상속 칸(`sellingHouseExclusion`) → `callTransferTaxAPI` 본문 → `POST /api/calc/transfer`
 * (MHS2612-COINH · 계획서 §8 「화면 현재 → 변경 뒤」). 본문을 덧붙이지 않는다 — 폼 값만 입력한다(`co-inherited-self-minority.route.anchor.test.ts`는 본문 패치 경로).
 *
 * 공통: 양도 2026-09-18 · 양도가 20억 · 취득가 3억 · 강남 조정 · 상속 취득. fallback 세율표 · `totalTax`는 지방소득세 포함.
 *
 * | 시료 | 지위 | 기대 totalTax | 화면 현재(칸 없음) |
 * |---|---|---:|---:|
 * | A+B (보유 1) | 소수지분 | 582,598,500 | 1,141,178,500 |
 * | A+B+C | 소수지분 | 582,598,500 | 1,327,903,500 |
 * | 2010 취득 A+B+C | 소수지분 | 515,278,500 | 767,728,500 |
 * | A+B+C | 소유자로 봄 | 1,327,903,500 | 1,327,903,500 |
 * | A+B+C | 모름 | 1,327,903,500 + 확인 필요 1건 | 1,327,903,500 |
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
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { makeHouse } from "../calc/one-house-rulings/harness";

const GANGNAM = "1168010100";
const TRANSFER_DATE = "2026-09-18";
type Obj = Record<string, unknown>;
type Se = NonNullable<TransferFormData["sellingHouseExclusion"]>;

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date(TRANSFER_DATE)) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => vi.unstubAllGlobals());

async function run(opts: { acquisitionDate: string; decedentAcquisitionDate: string; others: string[]; se?: Se }) {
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
    houses: opts.others.map((id) => makeHouse(id, { acquisitionDate: "2018-01-01", regionCode: GANGNAM, officialPrice: "300000000" })),
    sellingHouseExclusion: opts.se,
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
  const res = await TRANSFER(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { result: json.data.result as any, selling: (body.houses as Obj[]).find((h) => h.id === "selling")! };
}

const BASE = { acquisitionDate: "2015-01-01", decedentAcquisitionDate: "2014-12-31" };
const MINOR: Se = { isCoInherited: true, coInheritedShareAnswer: "minor" };

describe("MHS2612-COINH 화면 경로 — 칸 → body → route 세액", () => {
  it("[S-R1] A+B 소수지분 — body 양도 행에 새 필드 · 582,598,500", async () => {
    const { result, selling } = await run({ ...BASE, others: ["b"], se: MINOR });
    expect(selling.isCoInherited).toBe(true);
    expect(selling.isLargestCoInheritedShareholder).toBe(false);
    expect(result.totalTax).toBe(582_598_500);
  }, 60_000);
  it("[S-R2] A+B+C 소수지분 — 582,598,500 · 사유 새 타입 하나", async () => {
    const { result } = await run({ ...BASE, others: ["b", "c"], se: MINOR });
    expect(result.multiHouseSurchargeDetail.exclusionReasons.map((x: { type: string }) => x.type)).toEqual(["co_inherited_minor_share_house"]);
    expect(result.totalTax).toBe(582_598_500);
  }, 60_000);
  it("[S-R3] 2010 취득 A+B+C 소수지분 — 장특 복원 515,278,500", async () => {
    const { result } = await run({ acquisitionDate: "2010-06-01", decedentAcquisitionDate: "2010-05-31", others: ["b", "c"], se: MINOR });
    expect(result.totalTax).toBe(515_278_500);
  }, 60_000);
  it("[S-R4] 소유자로 보는 상속인 — 중과 유지 1,327,903,500", async () => {
    const { result, selling } = await run({ ...BASE, others: ["b", "c"], se: { isCoInherited: true, coInheritedShareAnswer: "owner" } });
    expect(selling.isLargestCoInheritedShareholder).toBe(true);
    expect(result.totalTax).toBe(1_327_903_500);
  }, 60_000);
  it("[S-R5] 모름 — 산입·중과 1,327,903,500 + 확인 필요 1건 · body에 모름 표지", async () => {
    const { result, selling } = await run({ ...BASE, others: ["b", "c"], se: { isCoInherited: true, coInheritedShareAnswer: "unknown" } });
    expect(selling.coInheritedShareStatusUnconfirmed).toBe(true);
    expect(selling.isLargestCoInheritedShareholder).toBeUndefined();
    expect(result.totalTax).toBe(1_327_903_500);
    const d = result.multiHouseSurchargeDetail;
    expect(d.warnings.filter((w: string) => w.includes("소수지분 상속인인지 소유로 보는 상속인인지"))).toHaveLength(1);
  }, 60_000);
  it("[S-R6] 칸을 켜지 않으면(화면 현재와 같음) 1,327,903,500", async () => {
    const { result, selling } = await run({ ...BASE, others: ["b", "c"] });
    expect(selling.isCoInherited).toBeUndefined();
    expect(result.totalTax).toBe(1_327_903_500);
  }, 60_000);
});
