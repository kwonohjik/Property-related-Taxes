/**
 * 상속인별 배부 결과 + 영리법인 면제 결과 타입
 *
 * 800줄 정책으로 inheritance-gift.types.ts에서 분리 (2026-05-21).
 * barrel: inheritance-gift.types.ts에서 re-export.
 *
 * Design 참조: §2-5 (상속인별 배부) · §2-5 (영리법인 §3의2① 면제)
 */

import type { CalculationStep } from "./inheritance-gift.types";

// ============================================================
// 상속인별 배부 결과
// ============================================================

export interface UnratedTaxEcho {
  total: number;
  /** nonPayerGiftBase = 2호 분모 ≤ 0 · nonPositiveIndirectBase = 1호 나목 ≤ 0 */
  cause: "nonPayerGiftBase" | "nonPositiveIndirectBase";
  /** 받은 순재산이 모두 0이라 과세가액 상당액(사전증여 포함) 비율로 나눈 경우 true */
  byTaxableValue: boolean;
  /** 비율 분모 = Σ perHeir.unratedTaxWeight */
  weightTotal: number;
  /** total을 내기 전에 이미 뺀 §29·§30 등 세액공제(표의 ⑬ 공제 행에 없는 몫) */
  heldByCredits?: number;
}

export interface HeirTaxBreakdown {
  heirId: string;
  /** 본래상속재산 직접 분배 */
  directEstateAmount: number;
  /** 사전증여 가산가액 */
  priorGiftAmount: number;
  /** 추정상속재산 분배 */
  presumedAmount: number;
  /** 채무·공과금·장례비 분담 */
  debtShare: number;
  /** 과세가액상당액 = 사전증여 가산가액 + max(0, 본래 + 추정 − 채무 등 분담 − 비과세·불산입) — 0으로 본 몫은 negativeNetShareByHeir(나목 ≤ 0이면 0으로 보되 echo는 없다) */
  taxableValueShare: number;
  /** 직접배부 과세표준 (사전증여 과세표준 − 증여공제) */
  directTaxBaseShare: number;
  /** 간접배부 과세표준 */
  indirectTaxBaseShare: number;
  /** 과세표준상당액 = 직접 + 간접 */
  taxBaseShare: number;
  /** 산출세액상당액 (배부대상 산출세액 × 비율, 할증 전) */
  computedTaxShare: number;
  /** 위 금액 중 상증령 §3① 비율이 0 이하라 받은 순재산 비율로 배부한 몫(결과 unratedTax). 없으면 undefined */
  unratedTaxShare?: number;
  /** 위 몫의 비율 분자(받은 순재산 — unratedTax.byTaxableValue면 과세가액 상당액) */
  unratedTaxWeight?: number;
  /** ⑬ 합계가 음수가 되지 않게 ⑫c에서 뺀 금액(priorGiftCredit은 뺀 뒤 값). 없으면 undefined */
  priorGiftCreditTrimmed?: number;
  /** ⑬ 합계가 음수가 되지 않게 이 사람의 음수 ⑬을 0 쪽으로 올린 금액. 없으면 undefined */
  negativeTaxRestored?: number;
  /** 세대생략 할증액 (수유자만) */
  generationSkipSurcharge: number;
  /** 사전증여세액공제 */
  priorGiftCredit: number;
  /** 차가감세액 = computedTaxShare + 할증 − priorGiftCredit */
  preFilingCreditTax: number;
  /** 신고세액공제 (3%) */
  filingCredit: number;
  /** 자진납부세액 */
  finalTax: number;

