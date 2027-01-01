/**
 * ⑫ 취득세 입력 Zod — 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 필드
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §4 · 컴패니언 — `acquisition-input.ts`가 800줄 정책으로 커져 별도 파일)
 *
 * 엔진 타입 `BusinessReductionInput`과 1:1 미러다(키 누락은 `acquisition-input.ts` 하단 컴파일 타임 가드가 막는다).
 * 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ 몫).
 */
import { z } from "zod";

const dateOrEmpty = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식이어야 합니다")
  .optional()
  .or(z.literal(""))
  .transform((v) => v || undefined);

const yesNo = z.enum(["", "yes", "no"]).optional();

export const businessReductionShape = {
  isKnowledgeCenterReduction: z.boolean().optional(),
  knowledgeCenterRegionCode: z.string().regex(/^\d{5,10}$/, "시군구 코드 5자리 이상 숫자여야 합니다").optional(),
  knowledgeCenterPurpose: z.enum(["direct_use", "lease_sale_to_sme"]).optional(),
  knowledgeCenterBusinessFacility: z.boolean().optional(),
  knowledgeCenterSme: z.boolean().optional(),
  knowledgeCenterFirstSale: z.boolean().optional(),
  knowledgeCenterApprovalDate: dateOrEmpty,

  isStartupReduction: z.boolean().optional(),
  startupKind: z.enum(["startup_sme", "startup_venture"]).optional(),
  startupDate: dateOrEmpty,
  ventureConfirmDate: dateOrEmpty,
  startupYouth: z.boolean().optional(),
  startupOutsideCongestion: yesNo,
  startupFoundedRegionCode: z.string().regex(/^\d{5,10}$/, "시군구 코드 5자리 이상 숫자여야 합니다").optional(),
  startupPropertyRegionCode: z.string().regex(/^\d{5,10}$/, "시군구 코드 5자리 이상 숫자여야 합니다").optional(),
  startupIndustry: z
    .enum([
      "mining", "manufacturing", "construction", "info_comm", "professional_sci_tech", "facility_mgmt_support",
      "creative_arts", "waste_recycling", "logistics", "vocational_training", "tourism", "exhibition",
    ])
    .optional(),
  startupIndustryExcluded: z.boolean().optional(),
  startupNotExcludedCase: z.boolean().optional(),
  startupSameBusiness: z.boolean().optional(),
  startupSme: z.boolean().optional(),
  startupVentureQualified: z.boolean().optional(),
  startupDirectUseWhole: z.boolean().optional(),

  isFactoryRelocReduction: z.boolean().optional(),
  factoryRelocFromMajorCity: z.boolean().optional(),
  factoryRelocToOutsideCongestion: yesNo,
  factoryRelocMovedAfter2022: z.boolean().optional(),
  factoryRelocIndustryScale: z.boolean().optional(),
  factoryRelocOldOperationStartDate: dateOrEmpty,
  factoryRelocOldOperationStopDate: dateOrEmpty,
  factoryRelocOldLeased: yesNo,
  factoryRelocNewBusinessStartDate: dateOrEmpty,
  factoryRelocTrialRunDays: z.number().int().nonnegative().optional(),
  factoryRelocOldClosedDate: dateOrEmpty,
  factoryRelocLandWithBuilding: yesNo,
  factoryRelocConstructionStartDate: dateOrEmpty,
  factoryRelocJustCause: z.boolean().optional(),
  factoryRelocValueBasis: z.enum(["actual_price", "standard_value"]).optional(),
  factoryRelocOldTotal: z.number().nonnegative().optional(),
  factoryRelocNewLandTotal: z.number().nonnegative().optional(),
  factoryRelocNewBuildingTotal: z.number().nonnegative().optional(),
};
