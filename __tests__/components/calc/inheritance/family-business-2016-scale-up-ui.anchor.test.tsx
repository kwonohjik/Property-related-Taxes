/**
 * 2016년 상속의 「규모의 확대 등」 확인 칸 — 입력 화면·순차공제 미리보기·결과 카드
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { radioValues } from "../../_helpers/radio-values";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import type { FamilyBusinessDeductionDetail, FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

afterEach(cleanup);

const E = 100_000_000;
const TITLE = /규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업/;
type Additional = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "individual", operatingYears: 12, enterpriseSize: "medium", priorYearRevenue: 2000 * E, isEligibleIndustry: true,
  decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true,
  heirCEOWithinTwoYears: true, heirEngagementStartDate: "2000-01-01", heirOfficerAppointDate: "2016-07-01",
  heirCEOAppointDate: "2017-01-01", unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true, ...over,
});
const heirs = [{ id: "A", relation: "child" as const, name: "A", birthDate: "1980-01-01", isHeir: true }];
const section = (deathDate: string, fb: FamilyBusinessInheritanceInput, onChange = vi.fn()) => {
  cleanup();
  const view = render(
    <FamilyBusinessEligibilitySection familyBusiness={fb} onChange={onChange} deathDate={deathDate} heirs={heirs} manualBusinessValue={100 * E} />,
  );
  return { ...view, onChange };
};
const text = () => document.body.textContent ?? "";
const row = (over: Partial<Additional> = {}): Additional => ({
  ...FB_ADDITIONAL_MET, operatingYears: 25, businessValue: 300 * E, totalAssets: 1000 * E, priorYearRevenue: 2000 * E, averageRevenue3Y: 2000 * E, ...over,
});

describe("주 가업 확인 칸", () => {
  it("2016년 중견에만 보인다", () => {
    for (const death of ["2016-01-01", "2016-12-31"]) {
      section(death, FB());
      expect(screen.getByRole("switch", { name: TITLE })).toBeTruthy();
    }
    section("2016-06-01", FB({ enterpriseSize: "sme" }));
    expect(screen.queryByRole("switch", { name: TITLE })).toBeNull();
    section("2017-01-01", FB());
    expect(screen.queryByRole("switch", { name: TITLE })).toBeNull();
  });

  it("켜면 true, 끄면 지운다 · 미리보기 사유", () => {
    const { onChange } = section("2016-06-01", FB());
    expect(text()).toContain("인지 확인되지 않음");
    fireEvent.click(screen.getByRole("switch", { name: TITLE }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ scaleUpFromSmeConfirmed: true }));
    const on = section("2016-06-01", FB({ scaleUpFromSmeConfirmed: true }));
    expect(text()).toContain("입력한 요건 충족");
    fireEvent.click(screen.getByRole("switch", { name: TITLE }));
    expect(on.onChange.mock.calls[0][0].scaleUpFromSmeConfirmed).toBeUndefined();
  });
});

describe("추가 가업 행", () => {
  it("규모 기본값 없음 — 2016년 중견만 확인 칸", () => {
    const { container, onChange } = section("2016-06-01", FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row()] }));
    expect(radioValues(container, "fb-additional-size-0")).toEqual(["sme", "medium"]);
    expect(container.querySelector('input[name="fb-additional-size-0"]:checked')).toBeNull();
    expect(screen.queryByRole("switch", { name: TITLE })).toBeNull();
    expect(text()).not.toContain("순차공제 미리보기");
    fireEvent.click(container.querySelector('input[name="fb-additional-size-0"][value="medium"]')!);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ additionalFamilyBusinesses: [expect.objectContaining({ enterpriseSize: "medium" })] }),
    );
    section("2016-06-01", FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row({ enterpriseSize: "medium" })] }));
    expect(screen.getByRole("switch", { name: TITLE })).toBeTruthy();
    const later = section("2017-01-01", FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row({ enterpriseSize: "medium" })] }));
    expect(radioValues(later.container, "fb-additional-size-0")).toEqual(["sme", "medium"]);
    expect(screen.queryByRole("switch", { name: TITLE })).toBeNull();
  });

  it("미리보기 — 확인되지 않은 추가 가업은 뺀다", () => {
    section("2016-06-01", FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row({ enterpriseSize: "medium" })] }));
    expect(text()).toContain("총한도 20,000,000,000");
    section("2016-06-01", FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row({ enterpriseSize: "medium", scaleUpFromSmeConfirmed: true })] }));
    expect(text()).toContain("총한도 50,000,000,000");
    expect(text()).toContain("복수가업 공제 합계40,000,000,000");
  });

  it("미리보기 — 주 가업만 빠지면 추가 가업 금액을 보인다", () => {
    section("2016-06-01", FB({ additionalFamilyBusinesses: [row({ enterpriseSize: "sme" })] }));
    expect(screen.getByTestId("fb-main-excluded-note")).toBeTruthy();
    expect(screen.queryByTestId("fb-multi-preview-ineligible")).toBeNull();
    expect(text()).toContain("복수가업 공제 합계30,000,000,000");
    expect(text()).not.toContain("✗ 자격 미충족");
  });
});

describe("추가 가업 행 — 기업별 매출·특구", () => {
  const OFZ = /이 가업의 본사가 기회발전특구/;

  it("규모에 맞는 금액 칸 하나 — 중소는 자산총액, 중견은 시기별 매출", () => {
    const at = (death: string, over: Partial<Additional>) => {
      section(death, FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row(over)] }));
      return screen.getByTestId("fb-additional-size-0").textContent;
    };
    expect(at("2026-06-01", { enterpriseSize: "sme" })).toContain("이 가업의 자산총액");
    expect(at("2026-06-01", { enterpriseSize: "medium" })).toContain("직전 3개 사업연도 평균 매출액");
    expect(at("2016-06-01", { enterpriseSize: "medium" })).toContain("직전 사업연도 매출액");
  });

  it("특구 칸은 2024.2.29. 이후만 — 켜면 true, 끄면 지운다", () => {
    const fb = FB({ enterpriseSize: "sme", additionalFamilyBusinesses: [row({ enterpriseSize: "sme" })] });
    section("2024-02-28", fb);
    expect(screen.queryByRole("switch", { name: OFZ })).toBeNull();
    const { onChange } = section("2024-02-29", fb);
    fireEvent.click(screen.getByRole("switch", { name: OFZ }));
    expect(onChange.mock.calls[0][0].additionalFamilyBusinesses[0].isInOpportunityDevelopmentZone).toBe(true);
  });

  it("규모를 넘은 추가 가업은 사유를 보이고 순차공제에서 뺀다", () => {
    section("2026-06-01", FB({
      enterpriseSize: "sme", totalAssets: 1000 * E, heirCEOAppointDate: "2027-01-01", heirOfficerAppointDate: "2026-07-01",
      additionalFamilyBusinesses: [row({ enterpriseSize: "medium", averageRevenue3Y: 6000 * E })],
    }));
    expect(screen.getByTestId("fb-additional-excluded-0").textContent).toContain("평균 매출액이 5천억원 이상");
    expect(text()).toContain("총한도 30,000,000,000");
  });

  it("공제액 직접 입력 — 규모·특구 칸이 없다", () => {
    render(
      <FamilyBusinessEligibilitySection
        familyBusiness={FB({ additionalFamilyBusinesses: [row()] })}
        onChange={vi.fn()} deathDate="2026-06-01" heirs={heirs} usesDirectAmount
      />,
    );
    expect(screen.queryByTestId("fb-additional-size-0")).toBeNull();
    expect(screen.queryByTestId("fb-additional-ofz-0")).toBeNull();
  });
});

describe("결과 카드", () => {
  it("뺀 가업과 이유", () => {
    const detail: FamilyBusinessDeductionDetail = {
      eligible: true, appliedCap: 50_000_000_000, operatingYears: 25, finalValue: 300 * E, deduction: 300 * E, appliedRate: 1,
      usedDirectInput: false, breakdown: [], excludedBusinesses: [{ label: "주 가업", reason: "scale_up_from_sme_unconfirmed" }],
    };
    render(<FamilyBusinessDetailCard detail={detail} triggerLabel="가업" triggerValue="" deathDate="2016-06-01" />);
    expect(screen.getByTestId("fb-excluded-businesses").textContent).toContain("주 가업 — 중견기업 — 「규모의 확대 등");
  });
});
