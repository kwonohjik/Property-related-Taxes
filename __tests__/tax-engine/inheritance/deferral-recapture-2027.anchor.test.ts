/**
 * 가업상속 납부유예 추징 — 지분 감소 전액 징수 기간 (상증법 §72의2③3호·⑦, 법률 제22150호 · 2027.7.1. 이후 상속)
 * 계획: docs/00-pm/2027-amendment-gap-fix.plan.md C-2 (DR-1~DR-7)
 */
import { describe, it, expect } from "vitest";
import { calcDeferralRecapture, type DeferralRecaptureInput } from "@/lib/tax-engine/deductions/family-business-deferral-recapture";

function tax(start: string, violation: string, extra: Partial<DeferralRecaptureInput> = {}): number {
  return calcDeferralRecapture({
    inheritanceStartDate: new Date(start),
    filingDeadline: new Date(start),
    violationDate: new Date(violation),
    deferredTax: 1_000_000_000,
    code: "03",
    decreasedSharePercent: 10,
    initialSharePercent: 50,
    decedentManagementYears: 30,
    ...extra,
  }).recaptureTax;
}

const ALL = 1_000_000_000;
const RATIO = 200_000_000;

describe("§72의2③3호 전액 징수 기간 10년 + 경영 20~30년 가산", () => {
  it("DR-1 2027-07-01 상속·경영 30년·6년 반 뒤 감소 → 전부", () => {
    expect(tax("2027-07-01", "2034-01-01")).toBe(ALL);
  });
  it("DR-2 2027-06-30 상속은 종전 5년 (부칙 §17)", () => {
    expect(tax("2027-06-30", "2034-01-01")).toBe(RATIO);
    expect(tax("2027-06-30", "2032-06-30")).toBe(ALL);
    // 종전 규정은 경영 연수를 보지 않는다
    expect(tax("2027-06-30", "2032-07-01", { decedentManagementYears: undefined })).toBe(RATIO);
  });
  it.each([
    ["DR-3", 30, "2037-07-01", "2037-07-02"],
    ["DR-4", 25, "2042-07-01", "2042-07-02"],
    ["DR-5", 20, "2047-07-01", "2047-07-02"],
    ["30년 초과는 10년", 45, "2037-07-01", "2037-07-02"],
  ])("%s 경영 %i년 — 만료일은 전부, 다음 날은 비율", (_id, years, last, next) => {
    expect(tax("2027-07-01", last, { decedentManagementYears: years })).toBe(ALL);
    expect(tax("2027-07-01", next, { decedentManagementYears: years })).toBe(RATIO);
  });
  it("2027-07-01 이후 상속에서 경영 연수가 없거나 20년 미만이면 계산하지 않는다", () => {
    expect(() => tax("2027-07-01", "2034-01-01", { decedentManagementYears: undefined })).toThrow();
    expect(() => tax("2027-07-01", "2034-01-01", { decedentManagementYears: 19 })).toThrow();
  });
});

describe("§72의2⑦ 후단 — 재차 납부유예분의 지분 감소는 기간과 관계없이 비율", () => {
  const renewed = { isRenewedDeferral: true, decedentManagementYears: undefined };
  it("DR-6 2034-01-01 감소", () => {
    expect(tax("2027-07-01", "2034-01-01", renewed)).toBe(RATIO);
  });
  it("DR-7 5년 이내(2031-01-01) 감소도 비율", () => {
    expect(tax("2027-07-01", "2031-01-01", renewed)).toBe(RATIO);
    // 개정 전 상속도 같은 문언
    expect(tax("2024-02-10", "2025-01-01", renewed)).toBe(RATIO);
  });
  it("05(사망)는 재차 유예도 전부", () => {
    expect(tax("2027-07-01", "2034-01-01", { ...renewed, code: "05" })).toBe(ALL);
  });
});

describe("비율 징수 구간은 지분율 두 칸이 있어야 한다 — 미입력을 0원으로 계산하지 않는다", () => {
  const empty = { decreasedSharePercent: 0, initialSharePercent: 0 };
  it("재차 유예·전액 징수 기간이 지난 감소 → 계산하지 않는다", () => {
    expect(() => tax("2027-07-01", "2031-01-01", { ...empty, isRenewedDeferral: true })).toThrow(/지분율/);
    expect(() => tax("2027-07-01", "2037-07-02", empty)).toThrow(/지분율/);
    expect(() => tax("2027-07-01", "2037-07-02", { initialSharePercent: 50, decreasedSharePercent: 0 })).toThrow(/지분율/);
    expect(() => tax("2027-07-01", "2037-07-02", { initialSharePercent: 0, decreasedSharePercent: 10 })).toThrow(/지분율/);
  });
  it("전액 징수 기간의 마지막 날은 지분율 없이 전부", () => {
    expect(tax("2027-07-01", "2037-07-01", empty)).toBe(ALL);
  });
});

describe("§72의2⑦ 괄호 — 재차 납부유예분에는 ③4호(고용·총급여 미달)를 준용하지 않는다", () => {
  it("재차 유예 + 04는 계산하지 않고, 당초 유예의 04는 전부", () => {
    expect(() => tax("2024-02-10", "2030-01-01", { code: "04", isRenewedDeferral: true })).toThrow(/§72의2⑦/);
    expect(tax("2024-02-10", "2030-01-01", { code: "04" })).toBe(ALL);
  });
});
