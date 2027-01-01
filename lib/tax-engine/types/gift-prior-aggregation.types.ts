/**
 * 증여세 사전증여 §47② 합산 결과 타입 — `gift-prior-aggregation.ts`에서 분리(파일 크기 정책, 2026-12-22). 그쪽이 같은 이름으로 다시 내보낸다.
 */
import type { FarmlandRoundCreditBasis } from "../gift-prior-round-rules";
import type { CalculationStep } from "./inheritance-gift.types";
import type { PriorGift } from "./inheritance-prior-gift.types";

/** 회차 하나의 ⑦과 그 회차 납부세액공제 — 순세액 = 산출세액 − 납부세액공제(재산세과-602) */
export interface RoundNetTax {
  giftDate: string;
  computedTax: number;
  priorTaxCredit: number;
  /** 그 날 회차에 이번 증여일 전 사망한 증여자의 같은 날 증여가 있다 — 순세액은 netTax(생존분 가액 / 합산 가액) */
  share?: { living: number; total: number; netTax: number };
}

/**
 * farmland_partial: 탈락 회차에 §71 감면 농지(㉯ < 가액) — 계산 미지원(`dropoutPremiseBroken`).
 * round_credit: 겹쳐 쌓이지 않는 합산인데 합산 회차(만료 회차 제외)의 「그 회차 납부세액공제」가 비었거나 같은 날 행끼리 다르거나
 *   ⑦보다 크다(`roundNetTaxesFor602`) — 입력하면 풀린다.
 * earlier_rows: 탈락 회차 ⑤가 그 회차 합산 행 가액 합보다 커 ⑤에 든 더 이른 증여가 빠졌다 — 그 행을 입력하면 풀린다
 *   (`droppedRoundChainKind`).
 */
export type DropoutNeedsDirectInput = "farmland_partial" | "round_credit" | "earlier_rows";

/** 종전에 납부한 할증과세액(상증령 §46의3②) — `priorSurchargeCredit` */
export interface PriorSurcharge {
  /** paid + 부과제척기간 만료 회차의 할증(안분하지 않은 입력 합계) — 결과 표시용 */
  all: number;
  /** 이번 할증에서 빼는 금액(만료 회차 제외) */
  paid: number;
  /** 앞 증여를 합산한 날의 값인가 */
  aggregated?: boolean;
  /** 할증을 읽은 증여일(같은 날 두 행 이상 입력 차단용) */
  readDates?: string[];
  /** 사망 증여자분을 뺐다 — 결과 「확인 필요」 안내 */
  deceasedExcluded?: boolean;
  /** 가장 최근 회차까지의 할증 합계(만료 제외)를 나눈 비율 — 생존분 가액 / 그 회차 합산 가액 */
  share?: { total: number; living: number; denominator: number };
}

