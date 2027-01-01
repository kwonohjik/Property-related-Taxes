/**
 * 취득세 계산 API 입력 Zod 검증 스키마
 *
 * POST /api/calc/acquisition 엔드포인트 입력 검증
 *
 * ⑫ 동기화 지점 — 이 스키마는 엔진 입력 타입(AcquisitionTaxInput)과 1:1 미러.
 * Zod 기본 strip 모드 특성상 여기 정의되지 않은 필드는 safeParse 통과 시
 * 침묵 제거되어 엔진에 도달하지 않는다 (2026-06 리뷰 R1: P1~P4 38개 필드
 * 누락으로 일시적 2주택·자경 감면·읍면 농특세 면제 등이 무력화된 사례).
 * 엔진 input 필드 추가 시 반드시 이 스키마에도 추가할 것 — 파일 하단의
 * 컴파일 타임 가드가 키 누락·타입 드리프트를 차단한다.
 */

import { mergerDivisionInputIssue } from "@/lib/tax-engine/acquisition-merger-division";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { natHousingInputIssue } from "@/lib/tax-engine/acquisition-nat-housing-scope";
import { familySaleInputIssue } from "@/lib/tax-engine/acquisition-family-sale";
import { NON_REALTY_KINDS, nonRealtyKindIssue } from "@/lib/tax-engine/acquisition-non-realty-rate";
import { houseLandOnlyIssue } from "@/lib/tax-engine/acquisition-low-price";
import { VEHICLE_PRICE_EXCEPTIONS } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { vehicleTaxBaseIssue } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { INHERITED_VEHICLE_EXEMPTS } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { inheritedVehicleExemptIssue } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { burdenedGiftSpecialRateIssue } from "@/lib/tax-engine/acquisition-burdened-special-rate";
import { ACQUIRED_HOUSE_EXCLUSION_CODES } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import { z } from "zod";
import { DEEMED_PROVISO_VALUES } from "@/lib/tax-engine/acquisition-deemed-proviso";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import type { BusinessReductionInput } from "@/lib/tax-engine/types/acquisition-business.types";
import {
  TEMPORARY_TWO_HOUSE_REGION_MESSAGE,
  missingTemporaryTwoHouseRegions,
} from "@/lib/calc/acquisition-required-inputs";
import { smallHouseRequirementIssue } from "@/lib/tax-engine/acquisition-first-home-era";
import { smallHouseIssueMessage } from "@/lib/tax-engine/acquisition-first-home-era";
import { isSmallHouseCheckApplicable } from "@/lib/tax-engine/acquisition-first-home-era";
import { reductionWholeHouseValue } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import { giftSurchargeStandardValueIssue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { giftSurchargeWholeValueIssue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { houseLandForGiftOnly } from "@/lib/tax-engine/acquisition-gift-std-value";
import { wholeHouseShare } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import { regionalHousingReductionShape } from "@/lib/validators/acquisition-input-regional";
import { businessReductionShape } from "@/lib/validators/acquisition-input-business";

// ============================================================
// 공통 프리미티브
// ============================================================

/** YYYY-MM-DD 날짜 문자열 */
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식이어야 합니다");

/** 빈 문자열 → undefined 정규화 허용 날짜 (클라이언트 빈 값 방어) */
const dateStrOrEmpty = dateStr
  .optional()
  .or(z.literal(""))
  .transform((v) => v || undefined);

// ============================================================
// 열거형 스키마
// ============================================================

const propertyObjectTypeSchema = z.enum([
  "housing",
  "land",
  "land_farmland",
  "building",
  "vehicle",
  "machinery",
  "aircraft",
  "vessel",
  "mining_right",
  "fishing_right",
  "membership",
  "standing_tree",
]);

/**
 * 취득 원인 — 지방세법 §6①에 따른 유상·무상·원시·간주취득.
 *
 * ※ 환매(§15①1호)·법인합병(§15①3호)·공유물분할(§15①4호)은 별도 취득 원인이
 * 아니라 §15 세율특례 과세 대상이므로 specialRateType으로 입력한다.
 * (과거 enum의 "redemption"·"corporate_merger"·"consensual_division" 비취득
 * 3종은 지방세법 §6에 해당 단서가 존재하지 않는 법령 드리프트로 확인되어 제거 —
 * KoreanLaw 지방세법 §6·§15 실측, 2026-06-11)
 */
const acquisitionCauseSchema = z.enum([
  "purchase",
  "exchange",
  "auction",
  "in_kind_investment",
  "inheritance",
  "inheritance_farmland",
  "gift",
  "burdened_gift",
  "donation",
  "new_construction",
  "extension",
  "reconstruction",
  "reclamation",
  "deemed_major_shareholder",
  "deemed_land_category",
  "deemed_renovation",
]);

const acquirerTypeSchema = z.enum(["individual", "corporation", "government", "nonprofit"]);

/** 법정 지목 28종 (공간정보의 구축 및 관리 등에 관한 법률 §67) */
const landCategorySchema = z.enum([
  "전", "답", "과수원", "목장용지", "임야", "광천지", "염전", "대",
  "공장용지", "학교용지", "주차장", "주유소용지", "창고용지", "도로",
  "철도용지", "제방", "하천", "구거", "유지", "양어장", "수도용지",
  "공원", "체육용지", "유원지", "종교용지", "사적지", "묘지", "잡종지",
]);

// ============================================================
// 시가표준액 입력 스키마
// ============================================================

const standardPriceInputSchema = z.object({
  propertyType: propertyObjectTypeSchema,
  housingPublicPrice: z.number().nonnegative().optional(),
  individualLandPrice: z.number().nonnegative().optional(),
  landArea: z.number().nonnegative().optional(),
  newBuildingBasePrice: z.number().nonnegative().optional(),
  structureIndex: z.number().positive().optional(),
  usageIndex: z.number().positive().optional(),
  locationIndex: z.number().positive().optional(),
  elapsedYears: z.number().nonnegative().int().optional(),
  floorArea: z.number().nonnegative().optional(),
});

// ============================================================
// 연부취득 회차 스키마
// ============================================================

const installmentPaymentSchema = z.object({
  paymentDate: dateStr,
  amount: z.number().positive(),
  /** 회차 라벨 (예: "계약금", "1차 중도금") — 결과 신고 스케줄에 echo */
  label: z.string().optional(),
});

// ============================================================
// 간주취득 입력 스키마
// ============================================================

/**
 * 과점주주 §15② 단서 물건별 구분
 * (취득**물건이** §13① 해당 시 ×300% · §13⑤ 해당 시 ×500%)
 *
 * ✅ `proviso`는 엔진 leaf의 `DEEMED_PROVISO_VALUES`를 **그대로 쓴다**(2026-09-12).
 *    종전에는 리터럴을 손으로 맞춰 적어 두고 「같은 값 집합이어야 한다」는 주석으로만
 *    묶어 뒀는데, 그러면 한쪽만 넓힐 때 Zod가 새 값을 **조용히 strip** 한다(⑫).
 */
const deemedAssetBucketSchema = z.object({
  label: z.string().max(60).optional(),
  /** §10의6④ 장부상 가액 (시가표준액 아님) */
  bookValue: z.number().nonnegative(),
  proviso: z.enum(DEEMED_PROVISO_VALUES),
  luxuryType: z.enum([
    "villa", "golf_course", "luxury_housing", "luxury_entertainment", "luxury_vessel",
  ]).optional(),
});

const deemedAcquisitionInputSchema = z.object({
  majorShareholder: z.object({
    corporateAssetValue: z.number().nonnegative(),
    prevShareRatio: z.number().min(0).max(1),
    newShareRatio: z.number().min(0).max(1),
    isListed: z.boolean(),
    /** 법인 설립 시 주식 취득 (지방세법 §7⑤ 괄호 — 취득으로 보지 아니함) */
    isFoundingShare: z.boolean().optional(),
    /** §15② 단서 물건별 내역 — 제공 시 corporateAssetValue 대신 합계가 총가액이 된다 */
    assetBuckets: z.array(deemedAssetBucketSchema).max(30).optional(),
  }).optional(),
  landCategory: z.object({
    prevCategory: landCategorySchema,
    newCategory: landCategorySchema,
    /** §10의6①1호 **본칙** — 변경으로 증가한 가액에 해당하는 사실상취득가격 */
    actualPrice: z.number().nonnegative().optional(),
    /** §10의6②1호·시행령 §18의6 1호 **보충** — 확인할 수 없는 경우에만 */
    prevStandardValue: z.number().nonnegative().optional(),
    newStandardValue: z.number().nonnegative().optional(),
    /** 사실상 지목변경 완료일 — 공부 등록일과 빠른 날이 취득시기 (시행령 §20⑩) */
    actualChangeDate: dateStr.optional(),
    /** 공부(公簿) 지목 변경 등록일 */
    registrationDate: dateStr.optional(),
  })
    /**
     * 본칙·보충 중 **한쪽은 반드시** 와야 한다. 둘 다 없으면 과세표준이 조용히 0이 되어
     * 「과세 대상 아님」이라는 틀린 사유가 뜬다(`feedback_silent_omission_full_input_enforcement`).
     */
    .refine(
      (v) =>
        v.actualPrice !== undefined ||
        (v.prevStandardValue !== undefined && v.newStandardValue !== undefined),
      {
        message:
          "지목변경 과세표준: 사실상취득가격(§10의6①1호) 또는 변경 전·후 시가표준액(§10의6②1호) 중 하나를 입력하세요.",
      },
    )
    .optional(),
  renovation: z.object({
    renovationType: z.enum(["structural_change", "use_change", "major_repair"]),
    prevStandardValue: z.number().nonnegative(),
    newStandardValue: z.number().nonnegative(),
    /** 사용승인일 — 사실상 사용개시일과 빠른 날이 취득시기 (지방세법 §20) */
    usageApprovalDate: dateStr.optional(),
    /** 사실상 사용개시일 */
    actualUsageDate: dateStr.optional(),
  }).optional(),
});

// ============================================================
// [P3] 주택 수 자동 산정 입력 스키마 (house-count/types.ts 미러)
// ============================================================

const houseTypeSchema = z.enum([
  // "housing" = 세부 유형 미구분 — 취득세 Step2 보유주택 목록 「주택」 행이 보내는 값 (OH-02)
  "housing", "apartment", "villa", "single_family", "multi_household",
  "urban_living", "officetel", "other",
]);

const ownedHouseInfoSchema = z.object({
  id: z.string().optional(),
  standardValue: z.number().nonnegative(),
  type: houseTypeSchema,
  acquisitionDate: z.string(),
  isMetropolitan: z.boolean(),
  isUrbanRegenerationArea: z.boolean().optional(),
  // 11종 제외 항목
  isElderHousing: z.boolean().optional(),
  isCulturalHeritage: z.boolean().optional(),
  isFarmlandRural: z.boolean().optional(),
  isUnsoldAptNonMetro: z.boolean().optional(),
  isUnsoldFromConstructor: z.boolean().optional(),
  isPublicSupportedLeaseRegistered: z.boolean().optional(),
  isPopulationDeclineLease: z.boolean().optional(),
  isStaffRentalHousing: z.boolean().optional(),
  // 한시 특례
  isHansiBenefitNewBuild: z.boolean().optional(),
  isHansiBenefitLeaseRegistered: z.boolean().optional(),
  isHansiBenefitUnsoldApt: z.boolean().optional(),
  // §28의4⑥6호 — 취득자의 배우자 소유 주택 (혼인 전 분양권으로 취득 시 배우자의 혼인 전 주택 제외)
  ownedBySpouse: z.boolean().optional(),
  // 공유지분
  ownershipShare: z.number().nonnegative().optional(),
  coOwnersAllInHousehold: z.boolean().optional(),
  // 공동상속
  inheritanceDate: z.string().optional(),
  shareInInheritance: z.number().optional(),
  maxShareInInheritors: z.number().optional(),
  tieInMaxShare: z.boolean().optional(),
  isResidentInInheritedHouse: z.boolean().optional(),
  isOtherTiedHeirResident: z.boolean().optional(),
  isOldestInheritor: z.boolean().optional(),
  // §28의4③ 동시 취득 순서 — 산정일 당일 취득 자산을 취득하는 주택 뒤로 정함
  sameDayOrderAfterPending: z.boolean().optional(),
});

/** §28의4⑤ 공동상속 지분 판정 칸 — 입주권·분양권·오피스텔 공용(주택과 같은 칸) */
const jointInheritanceShareShape = {
  shareInInheritance: z.number().optional(),
  maxShareInInheritors: z.number().optional(),
  tieInMaxShare: z.boolean().optional(),
  isOldestInheritor: z.boolean().optional(),
  sameDayOrderAfterPending: z.boolean().optional(),
};

const rightAssetSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["redevelopment_right", "subscription_right"]),
  // 필수 — 법률 제17473호 부칙 제3조(2020.8.12. 전 취득분 제외)·소급 기준일 판정에 쓴다. 빈 값 금지(OH-25)
  rightAcquisitionDate: dateStr,
  contractDate: dateStr.optional(),
  // 종전 입력(분양권 자체 제외) — 엔진은 빼지 않고 경고한다(§28의4⑥6호, 계획서 D-9b). 조용히 떨어지지 않게 받는다
  isPreMarriageSubscriptionRight: z.boolean().optional(),
  inheritanceDate: z.string().optional(),
  ...jointInheritanceShareShape,
});

