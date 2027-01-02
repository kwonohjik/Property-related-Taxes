/**
 * 증여로 보는 경우 (증여 예시·추정·의제) — 공통 타입.
 * Phase 1: 보험금§34 · 저가고가§35 · 채무면제§36 · 부동산무상사용§37 · 금전무상대출§41의4.
 *
 * 분할 구조:
 *   - 이 파일: Result 타입 (DeemedGiftResult·하위 result 타입) + DeemedGiftType + union
 *   - gift-deemed-input-types.ts: Input 인터페이스 + input 하위타입
 */
import type { CalculationStep, GiftDonorRelation } from "../types/inheritance-gift.types";
import type { Sec14Item } from "./related-corp-sec14-types";
import type { RcRelationRow } from "./related-corp-sec14-types";
import type { Sec14NotApplied } from "./related-corp-sec14-types";
import type { Sec18ClassificationItem } from "./related-corp-sec14-types";
import type { RcFormEcho } from "./related-corp-form-types";
import type { BoProfitStatement } from "./gift-deemed-input-phase3";

// Input 타입은 gift-deemed-input-types.ts에서 전부 re-export (기존 import 경로 보존)
export type {
  TrustBenefitInput,
  InsuranceInput,
  DebtForgivenessInput,
  FreeRealEstateInput,
  FreeUsePeriod,
  RectificationInput,
  FreeLoanInput,
  FreeLoanAggregatedInput,
  FreeLoanItem,
  MergerInput,
  MergerShareholders,
  CapitalIncreaseInput,
  CapShareholder,
  ShareAllocationMethod,
  CapitalIncreaseAllocationInput,
  ConvertibleStockInput,
  CapitalDecreaseInput,
  CapitalDecreaseShareholder,
  ContributionParty,
  ContributionInput,
  ConvertibleBondInput,
  ConvertibleBondClause,
  AcquisitionFundPresumptionInput,
  AcquisitionFundExclusionCheck,
  NomineeTrustInput,
  ShareholderDividend,
  ExcessDividendGiftTaxContext,
  ExcessDividendPriorGift,
  ExcessDividendInput,
  ListingGainInput,
  PropertyServiceUseInput,
  OrgChangeInput,
  ValueIncreaseAcquisitionCause,
  ValueIncreaseReason,
  ValueIncreaseInput,
  ScRelation,
  ScCounterparty,
  ScTransactionType,
  ScPriorTransaction,
  SpecificCorpShareholder,
  SpecificCorpInput,
  RcShareholder,
  RcIntermediaryCorpItem,
  RcExclusionType,
  RcSalesPartner,
  RelatedCorpInput,
  BusinessOpportunityInput,
  DeemedGiftInput,
} from "./gift-deemed-input-types";

/** Phase 1 의제 유형 (discriminated union 판별자) */
export type DeemedGiftType =
  | "trust_benefit" // §33 신탁이익의 증여 (1)
  | "insurance" // §34 (2)
  | "bargain_transfer" // §35 (3)
  | "debt_forgiveness" // §36 (4)
  | "free_realestate" // §37 (5)
  | "free_loan" // §41의4 (6)
  | "free_loan_aggregated" // §41의4 §43② 1년내 동일거래 합산 (6b)
  | "merger" // §38 (7)
  | "capital_increase" // §39 (8) — 단건
  | "capital_increase_allocation" // §39 cap-table 다수증자·다증여자 (8b)
  | "capital_decrease" // §39의2 (9)
  | "contribution" // §39의3 (10)
  | "convertible_stock" // §39①3호 전환주식 (8-3)
  | "convertible_bond" // §40 (11)
  | "acquisition_fund_presumption" // §45 재산취득자금·채무상환 증여추정 (Phase 3)
  | "nominee_trust" // §45의2 명의신탁 증여의제 (Phase 3)
  | "excess_dividend" // §41의2 초과배당 (Phase 3)
  | "listing_gain" // §41의3 상장이익 / §41의5 합병상장이익 (Phase 3)
  | "property_service_use" // §42 재산사용·용역제공 (Phase 3)
  | "org_change" // §42의2 법인 조직변경 (Phase 3)
  | "value_increase" // §42의3 재산취득 후 가치증가 (Phase 3)
  | "specific_corp" // §45의5 특정법인과의 거래 (Phase 3)
  | "related_corp" // §45의3 특수관계법인과의 거래(일감몰아주기) (Phase 3)
  | "business_opportunity"; // §45의4 특수관계법인으로부터 제공받은 사업기회 (Phase 3)

/** §41의2 초과배당 결과 상세 (DeemedGiftResult.excessDividendDetail) */
/** §41의2 × §43② 소급 1년 합산 내역 */
export interface ExcessDividendAnnualAggregation {
  priorCount: number;
  priorDividendTotal: number;
  combinedDividendAmount: number;
  combinedIncomeTax: number;
  priorCreditedIncomeTax: number;
}

export interface ExcessDividendDetail {
  /** §43② 합산이 있었을 때만 — 이때 `incomeTaxEquivalent`는 이번 회차분이다 */
  annualAggregation?: ExcessDividendAnnualAggregation;
  /** §43② 관련 「확인 필요」 안내 (2020.1.1. 이후 배당) */
  annualAggregationNotice?: string;
  // 초과배당금액 자동산정 내역
  totalDividend: number;        // 법인 전체 배당총액
  proportionalDividend: number; // 특수관계인 비례 배당(지분×총배당)
  excessBeforeRatio: number;    // ①가액 = 실수령 − 비례
  majorShortfall: number;       // 최대주주 과소배당금액
  totalShortfall: number;       // 총과소배당금액
  ratioNumer: number;           // ②비율 분자 = majorShortfall
  ratioDenom: number;           // ②비율 분모 = totalShortfall
  excessDividendAmount: number; // 초과배당금액 = ①×② — **계산 대상 수증자 1인분**
  /**
   * 특수관계인 수증자별 초과배당금액 — 과다수령한 `related_party` 행 전원(배열, Map 금지).
   * 위 excessBeforeRatio·proportionalDividend·excessDividendAmount는 이 중 `targetDoneeId` 1명의 값이다.
   */
  donees?: {
    id: string;
    name: string;
    proportionalDividend: number;
    actualDividend: number;
    excessBeforeRatio: number;
    excessDividendAmount: number;
    isForProfitCorp?: boolean;
  }[];
  /** 계산 대상 수증자 id (수증자가 없으면 undefined) */
  targetDoneeId?: string;

