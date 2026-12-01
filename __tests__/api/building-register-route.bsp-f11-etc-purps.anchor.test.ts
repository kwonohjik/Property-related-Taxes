/**
 * Pre-Do anchor(리뷰 2026-11-30 F-11 잔여) — 라우트가 대장 기타용도(etcPurps)를 용도 매핑에 넘긴다.
 * 매핑 규칙 자체는 `building-register-map.bsp-f11-etc-purps.anchor.test.ts`. 여기서는 화면이 받는 응답을 본다:
 *   - 지상 9층 「기숙사」 = #2, 신뢰도 high(구조도 high면 「확인 권장」 배지 없음)
 *   - 지상 6층 「다세대주택」 = #2, 신뢰도 medium(「확인 권장」)
 *   - 신호 없는 「공동주택」 14층 = #1 (종전 그대로)
 * 외부 API는 호출하지 않는다(fetch mock). 구조는 etcStrct 「라멘조」로 high 가 되게 한다(mapStructure 실측).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/address/building-register/route";

const ORIG_KEY = process.env.MOLIT_RTMS_API_KEY;
const PNU = "1168010100107370000";

const HOUSING = {
  dongNm: "",
  mainAtchGbCd: "0",
  strctCd: "21",
  etcStrct: "라멘조",
  mainPurpsCd: "02000",
  mainPurpsCdNm: "공동주택",
  totArea: "1500.5",
  useAprDay: "20120301",
  ugrndFlrCnt: "0",
};

function mockTitle(item: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          response: {
            header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
            body: { items: { item }, totalCount: "1", numOfRows: "100", pageNo: "1" },
          },
        }),
        { status: 200 },
      ),
    ),
  );
}

const req = () =>
  new NextRequest(
    `http://localhost/api/address/building-register?${new URLSearchParams({ pnu: PNU, year: "2026", dong: "", ho: "" })}`,
  );

beforeEach(() => {
  process.env.MOLIT_RTMS_API_KEY = "test-key";
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (ORIG_KEY === undefined) delete process.env.MOLIT_RTMS_API_KEY;
  else process.env.MOLIT_RTMS_API_KEY = ORIG_KEY;
});

describe("F-11 잔여 — 라우트가 etcPurps 로 공동주택 하위 구분", () => {
  it("지상 9층 기숙사 → #2 · 신뢰도 high(층수 무관)", async () => {
    mockTitle({ ...HOUSING, etcPurps: "기숙사", grndFlrCnt: "9" });
    const json = await (await GET(req())).json();
    expect(json.success).toBe(true);
    expect(json.data.usageNo).toBe(2);
    expect(json.data.confidence).toBe("high");
  });

  it("지상 6층 다세대주택 → #2 · medium(연립·다세대는 4개 층 이하 정의 — 확인 권장)", async () => {
    mockTitle({ ...HOUSING, etcPurps: "다세대주택", grndFlrCnt: "6" });
    const json = await (await GET(req())).json();
    expect(json.data.usageNo).toBe(2);
    expect(json.data.confidence).toBe("medium");
  });

  it("대조군 — 신호 없는 공동주택 14층 → #1 high(종전 그대로)", async () => {
    mockTitle({ ...HOUSING, etcPurps: "공동주택", grndFlrCnt: "14" });
    const json = await (await GET(req())).json();
    expect(json.data.usageNo).toBe(1);
    expect(json.data.confidence).toBe("high");
  });

  it("대조군 — etcPurps 없는 응답도 종전대로(층수 derive)", async () => {
    mockTitle({ ...HOUSING, grndFlrCnt: "14" });
    const json = await (await GET(req())).json();
    expect(json.data.usageNo).toBe(1);
  });
});