  // ============================================================
  // Phase B2 echo 필드 — PDF 표8 (이미지 8) 재현용 중간값 노출
  // 산식 변경 0 — 모두 optional. heir-allocation-summary-table.engine.design.md
  // ============================================================
  /**
   * 자산 4분류 합계 (협의분할 분배 후 본인 몫).
   * - perHeir[heir].categoryBreakdown — 협의분할 입력 또는 법정상속분 fallback 분배
   * - perHeir[corp].categoryBreakdown — 모든 0 (본래 상속재산 없음, 사전증여만)
   */
  categoryBreakdown?: {
    financial: number;
    realEstate: number;
    stock: number;
    other: number;
  };
  /** ① 총상속재산 (채무공제 전) = Σ categoryBreakdown */
  grossInheritance?: number;
  /** ㉠ 과세제외 재산 (비과세 + 과세가액불산입). 일반적으로 0. */
  excludedFromTaxation?: number;
  /**
   * ⑩b / ⑫b 공제 한도 — 한 필드 두 의미 (D-8):
   * - heir(spouse/child/...): §28② 후단 사전증여공제 한도 = round((⑪ + *4 할증) × 일반 증여 과세표준 / taxBaseShare)
   *   (2001.1.1. 전 상속개시분은 구 §28② 재산가액 비율 — priorGiftCreditValueRatioGiftValue·giftCreditValueRatio 참조)
   * - corporate: §3의2① 면제 한도 = floor(⑦ × corporateGiftTaxBase / taxBase)
   * UI는 heir.relation으로 분기하여 ⑩b/⑫b 라벨 분리 표시.
   */
  priorGiftCreditLimit?: number;
  /**
   * ⑩a / ⑫a 증여세 산출세액.
   * - heir: PriorGift.giftTaxPaid 합 (donee 기준)
   * - corp: Heir.corporateGiftComputedTax (영리법인 사전증여 시 부담 증여세 산출세액)
   */
  priorGiftComputedTax?: number;
  /**
   * *5 부담비율 = taxBaseShare / (taxBase − corporate 사전증여 과세표준) (4자리 절사).
   * 영리법인은 유증분만 indirectTaxBaseShare / 같은 분모(부표 5 ⑤의 령 §3① 비율). 사전증여만 받은 영리법인·비상속인
   * 자연인은 undefined (UI 빈칸).
   */
  burdenRatio?: number;

  // ============================================================
  // 과세제외·채무 행 분리 echo — 집계표 ㉠ 2행·㉡ 3행 분리용 (산식 영향 0)
  // 불변식: nonTaxableShare+notIncludedShare === excludedFromTaxation
  //         debtPrincipalShare+publicChargeShare+funeralShare+(aggregateDebtShare ?? 0) === debtShare
  // ============================================================
  /** 비과세(§11·§12, non_taxable treatment) 상속인별 차감 */
  nonTaxableShare?: number;
  /** 과세가액 불산입(§16·§17, not_included treatment) 상속인별 차감 */
  notIncludedShare?: number;
  /** 채무 §14①3호 (financial+personal category) 상속인별 분담 */
  debtPrincipalShare?: number;
  /** 공과금 §14①1호 (tax category) 상속인별 분담 */
  publicChargeShare?: number;
  /** 장례비 §14①2호 (funeral category, 한도 적용 후) 상속인별 분담 */
  funeralShare?: number;
  /**
   * 공과금·채무 합산 입력(debtItems 없음·거주자)의 상속인별 분담 — 법정상속분(민법 §1009 · 대법원 97다8809).
   * 0이면 생략. 공과금·채무 구분이 없어 debtPrincipalShare·publicChargeShare와 따로 둔다.
   */
  aggregateDebtShare?: number;

