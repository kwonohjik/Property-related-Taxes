/**
 * 비주택 → 주택 용도변경 — 거주 개월 직접 입력의 상한은 주거용 사용 개시일부터다.
 *
 * 「소득세법」 §95⑤2호는 「주택으로 보유한 기간 중 거주한 기간」만 센다. 종전 상한은 취득일부터라
 * 개시 30개월 뒤 양도에 거주 120개월이 통과해 장특공제 거주분이 부풀었다(실측 26% → 58%).
 */
import { describe, expect, it } from "vitest";
import { directResidenceMonthsOverflowError } from "@/lib/calc/residence-interval-validate";
import { residenceMonthsOverflowIssue } from "@/lib/api/transfer-tax-schema-household-refines";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { validateStep3 } from "@/lib/calc/one-house-exemption-validate-step3";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";

const body = {
  propertyType: "housing",
  isOneHousehold: true,
  acquisitionDate: "2015-01-01",
  transferDate: "2027-01-01",
  nonHousingToHousingConversion: { residentialUseStartDate: "2024-07-01" },
};

describe("용도변경 거주 상한", () => {
  it("⑫ 개시일~양도일을 넘으면 막고, 이내면 통과", () => {
    expect(residenceMonthsOverflowIssue({ ...body, residencePeriodMonths: 120 })).toMatch(/주거용 사용 개시일\(2024-07-01\)부터 양도일까지의/);
    expect(residenceMonthsOverflowIssue({ ...body, residencePeriodMonths: 30 })).toBeNull();
  });

  it("⑫ 구간 입력(④가 개시일 전을 자름)과 토글 없는 입력은 종전대로 취득일 기준", () => {
    expect(residenceMonthsOverflowIssue({ ...body, residencePeriodMonths: 31, residenceIntervals: [{}] })).toBeNull();
    expect(residenceMonthsOverflowIssue({ ...body, residencePeriodMonths: 120, nonHousingToHousingConversion: undefined })).toBeNull();
  });

  it("문구 — 개시일 기산", () => {
    expect(
      directResidenceMonthsOverflowError({ months: 120, acquisitionDate: "2024-07-01", startKind: "usage_conversion", transferDate: "2027-01-01", field: "residencePeriodMonthsAsset" }),
    ).toMatch(/주거용으로 사용한 날 이후 거주만/);
  });
});

describe("⑧ 계산기 · 판정 메뉴 — 같은 기산", () => {
  const asset = (months: string) => ({
    ...makeDefaultAsset(1),
    assetKind: "housing" as const,
    acquisitionCause: "purchase" as const,
    acquisitionDate: "2015-01-01",
    hasNonHousingConversion: true,
    residentialUseStartDate: "2024-07-01",
    residenceInputMode: "direct" as const,
    residencePeriodMonthsAsset: months,
  });
  const has = (messages: unknown[]) => messages.some((m) => String(JSON.stringify(m)).includes("주거용 사용 개시일(2024-07-01)부터"));

  it("계산기", () => {
    const form = (m: string) => ({ transferDate: "2027-01-01", isOneHousehold: true, assets: [asset(m)] });
    const run = (m: string) => [0, 1].flatMap((step) => collectStepIssues(step, form(m) as never));
    expect(has(run("120"))).toBe(true);
    expect(has(run("30"))).toBe(false);
  });

  it("판정 메뉴", () => {
    const form = (m: string) => ({ ...createInitialOneHouseJudgmentForm(), transferDate: "2027-01-01", isOneHousehold: true, assets: [asset(m)] });
    expect(has(validateStep3(form("120") as never))).toBe(true);
    expect(has(validateStep3(form("30") as never))).toBe(false);
  });
});
