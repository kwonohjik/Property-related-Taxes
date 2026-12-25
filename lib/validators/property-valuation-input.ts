/**
 * 재산평가 입력 Zod 스키마
 * 상속·증여 API Route에서 입력 검증에 사용
 */
import { emptyEstateIssue } from "@/lib/tax-engine/presumed-inheritance";
import { passbookEchoIssue, presumedEraIssue, presumedItemIssue } from "@/lib/tax-engine/presumed-inheritance";
import { z } from "zod";
import { unlistedStockDataSchema } from "./property-valuation-input-unlisted-data";

// 가업상속공제 스키마 — 800줄 정책으로 sibling 분리(2026-06-02)
import { familyBusinessInheritanceInputSchema } from "./family-business-inheritance-schema";
import { refineInheritanceRequiredInputs } from "./inheritance-gift-required-refines";
import { refineGiftTaxInput } from "./gift-tax-input-refine";
import { prefixedRefinementCtx } from "./gift-tax-input-refine";
import { specialExclusionPriorsUnion } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { simultaneousSpecialTypeConflictIndex } from "@/lib/calc/special-treatment-exclusion-rule";
import { SIMULTANEOUS_SPECIAL_TYPE_CONFLICT_MESSAGE } from "@/lib/calc/special-treatment-exclusion-rule";
import { isLateFilingWithinDeadline } from "@/lib/tax-engine/late-filing-reduction";
import { lateFilingWithinDeadlineMessage } from "@/lib/tax-engine/late-filing-reduction";
// 영농상속공제 사후관리 스키마 — 800줄 정책으로 sibling 분리(2026-06-07)
import {
  farmingPostMgmtInputSchema,
  type FarmingPostMgmtInputSchema,
} from "./farming-post-mgmt-input-schema";
export { farmingPostMgmtInputSchema, type FarmingPostMgmtInputSchema };
// 증여공제·감정수수료 보조 스키마 — 800줄 정책으로 sibling 분리(2026-06-07)
import {
  giftDeductionInputSchema,
  giftTaxCreditInputSchema,
  appraisalFeeSchema,
} from "./gift-aux-schemas";
export { giftDeductionInputSchema, giftTaxCreditInputSchema, appraisalFeeSchema };

// ============================================================
// 비상장주식 평가 데이터 스키마 — property-valuation-input-unlisted-data.ts로 분리(800줄).
// 재바인딩 + re-export로 외부 import 경로·내부 사용처 무변경.
// ============================================================

export { unlistedStockDataSchema };

// ============================================================
// 비상장주식 V2 평가 입력 — unlisted-stock-valuation-v2.schema.ts로 분리 (2026-05-22, 800줄 정책)
// ============================================================
// 기존 import 경로 보존을 위한 barrel re-export
export {
  unlistedNetAssetOnlyReasonSchema,
  unlistedPremiumExclusionReasonSchema,
  unlistedCapitalChangeSchema,
  fiscalYearAdjustmentSchema,
  unlistedNetAssetCalculationSchema,
  unlistedStockValuationV2Schema,
  type UnlistedStockValuationV2Input,
} from "./unlisted-stock-valuation-v2.schema";


