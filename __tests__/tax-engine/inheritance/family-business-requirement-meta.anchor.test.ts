/** 결과에 싣는 요건 판정 메타 — 판정에 쓴 값을 함께 싣고, 개인사업에는 지분 요건 줄이 없다 */
import { describe, expect, it } from "vitest";

import { familyBusinessRequirementMeta } from "@/lib/tax-engine/deductions/family-business-per-business";

type Resolved = Parameters<typeof familyBusinessRequirementMeta>[0];

const resolved = (businessType: "individual" | "corporate"): Resolved =>
  ({
    source: { heirIsAdult: "legacy", decedentMajorShareholdingMet: "legacy", decedentCEORequirementMet: "legacy" },
    resolvedInput: { businessType, heirIsAdult: false, decedentMajorShareholdingMet: true, decedentCEORequirementMet: true },
  }) as Resolved;

describe("familyBusinessRequirementMeta", () => {
  it("법인은 지분 요건까지, 판정에 쓴 값과 함께 싣는다", () => {
    expect(familyBusinessRequirementMeta(resolved("corporate")).met).toEqual({
      heirIsAdult: false,
      decedentMajorShareholdingMet: true,
      decedentCEORequirementMet: true,
    });
  });

  it("개인사업은 지분 요건을 싣지 않는다", () => {
    const meta = familyBusinessRequirementMeta(resolved("individual"));
    expect(Object.keys(meta.source)).toEqual(["heirIsAdult", "decedentCEORequirementMet"]);
    expect(Object.keys(meta.met)).toEqual(["heirIsAdult", "decedentCEORequirementMet"]);
  });

  it("배우자 간주 충족이면 상속인 요건 4종이 면제, 특구 특례는 라목만 면제", () => {
    const base = resolved("corporate");
    const spouse = familyBusinessRequirementMeta({
      ...base,
      resolvedInput: { ...base.resolvedInput, spouseFulfillsRequirements: true },
    } as Resolved);
    expect(spouse.waived).toEqual({
      heirIsAdult: "spouse",
      heirTwoYearEngagement: "spouse",
      heirOfficerByFilingDeadline: "spouse",
      heirCEOWithinTwoYears: "spouse",
    });
    const ofz = familyBusinessRequirementMeta({
      ...base,
      resolvedInput: {
        ...base.resolvedInput,
        deathDate: "2025-01-10",
        isInOpportunityDevelopmentZone: true,
        ofzWorkforceRatio50PlusMet: true,
        heirCEOWithinTwoYears: false,
      },
    } as Resolved);
    expect(ofz.waived).toEqual({ heirCEOWithinTwoYears: "ofz" });
    expect(familyBusinessRequirementMeta(base).waived).toBeUndefined();
  });
});
