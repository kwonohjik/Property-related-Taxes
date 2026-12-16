/**
 * 종합부동산세 합산배제 판정 테스트 (T-18)
 * 종합부동산세법 §8②, 시행령 §3·§4 기반
 */

import { describe, it, expect } from "vitest";
import {
  validateRentalExclusion,
  validateOtherExclusion,
  applyAggregationExclusion,
} from "../../lib/tax-engine/comprehensive-tax";
import { COMPREHENSIVE_EXCL } from "../../lib/tax-engine/legal-codes";
import type {
  PropertyForExclusion,
  RentalExclusionInput,
  OtherExclusionInput,
} from "../../lib/tax-engine/types/comprehensive.types";
import { NA8_NOT_APPLICABLE } from "./_helpers/comprehensive-8na-not-applicable";

const ASSESSMENT_DATE = new Date("2024-06-01");
/** 영 §4①4호 — 세대원 인가·현재 운영·고유번호 2015.6.1. 부여(2024.6.1. 현재 9년) */
const DAYCARE_OK = {
  daycareKind: "licensed_non_public",
  daycareHouseholdOperated: true,
  daycareOperatingNow: true,
  daycareNumberDate: new Date("2015-06-01"),
} satisfies OtherExclusionInput;

// ============================================================
// 임대주택 합산배제 (시행령 §3)
// ============================================================

describe("validateRentalExclusion — 임대주택 합산배제", () => {
  const baseRentalInput: RentalExclusionInput = {
    qualifyingUnitCount: 2, // §3①1·3·7·10호 「2호 이상」 충족 — 그 게이트는 two-plus-units anchor
    registrationType: "private_purchase_long",
    ...NA8_NOT_APPLICABLE,
    rentalRegistrationDate: new Date("2020-01-01"),
    businessRegistrationDate: new Date("2020-01-01"), // 세무서 사업자등록(§3① 각 호 외의 부분 · T-13)
    rentalStartDate: new Date("2020-02-01"),
    assessedValue: 500_000_000,  // 5억 (수도권 6억 이하)
    area: 75,                    // 75㎡ (85㎡ 이하)
    location: "metro",
    currentRent: 1_000_000,
    isInitialContract: true,
    assessmentDate: ASSESSMENT_DATE,
  };

  // T01: 수도권 민간매입 장기일반 — 요건 전부 충족 → 합산배제
  it("T01: 요건 전부 충족 → 합산배제 (isExcluded: true)", () => {
    const result = validateRentalExclusion(baseRentalInput);
    expect(result.isExcluded).toBe(true);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.PRIVATE_PURCHASE_RENTAL_LONG);
  });

  // T02: 공시가격 7억 초과 → 배제 불가
  it("T02: 공시가격 7억 초과(수도권 6억 기준) → 배제 불가", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      assessedValue: 700_000_000,
    });
    expect(result.isExcluded).toBe(false);
    expect(result.failReasons).toContain(COMPREHENSIVE_EXCL.PRICE_EXCEEDED);
  });

  // T03: 수도권 공공지원민간임대 건설형 — 공시가격 8억 → 9억 기준 충족
  it("T03: 공공지원민간임대 건설형 수도권 8억 → 9억 기준 충족 → 합산배제", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationType: "public_support_construction",
      assessedValue: 800_000_000,
      // 9억 기준은 2021.2.17. 이후 사용승인분만(부칙<제31447호> §2) — 그 전·모름이면 6억(comprehensive-exclusion-price-era.anchor.test.ts)
      usageApprovalDate: new Date("2022-01-01"),
    });
    expect(result.isExcluded).toBe(true);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.PUBLIC_SUPPORT_CONSTRUCTION_RENTAL);
  });

  // T04: 임대료 증가율 6% → 5% 초과 → 배제 불가
  it("T04: 임대료 증가율 6% 초과 → 배제 불가", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      isInitialContract: false,
      previousRent: 1_000_000,
      currentRent: 1_061_000,  // 6.1% 인상
    });
    expect(result.isExcluded).toBe(false);
    expect(result.failReasons).toContain(COMPREHENSIVE_EXCL.RENT_INCREASE_EXCEEDED);
  });

  // T05: 기존임대(§3①3호, 비읍면) 90㎡ → 85㎡ 초과 → 배제 불가
  // ※ private_purchase_long(매입임대)은 면적 제한 없음(§3①2호) → 수정 시행령 §3① 반영
  it("T05: 기존임대 전용면적 90㎡(비읍면 85㎡ 기준) 초과 → 배제 불가", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationType: "existing_rental",
      area: 90,
      isEupMyeonArea: false,
    });
    expect(result.isExcluded).toBe(false);
    expect(result.failReasons).toContain(COMPREHENSIVE_EXCL.AREA_EXCEEDED);
  });

  // T06: 임대 미개시 (과세기준일 이후 임대개시)
  it("T06: 임대 미개시 (임대개시일 > 과세기준일) → 배제 불가", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      rentalStartDate: new Date("2024-07-01"),  // 과세기준일 이후
    });
    expect(result.isExcluded).toBe(false);
    expect(result.failReasons).toContain(COMPREHENSIVE_EXCL.RENTAL_NOT_STARTED);
  });

  // 임대료 증가율 딱 5% → 허용
  it("T04-boundary: 임대료 증가율 정확히 5% → 합산배제", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      isInitialContract: false,
      previousRent: 1_000_000,
      currentRent: 1_050_000,  // 5.0% 인상
    });
    expect(result.isExcluded).toBe(true);
  });
});

