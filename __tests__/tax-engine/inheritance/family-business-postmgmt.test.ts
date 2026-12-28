/**
 * 가업상속공제 사후관리 orchestrator anchor (PR-2)
 *
 * 계획서: docs/00-pm/inheritance-family-business-postmgmt.plan.md (v3) §5
 * 법령: 상증법 §18의2⑤⑨⑩ + 상증령 §15⑧⑩⑪⑮⑯⑰⑱㉕ (KoreanLaw MCP 2026-06-04 검증)
 *
 * PHF-PERIOD(5년가드)·OFZ(면제)·JUSTIFY(정당사유)·MULTI(재차부과)·CGT(환원)·
 * INTEREST(이자)·EMPLOY/SALARY(정규직 4호 AND)·AMEND(수정신고)·META(빌더).
 */

import { describe, expect, it } from "vitest";
import {
  buildAmendmentReturnData,
  buildFamilyBusinessPostMgmtMeta,
  calcFamilyBusinessPostMgmt,
  isWithinFiveYears,
  mapEstateItemToPostMgmtType,
} from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import {
  calcRegularEmployeeAverage,
  isEmploymentDropViolation,
  isSalaryDropViolation,
} from "@/lib/tax-engine/credits/family-business-employment";
import type {
  EstateItem,
  FamilyBusinessDeductionDetail,
  FamilyBusinessPostMgmtInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/** §24 한도에 걸리지 않는 당초 신고 — 산입액이 과세표준에 그대로 더해진다(`base` = 당초 과세표준) */
const uncapped = (base: number) => ({ taxableEstateValue: base, rawTotalDeduction: 0, deductionLimit: base, appraisalFee: 0 });

function baseInput(over: Partial<FamilyBusinessPostMgmtInput> = {}): FamilyBusinessPostMgmtInput {
  return {
    appliedDeduction: 10_000_000_000, // 100억
    // 재계산 base 50억 (>30억 → 최고구간 50%). 공제액 전액 추징 시 marginal = 공제액 × 0.5. C-2.
    originalReturn: uncapped(5_000_000_000),
    deathDate: "2025-07-01",
    filingDeadline: "2026-01-31",
    ofzExemptionActive: false,
    violations: [],
    annualInterestRate: 0.022,
    ...over,
  };
}

// ============================================================
// PHF-PERIOD — 5년 가드 (상증법 §18의2⑤ "상속개시일부터 5년 이내")
// ============================================================
describe("PHF-PERIOD — 5년 가드", () => {
  it("isWithinFiveYears: 1.5년 내 → true / 5.5년 → false / 정확히 5년 → true(경계 포함)", () => {
    expect(isWithinFiveYears("2027-06-01", "2026-01-01")).toBe(true);
    expect(isWithinFiveYears("2031-06-01", "2026-01-01")).toBe(false);
    expect(isWithinFiveYears("2031-01-01", "2026-01-01")).toBe(true);
  });

  it("PHF-PERIOD-2: 5년 초과 위반 → 자동 면제(outside_five_year_period)", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      deathDate: "2026-01-01",
      violations: [{ date: "2031-06-01", type: "business_cessation", cessationSubType: "ceo_not_serving" }],
    }));
    expect(r.perViolationDetail[0].exempted).toBe(true);
    expect(r.perViolationDetail[0].exemptionReason).toBe("outside_five_year_period");
    expect(r.totalRecapture).toBe(0);
  });

  it("PHF-PERIOD-1: 5년 내 위반 → 추징(미면제)", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      deathDate: "2026-01-01",
      filingDeadline: "2026-07-31",
      violations: [{ date: "2027-06-01", type: "business_cessation", cessationSubType: "business_pause" }],
    }));
    expect(r.perViolationDetail[0].exempted).toBe(false);
    // 재계산 증가분: 산입액 100억 × 최고구간(base 50억>30억 → 50%) = 50억 (C-2)
    expect(r.totalRecapture).toBe(5_000_000_000);
  });
});