const officeAssetSchema = z.object({
  id: z.string().optional(),
  standardValue: z.number().nonnegative(),
  // 필수 — 법률 제17473호 부칙 제3조·소급 기준일 판정 (OH-03·OH-26)
  acquisitionDate: dateStr,
  contractDate: dateStr.optional(),
  inheritanceDate: z.string().optional(),
  ...jointInheritanceShareShape,
  // §28의4⑤1호 — 오피스텔은 「그 주택 또는 오피스텔에 거주하는 사람」 단계가 있다
  isResidentInInheritedHouse: z.boolean().optional(),
  isOtherTiedHeirResident: z.boolean().optional(),
  // §28의4⑥8·9호 오피스텔 한시 특례 — 선언한 호의 사실이 비면 엔진이 조용히 제외하지 않는다(아래 refine이 막는다)
  hansiOfficeKind: z.enum(["new_build", "lease_registered"]).optional(),
  buildingApprovalDate: dateStr.optional(),
  exclusiveAreaSqm: z.number().positive().optional(),
  acquisitionValue: z.number().nonnegative().optional(),
  isMetropolitan: z.boolean().optional(),
  leaseRegistrationDate: dateStr.optional(),
  leaseObligationViolated: z.boolean().optional(),
}).superRefine((v, ctx) => {
  if (!v.hansiOfficeKind) return;
  const need = (ok: boolean, path: string, message: string) => {
    if (!ok) ctx.addIssue({ code: "custom", path: [path], message });
  };
  need(v.exclusiveAreaSqm !== undefined, "exclusiveAreaSqm", "오피스텔 한시 특례(§28의4⑥8·9호)는 전용면적이 필요합니다");
  need(v.acquisitionValue !== undefined, "acquisitionValue", "오피스텔 한시 특례(§28의4⑥8·9호)는 취득당시가액이 필요합니다");
  if (v.hansiOfficeKind === "new_build") {
    need(!!v.buildingApprovalDate, "buildingApprovalDate", "신축 오피스텔 한시 특례(§28의4⑥8호)는 사용승인일이 필요합니다");
  } else {
    need(!!v.leaseRegistrationDate, "leaseRegistrationDate", "임대등록 오피스텔 한시 특례(§28의4⑥9호)는 임대주택 등록일이 필요합니다");
  }
});