// ============================================================
// 의무임대기간 검증 (시행령 §3① "N년 이상 계속하여 임대")
// GAP-1: 말소 차단 + 미충족 경고 이분화
// ============================================================

describe("validateRentalExclusion — 의무임대기간 (GAP-1)", () => {
  const baseRentalInput: RentalExclusionInput = {
    qualifyingUnitCount: 2, // §3①1·3·7·10호 「2호 이상」 충족 — 그 게이트는 two-plus-units anchor
    registrationType: "public_support_construction",  // 10년 의무 — §3①7호 (공공지원 건설형)
    usageApprovalDate: new Date("2022-01-01"),  // 8억이 9억 구간에 들도록(부칙<제31447호> §2 — 2021.2.17. 이후 사용승인)
    ...NA8_NOT_APPLICABLE,
    rentalRegistrationDate: new Date("2020-01-01"),
    businessRegistrationDate: new Date("2020-01-01"), // 세무서 사업자등록(§3① 각 호 외의 부분 · T-13)
    rentalStartDate: new Date("2020-02-01"),
    assessedValue: 800_000_000,  // 8억 (공공지원 수도권 9억 이하)
    area: 75,
    location: "metro",
    currentRent: 1_500_000,
    isInitialContract: true,
    assessmentDate: ASSESSMENT_DATE,
  };

  // Anchor-1: 등록 말소일이 과세기준일 이전 → 합산배제 거부
  it("Anchor-1: 말소일 < 과세기준일 → REGISTRATION_REVOKED (배제 거부)", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationRevokedDate: new Date("2023-05-01"),  // 과세기준일 2024-06-01 이전
    });
    expect(result.isExcluded).toBe(false);
    expect(result.failReasons).toContain(COMPREHENSIVE_EXCL.REGISTRATION_REVOKED);
  });

  // Anchor-2: 경과 연수 < 의무기간, 말소 없음 → 배제 유지 + 경고
  it("Anchor-2: 경과 3년 < 의무 10년, 말소 없음 → isExcluded:true + warnings", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      actualRentalYears: 3,
    });
    expect(result.isExcluded).toBe(true);
    expect(result.warnings).toBeDefined();
    expect(result.warnings!.length).toBeGreaterThan(0);
    expect(result.warnings![0]).toContain("10");  // 의무기간 안내 포함
  });

  // T-MP-1: 경과 ≥ 의무기간 → 경고 없음
  it("T-MP-1: 경과 12년 ≥ 의무 10년 → isExcluded:true, warnings 없음", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      actualRentalYears: 12,
    });
    expect(result.isExcluded).toBe(true);
    expect(result.warnings).toBeUndefined();
  });

  // T-MP-2: 5년 의무 유형(구법 매입 단기)·경과 3년 → 경고
  it("T-MP-2: private_purchase_short 5년 의무·경과 3년 → warnings(5년 안내)", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationType: "private_purchase_short",
      // 2호 민간매입은 2018.3.31.(4.2.) 이전 사업자등록등 주택만(시행령 §3①2호 단서) — 이 테스트는 의무기간 경고만 본다
      rentalRegistrationDate: new Date("2017-01-01"),
      businessRegistrationDate: new Date("2017-01-01"),
      assessedValue: 500_000_000,  // 일반 임대 수도권 6억 이하
      actualRentalYears: 3,
    });
    expect(result.isExcluded).toBe(true);
    expect(result.warnings![0]).toContain("5");
  });

  // T-MP-3: 말소일 = 과세기준일 당일 → 거부 (경계, <= 비교)
  it("T-MP-3: 말소일 = 과세기준일 당일 → 배제 거부", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationRevokedDate: new Date("2024-06-01"),
    });
    expect(result.isExcluded).toBe(false);
    expect(result.failReasons).toContain(COMPREHENSIVE_EXCL.REGISTRATION_REVOKED);
  });

  // T-MP-4: 말소일 > 과세기준일 (미래 말소 예정) → 배제 유지
  it("T-MP-4: 말소일 > 과세기준일 (미래 예정) → 배제 유지", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationRevokedDate: new Date("2024-12-01"),
    });
    expect(result.isExcluded).toBe(true);
  });

  // T-MP-5: 신규 2필드 미입력 → 기존 동작 보존 (경고·차단 없음)
  it("T-MP-5: 신규 필드 미입력 → isExcluded:true, warnings 없음 (회귀 보존)", () => {
    const result = validateRentalExclusion(baseRentalInput);
    expect(result.isExcluded).toBe(true);
    expect(result.warnings).toBeUndefined();
  });

  // T-MP-6: 공공매입 — 5년 의무·경과 7년 → 충족 → 경고 없음
  it("T-MP-6: public_purchase 5년 의무·경과 7년 → 경고 없음", () => {
    const result = validateRentalExclusion({
      ...baseRentalInput,
      registrationType: "public_purchase",
      assessedValue: 500_000_000,
      actualRentalYears: 7,
    });
    expect(result.isExcluded).toBe(true);
    expect(result.warnings).toBeUndefined();
  });
});

