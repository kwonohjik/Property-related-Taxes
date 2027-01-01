/**
 * 증여자 관계·§57 할증·§58 안분·§27 세대생략·신고서 행 — form/detail 순수 타입
 *
 * 800줄 정책으로 inheritance-gift.types.ts(barrel)에서 분리 (2026-06-26).
 * 전부 원시 필드만 사용(외부 타입 의존 없음). barrel이 100% re-export → 기존 import 경로 무변경.
 */

/** 회차 하나의 ⑦ − 그 회차 납부세액공제. share = 같은 날 사망 증여자분이 있어 생존분 가액 비율만 반영(`RoundNetTax`와 같은 모양) */
export interface RoundNetTaxRow {
  giftDate: string;
  computedTax: number;
  priorTaxCredit: number;
  share?: { living: number; total: number; netTax: number };
}

// ============================================================
// 증여자 관계 (§47② 동일인 그룹화 + §57 적용 판정)
// ============================================================

/**
 * 증여자(donor)와 수증자의 관계 — 동일인 그룹화 기준 (상증법 §47 ②).
 *
 * 그룹 매핑:
 *   A: father, mother           — 직계존속·부모 (§47② 동일인)
 *   B: grandparent              — 직계존속·조부모 (§47② 동일인, §57 세대생략 할증 대상)
 *   C: spouse                   — 배우자
 *   D: lineal_descendant        — 직계비속
 *   E: sibling                  — 형제자매
 *   F: other_relative           — 기타친족
 *   G: other                    — 기타·타인
 */
export type GiftDonorRelation =
  | "father"
  | "mother"
  | "grandparent"
  | "spouse"
  | "lineal_descendant"
  | "sibling"
  | "other_relative"
  | "other";

export type DonorGroup = "A" | "B" | "C" | "D" | "E" | "F" | "G";

// ============================================================
// §57 할증 한도 detail (사례 2 PDF 표 ⑧⑨⑩⑪⑫⑬ 재현용)
// ============================================================

export interface GenerationSkipSurchargeDetail {
  /** ⑧ 할증과세 = ⑦ × (부모 제외 직계존속 재산가액 / 총 증여재산가액) × 할증율 */
  surchargeBase: number;
  /** 부모 제외 직계존속 비율 (0~1) — 그룹 B 합산 시 1, 그 외 0 */
  nonParentLinealRatio: number;
  /** 할증율 (0.30 원칙 / 0.40 미성년+20억 초과) */
  surchargeRate: number;
  /** ⑨ 누적 기할증과세액 = Σ⑫_prior (사전증여 회차들의 추가할증 누계) */
  priorAdditionalCumulative: number;
  /**
   * ⑨에서 합산에서 빠지는 사망 증여자분을 뺀 경우 — ⑨ = total(가장 최근 회차까지의 할증 합계) × living / denominator
   * (생존분 가액 / 그 회차 합산 가액, 원 미만 절사). 사망 증여자가 없으면 없다.
   */
  priorSurchargeShare?: { total: number; living: number; denominator: number };
  /**
   * ⑩ 공제한도 = ⑦ × ⑤_prior / ⑤ × 할증율 — 2016.2.5. 전 증여만.
   * null = 2016.2.5. 이후 증여라 한도 없음(상증령 §46의3②) → ⑪ = ⑨.
   */
  surchargeCreditLimit: number | null;
  /** ⑪ 차감 기할증과세액 = Min(⑨, ⑩) — 한도 없으면 ⑨ */
  priorSurchargeCredit: number;
  /** ⑫ 추가 할증세액 = Max(0, ⑧ − ⑪) */
  additionalSurcharge: number;
  /** ⑬ 산출세액합계 = ⑦ + ⑫ */
  totalComputedTaxWithSurcharge: number;
  /**
   * 40% 대상인데 2016.1.1. 전 증여분이 합산된 경우만 — 상증령 부칙(제26960호) §9.
   * ⑧ = ⑦ × 2016 전분/총증여재산가액 × 30% + ⑦ × 나머지/총증여재산가액 × 40% (각각 원 미만 절사).
   */
  pre2016Split?: {
    /** 2016.1.1. 전에 받은 부모 외 직계존속 증여재산가액 */
    pre2016Amount: number;
    /** 그 밖의 부모 외 직계존속 증여재산가액 (금번분 포함) */
    laterAmount: number;
    /** 총증여재산가액 (안분 분모) */
    totalAmount: number;
    /** 2016 전분 × 30% */
    pre2016Surcharge: number;
    /** 나머지 × 40% */
    laterSurcharge: number;
  };
}

