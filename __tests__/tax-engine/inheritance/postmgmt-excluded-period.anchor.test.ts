/**
 * 영농·가업 사후관리 — 정당한 사유로 종사하지 못한 기간은 5년 계산에서 뺀다
 * (상증법 기본통칙 18의3-16…1① · 18의2-15…1, 사용자 결정 2027-01-02).
 * 세는 방법: 날짜로 넣은 기간은 0시부터 시작하므로 민법 §157 단서에 따라 첫날도 센다(사용자 결정 2027-01-02).
 * 겹치는 날은 한 번만 센다.
 */
import { describe, expect, it } from "vitest";

import { postMgmtPeriodEnd } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";
import { excludedPeriodError } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";
import { EXCLUDED_PERIOD_MESSAGES } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtDateError } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { needsFarmingDisposalValues } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtInputSchema } from "@/lib/validators/farming-post-mgmt-input-schema";
import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { familyBusinessPostMgmtInputError } from "@/lib/tax-engine/credits/family-business-postmgmt-input";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { FamilyBusinessPostMgmtInput, ViolationEvent } from "@/lib/tax-engine/types/inheritance-gift.types";

const 억 = 100_000_000;
const p = (from: string, to: string) => ({ from, to });
const YEAR_2021 = p("2021-01-01", "2021-12-31"); // 365일

describe("postMgmtPeriodEnd — 만료일", () => {
  it("기간이 없으면 상속개시일 + 5년", () => {
    expect(postMgmtPeriodEnd("2020-03-10")).toEqual({ end: "2025-03-10", excludedDays: 0 });
  });
  it("5년은 민법 §157·§160 — 평년 2월 28일 상속은 윤년 2월 29일까지", () => {
    expect(postMgmtPeriodEnd("2019-02-28").end).toBe("2024-02-29");
    expect(postMgmtPeriodEnd("2020-02-29").end).toBe("2025-02-28");
    expect(farm({ inheritanceStartDate: "2019-02-28", filingDeadline: "2019-08-31", violationDate: "2024-02-29" }).recaptureRequired).toBe(true);
  });
  it("0시부터 시작하는 기간은 첫날도 센다(민법 §157 단서) — 2021년 한 해는 365일", () => {
    expect(postMgmtPeriodEnd("2020-03-10", [YEAR_2021])).toEqual({ end: "2026-03-10", excludedDays: 365 });
  });
  it("이어지는 줄은 한 기간 — 나눠 넣어도 같은 날수", () => {
    const split = [p("2021-07-01", "2021-12-31"), p("2021-01-01", "2021-06-30")];
    expect(postMgmtPeriodEnd("2020-03-10", split)).toEqual(postMgmtPeriodEnd("2020-03-10", [YEAR_2021]));
  });
  it("하루 비면 두 기간 — 빈 날은 세지 않는다", () => {
    const periods = [p("2021-01-01", "2021-01-10"), p("2021-01-12", "2021-01-20")];
    expect(postMgmtPeriodEnd("2020-03-10", periods).excludedDays).toBe(10 + 9);
  });
  it("시작일과 끝날이 같으면 1일", () => {
    expect(postMgmtPeriodEnd("2020-03-10", [p("2021-01-01", "2021-01-01")])).toEqual({ end: "2025-03-11", excludedDays: 1 });
  });
  it("만료일 뒤에 시작한 기간은 더하지 않고, 만료일에 시작한 기간은 더한다", () => {
    expect(postMgmtPeriodEnd("2020-03-10", [p("2025-03-11", "2025-12-31")]).excludedDays).toBe(0);
    expect(postMgmtPeriodEnd("2020-03-10", [p("2025-03-10", "2025-03-19")])).toEqual({ end: "2025-03-20", excludedDays: 10 });
  });
  it("늘어난 기간 안에서 시작한 다음 기간도 더한다(입력 순서 무관)", () => {
    const periods = [p("2025-04-01", "2025-04-10"), p("2025-01-01", "2025-01-31")];
    expect(postMgmtPeriodEnd("2020-03-10", periods)).toEqual({ end: "2025-04-20", excludedDays: 41 });
  });
  it("겹치는 날은 한 번만 센다", () => {
    const periods = [p("2021-01-01", "2021-01-31"), p("2021-01-16", "2021-02-14"), p("2021-01-05", "2021-01-06")];
    expect(postMgmtPeriodEnd("2020-03-10", periods)).toEqual({ end: "2025-04-24", excludedDays: 45 });
  });
  it("덜 채운 줄·거꾸로 된 줄·달력에 없는 날짜는 세지 않는다", () => {
    const periods = [p("2021-01-01", ""), p("2021-02-10", "2021-02-01"), p("2021-02-30", "2021-03-05")];
    expect(postMgmtPeriodEnd("2020-03-10", periods).excludedDays).toBe(0);
    expect(postMgmtPeriodEnd("2020-03-00", [YEAR_2021])).toEqual({ end: "", excludedDays: 0 });
  });
  it("입력 오류 문구", () => {
    const error = (periods: ReturnType<typeof p>[]) => excludedPeriodError(periods, "2020-03-10");
    expect(error([p("2021-01-01", "")])).toBe(EXCLUDED_PERIOD_MESSAGES.incomplete);
    expect(error([p("2021-02-30", "2021-03-05")])).toBe(EXCLUDED_PERIOD_MESSAGES.invalidDate);
    expect(error([p("2021-02-10", "2021-02-01")])).toBe(EXCLUDED_PERIOD_MESSAGES.reversed);
    expect(error([p("2020-03-09", "2020-04-01")])).toBe(EXCLUDED_PERIOD_MESSAGES.beforeDeath);
    expect(error([p("2020-03-10", "2020-03-10")])).toBeUndefined();
    expect(error([])).toBeUndefined();
  });
});

