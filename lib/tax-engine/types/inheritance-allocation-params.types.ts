/**
 * 상속인별 배부 엔진(inheritance-allocation.ts calcHeirAllocation) 입력 타입.
 * inheritance-allocation.ts에서 분리 (File Size Policy, 2026-12-25). 그 파일이 재수출한다.
 */

import type {
  DebtItem,
  EstateItem,
  ExemptionCheckedItem,
  Heir,
  PresumedInheritanceItem,
  PriorGift,
} from "./inheritance-gift.types";

export interface HeirAllocationParams {
  /** 령 §3① 비율 계산까지만 — 결과를 판정에 쓰는 호출(가업상속 200%)은 배부표 표시 조정을 건너뛴다 */
  legalRatioOnly?: boolean;
  heirs: Heir[];
  estateItems: EstateItem[];
  presumedItems: PresumedInheritanceItem[];
  debtItems: DebtItem[];
  /** 엔진 총 장례비 공제(§9② floor·한도·비거주자 §14② 반영). 장례비 인별 안분 단일진실(Σ==이 값). */
  funeralDeduction: number;
  /**
   * 공과금·채무 합산 입력액(debtItems 없음·거주자 — STEP 3 legacy debts). 법정상속분(민법 §1009)으로 배분한다.
   * 미전달·0이면 배분하지 않는다(debtItems 경로·비거주자).
   */
  aggregateDebt?: number;
  priorGifts: PriorGift[];
  /** 추정상속재산 항목별 가산액 — items가 PresumedInheritanceItemResult 매핑된 결과 (id→addedAmount) */
  presumedAddedById: Map<string, number>;
  /** estateItem id → 평가액(valuatedAmount). 협의분할 미입력 자산의 법정상속분 배분 기준 */
  valuatedAmountById: Map<string, number>;
  /** 상속세 과세표준 */
  taxBase: number;
  /** 산출세액 (할증 전) */
  computedTax: number;
  /** 세대생략 할증세액 (해당 수유자에게 직접 가산) */
  generationSkipSurcharge: number;
  /**
   * §27 per-heir 할증세액 Map (heirId → 개별 할증액).
   * STEP 9 per-heir 경로 시 존재 — undefined면 레거시 단일 fallback 사용.
   */
  perHeirSurcharge?: Record<string, number>;
  /** 유증이 없는 영리법인의 사전증여 §28 공제액 (유증받은 영리법인 몫은 배부 엔진이 계산한다) */
  corporateExemption: number;
  /** 유증이 없는 영리법인의 사전증여 과세표준 (분모 보정용 — 상증령 §3①2호) */
  corporateGiftTaxBase: number;
  /** grossEstateWithGifts — 간접배부 분모 산정에 사용 */
  grossEstateWithGifts: number;
  /** §69 신고세액공제 적용 여부 (기한 내 신고) */
  isFiledOnTime: boolean;
  /**
   * §69 신고세액공제율 (상속개시일 연도별 — 2016이전 0.1·2017 0.07·2018 0.05·2019~ 0.03).
   * resolveFilingCreditRate(deathDate) 결과. 미전달 시 배부표가 3% 고정되어 요약(연도율)을
   * reconcile로 덮어써 2019년 이전 상속 과다과세.
   */
  filingCreditRate: number;
  /** 비과세 항목 (협의분할 분배 소스). 작업4 — 미입력 시 빈 배열로 무영향 */
  exemptionItems?: ExemptionCheckedItem[];
  /** ruleId → 인정 비과세액(itemResults[].exemptAmount). per-heir 차감 target. 작업4 */
  recognizedExemptByRuleId?: Map<string, number>;
  /**
   * §29 외국납부세액공제 실제 공제액 (요약 경로 — §29 한도·잔액 클램프 후 creditResult.foreignTaxCredit).
   * §30과 합해 납세의무자 ⑬에서 납부비율로 안분해 뺀다. 미전달 시 안분하지 않는다(종전 동작).
   */
  foreignTaxCredit?: number;
  /** §30 단기재상속세액공제 실제 공제액 (§30③ 클램프 후 creditResult.shortTermReinheritCredit) */
  shortTermReinheritCredit?: number;
  /** 요약 경로에서 공제하지 않은 특례 증여세(creditResult.specialTreatmentNonRefundable) — 비환급 고지 금액의 상한 */
  specialTreatmentNonRefundable?: number;
  /** 요약 경로의 특례 공제액(creditResult.specialTreatmentCredit) — 배부표 특례 ⑫c에서 비환급분을 먼저 떼는 기준 */
  specialTreatmentCredit?: number;
  /** 요약 경로에서 상한 때문에 공제하지 않은 §29·§30(creditResult.creditCutByCap) */
  creditCutByCap?: number;
  /**
   * §74 징수유예액(요약 경로)과 그 대상 자산 id — §69①1호로 신고세액공제 기준에서 뺄 상속인별 몫을 정한다
   * (inheritance-allocation-cultural-deferral.ts). 미전달·0이면 종전 동작.
   * surchargeShares = 세대생략 할증 중 문화유산 몫(서면4팀-1746) — 그 세대생략 상속인에게 직접 귀속.
   */
  culturalDeferral?: {
    deferredTax: number;
    itemIds: string[];
    surchargeShares?: { heirId: string; share: number }[];
    /** 출연 재산과 겹쳐 유예 대상에서 뺀 상속인별 금액 */
    deductedByHeir?: Map<string, number>;
  };
  /**
   * §28① 단서 후단 — 상속세 과세가액 5억원 이하(2016.1.1. 이후 개시분)라 증여세액공제를 하지 않는다
   * (isGiftCreditExcludedByEstateThreshold — 요약 calcGiftTaxCredit과 같은 판정). true면 ⑩c·⑫c 모두 0.
   */
  giftCreditExcludedByThreshold: boolean;
  /**
   * 2001.1.1. 전 상속개시분 — 구 §28② 재산가액 비율 한도의 기준 상속세 과세가액(§13 가산 증여 포함).
   * 주면 ⑩b = floor(산출세액 × 가산 증여재산가액 / 과세가액), ⑫b = heirValueRatioLimit(inheritance-gift-credit-value-ratio.ts).
   * 미전달 = 현행 과세표준 비율.
   */
  giftCreditValueRatio?: { taxableEstateValue: number };
  /** 가목이 음수여도 0 처리하지 않고 문언대로 — keepLiteralWhenTaxIncreases의 두 번째 계산 */
  keepNegativeShares?: boolean;
}