// ============================================================
// 자산 종류별 discriminatedUnion 스키마
// ============================================================
// 자산(EstateItem) 스키마 — 800줄 정책으로 estate-item-schema.ts 분리 (re-export 보존, 2026-06-11)
export {
  heirAllocationSchema,
  landItemSchema,
  apartmentItemSchema,
  buildingItemSchema,
  listedStockItemSchema,
  unlistedStockItemSchema,
  cashItemSchema,
  financialItemSchema,
  depositItemSchema,
  otherItemSchema,
  estateItemSchema,
  type EstateItemInput,
} from "./estate-item-schema";
import { heirAllocationSchema, estateItemSchema } from "./estate-item-schema";
import { undividedWithoutHeirIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { presumedWithoutHeirIssue } from "@/lib/tax-engine/presumed-inheritance";

// ============================================================
// 저가·고가 양도 증여의제 판정 스키마 (상증법 §35)
// ============================================================

export const bargainTransferInputSchema = z.object({
  transactionPrice: z.number().nonnegative({ message: "거래가액은 0 이상이어야 합니다." }),
  marketValue: z.number().positive({ message: "시가는 0보다 커야 합니다." }),
  isRelatedParty: z.boolean(),
  transactionType: z.enum(["purchase", "sale"]),
});

export type BargainTransferInputSchema = z.infer<typeof bargainTransferInputSchema>;

// ============================================================
// 사전증여 내역 스키마 — 800줄 정책으로 prior-gift-schema.ts 분리 (re-export 보존)
// ============================================================

export { giftDonorRelationSchema, priorGiftSchema } from "./prior-gift-schema";
import { giftDonorRelationSchema, priorGiftSchema } from "./prior-gift-schema";


// ============================================================
// 비과세 항목 스키마 — ExemptionCheckedItem[] 기반 (§11·§12·§46·§52의2)
// ============================================================

export const exemptionCheckedItemSchema = z.object({
  ruleId: z.string().min(1),
  claimedAmount: z.number().nonnegative(),
  priorDisabledTrustUsed: z.number().nonnegative().optional(),
  relatedStockExceeded: z.boolean().optional(),
  excessStockAmount: z.number().nonnegative().optional(),
  // 갭5a: §16② 특수관계법인 주식 한도 자동계산 입력 (누락 시 침묵 strip — ⑫)
  publicInterestType: z
    .enum(["general", "charity_no_voting", "mutual_investment_restricted", "art48_11_unmet"])
    .optional(),
  relatedStockDonatedShares: z.number().nonnegative().optional(),
  relatedStockTotalShares: z.number().nonnegative().optional(),
  relatedStockPriorHeld: z.number().nonnegative().optional(),
  relatedStockValuePerShare: z.number().nonnegative().optional(),
  marriageExemptionAlreadyUsed: z.boolean().optional(),
  claimedAreaM2: z.number().nonnegative().optional(),
  // 작업4: 협의분할 — 상속인별 귀속 (heirAllocationSchema 재사용). 누락 시 침묵 strip
  heirAllocations: z.array(heirAllocationSchema).optional(),
});

/** @deprecated ExemptionInput → ExemptionCheckedItem[] 로 대체됨 */
export const exemptionInputSchema = z.object({
  isWarHero: z.boolean().optional(),
  donatedToState: z.number().nonnegative().optional(),
  ceremonialProperty: z.number().nonnegative().optional(),
  socialNormGifts: z.number().nonnegative().optional(),
  publicInterestContribution: z.number().nonnegative().optional(),
});

// ============================================================
// 상속인 스키마
// ============================================================

export const heirSchema = z.object({
  id: z.string().min(1),
  relation: z.enum([
    "spouse",
    "child",
    "lineal_ascendant",
    "sibling",
    "other",
    // 종합사례 PDF 확장
    "legatee",
    "corporate",
  ]),
  name: z.string().optional(),
  residentNumber: z.string().optional(), // 신고서 인적사항 칸(식별정보, 계산 미사용)·strip 방지
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  isDisabled: z.boolean().optional(),
  /** §20①4호 장애인공제 성별·연령별 기대여명 (⑫ — 누락 시 침묵 strip 방지) */
  gender: z.enum(["male", "female"]).optional(),
  /** §20①4호 기대여명 직접 입력 — 생명표 없는 구간 필수(루트 refine) · ⑫ strip 방지 */
  lifeExpectancyOverride: z.number().nonnegative().optional(),
  /** §20①1호·2호 태아 포함 (2023.1.1.~) — ⑫ strip 방지 */
  isFetus: z.boolean().optional(),
  // actualShareRatio 제거 (2026-05-26) — 협의분할 자산별 일원화. 기존 저장값은 Zod strip으로 자동 제거.
  isCohabitant: z.boolean().optional(),
  // 종합사례 PDF 확장
  isHeir: z.boolean().optional(),
  isGenerationSkipBeneficiary: z.boolean().optional(),
  /** 수유자의 피상속인과의 관계 — 사전증여 §53 관계 도출(엔진 derivePriorGiftTaxBase가 heirs에서 읽는다) · ⑫ strip 방지 */
  legateeKinship: z.enum(["lineal_ascendant", "stepparent", "stepchild", "other_relative", "none"]).optional(),
  // §27 단서 — 민법 §1001 대습상속 할증 배제 (2026-06-07)
  isSubstituteInheritance: z.boolean().optional(),
  // 대습상속 법정상속분 (민법 §1001·§1003②·§1010, 2026-06-09) — ⑫ z.object 침묵 strip 방지.
  // forRelation·Role 필수성(substituteGroupId 보유 시)은 inheritance-validate.ts ⑧에서 검증.
  substituteGroupId: z.string().optional(),
  substituteForRelation: z.enum(["child", "sibling"]).optional(),
  substituteRole: z.enum(["spouse", "descendant"]).optional(),
  substituteAncestorName: z.string().optional(), // 피대습자 성명(표시 전용)
  substituteFromLegatee: z.boolean().optional(), // 수유자에서 바꾼 대습상속인(화면 전용)
  // B-7 (2026-06-01) — §27 미성년 3-state override. undefined=자동(birthDate), true/false=수동.
  isMinorOverride: z.boolean().optional(),
  // Phase 2 (2026-06-07) — §23의2①1호 동거기간 검증. ⑫ 미선언 시 z.object 침묵 strip → 엔진 미도달.
  // cohabitStartDate: 미입력=검증 생략(isCohabitant 체크박스 신뢰). validation 오류 아님.
  cohabitStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식")
    .optional(),
  // cohabitExcludedYears: §23의2② 부득이 사유 제외 연수 (legacy — Phase 4에서 cohabitReasons로 대체).
  // @deprecated: 역직렬화 호환을 위해 잔류. 신규 입력 UI에서는 cohabitReasons 사용.
  cohabitExcludedYears: z.number().nonnegative().optional(),
  // Phase 4 (2026-06-07) — §23의2② 부득이사유 구조화 배열 ⑨⑫
  // startDate < endDate 는 superRefine에서 검증. 빈 배열 허용 (사유 없음).
  cohabitReasons: z
    .array(
      z.object({
        type: z.enum([
          "conscription",
          "mobilization",
          "schooling",
          "work",
          "medical",
          "reconstruction_lease",
          "overseas_grad",
        ]),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
        needsOverOneYearTreatment: z.boolean().optional(), // medical — 답이 없으면 루트 refine이 막는다
      }).superRefine((reason, ctx) => {
        if (reason.startDate >= reason.endDate) {
          ctx.addIssue({
            code: "custom",
            path: ["endDate"],
            message: `부득이사유 종료일(${reason.endDate})은 시작일(${reason.startDate})보다 늦어야 합니다.`,
          });
        }
      }),
    )
    .optional(),
  cohabitAssessedFrom2022: z.boolean().optional(), // §23의2①1호 — 법률 제18591호 부칙 제3조
  // donee-phase2 — 영리법인 여부 (corporate Heir, §3의2② 적용 판정). ⚠️ z.object 침묵 strip 방지.
  isForProfit: z.boolean().optional(),
  corporateGiftComputedTax: z.number().nonnegative().optional(),
  // PR 2 (2026-05-22) — 부표 5 영리법인 면제 명세
  businessRegistrationNumber: z.string().optional(),
  businessAddress: z.string().optional(),
  shareholders: z
    .array(
      z.object({
        id: z.string().min(1),
        relation: z.enum([
          "heir",
          "heir_spouse",
          "lineal_descendant_of_heir",
          "spouse_of_lineal_descendant",
        ]),
        // ⑦ 드롭다운에서 "입력된 상속인" 선택 시 해당 Heir.id 참조.
        // 미설정 = 기타 관계(수동 입력). 엔진 미사용 — 신고서 표시 전용.
        // ⚠️ z.object 침묵 strip 방지 (feedback_api_zod_schema_sync 14지점 ⑧).
        heirRef: z.string().optional(),
        name: z.string().min(1),
        residentNumber: z.string().optional(),
        shareRatio: z.number().min(0).max(1),
      }),
    )
    .optional()
    .refine(
      (arr) => {
        if (!arr) return true;
        const sum = arr.reduce((s, sh) => s + sh.shareRatio, 0);
        return sum <= 1.0 + 1e-9; // 부동소수 허용 오차
      },
      { message: "주주 지분율 합이 100%를 초과합니다 (외부 주주분 제외)." },
    ),
});

// ── DebtItem 스키마 (Phase A0 협의분할) ──
export const debtItemSchema = z.object({
  id: z.string().min(1),
  category: z.enum(["financial", "tax", "personal", "funeral"]),
  name: z.string(),
  amount: z.number().nonnegative(),
  isBongan: z.boolean().optional(),
  heirAllocations: z.array(heirAllocationSchema).optional(),
  // §22 순금융재산 차감 채무 여부 (2026-05-21)
  isFinancialDebtForDeduction: z.boolean().optional(),
  // 상속개시자료 요약 4표 (2026-05-28) — Table C 채권자/비고 열
  creditorAddress: z.string().optional(),
  incurredDate: z.string().optional(),
});

// ── PresumedInheritanceItem 스키마 (Phase A §15) ──
const passbookPeriodTotalsSchema = z.object({
  withdrawal: z.number().int().nonnegative(),
  deposit: z.number().int().nonnegative(),
  separateDeposit: z.number().int().nonnegative(),
  netWithdrawal: z.number().int().nonnegative(),
});

/** 채무의 채권자 구분 — 부표 4 기입용, 세액 영향 없음 */
const presumedLenderSchema = z.enum(["institution", "other"]);

export const presumedInheritanceItemSchema = z.object({
  id: z.string().min(1),
  category: z.enum(["real_estate", "deposit", "other_asset", "financial_debt"]),
  amountWithin1Y: z.number().nonnegative(),
  amountWithin2Y: z.number().nonnegative(),
  verifiedUseAmount: z.number().nonnegative(),
  // 1년 2억만 발동할 때의 1년 이내분 확인 금액 — 조건·상한은 inheritanceTaxInputSchema superRefine(presumedItemIssue)
  verifiedUseAmountWithin1Y: z.number().nonnegative().optional(),
  // 재산별 명세 — 날짜·금액 오류는 superRefine(presumedItemIssue). 여기 없으면 조용히 지워진다
  rows: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string(),
        receivedDate: z.string(),
        amount: z.number().nonnegative(),
        verifiedUseAmount: z.number().nonnegative(),
        lender: presumedLenderSchema.optional(),
      }),
    )
    .optional(),
  lumpLender: presumedLenderSchema.optional(),
  // 통장 거래내역 산출 근거 echo (상증령 §11①2호)
  passbook: z
    .object({ deathDate: z.string(), within1Y: passbookPeriodTotalsSchema, within2Y: passbookPeriodTotalsSchema })
    .optional(),
  heirAllocations: z.array(heirAllocationSchema).optional(),
});