// ============================================================
// PHF-OFZ — 기회발전특구 사후관리 면제 (§15㉕ → §15⑪1·2호 한정)
// ============================================================
describe("PHF-OFZ — OFZ 사후관리 면제", () => {
  it("PHF-OFZ-1: ofz + ceo_not_serving → 면제", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      ofzExemptionActive: true,
      violations: [{ date: "2026-06-01", type: "business_cessation", cessationSubType: "ceo_not_serving" }],
    }));
    expect(r.perViolationDetail[0].exempted).toBe(true);
    expect(r.perViolationDetail[0].exemptionReason).toBe("ofz_exemption");
  });

  it("PHF-OFZ-2: ofz + industry_change(별표 업종 확인) → 면제", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      ofzExemptionActive: true,
      violations: [{ date: "2026-06-01", type: "business_cessation", cessationSubType: "industry_change", ofzListedIndustryConfirmed: true }],
    }));
    expect(r.perViolationDetail[0].exempted).toBe(true);
    expect(r.perViolationDetail[0].exemptionReason).toBe("ofz_exemption");
  });

  it("PHF-OFZ-3 ★: ofz + business_pause(§15⑪3호) → 면제 불성립(추징)", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      ofzExemptionActive: true,
      violations: [{ date: "2026-06-01", type: "business_cessation", cessationSubType: "business_pause" }],
    }));
    expect(r.perViolationDetail[0].exempted).toBe(false);
    expect(r.totalRecapture).toBe(5_000_000_000); // 산입액 100억 × 50% (C-2)
  });

  it("PHF-OFZ-4: ofz + asset_disposal → 면제 불성립", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      ofzExemptionActive: true,
      violations: [{ date: "2026-06-01", type: "asset_disposal", disposedAssetValue: 5_000_000_000 }],
      totalBusinessAssetValue: 10_000_000_000,
    }));
    expect(r.perViolationDetail[0].exempted).toBe(false);
  });
});

// ============================================================
// PHF-JUSTIFY — 명시 정당사유 (§15⑧)
// ============================================================
describe("PHF-JUSTIFY — 정당사유", () => {
  it("PHF-JUSTIFY-1: asset_disposal + expropriation → 면제", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      violations: [{ date: "2026-06-01", type: "asset_disposal", disposedAssetValue: 5_000_000_000 }],
      totalBusinessAssetValue: 10_000_000_000,
      justifiableReasons: [{ violationRef: 0, reasonCode: "expropriation", provisoMet: true }],
    }));
    expect(r.perViolationDetail[0].exempted).toBe(true);
    expect(r.perViolationDetail[0].exemptionReason).toBe("expropriation");
    expect(r.totalRecapture).toBe(0);
  });

  it("우선순위: 5년 초과는 정당사유보다 우선(outside_five_year_period)", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      deathDate: "2026-01-01",
      violations: [{ date: "2032-01-01", type: "asset_disposal", disposedAssetValue: 5_000_000_000 }],
      totalBusinessAssetValue: 10_000_000_000,
      justifiableReasons: [{ violationRef: 0, reasonCode: "expropriation", provisoMet: true }],
    }));
    expect(r.perViolationDetail[0].exemptionReason).toBe("outside_five_year_period");
  });
});

// ============================================================
// PHF-MULTI — 재차 부과 §15⑩ 단서 (종전 처분 자산 제외 · 분모는 상속개시일 현재 가액 고정)
// ============================================================
describe("PHF-MULTI — 재차 부과 §15⑩ 단서", () => {
  it("PHF-MULTI-1: 종전 부과분 20억 + 이번 40억 → 이번 처분분만 산입", () => {
    // 산입액 = 100억 × 40/100 = 40억 → 증가분 40억×50% = 20억
    const withPrior = calcFamilyBusinessPostMgmt(baseInput({
      violations: [{ date: "2026-06-01", type: "asset_disposal", disposedAssetValue: 4_000_000_000 }],
      totalBusinessAssetValue: 10_000_000_000,
      priorAssessedDisposalValue: 2_000_000_000,
    }));
    expect(withPrior.totalRecapture).toBe(2_000_000_000);

    // 종전 부과 없이 60억: 산입액 60억 → 증가분 30억
    const noPrior = calcFamilyBusinessPostMgmt(baseInput({
      violations: [{ date: "2026-06-01", type: "asset_disposal", disposedAssetValue: 6_000_000_000 }],
      totalBusinessAssetValue: 10_000_000_000,
    }));
    expect(noPrior.totalRecapture).toBe(3_000_000_000);
  });
});