const FARM: FarmingPostMgmtInput = {
  violation: "farming_ceased",
  violationDate: "2025-09-01",
  inheritanceStartDate: "2020-03-10",
  filingDeadline: "2020-09-30",
  originalReturn: { taxableEstateValue: 10 * 억, rawTotalDeduction: 0, deductionLimit: 10 * 억, appraisalFee: 0 },
  interestRate: 0.031,
};
const farm = (over: Partial<FarmingPostMgmtInput> = {}) => calcFarmingPostMgmt(15 * 억, { ...FARM, ...over });

describe("영농 사후관리", () => {
  it("빼는 기간이 없으면 5년 경과 — 추징 없음", () => {
    const r = farm();
    expect(r.outsideManagementPeriod).toBe(true);
    expect(r.managementPeriod).toBeUndefined();
    expect(r.confirmationNeeded).toBeUndefined();
  });
  it("365일을 빼면 추징 대상 — 만료일과 확인 필요를 함께 낸다", () => {
    const r = farm({ excludedPeriods: [YEAR_2021] });
    expect(r.recaptureRequired).toBe(true);
    expect(r.recaptureAmount).toBeGreaterThan(0);
    expect(r.managementPeriod).toEqual({ end: "2026-03-10", excludedDays: 365 });
    expect(r.confirmationNeeded?.join()).toContain("2026-03-10");
    expect(r.confirmationNeeded?.join()).toContain("민법 §157 단서");
    expect(r.confirmationNeeded?.join()).toContain("18의3-16…1①");
    expect(r.breakdown.some((s) => s.label.startsWith("사후관리 만료일") && s.note === "2026-03-10")).toBe(true);
  });
  it("경계 — 늘어난 만료일까지는 안, 다음 날은 밖", () => {
    expect(farm({ excludedPeriods: [YEAR_2021], violationDate: "2026-03-10" }).recaptureRequired).toBe(true);
    const out = farm({ excludedPeriods: [YEAR_2021], violationDate: "2026-03-11" });
    expect(out.outsideManagementPeriod).toBe(true);
    expect(out.managementPeriod?.end).toBe("2026-03-10");
    expect(out.confirmationNeeded?.join()).toContain("2026-03-10");
    expect(out.breakdown.map((s) => s.note).join()).toContain("2026-03-10 < 위반일 2026-03-11");
  });
  it("5년 안의 위반은 빼는 기간이 결과를 바꾸지 않아 확인 필요를 붙이지 않는다", () => {
    const r = farm({ excludedPeriods: [YEAR_2021], violationDate: "2024-06-01" });
    expect(r.recaptureRequired).toBe(true);
    expect(r.confirmationNeeded?.join() ?? "").not.toContain("18의3-16");
  });
  it("조세포탈 트랙(행위일 5년)은 바뀌지 않는다", () => {
    const r = farm({
      violation: "tax_fraud_conviction",
      inheritanceStartDate: "2023-03-10",
      filingDeadline: "2023-09-30",
      actDate: "2028-09-01",
      violationDate: "2029-01-01",
      excludedPeriods: [p("2024-01-01", "2024-12-31")],
    });
    expect(r.fraudActExcluded).toBe("outside_window");
    expect(r.managementPeriod).toBeUndefined();
  });
  it("늘어난 기간의 처분은 두 가액을 묻는다(화면·스키마 공용)", () => {
    const input = { ...FARM, violation: "asset_disposed" as const };
    expect(needsFarmingDisposalValues(input, false)).toBe(false);
    expect(needsFarmingDisposalValues({ ...input, excludedPeriods: [YEAR_2021] }, false)).toBe(true);
    expect(farmingPostMgmtInputSchema.safeParse(input).success).toBe(true);
    expect(farmingPostMgmtInputSchema.safeParse({ ...input, excludedPeriods: [YEAR_2021] }).success).toBe(false);
    const parsed = farmingPostMgmtInputSchema.parse({
      ...input,
      excludedPeriods: [YEAR_2021],
      disposedFarmingAssetValue: 10 * 억,
      totalFarmingAssetValue: 20 * 억,
    });
    expect(parsed.excludedPeriods).toEqual([YEAR_2021]);
  });
  it("잘못 넣은 기간은 막는다", () => {
    const input = { ...FARM, excludedPeriods: [p("2021-02-10", "2021-02-01")] };
    expect(farmingPostMgmtDateError(input)).toBe(EXCLUDED_PERIOD_MESSAGES.reversed);
    expect(farmingPostMgmtInputSchema.safeParse(input).success).toBe(false);
  });
});