  // 소득세 상당액 산정 내역
  incomeTaxMode: "undetermined" | "separate" | "comprehensive" | "exempt";
  appliedRateTableSet:
    | "4bracket_2016" | "5bracket_2017" | "6bracket_2018" | "7bracket_2021" | "7bracket_2024" | null;
  /** 율표를 적용한 2016.1.1.~3.20. 배당 — 시행규칙 부칙상 확인 필요 */
  rateTableBeforeRuleEffective?: boolean;
  incomeTaxEquivalent: number; // 소득세 상당액 (원)
  comprehensiveMaxDetail?: {   // 종합과세 Max 계산 내역
    taxA: number;              // ⓐ과세표준×세율
    taxB: number;              // ⓑ(과세표준−초과배당)×세율
    taxAminusB: number;        // ⓐ−ⓑ
    taxFloor: number;          // 초과배당금액×14%
    appliedAmount: number;     // Max(ⓐ−ⓑ, 14%)
  };

  // 법적 처리 방식
  taxMethod: "current_deduction_from_base" | "legacy_credit_from_tax";

  // 정산 2-pass (현행 2021~, giftTaxContext 제공 시)
  settlement?: {
    initialGiftTax: number;   // ㉮ 당초 증여세액
    settlementGiftTax: number; // ⑭ 정산 증여세액
    settlementDue: number;    // 정산 납부액 (음수=환급)
    isRefund: boolean;
    /** §47② 10년 합산 내역 — 사전증여를 입력한 경우만 */
    priorAggregation?: {
      priorGiftValue: number;           // 합산한 사전증여가액 (10년 밖·1천만원 미만이면 0)
      initialAggregatedTax: number;     // 당초 합산 산출세액 (§57 할증 포함)
      initialPriorTaxCredit: number;    // 당초 §58 기납부세액공제
      settlementAggregatedTax: number;  // 정산 합산 산출세액
      settlementPriorTaxCredit: number; // 정산 §58 기납부세액공제
    };
  };

  // 구법 산출세액공제 (2016~2020, giftTaxContext 제공 시)
  legacyCredit?: {
    grossGiftTax: number;       // 비교 증여세 = 할증포함 산출세액 − §58 기납부세액공제
    /** §47② 10년 합산 내역 — 사전증여를 입력한 경우만 */
    priorAggregation?: {
      priorGiftValue: number;     // 합산한 사전증여가액 (10년 밖·1천만원 미만이면 0)
      aggregatedTaxBase: number;  // 합산 과세표준
      aggregatedTax: number;      // 합산 산출세액 (§57 할증 포함)
      priorTaxCredit: number;     // §58 기납부세액공제
    };
    legacyCreditAmount: number; // min(소득세상당액, 공제 가능 세액)
    finalTax: number;           // 산출세액 − 공제액
    /** 구 §41의2③ — 증여세액이 소득세 상당액보다 적어 제1항 미적용(과세·§47② 합산 제외) */
    isBelowIncomeTax?: boolean;
    /** 2017.12.31. 이전 — 소득세 상당액이 §56 산출세액 한도에 걸려 공제하지 못한 §57 할증세액 */
    surchargeNotCredited?: number;
    /** 2017.12.31. 이전 과세분의 §57 할증세액 — 「확인 필요」 안내 대상(계산에는 영향 없음) */
    pre2018SurchargeToVerify?: number;
  };

  // §47② 합산배제 안내
  isAggregationExcluded?: boolean;
}

/** §45의3 수증자 1명의 직접/간접 분해 명세 (배열 요소 — Map 금지) */
export interface RcRecipientBreakdown {
  /** 표시명: name.trim() || "지배주주등" (feedback_no_internal_id_in_result) */
  recipientName: string;
  directGain: number;
  indirectGain: number;
  subtotal: number;
  pretaxProfit: number;
  tradeRatioOver: { numer: number; denom: number };
  /** 직접보유비율(차감 전 raw) — UI 대칭 표시 */
  directRatioRaw: { numer: number; denom: number };
  /** §⑱ recipient 간접보유비율 raw — "미작동"과 "차감후 0" 구분 echo */
  indirectRatioRaw: { numer: number; denom: number };
  directOwnershipOver: { numer: number; denom: number };
  indirectOwnershipOver: { numer: number; denom: number };
  additionalExclusion: number;
  totalExclusion: number;
  dividendDeduction: number;
  /**
   * §34의3⑬ — 「간접보유비율이 1천분의 1 미만」이라 증여의제이익 계산에서 제외된 출자관계 수.
   * 0이면 필드 자체가 없다(제외가 일어났을 때만 화면에 사유를 남긴다).
   */
  sec13ExcludedCount?: number;
  /**
   * §34의3⑭ 매출처별 호별 후보(1·2·3·4호) — 어느 호가 채택됐고 어떤 호가 왜 적용되지 않았는지. 표시명만(내부 id 금지).
   * ⑭ 대상(특수관계·⑩ 미해당) 매출처 중 후보가 하나라도 있는 것만 담는다.
   */
  sec14Items?: Sec14Item[];
  /**
   * 출자관계(직접 1 + 간접 경로마다 1)별 계산 명세 — 직접 → 간접(노드 인덱스 순). 위 `pretaxProfit`·`tradeRatioOver`·
   * `additionalExclusion`·`totalExclusion`은 **직접 출자관계 기준**(직접보유 0이면 첫 간접 관계) 값이다. 옛 저장 결과에는 없다.
   */
  relations?: RcRelationRow[];
}

/** Phase B 결과 매트릭스 (Record — NextResponse.json 직렬화 안전, Map 금지) */
export interface MergerMatrix {
  recipients: {
    id: string;
    name: string;
    grossGain: number; // 차감전 이익
    selfGift: number; // 자기증여 차감액
    /** 의제배당 과세분 차감액(「상증법」§4의2③) — 차감이 없으면 없음 */
    deemedDividend?: number;
    netGain: number; // 순 증여이익 = 차감전 − 자기증여 − 의제배당
    applied: boolean; // 과세 — §28④ 기준금액 이상 ∧ 대주주등(§28②) ∧ 납세의무자(영리법인 아님)
    threshold: number;
    /** 기준금액을 넘었는데도 과세되지 않는 사유 — 대주주등 아님(§38①·§28②)·영리법인 수증자(§2 9호·§4의2①·③)·전액 의제배당(§4의2③) */
    excludedReason?: string;
  }[];
  /** 수증자 id → 증여자 id → 안분액 */
  allocation: Record<string, Record<string, number>>;
  totalDeemedGift: number; // Σ applied 수증자 순이익
}

