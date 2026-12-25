/**
 * anchor: 기한 후 신고 무신고가산세 감면 — 「국세기본법」 §48②2호 (별지 제9호 리뷰 N-07·N-44·N-45·N-46, 2026-12-25)
 *
 * 원문(KoreanLaw 실독):
 *  · 2027.1.1. 시행본 가목 「1주일 이내 … 100분의 75」, 나목 「1주일 초과 1개월 이내 … 100분의 50」 — 부칙 §6 「시행 이후 기한 후 신고를 하는 경우부터」
 *  · 2011.1.1. 시행본(MST 109447) 나목 「1개월 초과 6개월 이내에 기한 후 신고ㆍ납부를 한 경우 … 100분의 20」 — 부칙 §5
 *  · 「결정할 것을 미리 알고 … 제외한다」는 2012.1.1. 시행본부터 — 부칙 §7
 *  · 「신고ㆍ납부」 요건은 2011.1.1.~2014.12.31. 신고분 — 2014.12.23. 개정 부칙 §8
 */
import { describe, expect, it } from "vitest";
import {
  LATE_FILING_PAYMENT_REQUIRED_NOTICE,
  lateFilingReductionRequiresPayment,
  resolveLateFilingReduction,
} from "@/lib/tax-engine/late-filing-reduction";
import { reductionPeriodEndWeeks } from "@/lib/tax-engine/civil-period";
import { calcInheritanceGiftFilingPenalty } from "@/lib/tax-engine/inheritance-gift-penalty";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  calculateTransferTaxPenalty,
  formatFilingPenaltyFormula,
} from "@/lib/tax-engine/transfer-tax-penalty";
import { transferPenaltyNotices } from "@/lib/tax-engine/transfer-tax-penalty-format";
import { EXAMPLE_INPUT } from "./inheritance/fixtures/comprehensive-case-pdf.fixture";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const reduce = (
  deadline: string,
  filed: string,
  o: Partial<Parameters<typeof resolveLateFilingReduction>[0]> = {},
) => resolveLateFilingReduction({ statutoryDeadline: deadline, actualFilingDate: filed, ...o });

describe("LFR-1 2027.1.1. 이후 신고분 — 1주일 이내 75%", () => {
  it.each([
    ["2026-12-31", "2027-01-04", 0.75], // 기한은 2026년 — 신고일로 가른다
    ["2026-12-31", "2027-01-07", 0.75], // 7일째
    ["2026-12-31", "2027-01-08", 0.5],
    ["2026-12-31", "2027-02-01", 0.5], // 1/31 일 → 민법 §161 2/1
    ["2026-12-31", "2027-02-02", 0.3],
    ["2026-12-31", "2027-03-31", 0.3],
    ["2026-12-31", "2027-04-01", 0.2],
    ["2026-12-31", "2027-06-30", 0.2],
    ["2026-12-31", "2027-07-01", 0],
    ["2026-11-30", "2026-12-04", 0.5], // 2026년 신고는 1주일 안이어도 50%
    ["2026-12-28", "2026-12-31", 0.5], // 시행 전날
    ["2026-12-28", "2027-01-01", 0.75], // 시행일
  ])("기한 %s · 신고 %s → %d", (deadline, filed, rate) => {
    expect(reduce(deadline, filed).rate).toBe(rate);
  });

  it("1주일의 마지막 날이 공휴일이면 그 다음날까지(민법 §161)", () => {
    // 기한 2027-02-26(금) + 7일 = 3/5(금) — 평일 / 기한 2027-02-22(월) + 7일 = 3/1(삼일절) → 3/2
    expect(reductionPeriodEndWeeks(D("2027-02-26"), 1).toISOString().slice(0, 10)).toBe("2027-03-05");
    expect(reductionPeriodEndWeeks(D("2027-02-22"), 1).toISOString().slice(0, 10)).toBe("2027-03-02");
    expect(reduce("2027-02-22", "2027-03-02").rate).toBe(0.75);
    expect(reduce("2027-02-22", "2027-03-03").rate).toBe(0.5);
  });

  it("보고서 재현 — 결정세액 323,714,285원 무신고가산세 64,742,857원에 75% 감면", () => {
    const r = calcInheritanceGiftFilingPenalty(323_714_285, {
      filingStatus: "late",
      statutoryDeadline: "2026-12-31",
      actualFilingDate: "2027-01-07",
    });
    expect(r.grossPenalty).toBe(64_742_857);
    expect(r.reductionRate).toBe(0.75);
    expect(r.reductionAmount).toBe(48_557_142); // floor(64,742,857 × 75%)
    expect(r.filingPenalty).toBe(16_185_715);
  });

  it("「미리 알고」 신고면 1주일 이내여도 감면이 없다", () => {
    expect(reduce("2026-12-31", "2027-01-04", { priorAssessmentNotified: true }).rate).toBe(0);
  });
});

