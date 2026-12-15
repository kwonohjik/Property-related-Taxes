/**
 * 개발제한구역 조회 라우트 anchor — NED `getLandUseAttr` 응답 → 관계 판정, 오류·자료 없음 구분.
 * 응답 형식은 2026-12-15 실측(컨테이너 `landUses`, 행 `prposAreaDstrcCodeNm`·`cnflcAtNm`·`lastUpdtDt`).
 * 🔴 키 오류를 「개발제한구역 없음」으로 위장하면 안 된다(`reference_vworld_ned_error_response_shapes`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/address/development-restriction-zone/route";

const ORIG_KEY = process.env.VWORLD_API_KEY;
const PNU = "4145011300100010000";

const gb = (c: string) => ({ prposAreaDstrcCodeNm: "개발제한구역", cnflcAtNm: c, lastUpdtDt: "2026-12-06" });
const other = { prposAreaDstrcCodeNm: "자연녹지지역", cnflcAtNm: "포함", lastUpdtDt: "2026-12-06" };

function mockNed(body: unknown, opts: { addr?: unknown; httpOk?: boolean } = {}) {
  const calls: string[] = [];
  global.fetch = vi.fn(async (input: unknown) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://api.vworld.kr/req/address")) {
      return { ok: true, json: async () => opts.addr ?? { response: { status: "OK", refined: { structure: { level4LC: "4145011300" } } } } } as unknown as Response;
    }
    return { ok: opts.httpOk ?? true, status: opts.httpOk === false ? 500 : 200, json: async () => body } as unknown as Response;
  }) as unknown as typeof fetch;
  return calls;
}

async function call(query: Record<string, string>) {
  const res = await GET(new NextRequest(`http://localhost:3000/api/address/development-restriction-zone?${new URLSearchParams(query)}`));
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  process.env.VWORLD_API_KEY = "test-key";
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  if (ORIG_KEY === undefined) delete process.env.VWORLD_API_KEY;
  else process.env.VWORLD_API_KEY = ORIG_KEY;
});

describe("개발제한구역 조회 라우트", () => {
  it.each([
    ["포함", "inside"],
    ["저촉", "partial"],
    ["접함", "adjacent"],
  ])("NED 「%s」 → %s (PNU 직접 전달)", async (c, relation) => {
    const calls = mockNed({ landUses: { field: [other, gb(c)], totalCount: "2", resultCode: "" } });
    const r = await call({ pnu: PNU });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ relation, pnu: PNU, updatedAt: "2026-12-06" });
    expect(new URL(calls[0]).searchParams.get("pnu")).toBe(PNU);
    expect(calls).toHaveLength(1); // PNU가 있으면 주소 좌표 서비스를 거치지 않는다
  });

  it("개발제한구역 행이 없으면 none", async () => {
    mockNed({ landUses: { field: [other], totalCount: "1", resultCode: "" } });
    expect((await call({ pnu: PNU })).body.relation).toBe("none");
  });

  it("행이 단일 객체로 와도 읽는다", async () => {
    mockNed({ landUses: { field: gb("포함"), totalCount: "1", resultCode: "" } });
    expect((await call({ pnu: PNU })).body.relation).toBe("inside");
  });

  it("지번만 오면 법정동코드로 PNU를 구성해 조회한다", async () => {
    const calls = mockNed({ landUses: { field: [gb("포함")], totalCount: "1", resultCode: "" } });
    const r = await call({ jibun: "경기도 하남시 감북동 1" });
    expect(r.body.pnu).toBe("4145011300100010000");
    expect(new URL(calls[1]).searchParams.get("pnu")).toBe("4145011300100010000");
  });

  it("자료가 한 줄도 없으면 none이 아니라 404(자료 없음)", async () => {
    mockNed({ response: { resultCode: "", totalCount: "0", resultMsg: "" } });
    const r = await call({ pnu: PNU });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("LAND_USE_NOT_FOUND");
  });

  it("🔴 NED 키 오류(resultCode)는 none으로 위장하지 않고 502", async () => {
    mockNed({ landUses: { resultCode: "INVALID_KEY", resultMsg: "등록되지 않은 인증키입니다." } });
    const r = await call({ pnu: PNU });
    expect(r.status).toBe(502);
    expect(r.body.error.message).toContain("INVALID_KEY");
  });

  it("HTTP 오류는 502", async () => {
    mockNed({}, { httpOk: false });
    expect((await call({ pnu: PNU })).status).toBe(502);
  });

  it("pnu·jibun 둘 다 없으면 400, 키가 없으면 500", async () => {
    mockNed({});
    expect((await call({})).status).toBe(400);
    delete process.env.VWORLD_API_KEY;
    expect((await call({ pnu: PNU })).status).toBe(500);
  });
});
