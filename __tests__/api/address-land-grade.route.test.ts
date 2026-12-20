/**
 * `/api/address/land-grade` — 계획서 pre1990-land-grade-lookup.plan.md §5.2·§6 P2
 * VWorld 응답은 mock이고, 정상 행은 2026-12-20 실측 원문 fixture를 그대로 쓴다.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/address/land-grade/route";
import hogeun from "../fixtures/vworld-ladgrd/hogeun-628-2.json";
import naedong from "../fixtures/vworld-ladgrd/naedong-6-20.json";
import moves604_2 from "../fixtures/vworld-land-move/hogeun-604-2.json";

const ORIG_KEY = process.env.VWORLD_API_KEY;
const realFetch = globalThis.fetch;

const HOGEUN = "5013010400106280002";
const NAEDONG = "2812514000100060020";

const NO_MOVES = { response: { pageNo: "1", resultCode: "", totalCount: "0", numOfRows: "100", resultMsg: "" } };

/** ladgrdList 페이지 번호 → 응답 본문 · "throw"면 네트워크 실패 · number면 그 HTTP 상태. `moves` = getLandMoveAttr 응답(기본 자료 없음) */
function mockLadgrd(pages: Array<unknown | "throw" | number>, moves: unknown | "throw" = NO_MOVES) {
  const calls: URL[] = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname === "/ned/data/getLandMoveAttr") {
      if (moves === "throw") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(moves), { status: 200, headers: { "content-type": "application/json" } });
    }
    const body = pages[Number(url.searchParams.get("pageNo")) - 1];
    if (body === "throw") throw new TypeError("fetch failed");
    if (typeof body === "number") return new Response("", { status: body });
    return new Response(JSON.stringify(body ?? { response: { totalCount: "0", error: "", message: "" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
  return calls;
}

const get = (q: string) => GET(new NextRequest(`http://localhost:3000/api/address/land-grade?${q}`));

beforeEach(() => {
  process.env.VWORLD_API_KEY = "  test-key";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (ORIG_KEY === undefined) delete process.env.VWORLD_API_KEY;
  else process.env.VWORLD_API_KEY = ORIG_KEY;
  vi.restoreAllMocks();
});

describe("GET /api/address/land-grade", () => {
  it("🔴 호근동 628-2 실측 → 9행 정렬 이력 · 키 앞 공백 제거 · ladgrdList 호출", async () => {
    const calls = mockLadgrd([hogeun]);
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pnu).toBe(HOGEUN);
    expect(body.history).toHaveLength(9);
    expect(body.history.slice(1, 4)).toEqual([
      { changeDate: "1984-07-01", grade: 112 },
      { changeDate: "1985-07-01", grade: 130 },
      { changeDate: "1990-01-01", grade: 135 },
    ]);
    expect(body.otherKinds).toEqual([]);
    expect(calls[0].pathname).toBe("/ned/data/ladgrdList");
    expect(calls[0].searchParams.get("key")).toBe("test-key");
    expect(calls[0].searchParams.get("pnu")).toBe(HOGEUN);
  });

  it("내동 6-20 실측 26행(중복·무순서) → 13행 정렬", async () => {
    mockLadgrd([naedong]);
    const body = await (await get(`pnu=${NAEDONG}`)).json();
    expect(body.history).toHaveLength(13);
    const dates = body.history.map((h: { changeDate: string }) => h.changeDate);
    expect(dates).toEqual([...dates].sort());
  });

  it("자료 없음 → 404 GRADE_NOT_FOUND", async () => {
    mockLadgrd([{ response: { pageNo: "1", totalCount: "0", error: "", message: "", numOfRows: "100" } }]);
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("GRADE_NOT_FOUND");
  });

  it("🔴 INVALID_KEY(실측 형식) → 502 VWORLD_API_ERROR · 원문 메시지 — 「없음」으로 위장하지 않는다", async () => {
    mockLadgrd([{ ladgrdVOList: { error: "INVALID_KEY", message: "등록되지 않은 인증키입니다." } }]);
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error.code).toBe("VWORLD_API_ERROR");
    expect(body.error.message).toContain("등록되지 않은 인증키입니다.");
    expect(body.error.message).toContain("INVALID_KEY");
  });

  it("HTTP 실패 → 502 NED_FETCH_FAILED", async () => {
    mockLadgrd([503]);
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("NED_FETCH_FAILED");
  });

  it("🔴 2쪽째 수집 실패 → 1쪽 부분 이력을 돌려주지 않고 502", async () => {
    const row = (d: string, g: string) => ({ ladGradChangeDe: d, ladGrad: g, ladGradSeCode: "1", ladGradSeCodeNm: "토지등급" });
    const page1 = Array.from({ length: 100 }, (_, i) => row(`19${String(10 + Math.floor(i / 12)).padStart(2, "0")}-${String((i % 12) + 1).padStart(2, "0")}-01`, String(100 + i)));
    mockLadgrd([{ ladgrdVOList: { ladgrdVOList: page1, totalCount: "150", error: "", message: "" } }, "throw"]);
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("NED_FETCH_FAILED");
  });

  it("🔴 형식이 틀린 행 → 버리지 않고 502 (버리면 그 행이 가리던 등급이 조용히 바뀐다)", async () => {
    mockLadgrd([{ ladgrdVOList: { ladgrdVOList: [{ ladGradChangeDe: "1990/01/01", ladGrad: "135", ladGradSeCode: "1" }], totalCount: "1", error: "", message: "" } }]);
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("VWORLD_API_ERROR");
  });

  it("토지등급 외 구분 → 고르지 않고 이름만 otherKinds로", async () => {
    mockLadgrd([{ ladgrdVOList: { ladgrdVOList: [
      { ladGradChangeDe: "1985-07-01", ladGrad: "130", ladGradSeCode: "1", ladGradSeCodeNm: "토지등급" },
      { ladGradChangeDe: "1985-07-01", ladGrad: "7", ladGradSeCode: "2", ladGradSeCodeNm: "기준수확량등급" },
    ], totalCount: "2", error: "", message: "" } }]);
    const body = await (await get(`pnu=${HOGEUN}`)).json();
    expect(body.history).toEqual([{ changeDate: "1985-07-01", grade: 130 }]);
    expect(body.otherKinds).toEqual(["기준수확량등급"]);
  });

  it("pnu·jibun 둘 다 없음 → 400 MISSING_PNU", async () => {
    mockLadgrd([]);
    const res = await get("");
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("MISSING_PNU");
  });

  it("키 없음 → 500 VWORLD_API_KEY_MISSING", async () => {
    delete process.env.VWORLD_API_KEY;
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe("VWORLD_API_KEY_MISSING");
  });
});

describe("GET /api/address/land-grade — 분할·합병 사건(계획서 §12)", () => {
  it("🔴 등급 이력 뒤 같은 PNU로 getLandMoveAttr를 불러 분할로 생김·합병만 싣는다", async () => {
    const calls = mockLadgrd([hogeun], moves604_2);
    const body = await (await get(`pnu=${HOGEUN}`)).json();
    expect(body.parcelChanges).toEqual([
      { date: "1992-10-19", kind: "split_from", reason: "604번에서 분할" },
      { date: "2016-10-19", kind: "merged", reason: "604-3 605-3 605-4 609-4 번과 합병" },
    ]);
    const moveCall = calls.find((c) => c.pathname === "/ned/data/getLandMoveAttr");
    expect(moveCall?.searchParams.get("pnu")).toBe(HOGEUN);
    expect(moveCall?.searchParams.get("key")).toBe("test-key");
  });

  it("🔴 토지이동 이력 조회가 실패해도 등급 이력은 200 · parcelChanges null", async () => {
    mockLadgrd([hogeun], "throw");
    const res = await get(`pnu=${HOGEUN}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.history).toHaveLength(9);
    expect(body.parcelChanges).toBeNull();
  });

  it("등급 조회가 실패하면 토지이동 이력은 부르지 않는다", async () => {
    const calls = mockLadgrd([500]);
    expect((await get(`pnu=${HOGEUN}`)).status).toBe(502);
    expect(calls.some((c) => c.pathname === "/ned/data/getLandMoveAttr")).toBe(false);
  });
});
