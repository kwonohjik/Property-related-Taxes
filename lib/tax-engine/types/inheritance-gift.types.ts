/**
 * 상속세·증여세 계산 엔진 타입 정의 (barrel)
 *
 * 5개 모듈 간 데이터 계약:
 *   - inheritance-tax.ts (메인 엔진)
 *   - gift-tax.ts (메인 엔진)
 *   - property-valuation.ts (재산평가)
 *   - inheritance-deductions.ts + gift-deductions.ts (공제)
 *   - inheritance-gift-tax-credit.ts (세액공제)
 *   - exemption-rules.ts (비과세)
 *
 * 800줄 정책(2026-06-19): 도메인별 타입을 sibling 파일로 분리하고 본 파일이 100% re-export.
 * 기존 import 경로(`from "./inheritance-gift.types"`)는 무변경 — 본 barrel이 전부 재수출.
 *   - inheritance-gift-common.types.ts   : CalculationStep·TaxResultMeta
 *   - inheritance-gift-heir.types.ts      : Heir·CohabitantDependent·ShareholderInfo·HeirAllocation·CohabitReason
 *   - inheritance-gift-estate.types.ts    : EstateItem·PropertyValuationResult·UnlistedStockData·추정상속·채무
 *   - inheritance-gift-deduction.types.ts : 상속·증여공제 input/result·재해손실·부수토지지역
 */

// ============================================================
// 분리 도메인 타입 barrel re-export (2026-06-19)
// ============================================================
export type { CalculationStep, TaxResultMeta } from "./inheritance-gift-common.types";
export type {
  ValuationMethod,
  AssetCategory,
  SuperficiesStructureType,
  IntangibleIpType,
  IntangibleIncomeMode,
  IntangibleSchedule,
  ReceivableKind,
  ReceivableInstallment,
  CbSecurityType,
  TrustBeneficiaryType,
  TrustAssetComponent,
  AnnuityKindType,
  EstateItem,
  UnlistedAssetValueOnlyReason,
  UnlistedStockData,
  PropertyValuationResult,
  PresumedCategory,
  PresumedInheritanceItem,
  PresumedDisposalRow,
  PresumedInheritanceItemResult,
  PresumedRowPeriod,
  PresumedLender,
  PresumedUse,
  PresumedFilingDetail,
  PresumedLumpDetail,
  DebtCategory,
  DebtItem,
  PublicChargeCode,
  PersonalDebtKind,
} from "./inheritance-gift-estate.types";
export type {
  CohabitReasonType,
  CohabitReason,
  HeirRelation,
  Heir,
  CohabitantDependent,
  ShareholderInfo,
  HeirAllocation,
} from "./inheritance-gift-heir.types";
export type {
  CasualtyLossInput,
  GiftDisasterLossInput,
  AncillaryLandRegion,
  InheritanceDeductionInput,
  InheritanceDeductionResult,
  DonorRelation,
  GiftDeductionInput,
  GiftDeductionResult,
  GiftApportionment,
} from "./inheritance-gift-deduction.types";

// 본 파일 내부 인터페이스에서 사용하는 분리 타입 로컬 import (re-export만으로는 로컬 미생성)
import type { TaxResultMeta } from "./inheritance-gift-common.types";
import type {
  EstateItem,
  PropertyValuationResult,
  PresumedInheritanceItem,
  PresumedInheritanceItemResult,
  DebtItem,
} from "./inheritance-gift-estate.types";
import type { Heir, HeirAllocation } from "./inheritance-gift-heir.types";
import type {
  InheritanceDeductionInput,
  InheritanceDeductionResult,
} from "./inheritance-gift-deduction.types";

// ============================================================
// 상장주식 평가 타입 — listed-stock-valuation.types.ts (barrel re-export)
// ============================================================
export type {
  ListedStockClass,
  ListedCompanySize,
  ListedPremiumExclusionReason,
  ListedStockDailyRow,
  ListedStockMonthGroups,
  ListedStockBesshiPage1Meta,
  ListedStockBesshiPage1Values,
  ListedStockBesshiData,
} from "./listed-stock-valuation.types";
export { EMPTY_LISTED_STOCK_MONTH_GROUPS } from "./listed-stock-valuation.types";