const pendingAcquisitionSchema = z.object({
  isMetropolitan: z.boolean(),
  acquisitionValue: z.number().nonnegative(),
  areaSqm: z.number().nonnegative().optional(),
  type: houseTypeSchema.optional(),
  isHansiBenefitNewBuild: z.boolean().optional(),
  isHansiBenefitLeaseRegistered: z.boolean().optional(),
  isHansiBenefitUnsoldApt: z.boolean().optional(),
  isMultiHouseholdWithUnitArea: z.boolean().optional(),
  acquiredViaRight: z.boolean().optional(),
  rightAcquisitionDate: z.string().optional(),
  // §28의4⑥6호 — 혼인 전 소유한 주택분양권으로 취득 + 혼인일
  viaPreMarriageSubscriptionRight: z.boolean().optional(),
  marriageDate: dateStr.optional(),
});

const householdMemberSchema = z.object({
  id: z.string().optional(),
  relation: z.enum(["self", "spouse", "child", "parent", "grandparent", "sibling", "other"]),
  age: z.number(),
  isMinor: z.boolean().optional(),
  income12Months: z.number().optional(),
  medianIncome: z.number().optional(),
  hasIndependentLivelihood: z.boolean().optional(),
  isElderlyCohabitation: z.boolean().optional(),
  overseasMoreThan90Days: z.boolean().optional(),
  relocateWithin60Days: z.boolean().optional(),
});