  // ============================================================
  // 비상속인(상속인·수유자 외) 배부·공제 분리 echo (§3의2①·§28②)
  // ============================================================
  /**
   * 상속세 납부의무자(§3의2① 상속인∪수유자) 여부.
   * false: 영리법인 + 후순위 비상속인 자연인(며느리 등) — ⑪ 배부·⑫ 공제 제외.
   * 표시 레이어(heir-allocation-summary)가 legalShares 없이 비상속인 식별하는 단일 소스.
   */
  isTaxPayer?: boolean;
  /** ⑩ 비상속인 자연인 §28② 본문 증여세액공제 = Min(증여세 산출세액, 한도). 영리법인은 corporateExemption 별도. */
  nonHeirGiftCredit?: number;
  /**
   * ⑩ 비상속인 자연인 §28② 본문 공제 한도 = floor(computedTax × giftTaxBase / taxBase)
   * (2001.1.1. 전 상속개시분은 floor(computedTax × 가산 증여재산가액 / 상속세 과세가액) — 구 §28② 전단)
   */
  nonHeirGiftCreditLimit?: number;
  /**
   * 2001.1.1. 전 상속개시분 — ⑩b·⑫b 한도 분자로 쓴 가산 증여재산가액(일반 증여 — 특례 제외, 제척기간 만료분 포함).
   * 표시 전용 echo. 그 밖의 시기는 undefined.
   */
  priorGiftCreditValueRatioGiftValue?: number;
  /**
   * ⑫c 중 조특법 §30의5⑩·§30의6⑤ 특례 증여세액(창업자금·가업승계) 공제분 — §28② 후단 상속인별 한도를 받지 않는다
   * (「같은 조 제2항에도 불구하고」). 특례 증여세가 없으면 undefined. ⑫c(`priorGiftCredit`) = 일반분 Min(a, b) + 이 값.
   */
  priorGiftSpecialCredit?: number;
  /**
   * 직접배부(`directTaxBaseShare`) 중 조특법 §30의5·§30의6 특례 증여의 과세표준 — 표시 전용 echo.
   * ⑫b 한도 분자 = 직접배부 − 이 값(일반 증여 과세표준). 특례 증여세는 §28② 한도 밖(§30의5⑩)이라 분자에서 뺀다.
   * 특례 증여가 없으면 undefined.
   */
  priorGiftSpecialTaxBase?: number;
  /**
   * 상속세 과세표준이 0원이라 ⑥ 직접배부(`directTaxBaseShare`)·과세표준상당액을 0으로 둔 행의 사전증여 과세표준
   * (증여재산공제 뒤) — 표시 전용 echo(⑩b·⑫b 카드 「증여재산 과세표준」). 배부할 과세표준이 없어 Σ상속인별 ⑥ = 0으로 맞춘다
   * (사용자 결정 2026-12-20). 과세표준이 양수이면(직접배부 = 이 값) 또는 사전증여가 없으면 undefined.
   */
  priorGiftTaxBase?: number;
  /**
   * §28① 단서 전단 — 증여세 부과제척기간 만료로 공제에서 뺀 이 수증자의 증여세(⑩a·⑫a에는 들어 있다). 없으면 undefined.
   * ⑩c·⑫c의 증여세 = ⑩a·⑫a − 이 값(⑫는 다시 특례분을 나눈다).
   */
  priorGiftTimeBarredTax?: number;
  /**
   * 특례 증여세액이 이 상속인의 ⑪ + 할증을 넘어 ⑫c에서 잘라 낸 금액(잘라 낸 뒤 ⑫c 특례분 = priorGiftSpecialCredit).
   * 잘라 낸 금액은 비환급분(priorGiftSpecialNonRefundable)을 뺀 나머지를 다른 납세의무자에게 납부비율로 배부한다
   * (그쪽 priorGiftOverflowShare). 잘림이 없으면 undefined.
   */
  priorGiftSpecialCut?: number;
  /**
   * 위 금액 중 공제할 산출세액이 남지 않아 공제하지 않은(환급하지 않는) 특례 증여세 — 배부하지 않는다. 없으면 undefined.
   * 2026-12-28 전 이력에는 없다(그때는 다른 납세의무자에게 먼저 배부하고 남은 금액을 비환급으로 봤다).
   */
  priorGiftSpecialNonRefundable?: number;
  /** 다른 상속인의 특례 ⑫c 초과분(priorGiftSpecialCut) 중 이 납세의무자에게 납부비율로 배부된 금액. ⑬에서 뺀다. 없으면 undefined */
  priorGiftOverflowShare?: number;
  /**
   * §29 외국납부·§30 단기재상속 세액공제의 이 납세의무자 안분액 — 상증령 §3① 납부비율(과세표준상당액 비율).
   * ⑬ = ⑪ + 할증 − ⑫c − 이 값. 이 값이 0보다 클 때만 채운다(공제 없는 결과는 종전과 같다).
   * 직접 정한 해석례는 없다(확인 필요) — 결과 화면이 고지한다.
   */
  otherCreditShare?: number;
  /**
   * ⑪ 합계가 배부할 산출세액보다 커진 구성(간접배부 음수·나목 0 이하 등)에서 ⑮ 합계를 결정세액에 맞추려고 ⑬에서 뺀 금액.
   * 세액공제가 아니다. 요약에서 상한 때문에 §29·§30을 줄인 결과에서만 생기고, 0보다 클 때만 채운다.
   */
  overDistributedTaxAdjustment?: number;
  /**
   * 상증법 §69①1호 — 이 납세의무자 ⑭ 기준에서 뺀 §74 징수유예 몫. ⑭ = round((⑬ − 이 값) × 율), ⑮ = ⑬ − ⑭.
   * 문화유산을 받은 상속인에게 귀속하고 넘치면 다른 납세의무자에게 납부비율로 재배부(귀속 방식 확인 필요).
   * 0보다 클 때만 채운다 — 옛 이력은 없다.
   */
  culturalDeferralShare?: number;
  /**
   * 영리법인 유증분 §3의2① 면제세액 (부표 5 ⑤의 유증분) — 영리법인 행에서만 채운다.
   * = 유증분 과세표준상당액 기준 상증령 §3① 비율 세액(= 이 행의 computedTaxShare − corporateLegateeGiftTaxShare).
   * 사전증여분은 포함하지 않는다 — corporateExemption에서 합산.
   */
  corporateBequestExemption?: number;
  /**
   * 유증과 사전증여를 함께 받은 영리법인만 — 사전증여분 산출세액(배부대상 산출세액 × 증여 과세표준 ÷ 상증령 §3①2호 분모).
   * §28② 후단 한도와 같은 값. 이 필드가 있으면 그 법인의 증여 과세표준은 배부 분모에 남아 있다. 옛 이력에는 없다.
   */
  corporateLegateeGiftTaxShare?: number;
  /** 위 금액에서 공제한 증여세액(§28) = Min(증여세 산출세액 상당액, 위 금액) */
  corporateLegateeGiftCredit?: number;
  /** 위 금액 중 증여세액공제를 넘어 아무도 납부하지 않는 금액(§3의2① 영리법인 제외 — 직접 해석례 없음, 확인 필요) */
  corporateLegateeGiftExcess?: number;
}

