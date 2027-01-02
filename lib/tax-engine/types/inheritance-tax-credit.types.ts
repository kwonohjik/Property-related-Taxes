/**
 * 상속세·증여세 세액공제 타입 (상증법 §28·§29·§30·§69 + 조특법 §30의5·§30의6)
 *
 * 800줄 정책으로 inheritance-gift.types.ts에서 분리 (2026-05-21).
 * barrel: inheritance-gift.types.ts에서 re-export.
 */

import type { CalculationStep, PriorGift } from "./inheritance-gift.types";

/**
 * §30 재상속분 재산 1건 (재산별 구분 계산 입력 — 집행기준 30-22-1 ②).
 */
export interface ShortTermReinheritAsset {
  /** 표시·결과 echo용 명칭 (비상장주식·토지1 등). 미입력 시 "재상속재산 N". */
  name?: string;
  /**
   * 재상속분의 재산가액 = 1차(전의) 상속 당시 가액 (§30③, 2002.12.18 개정). §30②1호 분자.
   * 2차 평가액 아님.
   */
  priorValue: number;
}

/** 재산별 단기재상속 공제 1행 (결과 표 echo) */
export interface ShortTermReinheritPerAsset {
  name: string;
  /** 재상속분 재산가액(1차 당시) */
  priorValue: number;
  /** floor(전의 산출세액 × priorValue / 전의 상속재산가액) */
  base: number;
  /** floor(base × 공제율) */
  credit: number;
}

/**
 * 두 번째부터의 1차 상속 한 건 — 서로 다른 상속에서 받은 재산이 각각 다시 상속될 때(상증령 §22 재산별 구분 ·
 * 사전-2025-법규재산-0416). 첫 번째는 `shortTermReinherit*` 평면 필드다.
 */
export interface ShortTermReinheritPrior {
  priorDeathDate?: string;
  /** 전의 상속세 산출세액 */
  taxPaid?: number;
  /** 전의 상속재산가액 — 비우면 그 상속은 전부 재상속 */
  priorEstateValue?: number;
  /** 전의 상속세 상당액 (구 §30③ · 2003~2019 개시분) */
  priorTaxEquivalent?: number;
  /** 전의 상속세 과세가액 — 결과 산식을 §30②1호 두 단계로 보일 때만 쓴다(약분되므로 공제액에는 영향 없음) */
  priorTaxableValue?: number;
  assets?: ShortTermReinheritAsset[];
}

/** 결과 echo — 1차 상속 한 건의 계산 */
export interface ShortTermReinheritPriorDetail {
  priorDeathDate?: string;
  band: number;
  creditRate: number;
  priorComputedTax: number;
  priorEstateValue: number;
  priorTaxableValue?: number;
  perAsset: ShortTermReinheritPerAsset[];
  pre2020Deduction?: { grossValue: number; priorTaxEquivalent: number; netValue: number };
  creditAmount: number;
}

