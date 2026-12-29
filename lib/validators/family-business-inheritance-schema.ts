/**
 * 가업상속공제 입력 Zod 스키마 (상증법 §18의2 + 상증령 §15)
 *
 * property-valuation-input.ts 800줄 정책으로 sibling 분리 (2026-06-02).
 * inheritanceDeductionInputSchema.familyBusiness에서 사용.
 *
 * ⚠️ z.object는 미지의 키를 strip — FamilyBusinessInheritanceInput 신규 필드는 반드시 본 스키마에 추가.
 *    (요건 자동판정 기초데이터 누락 시 엔진 미도달)
 */
import { z } from "zod";

export const familyBusinessInheritanceInputSchema = z.object({
  businessType: z.enum(["individual", "corporate"]),
  operatingYears: z.number().int("가업 영위 연수는 만 연수(정수)로 입력하세요.").nonnegative(),
  deathDate: z.string().optional(),
  enterpriseSize: z.enum(["sme", "medium"]),
  averageRevenue3Y: z.number().nonnegative().optional(),
  priorYearRevenue: z.number().nonnegative().optional(),
  totalAssets: z.number().nonnegative().optional(),
  scaleUpFromSmeConfirmed: z.boolean().optional(),
  isEligibleIndustry: z.boolean(),
  decedentMajorShareholdingMet: z.boolean().optional(),
  isListedOnExchange: z.boolean().optional(),
  decedentCEORequirementMet: z.boolean(),
  heirIsAdult: z.boolean(),
  heirTwoYearEngagement: z.boolean(),
  decedentEarlyDeath: z.boolean().optional(),
  heirOfficerByFilingDeadline: z.boolean(),
  heirCEOWithinTwoYears: z.boolean(),
  spouseFulfillsRequirements: z.boolean().optional(),
  heirOtherEstateValue: z.number().nonnegative().optional(),
  heirDebt: z.number().nonnegative().optional(),
  // 복수가업 순차공제 (상증령 §15④ + 상증칙 §5 — PR-4). z.object strip 방지 (14지점 ⑫)
  additionalFamilyBusinesses: z
    .array(
      z.object({
        operatingYears: z.number().int("추가 가업의 영위 연수는 만 연수(정수)로 입력하세요.").nonnegative(),
        businessValue: z.number().nonnegative(),
        estateItemIds: z.array(z.string()).optional(),
        label: z.string().optional(),
        businessType: z.enum(["individual", "corporate"]).optional(),
        isEligibleIndustry: z.boolean().optional(),
        decedentMajorShareholdingMet: z.boolean().optional(),
        decedentCEORequirementMet: z.boolean().optional(),
        heirTwoYearEngagement: z.boolean().optional(),
        heirOfficerByFilingDeadline: z.boolean().optional(),
        heirCEOWithinTwoYears: z.boolean().optional(),
        enterpriseSize: z.enum(["sme", "medium"]).optional(),
        scaleUpFromSmeConfirmed: z.boolean().optional(),
        totalAssets: z.number().nonnegative().optional(),
        averageRevenue3Y: z.number().nonnegative().optional(),
        priorYearRevenue: z.number().nonnegative().optional(),
        isInOpportunityDevelopmentZone: z.boolean().optional(),
        ofzWorkforceRatio50PlusMet: z.boolean().optional(),
      }),
    )
    .optional(),
  unrelatedAssetsAcknowledged: z.boolean(),
  postManagementAcknowledged: z.boolean(),
  // 기회발전특구 특례 (상증령 §15㉕, 2026-05-21 추가)
  isInOpportunityDevelopmentZone: z.boolean().optional(),
  ofzWorkforceRatio50PlusMet: z.boolean().optional(),
  hasTaxFraudConviction: z.boolean().optional(),
  // ⑫ 요건 자동판정 기초데이터 (Phase 1, 2026-06-02) — 미추가 시 z.object 침묵 strip → 엔진 미도달
  heirId: z.string().optional(),
  coHeirIds: z.array(z.string()).optional(),
  heirBirthDate: z.string().optional(),
  heirEngagementStartDate: z.string().optional(),
  heirCEOAppointDate: z.string().optional(),
  heirIsAdultOverride: z.boolean().optional(),
  heirTwoYearEngagementOverride: z.boolean().optional(),
  heirOfficerByFilingDeadlineOverride: z.boolean().optional(),
  heirCEOWithinTwoYearsOverride: z.boolean().optional(),
  // ⑫ Phase 2 피상속인 요건 자동판정 (2026-06-02, corporate)
  decedentShareRatioNum: z.number().optional(),
  decedentShareAcquiredDate: z.string().optional(),
  decedentCEOPeriods: z
    .array(z.object({ startDate: z.string(), endDate: z.string() }))
    .optional(),
  decedentMajorShareholdingMetOverride: z.boolean().optional(),
  decedentCEORequirementMetOverride: z.boolean().optional(),
  // ⑫ 자동판정이 실제로 소비하는 별지 제1호서식 날짜 2종 (2026-09-11 추가)
  //    타입 주석은 이 둘을 「표시 전용」 블록에 두지만 엔진은 계산에 쓴다:
  //    - openingDate         → family-business-autoderive.ts:345 (피상속인 나목 대표이사 재직비율)
  //    - heirOfficerAppointDate → 동 :291 (상속인 다목 임원취임 기한)
  //    누락 시 z.object가 침묵 strip → legacy 수동 플래그(기본 false)로 떨어져 자동판정이 죽는다.
  openingDate: z.string().optional(),
  heirOfficerAppointDate: z.string().optional(),
}).superRefine((fb, ctx) => {
  // 기업 규모 요건 — ⑧ `validateFamilyBusinessEnterpriseSize`와 같은 조건(2026-09-30).
  // 비우면 엔진이 0으로 읽어(`family-business.ts`) 규모 요건이 조용히 충족됐다.
  // 중견의 매출 칸은 상속개시일에 따라 달라 `refineInheritanceRequiredInputs`가 본다(여기서는 최상위 deathDate를 못 본다).
  if (fb.enterpriseSize === "sme" && fb.totalAssets == null)
    ctx.addIssue({ code: "custom", path: ["totalAssets"], message: "중소기업은 자산총액이 필요합니다 (상증령 §15①3호 — 5천억원 미만)" });
});