/**
 * T3(a) 자산 단위 정합 불변식 위반 — 협의분할 합이 엔진 평가액과 불일치한 자산.
 * 정상 흐름에서는 검증(validateEstateItemAllocations)이 선차단하므로 비어 있어야 한다.
 * 검증 우회 경로(직접 API·검증 갭) 방어용 echo (산식 영향 0, JSON-native).
 */
export interface AllocationMismatch {
  /** 불일치 자산 id */
  assetId: string;
  /** 엔진 권위 평가액 (resolveEngineValuatedAmount) */
  expected: number;
  /** Σ heirAllocations.amount */
  actual: number;
  /** actual − expected */
  delta: number;
}

export interface HeirAllocationResult {
  /** Heir.id 별 산출 결과. 영리법인은 finalTax=0. JSON-native Record (Map 금지 — 직렬화 소실 방지). */
  perHeir: Record<string, HeirTaxBreakdown>;
  /** T3(a) 자산 단위 정합 가드 — 비면 정합. 검증 우회 방어용 echo. */
  allocationMismatch?: AllocationMismatch[];
  /**
   * 배부대상 산출세액 = 산출세액 − 영리법인 사전증여 §28 공제 − 상속인 외 자 §28②본문 증여세액공제 (할증 미포함).
   * 영리법인 유증분 면제세액은 여기서 빼지 않는다 — 배부 뒤에 정해진다.
   */
  distributableTax: number;
  /**
   * 상속인·수유자 외 자연인의 §28② 본문 증여세액공제 합 — `distributableTax`의 두 번째 차감항 echo.
   * 결과 카드가 산식을 그대로 적을 수 있도록 노출한다(역산으로는 복구 불가). 0이면 생략 가능.
   */
  nonPayerNaturalGiftCredit: number;
  /**
   * 수증자를 고르지 않은 비상속인 사전증여 행(「상속인에게 증여」 끔) — 상속인별 열 없이 합계로만 배부한다(사용자 결정 2026-12-17).
   * 과세표준은 간접배부 분자·산출세액 배부 분모에서 빼고(상증령 §3①2호), 공제(credit)는 `nonPayerNaturalGiftCredit`에 합쳐
   * 배부대상 산출세액에서 뺀다 — 비납부 카드와 같은 산식. 그런 행이 없으면 undefined. inheritance-allocation-manual-non-heir.ts
   */
  manualNonHeirGifts?: ManualNonHeirGiftAllocation;
  /**
   * 상증령 §3①1호 나목 = 상속세 과세가액 − 가산 증여재산가액.
   * 간접배부에 쓴 분모 = 이 값 + (negativeNetShareTotal ?? 0).
   */
  indirectDistributionBase: number;
  /**
   * 채무 등 분담이 받은 재산(사전증여 제외)을 넘어 상증령 §3①1호 다목을 0으로 본 사람들의 넘는 금액 합(양수).
   * 나머지 사람에게 다목 비율로 나누려고 간접배부 분모에 더한다(사용자 결정 2026-12-25 — 직접 규정·해석례 없음, 확인 필요).
   * 그런 사람이 없거나 나목이 0 이하이면(간접배부 0) 생략 — 옛 이력도 없다.
   */
  negativeNetShareTotal?: number;
  /** 위 금액의 사람별 내역 — Heir.id → 넘는 금액(양수). negativeNetShareTotal과 함께만 있다 */
  negativeNetShareByHeir?: Record<string, number>;
  /** 간접배부 분자 = taxBase − Σ직접배부 − corporateGiftTaxBase */
  indirectNumerator: number;
  /**
   * 가목이 음수이고 조특법 특례 증여가 없어, 과세표준 상당액이 음수인 사람을 0으로 본 금액 — Heir.id → 넘는 금액(양수).
   * 넘는 금액은 나머지 사람에게 비율로 나눠 뺐고(분모 ≤ 0이면 나누지 않음) §28② 후단 비율을 100%로 묶었다.
   * 직접 규정·해석례 없음(확인 필요). 해당 없거나 옛 이력이면 생략.
   */
  clampedTaxBaseShareByHeir?: Record<string, number>;
  /** 나목 ≤ 0 · 가목 음수 — 직접배부 과세표준을 2호 분모에 맞춰 비율로 줄였다(고지용) */
  directSharesScaled?: true;
  /** 상증령 §3① 비율이 0 이하라 받은 순재산 비율로 배부한 산출세액(perHeir.unratedTaxShare). 없으면 생략 */
  unratedTax?: UnratedTaxEcho;
  /** 가목 음수 · 특례 증여와 일반 증여가 섞임 — 문언 계산을 그대로 했다(고지용) */
  negativeIndirectMixedSpecial?: true;
  /** 가목 음수 · 0 처리를 하면 결정세액이 늘어나 문언 계산을 그대로 했다(고지용) */
  negativeShareKeptLiteral?: true;
  /** 산출세액상당액 분모 = taxBase − corporateGiftTaxBase */
  computedTaxShareDenominator: number;
  /** 협의분할 미입력 자산이 법정상속분으로 자동 배분되었는지 (결과 카드 안내용 echo) */
  usedLegalShareFallback: boolean;
  /**
   * 공과금·채무 합산 입력액 — 상속인별로 법정상속분 배분한 총액(Σ perHeir.aggregateDebtShare 대상).
   * 배부표 ㉡ 「공과금·채무 합산 입력」 행의 표시 조건·합계. 합산 입력이 없거나 비거주자면 undefined.
   */
  aggregateDebtTotal?: number;
  /** 법정상속인이 없어 받은 재산의 비율로 나눈 채무·공과금·장례비 합(부담할 사람을 정하지 않은 분). 없으면 undefined */
  debtsByReceivedTotal?: number;
  /**
   * §28① 단서 후단 — 상속세 과세가액 5억원 이하(2016.1.1. 이후 상속개시분)라 ⑩c·⑫c 증여세액공제를 모두 하지 않았다.
   * 결과 카드 배제 사유 표시용 echo. 해당 없으면 undefined.
   */
  giftCreditExcludedByThreshold?: true;
  /**
   * 2001.1.1. 전 상속개시분 — 구 §28② 재산가액 비율 한도의 분모·산출세액 echo (⑩b·⑫b 산식 표시, §28② 후단 요약 기준값).
   * ⑩b 분모 = taxableEstateValue(상속세 과세가액 — §13 가산 증여 포함), ⑫b 분모 = heirsEstateValue(과세가액 − 상속인·수유자
   * 외 수증자 가산 증여, 구 §3③). computedTax = 할증 전 산출세액. 그 밖의 시기는 undefined.
   */
  giftCreditValueRatio?: { computedTax: number; taxableEstateValue: number; heirsEstateValue: number };
  /**
   * 영리법인 유증 몫 상한(D-5)으로 깎은 세액 합 — 누구에게도 배분되지 않은 채무·장례비 등(법정상속인이 없는데 협의분할하지
   * 않은 경우)이 있어 Σ배부가 배부대상 산출세액을 넘은 만큼. 반올림 차이와 0이면 생략. 해석례 미확인(«확인 필요» 경고 근거).
   * 2026-12-25 전 이력은 상속인 순재산이 음수인 경우도 여기로 깎았다(지금은 negativeNetShareTotal).
   */
  corporateBequestOverflowCapped?: number;
  /**
   * §29 외국납부 + §30 단기재상속 세액공제 실제 공제액 합(요약 경로 한도·§30③ 클램프 후)을 상속인별로 안분했다는 echo.
   * 정의돼 있으면(0 포함) 안분 방식으로 계산한 결과이고, 없으면(옛 이력) 종전 「미배부」 결과다.
   */
  otherCreditTotal?: number;
  /**
   * 안분 몫이 그 상속인 ⑬을 넘어 ⑬을 0으로 두고 나머지 납세의무자에게 같은 비율로 다시 안분한 금액 합.
   * 0이면 생략.
   */
  otherCreditRedistributed?: number;
  /** §29·§30 중 비율대로 나누고 남아, 과세표준상당액이 0원인 납세의무자의 ⑬(세대생략 할증)에서 뺀 금액 합. 없으면 undefined */
  otherCreditZeroShare?: number;
  /**
   * 납세의무자 ⑬을 모두 0으로 만들어도 남아 배부하지 못한 §29·§30 공제 합. 0이면 생략.
   * 2026-12-20 전 이력은 특례 ⑫c 초과분의 남은 금액(지금의 specialCreditNonRefundable)도 여기에 합쳐져 있다.
   */
  otherCreditUnallocated?: number;
  /**
   * 특례(창업자금·가업승계) 증여세 중 요약 경로가 공제하지 않아 상속인별 표에서도 뺀 금액 — 공제할 증여세액이 상속세 산출세액보다
   * 많은 차액이라 조특법 §30의5⑩ 후단(§30의6 준용) 「환급하지 아니한다」. 0이면 생략.
   */
  specialCreditNonRefundable?: number;
  /** 특례 ⑫c가 수증 상속인 세액을 넘어 다른 납세의무자에게 배부한 ⑫c 초과분 합(조특법 §30의5⑩·§30의6⑤). 0이면 생략. */
  priorGiftOverflowTotal?: number;
  /** 위 금액 중 수증자를 고르지 않아 표에 없는 특례 증여세 공제 — 납세의무자가 납부비율로 나눠 뺀다. 0이면 생략 */
  unlistedSpecialCredit?: number;
  /** §69①1호 — 납세의무자에게 귀속한 §74 징수유예 몫 합(징수유예가 있을 때만) */
  culturalDeferralTotal?: number;
  /** 징수유예 몫 중 수령 상속인 ⑬을 넘거나 비납세자가 받아 다른 납세의무자에게 다시 배부한 금액 합. 0이면 생략 */
  culturalDeferralRedistributed?: number;
  /** 납세의무자 ⑬을 모두 써도 남아 배부하지 못한 징수유예 몫. 0이면 생략 */
  culturalDeferralUnallocated?: number;
  breakdown: CalculationStep[];
}

