/**
 * SPL-1 ~ SPL-8 — `standard-price` 라우트의 옛 PNU 폴백(행정구역 개편 지역).
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.2 · §7 T-2~T-5
 * NED 응답은 mock이고, 값은 2026-12-18 실측을 옮겼다:
 *   제물포구 내동 6-20 — 현행 PNU 2812514000100060020은 1996년 자료 없음,
 *   옛 PNU 2811013300100060020은 614,000원 · 「인천광역시 중구 내동」 · 314.1㎡.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/address/standard-price/route";

const ORIG_KEY = process.env.VWORLD_API_KEY;
const realFetch = globalThis.fetch;

type Endpoint = "getIndvdLandPriceAttr" | "getLandCharacteristics" | "getApartHousingPriceAttr" | "getIndvdHousingPriceAttr";
const CONTAINER: Record<Endpoint, string> = {
  getIndvdLandPriceAttr: "indvdLandPrices",
  getLandCharacteristics: "landCharacteristicss",
  getApartHousingPriceAttr: "apartHousingPrices",
  getIndvdHousingPriceAttr: "indvdHousingPrices",
};

/** (endpoint, pnu) → 행 목록 · "throw"면 네트워크 실패 · 없으면 자료 없음 */
type Fixture = Partial<Record<Endpoint, Record<string, Record<string, string>[] | "throw">>>;

const nedPnus: string[] = [];
function mockNed(fx: Fixture) {
  nedPnus.length = 0;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const endpoint = url.pathname.split("/").pop() as Endpoint;
    const pnu = url.searchParams.get("pnu") ?? "";
    nedPnus.push(pnu);
    const rows = fx[endpoint]?.[pnu];
    if (rows === "throw") throw new TypeError("fetch failed");
    const field = rows ?? [];
    return new Response(
      JSON.stringify({ [CONTAINER[endpoint]]: { field, totalCount: String(field.length), resultCode: "" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;
}

const get = (q: string) => GET(new NextRequest(`http://localhost:3000/api/address/standard-price?${q}`));

const NAEDONG_NOW = "2812514000100060020";
const NAEDONG_OLD = "2811013300100060020";
const NAEDONG_1996 = { stdrYear: "1996", pblntfPclnd: "614000", pblntfDe: "1996-06-29", ldCodeNm: "인천광역시 중구 내동" };

beforeEach(() => {
  process.env.VWORLD_API_KEY = "test-key";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (ORIG_KEY === undefined) delete process.env.VWORLD_API_KEY;
  else process.env.VWORLD_API_KEY = ORIG_KEY;
  vi.restoreAllMocks();
});

describe("standard-price — 현행 PNU에 없으면 옛 PNU로 (토지)", () => {
  it("SPL-1 (T-5) 제물포구 내동 6-20 · 1996년 → 옛 중구 PNU의 614,000원 · 요청 PNU는 그대로 · 옛 PNU·법정동명 표시", async () => {
    mockNed({
      getIndvdLandPriceAttr: { [NAEDONG_OLD]: [NAEDONG_1996] },
      getLandCharacteristics: { [NAEDONG_OLD]: [{ stdrYear: "1996", lndpclAr: "314.1" }] },
    });
    const res = await get(`pnu=${NAEDONG_NOW}&propertyType=land&year=1996`);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      pnu: NAEDONG_NOW,
      legacyPnu: NAEDONG_OLD,
      legacyLdCodeNm: "인천광역시 중구 내동",
      price: 614000,
      year: "1996",
      announcedDate: "1996-06-29",
      area: 314.1, // 토지특성 보강도 옛 PNU로
    });
  });

  it("SPL-2 (T-2) 🔴 옛 PNU 결과의 법정동명이 기대와 다르면 버린다 → 404", async () => {
    const old = "2826011300100010000"; // 검단구 마전동 1의 옛 PNU(기대: 「인천광역시 서구 마전동」)
    mockNed({ getIndvdLandPriceAttr: { [old]: [{ stdrYear: "2025", pblntfPclnd: "144900", ldCodeNm: "인천광역시 서구 검암동" }] } });
    const res = await get("pnu=2829010300100010000&propertyType=land&year=2025");
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error.code).toBe("PRICE_NOT_FOUND");
    expect(json.legacyPnu).toBeUndefined();
  });

  it("SPL-3 (T-3) 현행 PNU에 값이 있으면 옛 PNU를 부르지 않는다", async () => {
    mockNed({
      getIndvdLandPriceAttr: { [NAEDONG_NOW]: [{ stdrYear: "2026", pblntfPclnd: "892500", ldCodeNm: "인천광역시 제물포구 내동" }] },
    });
    const res = await get(`pnu=${NAEDONG_NOW}&propertyType=land&year=2026`);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.price).toBe(892500);
    expect(json.legacyPnu).toBeUndefined();
    expect(nedPnus).not.toContain(NAEDONG_OLD);
  });

  it("SPL-4 (T-4) 옛 PNU 조회가 실패하면 「없음」이 아니라 502", async () => {
    mockNed({ getIndvdLandPriceAttr: { [NAEDONG_OLD]: "throw" } });
    const res = await get(`pnu=${NAEDONG_NOW}&propertyType=land&year=1996`);
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("NED_FETCH_FAILED");
  });

  it("SPL-5 현행 PNU 조회가 실패하면 옛 PNU를 보지 않고 502(종전 동작)", async () => {
    mockNed({ getIndvdLandPriceAttr: { [NAEDONG_NOW]: "throw", [NAEDONG_OLD]: [NAEDONG_1996] } });
    const res = await get(`pnu=${NAEDONG_NOW}&propertyType=land&year=1996`);
    expect(res.status).toBe(502);
    expect(nedPnus).not.toContain(NAEDONG_OLD);
  });

  it("SPL-6 개편과 무관한 지역은 종전대로 404 · 추가 조회 없음", async () => {
    mockNed({});
    const res = await get("pnu=1168010100107370000&propertyType=land&year=2025");
    expect(res.status).toBe(404);
    expect((await res.json()).error.message).toBe("개별공시지가 없음 (PNU: 1168010100107370000, 2025년)");
    expect(new Set(nedPnus)).toEqual(new Set(["1168010100107370000"]));
  });

  it("SPL-7 시·도 코드만 바뀐 지역(광주) — 옛 시·군·구 이름으로 시작하면 받는다", async () => {
    const old = "2914012000112000000";
    mockNed({ getIndvdLandPriceAttr: { [old]: [{ stdrYear: "2025", pblntfPclnd: "1636000", ldCodeNm: "광주광역시 서구 치평동" }] } });
    const res = await get("pnu=1224012000112000000&propertyType=land&year=2025");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ price: 1636000, legacyPnu: old, legacyLdCodeNm: "광주광역시 서구 치평동" });
  });
});

describe("standard-price — 주택 공시가격도 같은 폴백", () => {
  it("SPL-8 광주 쌍촌동 아파트 · 2024년 → 옛 PNU의 공동주택 공시가격", async () => {
    const now = "1224011800109690012";
    const old = "2914011800109690012";
    mockNed({
      getApartHousingPriceAttr: {
        [old]: [{ stdrYear: "2024", pblntfPc: "61200000", ldCodeNm: "광주광역시 서구 쌍촌동", dongNm: "101", hoNm: "101" }],
      },
    });
    const res = await get(`pnu=${now}&propertyType=housing&year=2024`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      pnu: now,
      priceType: "apart_housing_price",
      price: 61200000,
      legacyPnu: old,
      legacyLdCodeNm: "광주광역시 서구 쌍촌동",
    });
  });
});