export interface PriorAggregationResult {
  /** 그룹 일치 + 10년 이내 사전증여 (giftDate 내림차순) */
  matchedPriorGifts: PriorGift[];
  /** §47 합산 ① 누계 (= 신고서 ③) */
  totalAmount: number;
  /** 합산 회차들의 giftTaxPaid 합 (정보용) */
  totalTaxPaid: number;
  /**
   * 가장 최근 합산 회차의 ⑦ (§58 ⑭/⑧ 분자용).
   * 합산 대상 없으면 0.
   */
  totalComputedTax: number;
  /**
   * §58① 단서 — 가장 최근 합산 회차가 증여세 부과제척기간 만료로 부과되지 아니한 회차(PriorGift.giftTaxTimeBarred)면
   * 공제에 쓸 ⑦ = 만료 안 된 가장 최근 합산 회차의 ⑦(없으면 0). 그 회차가 만료가 아니면 undefined(종전 그대로).
   * 회차별 ⑤·⑦은 「그 회차 신고서·결정 내역」 값이므로 만료 회차는 뒤 회차 결정에 들어가지 않았다고 본다 —
   * 그래서 더 이른 회차만 만료된 경우는 최근 회차 ⑦에 그 세액이 없어 바꿀 것이 없다(사용자 결정 2026-12-21).
   * §58② 한도 분자(priorAddedTaxBase)는 바꾸지 않는다 — 만료 회차도 「가산한 증여재산」이다(§58② 문언).
   */
  timeBarredCreditComputedTax?: number;
  /** 단서로 공제에서 빠진 가장 최근 합산 회차(만료)의 증여일 — 결과 echo·안내용 */
  timeBarredLatestRoundDate?: string;
  /** 단서 — 대신 쓰는 회차(만료 안 된 가장 최근 회차)의 ⑦에 이번 합산 밖 회차(drop-out·사망 증여자)가 들어 있음 → ⑧·⑫ 차단 */
  timeBarredSubstituteNeedsMarginal?: boolean;
  /**
   * 세대생략 ⑨ 「종전에 납부한 할증과세액」(상증령 §46의3②) — 합산 회차 ⑫ 합계에서 부과제척기간 만료로 부과되지 아니한 회차를 뺀 값.
   * 만료 표시가 없으면 totalAdditionalSurcharge와 같다. 합산에서 빠지는 사망 증여자분을 뺀다(`priorSurchargeCredit`).
   */
  paidAdditionalSurcharge?: number;
  /** 할증을 읽은 증여일(⑧·⑫ 같은 날 두 행 입력 차단) */
  surchargeReadDates?: string[];
  /** 종전 할증과세액에서 사망 증여자분을 뺐다 — 결과 「확인 필요」 안내 */
  surchargeDeceasedExcluded?: boolean;
  /** 사망 증여자분을 나눈 비율(결과 표시) */
  surchargeShare?: PriorSurcharge["share"];
  /**
   * R-6 재차증여 체인 drop-out: 직전회차(matched[0])가 그 자신의 사전증여를 합산했고,
   * 그 사전증여가 금번 증여의 §47② cutoff(10년)에서 탈락한 경우 true.
   * (예: 1차 2013·2차 2020·3차 2024 → 1차는 3차 10년 밖·2차 10년 내. 대법원 97누13146 · 재산세과-421.)
   */
  priorRoundHadDropout: boolean;
  /** drop-out 시 직전회차에서 빼는 탈락 회차 (echo — 산식 불변). 없으면 undefined */
  droppedSubPrior?: PriorGift;
  /**
   * drop-out 뺄셈(직전 ⑦ − 탈락 ⑦)의 전제 — 탈락 회차 ⑦이 직전 회차 ⑦ 안에 그대로 들어 있음 — 이 깨져 ⑭를 정할 수 없는 경우.
   * ⑧·⑫가 막는다(`giftDropoutPriorDeductionIssue` — 자동 안분 금지).
   * 조건은 `dropoutPremiseBroken`(계산 미지원).
   * 해당 없으면 undefined.
   */
  dropoutNeedsDirectInput?: DropoutNeedsDirectInput;
  /**
   * 겹쳐 쌓이지 않는 합산(`droppedRoundChainKind` "nested")이면 합산 회차 증여일(오름차순, 부과제척기간 만료 회차 제외) —
   * 「그 회차 납부세액공제」 칸 노출·⑧·⑫ 안내용.
   * 사망 합산제외 분기면 넣지 않는다(곱셈 안분이 우선). 해당 없으면 undefined.
   */
  nestedChainRoundDates?: string[];
  /**
   * 가장 최근 합산 회차의 §47② 1천만 임계를 입력 행만으로 정할 수 없고(그 회차 합산기간 안 앞 행 가액 합 < 1천만) 그 판정이 세액에
   * 닿는 경우(탈락 후보 ⑦ > 0 · 사망 안분 후보 · 함께 가산하는 앞 회차 ⑦ > 0) 그 회차 증여일 — 「그 회차 증여세 과세가액」 칸 노출·⑧·⑫ 요구. 값이 있으면 그 값으로 판정한다.
   */
  roundThresholdValueDate?: string;
  /**
   * 같은 이유로 「그 회차 증여세 과세가액」이 필요한 나머지 회차 — 만료 회차 대신 쓰는 회차 · 탈락 회차(그 회차가 더 이른 탈락 회차를
   * 합산했는지). 값이 있어도 판정에 쓰므로 계속 싣는다.
   */
  extraThresholdValueDates?: string[];
  /** 위 두 필드의 회차 가운데 과세가액을 쓸 수 없는 회차(`roundTaxableValueProblem`) — 있으면 ⑭가 확정되지 않았다(⑧·⑫ 차단) */
  undecidedRoundDates?: string[];
  /**
   * 뒤 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차(`gift-prior-separate-rounds.ts`)가 있을 때만 싣는다.
   *   - added: 이번에 가산하는 앞 회차. ⑭ = 가장 최근 회차 ⑦ + Σ(⑦ − 그 회차 납부세액공제), §58② 분자에 taxBase를 더한다.
   *   - dropped: 탈락 회차가 합산하지 않은 더 이른 탈락 회차. ⑭에서 뺄 금액 = 탈락 회차 ⑦ + netTax.
   *   - creditRounds: 결과 카드용 — 공제한 회차별 내역(가장 최근 회차 포함, 증여일 오름차순). added가 있을 때만.
   */
  separateRounds?: {
    added: { netTax: number; taxBase: number };
    dropped: { netTax: number; taxBase: number };
    creditRounds?: RoundNetTax[];
  };
  /** 뒤 회차가 합산하지 않은 감면 농지 회차 중 과세부분의 세액을 구할 수 없는 증여일 — ⑧·⑫가 감면분을 뺀 ⑤·⑦을 요구한다 */
  separateFarmlandValueDates?: string[];
  /** 사망 증여자분을 나눠야 하는데 그 회차에 §71 감면 농지가 있는 증여일 — ⑧·⑫ 차단 */
  deceasedShareFarmlandDates?: string[];
  /** 뺄셈·602 합계가 앞 회차 ⑦을 사망 증여자분 비율로 나눈 증여일 — 이력 불러오기(저장분 검사 · 상속세 직접 입력) */
  deceasedShareRoundDates?: string[];
  /** 직전 회차 전에 사망한 증여자의 행만 있어 뺄셈에서 제외한 증여일 — 이력 저장분 검사 */
  deceasedOmittedRoundDates?: string[];
  /** 뺄셈에서 빼는 탈락 회차 ⑦의 생존분 */
  droppedRoundShare?: { living: number; total: number; netTax: number };
  /** 탈락 회차 ⑤에 든 가액 중 가장 최근 회차가 합산하지 않은 것 — 그 회차 전 사망 증여자분 · 그 회차 합산기간 밖 */
  droppedRoundNotInLatest?: { deceased: number; outsideWindow: number };
  /** 따로 과세된 회차 중 「그 회차 납부세액공제」 칸을 여는 증여일(⑦ > 0) */
  separateRoundCreditDates?: string[];
  /** 위 칸이 비었거나 같은 날 행끼리 다르거나 ⑦보다 크다 — ⑧·⑫ 차단 */
  separateRoundCreditMissing?: boolean;
  /** 위 경우 「그 회차 납부세액공제」가 다 맞게 들어왔으면 회차별 내역 — marginalPriorComputedTax = Σ(⑦ − 납부세액공제) */
  nestedChainRoundNetTaxes?: RoundNetTax[];
  /**
   * drop-out(사망 합산제외 없음) 시 §58② 「가산한 증여재산의 과세표준」(법규과-2208 을설) — 금번 ⑤ 상한 전 값.
   * 가산 행에 공제가 적용되지 않았으면 `dropoutUnappliedDeductionCap` 안분이 대신한다.
   * = 가산 가액 합 − 가산 행에 적용된 직전 회차 공제. `resolveEffectivePriorAggregation`이 min(금번 ⑤, max(0, ·)).
   * 해당 없으면 undefined.
   */
  dropoutPriorAddedTaxBase?: number;
  /**
   * 위 산식의 직전 회차 공제(역산) = 직전 회차 합산기간 입력 가액 합(탈락 행 + 가산 행) − 직전 회차 ⑤.
   * 음수(⑤ > 합산 가액)면 공제를 입력만으로 구할 수 없다 — ⑧·⑫ 차단(`lib/calc/gift-required-inputs.ts` — 직전 회차가 §71 농지
   * 회차면 그 회차 ⑤가 농지 전액 기준이라 감면부분 ㉮를 더해 판정). 해당 없으면 undefined.
   */
  dropoutPriorRoundDeduction?: number;
  /**
   * drop-out에서 가산 행에 증여재산공제가 적용되지 않은 경우만 — 금번 공제 안분액의 상한(= 직전 회차 공제, 상속증여세과-366).
   * 있으면 §58② 분자 = 가산 가액 합 − min(이 값, 금번 공제 × 가산 가액 / (가산 가액 + 금번 가액))(서일46014-10913 후단).
   */
  dropoutUnappliedDeductionCap?: number;
  /**
   * drop-out 시 가산재산 산출세액 ⑭ = matched[0].computedTax − 탈락한 직전 사전증여 computedTax.
   * 직전회차 전체값(totalComputedTax)이 아닌 그 회차의 순증 산출세액 (§58 ⑭ 정합).
   * 겹쳐 쌓이지 않는 합산이면 Σ(합산 회차 ⑦ − 그 회차 납부세액공제)(재산세과-602 — `nestedChainRoundNetTaxes`).
   * 뒤 회차가 합산하지 않은 앞 회차가 있으면 그 세액을 더하거나(가산 회차) 뺀다(탈락 회차) — `separateRounds`.
   * 둘 다 없으면 totalComputedTax와 동일.
   */
  marginalPriorComputedTax: number;
  /**
   * 증여자 사망 합산제외 (서일46014-11750): 사망으로 §47② 합산에서 빠진 prior가
   * 직전회차(matched[0])에 함께 합산됐던 경우 true → ⑧을 곱셈 안분으로 보정.
   * R-6 drop-out(뺄셈)과 배타 — gift-tax STEP 6.5에서 `if(deceased) else if(dropout)`.
   */
  priorRoundHadDeceasedExclusion: boolean;
  /**
   * 사망 안분 시 가산재산 산출세액 ⑧ = 직전회차 ⑦ × 그 회차에 합산된 생존분 가액 / 그 회차에 합산된 부·모 가액 전부.
   * 그 회차가 합산하지 않은 앞 회차가 있으면 그 순세액(`separateRounds.added.netTax`)을 더한다.
   * 사망 제외 없으면 totalComputedTax와 동일.
   */
  deceasedMarginalComputedTax: number;
  /** 사망 안분 분자 = 그 회차에 합산된 생존 증여자(모)분 증여재산가액 전부 (결과 echo). */
  deceasedSurvivingPriorAmount: number;
  /** 사망 안분 분모 = 그 회차에 합산된 부·모 증여재산가액 (사망분·합산기간이 지난 생존분 포함, 결과 echo). */
  deceasedAggregationDenominator: number;
  /**
   * 가장 최근 합산 회차의 ⑤ = giftTaxBase (§58·§57 한도 산식 분자 — 합산하지 않은 앞 회차 몫은 `separateRounds.added.taxBase`).
   * 합산 대상 없으면 0.
   */
  priorAddedTaxBase: number;
  /** 사전증여 회차들의 ⑫ 누계 = Σ⑫_prior (§57 ⑨용) */
  totalAdditionalSurcharge: number;
  /**
   * 부모 제외 직계존속 ① 누계.
   * 그룹 B (조부모) 합산 시 totalAmount와 동일, 그 외 0.
   */
  nonParentLinealAmount: number;
  /**
   * nonParentLinealAmount 중 2016.1.1. 전에 받은 회차 ① 합계 — 상증령 부칙(제26960호) §9.
   * §57 40% 대상이어도 이 부분은 30%로 계산한다. 그룹 B 아니면 0.
   */
  nonParentLinealPre2016Amount: number;
  /**
   * §47② 1천만원 미달로 합산에서 빠진 동일인 회차들의 증여재산가액 합 (echo — 산식 불변).
   * 합산은 안 되지만 §53 후단 「10년 이내에 공제받은 금액」에는 들어간다 —
   * 그 회차의 공제는 엔진이 모르므로 ⑧이 「10년 내 기사용 공제」 입력을 요구하는 근거.
   * 미달 제외 없으면 0.
   */
  belowThresholdExcludedAmount: number;
  /**
   * 10년 이내지만 다른 §47 동일인 그룹이라 합산에서 빠진 회차 (echo — 산식 불변).
   * 그룹은 달라도 §53 같은 호(예: 부와 조부 = 2호 직계존속)면 그 회차 공제는 10년 한도에 들어간다 —
   * ⑧이 「10년 내 기사용 공제」 입력을 요구하는 근거. 조특법 특례 회차·증여자 미입력 회차는 넣지 않는다.
   */
  otherGroupPriorGifts: PriorGift[];
  /**
   * 10년 이내 같은 그룹이지만 증여자가 금번 증여일 전 사망해 합산에서 빠진 회차 (echo — 산식 불변).
   * 합산은 안 되지만 그 회차 공제는 §53 후단 10년 한도에 들어간다(조심2011서0221·조심2019인2710) —
   * ⑧이 「10년 내 기사용 공제」 입력을 요구하는 근거.
   */
  deceasedExcludedPriorGifts: PriorGift[];
  /**
   * 같은 그룹이고 10년 안이지만 1999.1.1. 전 증여분이라 종전 합산기간(5년)이 지나 빠진 회차 (echo).
   * 합산에도 §53 후단 10년 공제 한도에도 들어가지 않는다 (법률 제5582호 부칙 ④는 §53①의 합산기간도 포함).
   */
  fiveYearExpired: PriorGift[];
  /**
   * 조특법 §71 전액 감면 농지(과세부분 ㉯ 0)라 합산에서 빠진 회차 (echo). 그 회차에서 새로 공제받은 증여재산공제는
   * §53 후단 10년 한도에 들어가므로 ⑧이 「10년 내 기사용 공제」를 요구한다.
   */
  fullyReducedFarmlandPriorGifts: PriorGift[];
  /** 가장 최근 회차가 §71 감면 농지 회차라 §58의 ⑤·⑦에서 감면분을 뺀 경우 (echo) */
  farmlandRoundBasis?: FarmlandRoundCreditBasis;
  breakdown: CalculationStep[];
  /** 다른 그룹 priorGifts 무시 안내 등 */
  warnings: string[];
}
