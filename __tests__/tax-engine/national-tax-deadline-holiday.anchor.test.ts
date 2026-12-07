/**
 * Anchor — 국세기본법 §5① 신고·납부 기한의 토요일·일요일·공휴일·근로자의 날 연장
 *
 * 「신고 … 납부 … 에 관한 기한이 다음 각 호의 어느 하나에 해당하는 경우에는 그 다음날을 기한으로 한다」
 * (1. 토요일 및 일요일 2. 공휴일 및 대체공휴일 3. 근로자의 날·노동절). 2006.4.28. 전(법률 제7032호
 * 시행본)은 ① 공휴일만, ② 납부기한만 근로자의 날 — 토요일 없음(KoreanLaw 실독 2026-12-07).
 *
 * 국세청 증여세 안내 예시: 「증여일 2021.4.10. → 신고기한 2021.7.31.이나 토요일이라 2021.8.2.」.
 *
 * 수치 영향(실측 2026-12-07, 종전 → 수정):
 *  · 2021-04-10 증여 · 8/2 신고 — 종전 기한후신고(감면 50% · 무신고 1억 × 20% × 50% = 10,000,000) → 기한 내(0)
 *  · 2021-04-10 증여 · 9/2 신고 — 종전 1개월 초과(30% → 14,000,000) → 8/2부터 1개월 이내(50% → 10,000,000)
 *  · 미납 1천만 · 기한 2024-08-31(토) · 10/1 납부 — 종전 30일 66,000 → 28일 61,600
 */
import { describe, it, expect } from "vitest";
import { nationalTaxDeadlineEnd } from "@/lib/tax-engine/civil-period";
import { resolveLateFilingReduction } from "@/lib/tax-engine/late-filing-reduction";
import { calculateDelayedPaymentPenalty } from "@/lib/tax-engine/transfer-tax-penalty";
import { calcInheritanceGiftFilingPenalty } from "@/lib/tax-engine/inheritance-gift-penalty";
import { isFilingOverdue } from "@/lib/calc/filing-deadline";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);

describe("nationalTaxDeadlineEnd — 연장 사유·연혁", () => {
  it.each([
    ["2021-07-31", "filing", "2021-08-02", "토요일 → 월요일"],
    ["2026-05-31", "filing", "2026-06-01", "일요일"],
    ["2023-09-30", "filing", "2023-10-04", "토(추석)·일·10/2 임시공휴일·10/3 개천절"],
    ["2024-05-01", "filing", "2024-05-02", "근로자의 날(2006.4.28. 이후 신고기한도)"],
    ["2025-04-30", "filing", "2025-04-30", "평일 — 연장 없음"],
    ["2005-05-28", "filing", "2005-05-28", "2006.4.28. 전 토요일은 연장 사유 아님"],
    ["2005-05-29", "filing", "2005-05-30", "2006.4.28. 전에도 일요일(공휴일)은 연장"],
    ["2004-05-01", "filing", "2004-05-01", "2006.4.28. 전 신고기한의 근로자의 날(토)은 연장 아님"],
    ["2003-05-01", "payment", "2003-05-02", "2006.4.28. 전에도 납부기한은 근로자의 날 연장(§5② 당시)"],
    ["2003-05-01", "filing", "2003-05-01", "2006.4.28. 전 신고기한은 근로자의 날 연장 없음"],
  ] as const)("%s (%s) → %s · %s", (cal, kind, expected, _why) => {
    void _why;
    expect(iso(nationalTaxDeadlineEnd(d(cal), kind).end)).toBe(expected);
  });
});