// ============================================================
// §58 안분 한도 detail (사례 1 ⑧⑨⑩ / 사례 2 ⑭⑮⑯ 재현용)
// ============================================================

export interface PriorGiftCreditDetail {
  /** ⑭ 가산 증여재산의 산출세액 = 가장 최근 합산 회차의 ⑦(그 회차가 합산하지 않은 앞 회차가 있으면 그 세액을 더한 값) */
  priorComputedTax: number;
  /** ⑤_prior = 가장 최근 합산 회차의 합산과세표준 */
  priorAddedTaxBase: number;
  /** ⑤ = 금번 합산과세표준 */
  aggregatedTaxBase: number;
  /** ⑮ 한도 = ⑦ × ⑤_prior / ⑤ */
  creditLimit: number;
  /** ⑯ 공제액 = Min(⑭, ⑮) */
  priorPaidCredit: number;
  // 증여자 사망 합산제외 echo (서일46014-11750) — 결과카드에서 사례4(뺄셈)와 구분 표기용
  /** 사망 안분 적용 여부. true면 ⑭은 곱셈 안분(아래 분자/분모), false/undefined면 일반·뺄셈 */
  deceasedExclusion?: boolean;
  /** 사망 안분 분자 = 가장 최근 회차에 합산된 생존 증여자분 증여재산가액 */
  deceasedMarginalNumerator?: number;
  /** 사망 안분 분모 = 그 회차에 합산된 부·모 증여재산가액 */
  deceasedMarginalDenominator?: number;
  /** 사망 안분에 곱한 값 = 가장 최근 회차 ⑦ */
  deceasedMarginalBaseTax?: number;
  /**
   * 사망 안분 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차 — ⑭ = proratedTax(가장 최근 회차 ⑦의 안분액) +
   * Σ rounds(⑦ − 그 회차 납부세액공제). 있으면 roundNetTaxes는 싣지 않는다.
   */
  deceasedSeparate?: { proratedTax: number; rounds: RoundNetTaxRow[] };
  /**
   * 2001.1.1. 전 증여분 — 구 §58② 재산가액 비율 한도의 분자·분모 echo(그때 ⑮ = ⑦ × priorAddedValue / aggregatedValue).
   * 그 밖의 시기는 undefined(⑮ = ⑦ × ⑤_prior / ⑤).
   */
  valueRatio?: { priorAddedValue: number; aggregatedValue: number };
  /**
   * §58① 단서 — 가장 최근 합산 회차(이 증여일)가 부과제척기간 만료로 부과되지 아니해 ⑭에 그 앞의 만료 안 된 회차 ⑦을 썼다.
   * 해당 없으면 undefined(gift-prior-aggregation.ts `timeBarredCreditComputedTax`).
   */
  timeBarredLatestRoundDate?: string;
  /**
   * 겹쳐 쌓이지 않는 합산(R-6 nested) — ⑭ = Σ(합산 회차 ⑦ − 그 회차 납부세액공제)(재산세과-602)의 회차별 내역(증여일 오름차순).
   * 해당 없으면 undefined(gift-prior-aggregation.ts `nestedChainRoundNetTaxes`).
   */
  roundNetTaxes?: RoundNetTaxRow[];
  /** roundNetTaxes를 실은 이유가 「가장 최근 회차가 §47② 1천만원 미달로 앞 회차를 합산하지 않음」 — 카드 문구 구분용 */
  roundNetTaxesBelowThreshold?: true;
}

// ============================================================
// §27 세대생략 할증 per-heir detail (상속세 전용 — 증여세 GenerationSkipSurchargeDetail 재사용 금지)
// ============================================================

/**
 * §27 세대생략 수유자 1인 할증 계산 행
 * feedback_no_internal_id_in_result: heirName은 내부 id 대신 표시용 이름 사용
 */