describe("LFR-2 양도세 예정신고 — §48②3호라목이 「제2호에도 불구하고」 50%", () => {
  it("1주일 이내라도 확정신고기한 전이면 라목 50% + 확인 필요 고지", () => {
    const r = reduce("2027-04-30", "2027-05-04", { finalReturnDeadline: "2028-05-31" });
    expect(r.rate).toBe(0.5);
    expect(r.ruleRef).toContain("§48②3호라목");
    expect(r.notice).toContain("1주일 이내 75%");
  });
  it("1주일이 지났거나 2026년 신고면 고지가 없다", () => {
    expect(reduce("2027-04-30", "2027-05-20", { finalReturnDeadline: "2028-05-31" }).notice).toBeUndefined();
    expect(reduce("2026-11-30", "2026-12-04", { finalReturnDeadline: "2027-05-31" }).notice).toBeUndefined();
  });
});

describe("LFR-3 「결정할 것을 미리 알고」 배제는 2012.1.1. 이후 신고분부터", () => {
  it.each([
    ["2009-11-30", "2009-12-15", 0.5],
    ["2011-06-30", "2011-07-20", 0.5],
    ["2011-11-30", "2011-12-31", 0.5], // 시행 전날
    ["2011-12-15", "2012-01-01", 0], // 시행일
    ["2011-12-31", "2012-01-10", 0],
    ["2025-05-31", "2025-06-10", 0],
  ])("기한 %s · 신고 %s → %d", (deadline, filed, rate) => {
    expect(reduce(deadline, filed, { priorAssessmentNotified: true }).rate).toBe(rate);
  });
});

