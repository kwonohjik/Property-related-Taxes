/**
 * 상증법 §25② 과세최저한 × 가업(§18의2⑤)·영농(§18의3④) 사후관리 추징 재계산.
 *
 * 추징세액 = 상속세(당초 과세표준 + 산입액) − 당초 상속세. 당초 과세표준이 과세최저한 미만이면 당초 상속세는 0
 * (§25② 「부과하지 아니한다」)이므로 증가분 = 상속세(과세표준 + 산입액) − 0. 재계산 과세표준이 최저한 미만이면 그쪽도 0.
 * base에는 최저한 적용 전 과세표준(raw)을 넘긴다 — 산입액을 더할 과세표준이 raw이기 때문이다.
 *
 * 금액: 상속세(100,499,999) = 100,499,999 × 20% − 10,000,000 = 10,099,999(원 미만 절사)
 *       상속세(100,500,000) − 상속세(500,000) = 10,100,000 − 50,000 = 10,050,000
 */
import { describe, expect, it } from "vitest";

import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { FamilyBusinessPostMgmtInput, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";

const DEDUCTION = 100_000_000;

/** §24 한도에 걸리지 않는 당초 신고 — 산입액이 과세표준에 그대로 더해진다(`base` = 당초 과세표준) */
const uncapped = (base: number) => ({ taxableEstateValue: base, rawTotalDeduction: 0, deductionLimit: base, appraisalFee: 0 });

function fb(base: number, deathDate = "2026-05-21", appliedDeduction = DEDUCTION): FamilyBusinessPostMgmtInput {
  return {
    appliedDeduction,
    originalReturn: uncapped(base),
    deathDate,
    filingDeadline: deathDate < "2004-01-01" ? "2004-06-30" : "2026-11-30",
    ofzExemptionActive: false,
    // 2023.1.1. 전 상속은 종전 부과 이력을 골라야 계산한다(법률 제19195호 부칙 §7②)
    pre2023AssessmentStatus: deathDate < "2023-01-01" ? "none" : undefined,
    // 위반일은 상속개시일부터 5년 안(§18의2⑤)
    violations: [{ date: deathDate < "2004-01-01" ? "2005-06-01" : "2027-06-01", type: "business_cessation", cessationSubType: "business_pause" }],
    annualInterestRate: 0.022,
  };
}

function farm(base: number): FarmingPostMgmtInput {
  return {
    violation: "asset_disposed",
    disposedFarmingAssetValue: 3_000_000_000, totalFarmingAssetValue: 3_000_000_000, // 전부 처분 — 산입액 = 공제액
    violationDate: "2027-06-01",
    inheritanceStartDate: "2026-05-21",
    filingDeadline: "2026-11-30",
    originalReturn: uncapped(base),
    interestRate: 0.029,
  };
}

describe("[TBM-PM] 가업상속 사후관리 추징 — §25② 과세최저한", () => {
  it("TBM-PM-1 당초 과세표준 499,999(최저한 미만 — 당초 세액 0) · 산입 1억 → 추징 10,099,999", () => {
    expect(calcFamilyBusinessPostMgmt(fb(499_999)).totalRecapture).toBe(10_099_999);
  });

  it("TBM-PM-2 당초 과세표준 500,000(최저한 이상) → 추징 10,050,000 (종전 산식 그대로)", () => {
    expect(calcFamilyBusinessPostMgmt(fb(500_000)).totalRecapture).toBe(10_050_000);
  });

  it("TBM-PM-3 2003-12-31 개시 · 과세표준 300,000은 20만원 이상 → 당초 세액 30,000을 뺀다 (10,030,000)", () => {
    expect(calcFamilyBusinessPostMgmt(fb(300_000, "2003-12-31")).totalRecapture).toBe(10_030_000);
  });

  it("TBM-PM-4 재계산 과세표준도 최저한 미만(0 + 산입 400,000) → 추징 0", () => {
    // 당초 과세표준 0 = 공제 1억이 과세가액 1억을 다 덮은 신고(한도액 0이면 공제받은 금액 없음이라 다른 경로)
    const originalReturn = { taxableEstateValue: DEDUCTION, rawTotalDeduction: DEDUCTION, deductionLimit: DEDUCTION, appraisalFee: 0 };
    const r = calcFamilyBusinessPostMgmt({ ...fb(0, "2026-05-21", 400_000), originalReturn });
    expect(r.recalculation?.taxBaseAfter).toBe(400_000);
    expect(r.totalRecapture).toBe(0);
  });
});

describe("[TBM-PM] 영농상속 사후관리 추징 — §25② 과세최저한", () => {
  it("TBM-PM-5 당초 과세표준 499,999 · 산입 1억 → 추징 10,099,999 · 당초 과세표준 줄에 최저한 주석", () => {
    const r = calcFarmingPostMgmt(DEDUCTION, farm(499_999));
    expect(r.recaptureAmount).toBe(10_099_999);
    const step = r.breakdown.find((s) => s.label === "당초 과세표준");
    expect(step?.amount).toBe(499_999);
    expect(step?.note).toBe("50만원 미만(499,999) — 과세 없음 — 당초 상속세 0원");
  });

  it("TBM-PM-6 당초 과세표준 500,000 → 추징 10,050,000 · 주석 없음", () => {
    const r = calcFarmingPostMgmt(DEDUCTION, farm(500_000));
    expect(r.recaptureAmount).toBe(10_050_000);
    expect(r.breakdown.find((s) => s.label === "당초 과세표준")?.note).toBeUndefined();
  });
});

describe("[TBM-PM] 상속세 결과 → 가업 사후관리 meta base = 최저한 적용 전 과세표준", () => {
  it("TBM-PM-7 가업공제 직접입력 1억 · 최저한 적용 전 과세표준 499,999 → taxBase 0 · meta.baseTaxableAmount 499,999", () => {
    const C1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };
    const death = "2026-05-21";
    const input: InheritanceTaxInput = {
      decedentType: "resident",
      deathDate: death,
      estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 505_000_000 + DEDUCTION + 499_999 }],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs: [C1],
      deductionInput: { heirs: [C1], deathDate: death, familyBusinessDirectAmount: DEDUCTION },
      creditInput: { isFiledOnTime: true },
    };
    const r = calcInheritanceTax(input);
    expect(r.belowTaxBaseMinimum).toEqual({ rawTaxBase: 499_999, minimum: 500_000 }); // 전제
    expect(r.taxBase).toBe(0);
    expect(r.familyBusinessPostMgmtMeta?.baseTaxableAmount).toBe(499_999);
  });
});