/** 수증자 1명 × 증여자 1명 분할 1행 ((증여자) 카르테시안) — AllocationResult 하위 타입 */
export interface DonationSplit {
  beneficiaryId: string; // 이익 본 자
  donorId: string; // 손해 본 자(증여자)
  value: number; // 이 쌍 증여재산가액(과세분, 특수관계 아니면 0)
  excludedReason?: string; // value 0 사유 (특수관계 부재 등)
  /**
   * 「상증법」§39② 소액주주 1인 의제로 **한 행에 합쳐진** 증여자 id들 (2명 이상일 때만 존재).
   * `donorId`는 그중 대표(입력 순서상 첫 번째)다 — 의제된 「1명」은 특정 실존 주주가 아니므로
   * 표시·키 용도로 실재 id 하나를 대표로 쓰고, 합쳐진 전원은 이 배열이 보존한다.
   *
   * ⚠️ 합계는 **불변**이다 — §29② 각 호 산식에 「증여자 수」가 변수로 들어가지 않고 증여자측
   *    수량은 전부 주식수의 합이라, N명을 1명으로 보아도 그 합이 같다. 이 필드가 바꾸는 것은
   *    §47②(동일인 합산) → §26·§56 누진구간에 걸리는 **증여자 단위**뿐이다.
   */
  imputedSmallShareholderIds?: string[];
}

/** 증자 cap-table 결과 (전부 array/object — Map 금지) */
export interface CapitalIncreaseAllocationResult {
  type: "capital_increase_allocation";
  perShareAfter: number; // ㉯ 실제 증자후 1주당 평가가액
  perBeneficiary: Array<{ beneficiaryId: string; total: number; byDonor: DonationSplit[] }>;
  /** 교재 검증내역 = 주주별 증자전·후 평가·증감 (Σdelta=0) */
  byShareholder: Array<{ id: string; name?: string; preValuation: number; paidIn: number; postValuation: number; delta: number }>;
  reconciliation: { totalGain: number; totalLoss: number; balanced: boolean };
  splits: DonationSplit[];
  /**
   * 「상증령」§29②2호·4호 3억원 금액기준을 **증여자·수증자 쌍별**로 판정했다는 고지(사용자 결정 2026-12-03).
   * 실권처리가 있고 30% 요건이 미달이라 3억 판정이 실제로 결론을 정한 결과에만 붙는다.
   */
  thresholdPerPairNotice?: string;
  /** 적용 법령 기준일 = §29①에 따른 증여일(#37·#94) — `DeemedGiftResult.appliedLawDate`와 같은 의미 */
  appliedLawDate?: string;
  /** 2017.2.7. 전 증여일이면 「현행 산식으로 계산」 고지 */
  eraNotice?: string;
  /**
   * 「상증법」§4의2⑥ 단서 — 증여자 **연대납부의무 면제** 대상 유형임을 나타내는 표지.
   *
   *   §4의2⑥ 「증여자는 … 연대하여 납부할 의무가 있다. **다만, … 제35조부터 제39조까지,
   *           …에 해당하는 경우는 제외한다.**」
   *
   * ⚠️ **계산 결과와 무관한 상수 표지**다 — §39는 열거에 들어 있고 **조건 없이** 배제된다
   *    (단서에서 조건부 괄호가 붙은 것은 제48조뿐). 배제(§4의2①③·④)로 과세분이 0이 되어도
   *    「그 증여에 연대납부의무가 없다」는 사실은 그대로이므로 표지도 그대로 남는다.
   *
   * 🔴 **열거 밖 유형에 세우지 말 것** — §33(신탁이익)·§34(보험금)·§43·§44·§45의2(명의신탁)는
   *    단서 열거에 **없다**. 세우면 화면이 「연대납부의무 없음」이라고 거짓 고지한다.
   */
  donorJointLiabilityExempt?: boolean;
  /**
   * 「상증법」§43① 열거 유형 표지 — 하나의 증여에 둘 이상 동시 적용되면 이익이 가장 많은 하나만 적용.
   * 유형표(`dup-exclusion.ts`)에서만 파생되는 **고지 전용** 상수다. 세액에 접촉하지 않는다(#112).
   */
  dupExclusionApplies?: boolean;
}

/** 멀티 모드 결과 (Map 금지 — plain 배열) */
export interface CapitalDecreaseMultiResult {
  caseType: "low" | "high";
  postPerShareExact: number; // 감자 후 1주당 평가액 정확값(검증표·증여이익 계산용; 표시 금지)
  postPerShareDisplay: number; // Math.round(exact) — UI 표시 전용
  donees: CapitalDecreaseMultiDonee[];
  verification: CapitalDecreaseVerification[];
}

export interface CapitalDecreaseMultiDonee {
  name: string;
  isTaxable: boolean; // 대주주등(§28②) AND 특수관계(relationGroup)
  nonTaxableReason?: string; // "비특수관계" | "대주주 아님" | 고가게이트 미충족
  total: number; // 과세 시 총 증여재산가액 (비과세·기준금액 미달 시 0)
  potentialAmount?: number; // 비과세 수증자 참고 산출액 (게이트 무시 가정치)
  thresholdApplied: number; // 적용 기준금액 (0 또는 300_000_000)
  fromDonors: { donorName: string; amount: number }[]; // 증여자별 분해(floor; 마지막 잔액 흡수)
  /** 고가소각 — 의제배당(소득세법 §17②1호) 과세분으로 total에서 뺀 금액(상증법 §4의2③). 차감이 없으면 없음 */
  deemedDividendExcluded?: number;
  /** 고가소각 과세 수증자인데 1주당 취득가액을 입력하지 않음 — 의제배당 차감 없이 계산(확인 필요) */
  acquisitionPriceMissing?: true;
}

export interface CapitalDecreaseVerification {
  name: string;
  preValue: number; // 감자 전 주식가액 = preShares × sharePrice
  redemptionPaid: number; // 감자대가(소각주주만) = redeemedShares × redemptionPricePerShare
  postValue: number; // 감자 후 주식가액(잔존주주 floor + 마지막 잔액 흡수, 감자주주=0)
  delta: number; // 증감 = postValue + redemptionPaid − preValue
}