/** 상속세 세액공제 입력 */
export interface InheritanceTaxCreditInput {
  /** 단기재상속 — 두 번째부터의 1차 상속 */
  shortTermReinheritExtraPriors?: ShortTermReinheritPrior[];
  /** 증여세액공제 (§28) — 사전증여별 납부세액 (PriorGift에서 자동 계산) */
  priorGifts?: PriorGift[];
  /** 외국납부세액 (§29) — 외국 법령에 따라 부과된 상속세액 (한도 비교 대상 ②) */
  foreignTaxPaid?: number;
  /**
   * 국외 상속재산 과세표준 (§29 / 상증령 §21① 한도식 분자 ①).
   * 외국에서 상속세가 부과된 상속재산의 과세표준.
   * 미입력/0 → 한도 0 → 공제 0 (한도 조건 미충족, 자동 안분 아님).
   * 분모(전체 과세표준)는 엔진이 taxBase로 자동 주입.
   */
  foreignInheritanceTaxBase?: number;
  /**
   * 단기재상속 — 1차(전의) 상속개시일 ISO(YYYY-MM-DD). [신규]
   * 2차 = InheritanceTaxInput.deathDate. 두 날짜로 공제율 구간을 자동 도출
   * (deriveShortTermReinheritBand — 올림 banding). 미입력 시 legacy shortTermReinheritYears fallback.
   */
  shortTermReinheritPriorDeathDate?: string;
  /**
   * 단기재상속 — 재상속분 재산 배열 (재산별 구분 — 집행기준 30-22-1 ②). [신규]
   * 1건+ 입력 시 재산별 floor 계산·합산. 미입력 시 legacy lump(shortTermReinheritAssetValue) fallback.
   */
  shortTermReinheritAssets?: ShortTermReinheritAsset[];
  /**
   * 단기재상속 — 전의 상속세 **산출세액** (§30②1호 계수, 1차 상속 **전체**).
   * 필드명은 "TaxPaid"이나 의미는 산출세액(결정·납부세액·특정 상속인 몫 아님).
   */
  shortTermReinheritTaxPaid?: number;
  /**
   * 단기재상속 — 전의 상속재산가액 = 1차 **총상속재산(채무공제 전)** + 1차에 가산한 상속인·수유자의 사전증여재산(§30① 괄호) (§30②1호 분모).
   * 과세가액 아님. 미입력/0 시 전부재상속(분수=1) fallback.
   */
  shortTermReinheritPriorEstateValue?: number;
  /**
   * 단기재상속 — 전의 상속세 상당액 (구 §30③). 2차 상속개시일(deathDate)이
   * 2003.1.1.~2019.12.31.일 때만 쓴다: 재상속분 재산가액 합계에서 뺀다.
   * 그 시기에 §30을 적용하면 필수(0 허용) — validate가 요구.
   */
  shortTermReinheritPriorTaxEquivalent?: number;
  /** 단기재상속 — 전의 상속세 과세가액. 결과 산식 표시용(선택) — §30②1호에서 약분된다 */
  shortTermReinheritPriorTaxableValue?: number;
  /**
   * @deprecated shortTermReinheritPriorDeathDate + deathDate 자동 banding 권장.
   * priorDeathDate 부재 시 수동 band(공제율 구간 정수) fallback.
   */
  shortTermReinheritYears?: number;
  /**
   * @deprecated shortTermReinheritAssets 권장. 단일 분자(전부재상속 lump fallback).
   * 법령근거: 상증법 §30②1호 (대수적 약분 후 분자).
   */
  shortTermReinheritAssetValue?: number;
  /** 법정신고기한 내 신고 여부 (§69 3% 공제) */
  isFiledOnTime: boolean;
  /**
   * 신고기한 내 신고한 과세표준 (§69 · 상증령 §65의2) — 정기신고 + 과소신고(filingPenalty.isUnderReported)일 때만 읽고 그때는 필수(⑧·⑫).
   * 평가 차이·공제 누락으로 많이 신고한 금액은 뺀 금액이고, 수정신고한 금액은 넣지 않는다.
   */
  reportedTaxBase?: number;
}

/** §69 신고분 산식 echo — 과소신고일 때만 (credits/inheritance-filing-credit.ts · credits/gift-filing-credit.ts) */
export interface FilingCreditReportedDetail {
  /** 신고기한 내 신고한 과세표준 */
  reportedTaxBase: number;
  /** 결정 과세표준 */
  taxBase: number;
  /** 결정 산출세액(할증 포함 — 증여세는 앞 증여 할증을 빼기 전) × 신고한 과세표준 ÷ 결정 과세표준 */
  reportedComputedTax: number;
  /** 증여세 — 산출세액 ⑦ + 앞 증여 할증을 빼기 전 할증 ⑧ (할증이 있을 때만) */
  wholeComputedTax?: number;
  /** 증여세 — 신고분에서 뺀 앞 증여 할증 (할증이 있을 때만) */
  priorSurchargeCredit?: number;
  /** 신고분에서 뺀 증여세액공제 (§28) · 증여세는 기납부세액공제 (§58) */
  giftTaxCredit: number;
  /** 신고분에서 뺀 조특법 특례 증여세 공제 */
  specialTreatmentCredit: number;
  /** 신고분에서 뺀 영리법인 공제·면제 */
  corporateExemption: number;
  /** 신고분 기준 — 이 금액 × 율 = 신고세액공제 */
  base: number;
  /** 결정 전체 기준(filingCreditBase)을 넘어 그 금액으로 줄였을 때, 줄이기 전 금액 */
  uncappedBase?: number;
}

