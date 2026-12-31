/**
 * anchor: 납부지연가산세 산정기간의 끝일 — 「국세기본법」 §47의4①1호 시행본별 (별지 제9호 리뷰 N-04, 2026-12-25)
 *
 * 원문(KoreanLaw 실독):
 *  · 2026.6.30.까지 시행본 「법정납부기한의 다음 날부터 납부일까지의 기간」(2019년까지는 「자진납부일 또는 납세고지일까지」)
 *  · 2026.7.1. 시행본 「납부고지일(… 그 납부일)의 전날까지의 기간」
 *  · 2027.1.1. 시행본 「납부고지일의 전날(… 그 납부일)까지의 기간」 — 부칙 §5① 「시행 이후 법정납부기한이 도래하는 경우부터」
 * 기한 2026.6.30. 이전 + 납부 2026.7.1. 이후는 부칙이 직접 정하지 않는다 → 전날까지 + 확인 필요(사용자 결정 Q-11).
 */
import { describe, expect, it } from "vitest";
import {
  LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE,
  latePaymentPeriodNotice,
  resolveLatePaymentPeriod,
} from "@/lib/tax-engine/late-payment-period";
import {
  calculateDelayedPaymentPenalty,
  formatDelayedPaymentFormula,
} from "@/lib/tax-engine/transfer-tax-penalty";
import { calcInheritanceGiftLatePayment } from "@/lib/tax-engine/inheritance-gift-penalty";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { computeAmendment } from "@/lib/tax-engine/transfer-tax-amendment";
import { computeLocalDelayedPenalty } from "@/lib/tax-engine/transfer-tax-local-income-penalty";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { EXAMPLE_INPUT } from "./inheritance/fixtures/comprehensive-case-pdf.fixture";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const UNPAID = 500_000_000; // 하루치 = 5억 × 10만분의 22 = 110,000
const late = (paymentDeadline: string, actualPaymentDate: string) =>
  calculateDelayedPaymentPenalty({
    unpaidTax: UNPAID,
    paymentDeadline: D(paymentDeadline),
    actualPaymentDate: D(actualPaymentDate),
  });

describe("LPE-1 세 시기의 끝일", () => {
  it.each([
    // [기한, 납부일, 일수, 가산세, 끝일 규칙]
    ["2025-07-31", "2025-07-31", 0, 0, "payment_day"], // 기한 당일 납부
    ["2025-07-31", "2025-08-01", 1, 110_000, "payment_day"],
    ["2025-07-31", "2025-08-20", 20, 2_200_000, "payment_day"],
    ["2026-05-31", "2026-06-30", 29, 3_190_000, "payment_day"], // 5/31 일 → §5① 6/1
    ["2026-07-31", "2026-08-01", 0, 0, "day_before_payment"],
    ["2026-07-31", "2026-08-10", 9, 990_000, "day_before_payment"],
    ["2026-12-31", "2027-01-10", 9, 990_000, "day_before_payment"], // 기한이 2026년 — 납부가 2027년이어도 종전 문언
    ["2027-03-31", "2027-04-01", 1, 110_000, "payment_day"],
    ["2027-03-31", "2027-04-10", 10, 1_100_000, "payment_day"],
  ] as const)("기한 %s · 납부 %s → %i일", (deadline, paid, days, amount, endRule) => {
    const r = late(deadline, paid);
    expect(r.elapsedDays).toBe(days);
    expect(r.delayedPaymentPenalty).toBe(amount);
    expect(r.endRule).toBe(endRule);
  });

  it("경계 — 납부일 6/30과 7/1은 규칙만 바뀌어 같은 일수다 · 역상 기한 2027-01-01은 1/4로 늘어 납부일까지다", () => {
    expect(late("2026-06-15", "2026-06-30").elapsedDays).toBe(15);
    expect(late("2026-06-15", "2026-07-01").elapsedDays).toBe(15);
    expect(late("2026-06-15", "2026-07-02").elapsedDays).toBe(16);
    // 역상 기한 2027-01-01(신정) → §5① 2027-01-04(월). 연장 전·후 기한의 규칙이 갈리는 날짜는 없다(6/30·12/31이 평일)
    const p = resolveLatePaymentPeriod(D("2027-01-01"), D("2027-01-10"));
    expect(iso(p.deadline.end)).toBe("2027-01-04");
    expect([p.endRule, p.days]).toEqual(["payment_day", 6]);
  });

  it("구간 일수 합 = 산정일수, 산식 문구가 끝일을 말한다", () => {
    const r = late("2026-07-31", "2026-08-10");
    expect(r.breakdown.reduce((s, b) => s + b.days, 0)).toBe(r.elapsedDays);
    expect(r.steps[0].formula).toContain("납부일 전날까지");
    expect(late("2025-07-31", "2025-08-20").steps[0].formula).toContain("다음날부터 납부일까지");
  });
});