export interface InheritanceGenerationSkipHeirRow {
  /** Heir.id — 배부 연결용 */
  heirId: string;
  /** 표시용 이름 (내부 id 노출 금지) */
  heirName?: string;
  /** 분자 = 유증·상속분(비과세·불산입 제외) + 상속인이면 추정상속재산 (사전증여 제외) */
  numerator: number;
  /** 분자에 넣지 않은 §13 cutoff 내 사전증여(서면4팀-1447 회신 2) — 40% 판정(20억원)에만 더한다 */
  priorGiftPart?: number;
  /** 분자에서 뺀 비과세·과세가액 불산입 재산 — 0이면 생략 */
  exemptPart?: number;
  /** 분자에 넣은 추정상속재산(상속인만) — 0이면 생략 */
  presumedPart?: number;
  /** 분자에서 뺀, 그 사람이 맡은 공과금·장례비·채무 (numerator는 뺀 뒤 금액) */
  burdenPart?: number;
  /** 할증율 0.30 / 0.40 */
  rate: number;
  /** 미성년 여부 (resolveMinorBeneficiary 도출) */
  isMinor: boolean;
  /** floor(computedTax × numerator × rate / (cappedDenominator ?? denominator)) — 개별 단일 floor */
  surcharge: number;
  /**
   * §27 단서 대습상속 배제 행 — true 시 rate=0·surcharge=0.
   * 결과 카드(GenerationSkipFormulaRows)가 "0%" 대신 "대습상속 §27 단서 배제" 전용 표시로 분기.
   */
  excludedBySubstitution?: boolean;
  /** 상속받은 재산이 없어 할증하지 않는 행(재산세과-149) — true 시 rate=0·surcharge=0. */
  noInheritedProperty?: boolean;
}

/**
 * §27 세대생략 할증 전체 상세 (상속세 전용)
 * InheritanceTaxResult.generationSkipDetail 에 저장.
 * 레거시 단일 경로에서도 rows 1행으로 통일하여 결과 카드 공통 표시 가능.
 */
export interface InheritanceGenerationSkipDetail {
  /** adjustedDenominator = taxableEstateValue − nonHeirNonLegateeGifts */
  denominator: number;
  /** 분자 합이 denominator보다 클 때 실제로 나눈 금액(= 분자 합 — 비율의 합 1). 넘지 않으면 생략 */
  cappedDenominator?: number;
  /** 분모에서 뺀 「상속인·수유자가 아닌 자가 받은」 사전증여(영리법인 + 수증자 미선택 비상속인 행) — 0이면 생략 */
  excludedGifts?: number;
  /** 산출세액 (할증 전) */
  computedTax: number;
  /** per-heir 할증 행 배열 */
  rows: InheritanceGenerationSkipHeirRow[];
  /** Σ surcharge */
  total: number;
  /**
   * L-3: 안분 산식(분자÷분모) 실제 적용 여부.
   * true  = per-heir 경로 — rows[i].surcharge = computedTax × numerator × rate / denominator
   * false = 레거시 경로 — surcharge = applyRate(computedTax, rate) 전액 할증 (분모 미사용)
   * 결과 카드(GenerationSkipFormulaRows)가 이 플래그로 산식 표시를 분기해야 함.
   */
  prorationActive: boolean;
}

// ============================================================
// 신고서 양식 표 행 (12행 사례 1 / 18행 사례 2)
// ============================================================

export interface FilingFormRow {
  /** "①" ~ "⑱" (사례 1·2) 또는 "⑰" ~ "㊿"·"(51)"~"(53)" (별지 제10호서식 <개정 2026. 3. 20.>) PDF 표 행 번호. 헤더·도출 행은 빈 문자열 */
  number: string;
  label: string;
  amount: number;
  /**
   * "—" 표기가 필요한 산식 무의미 행 (priorGifts=0 시 ⑩⑪⑭⑮ 등) /
   * "header" = 그룹 머리글 행 (별지 양식 "납부방법")
   */
  display: "amount" | "dash" | "rate" | "header";
  /** 행에 표시할 산식 hint (선택) — 서식 원문처럼 칸 번호 산식(「㉔−㉕−…」)만 둔다 */
  formula?: string;
  /**
   * 신고서 양식 밖 「신고서 항목 주석」으로 싣는 설명(2026-12-18 사용자 요청 — 신고서 양식은 항목명·금액만).
   * 서식에 없는 설명 문장(「동일인 10년 합산」·혼인 칸 채움 안내 등)은 `formula`가 아니라 여기에 둔다.
   */
  note?: string;
  lawRef?: string;
  /** 별지 제9호서식 납부방법의 「납부ㆍ신청 일자」 열 — 머리글 행은 열 이름, ㊷~㊺ 행은 빈 문자열(손으로 적는 칸) */
  dateCell?: string;
  /** 별지 제10호서식 2-column grid 배치 (구 buildFilingFormRows는 undefined → UI 단일 컬럼 fallback) */
  column?: "left" | "right";
}