// ============================================================
// 상속공제 입력 스키마
// ============================================================

/** 영농상속공제 자격 입력 스키마 (2026-05-21, §18의3 + 시행령 §16) */
export const farmingInheritanceInputSchema = z.object({
  type: z.enum(["personal", "corporate"]),
  decedentEightYearFarming: z.boolean(),
  decedentResidenceMet: z.boolean(),
  decedentCorporateMet: z.boolean().optional(),
  heirIsAdult: z.boolean(),
  heirTwoYearFarming: z.boolean(),
  heirResidenceMet: z.boolean(),
  decedentEarlyDeath: z.boolean().optional(),
  heirCorporateOfficer: z.boolean().optional(),
  isDesignatedSuccessor: z.boolean().optional(),
  // §16⑭1호 — 사업소득금액+총급여 3,700만 이상 (1호 전용으로 의미 축소, D-3 2026-06-04)
  hasDisqualifyingIncome: z.boolean().optional(),
  // §16⑭2호 — 사업소득 총수입금액 소령§208⑤2호 기준 이상 (2026.2.27 신설)
  hasDisqualifyingGrossReceipt: z.boolean().optional(),
  hasTaxFraudConviction: z.boolean().optional(),
  // §16② 단서 (F-9, 2026-05-21) — corporate 전용
  isSecondaryAfterFarmingInheritance: z.boolean().optional(),
  // 부록 A: 상속인별 분리 자격 평가 (FH-1~6, 2026-05-22)
  heirAssessments: z
    .array(
      z.object({
        heirId: z.string(),
        heirIsAdult: z.boolean(),
        heirTwoYearFarming: z.boolean(),
        heirResidenceMet: z.boolean(),
        heirCorporateOfficer: z.boolean().optional(),
        isDesignatedSuccessor: z.boolean().optional(),
        // §16⑭1호 — 상속인 단위
        hasDisqualifyingIncome: z.boolean().optional(),
        // §16⑭2호 — 상속인 단위 (2026.2.27 신설)
        hasDisqualifyingGrossReceipt: z.boolean().optional(),
      }),
    )
    .optional(),
  // §16⑤ 본문 자격자 분배분 (F-11, 2026-05-21)
  qualifiedHeirIds: z.array(z.string()).optional(),
  // 거주지 좌표 자동 검증 (F-10, §16②1호나, 2026-05-21)
  decedentResidenceLatLng: z
    .object({ lat: z.number(), lng: z.number() })
    .optional(),
  heirResidenceLatLng: z
    .object({ lat: z.number(), lng: z.number() })
    .optional(),
  // 주소 영속화 (A 작업, 2026-05-22)
  decedentResidenceAddress: z
    .object({
      road: z.string().optional(),
      jibun: z.string().optional(),
      building: z.string().optional(),
      detail: z.string().optional(),
    })
    .optional(),
  heirResidenceAddress: z
    .object({
      road: z.string().optional(),
      jibun: z.string().optional(),
      building: z.string().optional(),
      detail: z.string().optional(),
    })
    .optional(),
  // v4.1.1 Phase 0+0-Fix — §16②1호나 시·군·구 OR 자동 판정
  decedentResidenceSigunguCode: z.string().optional(),
  heirResidenceSigunguCode: z.string().optional(),
  // v4.1.1 C1-F — 산림지 §16②1호나 단서 (통상적으로 직접 경영할 수 있는 지역)
  decedentForestManageableArea: z.boolean().optional(),
  heirForestManageableArea: z.boolean().optional(),
});

