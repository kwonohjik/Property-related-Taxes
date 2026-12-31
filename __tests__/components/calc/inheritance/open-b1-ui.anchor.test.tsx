/**
 * Anchor — 가업 입력 화면: 개업연월일은 계산에 쓰는 칸으로 두고, 업종 토글 문구는 상속개시일 시기를 따른다.
 * 임원 취임 판정 문구의 신고기한은 국세기본법 §5① 연장 후 날짜다.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { FbHeirRequirementsSection } from "@/components/calc/inheritance/family-business/FbHeirRequirementsSection";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "individual", operatingYears: 30, enterpriseSize: "sme", isEligibleIndustry: true, decedentCEORequirementMet: true,
  heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false, heirCEOWithinTwoYears: false,
  unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false, ...over,
});
const text = () => document.body.textContent ?? "";

describe("개업연월일 위치", () => {
  it("「계산에는 사용되지 않음」 상자 밖에 있다", () => {
    render(<FamilyBusinessEligibilitySection familyBusiness={FB()} onChange={() => {}} deathDate="2024-05-01" />);
    const unused = screen.getByTestId("fb-besshi-only-fields");
    expect(unused.textContent).toContain("계산에는 사용되지 않음");
    expect(unused.textContent).not.toContain("개업연월일");
    expect(screen.getByTestId("fb-opening-date").textContent).toContain("영위기간 시작일");
  });
});

describe("업종 토글 문구", () => {
  it("2016년 상속에는 별표를 묻지 않는다", () => {
    render(<FamilyBusinessEligibilitySection familyBusiness={FB()} onChange={() => {}} deathDate="2016-06-01" />);
    expect(screen.getByText("당시 중소기업 업종 해당 (상증령 §15①)")).toBeTruthy();
    expect(text()).not.toContain("별표 업종");
    // 배지는 현행 본문을 연다 — 당시 기준 카드에는 붙이지 않는다
    expect(text()).not.toContain("§5① ↗");
  });
  it("2017.2.7.부터는 별표 업종", () => {
    render(<FamilyBusinessEligibilitySection familyBusiness={FB()} onChange={() => {}} deathDate="2017-02-07" />);
    expect(screen.getByText("별표 업종 해당 (상증령 §15①1·②1)")).toBeTruthy();
  });
  it("추가 가업 칸도 같은 문구", () => {
    render(
      <FamilyBusinessEligibilitySection
        familyBusiness={FB({ additionalFamilyBusinesses: [{ label: "둘째", operatingYears: 20, businessValue: 0 }] })}
        onChange={() => {}}
        deathDate="2016-06-01"
      />,
    );
    expect(screen.getAllByText("당시 중소기업 업종 해당 (상증령 §15①)")).toHaveLength(2);
    expect(text()).not.toContain("별표 업종");
  });
});

describe("임원 취임 판정 문구", () => {
  it("2026-04-20 상속의 신고기한은 2026-11-02", () => {
    render(
      <FbHeirRequirementsSection
        familyBusiness={FB({ heirOfficerAppointDate: "2026-11-02" })}
        heirBirthDate="1980-01-01"
        deathDate="2026-04-20"
        filingMonths={6}
        onChange={() => {}}
      />,
    );
    expect(text()).toContain("임원취임 2026-11-02 ≤ 신고기한 2026-11-02");
  });
});
