/**
 * 증여세·공용 보조 Zod 스키마 — property-valuation-input.ts 800줄 정책 분리 (2026-06-07)
 *
 * giftDeductionInputSchema / giftTaxCreditInputSchema / appraisalFeeSchema 분리.
 * 외부 import 경로 보존: property-valuation-input.ts에서 re-export.
 */
import { z } from "zod";

// ============================================================
// 증여공제 입력 스키마
// ============================================================

const donorRelationEnum = z.enum([
  "spouse",
  "lineal_ascendant_adult",
  "lineal_ascendant_minor",
  "lineal_descendant",
  "other_relative",
  // §53 열거 밖(비친족) — ⑫ strip 방지
  "none",
]);

export const giftDeductionInputSchema = z.object({
  donorRelation: donorRelationEnum,
  /**
   * 상증령 §46①2호 동시증여 안분 — 다른 동일인 그룹의 합산 과세가액.
   * gift Route는 parsed.data 직접 캐스트 → 이 스키마가 유일 게이트(누락 시 침묵 strip).
   */
  simultaneousGifts: z
    .array(z.object({ donorRelation: donorRelationEnum, taxableValue: z.number().positive() }))
    .optional(),
  marriageExemption: z.number().min(0).max(100_000_000).optional(),
  birthExemption: z.number().min(0).max(100_000_000).optional(),
  priorUsedDeduction: z.number().nonnegative().optional(),
  /**
   * 법률 제6780호 부칙 §10 — 2002.12.31. 이전 배우자 증여에서 공제받은 금액.
   * 배우자·증여일 2003~2007이면 필수(0 허용) — 조건 검사는 `refineGiftRequiredInputs`(⑧과 같은 술어). **⑫**
   */
  spouseDeductedBefore2003: z.number().int().nonnegative().optional(),
  /**
   * §53의2③ 수증자 통산 기공제액 (혼인+출산 합산 한도 1억).
   * 엔진이 min(priorUsed, 1억) 가드를 처리하므로 Zod max 적용 안 함
   * (1억 초과 입력도 엔진에서 안전 처리, validation은 UI ⑧에서).
   */
  priorUsedMarriageBirthDeduction: z.number().min(0).optional(),
});

// ============================================================
// 증여세 세액공제 입력 스키마
// ============================================================

export const giftTaxCreditInputSchema = z.object({
  foreignTaxPaid: z.number().nonnegative().optional(),
  foreignGiftTaxBase: z.number().nonnegative().optional(), // §21① 점유비 한도 분자 (H-32)
  isFiledOnTime: z.boolean(),
  // §69② 신고분 — 신고한 과세표준(상증령 §65의2)·신고서에서 뺀 기납부세액. 과소신고면 필수 여부는 gift-tax-input-refine.ts
  reportedTaxBase: z.number().int().nonnegative().optional(),
  reportedPriorTaxCredit: z.number().int().nonnegative().optional(),
  specialTreatment: z.enum(["startup", "family_business"]).optional(),
  startupInvestmentCompleted: z.boolean().optional(),
  /** §30의5① 창업자금 과세가액 한도 기준: 10인 이상 신규 고용 여부 (true → 100억, false/undefined → 50억) */
  startupNewHiresAtLeast10: z.boolean().optional(),
  /**
   * §30의6① 가업 영위기간(년) — 한도 분기: 10년 이상 300억 / 20년 이상 400억 / 30년 이상 600억.
   * 미입력 시 엔진 기본 10년(300억 한도). 10 미만 명시 입력은 엔진이 특례 불가 판정(일반 스트림 폴백).
   */
  familyBusinessYears: z.number().min(0).optional(),
  /**
   * §30의5①·§30의6① 연령 요건 — 증여일 현재 만 나이(정수). 등록하지 않으면 조용히 제거돼 엔진이 「미입력 = 특례 불성립」으로 본다.
   * 혼인 여부는 2006.1.1.~2007.12.31. 창업자금에서만 읽는다(special-treatment-eras.ts).
   */
  specialTreatmentDoneeAge: z.number().int().min(0).optional(),
  specialTreatmentDonorAge: z.number().int().min(0).optional(),
  specialTreatmentDoneeMarried: z.boolean().optional(),
});

// ============================================================
// 감정평가수수료 공제 스키마 (상속 §20의3 / 증여 §46의2 준용 — 공용)
// ============================================================

export const appraisalFeeSchema = z.object({
  realEstateAppraisalFee: z.number().nonnegative().optional(),
  unlistedStockAppraisalFee: z.number().nonnegative().optional(),
  unlistedTargetCount: z.number().int().positive().optional(),
  unlistedAgencyCount: z.number().int().positive().optional(),
  tangibleAppraisalFee: z.number().nonnegative().optional(),
  // 옛 한도 판정용 날짜(증여) — 등록하지 않으면 조용히 제거된다. 구간 안 필수·선후 검사는 refineGiftTaxInput.
  //   엔진이 문자열로 비교하므로 달력에 없는 날짜(2010-13-45)는 여기서 막는다
  unlistedStockAppraisalApplicationDate: z.iso.date().optional(),
  tangibleAppraisalDate: z.iso.date().optional(),
});