const houseCountInputSchema = z.object({
  houses: z.array(ownedHouseInfoSchema),
  rights: z.array(rightAssetSchema),
  offices: z.array(officeAssetSchema),
  pendingAcquisition: pendingAcquisitionSchema.optional(),
  household: z.object({ members: z.array(householdMemberSchema) }).optional(),
  trustedHouseCount: z.number().int().nonnegative().optional(),
  referenceDate: z.string().optional(),
}).superRefine((v, ctx) => {
  /**
   * §28의4① 후단 권리취득일 소급 — 기준일(권리취득일)이 없거나, 기준일과 비교할 보유주택
   * 취득일이 비면 엔진이 소급 없이·기준일 비교 없이 조용히 계산한다. 막는다(OH-25·OH-26).
   */
  if (!v.pendingAcquisition?.acquiredViaRight) return;
  // §28의4⑥6호 — 「혼인 전」은 혼인일 없이 판정할 수 없다. 엔진이 조용히 주택 수에 넣지 않게 막는다
  if (v.pendingAcquisition.viaPreMarriageSubscriptionRight && !v.pendingAcquisition.marriageDate) {
    ctx.addIssue({
      code: "custom",
      path: ["pendingAcquisition", "marriageDate"],
      message: "혼인 전 소유한 주택분양권으로 취득하는 주택은 혼인일이 필요합니다",
    });
  }
  if (!dateStr.safeParse(v.pendingAcquisition.rightAcquisitionDate ?? "").success) {
    ctx.addIssue({
      code: "custom",
      path: ["pendingAcquisition", "rightAcquisitionDate"],
      message: "분양권·입주권으로 취득하는 주택은 권리취득일(분양계약일)이 필요합니다",
    });
  }
  v.houses.forEach((h, i) => {
    if (!dateStr.safeParse(h.acquisitionDate).success) {
      ctx.addIssue({
        code: "custom",
        path: ["houses", i, "acquisitionDate"],
        message: "권리취득일 소급 산정에는 보유 주택의 취득일이 필요합니다",
      });
    }
  });
});

// ============================================================
// 메인 취득세 입력 스키마
// ============================================================

