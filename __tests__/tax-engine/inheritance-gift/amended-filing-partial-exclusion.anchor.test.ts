/**
 * anchor: 수정신고 감면(N-39)과 적용제외 금액(N-40) — 「국세기본법」 §48②1호 · §47의3④
 *
 * · §48②1호: 법정신고기한까지 신고한 자가 수정신고하면 **§47의3 가산세만** 기간별로 감면한다.
 *   「경정할 것을 미리 알고」 낸 것은 제외(시행령 §29). 납부지연가산세(§47의4)는 대상이 아니다.
 * · §47의3④: 적용제외는 「이와 관련하여 과소신고하거나 초과신고한 **부분**」에만 적용한다.
 * · 두 칸을 비우면 종전 계산 그대로다.
 *
 * @see docs/review/inheritance-filing-form-2026-12/report.md (N-39 · N-40, Q-12)
 */
import { describe, it, expect } from "vitest";
import {
  calcInheritanceGiftFilingPenalty,
  calcInheritanceGiftLatePayment,
  type InheritanceGiftPenaltyInput,
} from "@/lib/tax-engine/inheritance-gift-penalty";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  buildFilingPenaltyInput,
  type FilingPenaltyFormFields,
} from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceGiftFilingPenaltySchema } from "@/lib/validators/property-valuation-input";
import { EXAMPLE_INPUT } from "../inheritance/fixtures/comprehensive-case-pdf.fixture";

/** 과소신고 납부세액 224,860,000 (= 평가 차이 100,000,000 + 재산 누락 124,860,000) */
const DETERMINED = 324_860_000;
const ERA = { baseDate: "2025-03-10" };

function under(extra: Partial<InheritanceGiftPenaltyInput> = {}): InheritanceGiftPenaltyInput {
  return {
    filingStatus: "on_time",
    isUnderReported: true,
    originalFiledTax: 100_000_000,
    statutoryDeadline: "2025-09-30",
    ...extra,
  };
}
const calc = (extra: Partial<InheritanceGiftPenaltyInput> = {}) =>
  calcInheritanceGiftFilingPenalty(DETERMINED, under(extra), ERA);

describe("N-39 수정신고 감면 — 국세기본법 §48②1호", () => {
  it("수정신고일이 없으면 종전 그대로(감면 0)", () => {
    const r = calc();
    expect(r.filingPenalty).toBe(22_486_000);
    expect(r.reductionRate).toBe(0);
    expect(r.reductionKind).toBeUndefined();
  });

  it.each([
    ["2025-10-31", 0.9, 2_248_600, "1개월 이내"],
    ["2025-11-03", 0.75, 5_621_500, "3개월 이내"],
    ["2026-03-31", 0.5, 11_243_000, "6개월 이내"],
    ["2026-09-30", 0.3, 15_740_200, "1년 이내"],
    ["2027-03-31", 0.2, 17_988_800, "1년 6개월 이내"],
    ["2027-09-30", 0.1, 20_237_400, "2년 이내"],
    ["2027-10-05", 0, 22_486_000, "2년 초과"],
  ])("수정신고일 %s → 감면 %s (%s)", (date, rate, penalty) => {
    const r = calc({ amendedFilingDate: date as string });
    expect(r.grossPenalty).toBe(22_486_000);
    expect(r.reductionRate).toBe(rate);
    expect(r.filingPenalty).toBe(penalty);
    expect(r.reductionKind).toBe(rate ? "amended" : undefined);
  });

  it("「경정할 것을 미리 알고」 낸 수정신고는 감면하지 않는다", () => {
    const r = calc({ amendedFilingDate: "2025-10-31", priorAssessmentNotified: true });
    expect(r.filingPenalty).toBe(22_486_000);
    expect(r.reductionRate).toBe(0);
  });

  it("2020.1.1. 전 수정신고는 종전 표(6개월 50%)", () => {
    const r = calcInheritanceGiftFilingPenalty(
      DETERMINED,
      under({ statutoryDeadline: "2018-09-30", amendedFilingDate: "2018-11-15" }),
      { baseDate: "2018-03-10" },
    );
    expect(r.reductionRate).toBe(0.5);
    expect(r.filingPenalty).toBe(11_243_000);
  });

  it("납부지연가산세에는 감면이 없다", () => {
    const base = under({ unpaidTax: 100_000_000, paymentDeadline: "2025-09-30", actualPaymentDate: "2025-10-31" });
    const a = calcInheritanceGiftLatePayment(base);
    const b = calcInheritanceGiftLatePayment({ ...base, amendedFilingDate: "2025-10-31" });
    expect(a.penalty).toBeGreaterThan(0);
    expect(b.penalty).toBe(a.penalty);
  });
});