// ============================================================
// 비상장주식 V2 평가 — unlisted-stock-valuation.types.ts (barrel re-export)
// ============================================================
export type {
  UnlistedNetAssetOnlyReason,
  UnlistedPremiumExclusionReason,
  UnlistedCapitalChange,
  FiscalYearAdjustment,
  UnlistedNetAssetCalculation,
  UnlistedStockValuationInput,
  FiscalYearBreakdown,
  UnlistedGoodwillResult,
  UnlistedStockValuationResult,
} from "./unlisted-stock-valuation.types";

// ============================================================
// 비과세·과세가액 불산입 — inheritance-exemption.types.ts (barrel re-export)
// ============================================================
import type {
  ExemptionCheckedItem,
  ExemptionResult,
  ExemptionItemResult,
} from "./inheritance-exemption.types";
export type { ExemptionCheckedItem, ExemptionInput, ExemptionResult, ExemptionItemResult } from "./inheritance-exemption.types";

// ============================================================
// 사전증여 내역 (상증법 §13·§47) — inheritance-prior-gift.types.ts (barrel re-export)
// ============================================================
import type { PriorGift } from "./inheritance-prior-gift.types";
export type { PriorGift, GiftPriorPropertyCategory, EstatePropertyKindCode } from "./inheritance-prior-gift.types";

/** U-17 가업승계 특례 주식 1개의 가업자산상당액 산정 내역 (조특령 §27의6⑩ — 결과 ⑦ 자산별 산식 줄 echo) */
export interface FamilyBusinessAssetEquivalentDetail {
  name: string;
  grossValue: number;
  totalAssets: number;
  sumOfNonBusiness: number;
  assetEquivalent: number;
}

// 물납 §73 타입 — inheritance-payment-in-kind.types.ts (barrel re-export)
export type {
  PaymentInKindAssets,
  PaymentInKindInput,
  PaymentInKindRequirement,
  FillOrderStep,
  PaymentInKindResult,
} from "./inheritance-payment-in-kind.types";

// ============================================================
// 상속인별 배부 + 영리법인 면제 — inheritance-allocation-result.types.ts (barrel re-export)
// ============================================================
import type {
  CorporateExemptionResult,
  HeirAllocationResult,
} from "./inheritance-allocation-result.types";
export type {
  HeirTaxBreakdown,
  HeirAllocationResult,
  AllocationMismatch,
  CorporateExemptionResult,
  PerCorporateExemptionDetail,
  ShareholderPaymentDetail,
} from "./inheritance-allocation-result.types";

// ============================================================
// 공제 상세·영농·가업·사후관리·법인·위치 타입 (barrel re-export)
// ============================================================
import type { FamilyBusinessPostMgmtMeta } from "./inheritance-family-business-postmgmt.types";
export type { FarmingInheritanceInput, FarmingDeductionDetail, FarmingEligibilityResult } from "./inheritance-farming.types";
export type { FamilyBusinessCategory, FamilyBusinessInheritanceInput, FamilyBusinessIneligibleReason, FamilyBusinessDeductionDetail, FamilyBusinessCap, FamilyBusinessMediumGuard, FamilyBusinessUnit, MultipleFamilyBusinessLineItem, MultipleFamilyBusinessResult } from "./inheritance-family-business.types";
export type {
  FamilyBusinessPostMgmtMeta,
  FamilyBusinessPostMgmtInput,
  FamilyBusinessPostMgmtResult,
  PostMgmtViolationDetail,
  PostMgmtEmploymentResult,
  ViolationEvent,
  JustifiableReasonEvent,
  JustifiableReasonCode,
  CessationSubType,
  EmploymentTracking,
  MonthlyEmploymentData,
  PostMgmtAssetType,
  AmendmentReturnData,
} from "./inheritance-family-business-postmgmt.types";
export type { CorporateNonBusinessAssets, CorporateStockAdjustedResult } from "./inheritance-corporate-non-business.types";
export type { LatLng, EstateAddress } from "./inheritance-asset-location.types";
export type {
  LumpSumComparisonDetail,
  SpouseLegalShareTable,
  SpouseActualAmountTable,
  SpouseDeductionDetail,
  FinancialBreakdownRow,
  FinancialDeductionDetail,
  CohabitDeductionDetail,
  DeductionLimitCeilingDetail,
  PersonalDeductionDetail,
  CasualtyLossDeductionDetail,
} from "./inheritance-deduction-detail.types";
export { FARMING_MAX } from "./inheritance-farming.types";
export { FAMILY_BUSINESS_CAP_10Y, FAMILY_BUSINESS_CAP_20Y, FAMILY_BUSINESS_CAP_30Y, FAMILY_BUSINESS_SCALE_THRESHOLD, FAMILY_BUSINESS_OTHER_ESTATE_RATIO } from "./inheritance-family-business.types";