/** §45의5② 증여세 한도 계산 (수증자별) */
export interface SpecificCorpLimitCalc {
  computedTax: number; // ㉮ 일반 산출세액
  directGiftTax: number; // ㉠ 직접증여 가정 산출세액(법인세 차감 前)
  directGiftValue: number; // ㉠의 증여가액(공제 전) — 앞 증여를 합산한 신고가 ㉠를 다시 계산한다
  corpTaxShare: number; // ㉡ 법인세 상당액 × 지분율
  limitAmount: number; // ㉯ = max(0, ㉠ − ㉡)
  finalTax: number; // min(㉮, ㉯)
  filingCredit: number; // §69 floor((finalTax + 할증) × filingCreditRate)
  /**
   * §69 신고세액공제율 — 거래일(=증여일) 기준 연도별 단일 소스(`resolveFilingCreditRate`).
   * 종전에는 3%가 엔진 상수 + 결과뷰 라벨 문자열 두 곳에 박혀 있어, 거래일이 2018년이면
   * 이 화면은 3%인데 이관된 증여세 마법사는 5%를 쓰는 어긋남이 났다.
   */
  filingCreditRate: number;
  /**
   * 영 §34의5⑨ ㉠ base 기준 — 거래일 시점 문언(`specific-corp-era.ts`).
   * "net"(~2022-02-14) = 증여의제이익 / "gross"(2022-02-15~) = 거래이익 × 보유비율.
   */
  limitBasis: import("./specific-corp-era").ScLimitBasis;
  selfPayTax: number; // finalTax + 할증 − filingCredit
  /** 이 수증자에게 실제 적용한 §53 증여재산공제액 (행 단위 donorRelation → 한도, 없으면 단일 입력값) */
  giftDeductionApplied: number;
  /** finalTax(한도 후 산출세액)에 더하는 §57 세대생략 할증액. 0이면 비세대생략 */
  generationSkipSurcharge: number;
}

/** §45의5 수증자별 명세 (Map 금지 — plain 배열) */
export interface SpecificCorpDonee {
  name: string;
  relation: import("./gift-deemed-input-types").ScRelation;
  shares: number;
  totalShares: number;
  ownershipRatioPct: number; // 표시용 백분율 = 직접 + 간접 (법 §45의3① 「직접 또는 간접으로 보유하는」)
  directRatioPct: number; // 직접보유분
  indirectRatioPct: number; // 간접출자법인 경유분 (상증령 §34의3② 각 단계 곱)
  /**
   * 직접+간접 **총 주식보유비율**을 약분한 분수 (표시 전용).
   * 🔴 SC-2-g: 결과뷰의 「계산식」 칸이 간접분을 `toFixed(4)%`로 **반올림한 인수**로
   *    적어, 그 식을 그대로 계산해도 옆 칸의 증여재산가액이 나오지 않았다(실측 890원 차).
   *    엔진은 `safeMultiplyThenDivide(corpProfit, numer, denom)`으로 정확분수 계산하므로,
   *    표시도 **같은 분수**를 보이면 등식이 성립한다(직접분이 `shares/totalShares`를 보이는 것과 같은 원칙).
   */
  ratioFrac?: { numer: number; denom: number };
  gain: number; // 증여의제이익 = corpProfit × (직접+간접) — 합산비율로 한 번 곱한다(§45의5엔 §45의3②이 없다)
  isTaxable: boolean;
  nonTaxableReason?:
    | "transaction_not_covered"
    | "not_specific_corp"
    | "corporate_shareholder"
    | "donor_self"
    | "non_related"
    | "below_threshold";
  limitCalc?: SpecificCorpLimitCalc; // 과세 주주만
}

/**
 * §45의5① ⓐ 「특정법인」 해당성 판정 echo — 지배주주등의 주식보유비율이 100분의 30 이상인가.
 *
 * 「주식보유비율」의 정의는 법 §45의3①이 외부화한다 —
 * 「직접 또는 간접으로 보유하는 주식보유비율(이하 이 조, 제45조의4 및 **제45조의5**에서
 * "주식보유비율"이라 한다)」. 앱은 간접보유를 수집하지 않으므로 `directPct`는 **하한**이다.
 */
export interface SpecificCorpEligibility {
  /** 앱이 아는 직접보유분 (single=해당 지배주주등 1인 / roster=지배주주등 행 합계) — 진짜 비율의 하한 */
  directPct: number;
  /** 사용자가 신고한 지배주주등 합계 보유비율(직접+간접). 미신고면 undefined */
  declaredPct?: number;
  /** 판정에 실제로 쓴 비율 = max(directPct, declaredPct) */
  effectivePct: number;
  /** "yes"=충족 · "no"=미충족(차단) · "unknown"=판정 불가(single·미신고) */
  met: "yes" | "no" | "unknown";
}

/** §45의5 다주주 모드 결과 (Map 금지 — plain 배열) */
export interface SpecificCorpMultiResult {
  corpProfit: number; // 특정법인의 이익 (거래이익 − 법인세 안분)
  corpTaxApportioned: number; // 법인세 안분액
  /**
   * 거래이익(영 §34의5④1호) — 표시 전용.
   * 🔴 SC-5-g: 종전 roster 결과는 이 값을 **한 번도 보이지 않았다**(single breakdown에는 「거래이익」 행이 있다).
   *    요약줄은 「이익 = 거래이익 − 안분」이라 적어 두 항만 보였고, `corpProfit`이 0으로
   *    clamp되면 사용자가 역산하는 거래이익이 거짓이 됐다. 세 항을 전부 드러낸다.
   */
  transactionBenefit: number;
  donees: SpecificCorpDonee[];
}

