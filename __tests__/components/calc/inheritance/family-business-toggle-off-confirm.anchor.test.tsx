/**
 * 가업상속 요건 토글 OFF — 입력한 값이 하나라도 있으면 폐기 확인창을 띄운다
 * (8.42 잔여 1: 개업연월일·가업상속인 선택·재직 구간·추가 가업 등은 확인창 없이 삭제됐다)
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

afterEach(cleanup);

/** 토글 ON 직후의 값 */
const BLANK: FamilyBusinessInheritanceInput = {
  businessType: "individual", operatingYears: 0, enterpriseSize: "sme", isEligibleIndustry: false,
  decedentCEORequirementMet: false, heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false,
  heirCEOWithinTwoYears: false, unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false,
};
const row = { ...FB_ADDITIONAL_MET, operatingYears: 25, businessValue: 5_000_000_000 };

function toggleOff(over: Partial<FamilyBusinessInheritanceInput>) {
  const onChange = vi.fn();
  render(<FamilyBusinessEligibilitySection familyBusiness={{ ...BLANK, ...over }} onChange={onChange} deathDate="2025-06-01" />);
  fireEvent.click(screen.getByRole("switch", { name: /가업상속공제 요건 입력/ }));
  return { dialog: screen.queryByRole("dialog") !== null, onChange };
}

describe("값이 있으면 확인창", () => {
  it.each<[string, Partial<FamilyBusinessInheritanceInput>]>([
    ["개업연월일만", { openingDate: "1995-03-02" }],
    ["가업상속인 선택만", { heirId: "A" }],
    ["공동 가업상속인만", { coHeirIds: ["B"] }],
    ["대표이사 재직 구간만", { decedentCEOPeriods: [{ startDate: "2000-01-01", endDate: "2020-01-01" }] }],
    ["추가 가업만", { additionalFamilyBusinesses: [row] }],
    ["수동 판정 «미충족»만 (18세)", { heirIsAdultOverride: false }],
    ["수동 판정 «미충족»만 (지분)", { decedentMajorShareholdingMetOverride: false }],
    ["수동 판정 «충족»만", { heirTwoYearEngagementOverride: true }],
    ["지분율 0", { decedentShareRatioNum: 0 }],
    ["가업외 상속재산 0원", { heirOtherEstateValue: 0 }],
    ["신고서 표시 칸만", { industryName: "제조업" }],
    ["기회발전특구만", { isInOpportunityDevelopmentZone: true }],
    ["영위 연수만", { operatingYears: 25 }],
    ["업종 확인만", { isEligibleIndustry: true }],
  ])("%s", (_label, over) => {
    const { dialog, onChange } = toggleOff(over);
    expect(dialog).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("빈 값이면 바로 끈다", () => {
  it.each<[string, Partial<FamilyBusinessInheritanceInput>]>([
    ["아무것도 없음", {}],
    ["사업 유형만 바꿈", { businessType: "corporate" }],
    ["기업 규모만 바꿈", { enterpriseSize: "medium" }],
    ["껐다 켠 체크 칸(false)", { spouseFulfillsRequirements: false, isListedOnExchange: false, hasTaxFraudConviction: undefined }],
    ["지운 칸(undefined·빈 문자열·빈 배열)", { openingDate: undefined, industryName: "", decedentCEOPeriods: [], additionalFamilyBusinesses: [], coHeirIds: [], heirIsAdultOverride: undefined }],
    ["계산 때 주입하는 키", { deathDate: "2025-06-01", decedentType: "resident", heirIsStatutory: true }],
  ])("%s", (_label, over) => {
    const { dialog, onChange } = toggleOff(over);
    expect(dialog).toBe(false);
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
