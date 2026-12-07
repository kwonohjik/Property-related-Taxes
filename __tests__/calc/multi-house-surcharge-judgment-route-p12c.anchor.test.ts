/**
 * anchor — 다주택 중과 판정 route: 양도일 미래 고지 안전망 (MHS2612-MS-74 · P-12-c).
 *
 * - MH-F1~F8 — 시스템 시각(UTC)·양도일에 따라 `judgmentBaseDate`(KST 날짜)와 `notices`(양도일이 기준일보다 뒤일 때만 1건)를 고정한다.
 *   `>`→`>=`(같은 날 행) · 삼항 `[]` 고정(고지 행) · `judgment-base-date.ts`의 +9h 제거(15:00:00.000Z 두 행)가 각각 죽는다.
 *
 * 파일 분리 사유: `multi-house-surcharge-judgment-route.anchor.test.ts`가 700줄을 넘어 새 케이스는 새 파일에 둔다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";

function form(transferDate: string): OneHouseJudgmentFormData {
  const c = {
    id: "p12c", docNo: "", docDate: "", basis: "current", today: "2026-10-22", summary: "", bucket: "match",
    form: {
      transferDate,
      contractTotalPrice: "500000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" },
      houses: [{ acquisitionDate: "2015-01-01", id: "h1", regionCode: GANGNAM, officialPrice: "500000000", acquisitionOrigin: "general" }],
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}
async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}

afterEach(() => vi.useRealTimers());

describe("MH-F 양도일 미래 고지 (MS-74)", () => {
  // [시스템 시각(UTC), 양도일, 기대 judgmentBaseDate, 고지 건수]
  const rows: Array<[string, string, string, number]> = [
    ["2026-12-06T03:00:00.000Z", "2027-01-15", "2026-12-06", 1],
    ["2026-12-06T03:00:00.000Z", "2026-12-07", "2026-12-06", 1],
    ["2026-12-06T03:00:00.000Z", "2026-12-06", "2026-12-06", 0],
    ["2026-12-06T03:00:00.000Z", "2026-12-05", "2026-12-06", 0],
    ["2026-12-05T15:00:00.000Z", "2026-12-06", "2026-12-06", 0],
    ["2026-12-05T15:00:00.000Z", "2026-12-07", "2026-12-06", 1],
    ["2026-12-05T14:59:59.999Z", "2026-12-06", "2026-12-05", 1],
    ["2026-12-05T14:59:59.999Z", "2026-12-05", "2026-12-05", 0],
  ];
  it.each(rows)("[MH-F] 시각 %s · 양도일 %s → 기준일 %s · 고지 %i건", async (now, transferDate, base, count) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    const d = await judge(form(transferDate));
    expect(d.judgmentBaseDate).toBe(base);
    expect(d.notices).toHaveLength(count);
    if (count === 1) expect(d.notices[0]).toMatch(/양도일이 오늘보다 뒤입니다/);
  });
});
