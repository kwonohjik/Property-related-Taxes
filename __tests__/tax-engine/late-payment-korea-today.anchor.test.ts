/**
 * anchor: 납부일을 비우면 **한국 날짜**의 오늘까지 센다 (별지 제9호 리뷰 N-42, 2026-12-25)
 *
 * 종전에는 `new Date()`를 UTC 달력으로 잘라 한국 0~9시에 하루 적었다. 서버는 UTC로 돌아 로컬 달력으로도 풀리지 않는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateDelayedPaymentPenalty } from "@/lib/tax-engine/transfer-tax-penalty";
import { calcInheritanceGiftLatePayment } from "@/lib/tax-engine/inheritance-gift-penalty";
import { computeStockLatePaymentPenalty, stockLatePaymentPeriodNotice } from "@/lib/tax-engine/stock-transfer/stock-transfer-finalize";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const ORIGINAL_TZ = process.env.TZ;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe("서버 시간대와 무관하다", () => {
  it.each(["UTC", "Asia/Seoul", "America/New_York"])("[%s] 한국 0시에 하루가 는다", (tz) => {
    process.env.TZ = tz;
    const daysAt = (now: string) => {
      vi.setSystemTime(new Date(now));
      return calculateDelayedPaymentPenalty({ unpaidTax: 1_000_000, paymentDeadline: D("2026-09-30") }).elapsedDays;
    };
    expect([daysAt("2026-12-24T14:59:59Z"), daysAt("2026-12-24T15:00:00Z"), daysAt("2026-12-25T00:10:00Z")]).toEqual([84, 85, 85]);
  });
});

describe("미납 4억 · 기한 2026-09-30 · 납부일 빈칸 — 전날(12/24)까지 85일 7,480,000", () => {
  it.each([
    ["한국 8:10", "2026-12-24T23:10:00Z"],
    ["한국 9:10", "2026-12-25T00:10:00Z"],
    ["한국 23:50", "2026-12-25T14:50:00Z"],
  ])("%s", (_label, now) => {
    vi.setSystemTime(new Date(now));
    const transfer = calculateDelayedPaymentPenalty({ unpaidTax: 400_000_000, paymentDeadline: D("2026-09-30") });
    expect([transfer.elapsedDays, transfer.delayedPaymentPenalty]).toEqual([85, 7_480_000]);
    const inherit = calcInheritanceGiftLatePayment({ filingStatus: "on_time", unpaidTax: 400_000_000, paymentDeadline: "2026-09-30" });
    expect([inherit.elapsedDays, inherit.penalty]).toEqual([85, 7_480_000]);
    expect(computeStockLatePaymentPenalty({ unpaidTax: 400_000_000, paymentDeadline: D("2026-09-30") } as never)).toBe(7_480_000);
  });

  it("주식 끝일 고지도 한국 날짜로 판정한다 — 한국 2026-07-01 0시부터 확인 필요", () => {
    const input = { unpaidTax: 1_000_000, paymentDeadline: D("2026-05-29") } as never;
    vi.setSystemTime(new Date("2026-06-30T14:59:00Z"));
    expect(stockLatePaymentPeriodNotice(input)).toBeUndefined();
    vi.setSystemTime(new Date("2026-06-30T15:00:00Z"));
    expect(stockLatePaymentPeriodNotice(input)).toContain("확인 필요");
  });
});