/** 증여세 세액공제 입력 */
export interface GiftTaxCreditInput {
  /** 외국납부세액 (§59) */
  foreignTaxPaid?: number;
  /**
   * 국외 증여재산 과세표준 (상증령 §48→§21① 점유비 한도 분자, H-32).
   * 해당 외국의 법령에 따른 증여세 과세표준(§21① 괄호) — 국내 §53·§54를 뺀 값이 아니다(엔진도 다시 빼지 않는다).
   * §59 공제 한도 = 증여세산출세액 × (foreignGiftTaxBase ÷ 증여세 과세표준).
   * 미입력(undefined) → 한도 미적용(산출세액 전액 한도, 하위호환). foreignTaxPaid>0 시 validate가 요구.
   */
  foreignGiftTaxBase?: number;
  /** 법정신고기한 내 신고 여부 (§69 3% 공제) */
  isFiledOnTime: boolean;
  /**
   * 신고기한 내 신고한 과세표준 (§69② · 상증령 §65의2) — 정기신고 + 과소신고(filingPenalty.isUnderReported)면 필수(⑧·⑩). 신고세액공제가 없는 특례분만의 신고는 묻지 않는다.
   * 많이 신고한 금액과 조특법 특례로 신청한 금액은 뺀다.
   */
  reportedTaxBase?: number;
  /** 신고서에서 뺀 기납부세액 — 앞 증여 가운데 일부만 신고서에 합산했을 때만 필수(⑧·⑩) */
  reportedPriorTaxCredit?: number;
  /** 조특법 과세특례 선택 (창업자금 §30의5 / 가업승계 §30의6) */
  specialTreatment?: "startup" | "family_business";
  /** 창업자금: 창업법인 설립 후 2년 이내 투자 완료 여부 */
  startupInvestmentCompleted?: boolean;
  /**
   * 창업자금 과세가액 한도 기준 — 10인 이상 신규 고용 여부 (§30의5①, D2)
   * true → 과세가액 한도 100억, false/undefined → 50억
   */
  startupNewHiresAtLeast10?: boolean;
  /**
   * 가업승계 특례 전용 — 가업 영위기간 (연수).
   * 한도 산정: 10년 이상 300억, 20년 이상 400억, 30년 이상 600억 (§30의6①)
   * 미입력 시 10년으로 간주 (300억 한도). 2027.7.1. 이후 증여분은 20년 이상·연수 × 20억(50년 이상 1,000억), 빈칸은 특례 없음.
   */
  familyBusinessYears?: number;
  /**
   * 특례 연령 요건(§30의5①·§30의6①) — 증여일 현재 수증자 만 나이(정수). 특례 선택 시에만 의미.
   * 증여자 나이와 함께 미입력이면 요건을 확인할 수 없어 특례 불성립(일반 증여세 폴백 + 확인 필요 경고).
   */
  specialTreatmentDoneeAge?: number;
  /** 특례 연령 요건 — 증여일 현재 증여자(부모) 만 나이(정수) */
  specialTreatmentDonorAge?: number;
  /** 2006.1.1.~2007.12.31. 창업자금 — 수증자가 「혼인한 거주자」인가(30세 미만이어도 충족). 그 밖 구간은 읽지 않는다 */
  specialTreatmentDoneeMarried?: boolean;
}