describe("N-40 적용제외 금액 — 국세기본법 §47의3④", () => {
  it("금액을 비우면 종전대로 전부 제외(0)", () => {
    const r = calc({ underReportExclusion: "supplementary_valuation" });
    expect(r.filingPenalty).toBe(0);
    expect(r.exclusionApplied).toBe("supplementary_valuation");
  });

  it("해당 금액 분만 제외한다 — (224,860,000 − 100,000,000) × 10%", () => {
    const r = calc({ underReportExclusion: "supplementary_valuation", underReportExclusionAmount: 100_000_000 });
    expect(r.filingPenalty).toBe(12_486_000);
    expect(r.penaltyBase).toBe(124_860_000);
    expect(r.exclusionApplied).toBeUndefined();
    expect(r.partialExclusion).toEqual({
      exclusion: "supplementary_valuation",
      amount: 100_000_000,
      underReported: 224_860_000,
    });
  });

  it("적용제외 뒤 남은 금액에 수정신고 감면", () => {
    const r = calc({
      underReportExclusion: "supplementary_valuation",
      underReportExclusionAmount: 100_000_000,
      amendedFilingDate: "2025-10-31",
    });
    expect(r.grossPenalty).toBe(12_486_000);
    expect(r.filingPenalty).toBe(1_248_600);
  });

  it("과소신고분보다 큰 금액 — 전부 제외하고 알린다", () => {
    const r = calc({ underReportExclusion: "deduction_error", underReportExclusionAmount: 300_000_000 });
    expect(r.filingPenalty).toBe(0);
    expect(r.exclusionApplied).toBe("deduction_error");
    expect((r.eraNotices ?? []).join()).toContain("224,860,000");
  });

  it("부정행위 — 남은 금액을 가목·나목으로 나눈다", () => {
    const r = calc({
      underReportExclusion: "deduction_error",
      underReportExclusionAmount: 100_000_000,
      penaltyReason: "fraudulent",
      fraudulentPortion: 50_000_000,
    });
    expect(r.fraudSplit).toMatchObject({ fraudBase: 50_000_000, normalBase: 74_860_000 });
    expect(r.filingPenalty).toBe(20_000_000 + 7_486_000);
  });

  it("단서로 적용제외가 성립하지 않으면 금액도 쓰지 않는다 (다목 + 부정행위, 2023년 이후)", () => {
    const r = calc({
      underReportExclusion: "supplementary_valuation",
      underReportExclusionAmount: 100_000_000,
      penaltyReason: "fraudulent",
    });
    expect(r.filingPenalty).toBe(89_944_000);
    expect(r.partialExclusion).toBeUndefined();
  });
});

const FIELDS: FilingPenaltyFormFields = {
  lateFilingDate: "",
  priorAssessmentNotified: false,
  isUnderReported: true,
  originalFiledTax: "800000000",
  underReportExclusion: "supplementary_valuation",
  penaltyReason: "normal",
  fraudulentPortion: "",
  corporateAdjustmentByFraud: false,
  applyLatePaymentPenalty: false,
  unpaidTax: "",
  paymentDeadline: "",
  actualPaymentDate: "",
  paidOnTimeThenRevalued: false,
};