/** 모든 계산기 공통 결과 */
export interface DeemedGiftResult {
  type: DeemedGiftType;
  /** 과세요건·임계 충족 (증여재산가액 > 0) */
  applied: boolean;
  /** 증여재산가액 (원, 정수) */
  deemedGiftValue: number;
  /** 산식 단계 (formula-display-builder) */
  breakdown: CalculationStep[];
  /** 미적용 사유 */
  exclusionReason?: string;
  /** 근거 조문 (GIFT.* 상수) */
  legalBasis: string;
  /**
   * 적용 법령 기준일 = **그 조문이 정한 증여시기**. 저장소의 4개 엔진(양도·취득·종부·증여 본세)이
   * 이미 쓰는 관례를 증여의제에도 맞춘다.
   * ⚠️ 모집단 정정(#37·#94) — 종전 문구 「증여의제 두 조문만 이 축이 없어」는 오기였다. 실제로는
   *    증여의제 유형 **대부분**에 이 축이 없고, 아래가 세팅하는 전부다.
   *
   * - §45의5① 「**거래한 날**을 증여일로 하여」 → `transactionDate`
   * - §45의3③ 「수혜법인의 해당 **사업연도 종료일**을 증여시기로 본다」 → `fiscalYearEndDate`
   * - §39① 「주식대금 납입일 등 **대통령령으로 정하는 날**」 → 「상증령」§29①에 따라 입력된 `giftDate`
   *   (단건·cap-table). 전환주식은 전환한 날(§29①2호) = 전환 leg의 `giftDate`. 법률이 직접 정하는
   *   위 둘과 달리 **위임**이라 결과뷰 라벨이 따로다(`CapitalIncreaseAppliedLawDate`).
   *
   * ⚠️ 이 값이 있다고 해서 **행위시법 분기가 구현됐다는 뜻은 아니다** — 구간별 비율·산식은
   *    아직 현행 고정이다(§45의3 비율 상수 4종 · §45의5② 한도 규정). 결과뷰가 그 사실을 고지한다.
   */
  appliedLawDate?: string;
  /** 임계 판정 근거 echo */
  thresholdEcho?: Record<string, number | boolean>;
  /** §35 — 상증법 §43② 1년 내 동일 거래 합산 «확인 필요» 고지(1건 기준 계산). 차액이 있을 때만. 세액 불변 */
  annualAggregationNotice?: string;
  /** §35③2호 — 2028.1.1. 이후 특수관계인 거래에서 과세제외를 켠 경우의 «확인 필요» 고지. 세액 불변 */
  listedExclusionNotice?: string;
  /**
   * §39①3호 전환주식 — 어느 시점 이익이 「상증령」§29②2호·4호 기준금액(30%·3억)에 걸려 0원이 됐을 때의
   * 「확인 필요」 고지. 집행기준 39-29-10·11은 이익규모 요건을 「해당없음」으로 적지만 엔진은 §29②6호 문언대로
   * 기준금액을 적용한다(사용자 결정 2026-12-09 — 세액 불변, 안내만).
   */
  convertibleGateNotice?: string;
  /** §45 증여추정 배제기준(사무처리규정 §42) 판정 echo */
  fundExclusion?: import("./acquisition-fund-exclusion").FundExclusionJudgment;
  /** §41의3 정산 방향 — taxation(과세)/refund(평가손실 환급)/none(기준미달). 미설정 시 일반 의제 */
  direction?: "taxation" | "refund" | "none";
  /** §41의3④ 단서 환급 대상 차액 = (당초 증여세 과세가액 B − 정산기준일 가액 A) × 주식수 (C 불포함). direction==="refund"만 > 0 */
  refundBase?: number;
  /**
   * 환급세액 **추정**(원) = 당초 납부 증여세 × (B−A) ÷ B. 법령에 계산식이 없고 교재(국세청 2016 주식변동실무해설 p.85)
   * 비례식뿐이다. direction==="refund"이고 당초 증여세(`originalGiftTaxPaid`)가 입력된 때만 있다.
   */
  refundTaxEstimate?: number;
  /** §41의3·§41의5 요건 판정 (S1 — 기간·시장·연혁·정산기준일). 판정 날짜가 없으면 undefined */
  listingGainJudgment?: import("./listing-gain-judge").ListingGainJudgment;
  /** 증여세 합산배제 대상 여부 (§47① — §40①2·3호=true / §40①1호=false). 증여세 연계 echo */
  aggregationExcluded?: boolean;
  /**
   * §55① 합산배제 과세표준 호분기 (aggregationExcluded===true만 유효, undefined→3호 일반).
   *   "nominee_trust" → §55①1호 명의신탁(§45의2, 3천만 공제 없음)
   *   "deemed_profit" → §55①2호 일감몰아주기·사업기회(§45의3·§45의4, 3천만 공제 없음)
   *   undefined       → §55①3호(§41의3·§41의5·§40①2·3호·§42의3·§45, 3천만 공제)
   */
  aggExclClass?: "nominee_trust" | "deemed_profit";
  /** 증여자 연대납부의무 면제 여부 (§4의2⑥ — §40 등 명시 유형 true). 증여세 연계 echo */
  donorJointLiabilityExempt?: boolean;
  /**
   * 「상증법」§43① 열거 유형 표지 — 하나의 증여에 둘 이상 동시 적용되면 이익이 가장 많은 하나만 적용.
   * 유형표(`dup-exclusion.ts`)에서만 파생되는 **고지 전용** 상수다. 세액에 접촉하지 않는다(#112).
   */
  dupExclusionApplies?: boolean;
  /**
   * §39의3 현물출자 — caseType echo (echo-field-pattern, 산식 불변).
   * 결과뷰·prefill은 gross 대소비교 휴리스틱 대신 이 명시값으로 저가/고가 판정
   * (고가 roster有도 gross(base) ≥ Σper-donee 성립 → gross 비교 시 고가가 저가로 오판).
   */
  caseType?: "low" | "high";
  /**
   * §39의3 gross (법문 §29의3①1, 안분 전 총액) echo. 저가·고가 모두 항상 산출.
   * 저가 roster無: grossDeemedGiftValue === deemedGiftValue.
   * 저가 roster有: grossDeemedGiftValue > deemedGiftValue (자기지분 미제외분 포함) → 결과뷰 amber 경고.
   */
  grossDeemedGiftValue?: number;
  /**
   * §39의3 당사자별 안분 명세 — **배열**(Map 금지, feedback_engine_result_map_json_loss).
   * 저가 roster有=증여자별(자기지분 제외) / 고가 roster有=수증자별 per-donee / roster無=undefined.
   */
  contributionBreakdown?: {
    /** 표시명: name.trim() || "주주" (feedback_no_internal_id_in_result) */
    party: string;
    preShares: number;
    /** 비율 표시 문자열 (예: "55,000/100,000") */
    ratioLabel: string;
    value: number;
    /** 관계 — 증여세 본세 prefill 시 donorRelation 매핑용 (GiftDonorRelation 그대로 전달) */
    relation?: GiftDonorRelation;
    /** value가 0인 사유 — 고가 명부의 영리법인 수증자(§2 9호·§4의2①·③). 기준금액 미달은 붙지 않는다 */
    excludedReason?: string;
  }[];
  /**
   * §37 다기간(G2/G3)·§41의4② 다년 — window별 별개 증여 산출. plain 배열(Map 금지).
   * ⚠️ 합산 금지: deemedGiftValue는 첫 window(현재 증여)만 — 나머지는 미래 별건.
   */
  periodBreakdown?: {
    index: number;
    giftDate: string; // window 증여일
    baseValue: number; // free_use 부동산가액 / collateral·free_loan 대출금
    benefit: number; // free_use 5년 현가합 / collateral·free_loan 대출이익(일수안분 후)
    applied: boolean; // 기준금액(1억/1천만) 충족
    dayCount?: number; // §41의4② 해당 window 실제 일수(마지막 해 안분 표시용). §37=undefined
  }[];
  /** §41의2 초과배당 전용 상세 (excessDividendDetail — plain 객체, Map 금지) */
  excessDividendDetail?: ExcessDividendDetail;
  /** §79②1호 경정청구(G1) — plain 객체(Map 금지) */
  rectification?: {
    giftTaxCalculated: number; // echo
    expiryDate: string; // giftDate + 5년/1년
    remainingMonths: number; // max(0, 역산 월수; 1개월 미만 일수→1)
    totalMonths: number; // 60(free_use) / 12(collateral)
    refundableTax: number; // floor(산출세액 × remainingMonths/totalMonths) — "경정청구 가능 세액"
    steps: CalculationStep[];
  };
  /**
   * 신탁이익(§33) 전용 — 원본권·수익권 별개 증여시기(§33①1·2호) 분리 산출.
   * deemedGiftValue=합계(하위호환). 표시·prefill은 subGifts 사용.
   */
  subGifts?: {
    right: "principal" | "income";
    giftDate?: Date;
    value: number;
    lawRef: string;
  }[];
  /** 감자 §39의2 멀티(불균등 감자 N:N) 모드 결과 — plain 배열(Map 금지) */
  capitalDecreaseMulti?: CapitalDecreaseMultiResult;
  /** 합병(§38) 주주 매트릭스 — Phase B(다수 대주주·동일인 자기증여). deemedGiftValue=Σ applied netGain */
  mergerMatrix?: MergerMatrix;
  // ── §45의3 일감몰아주기 (Phase 3) — base optional 필드 (extends 금지, 기존 패턴) ──
  /** §45의3 수증자별 명세 — 배열(Map 금지, feedback_engine_result_map_json_loss) */
  recipientBreakdown?: RcRecipientBreakdown[];
  /** §45의3 판정된 지배주주 이름 */
  rulingShareholder?: string;
  /** §45의3 특수관계법인거래비율 분수 */
  tradeRatio?: { numer: number; denom: number };
  /** §45의3 특수관계매출 합계(원) */
  relatedSales?: number;
  /** §45의3 수혜법인 단위 공통 과세제외매출(원) */
  taxableExcludedSales?: number;
  /** §45의3 과세매출비율 적용 전 세후영업이익(원) */
  baseAfterTaxProfit?: number;
  /** §45의3 거래비율 분자(특수관계매출 − 과세제외) */
  tradeRatioNumer?: number;
  /** §45의3 거래비율 분모(총매출 − 과세제외) */
  tradeRatioDenom?: number;
  /** §45의3 과세요건 충족 여부 */
  taxRequirementMet?: boolean;
  /**
   * §45의3①1호 — 충족된 과세요건 **갈래**의 조문 표시(미충족이면 undefined).
   * 중소·중견은 가목 하나뿐이고, 일반기업은 나목1)(=가목 사유)·나목2)(3분의 2 + 1천억)의 택일이다.
   */
  taxRequirementClause?: string;
  /** §45의3 정상거래비율 분수 */
  normalTradeRatio?: { numer: number; denom: number };
  /** §45의3 한계보유비율 분수 */
  marginalOwnershipRatio?: { numer: number; denom: number };
  /**
   * §34의3⑭ 2호·4호 미구현 고지 — 그 두 호가 「더 큰 금액」이 될 여지가 있을 때만 붙는다.
   * 미구현 방향이 **과대과세**라 침묵하면 「법 근거 없이 불리 적용」이 된다.
   */
  sec14ScopeNotice?: string;
  /** §34의3⑭ 2호·4호를 **입력했으나 요건 확인(사실 선언)이 끝나지 않아** 적용하지 않은 매출처 고지 — 「모름」은 혜택 불성립 */
  sec14UnconfirmedNotice?: string;
  /** §34의3⑭ 2호·4호를 입력했으나 판정상 적용하지 못한 사유(선언 미확인 제외) — 표시명만 */
  sec14GroupNotApplied?: Sec14NotApplied[];
  /** @deprecated 출자관계별 적용(책자 근거)으로 전환돼 새 결과에는 생기지 않는다 — 옛 저장 결과 렌더용. 대체: `sec14Clause24Notice` */
  sec14ScopeInterpretationNotice?: string;
  /** ⑭2호·4호가 하나라도 적용됐을 때: 경유 출자관계에만 적용했다는 안내 + 정면 사례·해석례 «확인 필요» (계획서 §3.7) */
  sec14Clause24Notice?: string;
  /** ⑩3호 잔여에 ⑭1·2·4호를 적용했을 때 — 재산세제과-228은 ⑭3호만 명시(확인 필요, 계획서 V-2) */
  sec14RemainderNotice?: string;
  relatedCorpForm?: RcFormEcho; // 별지 제10호의3서식 재현용 입력 echo — applied·수증자 ≥ 1일 때만(옛 저장 결과에는 없다)
  /** 수혜법인이 외국법인·외국인투자기업이라는 선언으로 §45의3 대상에서 제외됨 — `eraBlocked`와 별개 */
  beneficiaryExcluded?: boolean;
  /** §34의3⑱ 간접출자법인 분류(1호·2호·3호) — 어느 법인이 간접보유비율에 반영됐는지. 노드가 있을 때만 */
  sec18Classification?: Sec18ClassificationItem[];
  /**
   * @deprecated 다층 소유 그래프 도입으로 ⑱ 2호·3호를 판정하므로 **새 결과에는 생기지 않는다**.
   * 옛 저장 결과(IndexedDB)를 화면에 그대로 보이기 위해 필드만 남긴다. 대체: `sec18Classification`.
   */
  sec18ScopeNotice?: string;