// ============================================================
// 영리법인 §3의2① 면제 결과
// ============================================================

export interface CorporateExemptionResult {
  /**
   * 영리법인 관련 산출세액 차감 합계 = 사전증여분 §28 증여세액공제(priorGiftCreditAmount)
   *   + 유증분 §3의2① 면제(STEP 13.2) + 유증받은 영리법인 사전증여분의 공제 초과액(legateeGiftExcess). §69 기준·결정세액·배부가 이 합계를 쓴다.
   */
  amount: number;
  /** 사전증여분 §28② 전단 한도 = floor(산출세액 × 영리법인 증여 과세표준 / 상속세 과세표준) */
  limit: number;
  breakdown: CalculationStep[];
  /**
   * 사전증여 영리법인 §28 증여세액공제 = Min(증여세 산출세액 상당액, 한도) — §28① 단서(과세가액 5억 이하) 시 0.
   *   상속증여세과-544 · 재산세과-7 · 서면4팀-662. §3의2① 면제가 아니다(특별연고자·수유자만).
   */
  priorGiftCreditAmount?: number;
  /** 유증받은 영리법인의 사전증여분 산출세액 중 증여세액공제를 넘는 금액 합(perHeir.corporateLegateeGiftExcess). 없으면 undefined */
  legateeGiftExcess?: number;
  /** 사전증여분 §28 공제의 영리법인별 금액 (배부표 ⑩c 열) — Heir.id → 원 */
  priorGiftCreditByCorporate?: Record<string, number>;
  /**
   * 부표 5 — 유증(분여)받은 영리법인별 §3의2① 면제·주주 ⑪ 명세(작성방법 2: ④ = 분여·유증 재산가액).
   *   사전증여분은 넣지 않는다.
   */
  perCorporateBreakdown?: PerCorporateExemptionDetail[];
}

