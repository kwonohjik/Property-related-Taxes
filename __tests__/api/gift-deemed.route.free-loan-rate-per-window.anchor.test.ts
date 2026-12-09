/**
 * 상증법 §41의4② 다년 분할 × 적정 이자율 — 화면 폼 → ④ → ⑫ Zod → ⑭ route → 엔진 5단 파이프라인.
 *
 * 영 §31의4③ 「금전을 대출받은 날을 기준으로 계산」 + §41의4② 「1년이 되는 날의 다음 날에 매년 새로 대출받은 것」
 * → 해마다 그 해 개시일의 적정 이자율(2016.3.21. 전 8.5% · 이후 4.6%).
 * 종전: 증여일(giftDate) 율 하나가 모든 해에 번졌다(2016.3.21.을 걸치거나 증여일 ≠ 대출 시작일이면 오차).
 * 시료: 대출 10억 무이자(연 이익 = 10억 × 율).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/gift-deemed/route";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";

type Period = { giftDate: string; benefit: number; dayCount: number };
type Step = { label: string; amount: number };

async function viaRoute(patch: Partial<DeemedFormState>) {
  const form: DeemedFormState = { ...INITIAL_DEEMED, type: "free_loan", loanAmount: "1,000,000,000", ...patch };
  const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
  const res = await POST(
    new NextRequest("http://localhost/api/calc/gift-deemed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  return {
    status: res.status,
    value: json.result?.deemedGiftValue as number,
    periods: (json.result?.periodBreakdown ?? []) as Period[],
    steps: (json.result?.breakdown ?? []) as Step[],
  };
}
const benefits = (r: { periods: Period[] }) => r.periods.map((p) => p.benefit);

describe("§41의4② 다년 — 해마다 개시일 기준 적정 이자율", () => {
  it("[FLR-1] 2015-01-01~2018-12-31 → 85M·85M·46M·46M×364/365 (2016-03-21 이후 개시 해부터 4.6% · 1.1.~12.31.=364일)", async () => {
    const r = await viaRoute({ giftDate: "2015-01-01", loanStartDate: "2015-01-01", loanEndDate: "2018-12-31" });
    expect(r.status).toBe(200);
    expect(benefits(r)).toEqual([85_000_000, 85_000_000, 46_000_000, 45_873_972]);
    expect(r.value).toBe(85_000_000); // 첫 해(현재 증여)만
  });

  it("[FLR-2] 경계 — 개시 2015-03-21: 2016-03-21 개시 해부터 4.6% (그 전날까지 8.5%)", async () => {
    const r = await viaRoute({ giftDate: "2015-03-21", loanStartDate: "2015-03-21", loanEndDate: "2017-03-21" });
    expect(r.periods.map((p) => p.giftDate)).toEqual(["2015-03-21", "2016-03-21"]);
    expect(benefits(r)).toEqual([85_000_000, 46_000_000]);
  });

  it("[FLR-3] 증여일 ≠ 대출 시작일 — 첫 해 율은 대출 시작일 기준(증여일 2018 → 4.6% 아님)", async () => {
    const r = await viaRoute({ giftDate: "2018-06-01", loanStartDate: "2016-01-01", loanEndDate: "2018-12-31" });
    expect(benefits(r)).toEqual([85_000_000, 46_000_000, 45_873_972]);
    expect(r.value).toBe(85_000_000);
  });

  it("[FLR-4] 마지막 해 일수 안분은 그 해 율로 — 2015-07-01~2016-12-31 → 85M · floor(46M×183/365)", async () => {
    const r = await viaRoute({ giftDate: "2015-07-01", loanStartDate: "2015-07-01", loanEndDate: "2016-12-31" });
    expect(r.periods.map((p) => p.dayCount)).toEqual([365, 183]);
    expect(benefits(r)).toEqual([85_000_000, 23_063_013]);
  });

  it("[FLR-5] 율이 바뀌는 기간 — 산출 근거에 해마다 적정이자율 표시", async () => {
    const r = await viaRoute({ giftDate: "2015-01-01", loanStartDate: "2015-01-01", loanEndDate: "2017-12-31" });
    const labels = r.steps.map((s) => s.label);
    expect(labels.some((l) => l.includes("1년차, 적정이자율 8.5%"))).toBe(true);
    expect(labels.some((l) => l.includes("3년차, 적정이자율 4.6%"))).toBe(true);
  });

  it("[FLR-6] 회귀 0 — 율이 같은 기간(2022~2023)은 종전 산출 그대로 · 한 줄 표시 유지", async () => {
    const r = await viaRoute({
      giftDate: "2022-01-02",
      loanStartDate: "2022-01-02",
      loanEndDate: "2023-12-31",
      loanInterest: "30,000,000",
    });
    expect(benefits(r)).toEqual([16_000_000, 15_912_328]);
    expect(r.steps.some((s) => s.label.includes("적정이자율(4.6%) 적용 연 증여이익"))).toBe(true);
  });

  it("[FLR-7] 단건(기간 미입력)은 증여일 율 — 2015-05-01 → 85M · 2026-01-01 → 46M", async () => {
    expect((await viaRoute({ giftDate: "2015-05-01" })).value).toBe(85_000_000);
    expect((await viaRoute({ giftDate: "2026-01-01" })).value).toBe(46_000_000);
  });
});