describe("LPE-2 부칙이 정하지 않은 건 — 확인 필요 고지", () => {
  it.each([
    ["2026-06-30", "2026-07-01", true],
    ["2025-07-31", "2026-08-10", true],
    ["2026-06-30", "2026-06-30", false],
    ["2025-07-31", "2026-06-30", false],
    ["2026-07-31", "2026-08-10", false],
    ["2027-03-31", "2027-04-10", false],
  ])("기한 %s · 납부 %s → 고지 %s", (deadline, paid, expected) => {
    expect(late(deadline, paid).notice).toBe(expected ? LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE : undefined);
    expect(latePaymentPeriodNotice(deadline, paid)).toBe(expected ? LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE : undefined);
  });

  it("화면 경고는 두 날짜를 다 적었을 때만 · 납부일이 비면 엔진 결과가 오늘 기준으로 알린다", () => {
    expect(latePaymentPeriodNotice("2025-07-31", "")).toBeUndefined();
    expect(latePaymentPeriodNotice("", "2026-08-10")).toBeUndefined();
    const today = calculateDelayedPaymentPenalty({ unpaidTax: UNPAID, paymentDeadline: D("2025-07-31") });
    expect(today.notice).toBe(LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE);
  });

  it("미납세액이 0이면 고지도 없다", () => {
    const r = calculateDelayedPaymentPenalty({
      unpaidTax: 0,
      paymentDeadline: D("2025-07-31"),
      actualPaymentDate: D("2026-08-10"),
    });
    expect(r.notice).toBeUndefined();
  });

  it("산식은 숫자만 적는다 — 고지는 결과 warnings로 간다(`penalty-notice-wiring.anchor.test.tsx`)", () => {
    expect(formatDelayedPaymentFormula(late("2025-07-31", "2026-08-10"))).not.toContain("확인 필요");
    expect(formatDelayedPaymentFormula(late("2021-12-01", "2026-08-10"))).not.toContain("확인 필요");
    expect(formatDelayedPaymentFormula(late("2025-07-31", "2025-08-20"))).toBe("미납세액 500,000,000 × 20일 × 0.0220%");
  });
});

describe("LPE-3 세목별 배선", () => {
  const FP = { filingStatus: "on_time" as const, unpaidTax: UNPAID, paymentDeadline: "2025-07-31", actualPaymentDate: "2026-08-10" };

  it("상속 — 결과 상세와 주의 사항(result.warnings)에 고지가 실린다", () => {
    const r = calcInheritanceTax({ ...EXAMPLE_INPUT, filingPenalty: FP });
    expect(r.latePaymentPenaltyDetail?.endRule).toBe("day_before_payment");
    expect(r.warnings.filter((w) => w === LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE)).toHaveLength(1);
    expect(r.warnings).toContain(LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE);
    const plain = calcInheritanceTax({ ...EXAMPLE_INPUT, filingPenalty: { ...FP, actualPaymentDate: "2025-08-20" } });
    expect(plain.warnings).not.toContain(LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE);
  });

  it("증여 — 주의 사항에 고지가 실린다", () => {
    const r = calcGiftTax({
      giftDate: "2025-01-01",
      donorRelation: "lineal_descendant",
      donor: "mother",
      giftItems: [{ id: "g1", category: "real_estate_apartment", name: "재산", marketValue: 1_000_000_000 }],
      priorGiftsWithin10Years: [],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" },
      creditInput: { isFiledOnTime: true },
      filingPenalty: { ...FP, paymentDeadline: "2025-04-30" },
    } as GiftTaxInput);
    expect(r.warnings).toContain(LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE);
  });

  it("상속·증여 산정 함수도 2027년 기한이면 납부일까지 센다", () => {
    const r = calcInheritanceGiftLatePayment({ filingStatus: "on_time", unpaidTax: UNPAID, paymentDeadline: "2027-03-31", actualPaymentDate: "2027-04-10" });
    expect([r.elapsedDays, r.penalty, r.endRule]).toEqual([10, 1_100_000, "payment_day"]);
  });

  it("양도세 수정신고 — 결과가 고지를 echo한다", () => {
    const r = computeAmendment(
      {
        originalDeterminedTax: 30_000_000,
        applyUnderReportingPenalty: false,
        underReportingReason: "normal",
        underReductionMode: "none",
        applyLatePaymentPenalty: true,
        statutoryFilingDeadline: D("2025-05-31"),
        amendedPaymentDate: D("2026-08-10"),
      } as unknown as Parameters<typeof computeAmendment>[0],
      50_000_000,
    );
    expect(r.latePaymentNotice).toBe(LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE);
  });

  it("지방소득세는 바뀌지 않는다 — 지방세기본법 §55는 자진납부일까지", () => {
    const r = computeLocalDelayedPenalty({ unpaidLocalTax: 50_000_000, nationalDeadline: D("2026-07-31"), paymentDate: D("2026-10-10") });
    // 지방 기한 2026-09-30 → 10/1 ~ 10/10 = 10일
    expect(r.days).toBe(10);
  });
});