// ============================================================
// 세액공제 입력 (credits/) — inheritance-tax-credit.types.ts (barrel re-export)
// ============================================================
import type {
  InheritanceTaxCreditInput,
  TaxCreditResult,
} from "./inheritance-tax-credit.types";
export type {
  InheritanceTaxCreditInput,
  GiftTaxCreditInput,
  TaxCreditResult,
  ShortTermReinheritAsset,
  ShortTermReinheritPerAsset,
  ShortTermReinheritPrior,
  ShortTermReinheritPriorDetail,
} from "./inheritance-tax-credit.types";

// ============================================================
// 증여자 관계·§57 할증·§58 안분·§27 세대생략·신고서 행 (barrel re-export)
// inheritance-gift-form-detail.types.ts — 800줄 정책 분리 (2026-06-26)
// ============================================================
import type {
  InheritanceGenerationSkipDetail,
} from "./inheritance-gift-form-detail.types";
export type {
  GiftDonorRelation,
  DonorGroup,
  GenerationSkipSurchargeDetail,
  PriorGiftCreditDetail,
  InheritanceGenerationSkipHeirRow,
  InheritanceGenerationSkipDetail,
  FilingFormRow,
} from "./inheritance-gift-form-detail.types";

// ============================================================
// 메인 엔진 Input / Output
// ============================================================

/** 상속세 계산 입력 전체 */
export interface InheritanceTaxInput {
  /** 거주자 / 비거주자 */
  decedentType: "resident" | "non_resident";
  /** 외국에 주소를 둔 상속인이 있음 — 신고기한 9개월(§67④). 2024.3.15. 전 상속개시분은 상속인 전원일 때만 true */
  foreignAddressHeir?: boolean;
  deathDate: string; // ISO date YYYY-MM-DD
  estateItems: EstateItem[];
  /**
   * 일반 장례비(식대·제수 등, 봉안 제외) — 상증령 §9②1호.
   * 한도: min(max(expense,5,000,000), 10,000,000) — 500만 미만이면 500만 보장, 1천만 초과면 1천만.
   * @deprecated debtItems(category="funeral") 사용 권장
   */
  funeralExpense: number;
  /**
   * 봉안시설·자연장지 비용 — 상증령 §9②2호.
   * 한도: min(bonganExpense, 5,000,000). 별도 최소 보장 없음.
   * funeralIncludesBongan=true인 legacy 입력에서 이 필드가 없으면 엔진이 구 로직으로 fallback.
   */
  funeralBonganExpense?: number;
  /**
   * @deprecated funeralBonganExpense 사용. legacy 하위호환 — funeralBonganExpense 없고 true이면
   * 구 로직(식대+봉안 통합한도 1,500만, 식대 최소 500만)으로 fallback.
   */
  funeralIncludesBongan: boolean;
  /**
   * 공과금·사적채무 합계
   * @deprecated debtItems 사용 권장 (협의분할 입력 가능)
   */
  debts: number;
  /** 채무·공과금·장례비 통합 배열 (Design §2-3-1). debts·funeralExpense 대체 — 입력 시 우선. */
  debtItems?: DebtItem[];
  /** 추정상속재산 §15 (Design §2-3) */
  presumedItems?: PresumedInheritanceItem[];
  /** 비과세 체크리스트 항목 (§11·§12) — ExemptionChecklist 컴포넌트 출력 */
  exemptions?: ExemptionCheckedItem[];
  preGiftsWithin10Years: PriorGift[];
  heirs: Heir[];
  deductionInput: InheritanceDeductionInput;
  creditInput: InheritanceTaxCreditInput;
  /** 세대생략 상속 여부 (§27 — 피상속인의 자녀를 건너뛴 손자·외손자 등) */
  isGenerationSkip?: boolean;
  /** 세대생략 수상속인 미성년 여부 (§27 — 받은 상속재산 20억원 초과 시 40% 적용) */
  isMinorHeir?: boolean;
  /**
   * 세대생략 해당 상속재산가액 (§27 안분 계산용).
   * 전체 상속인 중 일부만 세대생략인 경우, 해당 재산에만 할증 적용.
   * 미제공 시 전체 산출세액에 할증 적용 (전체가 세대생략인 경우에 사용).
   */
  generationSkipAssetAmount?: number;
  /** 평가기준일 (기본: 상속개시일) */
  valuationBaseDate?: string;
  /** 감정평가수수료 입력 (§25①2호·시행령 §20의3) */
  appraisalFee?: AppraisalFeeInput;
  /**
   * 🔴 G-07 B1: 신고불성실가산세 입력 — 「국세기본법」 §47의2·§47의3.
   *
   * ⭐ **신고 단위**다 — 상속인별 안분 입력이 아니다(상속세는 1건의 신고).
   * 미입력이면 정기신고·과소신고 없음으로 보아 가산세 0(종전 동작 보존).
   */
  filingPenalty?: import("../inheritance-gift-penalty").InheritanceGiftPenaltyInput;
}