// ============================================================
// 기타 합산배제 주택 (시행령 §4)
// ============================================================

describe("validateOtherExclusion — 기타 합산배제", () => {
  const baseProp: PropertyForExclusion = {
    propertyId: "p1",
    assessedValue: 400_000_000,
    area: 80,
    location: "metro",
    exclusionType: "unsold_housing",
  };
  // 영 §4①3호 · 규칙 §4 — 사업계획승인자가 건축·소유 · 사업자등록 · 재산세 최초 성립일부터 5년 미경과
  const unsoldBase: OtherExclusionInput = {
    unsoldApprovalKind: "housing_act_15",
    unsoldBusinessRegistered: true,
    unsoldBuiltAndOwned: true,
  };

  // T07: 미분양주택 — 재산세 최초 성립일 2020.6.1. → 2024.6.1. 현재 4년 경과(5년 미경과) → 합산배제
  it("T07: 미분양주택 재산세 최초 성립 4년 경과 (5년 미경과) → 합산배제", () => {
    const info: OtherExclusionInput = { ...unsoldBase, unsoldFirstPropertyTaxDate: new Date("2020-06-01") };
    const result = validateOtherExclusion(baseProp, "unsold_housing", info, ASSESSMENT_DATE);
    expect(result.isExcluded).toBe(true);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.UNSOLD_HOUSING);
  });

  // T08: 2018.6.1. 최초 성립 → 2024.6.1. 현재 6년 경과 → 5년 만료(2024는 경과조치 없음)
  it("T08: 미분양주택 최초 성립 6년 경과 → 5년 만료 → 배제 불가", () => {
    const info: OtherExclusionInput = { ...unsoldBase, unsoldFirstPropertyTaxDate: new Date("2018-06-01") };
    const result = validateOtherExclusion(baseProp, "unsold_housing", info, ASSESSMENT_DATE);
    expect(result.isExcluded).toBe(false);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.UNSOLD_PERIOD_EXPIRED);
  });

  // T09: 사업자등록을 하지 않은 자 → 배제 불가 (구 「최초 매각」 요건은 법령에 없다)
  it("T09: 미분양주택 과세기준일 현재 사업자등록 없음 → 배제 불가", () => {
    const info: OtherExclusionInput = {
      ...unsoldBase,
      unsoldBusinessRegistered: false,
      unsoldFirstPropertyTaxDate: new Date("2023-06-01"),
    };
    const result = validateOtherExclusion(baseProp, "unsold_housing", info, ASSESSMENT_DATE);
    expect(result.isExcluded).toBe(false);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.UNSOLD_NO_BUSINESS_REGISTRATION);
  });

  // T10: 가정어린이집 — 인가증 보유, 실사용 중 → 합산배제
  it("T10: 어린이집 — 세대원 인가·현재 운영·고유번호 부여 후 5년 이상 → 합산배제", () => {
    const info: OtherExclusionInput = DAYCARE_OK;
    const result = validateOtherExclusion(baseProp, "daycare_housing", info, ASSESSMENT_DATE);
    expect(result.isExcluded).toBe(true);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.DAYCARE_HOUSING);
  });

  // T11: 사원용 주택 — 무상 제공(보증금 0), 80㎡(국민주택규모 이하), 제외 대상 종업원 아님 → 합산배제
  it("T11: 사원용 주택 무상 제공, 80㎡ → 합산배제", () => {
    const info: OtherExclusionInput = {
      isProvidedToEmployee: true,
      employeeDepositWon: 0,
      employeeExcludedRelation: false,
    };
    const result = validateOtherExclusion({ ...baseProp, exclusionType: "employee_housing" }, "employee_housing", info, ASSESSMENT_DATE);
    expect(result.isExcluded).toBe(true);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.EMPLOYEE_HOUSING);
  });

  // T12: 사원용 주택 — 보증금이 공시가격 4억의 10%(4천만원)를 넘으면 저가 제공이 아니다
  it("T12: 사원용 주택 보증금이 공시가격의 10% 초과 → 배제 불가", () => {
    const info: OtherExclusionInput = {
      isProvidedToEmployee: true,
      employeeDepositWon: 40_000_001,
      employeeExcludedRelation: false,
    };
    const result = validateOtherExclusion({ ...baseProp, exclusionType: "employee_housing" }, "employee_housing", info, ASSESSMENT_DATE);
    expect(result.isExcluded).toBe(false);
    expect(result.reason).toBe(COMPREHENSIVE_EXCL.EMPLOYEE_NOT_LOW_PRICE);
  });
});

