/**
 * RU-1 ~ RU-6 — `standard-price` 라우트 `requireUnit=1`: 공동주택이 세대 하나로 정해지지 않으면 임의 세대 가격을 돌려주지 않는다.
 *
 * 2026-12-23 실측(잠실동 27, 동·호 없이 조회): 2011년은 511동 1504호, 2016년은 507동 910호 — 연도마다 다른 세대였다.
 * 재개발 환산취득가(「소득세법 시행령」 §166③)는 두 연도 가격의 비율이라 세대가 다르면 취득가액이 틀린다.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/address/standard-price/route";

const PNU = "1171010100100270000";
const realFetch = globalThis.fetch;
const ORIG_KEY = process.env.VWORLD_API_KEY;

function mockNed(apart: Record<string, string>[], indvd: Record<string, string>[] = []) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const isApart = String(input).includes("getApartHousingPriceAttr");
    const field = isApart ? apart : indvd;
    return new Response(
      JSON.stringify({ [isApart ? "apartHousingPrices" : "indvdHousingPrices"]: { field, totalCount: String(field.length), resultCode: "" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;
}
const get = (q: string) => GET(new NextRequest(`http://localhost:3000/api/address/standard-price?pnu=${PNU}&propertyType=housing&year=2016&${q}`));
const unit = (dongNm: string, hoNm: string, pblntfPc: string) => ({ dongNm, hoNm, pblntfPc, stdrYear: "2016" });
const COMPLEX = [unit("507", "910", "920000000"), unit("511", "1504", "912000000"), unit("511", "910", "900000000")];

beforeEach(() => { process.env.VWORLD_API_KEY = "test-key"; });
afterEach(() => {
  globalThis.fetch = realFetch;
  if (ORIG_KEY === undefined) delete process.env.VWORLD_API_KEY;
  else process.env.VWORLD_API_KEY = ORIG_KEY;
});

describe("standard-price — requireUnit", () => {
  it("RU-1 동·호가 없으면 가격 대신 422 UNIT_REQUIRED", async () => {
    mockNed(COMPLEX);
    const res = await get("requireUnit=1");
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe("UNIT_REQUIRED");
    expect(json.error.message).toContain("동·호를 입력한 뒤 다시 조회");
    expect(json.price).toBeUndefined();
  });

  it("RU-2 호만 넣어 여러 동이 걸리면 여전히 422", async () => {
    mockNed(COMPLEX);
    expect((await get("requireUnit=1&ho=910")).status).toBe(422);
  });

  it("RU-3 동·호가 맞으면 그 세대 가격 (「동」·「호」를 붙여 써도 같다)", async () => {
    mockNed(COMPLEX);
    const res = await get(`requireUnit=1&dong=${encodeURIComponent("511동")}&ho=${encodeURIComponent("1504호")}`);
    expect(await res.json()).toMatchObject({ price: 912000000, dong: "511", ho: "1504" });
  });

  it("RU-4 없는 동·호는 「없습니다」 안내 422", async () => {
    mockNed(COMPLEX);
    const res = await get("requireUnit=1&dong=999&ho=1");
    expect(res.status).toBe(422);
    expect((await res.json()).error.message).toContain("입력한 동·호의 공동주택 공시가격이 없습니다");
  });

  it("RU-5 단독주택(공동주택 목록 없음)은 동·호 없이 조회된다", async () => {
    mockNed([], [{ housePc: "120000000", stdrYear: "2016" }]);
    expect(await (await get("requireUnit=1")).json()).toMatchObject({ priceType: "indvd_housing_price", price: 120000000 });
  });

  it("RU-6 대조 — requireUnit이 없으면 종전처럼 첫 세대를 돌려준다(다른 화면 동작 불변)", async () => {
    mockNed(COMPLEX);
    expect((await (await get("")).json()).price).toBe(920000000);
  });
});