// ============================================================
// PHF-CGT-NET — 양도세 환원 공제 (§18의2⑩)
// ============================================================
describe("PHF-CGT-NET — 양도세 환원 공제", () => {
  it("PHF-CGT-NET-1: 추징(증가분) 50억 + 환원 20억 → netRecapture 30억", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      violations: [{ date: "2026-06-01", type: "share_decrease" }],
      cgtCreditAmount: 2_000_000_000,
    }));
    // totalRecapture = 산입액 100억 × 50% = 50억. CGT는 산출세액(증가분)에서 차감(§18의2⑩).
    expect(r.totalRecapture).toBe(5_000_000_000);
    expect(r.cgtCreditApplied).toBe(2_000_000_000);
    expect(r.netRecapture).toBe(3_000_000_000);
  });

  it("PHF-CGT-NET-2: 환원 > 추징 → netRecapture 0(음수 가드), 적용액=추징 min", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      appliedDeduction: 500_000_000, // 5억
      violations: [{ date: "2026-06-01", type: "share_decrease" }],
      cgtCreditAmount: 10_000_000_000,
    }));
    // 산입액 5억 × 50% = 2.5억. CGT 100억 > 추징 → 적용액=추징 min, netRecapture 0.
    expect(r.totalRecapture).toBe(250_000_000);
    expect(r.cgtCreditApplied).toBe(250_000_000);
    expect(r.netRecapture).toBe(0);
  });
});

// ============================================================
// PHF-INTEREST — 이자상당액 (§15⑯)
// ============================================================
describe("PHF-INTEREST — 이자상당액", () => {
  it("PHF-INTEREST-DAYS-1: 신고기한 2026-01-01 → 위반 2026-01-31(30일), 연 2.2%", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      appliedDeduction: 1_000_000_000, // 10억
      deathDate: "2025-07-01",
      filingDeadline: "2026-01-01",
      violations: [{ date: "2026-01-31", type: "business_cessation", cessationSubType: "business_pause" }],
      annualInterestRate: 0.022,
    }));
    // 산입액 10억 × 최고구간 50% = 증가분(추징) 5억. 이자 = floor(5억 × 30 × 0.022/365) = 904,109 (기준세액=증가분·CGT 차감 전)
    expect(r.perViolationDetail[0].recapture).toBe(500_000_000);
    expect(r.totalInterest).toBe(904_109);
  });
});

// ============================================================
// FB-C2 — 과세가액 산입 재계산 (§18의2⑤ 추징≠공제액, C-2 회귀)
// ============================================================
describe("FB-C2 — 과세가액 산입 재계산 (§18의2⑤)", () => {
  it("FB-C2-REPRO: 공제 300억·base 300억 + 지분감소 → 추징 150억(재계산 증가분) (버그 300억 아님)", () => {
    const r = calcFamilyBusinessPostMgmt({
      appliedDeduction: 30_000_000_000,
      originalReturn: uncapped(30_000_000_000),
      deathDate: "2025-01-01",
      filingDeadline: "2025-07-31",
      ofzExemptionActive: false,
      violations: [{ date: "2028-05-25", type: "share_decrease" }],
      annualInterestRate: 0.022,
    });
    // 추징 = tax(600억) − tax(300억) = 29,540,000,000 − 14,540,000,000 = 15,000,000,000 (공제액 300억이 아님)
    expect(r.totalAddback).toBe(30_000_000_000);
    expect(r.totalRecapture).toBe(15_000_000_000);
    expect(r.totalInterest).toBe(930_328_767); // floor(15,000,000,000 × 1029일 × 0.022/365)
    expect(r.netRecapture).toBe(15_000_000_000);
    const amend = buildAmendmentReturnData(r, "2028-05-25");
    expect(amend.netPayable).toBe(15_930_328_767); // netRecapture + 이자 (버그값 31,860,657,534 대비)
  });

  it("FB-C2-MARGINAL-LOW: base 0 + 공제 5억 → 추징 9천만(≠산입액 5억, 누진 마진 의존)", () => {
    const r = calcFamilyBusinessPostMgmt({
      appliedDeduction: 500_000_000,
      // 당초 과세표준 0 = 공제가 과세가액을 다 덮은 신고(한도액 5억 > 0)
      originalReturn: { taxableEstateValue: 500_000_000, rawTotalDeduction: 500_000_000, deductionLimit: 500_000_000, appraisalFee: 0 },
      deathDate: "2025-01-01",
      filingDeadline: "2025-07-31",
      ofzExemptionActive: false,
      violations: [{ date: "2027-01-01", type: "share_decrease" }],
      annualInterestRate: 0.022,
    });
    // tax(5억) = 5억×20% − 1천만 = 90,000,000. 추징 ≠ 산입액(5억) — base 의존 증명.
    expect(r.totalAddback).toBe(500_000_000);
    expect(r.totalRecapture).toBe(90_000_000);
  });
});