  /**
   * §45의3 행위시법 — 사업연도 종료일이 개정 경계에 걸쳐 **부칙 적용례 확인이 필요한** 경우의 고지.
   * 여지가 있을 때만 채워진다(상시 고지는 노이즈가 되어 곧 무시된다).
   */
  eraNotice?: string;

  /** 행위시법 차단(구법 구간)임을 결과뷰에 명시한다 — 과세요건 판정과 구별된다. */
  eraBlocked?: boolean;
  // ── §45의5 특정법인 멀티 · §43²합산 · §45의2 · §42의3 (origin/master) ──
  /** §45의5 특정법인 다주주(roster) 모드 — 주주별 증여가액 + §45의5② 한도 (Map 금지) */
  specificCorpMulti?: SpecificCorpMultiResult;
  /**
   * §45의5② 한도 — **single(지분율 직접) 모드**의 수증자 1인분.
   * roster는 수증자별로 `specificCorpMulti.donees[].limitCalc`에 담긴다. 조문은 입력 모드를
   * 구분하지 않으므로(§45의5②·영 §34의5⑨) 두 경로가 같은 leaf를 쓴다 — parity anchor가 고정한다.
   */
  specificCorpLimit?: SpecificCorpLimitCalc;
  /** §45의5① ⓐ 특정법인 해당성 판정 echo (승수 ⓑ와 다른 축 — specific-corp.ts JSDoc 참조) */
  specificCorpEligibility?: SpecificCorpEligibility;
  /** §45의5① 각 호 거래유형·상대방·현저성 판정 echo (영 §34의5②④⑥⑦) */
  specificCorpTransaction?: import("./specific-corp").ScTransactionGate;
  /**
   * §43² 1년 이내 동일거래(§41의4) 합산 — 건별 echo. plain 배열(Map 금지, feedback_engine_result_map_json_loss).
   * deemedGiftValue=합산 총액. 증여시기=isThresholdCrossing 건의 loanDate.
   */
  aggregationBreakdown?: {
    label: string; // ㉮·㉯·㉰ 또는 "건 N"
    loanDate: string; // 거래일(=증여일 echo)
    loanAmount: number;
    rawBenefit: number; // 적정이자−실제이자 (임계판정 전, max(0,))
    eligible: boolean; // §41의4③ 게이트 통과
    cumulativeBenefit: number; // 누계 rawBenefit
    isThresholdCrossing: boolean; // 누계 1천만 첫 도달(=증여시기)
  }[];
  /**
   * §45의2 명의신탁 유상증자(per_share 모드) echo — plain 객체(Map 금지, feedback_engine_result_map_json_loss).
   * total 모드는 undefined. 결과뷰가 산식(1주당평가×신주수)·평가원칙 비교(인수가·권리락·증자전) 표시에 사용.
   */
  nomineeCapitalIncrease?: {
    perSharePrice: number;
    nomineeShares: number;
    subscriptionPrice?: number;
    theoreticalExRightsPrice?: number;
    preIncreasePerShare?: number;
    /** 납세의무자·10년 합산 안내 — 증여의제일에 따라 갈린다(2019.1.1.) */
    liabilityText: string;
  };
  /**
   * §42의3 재산취득 후 가치증가 — 적용요건 echo (산식 불변, feedback_engine_result_map_json_loss: plain 값만).
   * 입력에 사유·날짜가 하나도 없으면 undefined(기존 동작 바이트 동일).
   */
  valueIncreaseDetail?: {
    acquisitionCauseLabel?: string; // 취득사유 라벨 (cause 입력 시)
    reasonLabel?: string; // 가치증가사유 라벨 (reason 입력 시)
    withinFiveYears?: boolean; // acqDate·eventDate 둘 다 입력 시만; undefined=미입력. false면 §42의3③이 아닌 한 과세 제외
    isFraudulent?: boolean; // §42의3③ 해당 — 기간 제한 없음·비특수관계인에도 적용
    holdingYears?: number; // 취득~사유발생 연수 echo
    isExchangeListingNotice?: boolean; // reason==="similar" → 결과뷰 §41의3 경계 amber
  };
  /** §45의4 사업기회 — 당초 증여의제이익 산식 echo(`business-opportunity.ts`) */
  businessOpportunityDetail?: {
    profitMode: "division" | "sales_ratio";
    /** 제공받은 사업기회로 발생한 개시사업연도 수혜법인 이익 */
    profit: number;
    /** 이익 × 수증자 주식보유비율 */
    shareProfit: number;
    /** 산출세액 − 공제·감면 */
    corpTaxNet: number;
    /** 법인세 납부세액 중 상당액(영 §34의4④) */
    corpTaxEquivalent: number;
    /** 이익이 각 사업연도 소득금액 이상이라 비율을 1로 본 경우 */
    corpTaxRatioCapped: boolean;
    fiscalYearMonths: number;
    /** 배당소득 공제 전 증여의제이익 */
    preDividendValue: number;
    /** 영 §34의4⑤ 배당소득 공제액(공제 전 금액 한도 — 공제 후 음수면 0) */
    dividendDeduction: number;
    /** 「증여의제이익 ÷ (배당가능이익 × 주식보유비율)」을 1로 본 경우 — 공제액 = 배당소득(국세청 신고안내 사례, «확인 필요» 고지) */
    dividendRatioCapped: boolean;
    /** 수증자 비율 < 지배주주등 합계 — 지배주주등이 여럿이다(법인세 상당액 차감 «확인 필요» 고지) */
    multipleMembers: boolean;
    /** 정산(법 §45의4③·영 §34의4⑥) — 정산 입력이 있을 때만 */
    settlement?: BusinessOpportunitySettlementDetail;
    /** 별지 제10호의4서식(본표·부표3) 표시용 입력 echo — 계산에 쓰지 않는다 */
    form?: BusinessOpportunityFormEcho;
  };
}