describe("기한후신고 감면 (§48②2호) — 연장된 기한 기준 · 「N개월 이내」는 만료 월의 말일", () => {
  const run = (filing: string) =>
    resolveLateFilingReduction({ statutoryDeadline: "2021-07-31", actualFilingDate: filing });

  it("NTD-1 국세청 예시 — 7/31(토) 기한, 8/2 신고는 기한 내라 기한후신고가 아니다", () => {
    expect(run("2021-08-02").rate).toBe(0);
    expect(calcInheritanceGiftFilingPenalty(100_000_000, {
      filingStatus: "late", statutoryDeadline: "2021-07-31", actualFilingDate: "2021-08-02",
    }).reductionRate).toBe(0);
  });

  it("NTD-2 9/2 신고 — 연장된 기한 8/2부터 1개월 이내라 50%", () => {
    expect(run("2021-09-02").rate).toBe(0.5);
    expect(run("2021-09-03").rate).toBe(0.3);
    const r = calcInheritanceGiftFilingPenalty(100_000_000, {
      filingStatus: "late", statutoryDeadline: "2021-07-31", actualFilingDate: "2021-09-02",
    });
    expect(r.filingPenalty).toBe(10_000_000);
  });

  it("NTD-3 평일 말일 기한 4/30 — 1개월 이내 = 5/31(만료 월의 말일, 민법 §157·§160) · 토요일이라 6/2(§161)", () => {
    const r = (f: string) => resolveLateFilingReduction({ statutoryDeadline: "2025-04-30", actualFilingDate: f }).rate;
    expect(r("2025-05-31")).toBe(0.5);
    expect(r("2025-06-02")).toBe(0.5);
    expect(r("2025-06-03")).toBe(0.3);
  });
});

describe("납부지연가산세 (§47의4) — 연장된 납부기한 다음날부터", () => {
  it("NTD-4 기한 2024-08-31(토) → 9/2 · 10/1 납부 → 9/3~9/30 28일 × 0.022% = 61,600", () => {
    const r = calculateDelayedPaymentPenalty({
      unpaidTax: 10_000_000,
      paymentDeadline: d("2024-08-31"),
      actualPaymentDate: d("2024-10-01"),
    });
    expect(r.elapsedDays).toBe(28);
    expect(r.delayedPaymentPenalty).toBe(61_600);
    expect(r.steps[0].formula).toContain("국세기본법 §5①");
  });

  it("NTD-5 연장된 기한 당일(9/2) 납부 → 0", () => {
    const r = calculateDelayedPaymentPenalty({
      unpaidTax: 10_000_000,
      paymentDeadline: d("2024-08-31"),
      actualPaymentDate: d("2024-09-02"),
    });
    expect(r.delayedPaymentPenalty).toBe(0);
  });
});

describe("양도세 화면 기한 경과 판정", () => {
  it("NTD-6 2024-06-20 양도 → 예정신고기한 8/31(토) — 9/2 신고는 기한 내 · 9/3부터 기한 후", () => {
    expect(isFilingOverdue("2024-06-20", "2024-09-02")).toBe(false);
    expect(isFilingOverdue("2024-06-20", "2024-09-03")).toBe(true);
  });
});

describe("⑧·⑫ — 「기한후신고」인데 신고일이 연장된 기한 이내면 막는다", () => {
  it("NTD-7 증여 폼 ⑧ — 2021-04-10 증여 · 기한후신고일 2021-08-02 → 「기한 내 신고」 안내", async () => {
    const { validateStep } = await import("@/components/calc/gift-tax-form-validate");
    const { INITIAL_FORM } = await import("@/components/calc/gift-tax-form-shared");
    const msg = validateStep(3, { ...INITIAL_FORM, giftDate: "2021-04-10", filingStatus: "late", lateFilingDate: "2021-08-02" });
    expect(msg).toContain("「기한 내 신고」를 선택하세요");
    expect(msg).toContain("2021-08-02");
  }, 30_000); // 폼 모듈 동적 import — 부하가 높으면 기본 5초를 넘긴다

  it("NTD-8 Zod ⑫ — 같은 입력을 API도 막는다 (8/3은 통과)", async () => {
    const { inheritanceGiftFilingPenaltySchema } = await import("@/lib/validators/property-valuation-input");
    const parse = (actualFilingDate: string) =>
      inheritanceGiftFilingPenaltySchema.safeParse({ filingStatus: "late", statutoryDeadline: "2021-07-31", actualFilingDate });
    const bad = parse("2021-08-02");
    expect(bad.success).toBe(false);
    expect(JSON.stringify(bad.error?.issues)).toContain("기한 내 신고");
    expect(parse("2021-08-03").success).toBe(true);
  }, 30_000);
});