export const acquisitionTaxInputSchema = z.object({
  // ─── 물건 정보 ───
  propertyType: propertyObjectTypeSchema,
  acquisitionCause: acquisitionCauseSchema,

  // ─── 취득가액 ───
  reportedPrice: z.number().nonnegative().default(0),
  marketValue: z.number().nonnegative().optional(),
  standardValue: z.number().nonnegative().optional(),
  standardPriceInput: standardPriceInputSchema.optional(),

  // ─── 부담부증여 ───
  encumbrance: z.number().nonnegative().optional(),

  // ─── 원시취득 ───
  constructionCost: z.number().nonnegative().optional(),

  // ─── 연부취득 ───
  installments: z.array(installmentPaymentSchema).optional(),
  /** 연부 매매계약일 — 2년 이상 분할 지급(지방세법 §6 제20호) 판정 기산일 (물건 종류 무관) */
  installmentContractDate: dateStr.optional(),

  // ─── 취득자 정보 ───
  acquiredBy: acquirerTypeSchema,
  isNonprofitBusinessOperator: z.boolean().optional(),
  isMergerOrDivision: z.boolean().optional(),
  nonRealtyKind: z.enum(NON_REALTY_KINDS).optional(),
  vehiclePriceException: z.enum(VEHICLE_PRICE_EXCEPTIONS).optional(), // 차량·기계장비 사실상취득가격 인정 사유(영 §18의3①)
  inheritedVehicleExempt: z.enum(INHERITED_VEHICLE_EXEMPTS).optional(), // 사용할 수 없는 차량의 상속 비과세(§9⑦)
  vehicleDeregistrationDate: dateStr.optional(),
  hasOverseasHeir: z.boolean().optional(),
  isHouseLandOnly: z.boolean().optional(), // 주택의 부속토지만 취득(§11①8호 구간 환산 · 영 §11의3·§18의2)
  isHouseLandBuildingOwner: z.boolean().optional(), // 건물 소유자·배우자·직계가 취득(§11④)
  isRelatedParty: z.boolean().optional(),

  // ─── 주택 관련 ───
  areaSqm: z.number().nonnegative().optional(),
  // 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) — 유형 미전송은 현행(면적만) + 고지, 유형을 보냈는데 하위 답 누락·모순이면 아래 superRefine이 거부(엔진과 같은 판정 함수)
  natHousingKind: z.enum(["collective", "single_family", "multi_household"]).optional(),
  natHousingLandOverRatio: z.boolean().optional(),
  natHousingWithinUnitsExist: z.boolean().optional(),
  natHousingNonScaleTaxBase: z.number().int().nonnegative().optional(),
  natHousingNonScaleOnerousTaxBase: z.number().int().nonnegative().optional(),
  houseCountAfter: z.number().int().positive().optional(),
  isRegulatedArea: z.boolean().optional(),
  isLuxuryProperty: z.boolean().optional(),

  // ─── 감면 ───
  isFirstHome: z.boolean().optional(),
  /** 지특법 §36의5 출산·양육 감면 — 출산일 필수(아래 refine) */
  isBirthChildcare: z.boolean().optional(),
  childBirthDate: dateStrOrEmpty,
  /** 영 §17의4① 1가구 1주택 — 미체크는 감면 불성립 */
  birthOneHomeHousehold: z.boolean().optional(),
  /** 지특법 §36의4 전세사기피해자 감면 */
  isJeonseFraudVictim: z.boolean().optional(),
  isMetropolitan: z.boolean().optional(),
  /** 종전 지특법 §36의3①(2022.6.20. 이전 취득) 합산소득 7천만원 이하 */
  firstHomeIncomeWithin70M: z.boolean().optional(),

  // ─── 민간임대사업자 감면 (지특법 §31·§31의3·§177의2 — 계획 acquisition-private-rental-31-3) ───
  // 필수값 미입력은 엔진이 감면 불성립 + 사유로 처리한다(차단은 화면 ⑧ 몫)
  isPrivateRentalReduction: z.boolean().optional(),
  rentalRegistrationType: z.enum(["public_support", "long_general", "short_term", "short_converted"]).optional(),
  rentalRegistrationDate: dateStrOrEmpty,
  rentalRegistrationApplyDate: dateStrOrEmpty,
  rentalPermitDate: dateStrOrEmpty,
  rentalUnitKind: z.enum(["apartment", "other_multi_unit", "officetel", "dormitory"]).optional(),
  rentalFirstFromBuilder: z.boolean().optional(),
  rentalLongTerm20Units: z.boolean().optional(),
  rentalInHousingTradeReportArea: z.boolean().optional(),
  minTaxSameOwnerPriorTax: z.number().nonnegative().optional(),

  // ─── 토지수용 등 대체취득 감면 (지특법 §73 — 계획 acquisition-replacement-73) ───
  // 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ 몫)
  isReplacementReduction: z.boolean().optional(),
  replacementPath: z.enum(["replacement", "repurchase"]).optional(),
  replacementStartKind: z.enum(["project_notice", "negotiated_contract"]).optional(),
  replacementStartDate: dateStrOrEmpty,
  replacementCompensationTotal: z.number().nonnegative().optional(),
  replacementCompensationUsed: z.number().nonnegative().optional(),
  replacementBasisKind: z.enum(["last_payment", "operator_reason", "land_compensation", "bond_maturity"]).optional(),
  replacementBasisDate: dateStrOrEmpty,
  replacementContractDate: dateStrOrEmpty,
  replacementIsPresale: z.boolean().optional(),
  replacementPresaleDate: dateStrOrEmpty,
  replacementRegion: z.enum(["same_sido", "adjacent_sigungu", "adjacent_sido", "other"]).optional(),
  replacementInDesignatedArea: z.boolean().optional(),
  replacementIsSelfFarmer: z.boolean().optional(),
  replacementAbsentee: z.enum(["yes", "no"]).optional(),
  replacementPriceProven: z.boolean().optional(),
  replacementOldStandardValue: z.number().nonnegative().optional(),

  // ─── 주거환경개선·재개발 감면 (지특법 §74④⑤ — 계획 acquisition-redevelopment-74) ───
  // 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ 몫)
  isUrbanRedevReduction: z.boolean().optional(),
  urbanRedevProject: z.enum(["housing_improvement", "redevelopment"]).optional(),
  urbanRedevClause: z.enum(["developer_site", "developer_reserved", "developer_plan_house", "owner"]).optional(),
  urbanRedevPlanApprovalDate: dateStrOrEmpty,
  urbanRedevMgmtPlanDate: dateStrOrEmpty,
  urbanRedevOwnerStatus: z.enum(["owner", "heir", "none"]).optional(),
  urbanRedevImproveMethod: z.enum(["self_improve", "method_4"]).optional(),
  urbanRedevHousehold: z.enum(["one_house", "temp_two", "other"]).optional(),
  urbanRedevLiquidationAmount: z.number().nonnegative().optional(),
  urbanRedevIsSuccessor: z.boolean().optional(),
  urbanRedevSuccessorPriorBase: z.number().nonnegative().optional(),
  urbanRedevOldScopeType: z.boolean().optional(),

  // ─── 농업용 시설·귀농인·서민주택 감면 (지특법 §6②·§6④·§33② — 계획 acquisition-agri-seomin-6-33) ───
  // 필수값 미입력은 엔진이 감면 불성립 + 「(확인 필요)」 사유로 처리한다(차단은 화면 ⑧ 몫). 자경농민 자격·소재지·면적은 §6① 기존 필드를 공유한다
  isAgriFacilityReduction: z.boolean().optional(),
  agriFacilityKind: z.enum(["greenhouse", "sericulture_mushroom", "livestock", "warehouse", "sorting"]).optional(),
  farmerResidesNearOwnFarmland: z.boolean().optional(),
  isReturnFarmerReduction: z.boolean().optional(),
  returnFarmDate: dateStrOrEmpty,
  returnFarmerPriorResidence: z.boolean().optional(),
  returnFarmerNoFarming1yr: z.boolean().optional(),
  returnFarmerRuralResidence: z.boolean().optional(),
  isSeominHouseReduction: z.boolean().optional(),
  seominHousehold: z.enum(["one_house", "sell_prior_within_60d", "other"]).optional(),
  seominPriorSaleDate: dateStrOrEmpty,
  seominResideIntent: z.boolean().optional(),

  // ─── 국가유공자 대부금(지특법 §29①)·천재지변 피해(§92①⑤) 감면 (계획 acquisition-veteran-calamity-29-92) ───
  // 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ 몫). 범위 밖 값(기간·연면적·건축물분)은 엔진 불성립 + 사유
  isVeteranLoanReduction: z.boolean().optional(),
  veteranLoanAmount: z.number().nonnegative().optional(),
  veteranLoanReceiptDate: dateStrOrEmpty,
  isCalamityReduction: z.boolean().optional(),
  calamityLossDate: dateStrOrEmpty,
  calamityOldFloorArea: z.number().nonnegative().optional(),
  calamityNewFloorArea: z.number().nonnegative().optional(),
  calamityBuildingValue: z.number().nonnegative().optional(),
  calamityBereavedRelation: z.enum(["parent", "spouse", "child", "other"]).optional(),
  calamityDeathConfirmed: z.boolean().optional(),

  // ─── 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 — 컴패니언 (계획 acquisition-pop-decline-unsold-rural-vacant) ───
  ...regionalHousingReductionShape,

  // ─── 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 — 컴패니언 (계획 acquisition-business-58-2-58-3-80) ───
  ...businessReductionShape,

  // ─── [P4] 부가세 정밀화 ───
  isRuralRegion: z.boolean().optional(),
  isSmallHouseFirstHome: z.boolean().optional(),
  /** 지특법 §36의3①1호 라목 인구감소지역 주택 (2026.1.1. 이후 취득) */
  isDepopulationAreaFirstHome: z.boolean().optional(),
  isUnder40FirstHome: z.boolean().optional(),

  // ─── [P1] 다주택·중과 정밀화 ───
  isUrbanRegenerationArea: z.boolean().optional(),
  isTemporaryTwoHouse: z.boolean().optional(),
  previousHouseAcquisitionDate: dateStrOrEmpty,
  previousHouseRegion: z.enum(["regulated", "non_regulated"]).optional(),
  newHouseRegion: z.enum(["regulated", "non_regulated"]).optional(),
  wholeHouseStandardValue: z.number().nonnegative().optional(),
  isMetropolitanRegion: z.boolean().optional(),

  // ─── [P1] 부담부증여·무상취득 관계 ───
  giftRelation: z.enum(["spouse_or_lineal", "other"]).optional(),
  giftorRelation: z.enum([
    "spouse",
    "lineal_ascendant",
    "lineal_ascendant_spouse",
    "lineal_descendant",
    "lineal_descendant_step",
    "other",
  ]).optional(),
  giftDebtRepaymentProven: z.boolean().optional(),
  saleSellerRelation: z.enum(["spouse", "lineal_ascendant", "lineal_descendant"]).optional(), // 배우자·직계존비속 매매(§7⑪)
  saleProvenPayment: z.number().int().nonnegative().optional(),
  giftorIs1HHHolder: z.boolean().optional(),

  // ─── [P1] §13의2④ 조정대상지역 지정 전 계약 보호 ───
  contractDateBeforeRegulation: z.boolean().optional(),
  regulationDesignationDate: dateStrOrEmpty,
  hasContractDepositProof: z.boolean().optional(),

  // ─── [E-6] 법률 제17473호 부칙 제6조 (2020.7.10. 이전 매매계약 경과조치) ───
  saleContractDate: dateStr.optional(),
  ownedHouseAtSaleContract: z.boolean().optional(),
  // ─── 법률 제16855호 부칙 제14조 (2019.12.31. 이전 매매계약 — 분양 3년 / 매매 3개월) ───
  isApartmentPresaleContract: z.boolean().optional(),

  // ─── [P1] 사치성 + 대도시 법인 중복 (§13⑦) ───
  isCorpMetroSurcharge: z.boolean().optional(),
  luxuryType: z.enum([
    "villa", "golf_course", "luxury_housing", "luxury_entertainment", "luxury_vessel",
  ]).optional(),

  // ─── [P2] 법인·공장 중과 §13①② ───
  isMetropolitanCongestion: z.boolean().optional(),
  isHeadquarterNewBuild: z.boolean().optional(),
  isNonUrbanFactory: z.boolean().optional(),
  factoryComponent: z.enum(["land", "building", "combined"]).optional(),
  isWithin5YearsOfEstablishment: z.boolean().optional(),
  excludedBusinessType: z.enum([
    "infrastructure", "bank", "overseas_construction", "housing_construction",
    "telecom", "high_tech", "distribution", "transport", "gov_funded",
  ]).optional(),
  isDormantCorpAcquisition: z.boolean().optional(),
  dormantCorpType: z.enum([
    "dissolved", "deemed_dissolved", "closed",
    "re_registered_1yr", "no_continue_reg_1yr", "officer_50pct_change",
  ]).optional(),
  majorShareholderDate: dateStrOrEmpty,

  // ─── [P2] 세율특례 §15① (7호) ───
  specialRateType: z.enum([
    "redemption", "inheritance_one_house", "corp_merger",
    "co_ownership_split", "building_relocation", "divorce_division",
    "timber",
  ]).optional(),
  isOneHouseHousehold: z.boolean().optional(),
  isSelfCultivatedFarmlandInheritance: z.boolean().optional(),

  // ─── [P2] 자경농지 50% 감면 (지특법 §6) ───
  isSelfCultivatedFarmer: z.boolean().optional(),
  farmingYears: z.number().nonnegative().optional(),
  farmlandArea: z.number().nonnegative().optional(),
  farmlandLocationDistance: z.number().nonnegative().optional(),
  residesInSameOrAdjacentJurisdiction: z.boolean().optional(),
  isSuccessorFarmer: z.boolean().optional(),
  nonFarmIncomeBelowLimit: z.boolean().optional(),
  farmlandOutsideUrbanArea: z.boolean().optional(),
  selfCultivationLandKind: z.enum(["field", "pasture", "forest"]).optional(),
  existingFarmlandArea: z.number().nonnegative().optional(),
  isFarmlandPromotionArea: z.boolean().optional(),

  // ─── [P3] 주택 수 자동 산정 ───
  houseCountInput: houseCountInputSchema.optional(),
  acquisitionOwnershipShare: z.number().min(0).max(1).optional(),
  coOwnersAllInHousehold: z.boolean().optional(),
  acquiredViaRight: z.boolean().optional(),
  rightAcquisitionDate: dateStrOrEmpty,
  isHansiBenefitNewBuild: z.boolean().optional(),
  isHansiBenefitLeaseRegistered: z.boolean().optional(),
  isHansiBenefitUnsoldApt: z.boolean().optional(),
  acquiredHouseExclusion: z.enum(ACQUIRED_HOUSE_EXCLUSION_CODES).optional(), // 시행령 §28의2 2~16·18·19호
  isMultiHouseholdWithUnitArea: z.boolean().optional(),
  separateHouseholdReason: z.enum([
    "under30_income", "over65_cohabitation", "overseas_90days", "relocate_60days",
  ]).nullable().optional(),
  trustedHouseCount: z.number().int().nonnegative().optional(),

  // ─── 간주취득 ───
  deemedInput: deemedAcquisitionInputSchema.optional(),

  // ─── 취득 시기 ───
  balancePaymentDate: dateStrOrEmpty,
  registrationDate: dateStrOrEmpty,
  contractDate: dateStrOrEmpty,
  usageApprovalDate: dateStrOrEmpty,
  actualUsageDate: dateStrOrEmpty,
  targetDate: dateStrOrEmpty,
}).superRefine((d, ctx) => {
  // ── 원인별 필수 입력 (2026-09-30 Zod↔엔진 필수 점검) ──
  // 비우면 400이 아니라 200 + 다른 세액이었다(엔진이 0·기본 분기로 읽는다). ⑧
  // `components/calc/acquisition/shared.ts` validateStep과 같은 축.
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: "custom", path, message });
  const onerous = ["purchase", "exchange", "auction", "in_kind_investment"].includes(d.acquisitionCause);
  // 유상취득 — 취득가액(연부취득은 ④가 회차 합산을 싣는다). 시가표준액 원천이 있으면 엔진이 그 경로로 계산한다.
  if (
    onerous &&
    !(d.reportedPrice > 0) &&
    !((d.standardValue ?? 0) > 0) &&
    !d.standardPriceInput
  )
    issue(["reportedPrice"], "유상취득은 취득가액(reportedPrice)이 필요합니다 — 비우면 과세표준이 0이 됩니다");
  // 부담부증여 — 채무액이 없으면 유상분 없이 전액 무상취득으로 계산됐다.
  if (d.acquisitionCause === "burdened_gift" && !((d.encumbrance ?? 0) > 0))
    issue(["encumbrance"], "부담부증여는 인수 채무액(encumbrance)이 필요합니다");
  // 차량·기계장비·선박·항공기 종류(§12①) — ⑧·엔진과 같은 술어
  const kindIssue = nonRealtyKindIssue(d);
  if (kindIssue) issue(["nonRealtyKind"], kindIssue);
  // 차량·기계장비 무상취득의 시가표준액 · 부속토지만 취득의 두 시가표준액 — ⑧과 같은 술어
  const vehicleBase = vehicleTaxBaseIssue(d);
  if (vehicleBase) issue(["standardValue"], vehicleBase);
  const vehicleExempt = inheritedVehicleExemptIssue(d);
  if (vehicleExempt) issue(["vehicleDeregistrationDate"], vehicleExempt);
  const houseLand = houseLandForGiftOnly(d) ? null : houseLandOnlyIssue(d);
  if (houseLand) issue(["wholeHouseStandardValue"], houseLand);
  // 조정대상지역 증여 중과의 3억 판정 — ⑧과 같은 술어
  // 지분·부속토지만 취득은 전체 주택 값이 필요하다 — 시가표준액도 비었으면 그 안내 하나만
  const giftWhole = houseLand ? null : giftSurchargeWholeValueIssue(d);
  const giftStd = giftWhole ? null : giftSurchargeStandardValueIssue(d);
  if (giftWhole) issue(["wholeHouseStandardValue"], giftWhole);
  if (giftStd) issue(["standardValue"], giftStd);
  // 부담부증여와 함께 성립하지 않는 §15① 세율특례 — ⑧과 같은 술어
  const burdenedSpecialIssue = burdenedGiftSpecialRateIssue(d);
  if (burdenedSpecialIssue) issue(["specialRateType"], burdenedSpecialIssue);
  // 법인 합병·분할(§11⑤)을 다른 원인·취득자·연부로 입력 — ⑧과 같은 술어
  const mergerIssue = mergerDivisionInputIssue({ ...d, acquisitionDate: acquisitionDateFromBody(d.acquisitionCause, d), isInstallment: (d.installments?.length ?? 0) > 0 });
  if (mergerIssue) issue([mergerIssue.path], mergerIssue.message);
  // 배우자·직계존비속 매매(§7⑪) — ⑧과 같은 술어
  const familySale = familySaleInputIssue({
    ...d, hasInstallments: (d.installments?.length ?? 0) > 0,
    hasMarketBasis: (d.marketValue ?? 0) > 0 || (d.standardValue ?? 0) > 0 || !!d.standardPriceInput,
    hasStandardBasis: (d.standardValue ?? 0) > 0,
  });
  if (familySale) issue([familySale.path], familySale.message);
  // 간주취득 — 원인에 맞는 서브객체가 없으면 「과세 요건 미충족」으로 세액 0이었다.
  const deemedKey = {
    deemed_major_shareholder: "majorShareholder",
    deemed_land_category: "landCategory",
    deemed_renovation: "renovation",
  }[d.acquisitionCause as string] as "majorShareholder" | "landCategory" | "renovation" | undefined;
  if (deemedKey && !d.deemedInput?.[deemedKey])
    issue(["deemedInput", deemedKey], `간주취득(${d.acquisitionCause})은 deemedInput.${deemedKey}가 필요합니다`);
  // 간주취득 사치성(§15② 단서·§13⑤) — 유형이 없으면 엔진이 10%(골프장 등과 같은 세율)로 계산했다.
  // 과점주주 물건별 구분 모드는 ④가 최상위 플래그를 빼고 보낸다(행별 proviso).
  if (deemedKey && d.isLuxuryProperty === true && !d.luxuryType)
    issue(["luxuryType"], "간주취득 사치성 재산은 유형(luxuryType — 지방세법 §13⑤)이 필요합니다");
  // 일시적 2주택(「지방세법 시행령」 §28의5) 종전·신규 주택 지역 — 비우면 엔진이 둘 다 비조정으로 읽어
  // 처분기한이 바뀌었다(2022.3.1. 잔금 조정+조정 1년 → 3년). ⑧(`lib/calc/acquisition-tax-validate.ts`)과 같은 술어.
  for (const key of missingTemporaryTwoHouseRegions({
    isHousing: d.propertyType === "housing",
    isTemporaryTwoHouse: d.isTemporaryTwoHouse === true,
    previousHouseRegion: d.previousHouseRegion,
    newHouseRegion: d.newHouseRegion,
  }))
    issue([key], TEMPORARY_TWO_HOUSE_REGION_MESSAGE[key]);
  // 농특세 서민주택 판정 — 엔진 방어(`resolveNatHousingScope`)와 같은 술어. 유형 미전송이면 검사하지 않는다(⑧ UI는 미선택을 막지만 API는 하위호환)
  const natIssue = natHousingInputIssue(d as Parameters<typeof natHousingInputIssue>[0]);
  if (natIssue) issue([natIssue.path], natIssue.message);
  // 출산·양육 감면(지특법 §36의5①) — 출산일이 없으면 출산일 전 1년·후 5년 기간을 판정할 수 없다 (⑧ `acquisition-tax-validate.ts`와 같은 술어)
  if (d.propertyType === "housing" && d.isBirthChildcare === true && !d.childBirthDate)
    issue(["childBirthDate"], "출산·양육 감면(지방세특례제한법 §36의5①)은 자녀 출산일이 필요합니다");
  // 저가주택 중과 배제(「지방세법 시행령」 §28의2 1호) — 가목 수도권 소재 1억 / 나목 수도권 외 2억.
  // 조문에 소재지 추정 규정이 없어 미입력을 한쪽으로 읽을 근거가 없다(엔진은 비수도권 2억으로 읽었다).
  // 엔진은 전체 주택 시가표준액이 있을 때만 이 판정을 한다. ④는 주택이면 토글 값을 항상 싣는다.
  // 생애최초 소형주택(지특법 §36의3①1호 가~다목) — 전용 60㎡·3억(수도권 6억) 요건과 모순이면 300만원 한도가
  // 조용히 적용됐다. ⑧(`lib/calc/acquisition-tax-validate.ts`)·엔진과 같은 술어(Q-1 (가) 면적 필수).
  // 엔진이 요건을 보는 경우(유상거래 · 2025.1.1. 이후 취득)만 — 엔진과 같은 §20 취득일(`acquisition-tax.ts` timingResult).
  // 개인만 — 엔진은 법인·비영리의 생애최초를 불성립으로 계산한다(§36의3① 「본인 … 및 배우자」 · ⑧ `isFirstHomeReductionVisible`).
  if (
    d.propertyType === "housing" && d.acquiredBy === "individual" && d.isFirstHome === true && d.isSmallHouseFirstHome === true &&
    isSmallHouseCheckApplicable({
      acquisitionCause: d.acquisitionCause,
      acquisitionDate: determineAcquisitionTiming({
        acquisitionCause: d.acquisitionCause,
        balancePaymentDate: d.balancePaymentDate || undefined,
        registrationDate: d.registrationDate || undefined,
        contractDate: d.contractDate || undefined,
        usageApprovalDate: d.usageApprovalDate || undefined,
        actualUsageDate: d.actualUsageDate || undefined,
        deemedAcquisitionDate: d.balancePaymentDate || undefined,
        installments: d.installments,
      }).acquisitionDate,
    })
  ) {
    const small = smallHouseRequirementIssue({
      areaSqm: d.areaSqm,
      // 공유지분은 주택 전체 가액(지분 가액 ÷ 지분율)으로 — 엔진·⑧과 같은 값(조세심판원 2025지2487)
      acquisitionValue: reductionWholeHouseValue(d.reportedPrice, wholeHouseShare(d)),
      isMetropolitanRegion: d.isMetropolitanRegion,
    });
    if (small) {
      const path = small === "area_missing" || small === "area_over" ? "areaSqm" : small === "metro_missing" ? "isMetropolitanRegion" : "reportedPrice";
      issue([path], smallHouseIssueMessage(small, d.isMetropolitanRegion, d.balancePaymentDate || undefined));
    }
  }
  if (d.propertyType === "housing" && (d.wholeHouseStandardValue ?? 0) > 0 && d.isMetropolitanRegion === undefined)
    issue(
      ["isMetropolitanRegion"],
      "전체 주택 시가표준액으로 중과 배제를 판정하려면 수도권 소재 여부(isMetropolitanRegion)가 필요합니다 — 「지방세법 시행령」 §28의2 1호 가목(수도권 1억)·나목(수도권 외 2억)",
    );
});

export type AcquisitionTaxInputSchema = z.infer<typeof acquisitionTaxInputSchema>;

// ============================================================
// ⑫ 컴파일 타임 동기화 가드 (런타임 영향 없음)
// ============================================================
// 1) 스키마 출력이 엔진 입력 타입에 그대로 대입 가능 — 타입 드리프트 차단
// 2) 엔진 입력의 모든 키가 스키마에 존재 — 신규 필드 침묵 strip 차단
//    (둘 중 하나라도 깨지면 tsc가 이 파일에서 실패한다)
const _zodEngineSyncGuards: [
  AcquisitionTaxInputSchema extends AcquisitionTaxInput ? true : never,
  Exclude<keyof AcquisitionTaxInput, keyof AcquisitionTaxInputSchema> extends never ? true : never,
  // 사업용 감면 3종(§58의2·§58의3·§80) 컴패니언 — 키 누락 시 Zod가 조용히 지운다
  Exclude<keyof BusinessReductionInput, keyof AcquisitionTaxInputSchema> extends never ? true : never,
] = [true, true, true];
void _zodEngineSyncGuards;
