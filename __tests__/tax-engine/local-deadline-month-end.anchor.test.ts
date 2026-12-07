/**
 * 양도소득 개인지방소득세 신고·납부기한 「국세 기한에 2개월을 더한 날」(지방세법 §103의5①·§103의7①,
 * 국세 기한 2020-03-01 이후) — 국세 기한이 말일이면 2개월 뒤 달의 말일이다(2026-12-07 사용자 결정).
 * 종전에는 응당일이라 2.28. → 4.28. · 6.30. → 8.30. · 11.30. → 1.30.이었다.
 * 그 뒤 토·일·공휴일이면 다음 날(지방세기본법 §24①).
 */
import { describe, expect, it } from "vitest";
import { computeLocalDelayedPenalty, localDeadlineOf } from "@/lib/tax-engine/transfer-tax-local-income-penalty";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("지방 기한 = 국세 기한 + 2개월 (말일이면 말일)", () => {
  it.each([
    ["2025-02-28", "2025-04-30", false], // 종전 4.28.
    ["2024-02-29", "2024-04-30", false], // 윤년 · 종전 4.29.
    ["2024-11-30", "2025-01-31", false], // 종전 1.30.
    ["2024-06-30", "2024-09-02", true], // 8.31.(토) → 9.2. · 종전 8.30.(금)
    ["2025-04-30", "2025-06-30", false], // 원래 같았다
    ["2025-03-15", "2025-05-15", false], // 말일이 아니면 응당일
    ["2019-11-30", "2019-12-02", true], // 2020-03-01 전 — 국세 기한 그대로(11.30. 토 → 12.2.)
  ])("LDM-1 국세 %s → 지방 %s (연장 %s)", (national, local, extended) => {
    const r = localDeadlineOf(D(national));
    expect(iso(r.end)).toBe(local);
    expect(r.extended).toBe(extended);
  });

  it("LDM-2 납부지연 — 국세 기한 2025-02-28 · 미납 100만원 · 5/31 납부: 5/1부터 31일", () => {
    const r = computeLocalDelayedPenalty({
      unpaidLocalTax: 1_000_000,
      nationalDeadline: D("2025-02-28"),
      paymentDate: D("2025-05-31"),
    });
    expect(r.localDeadline).toBe("2025-04-30");
    expect(r.days).toBe(31); // 종전 33일(4.29.부터)
    expect(r.penalty).toBe(6_820); // 1,000,000 × 31 × 22/100,000 · 종전 7,260
  });

  it("LDM-3 4/30 납부는 기한 내 — 납부지연 0", () => {
    const r = computeLocalDelayedPenalty({
      unpaidLocalTax: 1_000_000,
      nationalDeadline: D("2025-02-28"),
      paymentDate: D("2025-04-30"),
    });
    expect(r.days).toBe(0);
    expect(r.penalty).toBe(0);
  });
});