/** 별지 제10호의4서식 부표3 연차 행 — 나(⑧~⑫)·나-1(⑮⑯)·다(⑰~⑳) */
export interface BusinessOpportunityFormYear {
  fiscalYearEndDate: string;
  /** sales_ratio: ⑧ 세무조정 후 전체 영업이익 · ⑨ 부문 매출액 · ⑩ 전체 매출액 */
  totalOperatingProfit?: number;
  divisionSales?: number;
  totalSales?: number;
  /** 손익 명세 입력 echo — 부표4 · 부표3 ⑥⑦(나)·⑬⑭(나-1) */
  statement?: BoProfitStatement;
  /** ⑪ 또는 ⑮ 수혜법인 이익 */
  profit: number;
  /** ⑫ 또는 ⑯ 각 사업연도 소득금액 */
  corpIncome: number;
  /** ⑰ 산출세액 · ⑱ 공제·감면세액 · ⑲ 차감후세액 · ⑳ 법인세 납부세액 중 상당액 */
  corpTaxComputed: number;
  corpTaxCredits: number;
  corpTaxNet: number;
  corpTaxEquivalent: number;
}

/** 주주 명부 echo의 비율 — 약분 분수 */
export type BoRosterFrac = { numer: number; denom: number };

/** 별지 제10호의4서식 부표1·2 표시용 — 주주 명부에서 계산한 값(`analyzeBoRoster`) */
export interface BoRosterEcho {
  /** ㉠ 최대주주등 — 수혜법인 직접 주주 전원(입력 순서) */
  holders: { id: string; name: string; isCorporate: boolean; relation: "self" | "relative" | "other"; direct: BoRosterFrac; isMax: boolean }[];
  /** 다. 지배주주등(개인) — 직접 · 간접(모든 출자관계 합) · 합계 */
  persons: { id: string; name: string; relation: "self" | "relative" | "other"; direct: BoRosterFrac; indirect: BoRosterFrac; total: BoRosterFrac }[];
  /** 부표2 — 개인 → 법인 사슬 → 수혜법인 출자관계 1개씩(법인 사슬은 개인 쪽이 먼저) */
  paths: {
    personId: string;
    personName: string;
    /** 개인이 직접 보유한 법인 → … → 수혜법인에 출자한 법인 */
    chain: { id: string; name: string; stakeInNext: BoRosterFrac }[];
    /** 개인의 첫 법인 지분율 */
    personStake: BoRosterFrac;
    /** 간접보유비율 = 각 단계 직접보유비율의 곱 (영 §34의3②) */
    ratio: BoRosterFrac;
  }[];
  /** 지배주주 — 입력한 「본인」 */
  controllerId: string;
  /** 영 §34의3① 로 판정한 지배주주(판정 불가면 없음) — 입력과 다르면 `controllerNotice` */
  statuteControllerId?: string;
  controllerNotice?: string;
  /** 지배주주등 합계 · 수증자 */
  group: BoRosterFrac;
  doneeId: string;
}

