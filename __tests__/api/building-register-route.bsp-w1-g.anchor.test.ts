/**
 * Pre-Do anchor(리뷰 2026-11-30 F-3) — 한 지번에 건축물대장 표제부가 여러 건이면 첫 항목을 경고 없이 채운다.
 *
 * 결함: `app/api/address/building-register/route.ts`가 `rawItem[0]`만 쓰고 건수·동 이름을 보지 않았다.
 *   mock [창고 48.5㎡ 2019, 공장동 2,150.32㎡ 2005] → 창고 값(#52·48.5㎡·2019)이 success로 돌아왔다.
 * 처방: 2건 이상이면 폼의 동(dong)과 표제부 dongNm이 일치하는 1건만 쓴다. 그래도 1건으로 정해지지 않으면
 *   채우지 않고 경고한다(재산세 ETAX 조회 `BuildingStdPriceEtaxLookupField`의 「다중 결과 자동 채움 금지」와 같은 원칙).
 *
 * 외부 API는 호출하지 않는다(fetch mock).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/address/building-register/route";

const ORIG_KEY = process.env.MOLIT_RTMS_API_KEY;
const PNU = "1168010100107370000";

const WAREHOUSE = {
  dongNm: "창고",
  mainAtchGbCd: "1",
  strctCd: "31",
  mainPurpsCd: "18000",
  totArea: "48.5",
  useAprDay: "20190510",
  grndFlrCnt: "1",
  ugrndFlrCnt: "0",
};
const FACTORY = {
  dongNm: "공장동",
  mainAtchGbCd: "0",
  strctCd: "31",
  mainPurpsCd: "17000",
  totArea: "2150.32",
  useAprDay: "20050301",
  grndFlrCnt: "2",
  ugrndFlrCnt: "0",
};

function titleBody(items: unknown[], totalCount = items.length) {
  return {
    response: {
      header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
      body: {
        items: { item: items.length === 1 ? items[0] : items },
        totalCount: String(totalCount),
        numOfRows: "100",
        pageNo: "1",
      },
    },
  };
}

let requested: string[] = [];
function mockTitle(items: unknown[], totalCount?: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      requested.push(url);
      if (url.includes("getBrTitleInfo"))
        return new Response(JSON.stringify(titleBody(items, totalCount)), { status: 200 });
      // 전유공용면적은 이 anchor의 관심 밖 — 0건
      return new Response(
        JSON.stringify({ response: { header: { resultCode: "00" }, body: { items: "", totalCount: "0" } } }),
        { status: 200 },
      );
    }),
  );
}

const req = (q: Record<string, string>) =>
  new NextRequest(
    `http://localhost/api/address/building-register?${new URLSearchParams({ pnu: PNU, year: "2026", ...q })}`,
  );

beforeEach(() => {
  process.env.MOLIT_RTMS_API_KEY = "test-key";
  requested = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (ORIG_KEY === undefined) delete process.env.MOLIT_RTMS_API_KEY;
  else process.env.MOLIT_RTMS_API_KEY = ORIG_KEY;
});

describe("F-3 — 표제부 다건", () => {
  it("동 없이 2건이면 어느 것도 채우지 않고 건수·동 이름을 경고한다", async () => {
    mockTitle([WAREHOUSE, FACTORY]);
    const json = await (await GET(req({ dong: "", ho: "" }))).json();
    expect(json.success).toBe(false);
    expect(json.data).toBeUndefined();
    expect(json.warnings?.[0]).toContain("2건");
    expect(json.warnings?.[0]).toContain("창고");
    expect(json.warnings?.[0]).toContain("공장동");
  });

  it("동(공장동)이 표제부 dongNm과 하나로 맞으면 그 건물 값을 쓴다", async () => {
    mockTitle([WAREHOUSE, FACTORY]);
    const json = await (await GET(req({ dong: "공장동", ho: "" }))).json();
    expect(json.success).toBe(true);
    expect(json.data.usageNo).toBe(48);
    expect(json.data.builtYear).toBe(2005);
    expect(json.data.floorsAbove).toBe(2);
  });

  it("동 표기 차이(폼 「101동」 ↔ 대장 「101」)도 같은 동으로 본다", async () => {
    mockTitle([
      { ...FACTORY, dongNm: "101", mainPurpsCd: "02000", grndFlrCnt: "15", useAprDay: "19990101" },
      { ...FACTORY, dongNm: "102", mainPurpsCd: "02000", grndFlrCnt: "12", useAprDay: "20000101" },
    ]);
    const json = await (await GET(req({ dong: "101동", ho: "" }))).json();
    expect(json.success).toBe(true);
    expect(json.data.builtYear).toBe(1999);
    expect(json.data.floorsAbove).toBe(15);
  });

  it("동이 어느 표제부와도 맞지 않으면 채우지 않고 경고한다", async () => {
    mockTitle([WAREHOUSE, FACTORY]);
    const json = await (await GET(req({ dong: "별관", ho: "" }))).json();
    expect(json.success).toBe(false);
    expect(json.warnings?.[0]).toContain("별관");
  });

  it("totalCount가 받은 건수보다 크면(페이지 절단) 1건만 받았어도 다건으로 본다", async () => {
    mockTitle([FACTORY], 3);
    const json = await (await GET(req({ dong: "", ho: "" }))).json();
    expect(json.success).toBe(false);
    expect(json.warnings?.[0]).toContain("3건");
  });

  it("요청에 numOfRows를 실어 기본 페이지 크기에 잘리지 않게 한다", async () => {
    mockTitle([FACTORY]);
    await GET(req({ dong: "", ho: "" }));
    const titleUrl = requested.find((u) => u.includes("getBrTitleInfo"))!;
    expect(new URL(titleUrl).searchParams.get("numOfRows")).toBe("100");
  });

  it("1건이면 종전대로 그 값을 쓴다(회귀 없음)", async () => {
    mockTitle([FACTORY]);
    const json = await (await GET(req({ dong: "", ho: "" }))).json();
    expect(json.success).toBe(true);
    expect(json.data.floorArea).toBe(2150.32);
    expect(json.data.usageNo).toBe(48);
  });

  // 독립 리뷰 보정: 동 없이 대단지를 조회하면 동 이름 31개가 경고 한 줄에 다 들어갔다(은마 실측).
  it("동 없이 다건이면 동 이름은 앞 5개만 보이고 나머지는 「외 N건」, 동 입력 안내를 붙인다", async () => {
    const many = Array.from({ length: 31 }, (_, i) => ({ ...FACTORY, dongNm: `${i + 1}` }));
    mockTitle(many, 31);
    const json = await (await GET(req({ dong: "", ho: "" }))).json();
    expect(json.success).toBe(false);
    const w: string = json.warnings?.[0] ?? "";
    expect(w).toContain("31건");
    expect(w).toContain("1, 2, 3, 4, 5 외 26건");
    expect(w).not.toContain("5, 6");
    expect(w).toContain("동을 고른 뒤 다시 조회");
  });
});