// ============================================================
// 합산배제 일괄 판정 + 과세표준 통합
// ============================================================

describe("applyAggregationExclusion — 일괄 판정", () => {
  // T13: 3주택 중 1주택 합산배제 → 과세표준 변동 확인
  it("T13: 3주택 (5억/4억/3억) 중 3억짜리 1주택 합산배제 → 총배제액 3억", () => {
    const properties: PropertyForExclusion[] = [
      {
        propertyId: "p1",
        assessedValue: 500_000_000,
        area: 80,
        location: "metro",
        exclusionType: "none",
      },
      {
        propertyId: "p2",
        assessedValue: 400_000_000,
        area: 80,
        location: "metro",
        exclusionType: "none",
      },
      {
        propertyId: "p3",
        assessedValue: 300_000_000,
        area: 75,
        location: "non_metro",
        exclusionType: "private_purchase_rental_long",
        rentalInfo: {
          registrationType: "private_purchase_long",
          ...NA8_NOT_APPLICABLE,
          rentalRegistrationDate: new Date("2020-01-01"),
          businessRegistrationDate: new Date("2020-01-01"), // 세무서 사업자등록(§3① 각 호 외의 부분 · T-13)
          rentalStartDate: new Date("2020-02-01"),
          assessedValue: 300_000_000,
          area: 75,
          location: "non_metro",
          currentRent: 500_000,
          isInitialContract: true,
          assessmentDate: ASSESSMENT_DATE,
        },
      },
    ];

    const result = applyAggregationExclusion(properties, ASSESSMENT_DATE);
    expect(result.totalExcludedValue).toBe(300_000_000);
    expect(result.excludedCount).toBe(1);
    expect(result.includedCount).toBe(2);
  });

  // T14: 복수 합산배제 — 2주택 배제 → 나머지 1주택만 합산
  it("T14: 2주택 합산배제 → 배제 주택 수 2, 포함 1", () => {
    const properties: PropertyForExclusion[] = [
      {
        propertyId: "p1",
        assessedValue: 500_000_000,
        area: 80,
        location: "metro",
        exclusionType: "none",
      },
      {
        propertyId: "p2",
        assessedValue: 400_000_000,
        area: 75,
        location: "metro",
        exclusionType: "private_purchase_rental_long",
        rentalInfo: {
          registrationType: "private_purchase_long",
          ...NA8_NOT_APPLICABLE,
          rentalRegistrationDate: new Date("2020-01-01"),
          businessRegistrationDate: new Date("2020-01-01"), // 세무서 사업자등록(§3① 각 호 외의 부분 · T-13)
          rentalStartDate: new Date("2020-02-01"),
          assessedValue: 400_000_000,
          area: 75,
          location: "metro",
          currentRent: 1_000_000,
          isInitialContract: true,
          assessmentDate: ASSESSMENT_DATE,
        },
      },
      {
        propertyId: "p3",
        assessedValue: 300_000_000,
        area: 75,
        location: "non_metro",
        exclusionType: "daycare_housing",
        otherInfo: DAYCARE_OK,
      },
    ];

    const result = applyAggregationExclusion(properties, ASSESSMENT_DATE);
    expect(result.excludedCount).toBe(2);
    expect(result.includedCount).toBe(1);
    expect(result.totalExcludedValue).toBe(700_000_000);
  });

  // T15: 전체 합산배제 → 합산 공시가격 0 → 종부세 0원
  it("T15: 전체 합산배제 → totalExcludedValue = 전체 공시가격 합계", () => {
    const properties: PropertyForExclusion[] = [
      {
        propertyId: "p1",
        assessedValue: 500_000_000,  // 5억 (수도권 6억 이하 → 합산배제 충족)
        area: 75,
        location: "metro",           // 수도권 (6억 기준 적용)
        exclusionType: "private_purchase_rental_long",
        rentalInfo: {
          registrationType: "private_purchase_long",
          ...NA8_NOT_APPLICABLE,
          rentalRegistrationDate: new Date("2020-01-01"),
          businessRegistrationDate: new Date("2020-01-01"), // 세무서 사업자등록(§3① 각 호 외의 부분 · T-13)
          rentalStartDate: new Date("2020-02-01"),
          assessedValue: 500_000_000,
          area: 75,
          location: "metro",
          currentRent: 500_000,
          isInitialContract: true,
          assessmentDate: ASSESSMENT_DATE,
        },
      },
      {
        propertyId: "p2",
        assessedValue: 250_000_000,
        area: 75,
        location: "non_metro",
        exclusionType: "private_purchase_rental_long",
        rentalInfo: {
          registrationType: "private_purchase_long",
          ...NA8_NOT_APPLICABLE,
          rentalRegistrationDate: new Date("2020-01-01"),
          businessRegistrationDate: new Date("2020-01-01"), // 세무서 사업자등록(§3① 각 호 외의 부분 · T-13)
          rentalStartDate: new Date("2020-02-01"),
          assessedValue: 250_000_000,
          area: 75,
          location: "non_metro",
          currentRent: 400_000,
          isInitialContract: true,
          assessmentDate: ASSESSMENT_DATE,
        },
      },
    ];

    const result = applyAggregationExclusion(properties, ASSESSMENT_DATE);
    expect(result.totalExcludedValue).toBe(750_000_000);
    expect(result.excludedCount).toBe(2);
    expect(result.includedCount).toBe(0);
  });
});