// ============================================================
// PHF-EMPLOY / PHF-SALARY — 정규직·총급여 §⑤4호 AND
// ============================================================
describe("PHF-EMPLOY/SALARY — 정규직·총급여 4호 AND", () => {
  it("calcRegularEmployeeAverage: 월 인원 평균 (§15⑰)", () => {
    expect(calcRegularEmployeeAverage([
      { monthEnd: "2026-01", regularEmployees: 80 },
      { monthEnd: "2026-02", regularEmployees: 100 },
    ])).toBe(90);
  });

  it("PHF-EMPLOY-3 ★: §15⑱ 분할·합병 승계 인원(spinoffMerged) 포함", () => {
    expect(calcRegularEmployeeAverage([
      { monthEnd: "2026-01", regularEmployees: 80, spinoffMerged: 20 },
    ])).toBe(100);
  });

  it("PHF-EMPLOY-1/2: 81<90 미달 위반 / 95>=90 통과", () => {
    expect(isEmploymentDropViolation(81, 100)).toBe(true);
    expect(isEmploymentDropViolation(95, 100)).toBe(false);
    expect(isSalaryDropViolation(81, 100)).toBe(true);
    expect(isSalaryDropViolation(95, 100)).toBe(false);
  });

  it("PHF-SALARY-1: 정규직 위반 + 총급여 통과 → bothViolated=false (AND)", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      employmentTracking: {
        fiveYearData: [{ monthEnd: "2026-01", regularEmployees: 80 }],
        priorTwoYearData: [{ monthEnd: "2024-12", regularEmployees: 100 }],
        fiveYearTotalSalary: 1_000_000_000,
        priorTwoYearTotalSalary: 1_000_000_000, // 총급여 100% 유지 → 미달 아님
      },
    }));
    expect(r.employmentResult?.employmentDrop).toBe(true);
    expect(r.employmentResult?.salaryDrop).toBe(false);
    expect(r.employmentResult?.bothViolated).toBe(false);
  });

  it("PHF-SALARY-2: 양쪽 모두 위반 → bothViolated=true", () => {
    const r = calcFamilyBusinessPostMgmt(baseInput({
      employmentTracking: {
        fiveYearData: [{ monthEnd: "2026-01", regularEmployees: 80 }],
        priorTwoYearData: [{ monthEnd: "2024-12", regularEmployees: 100 }],
        fiveYearTotalSalary: 800_000_000,
        priorTwoYearTotalSalary: 1_000_000_000,
      },
    }));
    expect(r.employmentResult?.bothViolated).toBe(true);
    expect(r.employmentResult?.threshold).toBe(90);
  });
});

// ============================================================
// PHF-AMEND — 수정신고 매핑 (별지 제9호서식, §18의2⑨)
// ============================================================
describe("PHF-AMEND — 수정신고 매핑", () => {
  it("PHF-AMEND-1/2: postMgmtResult → AmendmentReturnData + 기한 = 위반월말 + 6개월", () => {
    const post = calcFamilyBusinessPostMgmt(baseInput({
      violations: [{ date: "2027-03-15", type: "share_decrease" }],
      cgtCreditAmount: 3_000_000_000,
    }));
    const amend = buildAmendmentReturnData(post, "2027-03-15");
    expect(amend.additionalDeterminedTax).toBe(post.totalRecapture);
    expect(amend.interestPenalty).toBe(post.totalInterest);
    expect(amend.cgtCreditReceived).toBe(post.cgtCreditApplied);
    expect(amend.netPayable).toBe(post.netRecapture + post.totalInterest);
    // 2027-03-15 → endOfMonth 2027-03-31 + 6개월 = 2027-09-30
    expect(amend.amendmentDeadline).toBe("2027-09-30");
  });
});

