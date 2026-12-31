/**
 * 가업 요건 조항 번호 — 상속개시일에 시행 중이던 상증령 (2026-12-30).
 * 2016.2.5. 전: 지분 §15③ 본문 · 대표이사 §15④1호 · 상속인 §15④2호 (MST 171442).
 * 임원 취임이 다목인 것은 2024.2.29. 이후 상속.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { FbHeirRequirementsSection } from "@/components/calc/inheritance/family-business/FbHeirRequirementsSection";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";

afterEach(cleanup);

const PRE = "2016-02-04";
const POST = "2016-02-05";

describe("조항 번호 헬퍼", () => {
  it("2016.2.5. 경계", () => {
    expect(familyBusinessRequirementCitation("share", PRE)).toBe("구 상증령 §15③");
    expect(familyBusinessRequirementCitation("ceo", PRE)).toBe("구 상증령 §15④1호");
    expect(familyBusinessRequirementCitation("heirEngagement", PRE, true)).toBe("구 상증령 §15④2호나목");
    expect(familyBusinessRequirementCitation("heirOfficer", PRE)).toBe("구 상증령 §15④2호 라");
    expect(familyBusinessRequirementCitation("share", POST)).toBe("상증령 §15③1호 가");
    expect(familyBusinessRequirementCitation("ceo", POST, true)).toBe("상증령 §15③1호나목");
    expect(familyBusinessRequirementCitation("heirAdult", POST)).toBe("상증령 §15③2호 가");
  });

  it("임원 취임 목 — 2024.2.29. 경계 · 상속개시일이 없으면 현행", () => {
    expect(familyBusinessRequirementCitation("heirOfficer", "2024-02-28")).toBe("상증령 §15③2호 라");
    expect(familyBusinessRequirementCitation("heirOfficer", "2024-02-29")).toBe("상증령 §15③2호 다");
    expect(familyBusinessRequirementCitation("heirOfficer", undefined)).toBe("상증령 §15③2호 다");
  });

  it("결과 사유도 같은 번호", () => {
    expect(familyBusinessReasonLabel("heir_not_adult", { deathDate: PRE })).toContain("구 상증령 §15④2호 가");
    expect(familyBusinessReasonLabel("heir_officer_not_appointed", { deathDate: "2023-01-01" })).toContain("§15③2호 라");
  });
});

describe("화면", () => {
  const heirSection = (deathDate: string) =>
    render(<FbHeirRequirementsSection
        deathDate={deathDate}
        familyBusiness={{} as never}
        heirBirthDate={undefined}
        filingMonths={6}
        onChange={() => {}}
      />).container
      .textContent ?? "";

  it("2016.2.4. 상속 — §15④2호, 배우자 간주는 가·나·라", () => {
    const text = heirSection(PRE);
    expect(text).toContain("구 상증령 §15④2호 나");
    expect(text).toContain("라. 신고기한까지 임원 취임");
    expect(text).toContain("가·나·라");
    expect(text).not.toContain("§15③");
  });

  it("2026년 상속 — 종전 문구 그대로", () => {
    const text = heirSection("2026-06-01");
    expect(text).toContain("다. 신고기한까지 임원 취임 (상증령 §15③2호 다)");
    expect(text).toContain("가~라");
    expect(text).not.toContain("§15④");
  });

  const eligibility = (deathDate: string) =>
    render(
      <FamilyBusinessEligibilitySection
        deathDate={deathDate}
        familyBusiness={
          {
            businessType: "corporate",
            enterpriseSize: "sme",
            operatingYears: 20,
            isEligibleIndustry: true,
            decedentCEORequirementMet: true,
            heirTwoYearEngagement: true,
          } as never
        }
        onChange={() => {}}
      />,
    ).container.textContent ?? "";

  it("중소기업기준 개정 유예(조특령 §2⑤) 안내는 2017.2.6. 이전 상속에만", () => {
    expect(eligibility("2017-02-06")).toContain("조특령 §2⑤");
    cleanup();
    expect(eligibility("2017-02-07")).not.toContain("조특령 §2⑤");
  });
});
