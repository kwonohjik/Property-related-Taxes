/**
 * VWorld `getLandMoveAttr` 파싱 — 계획서 pre1990-land-grade-lookup.plan.md §12
 * 정상 행은 2026-12-20 실측 원문 fixture(서귀포 호근동)를 그대로 쓴다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchParcelChangeEvents } from "@/lib/address/vworld-land-move";
import { parcelChangesAfter } from "@/lib/address/pre1990-land-grade-pick";
import p628_2 from "../fixtures/vworld-land-move/hogeun-628-2.json";
import p604_2 from "../fixtures/vworld-land-move/hogeun-604-2.json";
import p609_1 from "../fixtures/vworld-land-move/hogeun-609-1.json";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const DOMAIN = { origin: "http://localhost:3000", host: "localhost" };
function mockBody(body: unknown, status = 200) {
  const calls: URL[] = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    calls.push(new URL(String(input)));
    return new Response(status === 200 ? JSON.stringify(body) : "", { status });
  }) as unknown as typeof fetch;
  return calls;
}

describe("fetchParcelChangeEvents", () => {
  it("🔴 604-2 — 1992-10-19 「604번에서 분할」(21) · 2016-10-19 합병(30) · 지목변경 등은 버린다", async () => {
    const calls = mockBody(p604_2);
    const r = await fetchParcelChangeEvents("5013010400106040002", "k", DOMAIN);
    expect(r).toEqual({
      ok: true,
      events: [
        { date: "1992-10-19", kind: "split_from", reason: "604번에서 분할" },
        { date: "2016-10-19", kind: "merged", reason: "604-3 605-3 605-4 609-4 번과 합병" },
      ],
    });
    expect(calls[0].pathname).toBe("/ned/data/getLandMoveAttr");
    expect(calls[0].searchParams.get("pnu")).toBe("5013010400106040002");
  });

  it("🔴 609-1 — 1993-04-13 「608 번과 합병」 · 떼어 낸 분할(20)은 사건이 아니다", async () => {
    mockBody(p609_1);
    expect(await fetchParcelChangeEvents("5013010400106090001", "k", DOMAIN)).toEqual({
      ok: true,
      events: [{ date: "1993-04-13", kind: "merged", reason: "608 번과 합병" }],
    });
  });

  it("628-2 — 떼어 낸 분할(20)·행정구역변경(51)뿐 → 사건 없음", async () => {
    mockBody(p628_2);
    expect(await fetchParcelChangeEvents("5013010400106280002", "k", DOMAIN)).toEqual({ ok: true, events: [] });
  });

  it("자료 없음(`response.totalCount 0`) → 사건 없음", async () => {
    mockBody({ response: { pageNo: "1", resultCode: "", totalCount: "0", numOfRows: "100", resultMsg: "" } });
    expect(await fetchParcelChangeEvents("5013010400199990000", "k", DOMAIN)).toEqual({ ok: true, events: [] });
  });

  it("키 오류·HTTP 오류·형식 오류 → 실패(경고를 조용히 빼지 않는다)", async () => {
    mockBody({ landMoves: { resultCode: "INVALID_KEY", resultMsg: "등록되지 않은 인증키입니다." } });
    expect((await fetchParcelChangeEvents("p", "k", DOMAIN)).ok).toBe(false);
    mockBody(null, 500);
    expect((await fetchParcelChangeEvents("p", "k", DOMAIN)).ok).toBe(false);
    mockBody({ landMoves: { totalCount: "1", resultCode: "", field: [{ ladMvmnDe: "19921019", ladMvmnPrvonshCode: "21", ladMvmnPrvonshCodeNm: "604번에서 분할" }] } });
    expect((await fetchParcelChangeEvents("p", "k", DOMAIN)).ok).toBe(false);
  });
});

describe("parcelChangesAfter — ③ 기준일 뒤 사건만", () => {
  const ev = [
    { date: "1992-10-19", kind: "split_from" as const, reason: "604번에서 분할" },
    { date: "2016-10-19", kind: "merged" as const, reason: "604-3 번과 합병" },
  ];
  it("🔴 취득 1988 → 두 사건 모두 · 취득 2000 → 합병만 · 같은 날은 뒤가 아니다", () => {
    expect(parcelChangesAfter(ev, "1988-12-03")).toHaveLength(2);
    expect(parcelChangesAfter(ev, "2000-01-01")).toEqual([ev[1]]);
    expect(parcelChangesAfter(ev, "1992-10-19")).toEqual([ev[1]]);
  });
});
