/**
 * 중소기업 자산총액 근거의 시기 분기 — 2017.2.6. 이전 상속에는 상증령 §15①2·3호가 없다
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { validateFamilyBusinessEnterpriseSize } from "@/lib/calc/inheritance-validate-items";
import { enterpriseSizeBasis, smeAssetBasis } from "@/lib/tax-engine/deductions/family-business";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const FB: FamilyBusinessInheritanceInput = {
  businessType: "individual", operatingYears: 30, enterpriseSize: "sme", isEligibleIndustry: true, decedentCEORequirementMet: true,
  heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false, heirCEOWithinTwoYears: false,
  unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false,
};
const screenText = (deathDate: string) => {
  cleanup();
  render(<FamilyBusinessEligibilitySection familyBusiness={FB} onChange={() => {}} deathDate={deathDate} />);
  return document.body.textContent ?? "";
};

describe("중소기업 규모 요건 근거", () => {
  it("경계 — 2017.2.6.은 조특령, 2017.2.7.부터 상증령 §15①3호", () => {
    expect(smeAssetBasis("2017-02-06")).toBe("상증령 §15①·조특령 §2① 단서");
    expect(smeAssetBasis("2017-02-07")).toBe("상증령 §15①3호");
    expect(smeAssetBasis(undefined)).toBe("상증령 §15①3호");
    expect(enterpriseSizeBasis("2017-02-06")).toBe("구 상증법 §18②1호·상증령 §15①");
    expect(enterpriseSizeBasis("2017-02-07")).toBe("상증령 §15①②");
  });

  it("2017.2.6. 이전 중견의 규모 근거는 중소기업 정의(§15①)가 아니다", () => {
    expect(enterpriseSizeBasis("2016-06-01", "medium")).toBe("구 상증법 §18②1호·구 상증령 §15③");
    expect(enterpriseSizeBasis("2017-01-01", "medium")).toBe("구 상증법 §18②1호");
    expect(enterpriseSizeBasis("2016-06-01", "sme")).toBe("상증령 §15①·조특령 §2① 단서");
    expect(enterpriseSizeBasis("2026-06-01", "medium")).toBe("상증령 §15①②");
  });

  it("사유·검증 메시지가 같은 근거를 쓴다", () => {
    for (const [date, basis] of [["2016-06-01", "조특령 §2① 단서"], ["2026-06-01", "§15①3호"]] as const) {
      expect(familyBusinessReasonLabel("enterprise_size_exceeded", { deathDate: date })).toContain(basis);
      expect(validateFamilyBusinessEnterpriseSize({ enterpriseSize: "sme" }, date)).toContain(basis);
    }
  });

  it("자산총액 칸 안내 — 당시에 없던 호와 공시대상기업집단을 적지 않는다", () => {
    const old = screenText("2016-06-01");
    expect(old).toContain("상증령 §15①·조특령 §2①");
    expect(old).not.toContain("§15①2·3호");
    expect(old).not.toContain("공시대상기업집단");
    const now = screenText("2026-06-01");
    expect(now).toContain("상증령 §15①2·3호");
    expect(now).toContain("공시대상기업집단");
  });
});