/** 별지 제10호의4서식 표시용 입력 echo — 개시사업연도(정산이면 정산사업연도까지) */
export interface BusinessOpportunityFormEcho {
  /** 부표1·2 — 주주 명부로 비율을 계산한 경우 */
  roster?: BoRosterEcho;
  /** ⑰ 증여일 = 개시사업연도 종료일 */
  fiscalYearEndDate: string;
  /** 본표 ⑳ · 부표3 ㉕·㉙ 수증자 주식보유비율(직·간접 합계) */
  doneeRatio: { numer: number; denom: number };
  /** 그중 간접보유비율 — 있으면 본표 ⑳·㉒를 직접·간접 두 행으로 적는다(입력 echo) */
  doneeIndirectRatio?: { numer: number; denom: number };
  /** 부표3 라 ㉓ 배당소득(정산이면 영 ⑥ 합계) · ㉔ 배당가능이익(정산이면 사업연도별 합계) */
  dividendIncome: number;
  distributableProfit: number;
  years: BusinessOpportunityFormYear[];
}

export interface BusinessOpportunitySettlementDetail {
  /** 정산사업연도 — 사업기회제공일 이후 2년이 지난 날(민법 §157 초일 불산입)과 그날이 속하는 사업연도 종료일 */
  twoYearsPassedDate: string;
  settlementYearEnd: string;
  /** 사업연도별 이익·법인세 상당액(개시사업연도부터) */
  years: BusinessOpportunityFormYear[];
  profitTotal: number;
  /** 이익 합계 × 수증자 주식보유비율 */
  shareProfitTotal: number;
  corpTaxEquivalentTotal: number;
  /** 배당 공제 전 정산증여의제이익 */
  preDividendValue: number;
  /** 영 §34의4⑥ 배당소득 공제 */
  dividendDeduction: number;
  /** 영 ⑥ 비율을 1로 본 경우 — 공제액 = 배당소득 합계(«확인 필요» 고지) */
  dividendRatioCapped: boolean;
  /** 정산증여의제이익 */
  settlementValue: number;
  /** 동시적용연도 §45의3 이익(입력 시) · 세액 계산 기준 금액 = 둘 중 큰 금액(재산세제과-882) */
  concurrent45_3Profit?: number;
  appliedValue: number;
  initialDeemedValue: number;
  /** 별지 제10호의4서식 ㉗ 개시사업연도 산출세액 — 당초 증여의제이익(입력)에 §56 세율(과세최저한 미만이면 0) */
  initialComputedTax: number;
  /** 정산 증여세 산출세액(§55①2호 과세표준 · §56 세율) */
  computedTax: number;
  /** §69② 신고세액공제(증여시기=개시사업연도 종료일의 공제율) */
  filingCredit: number;
  filingCreditRate: number;
  /** 정산 신고기한(법 ⑤) 기준 공제율이 다르면 그 율 — «확인 필요» 고지 */
  filingCreditRateAtDeadline?: number;
  settlementDeadline: string;
  /** 정산증여의제이익에 대한 증여세액 */
  settlementTax: number;
  initialTaxPaid: number;
  /** 추가 납부할 세액(법 ③ 본문) */
  additionalTax: number;
  /** 환급받을 세액(법 ③ 단서 — 정산이익이 당초보다 적을 때만, 납부세액 한도) */
  refundTax: number;
}

/** 라우터 반환 — 단건 결과 또는 cap-table 배분 결과 (type 판별) */
export type DeemedGiftAnyResult = DeemedGiftResult | CapitalIncreaseAllocationResult;