/** 상속세 계산 결과 전체 */
export interface InheritanceTaxResult extends TaxResultMeta {
  /** 피상속인 거주자/비거주자 echo — 신고기한 §67④ 비거주자 9개월 표시용 (M-17). */
  decedentType?: "resident" | "non_resident";
  /** 외국에 주소를 둔 상속인이 있음 echo — 신고기한 9개월(§67④)·별지9호 ⑦. 옛 이력은 undefined(6개월) */
  foreignAddressHeir?: boolean;
  /** 신고 구분 echo — 정기신고(과소신고 아님)·기한후신고만. 무신고·과소신고·옛 이력은 undefined(별지9호 머리 빈칸) */
  filingReportKind?: "on_time" | "late";
  /** 상속인별 배부표가 없을 때만 — 재산(상속·추정·사전증여)을 받은 사람 id(별지9호 신고인 판정, 계산 불변) */
  unallocatedReceiverIds?: string[];
  /** 상속재산가액 (평가 후) */
  grossEstateValue: number;
  /** 비과세 차감액 */
  exemptAmount: number;
  /** 비과세 항목별 상세 (결과 카드 ExemptionSummaryCard용) — evaluateExemptions 반환 전체 echo */
  exemptionDetail?: ExemptionResult & { itemResults: ExemptionItemResult[] };
  /** 장례·채무 차감 */
  deductedBeforeAggregation: number;
  /**
   * §13① — 장례·채무 등이 상속재산가액(추정상속재산 포함, 비과세 차감 후)을 넘어 없는 것으로 본 금액.
   * 2000.1.1. 이후 개시분만(2013.1.1. 이후는 후단 명문). 없거나 옛 이력이면 undefined.
   * 과세가액 = 평가액 + 추정 − 비과세 − deductedBeforeAggregation + 이 금액 + priorGiftAggregated.
   */
  debtExcessDisregarded?: number;
  /** 사전증여재산 합산 */
  priorGiftAggregated: number;
  /** 상속인 사전증여 §13 (= heirOnlyGifts) — 물납 분모는 `paymentInKindGifts.total`을 쓰고, 옛 이력에서만 이 값을 쓴다 */
  priorGiftToHeirTotal?: number;
  /** 상속인·수유자 사전증여의 물납 종류별 금액 — 물납 요건·한도 echo, 계산 불변. 없으면 생략 */
  paymentInKindGifts?: import("./inheritance-payment-in-kind.types").PaymentInKindGiftTotals;
  /** 받은 사람과 관계없는 사전증여 전부 — 2016.1.1.~2017.12.31. 물납 신청분 echo. 위와 합계가 같으면 생략 */
  paymentInKindGiftsAllDonees?: import("./inheritance-payment-in-kind.types").PaymentInKindGiftTotals;
  /** 채무 행 가운데 금융회사 채무 합계 — 물납 한도②(상증령 §73①2호) echo. 없으면 생략 */
  financialInstitutionDebtRows?: number;
  /** 상속세 과세가액 */
  taxableEstateValue: number;
  /** 공제 합계 (§24 한도 적용 후) */
  totalDeduction: number;
  /** 과세표준 (§25② 과세최저한 미만이면 0) */
  taxBase: number;
  /**
   * §25② 과세최저한 echo — 과세가액 − 공제 − 감정평가수수료(rawTaxBase)가 0보다 크고 과세최저한(minimum) 미만이라
   * taxBase를 0으로 둔 경우에만 있다. 결과 요약·별지9호 ㉑ 주석 표시와 사후관리 재계산 base(현행 유지)에 쓴다.
   */
  belowTaxBaseMinimum?: { rawTaxBase: number; minimum: number };
  /** 산출세액 (누진세율) */
  computedTax: number;
  /**
   * ⑦ 산출세액 적용 한계세율 (§26) — 산식 표시용 echo. 예: 0.5.
   * `findApplicableBracket(taxBase)` 결과. 계산 영향 0 (표시 전용).
   */
  computedTaxAppliedRate?: number;
  /**
   * ⑦ 산출세액 누진공제액 (§26) — 산식 표시용 echo. 예: 460_000_000.
   * `findApplicableBracket(taxBase)` 결과. 계산 영향 0 (표시 전용).
   */
  computedTaxProgressiveDeduction?: number;
  /** 세대생략 할증액 (합계) — 기존 필드 유지 */
  generationSkipSurcharge: number;
  /**
   * §27 세대생략 할증 per-heir 상세 (A-3 신규).
   * - per-heir 경로: rows에 수유자별 행 포함
   * - 레거시 단일 경로: rows 1행 (heirId="legacy")
   * - 할증 없음: null
   */
  generationSkipDetail: InheritanceGenerationSkipDetail | null;
  /** 세액공제 합계 */
  totalTaxCredit: number;
  /** 결정세액 */
  finalTax: number;
  deductionDetail: InheritanceDeductionResult;
  creditDetail: TaxCreditResult;
  valuationResults: PropertyValuationResult[];
  /**
   * 가업상속공제 사후관리 트래킹 메타 (PR-2 — 계획 §2-1).
   * 가업상속공제 > 0 시에만 채워짐(직접입력 포함). 사후관리 시뮬레이터 prefill 소스.
   * 계산 영향 0 (echo·prefill 전용).
   */
  familyBusinessPostMgmtMeta?: FamilyBusinessPostMgmtMeta;