describe("④ → ⑫ → 엔진", () => {
  const run = (patch: Partial<FilingPenaltyFormFields>) => {
    const { filingPenalty } = buildFilingPenaltyInput("on_time", { ...FIELDS, ...patch }, "2023-09-30");
    const parsed = inheritanceGiftFilingPenaltySchema.parse(filingPenalty);
    return calcInheritanceTax({ ...EXAMPLE_INPUT, filingPenalty: parsed });
  };

  it("새 칸을 비우면 payload 가 종전과 같다", () => {
    const { filingPenalty } = buildFilingPenaltyInput(
      "on_time",
      { ...FIELDS, amendedFilingDate: "", amendmentNotified: false, underReportExclusionAmount: "" },
      "2023-09-30",
    );
    expect(filingPenalty).toEqual(buildFilingPenaltyInput("on_time", FIELDS, "2023-09-30").filingPenalty);
    expect(Object.keys(filingPenalty!).sort()).toEqual(
      ["filingStatus", "isUnderReported", "originalFiledTax", "underReportExclusion"],
    );
  });

  it("세 칸이 Zod 를 지나 엔진까지 간다", () => {
    const full = run({ underReportExclusion: "" }).filingPenaltyDetail!;
    const r = run({ underReportExclusionAmount: "100,000,000", amendedFilingDate: "2023-10-20" });
    const detail = r.filingPenaltyDetail!;
    expect(detail.penaltyBase).toBe(full.penaltyBase - 100_000_000);
    expect(detail.reductionRate).toBe(0.9);
    const gross = Math.floor(detail.penaltyBase / 10);
    expect(r.underreportPenalty).toBe(gross - Math.floor((gross * 9) / 10));
    const notified = run({
      underReportExclusionAmount: "100000000",
      amendedFilingDate: "2023-10-20",
      amendmentNotified: true,
    });
    expect(notified.underreportPenalty).toBe(gross);
  });
});

describe("라목에 금액을 일부만 적은 경우의 납부지연가산세 고지 — §47의4③4호에는 「부분」 문언이 없다", () => {
  const warn = (patch: Partial<FilingPenaltyFormFields>) => {
    const { filingPenalty } = buildFilingPenaltyInput(
      "on_time",
      {
        ...FIELDS,
        underReportExclusion: "corporate_adjustment",
        applyLatePaymentPenalty: true,
        unpaidTax: "100000000",
        paymentDeadline: "2023-09-30",
        actualPaymentDate: "2023-12-01",
        ...patch,
      },
      "2023-09-30",
    );
    const parsed = inheritanceGiftFilingPenaltySchema.parse(filingPenalty);
    const r = calcInheritanceTax({ ...EXAMPLE_INPUT, filingPenalty: parsed });
    expect(r.latePaymentPenaltyDetail?.exclusionApplied).toBe(
      patch.underReportExclusion === "deduction_error" ? undefined : "corporate_adjustment",
    );
    return r.warnings.filter((w) => w.includes("§47의4③4호"));
  };

  it("일부만 적으면 전부 적용제외로 계산했다고 알린다(계산은 그대로)", () => {
    const notices = warn({ underReportExclusionAmount: "1" });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("확인 필요");
  });

  it.each([
    ["금액 빈 칸(전부 해당)", {}],
    ["과소신고분 이상의 금액", { underReportExclusionAmount: "999999999999" }],
    ["다른 사유", { underReportExclusion: "deduction_error" as const, underReportExclusionAmount: "1" }],
  ])("%s 은 고지가 없다", (_label, patch) => {
    expect(warn(patch)).toEqual([]);
  });
});

describe("⑧ · ⑫ 같은 술어", () => {
  const validate = (fp: InheritanceGiftPenaltyInput) =>
    validateInheritanceTaxInput({
      ...EXAMPLE_INPUT,
      creditInput: { ...EXAMPLE_INPUT.creditInput, reportedTaxBase: 1_000_000_000 },
      filingPenalty: fp,
    });
  const zodMessage = (fp: InheritanceGiftPenaltyInput) =>
    inheritanceGiftFilingPenaltySchema.safeParse(fp).error?.issues[0]?.message ?? null;

  it.each([
    ["신고기한 이내의 수정신고일", { amendedFilingDate: "2023-09-30" }],
    ["법정신고기한 없는 수정신고일", { amendedFilingDate: "2023-10-20", statutoryDeadline: undefined }],
    ["적용제외 금액 0원", { underReportExclusion: "deduction_error" as const, underReportExclusionAmount: 0 }],
  ])("%s 은 둘 다 막는다", (_label, patch) => {
    const fp = under({ statutoryDeadline: "2023-09-30", ...patch });
    const message = zodMessage(fp);
    expect(message).not.toBeNull();
    expect(validate(fp)).toBe(message);
  });

  it("신고기한(휴일 연장 2023-10-04) 다음 날부터는 통과한다", () => {
    const fp = under({ statutoryDeadline: "2023-09-30", amendedFilingDate: "2023-10-05" });
    expect(zodMessage(fp)).toBeNull();
    expect(validate(fp)).toBeNull();
  });
});