/** 가업상속공제 자격 입력 스키마 (2026-05-21, 상증법 §18의2 + 상증령 §15) */
// 가업상속공제 스키마 — sibling(family-business-inheritance-schema.ts) 정의. 재수출로 외부 import 호환.
export { familyBusinessInheritanceInputSchema };

export const inheritanceDeductionInputSchema = z.object({
  heirs: z.array(heirSchema).min(1, "상속인이 1명 이상 필요합니다."),
  spouseActualAmount: z.number().nonnegative().optional(),
  netFinancialAssets: z.number().nonnegative().optional(),
  cohabitHouseStdPrice: z.number().nonnegative().optional(),
  cohabitSecuredDebt: z.number().nonnegative().optional(),
  // §23의2 자산유형 미적용 게이트 (deductionInput 경유 — 엔진 차단)
  cohabitHouseRightType: z
    .enum(["house", "single_redev_right", "one_plus_one_right", "sale_right"])
    .optional(),
  farmingAssetValue: z.number().nonnegative().optional(),
  familyBusinessValue: z.number().nonnegative().optional(),
  familyBusinessYears: z.number().int().nonnegative().optional(),
  // 종합사례 PDF Phase D·E
  familyBusinessDirectAmount: z.number().nonnegative().optional(),
  cohabitDirectAmount: z.number().nonnegative().optional(),
  spouseLegalShareOverride: z.number().nonnegative().optional(),
  legateeAmountNonHeir: z.number().nonnegative().optional(),
  heirWaiverAmount: z.number().nonnegative().optional(), // §24 2호 선순위 상속포기→후순위 수령 (H-19)
  priorGiftDeductionTotal: z.number().nonnegative().optional(),
  disasterLossDeduction: z.number().nonnegative().optional(),
  // 영농상속공제 정밀화 (2026-05-21)
  farming: farmingInheritanceInputSchema.optional(),
  // 가업상속공제 정밀화 (2026-05-21, 상증법 §18의2 + 상증령 §15)
  familyBusiness: familyBusinessInheritanceInputSchema.optional(),
  // ⑫ 동기화: InheritanceDeductionInput.deathDate와 동일 선언 — 미선언 시 Zod strip됨.
  // 오케스트레이터(inheritance-tax.ts)가 input.deathDate로 재주입하므로 현재는 기능 무해이나,
  // schema 통과 후 deductionInput에 deathDate가 보존되어야 하는 경우(단독 호출 등)에 대비.
  deathDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식")
    .optional(),
  // ⑫ 동기화 (2026-06-05, §20 P1 동거가족): 미선언 시 z.object 침묵 strip → 엔진 미도달.
  cohabitantDependents: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().optional(),
        birthDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식")
          .optional(),
        isDisabled: z.boolean().optional(),
        gender: z.enum(["male", "female"]).optional(),
        lifeExpectancyOverride: z.number().nonnegative().optional(),
        relation: z.enum(["lineal_ascendant", "lineal_descendant", "sibling"]),
      }),
    )
    .optional(),
  // ⑫ 동기화 (2026-06-07, §21① 단서): 미선언 시 z.object 침묵 strip → 엔진 미도달.
  //   완전 무신고 시 일괄공제 5억 고정. 라디오 입력이라 모순 불가(별도 validate 차단 불요).
  isUnfiled: z.boolean().optional(),
  // ⑨⑫ 동기화 (2026-06-07, §23 재해손실공제): 미선언 시 z.object 침묵 strip → 엔진 미도달.
  //   enum은 CasualtyLossInput.disasterType과 정확히 일치 (enum-verification-before-mapping).
  //   lossValue nonnegative — validate ⑧에서 >0 추가 차단 (API max(0,…) fallback 3중 패턴).
  casualtyLoss: z
    .object({
      lossValue: z.number().nonnegative(),
      compensatedValue: z.number().nonnegative().optional(),
      disasterType: z
        .enum(["fire", "collapse", "explosion", "environmental", "natural", "other"])
        .optional(),
      disasterDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식")
        .optional(),
      isWithinFilingDeadline: z.boolean().optional(),
    })
    .optional(),
  // ⑨⑫ 동기화 (2026-06-07, G4 §23의2① 주택부수토지 면적한도 Phase 3).
  // 다섯 칸 전부 또는 전무 — ⑧·루트 refine이 일부 입력을 막는다.
  // ancillaryLandArea: 부수토지 실제 면적(㎡). 미입력=차감 없음(자동 안분 fallback 금지).
  ancillaryLandArea: z.number().nonnegative().optional(),
  // buildingFootprintArea: 건물 정착 면적(㎡). 소득세 시행령 §154⑦ 배율 계산 분모.
  buildingFootprintArea: z.number().nonnegative().optional(),
  // ancillaryLandRegion: 지역 구분 4종 enum (소득세 시행령 §154⑦ 4호).
  ancillaryLandRegion: z
    .enum([
      "metro_residential_commercial_industrial",
      "metro_green",
      "non_metro",
      "other",
    ])
    .optional(),
  // 부수토지·건물 기준시가 — 주택 평가액 중 토지 몫을 정하는 비율
  ancillaryLandStdPrice: z.number().nonnegative().optional(),
  ancillaryBuildingStdPrice: z.number().nonnegative().optional(),
});