  // ===== 종합사례 PDF 확장 (Design §2-5) =====
  /** 추정상속재산 §15 결과 */
  presumedInheritanceDetail?: {
    items: PresumedInheritanceItemResult[];
    total: number;
  };
  /** 영리법인 §3의2① 면제세액 */
  corporateExemption?: CorporateExemptionResult;
  /** 상속인별 배부 결과 */
  heirAllocationResult?: HeirAllocationResult;
  /** 담보채무 §14 자동공제 내역 (echo — 산식 불변, 결과·자동노출 카드 표시용) */
  collateralDebtDetail?: DerivedCollateralDebt[];

  /**
   * Phase B3 — 상속인별 상속세부담액 집계 표 (이미지 8) 합계행 echo.
   * heir-allocation-summary-table.engine.design.md §B5
   */
  summaryTable?: {
    /** *1 과세표준 배부대상 과세가액 = 과세가액 − Σ가산 증여재산 (이미지 15) */
    distributableTaxBase: number;
    /** *2 할증과세 대상 과세가액 = 과세가액 − 영리법인 등 사전증여가액 (이미지 16 §27) */
    surchargeTargetTaxableValue: number;
    /**
     * *3 합계 = *5 분모(taxBase − 영리법인·비상속인 자연인 사전증여 과세표준, 이미지 16) − 영리법인 유증분 간접배부.
     * *5는 영리법인 유증분 비율도 싣는다(합계 1.0) — *3에는 영리법인 칸이 없다.
     */
    distributableTaxBaseAfterGifts: number;
    /**
     * ⑩b 합계행 표시값 = floor((⑦+⑧) × corporateGiftTaxBase / taxBase). 할증 포함.
     * perHeir[corp].priorGiftCreditLimit(할증 미포함)과 의도적 분리 (D-8).
     */
    corporateExemptionLimitDisplay: number;
    /** 자산 4분류 합계 (모든 상속인 합) */
    categoryTotals: {
      financial: number;
      realEstate: number;
      stock: number;
      other: number;
    };
    /** ㉠ 과세제외 재산 전체 합 (비과세 + 과세가액불산입) */
    totalExcludedFromTaxation: number;
  };
  /** 감정평가수수료 공제액 (별지9호 ⑳) — §25①2호·시행령 §20의3 */
  appraisalFeeDeduction?: number;
  /** 감정평가수수료 호별 내역·경고 (결과 ▼펼침) */
  appraisalFeeDetail?: AppraisalFeeResult;
  /** §74 징수유예세액 (별지9호 ㉗) — echo, finalTax(결정세액) 불변. 별지9호 ㊲에서 차감 */
  culturalHeritageDeferredTax?: number;
  /** 🔴 G-07 B1: 신고불성실가산세 (별지9호 ㊱) — 「국세기본법」 §47의2·§47의3. 신고 단위 1회. */
  underreportPenalty?: number;
  /**
   * 🔴 G-07 B1: 신고불성실가산세 **산출근거**. 기준금액·세율·§48②2호 감면·§47의3④1호
   * 적용제외를 담는다. 미입력이면 undefined.
   */
  filingPenaltyDetail?: import("../inheritance-gift-penalty").InheritanceGiftPenaltyResult;
  /** 🔴 G-07 B3: 납부지연가산세 (별지9호 ㊲) — 「국세기본법」 §47의4. 신고 단위 1회. */
  latePaymentPenalty?: number;
  /**
   * 🔴 G-07 B3: 납부지연가산세 **산출근거** — 미납세액·산정일수·이자율 구간·§47의4③ 적용제외.
   */
  latePaymentPenaltyDetail?: import("../inheritance-gift-penalty").InheritanceGiftLatePaymentResult;
  /**
   * 🔴 G-07 B1·B3: **총 납부세액** = `finalTax`(결정세액) + 가산세(신고불성실 + 납부지연).
   * 가산세가 0이면 undefined.
   *
   * 🔑 `finalTax`는 **결정세액 그대로 둔다** — 별지9호 ㉕ − ㉘ 축이고 연부연납(§71)·분납(§70②)
   *    산정 base 다. 별지9호(2026.3.20.) ㊶「납부할 세액(합계액)」이 `㊲ − ㊳ + ㊴ + ㊵`
   *    (㊲ = ㉕ + ㉖ − ㉗ − ㉘ + ㊱)이므로 **그 칸이 이 값**이다(㉗ 징수유예 차감 후).
   */
  totalPayableWithPenalty?: number;
  /** §74 징수유예 상세 (결과 카드 ▼펼침) */
  culturalHeritageDeferralDetail?: CulturalHeritageDeferralDetail;
}