/** 세액공제 계산 결과 (상속·증여 공통 구조) */
export interface TaxCreditResult {
  giftTaxCredit: number;        // §28
  foreignTaxCredit: number;     // §29 or §59
  shortTermReinheritCredit: number; // §30 (상속만)
  filingCredit: number;         // §69
  specialTreatmentCredit: number;   // 조특법 §30의5·§30의6
  /**
   * 조특법 특례 증여세(공제 대상분) 중 남은 산출세액(taxCreditCap)보다 많아 공제하지 않은 금액 —
   * §30의5⑩ 후단(2022.12.31.까지 개시분 ⑨ 후단) 「환급하지 아니한다」. 상속 전용 · 0이면 생략.
   */
  specialTreatmentNonRefundable?: number;
  /**
   * 특례 증여세 공제의 상한 = max(0, 산출세액(세대생략 할증 제외) − 증여세액공제 − 영리법인 사전증여분 §28 공제). 상속 전용.
   * §29·§30은 여기서 영리법인 면제분(`creditLimitCorporateExemption`)을 더 뺀다.
   * 없으면 2026-12-28 전에 저장된 이력이다(그때는 할증을 더하고 영리법인분을 빼지 않은 잔액까지 공제했다).
   */
  taxCreditCap?: number;
  /** §29·§30 중 위 상한(§30은 §30③ 한도) 때문에 공제하지 않은 금액 합 — 상속인별 배부용. 상속 전용 · 0이면 생략 */
  creditCutByCap?: number;
  /**
   * 영리법인 면제분(유증 면제·사전증여분 공제 초과액)을 §29·§30 한도에서 빼서 공제가 줄었을 때 그 면제분 (Q-8).
   * 사전증여분 §28 공제는 넣지 않는다. 상속 전용 · 줄지 않았으면 생략.
   */
  creditLimitCorporateExemption?: number;
  /** 구 상증법 §41의2② 초과배당 소득세 상당액 공제 (증여세 · 2020.12.31. 이전 배당) */
  excessDividendIncomeTaxCredit?: number;
  /** 위 공제를 하지 않았거나 과세 대상이 아닌 사유 */
  excessDividendWarning?: string;
  totalCredit: number;
  breakdown: CalculationStep[];
  appliedLaws: string[];
  /**
   * §69 산식 노출용 — 신고세액공제 기준세액.
   * = totalComputedTaxWithSurcharge − giftTaxCredit − foreignTaxCredit − specialTreatmentCredit
   * (= 엔진 `remainingTax`, inheritance-gift-tax-credit.ts:378·399).
   * 법정기한 외 신고 시에도 echo는 유지 (filingCredit만 0).
   * 상속세 호출(calcInheritanceTaxCredits)에는 현재 echo 미적용 → undefined 가능.
   */
  filingCreditBase?: number;
  /**
   * 상증법 §69①1호 — 신고세액공제 기준에서 뺀 §74 징수유예액 (상속세, > 0일 때만). 산식 표시용 echo.
   * 이 차감 전에 저장된 옛 이력에는 없다 — 표시 측은 이 값이 있을 때만 「− 징수유예」 항을 그린다.
   */
  filingCreditCulturalDeferral?: number;
  /** 과소신고 — 신고분 기준 산식. 있으면 신고세액공제 = 이 base × 율이고 filingCreditBase는 결정 전체 기준이다 */
  filingCreditReported?: FilingCreditReportedDetail;
  /**
   * §69 적용 신고세액공제율 (연도별, 상속개시일/증여일 기준).
   * 결과카드·신고서 양식 율 표시용 echo. 미전달 이력 호환: 표시 측 `?? 0.03` fallback.
   */
  filingCreditRate?: number;
  /**
   * §69 산식 노출용 — 산출세액 합계 (할증 포함).
   * = computedTax + generationSkipSurcharge
   * (= 엔진 `totalComputedTax`, inheritance-gift-tax-credit.ts:315).
   * §28의 ⑦(할증 전, `result.computedTax`)과 구분 필수.
   * 상속세 호출에는 현재 echo 미적용 → undefined 가능.
   */
  totalComputedTaxWithSurcharge?: number;
  /**
   * 🔴 G-07: **법정신고기한 내 신고 여부** echo — 결과 화면의 「가산세 미포함」 고지 게이트.
   *
   * 세액에 영향이 없다(§69 신고세액공제는 이미 `filingCredit`에 반영돼 있다). 표시 축 전용이다.
   * `false`면 기한후신고·무신고 어느 쪽이든 「국세기본법」 §47의2 무신고가산세 대상이므로
   * 두 국면을 가르지 않는다 — 이 앱은 그 가산세를 **아직 산출하지 않는다**(G-07 A안).
   */
  isFiledOnTime?: boolean;
  /**
   * §29 외국납부세액공제 산식 표시용 echo (상증령 §21① 점유비 한도 적용 시 — inheritance).
   * `creditLimit` = 한도① = floor(computedTax × 국외과표 ÷ 전체과표),
   * `creditAmount` = 남은 산출세액(taxCreditCap − 특례)까지 줄인 최종 공제액. gift(§59)·미적용 시 undefined.
   */
  foreignCreditDetail?: {
    /** 한도식의 상속세산출세액 — §26 정의어(§27 세대생략 할증 제외). 이 기준 전에 저장된 이력은 할증 포함 값이다. */
    computedTax: number;
    foreignTaxPaid: number;
    foreignInheritanceTaxBase: number;
    overallTaxBase: number;
    creditLimit: number;
    creditAmount: number;
  };
  /**
   * §30 단기재상속 재산별 표 echo (상속세 + assets 입력 시). 결과뷰 TaxCreditBreakdownCard 렌더용.
   * 미적용·legacy lump 미입력 시 undefined. 상한 때문에 공제가 0원이 된 경우에도 사유 표시용으로 남긴다.
   */
  shortTermReinheritDetail?: {
    /** 적용 공제율 구간 (deriveShortTermReinheritBand 결과) */
    band: number;
    /** 공제율 (0.0~1.0) */
    creditRate: number;
    /** 전의 상속세 산출세액(echo) */
    priorComputedTax: number;
    /** 전의 상속재산가액(채무공제 전, echo) */
    priorEstateValue: number;
    /** 전의 상속세 과세가액(echo, 입력한 경우) */
    priorTaxableValue?: number;
    /** 재산별 표 (legacy lump = 1행) */
    perAsset: ShortTermReinheritPerAsset[];
    /** 구 §30③ 차감 내역 (2차 상속개시일 2003.1.1.~2019.12.31.) */
    pre2020Deduction?: {
      grossValue: number;
      priorTaxEquivalent: number;
      netValue: number;
    };
    /** Σ per-asset.credit (§30③ 한도 적용 전) */
    creditAmount: number;
    /**
     * 상한이 영리법인 사전증여분 증여세액공제(§28)만큼 줄어든 경우 그 금액 — 상한 = 산출세액(할증 제외) − 증여세액공제
     * − 이 금액 − 외국납부세액공제. 그 밖에는 없다(아래 limit의 산식).
     */
    corporatePriorGiftCredit?: number;
    /** 상한이 영리법인 면제분(유증 면제·사전증여분 공제 초과액)만큼 줄어든 경우 그 금액 — 위 상한 산식에서 더 뺀다(Q-8) */
    corporateExemptedTax?: number;
    /**
     * 실제로 쓴 상한 = 상속세 산출세액(§26, 세대생략 할증 제외) − 증여세액공제(§28·조특 특례) − 외국납부세액공제(§29)
     * − 영리법인 면제분(`corporateExemptedTax`), 0 하한.
     * 이 기준 전에 저장된 이력은 할증 포함 잔액이다(그때는 computedTax 없음).
     */
    limit: number;
    /** 상한 계산에 쓴 상속세 산출세액(§26) — 있으면 할증 제외 기준으로 계산한 결과다(옛 이력 구분용 echo). */
    computedTax?: number;
    /**
     * 1차 상속이 둘 이상일 때의 건별 계산(첫 건 포함). 있으면 `creditAmount`는 합계이고 위의 band·세율·재산표는 첫 건 값이다.
     * 한 건이면 없다.
     */
    priors?: ShortTermReinheritPriorDetail[];
  };
}