// ============================================================
// 세액공제 입력 스키마
// ============================================================

export const inheritanceTaxCreditInputSchema = z.object({
  priorGifts: z.array(priorGiftSchema).optional(),
  foreignTaxPaid: z.number().nonnegative().optional(),
  // §29/상증령 §21① 한도식 분자 — 국외 상속재산 과세표준. ⑫ 동기화 지점.
  foreignInheritanceTaxBase: z.number().nonnegative().optional(),
  // §30 banding 자동 도출 — 1차 상속개시일 (2차=deathDate). ⑫ 동기화 지점.
  shortTermReinheritPriorDeathDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  // §30 재산별 구분 입력 — 집행 30-22-1②. 원소: name? + priorValue(1차 당시 가액). ⑫ 동기화 지점.
  shortTermReinheritAssets: z
    .array(z.object({ name: z.string().optional(), priorValue: z.number().int().nonnegative() }))
    .optional(),
  // legacy: 수동 band(공제율 구간 정수) — priorDeathDate 부재 시 fallback
  shortTermReinheritYears: z.number().int().min(0).max(10).optional(),
  shortTermReinheritTaxPaid: z.number().nonnegative().optional(),
  // §30②1호 안분 입력 — optional. 미입력 시 엔진이 전부재상속(분수=1) fallback.
  // ⑫ 동기화 지점: 누락 시 Zod strip → 엔진 미도달 침묵 오류 차단.
  shortTermReinheritAssetValue: z.number().int().nonnegative().optional(),
  shortTermReinheritPriorEstateValue: z.number().int().nonnegative().optional(),
  // 구 §30③ 전의 상속세 상당액 (2차 상속개시 2003.1.1.~2019.12.31.). ⑫ 동기화 지점 — 누락 시 Zod strip.
  shortTermReinheritPriorTaxEquivalent: z.number().int().nonnegative().optional(),
  isFiledOnTime: z.boolean(),
  // §69 신고분 — 신고기한 내 신고한 과세표준(상증령 §65의2). 과소신고면 필수(required-refines). ⑫ 동기화 지점
  reportedTaxBase: z.number().int().nonnegative().optional(),
});

// ============================================================
// 상속세 전체 입력 스키마
// ============================================================

/**
 * 🔴 G-07 B1: 상속·증여 신고불성실가산세 입력 스키마 (국세기본법 §47의2·§47의3).
 *
 * · `on_time` — 과소신고 축(§47의3). `originalFiledTax`가 base 산정에 필요하다.
 * · `late` — 무신고(§47의2) + §48②2호 감면. 기한·신고일로 구간을 가른다.
 * · `none` — 무신고. 기한후신고가 아니므로 감면 없음.
 */