// ============================================================
// PHF-META — 사후관리 메타 빌더 + 자산 매핑
// ============================================================
describe("PHF-META — 사후관리 메타 빌더", () => {
  const detail: FamilyBusinessDeductionDetail = {
    eligible: true,
    appliedCap: 30_000_000_000,
    operatingYears: 15,
    finalValue: 20_000_000_000,
    deduction: 20_000_000_000,
    appliedRate: 1,
    usedDirectInput: false,
    ofzExemptionActive: true,
    breakdown: [],
  };
  const estateItems = [
    { id: "a1", category: "real_estate_land", name: "공장부지", marketValue: 5_000_000_000, familyBusinessCategory: "business_real_estate" },
    { id: "a2", category: "unlisted_stock", name: "법인주식", marketValue: 15_000_000_000, familyBusinessCategory: "corporate_stock" },
    { id: "a3", category: "cash", name: "현금", marketValue: 1_000_000_000 }, // 가업 자산 아님 → 제외
  ] as unknown as EstateItem[];

  it("PHF-META-1: 가업공제 > 0 → meta set (신고기한·OFZ·자산)", () => {
    const meta = buildFamilyBusinessPostMgmtMeta({
      familyBusinessDeduction: 20_000_000_000,
      familyBusinessDetail: detail,
      estateItems,
      deathDate: "2026-01-15",
      baseTaxableAmount: 8_000_000_000,
    });
    expect(meta).toBeDefined();
    expect(meta?.appliedDeduction).toBe(20_000_000_000);
    expect(meta?.baseTaxableAmount).toBe(8_000_000_000);
    expect(meta?.deathDate).toBe("2026-01-15");
    expect(meta?.ofzExemptionActive).toBe(true);
    expect(meta?.usedDirectInput).toBe(false);
    // PHF-META-3: 신고기한 = endOfMonth(2026-01-15) + 6개월 = 2026-07-31
    expect(meta?.filingDeadline).toBe("2026-07-31");
    // 가업 자산만 (a3 cash 제외) + 타입 매핑
    expect(meta?.inheritedAssets).toEqual([
      { id: "a1", value: 5_000_000_000, type: "land" },
      { id: "a2", value: 15_000_000_000, type: "stock" },
    ]);
  });

  it("PHF-META-VAL: marketValue 없는 가업자산 → value = resolveEstateItemValue 평가액 (J-1)", () => {
    // 비상장주식·부동산은 marketValue 없이 감정가(appraisedValue)·기준시가(standardPrice)로 평가.
    //   기존 i.marketValue ?? 0 → value=0 버그. resolveEstateItemValue로 통일.
    const itemsNoMarket = [
      { id: "b1", category: "real_estate_land", name: "공장부지", appraisedValue: 5_000_000_000, familyBusinessCategory: "business_real_estate" },
      { id: "b2", category: "real_estate_building", name: "공장", standardPrice: 3_000_000_000, familyBusinessCategory: "business_real_estate" },
    ] as unknown as EstateItem[];
    const meta = buildFamilyBusinessPostMgmtMeta({
      familyBusinessDeduction: 20_000_000_000,
      familyBusinessDetail: detail,
      estateItems: itemsNoMarket,
      deathDate: "2026-01-15",
      baseTaxableAmount: 8_000_000_000,
    });
    // 현재(버그): [{value:0},{value:0}]. 수정 후: 감정가·기준시가 평가액.
    expect(meta?.inheritedAssets[0].value).toBe(5_000_000_000);
    expect(meta?.inheritedAssets[1].value).toBe(3_000_000_000);
  });

  it("PHF-META-2: 가업공제 0 → undefined", () => {
    expect(buildFamilyBusinessPostMgmtMeta({
      familyBusinessDeduction: 0,
      familyBusinessDetail: detail,
      estateItems,
      deathDate: "2026-01-15",
      baseTaxableAmount: 8_000_000_000,
    })).toBeUndefined();
  });

  it("PHF-META-4: usedDirectInput carry", () => {
    const meta = buildFamilyBusinessPostMgmtMeta({
      familyBusinessDeduction: 10_000_000_000,
      familyBusinessDetail: { ...detail, usedDirectInput: true },
      estateItems: [],
      deathDate: "2026-01-15",
      baseTaxableAmount: 8_000_000_000,
    });
    expect(meta?.usedDirectInput).toBe(true);
  });

  it("mapEstateItemToPostMgmtType: 카테고리 매핑", () => {
    expect(mapEstateItemToPostMgmtType("real_estate_land")).toBe("land");
    expect(mapEstateItemToPostMgmtType("real_estate_apartment")).toBe("building");
    expect(mapEstateItemToPostMgmtType("listed_stock")).toBe("stock");
    expect(mapEstateItemToPostMgmtType("cash")).toBe("other");
  });
});
