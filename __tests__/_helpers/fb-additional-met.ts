/** 추가 가업의 요건 확인 칸을 모두 갖춘 값 — 끈 칸은 그 가업만 공제에서 뺀다(상증령 §15①②③) */
export const FB_ADDITIONAL_MET = {
  businessType: "individual",
  isEligibleIndustry: true,
  decedentCEORequirementMet: true,
  heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true,
  heirCEOWithinTwoYears: true,
} as const;