export const inheritanceGiftFilingPenaltySchema = z.object({
  filingStatus: z.enum(["on_time", "late", "none"]),
  statutoryDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  actualFilingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  priorAssessmentNotified: z.boolean().optional(),
  isUnderReported: z.boolean().optional(),
  originalFiledTax: z.number().int().nonnegative().optional(),
  underReportExclusion: z
    .enum([
      "ownership_dispute",
      "deduction_error",
      "supplementary_valuation",
      "corporate_adjustment",
    ])
    .optional(),
  /**
   * 🔴 G-07 B2 — 부정행위 축. **이 층은 TypeScript 가 못 잡는다**: 키가 없으면 ④가
   * 실어 보내도 Zod 가 조용히 stripping 하고 엔진은 일반율(20%/10%)로 계산한다.
   */
  penaltyReason: z.enum(["normal", "fraudulent", "offshore_fraud"]).optional(),
  fraudulentPortion: z.number().int().nonnegative().optional(),
  /** §47의3④1호 **라목 단서** — 법인세 경정이 부정행위에 기인했는가 */
  corporateAdjustmentByFraud: z.boolean().optional(),
  /**
   * 🔴 G-07 B3 — 납부지연가산세 축(「국세기본법」 §47의4). ⑫에 키가 없으면 ④가 실어 보내도
   * Zod 가 조용히 strip 하고 가산세가 0이 된다(TypeScript 미감지).
   */
  unpaidTax: z.number().int().nonnegative().optional(),
  paymentDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  actualPaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  /** §47의4③6호 — 기한 내 신고·납부 후 평가 경정 */
  paidOnTimeThenRevalued: z.boolean().optional(),
}).superRefine((fp, ctx) => {
  // 가산세 산정 필수 입력 (2026-09-30 Zod↔엔진 필수 점검) — ⑧ `inheritance-validate.ts`·
  // `gift-tax-form-validate.ts`·`inheritance-gift-filing-penalty-input.ts`와 같은 조건.
  // 비우면 감면율 0(가산세 전액)·base = 결정세액 전액·납부지연가산세 0으로 조용히 바뀌었다.
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (fp.filingStatus === "late") {
    if (!fp.actualFilingDate) issue("actualFilingDate", "기한후신고일이 필요합니다 (국세기본법 §48②2호 감면 구간 판정)");
    if (!fp.statutoryDeadline) issue("statutoryDeadline", "법정신고기한이 필요합니다 (국세기본법 §48②2호 감면 구간 판정)");
    // 연장된 법정신고기한(국세기본법 §5①) 이내면 기한 후 신고가 아니다 — ⑧과 같은 술어
    if (fp.statutoryDeadline && isLateFilingWithinDeadline(fp.statutoryDeadline, fp.actualFilingDate))
      issue("actualFilingDate", lateFilingWithinDeadlineMessage(fp.statutoryDeadline));
  }
  if (fp.filingStatus === "on_time" && fp.isUnderReported === true && fp.originalFiledTax === undefined)
    issue("originalFiledTax", "당초 신고세액이 필요합니다 (국세기본법 §47의3① 과소신고한 납부세액 산정)");
  if ((fp.unpaidTax ?? 0) > 0 && !fp.paymentDeadline)
    issue("paymentDeadline", "법정납부기한이 필요합니다 (국세기본법 §47의4①1호 산정기간의 기산점)");
});

export const inheritanceTaxInputSchema = z.object({
  decedentType: z.enum(["resident", "non_resident"]),
  foreignAddressHeir: z.boolean().optional(), // §67④ 신고기한 9개월
  deathDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
  estateItems: z.array(estateItemSchema).superRefine((items, ctx) => {
    // v4.1.1 Phase 5 D11 — cross-item 룰: forestManageableArea=true 사용 시 forest_land 자산 1건+ 필수
    // 본 룰은 estateItems 배열 수준에서만 평가 가능 — farming 객체와의 cross-validation은 inheritanceTaxInputSchema에서
    const hasForestLand = items.some((i) => i.farmingCategory === "forest_land");
    if (!hasForestLand) return; // 자산 목록 자체에는 강제 사항 없음
    // (실제 forest_manageable_area=true 시 forest_land 필수 룰은 farming 입력 단계에서 검증)
    void ctx;
  }),
  // legacy debts·funeralExpense — debtItems 입력 시 우선
  // §9②1호: 일반 장례비 — 한도 초과 입력도 허용, 엔진이 clamp[500만,1천만] 적용
  funeralExpense: z.number().min(0).max(1_000_000_000).optional().default(0),
  // §9②2호: 봉안시설·자연장지 — 한도 초과 입력도 허용, 엔진이 min(실제,500만) 적용
  funeralBonganExpense: z.number().min(0).max(1_000_000_000).optional(),
  // @deprecated funeralBonganExpense 사용. legacy 이력 복원 하위호환용.
  funeralIncludesBongan: z.boolean().optional().default(false),
  debts: z.number().nonnegative().optional().default(0),
  // 종합사례 PDF Phase A0·A
  debtItems: z.array(debtItemSchema).optional(),
  presumedItems: z.array(presumedInheritanceItemSchema).optional(),
  exemptions: z.array(exemptionCheckedItemSchema).optional(),
  preGiftsWithin10Years: z.array(priorGiftSchema),
  heirs: z.array(heirSchema).min(1),
  deductionInput: inheritanceDeductionInputSchema,
  creditInput: inheritanceTaxCreditInputSchema,
  valuationBaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isGenerationSkip: z.boolean().optional(),
  isMinorHeir: z.boolean().optional(),
  generationSkipAssetAmount: z.number().nonnegative().optional(),
  appraisalFee: appraisalFeeSchema.optional(),
  /**
   * 🔴 G-07 B1: 신고불성실가산세 (국세기본법 §47의2·§47의3) — **신고 단위 1회**.
   * 상속인별 안분 입력이 아니다(상속세는 1건의 신고).
   */
  filingPenalty: inheritanceGiftFilingPenaltySchema.optional(),
}).superRefine((d, ctx) => {
  // 상속재산 0건은 금액이 있는 추정상속재산이 있을 때만 — ⑧·단계 진행과 같은 술어(emptyEstateIssue)
  const emptyEstateErr = emptyEstateIssue(d.estateItems.length, d.presumedItems);
  if (emptyEstateErr) ctx.addIssue({ code: "custom", path: ["estateItems"], message: emptyEstateErr });
  // 법정상속분으로 나눌 상속인이 없는데 받는 사람을 고르지 않은 재산 — ⑧·단계 진행과 같은 술어
  const undividedErr = undividedWithoutHeirIssue(d.estateItems, d.heirs);
  if (undividedErr) ctx.addIssue({ code: "custom", path: ["estateItems"], message: undividedErr });
  // §15 상속추정 시기 — ⑧ validateInheritanceTaxInput과 같은 술어(presumedEraIssue)
  const presumedEraErr = presumedEraIssue(d.deathDate, d.presumedItems?.length ?? 0);
  if (presumedEraErr) ctx.addIssue({ code: "custom", path: ["presumedItems"], message: presumedEraErr });
  const presumedHeirErr = presumedWithoutHeirIssue(d.presumedItems, d.heirs, d.deathDate);
  if (presumedHeirErr) ctx.addIssue({ code: "custom", path: ["presumedItems"], message: presumedHeirErr });
  const passbookErr = passbookEchoIssue(d.deathDate, d.presumedItems);
  if (passbookErr) ctx.addIssue({ code: "custom", path: ["presumedItems"], message: passbookErr });
  // §15 확인 금액 상한·1년 이내분 — ⑧ validatePresumedItem·단계 진행과 같은 술어
  for (const it of d.presumedItems ?? []) {
    const itemErr = presumedItemIssue(it, d.deathDate);
    if (itemErr) ctx.addIssue({ code: "custom", path: ["presumedItems"], message: itemErr });
  }
  // 사전증여 상속인 여부 — 상속세 합산기간(상증법 §13① 1호 10년·2호 5년)을 가른다. 엔진은
  // `isHeir ? 10 : 5`로 읽어 비우면 5년이 됐다(2026-09-30). 화면은 항상 싣는다(prior-gift meta).
  // 공용 `priorGiftSchema`는 증여 route도 쓰고 거기서는 엔진이 읽지 않으므로 여기서만 요구한다.
  d.preGiftsWithin10Years.forEach((g, i) => {
    if (typeof g.isHeir !== "boolean")
      ctx.addIssue({ code: "custom", path: ["preGiftsWithin10Years", i, "isHeir"], message: "사전증여의 상속인 여부(isHeir)가 필요합니다 (상증법 §13① 합산기간)" });
  });
  (d.creditInput.priorGifts ?? []).forEach((g, i) => {
    if (typeof g.isHeir !== "boolean")
      ctx.addIssue({ code: "custom", path: ["creditInput", "priorGifts", i, "isHeir"], message: "사전증여의 상속인 여부(isHeir)가 필요합니다 (상증법 §13① 합산기간)" });
  });
  // 생년월일·재해손실 날짜·주택부수토지 4필드·단기재상속 분모/세액 — ⑧ `inheritance-validate.ts`와 같은 술어
  refineInheritanceRequiredInputs(d, ctx);
});