/**
 * 담보채무 §14 자동공제 파생 항목 (collateral-debt-auto-deduction).
 * `EstateItem.deductSecuredClaimAsDebt===true`인 자산의 담보채권액을 §14 부채로 derive.
 */
export interface DerivedCollateralDebt {
  /** 연결 EstateItem.id */
  estateItemId: string;
  /** 채권자 표시명 */
  creditorName: string;
  /** §14 공제액 = mortgageAmount + leaseDeposit (피상속인 채무 전부) */
  amount: number;
  /** §22 금융채무 차감액 = securedClaimIsFinancialDebt ? mortgageAmount : 0 (저당만, 임대보증금 제외) */
  financialDebtAmount: number;
  /** 연결 자산 분배를 담보채무액 비율로 환산한 상속인별 분배 (합 = amount). 미분배 시 undefined */
  heirAllocations?: HeirAllocation[];
  /** 아래 4개는 표시용 echo (부표 3 ①③) — 이 필드가 없는 옛 저장 결과는 `creditorName` 한 행으로 표시한다 */
  assetName?: string;
  /** amount 중 저당분 */
  mortgageAmount?: number;
  /** amount 중 임대보증금분 */
  leaseAmount?: number;
  /** 사용자가 적은 채권자명 (`creditorName`의 자동 문구는 넣지 않는다) */
  enteredCreditorName?: string;
}

/**
 * 감정평가수수료 입력 (상증령 §20의3 / 증여 §46의2 준용 — 상속·증여 공용).
 * §20의3③ 한도: 1호 부동산·3호 유형재산 각 500만, 2호 비상장 = 평가대상 법인·신용평가전문기관 조합마다 1천만.
 */