const ceased = (date: string): ViolationEvent => ({ date, type: "business_cessation", cessationSubType: "business_pause" });
const fb = (violations: ViolationEvent[], over: Partial<FamilyBusinessPostMgmtInput> = {}): FamilyBusinessPostMgmtInput => ({
  appliedDeduction: 100 * 억,
  originalReturn: { taxableEstateValue: 50 * 억, rawTotalDeduction: 0, deductionLimit: 50 * 억, appraisalFee: 0 },
  deathDate: "2024-03-10",
  filingDeadline: "2024-09-30",
  ofzExemptionActive: false,
  totalBusinessAssetValue: 100 * 억,
  violations,
  annualInterestRate: 0.031,
  ...over,
});
const YEAR_2025 = p("2025-01-01", "2025-12-31"); // 365일 → 2029-03-10 + 365 = 2030-03-10

describe("가업 사후관리", () => {
  it("빼는 기간이 없으면 5년 경과 면제", () => {
    const r = calcFamilyBusinessPostMgmt(fb([ceased("2029-09-01")]));
    expect(r.perViolationDetail[0].exemptionReason).toBe("outside_five_year_period");
    expect(r.managementPeriod).toBeUndefined();
  });
  it("365일을 빼면 추징 대상", () => {
    const r = calcFamilyBusinessPostMgmt(fb([ceased("2029-09-01")], { excludedPeriods: [YEAR_2025] }));
    expect(r.perViolationDetail[0].exempted).toBe(false);
    expect(r.totalRecapture).toBeGreaterThan(0);
    expect(r.managementPeriod).toEqual({ end: "2030-03-10", excludedDays: 365 });
    expect(r.confirmationNeeded?.join()).toContain("18의2-15…1");
  });
  it("경계 — 만료일 안/밖", () => {
    const r = calcFamilyBusinessPostMgmt(
      fb([ceased("2030-03-10"), ceased("2030-03-11")], { excludedPeriods: [YEAR_2025] }),
    );
    expect(r.perViolationDetail.map((d) => d.exempted)).toEqual([false, true]);
  });
  it("늘어난 기간의 자산 처분은 누계에 들고 처분 가액을 요구한다", () => {
    const sale: ViolationEvent = { date: "2029-09-01", type: "asset_disposal" };
    expect(familyBusinessPostMgmtInputError(fb([sale]))).toBeUndefined();
    expect(familyBusinessPostMgmtInputError(fb([sale], { excludedPeriods: [YEAR_2025] }))).toBeDefined();
  });
  it("가업이 둘 이상이면 모든 가업에 같이 적용했다고 알린다", () => {
    const businesses = [0, 1].map((key) => ({ key, operatingYears: 20, deduction: 50 * 억, ofzExempt: false }));
    const r = calcFamilyBusinessPostMgmt(
      fb([{ ...ceased("2029-09-01"), businessKey: 1 }], { businesses, excludedPeriods: [YEAR_2025] }),
    );
    expect(r.confirmationNeeded?.join()).toContain("모든 가업에 같이 적용");
  });
  it("잘못 넣은 기간은 막는다", () => {
    const input = fb([ceased("2026-01-01")], { excludedPeriods: [p("2025-02-10", "2025-02-01")] });
    expect(familyBusinessPostMgmtInputError(input)).toBe(EXCLUDED_PERIOD_MESSAGES.reversed);
    expect(() => calcFamilyBusinessPostMgmt(input)).toThrow(EXCLUDED_PERIOD_MESSAGES.reversed);
  });
});