export type InheritanceTaxInputSchema = z.infer<typeof inheritanceTaxInputSchema>;

// ============================================================
// 증여세 전체 입력 스키마
// ============================================================



/** superRefine 전 객체 스키마 — 본문 refine(`gift-tax-input-refine.ts`)의 입력 타입 (800줄 정책 분리) */
export const giftTaxInputObjectSchema = z
  .object({
    giftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
    donorRelation: z.enum([
      "spouse",
      "lineal_ascendant_adult",
      "lineal_ascendant_minor",
      "lineal_descendant",
      "other_relative",
      // §53 열거 밖(비친족) — ⑫ strip 방지
      "none",
    ]),
    /** Phase A: 증여자 관계 (동일인 §47 합산 그룹화 + §57 적용 판정) — 필수 */
    donor: giftDonorRelationSchema,
    giftItems: z.array(estateItemSchema).min(1, "증여재산이 1개 이상 필요합니다."),
    exemptions: z.array(exemptionCheckedItemSchema).optional(),
    priorGiftsWithin10Years: z.array(priorGiftSchema),
    isGenerationSkip: z.boolean(),
    isMinorDonee: z.boolean(),
    /**
     * §57① 단서 — 최근친 직계비속 사망 시 할증 배제.
     * true 시 donorGroup=B이어도 §57① 할증 전액 미적용.
     */
    isSubstituteGift: z.boolean().optional(),
    /**
     * §36 채무면제 — 증여자가 수증자의 증여세를 대납(代納)하는 경우.
     * true 시 gift-tax-grossup.ts에서 고정점 수렴 계산 적용.
     */
    donorPaysGiftTax: z.boolean().optional(),
    /** 동시증여 추가 건 — 앞선 같은 관계 건의 증여자와 다른 사람 (§47② 병합 제외) */
    isDifferentDonorFromEarlier: z.boolean().optional(),
    /**
     * §4의2⑥ 연대납세의무 — true 시 대납이 재차증여가 아님(국세청 해석[207328]) → gross-up 미적용.
     * donorPaysGiftTax=true 이어야 유효.
     */
    donorHasJointLiability: z.boolean().optional(),
    /**
     * 수증자 본인 납부액(원). 증여자는 (총세액 − 이 금액) 부족분만 대납.
     * 미입력/0 = 증여자 전액 대납. donorPaysGiftTax=true 일 때만 유효.
     */
    doneePaidGiftTax: z.number().min(0).optional(),
    deductionInput: giftDeductionInputSchema,
    creditInput: giftTaxCreditInputSchema,
    /**
     * 🔴 G-07 B1: 신고불성실가산세 축 — 「국세기본법」 §47의2·§47의3. **⑫ 동기화 지점.**
     *
     * ⚠️ 여기 없으면 Zod 가 조용히 strip 해 엔진에 도달하지 않는다(TypeScript 미감지).
     *    부동산 G-14가 정확히 이 층의 테스트 부재였다 — route 를 관통하는 anchor 필수.
     */
    filingPenalty: inheritanceGiftFilingPenaltySchema.optional(),
    valuationBaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    appraisalFee: appraisalFeeSchema.optional(),
    // 분납 (§70②) — 별지10호 (52) 분납 연동
    applyInstallmentSplit: z.boolean().optional(),
    requestedSplitAmount: z.number().nonnegative().optional(),
  });