export interface AppraisalFeeInput {
  /** §20의3①1호 — 부동산 등 감정평가법인 수수료 (500만 한도, 감정가액 신고 시만 §20의3②) */
  realEstateAppraisalFee?: number;
  /**
   * §20의3①2호 — 비상장주식 등 신용평가전문기관 수수료. **원소 1개 = 평가대상 법인 × 평가기관 조합 1개**,
   * 한도는 원소마다 1천만원(§20의3③ 「수별로 각각」). 합계에 한 번만 적용하면 남는 한도가 다른 조합의 초과분을 덮는다.
   */
  unlistedStockAppraisalFees?: number[];
  /** §20의3①3호 — 서화·골동품 등 유형재산 감정수수료 (500만 한도) */
  tangibleAppraisalFee?: number;
  /** 2호 평가심의위원회 평가 신청일(YYYY-MM-DD) — 2004.1.1.~2006.2.8. 증여만 받는다(옛 합산 한도 판정) */
  unlistedStockAppraisalApplicationDate?: string;
  /** 3호 감정평가를 한 날(YYYY-MM-DD) — 2004.1.1.~2014.2.20. 증여만 받는다(3호 신설 전 판정) */
  tangibleAppraisalDate?: string;
}

/** 감정평가수수료 호별 한도 적용 내역 (결과 ▼펼침용) */
export interface AppraisalFeeBreakdownItem {
  label: string;
  amount: number;
  lawRef: string;
}

/** §74 징수유예 상세 (상증령 §76① — 결과 카드 ▼펼침용. echo 전용) */
export interface CulturalHeritageDeferralDetail {
  /** §76① 분자: §74①각호 재산 평가액 합 − contributionDeductedValue − corporateExcludedValue */
  qualifyingAssetValue: number;
  /** 과세가액에서 뺀 출연 재산(§16①·§17①)과 겹치는 것이 확정되어 분자에서 뺀 금액 */
  contributionDeductedValue?: number;
  /** 영리법인이 받아 분자에서 뺀 금액 (§3의2① 납세의무 없음) */
  corporateExcludedValue?: number;
  /**
   * @deprecated 옛 이력 복원용 — 종전 분모(grossEstateValue + priorGiftAggregated). 새 결과에는 없다.
   *   분모는 상속세 과세가액 상당액으로 바뀌었다(서일46014-10683·서면4팀-1746) → denominatorTaxableValue.
   */
  totalEstateWithPriorGifts?: number;
  /** §76① 분모: 상속세 과세가액 상당액 (taxableEstateValue — §15 추정 포함, 비과세·불산입 제외, §14 차감 후) */
  denominatorTaxableValue?: number;
  /** 기본 몫 = 산출세액(§27 할증 전) × 분자 / 분모 (비율 상한 1.0) */
  baseDeferredTax?: number;
  /**
   * 세대생략 할증 중 문화유산 몫(서면4팀-1746) — 상속인별 §27 경로만.
   * share = 그 상속인 §27 할증 × 그 상속인 문화유산 수령액 / 그 상속인 §27 분자. 징수유예세액 = 기본 몫 + Σshare.
   */
  surchargeShares?: {
    heirId: string;
    heirName?: string;
    culturalValue: number;
    numerator: number;
    surcharge: number;
    share: number;
  }[];
  /** 결과 화면 확인 필요 고지 (비율 상한 1.0 · 옛 전역 세대생략 입력의 할증 몫 미반영) */
  notices?: string[];
  /** 분자 ÷ 분모 (표시용) */
  deferralRatio: number;
  /** = computedTax (§26 산출세액, §27 할증 전) */
  computedTaxBase: number;
  items: {
    estateItemId: string;
    itemName: string;
    heritageType: "heritage_data" | "museum" | "designated" | "natural_monument";
    valuatedAmount: number;
    /** §74⑤ 담보 면제 가능 (designated·natural_monument만 true) */
    collateralExemptible: boolean;
  }[];
  /** 3·4호만 있으면 true */
  hasCollateralExemption: boolean;
  warnings: string[];
}

/** 감정평가수수료 계산 결과 (공유 모듈 calcAppraisalFeeDeduction 반환) */
export interface AppraisalFeeResult {
  /** 호별 한도 적용 후 합계 */
  total: number;
  breakdown: AppraisalFeeBreakdownItem[];
  /** 1호 감정가 미신고(§20의3②)·입증서류(§20의3④) 안내 */
  warnings: string[];
}

// 증여세 계산 입력·결과 — inheritance-gift-gift-tax.types.ts (barrel re-export · 800줄 정책)
export type { GiftTaxInput, GiftTaxResult, GiftSpecialRatePortion } from "./inheritance-gift-gift-tax.types";