/** PR 2 — 영리법인 별 면제·주주 환원 명세 (부표 5 가. + 나.) */
export interface PerCorporateExemptionDetail {
  /** Heir.id — 영리법인 식별자 */
  corporateId: string;
  /** ④ 유증(분여) 재산가액 (해당 영리법인분) */
  inheritedAmount: number;
  /** ⑤ 면제세액 (해당 영리법인분 — 다수 영리법인 시 안분) */
  exemptionAmount: number;
  /** ⑥ ④ × 10% */
  tenPercentBaseline: number;
  /** 주주별 ⑪ 면제분 납부세액 = (⑤ − ⑥) × ⑩ */
  shareholderPayments: ShareholderPaymentDetail[];
}

export interface ShareholderPaymentDetail {
  /** ShareholderInfo.id */
  shareholderId: string;
  /** 부표 5 ⑩ 지분율 */
  shareRatio: number;
  /** 부표 5 ⑪ 면제분 납부세액 */
  paymentAmount: number;
}

/** 수증자를 고르지 않은 비상속인 사전증여 행 합계 echo — 배부표 ⑥㉠·⑩a·⑩b·⑩c 합계에 더해 별도 행으로 보인다 */
export interface ManualNonHeirGiftAllocation {
  /** 행 수 */
  count: number;
  /** 증여재산가액 합 */
  giftAmount: number;
  /** 증여세 과세표준 합(제척기간 만료분 포함) — ⑥㉠ 직접배부와 같은 칸 */
  giftTaxBase: number;
  /** 증여세 산출세액 합(제척기간 만료분 포함) — ⑩a */
  giftTax: number;
  /** §28② 본문 한도 합(같은 수증자 묶음별) — ⑩b */
  creditLimit: number;
  /** 공제액 합 = Σ 묶음별 Min(증여세, 한도) — ⑩c · §28① 단서면 0 */
  credit: number;
  /** §28① 단서 전단 — 증여세 부과제척기간 만료로 공제에서 뺀 증여세(giftTax에 포함, 있을 때만). 한도 분자(⑩b)에는 그 과세표준이 그대로 남는다 */
  timeBarredTax?: number;
}