// 본문(T-12 귀속·재산 종류·U-17 가업자산상당액·대납 차단)은 `gift-tax-input-refine.ts` — 800줄 정책 분리
export const giftTaxInputSchema = giftTaxInputObjectSchema.superRefine((data, ctx) => refineGiftTaxInput(data, ctx));

export type GiftTaxInputSchema = z.infer<typeof giftTaxInputSchema>;

// ============================================================
// 동시증여 다중 건 Route 전용 요청 스키마 (⑨⑩⑫ — Phase 2)
//
// POST /api/calc/gift 에서 simultaneousGiftForms 있을 때 분기.
// giftTaxInputSchema(건 0) + simultaneousGiftForms(추가 건 배열) 를
// Route handler가 검증하기 위한 wrapper.
//
// TS 미감지 지점 ⑫: 이 스키마가 누락되면 침묵 stripping 발생.
// ============================================================

/**
 * 동시증여 추가 건 1개 스키마 — giftTaxInputSchema와 동일 구조.
 * 재사용: giftTaxInputSchema 자체가 추가 건에도 동일하게 적용됨.
 */
export const giftSubFormSchema = giftTaxInputSchema;
export type GiftSubFormSchema = z.infer<typeof giftSubFormSchema>;

/**
 * 동시증여 다중 건 Route 요청 스키마.
 * simultaneousGiftForms 존재 시 Route가 이 스키마로 재검증.
 *
 * 구조:
 *   body = { ...GiftTaxInput(건0 필드들), simultaneousGiftForms: GiftTaxInput[] }
 */
export const giftSimultaneousRequestSchema = giftTaxInputObjectSchema
  .extend({
    /**
     * 동시증여 추가 건 배열 (건 1..).
     * 없으면 단건 경로 (하위호환).
     * ⑫ Zod 입력 객체 정의 — TS 미감지 → grep 자가 점검 필수.
     * 건별 검사(refineGiftTaxInput — giftSubFormSchema와 같은 본문)는 아래 superRefine이 건 0과 함께 부른다 — §30의5⑭·§30의6⑦
     * 중복 적용 배제는 모든 건의 특례 사전증여 행 합집합으로 판정해야 엔진(gift-simultaneous.ts)·⑧과 같은 답이 나온다.
     */
    simultaneousGiftForms: z.array(giftTaxInputObjectSchema).optional(),
  })
  .superRefine((data, ctx) => {
    const { simultaneousGiftForms: subs = [], ...main } = data;
    const exclusionPriors = specialExclusionPriorsUnion([main.priorGiftsWithin10Years, ...subs.map((s) => s.priorGiftsWithin10Years)]);
    refineGiftTaxInput(main, ctx, exclusionPriors);
    subs.forEach((sub, i) => refineGiftTaxInput(sub, prefixedRefinementCtx(ctx, ["simultaneousGiftForms", i]), exclusionPriors));
    // 주 건·추가 건이 서로 다른 특례 선택(§30의5⑭·§30의6⑦) — ⑧ validateStep(3)과 같은 술어(0 = 주 건)
    const conflictAt = simultaneousSpecialTypeConflictIndex([main.creditInput?.specialTreatment, ...subs.map((s) => s.creditInput?.specialTreatment)]);
    if (conflictAt > 0)
      ctx.addIssue({ code: "custom", path: ["simultaneousGiftForms", conflictAt - 1, "creditInput", "specialTreatment"], message: SIMULTANEOUS_SPECIAL_TYPE_CONFLICT_MESSAGE });
    // 다건 경로 차단 조합 — calcSimultaneousGifts는 calcGiftTax(대납 미지원) 호출.
    // simultaneousGiftForms 있을 때 건 0 또는 추가 건의 donorPaysGiftTax=true 차단.
    if (data.simultaneousGiftForms && data.simultaneousGiftForms.length > 0) {
      // 건 0 대납 차단
      if (data.donorPaysGiftTax === true) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donorPaysGiftTax"],
          message: "동시증여 다중 건 계산과 대납(代納)은 현재 함께 계산할 수 없습니다.",
        });
      }
      // 추가 건 대납 차단
      data.simultaneousGiftForms.forEach((sub, i) => {
        // 동시증여는 같은 날 증여다 — §53 한도·동시증여 안분이 증여일을 기준으로 한다(④가 건 0의 날짜를 싣는다)
        if (sub.giftDate !== data.giftDate) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["simultaneousGiftForms", i, "giftDate"],
            message: "동시증여 추가 건의 증여일은 첫 번째 건의 증여일과 같아야 합니다.",
          });
        }
        if (sub.donorPaysGiftTax === true) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["simultaneousGiftForms", i, "donorPaysGiftTax"],
            message: "동시증여 추가 건에는 대납(代納)을 사용할 수 없습니다.",
          });
        }
      });
    }
  });
export type GiftSimultaneousRequestSchema = z.infer<typeof giftSimultaneousRequestSchema>;