describe("LFR-4 2011~2014년 신고분 — 「기한 후 신고ㆍ납부」 요건", () => {
  const unpaid = (paidOn?: string, amount = 438_000_000) => ({ unpaid: { amount, paidOn } });

  it("보고서 재현 — 2013-10-20 신고, 전액 미납(2014-09-30 납부) → 감면 없음", () => {
    const r = reduce("2013-09-30", "2013-10-20", unpaid("2014-09-30"));
    expect(r.rate).toBe(0);
    expect(r.notice).toContain(LATE_FILING_PAYMENT_REQUIRED_NOTICE);
  });

  it.each([
    ["신고일에 납부", "2013-10-20", 0.5, false],
    ["신고 전 납부", "2013-10-10", 0.5, false],
    ["1개월 안에 납부까지 마침", "2013-10-29", 0.5, true],
    ["1개월 지나 6개월 안에 납부", "2013-12-20", 0.2, true],
    ["6개월 지나 납부", "2014-04-01", 0, true],
    ["아직 미납", undefined, 0, true],
  ] as const)("%s (%s) → %d · 고지 %s", (_label, paidOn, rate, noticed) => {
    const r = reduce("2013-09-30", "2013-10-20", unpaid(paidOn));
    expect(r.rate).toBe(rate);
    expect(r.notice !== undefined).toBe(noticed);
  });

  it("미납 입력이 없으면 신고일에 낸 것으로 보고 감면하되 알린다 · 직접 입력 0(완납)이면 알리지 않는다", () => {
    const none = reduce("2013-09-30", "2013-10-20");
    expect(none.rate).toBe(0.5);
    expect(none.notice).toContain("확인 필요");
    const paid = reduce("2013-09-30", "2013-10-20", unpaid(undefined, 0));
    expect([paid.rate, paid.notice]).toEqual([0.5, undefined]);
  });

  it("요건이 없는 시기(2010년·2015년 이후)는 미납이어도 감면한다", () => {
    expect(reduce("2010-05-31", "2010-06-10", unpaid(undefined))).toMatchObject({ rate: 0.5 });
    expect(reduce("2014-12-31", "2015-01-10", unpaid(undefined))).toMatchObject({ rate: 0.5 });
    expect(reduce("2025-05-31", "2025-06-10", unpaid(undefined)).notice).toBeUndefined();
    expect(["2010-12-31", "2011-01-01", "2014-12-31", "2015-01-01", ""].map(lateFilingReductionRequiresPayment)).toEqual([
      false, true, true, false, false,
    ]);
  });

  it("신고만으로도 6개월이 지났으면 납부 요건 고지를 싣지 않는다", () => {
    expect(reduce("2013-03-31", "2013-12-20", unpaid(undefined)).notice).toBeUndefined();
  });

  it("상속 — 미납 입력이 감면을 막고 주의 사항에 고지가 실린다", () => {
    const base = { ...EXAMPLE_INPUT, creditInput: { ...EXAMPLE_INPUT.creditInput, isFiledOnTime: false } };
    const fp = { filingStatus: "late" as const, statutoryDeadline: "2013-09-30", actualFilingDate: "2013-10-20" };
    const paid = calcInheritanceTax({ ...base, filingPenalty: fp });
    const owed = calcInheritanceTax({
      ...base,
      filingPenalty: { ...fp, unpaidTax: 100_000_000, paymentDeadline: "2013-09-30", actualPaymentDate: "2014-09-30" },
    });
    expect(paid.filingPenaltyDetail?.reductionRate).toBe(0.5);
    expect(owed.filingPenaltyDetail?.reductionRate).toBe(0);
    for (const r of [paid, owed]) {
      expect(r.warnings.some((w) => w.startsWith(LATE_FILING_PAYMENT_REQUIRED_NOTICE))).toBe(true);
    }
  });

  it("양도 — 납부지연 입력의 미납세액·납부일이 감면 판정에 닿고, 고지는 산식이 아니라 결과 경고로 간다", () => {
    const filing = {
      determinedTax: 100_000_000, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0,
      interestSurcharge: 0, filingType: "none" as const, penaltyReason: "normal" as const,
      lateFiling: { statutoryDeadline: "2013-09-30", actualFilingDate: "2013-10-20", finalReturnDeadline: "2014-05-31" },
    };
    const run = (actualPaymentDate: string) =>
      calculateTransferTaxPenalty({
        filing,
        delayedPayment: { unpaidTax: 100_000_000, paymentDeadline: D("2013-09-30"), actualPaymentDate: D(actualPaymentDate) },
      });
    const paid = run("2013-10-20");
    expect(paid.filingPenalty!.filingPenalty).toBe(10_000_000);
    expect(transferPenaltyNotices({ penaltyDetail: paid })).toEqual([]);
    const owed = run("2014-09-30");
    expect(owed.filingPenalty!.filingPenalty).toBe(20_000_000);
    expect(formatFilingPenaltyFormula(owed.filingPenalty!)).not.toContain("확인 필요");
    const [notice] = transferPenaltyNotices({ penaltyDetail: owed });
    expect(notice).toContain("신고서 제출과 동시에 납부하도록 정해");
  });
});
