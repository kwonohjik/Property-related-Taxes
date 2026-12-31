/**
 * 가업상속공제 상속개시일 시기 게이트 — 입력 화면·결과 카드·부표 1
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FamilyBusinessDirectInputs } from "@/components/calc/inheritance/FamilyBusinessDirectInputs";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import type { FormState } from "@/components/calc/inheritance/shared";
import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import type { FamilyBusinessDeductionDetail, FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "individual", operatingYears: 30, enterpriseSize: "medium", isEligibleIndustry: true, decedentCEORequirementMet: true,
  heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false, heirCEOWithinTwoYears: false,
  unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false, ...over,
});
const text = () => document.body.textContent ?? "";
const section = (deathDate: string | undefined, fb = FB()) => {
  cleanup();
  render(<FamilyBusinessEligibilitySection familyBusiness={fb} onChange={() => {}} deathDate={deathDate} />);
};

describe("입력 화면", () => {
  it("조세포탈 칸은 2020.1.1. 이후 상속에만", () => {
    section("2019-12-31", FB({ hasTaxFraudConviction: true }));
    expect(screen.queryByText(/조세포탈·회계부정 형 확정/)).toBeNull();
    section("2020-01-01");
    expect(screen.getByText(/조세포탈·회계부정 형 확정/)).toBeTruthy();
    section("");
    expect(screen.getByText(/조세포탈·회계부정 형 확정/)).toBeTruthy();
  });

  it("기회발전특구 칸은 2024.2.29. 이후 상속에만", () => {
    section("2024-02-28", FB({ isInOpportunityDevelopmentZone: true }));
    expect(text()).not.toContain("기회발전특구 특례");
    section("2024-02-29");
    expect(text()).toContain("기회발전특구 특례");
    section("");
    expect(text()).toContain("기회발전특구 특례");
  });

  it("중견 매출 칸 — 2016.12.31.까지 직전 사업연도, 2017.1.1.부터 3개년 평균", () => {
    section("2016-12-31", FB({ priorYearRevenue: 2000 * E, averageRevenue3Y: 4000 * E }));
    expect(screen.getByText("직전 사업연도 매출액 (원)")).toBeTruthy();
    expect(screen.queryByText("직전 3개 과세기간 평균 매출액 (원)")).toBeNull();
    expect(screen.getByDisplayValue("200,000,000,000")).toBeTruthy();
    expect(text()).toContain("구 상증법 §18②1호·구 상증령 §15③");
    expect(text()).not.toContain("§15②2·3호");
    section("2017-01-01", FB({ priorYearRevenue: 2000 * E, averageRevenue3Y: 4000 * E }));
    expect(screen.getByText("직전 3개 과세기간 평균 매출액 (원)")).toBeTruthy();
    expect(screen.getByDisplayValue("400,000,000,000")).toBeTruthy();
    expect(screen.queryByText("직전 사업연도 매출액 (원)")).toBeNull();
  });

  it("담보채무 안내 — 2017.2.7. 전에는 담보채무를 빼라고 하지 않는다", () => {
    const direct = (deathDate: string) => {
      cleanup();
      render(<FamilyBusinessDirectInputs form={{ deathDate, familyBusinessValue: "", familyBusinessDirectAmount: "", familyBusinessYears: "" } as FormState} set={() => {}} />);
    };
    direct("2017-02-06");
    expect(text()).toContain("사업무관자산을 뺀");
    expect(text()).not.toContain("담보채무");
    direct("2017-02-07");
    expect(text()).toContain("담보채무·임대 부분·사업무관자산을 뺀");
  });
});

describe("결과 카드", () => {
  const detail = (over: Partial<FamilyBusinessDeductionDetail>): FamilyBusinessDeductionDetail => ({
    eligible: false, appliedCap: 0, operatingYears: 25, finalValue: 0, deduction: 0, appliedRate: 0, usedDirectInput: false, breakdown: [], ...over,
  });
  const card = (d: FamilyBusinessDeductionDetail, deathDate: string) => {
    cleanup();
    render(<FamilyBusinessDetailCard detail={d} triggerLabel="가업" triggerValue="" deathDate={deathDate} />);
  };

  it("200% 판정이 없는 중견도 자산총액이 아니라 매출액으로 적는다", () => {
    card(detail({ enterpriseSize: "medium", ineligibleReasons: ["enterprise_size_exceeded"] }), "2018-06-01");
    expect(text()).toContain("직전 3개 사업연도 평균 매출액");
    expect(text()).not.toContain("자산총액");
  });
});

// 상증령 §15③2호 — 2024.2.28. 상속까지는 「다. 삭제」·「라. 임원 취임 + 대표이사 취임」, 2024.2.29.부터 다목(임원)·라목(대표이사)으로 갈라졌다
describe("결과 카드 요건 근거 — 상속인 임원취임의 목 번호", () => {
  const meta = {
    source: { heirOfficerByFilingDeadline: "auto", heirCEOWithinTwoYears: "auto" },
    filingDeadline: "2024-08-31",
  } as unknown as FamilyBusinessDeductionDetail["resolvedRequirements"];
  const card = (deathDate?: string) => {
    cleanup();
    render(
      <FamilyBusinessDetailCard
        detail={{ eligible: true, appliedCap: 0, operatingYears: 25, finalValue: 0, deduction: 0, appliedRate: 1, usedDirectInput: false, breakdown: [], resolvedRequirements: meta }}
        triggerLabel="가업"
        triggerValue=""
        deathDate={deathDate}
      />,
    );
  };

  it.each(["2016-06-01", "2024-02-28"])("%s — 임원취임은 라목", (deathDate) => {
    card(deathDate);
    expect(text()).toContain("라. 임원취임");
    expect(text()).not.toContain("다. 임원취임");
  });

  it.each(["2024-02-29", undefined])("%s — 임원취임은 다목", (deathDate) => {
    card(deathDate);
    expect(text()).toContain("다. 임원취임");
    expect(text()).toContain("라. 대표이사");
  });
});
