/**
 * 키움 route 실행 — Q-21 연말 휴장일(1개월·전후 2개월) · ST-20 거래정지 차단 범위
 *
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §1.5 · §2.3 · §5
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const { stockInfo, dailyChart } = vi.hoisted(() => ({ stockInfo: vi.fn(), dailyChart: vi.fn() }));
vi.mock("@/lib/kiwoom/tr/ka10001", () => ({ fetchStockInfo: stockInfo }));
vi.mock("@/lib/kiwoom/tr/ka10081", () => ({ fetchDailyChart: dailyChart }));

import { POST as transfer1Month } from "@/app/api/kiwoom/transfer-1month/route";
import { POST as postListing1Month } from "@/app/api/kiwoom/post-listing-1month/route";
import { POST as valuation2Month } from "@/app/api/kiwoom/valuation-2month/route";
import { __resetKiwoomCache } from "@/lib/kiwoom/cache";

/** from ~ to의 평일 중 closed가 아닌 날 */
function quotes(from: string, to: string, close: (iso: string) => number) {
  const out: { date: string; close: number }[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    const d = new Date(t);
    const date = d.toISOString().slice(0, 10);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push({ date, close: close(date) });
  }
  return out;
}

function meta(over: Record<string, unknown> = {}) {
  stockInfo.mockResolvedValue({
    stockCode: "111111",
    stockName: "가나",
    marketType: "KOSDAQ",
    marketCap: 1,
    listedShares: 1,
    tradingHalt: false,
    adminIssue: false,
    ...over,
  });
}

async function call(post: (r: Request) => Promise<Response>, body: unknown) {
  const res = await post(new Request("http://t", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}

beforeEach(() => {
  __resetKiwoomCache();
  vi.clearAllMocks();
  meta();
});

describe("Q-21 — 휴장일 표 밖의 해(2015)도 12-29·30 종가를 평균에 넣는다", () => {
  it("G16-1 기준일 2015-12-31 → 11-30~12-30 · 22일 · 11,000", async () => {
    dailyChart.mockResolvedValue(
      quotes("2015-11-01", "2015-12-30", (d) => (d === "2015-12-25" ? 0 : /-12-(29|30)$/.test(d) ? 21_000 : 10_000)),
    );
    const { status, json } = await call(transfer1Month, { stockCode: "111111", baseDate: "2015-12-31" });
    expect(status).toBe(200);
    expect([json.anchorDate, json.slotDates[0], json.slotDates.at(-1)]).toEqual(["2015-12-30", "2015-11-30", "2015-12-30"]);
    expect([json.tradingDays, json.average]).toEqual([22, 11_000]); // (20×10,000 + 2×21,000) ÷ 22
  });
});

describe("Q-21 — 상속·증여 전후 2개월 (모든 날 80,000원, 12-29·30만 50,000원)", () => {
  it.each([
    ["2025-12-31", "2025-12-30", 78_888, 81], // 기산일 종가는 앞뒤 두 번: 6,390,000 ÷ 81
    ["2024-12-30", "2024-12-30", 79_259, 81],
    ["2026-01-15", "2026-01-15", 79_240, 79],
    ["2026-02-20", "2026-02-20", 79_240, 79],
    ["2025-11-05", "2025-11-05", 79_230, 78],
  ])("평가기준일 %s → 기산일 %s · %i원 · %i일", async (valuationDate, anchor, average, days) => {
    dailyChart.mockResolvedValue(
      quotes("2024-09-01", "2026-06-30", (d) => (/-12-(29|30)$/.test(d) ? 50_000 : 80_000)),
    );
    const { json } = await call(valuation2Month, { stockCode: "111111", valuationDate });
    expect([json.resolvedAnchor, json.average, json.tradingDays]).toEqual([anchor, average, days]);
  });
});

describe("ST-20 — 거래정지·관리종목 차단은 영 §165③이 적용되는 시장에만", () => {
  beforeEach(() => dailyChart.mockResolvedValue(quotes("2026-04-01", "2026-07-31", () => 10_000)));
  const transfer = { stockCode: "111111", baseDate: "2026-06-01" };

  it.each([
    ["관리종목", { adminIssue: true }],
    ["거래정지", { tradingHalt: true }],
  ])("G20-1 코스피 %s, 양도일 쪽 → 200과 평균", async (_l, flag) => {
    meta({ marketType: "KOSPI", ...flag });
    const { status, json } = await call(transfer1Month, transfer);
    expect([status, json.average, json.currentTradingHalt]).toEqual([200, 10_000, true]);
  });

  it.each(["KOSDAQ", "KONEX", "UNKNOWN"])("G20-2 %s 관리종목, 양도일 쪽 → 409 유지", async (marketType) => {
    meta({ marketType, adminIssue: true });
    expect((await call(transfer1Month, transfer)).status).toBe(409);
  });

  it.each(["KOSPI", "KOSDAQ", "KONEX"])("G20-3 %s 관리종목, 상장 후 1개월 → 200 · 안내 플래그", async (marketType) => {
    meta({ marketType, adminIssue: true });
    const { status, json } = await call(postListing1Month, { stockCode: "111111", listingDate: "2026-06-02" });
    expect([status, json.average, json.currentTradingHalt]).toEqual([200, 10_000, true]);
  });

  it("G20-3 짝 — 정상 종목은 플래그가 꺼진다", async () => {
    const { json } = await call(postListing1Month, { stockCode: "111111", listingDate: "2026-06-02" });
    expect(json.currentTradingHalt).toBe(false);
  });

  it("상속·증여 전후 2개월은 코스피도 409 그대로 — 상증령 §52의2③이 직접 적용된다", async () => {
    meta({ marketType: "KOSPI", adminIssue: true });
    expect((await call(valuation2Month, { stockCode: "111111", valuationDate: "2026-06-01" })).status).toBe(409);
  });
});
