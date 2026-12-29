/**
 * 상속공제 항목별 계산 근거 detail 타입 (상증법 §18~§24)
 *
 * 계획: docs/00-pm/inheritance-deduction-breakdown-expandable.plan.md
 * 설계: docs/02-design/features/inheritance-deduction-breakdown.engine.design.md
 *
 * 목적: 결과 화면의 각 공제 항목 펼침 시 교재 종합사례(이미지 42~43)와 동일한
 *        계산 근거 표·산식을 표시하기 위한 구조화 타입.
 * 규칙: 모든 중간값은 엔진이 이미 계산 — 신규 계산 없이 result detail 노출만.
 */

import type { CohabitReasonType } from "./inheritance-gift.types";

// ============================================================
// §23의2② 부득이사유 계산 결과 타입 (Phase 4 — 2026-06-07)
// ============================================================

/**
 * 부득이사유 1건의 계산 breakdown.
 * calcCohabitYears가 생성하고 CohabitYearsResult.reasonBreakdown에 담긴다.
 */
export interface CohabitReasonBreakdown {
  type: CohabitReasonType;
  inputStartDate: string;        // 사용자 입력 시작일 (YYYY-MM-DD)
  inputEndDate: string;          // 사용자 입력 종료일 (YYYY-MM-DD)
  clampedStartDate: string;      // 세는 구간(시작일~상속개시일)으로 자른 시작일
  clampedEndDate: string;        // 세는 구간으로 자른 종료일
  clampedDays: number;           // 잘라 낸 뒤 떨어져 산 날수 (구간 밖이면 0)
  /** 법적 효과:
   *   excluded       = 인정되는 사유 — clampedDays를 동거기간에서 뺀다 (§23의2②)
   *   included       = 동거기간에 넣는다 (reconstruction_lease)
   *   not_recognized = 인정되지 않는 사유 — 단절. 끝난 날부터 다시 센다
   */
  effect: "excluded" | "included" | "not_recognized";
}

/**
 * §23의2①1호 동거연수 계산 결과 v2 (Phase 4).
 *
 * Phase 2 호환 4개 필드 유지 + Phase 4 신규 필드 추가.
 * CohabitDeductionDetail.cohabitYears 타입으로 사용.
 */
export interface CohabitYearsResult {
  /** 세기 시작한 날 → 상속개시일 (연 단위, 끝수 버림). 미성년 기간·단절 전 기간은 이미 빠져 있다 */
  rawYears: number;
  /** rawYears 뒤의 끝수 개월 (옛 저장 결과에는 없음) */
  rawMonths?: number;
  /** 미성년 기간 제외 연수 — echo용 (rawYears 산정에 이미 반영됨) */
  minorYearsDeducted: number;
  /** 제외 일수를 뺀 실제 동거기간 (연). 10년 이상이면 요건 충족 */
  effectiveYears: number;
  /** effectiveYears 뒤의 끝수 개월 (옛 저장 결과에는 없음) */
  effectiveMonths?: number;
  /** effectiveYears >= 10 */
  meetsRequirement: boolean;
  /** 사유별 내역 (reasons=undefined 시 []) */
  reasonBreakdown: CohabitReasonBreakdown[];
  /** 인정되는 사유로 떨어져 산 날수 합 — 겹치는 기간은 한 번만 (옛 저장 결과에는 없음) */
  reasonExcludedDays?: number;
  /** 옛 수동 입력 경로에서만 — cohabitExcludedYears 값 그대로. 사유별 입력에서는 0 */
  reasonExcludedYears: number;
  /** 단절 뒤 다시 세기 시작한 날 (YYYY-MM-DD). 단절이 없으면 undefined */
  restartDate?: string;
  /** 옛 민법 §4(만 20세)로 성년일을 본 탓에 10년에 못 미쳤다(만 19세로 보면 충족) — 확인 필요 고지용 */
  failsOnlyByFormerAdultAge?: boolean;
  /** 재건축 전세 기간을 동거기간에 넣었다 — 확인 필요 고지용 */
  hasReconstructionLeaseNote: boolean;
  /** cohabitReasons=undefined → cohabitExcludedYears 경로 사용 여부 */
  usedLegacyFallback: boolean;
}

// ============================================================
// ① 일괄공제 vs 항목별 공제 비교 (§21)
// ============================================================

/**
 * §21 일괄공제 vs 항목별(기초§18 + 인적§20①) 비교 선택 근거 detail.
 * calcInheritanceDeductions 내 지역변수 조립 → result에 주입.
 */
export interface LumpSumComparisonDetail {
  /** 기초공제 (§18 ①): 2억원 */
  basicDeduction: number;
  /** 인적공제 합계 (§20①: 자녀·미성년·연로자·장애인) */
  personalDeductionTotal: number;
  /** 기초 + 인적 소계 (항목별 공제 합계) */
  itemizedSubtotal: number;
  /** 일괄공제액 (§21 ①): 5억원 */
  lumpSumAmount: number;
  /** 선택된 금액 (max(itemizedSubtotal, lumpSumAmount) 또는 spouseSoleHeir 시 itemized 강제) */
  selectedAmount: number;
  /** 선택 방법 */
  selectedMethod: "lump_sum" | "itemized";
  /** §21② 배우자 단독상속으로 일괄공제 배제 여부 */
  spouseSoleHeirExclusion: boolean;
  /** §21① 단서 — 무신고로 일괄공제 5억 고정 여부 (2026-06-07) */
  forcedByUnfiled?: boolean;
  /** §21① 단서 — 2020.1.1. 전 기한후신고로 일괄공제 5억 고정 여부 */
  forcedByPre2020LateFiling?: boolean;
}

// ============================================================
// ③ 배우자 법정상속분 산정 7행 표 (§19 ①1호 — Phase D 발동 시만)
// ============================================================

/**
 * 배우자 법정상속분 산정 7행 표 (§19 ①1호 분자 산식).
 * inheritance-tax.ts Phase D closure(numeratorCorrected·spouseRatio 등) 조립 후
 * orchestrator가 deductionResult.spouseDeductionDetail에 patch.
 *
 * Phase D 미발동(단순 케이스) 시 → undefined (7행 표 생략).
 */
export interface SpouseLegalShareTable {
  /** 총상속재산가액 (본래상속 + 간주상속 + 추정상속) */
  grossPlusPresumed: number;
  /** + 상속인 사전증여 가산가액 (영리법인·legatee 제외) */
  heirPriorGiftAdded: number;
  /** − 상속인 외 유증·증여액 */
  legateeNonHeirDeducted: number;
  /** − 채무·공과금 (장례비 제외) */
  debtDeducted: number;
  /** − 비과세·공익법인 출연 */
  exemptDeducted: number;
  /**
   * 분자 (= A−B+C 결과: 상속재산가액 기준)
   * = grossPlusPresumed + heirPriorGiftAdded − legateeNonHeirDeducted − debtDeducted − exemptDeducted
   * 교재: 7,590,000,000
   */
  numerator: number;
  /**
   * 배우자 법정지분 비율 (민법 §1009).
   * = 1.5 / (1.5 + 공동상속인 수)
   * 교재: 1.5 / 3.5 ≈ 0.4286
   */
  spouseRatio: number;
  /**
   * 법정상속분 raw = floor(numerator × spouseRatio)
   * 교재: floor(7,590,000,000 × 1.5 / 3.5) = 3,252,857,142
   */
  spouseLegalShareRaw: number;
  /** − 배우자 사전증여 과세표준 */
  spouseGiftTaxBaseDeducted: number;
  /**
   * 배우자 법정상속분 최종 = max(0, spouseLegalShareRaw − spouseGiftTaxBaseDeducted)
   * 교재: 3,252,857,142 − 160,000,000 = 3,092,857,142
   */
  legalShare: number;
}

// ============================================================
// ③ 배우자 실제상속액 채무분리 표 (집행기준 19-17-1 — D-2 A)
// ============================================================

/**
 * 배우자 실제상속액 채무분리 3행 표.
 * orchestrator가 estateItems/debtItems heirAllocations에서 배우자 귀속분 집계 후 주입.
 */
export interface SpouseActualAmountTable {
  /** 배우자에게 나눈 재산 합계 (heirAllocations에서 배우자 ID 합산) */
  spouseEstateValue: number;
  /** 배우자에게 나눈 공과금·채무 합계 (장례비 제외 — 담보채무 자동공제분은 그 재산을 나눈 비율) */
  spouseDebtDeducted: number;
  /** 배우자에게 나눈 비과세·과세가액 불산입액 (한도를 넘어 과세되는 금액 제외) */
  spouseExemptDeducted: number;
  /** 받은 사람을 고르지 않은 몫 — 순액에 배우자 법정상속분을 한 번 곱한다. 모두 나눴으면 없다 */
  undivided?: {
    estateValue: number;
    /** 금액만 직접 넣은 상속인 외 유증 — 나누지 않은 재산 범위에서 뺀 만큼 */
    legateeDeducted: number;
    debt: number;
    exempt: number;
    /** 상속포기자를 뺀 실제 상속인 기준 배우자 법정상속분 */
    spouseRatio: number;
    /** (재산 − 유증 − 채무 − 비과세) × 비율. 채무가 더 많으면 음수 */
    spouseShare: number;
  };
  /**
   * 배우자 실제 상속액 = max(0, 재산 − 채무 − 비과세 + undivided.spouseShare)
   * 교재: 3,300,000,000 − 500,000,000 = 2,800,000,000
   */
  actualAmount: number;
}

/**
 * 배우자 실제 상속액을 비웠을 때의 기본값 산출표 — 상속재산을 법정상속분대로 나눈 금액.
 * 추정상속재산(§15)·사전증여(§13)는 실제 상속받은 금액이 아니라 넣지 않는다(집행기준 19-17-1).
 */
export interface SpouseDefaultActualAmountTable {
  /** 상속재산가액 (본래 + 간주 — 추정상속재산·사전증여 제외) */
  estateValue: number;
  /** − 상속인 외 유증 */
  legateeNonHeirDeducted: number;
  /** − 공과금·채무 (장례비 제외) */
  debtDeducted: number;
  /** − 비과세·공익법인 출연 */
  exemptDeducted: number;
  /** 나누는 금액 = max(0, 위 합계) */
  base: number;
  /** 배우자 법정상속분 비율 (상속포기자 제외 — 실제 상속인 기준) */
  spouseRatio: number;
  /** base × 비율 (원 미만 절사) */
  actualAmount: number;
}

// ============================================================
// ③ 배우자공제 종합 detail (§19)
// ============================================================

/**
 * §19 배우자공제 계산 근거 detail.
 */
export interface SpouseDeductionDetail {
  /** ③㉮ 법정상속분 산정 7행 표 (Phase D 발동 시만; 단순 케이스에서 undefined) */
  legalShareTable?: SpouseLegalShareTable;
  /** ③㉯ 실제상속액 산출표 — 협의분할이 있고 그 값을 계산에 쓴 때만 (직접 입력한 금액과 다르면 없다) */
  actualAmountTable?: SpouseActualAmountTable;
  /** ③㉯ 실제상속액을 비웠을 때의 기본값 산출표 — 기본값을 쓴 때만(이때 actualAmountTable은 없다) */
  defaultActualAmountTable?: SpouseDefaultActualAmountTable;
  /** 배우자 실제 상속액을 직접 입력한 금액 (0 포함) — 비워 두면 없다 */
  typedActualAmount?: number;
  /** 30억 최고한도 (§19 ①2호) */
  capAmount: number;
  /** min(법정상속분, 30억) */
  legalShareCapped: number;
  /** min(실제상속분, 30억) */
  actualAmountCapped: number;
  /** min(법정상속분capped, 실제상속분capped) = 공제 기준액 (Floor 적용 전) */
  baseBeforeFloor: number;
  /** 5억 최소보장(§19 ④) 발동 여부 (baseBeforeFloor < 5억) */
  floorApplied: boolean;
  /** 최종 배우자공제액 */
  deduction: number;
}

// ============================================================
// ④ 금융재산공제 detail (§22)
// ============================================================

/**
 * §22 순금융재산 분해 1행 (예금·상장주식·보험금·금융채무 등).
 */
export interface FinancialBreakdownRow {
  /** 항목 레이블 (예: "예금", "상장주식", "보험금", "금융채무") */
  label: string;
  /** 금액 (채무는 양수, 순금융재산 산식에서 차감은 rows 배열 순서로 UI가 표현) */
  amount: number;
}

/**
 * §22 금융재산공제 계산 근거 detail.
 * rows[]는 orchestrator가 estateItems/debtItems에서 종류별 집계 후 주입.
 * calcFinancialDeduction은 산식 필드(netFinancial·bracket·rate 등)만 반환.
 */
export interface FinancialDeductionDetail {
  /**
   * 순금융재산 분해 행 배열 (D-1 A 결정).
   * 예: [
   *   { label: "예금", amount: 2_100_000_000 },
   *   { label: "상장주식", amount: 150_000_000 },
   *   { label: "보험금", amount: 50_000_000 },
   *   { label: "금융채무", amount: 1_145_000_000 },
   * ]
   * orchestrator가 estateItems(category financial/listed_stock, deemedCategory insurance 등) +
   * debtItems(category financial) 집계 후 주입.
   * calcFinancialDeduction 반환 시 [] (empty) — orchestrator patch 필수.
   */
  rows: FinancialBreakdownRow[];
  /** 순금융재산 = 금융자산 합계 − 금융채무 합계 */
  netFinancial: number;
  /** 적용 구간 */
  bracket: "tier1" | "tier2" | "tier3";
  /** 적용 공제율 (tier1=1.0·tier2=0·tier3=0.2, tier2는 고정액이므로 0으로 표기) */
  rate: number;
  /** 한도 적용 전 공제액 raw (= netFinancial×rate 또는 고정액) */
  rawDeduction: number;
  /** 한도 2억원 */
  cap: number;
  /** 한도 적용 후 공제액 (= min(rawDeduction, cap)) */
  cappedDeduction: number;
  /** 재산·채무 카드에서 구한 순금융재산 — 계산에 쓴 금액(netFinancial)과 다를 때만 싣는다(직접 입력한 경우) */
  itemizedNetFinancial?: number;
}

// ============================================================
// ⑤ 동거주택공제 detail (§23의2)
// ============================================================

/**
 * §23의2 동거주택공제 — 상속인 1명(동거주택 분배 행 1개)의 요건 판정 echo.
 * 별지 제6호의2서식 ⑤ 동거주택지분 · ⑥ 10년 이상 동거 · ⑧ 요건충족 지분의 상속인 행.
 */
export interface CohabitHeirJudgment {
  heirId: string;
  /** heirs에 없는 heirId이면 undefined */
  heirName?: string;
  /** 이름이 없을 때 표시용 관계(HeirRelation). heirs에 없는 heirId이면 undefined */
  heirRelation?: string;
  /** 동거주택 heirAllocations.amount (직접 입력 모드 판정에서는 0) */
  allocationAmount: number;
  /** isCohabitDeductionEligibleRelation(heir, 상속개시일) — §23의2①1호 괄호 상속인 범위 */
  relationEligible: boolean;
  /** heir.isCohabitant === true (무주택 선언 포함으로 본다 — 사용자 결정) */
  declaredCohabitant: boolean;
  /** 관계 적격 + 동거 선언 + cohabitStartDate 입력 시에만 존재 */
  cohabitYears?: CohabitYearsResult;
  /** 관계 적격 ∧ 동거 선언 ∧ (동거 시작일 있으면 10년 충족) */
  qualified: boolean;
  failReason?: "relation" | "not_cohabitant" | "under_ten_years";
}

/**
 * §23의2 동거주택공제 계산 근거 detail.
 */
export interface CohabitDeductionDetail {
  /** 직접 입력 모드 — housingValue·base·rawDeduction에는 평가액이 아니라 입력한 공제액이 들어 있다 (옛 저장 결과에는 없음) */
  isDirectInput?: boolean;
  /** 상속주택가액 (평가액에서 배율 초과 토지를 뺀 금액) */
  housingValue: number;
  /** − 담보된 피상속인 채무액 (§23의2 ①) */
  securedDebt: number;
  /** − 담보된 채무로 보아 입력한 임대보증금·전세금. 없으면 생략 */
  leaseDepositDeducted?: number;
  /** 공제 기준액 = housingValue − securedDebt − leaseDepositDeducted */
  base: number;
  /** 적용 공제율 (2020.1.1. 이후: 1.0, 이전: 0.8) */
  rate: number;
  /** 한도 적용 전 raw = floor((qualifiedBase ?? base) × rate) */
  rawDeduction: number;
  /** 최고한도 (연혁: 5억원 2009~2019 / 6억원 2020~) */
  cap: number;
  /** 최종 공제액 = min(rawDeduction, cap) */
  cappedDeduction: number;

  // ===== Phase 2+4 (2026-06-07) — G3 동거기간 검증 echo =====
  /**
   * §23의2①1호 동거연수 계산 결과.
   * Heir.cohabitStartDate가 입력된 경우만 존재. 미입력 시 undefined.
   *
   * Phase 4에서 CohabitYearsResult로 타입 교체:
   *   기존 4개 필드(rawYears·minorYearsDeducted·effectiveYears·meetsRequirement) 유지 +
   *   신규 필드(reasonBreakdown·reasonExcludedYears·경고 3종·usedLegacyFallback) 추가.
   *
   * @deprecated 상속인별 판정(heirJudgments[].cohabitYears)으로 대체 — 엔진은 더 이상 채우지 않는다.
   *   저장된 옛 결과(IndexedDB resultData) 표시 전용으로 남긴다.
   */
  cohabitYears?: CohabitYearsResult;

  // ===== 상속인별 요건 × 동거주택 지분 (재산세과-97 「공제요건을 충족하는 상속인의 지분 상당액」) =====
  /** 상속인별 요건 판정 (일반 경로 = 동거주택 분배 행마다, 직접 입력 경로 = 상속인마다·분배액 0) */
  heirJudgments?: CohabitHeirJudgment[];
  /** 요건 충족 상속인의 동거주택 분배액 합 (별지 ⑨의 분자) */
  qualifiedAllocationTotal?: number;
  /** 동거주택 분배액 합계 (별지 ⑨의 분모) */
  allocationTotal?: number;
  /** 공제요건을 충족하는 상속인의 지분 상당액 = floor(base × 분자 ÷ 분모) — 율 적용 전 */
  qualifiedBase?: number;

  // ===== Phase 3 (2026-06-07) — G4 주택부수토지 면적한도 차감 echo =====
  /**
   * §23의2① 주택부수토지(소득세 시령 §154⑦ 배율) 초과분 차감액(토지분에서만 차감, 건물분 보존).
   * - ancillaryLandArea·buildingFootprintArea·ancillaryLandRegion·ancillaryLandStdPrice 모두 입력된 경우만 존재 (undefined = G4 미사용).
   * - 0: 4필드 모두 입력됐으나 면적 한도 이내 (차감 없음).
   * - >0: 초과 토지분 차감액.
   * - 미입력(아파트·공동주택 등): undefined.
   */
  ancillaryLandLimitReduction?: number;

  // ===== §23의2 입주권·분양권 미적용 게이트 echo =====
  /**
   * true: cohabitHouseRightType이 one_plus_one_right 또는 sale_right → 공제 미적용, cappedDeduction=0.
   * false/undefined: 적용 (house·single_redev_right·undefined).
   *
   * 법령: §23의2① (mst=276123), 조심 2021중6665 (id=34000)
   */
  isExcluded?: boolean;
  /**
   * 미적용 사유.
   * - "one_plus_one_right": 1+1 조합원입주권 (조심 2021중6665)
   * - "sale_right":         분양권 (§23의2① "주택" 문언)
   * - "under_ten_years":    §23의2①1호 동거기간 10년(미성년 제외) 미충족 — 직접 입력 모드에서
   *                         요건 충족 상속인 0명 ∧ 10년 미달 동거 선언 상속인 ≥1명. (옛 결과: 일반 경로 H-18)
   * - "share_missing":      동거주택 지정·상속인별 지분(협의분할) 없음 — 자동 안분 없이 0
   * - "no_qualified_share": 공제요건을 충족하는 상속인의 동거주택 지분이 없음
   * single_redev_right은 적용이므로 여기 포함 안 됨.
   */
  exclusionReason?:
    | "one_plus_one_right"
    | "sale_right"
    | "under_ten_years"
    | "share_missing"
    | "no_qualified_share";
}

// ============================================================
// ⑥ §24 종합한도 detail
// ============================================================

/**
 * §24 종합한도 계산 근거 detail.
 *
 * 한도(ceiling) = 상속세 과세가액
 *              − ①1호 상속인 외 유증액
 *              − ②2호 선순위 상속포기로 후순위가 받은 재산 (H-19)
 *              − max(0, ③3호 모든 사전증여 − (증여공제 + 재해손실공제))
 */
export interface DeductionLimitCeilingDetail {
  /** 상속세 과세가액 */
  taxableEstateValue: number;
  /** ① 상속인 외 수유자(유증·사인증여)에게 귀속된 금액 */
  legateeAmountNonHeir: number;
  /** 2호 선순위 상속인의 상속포기로 다음 순위가 받은 재산 가액 (§24 분자 차감). 대습상속 제외. (H-19) */
  heirWaiverAmount: number;
  /**
   * ③ 합산된 모든 사전증여 가산가액 (§13 대상 — 상속인 + 영리법인 + legatee 포함).
   * 조특법 특례(창업자금·가업승계) 증여는 빠진다 — §30의5⑨ 후단·§30의6⑤ (specialPriorGiftExcluded).
   */
  totalPriorGiftAmount: number;
  /**
   * ③에서 뺀 조특법 특례 증여가액 합 — 과세가액에는 가산했지만 §24 3호를 적용할 때에는
   * 「가산한 증여재산가액으로 보지 아니한다」(§30의5⑨ 후단, 가업승계 §30의6⑤ 준용). 없으면 undefined (표시 전용 echo)
   */
  specialPriorGiftExcluded?: number;
  /** ③ 사전증여에 대한 증여재산공제 합계 */
  priorGiftDeductionTotal: number;
  /** ③ 신고기한 내 재해손실공제 */
  disasterLossDeduction: number;
  /** ③ net = max(0, totalPriorGiftAmount − (priorGiftDeductionTotal + disasterLossDeduction)) */
  netPriorGiftDeducted: number;
  /** §24 단서 — 과세가액이 5억원 이하라 3호를 빼지 않았다(표시 전용) */
  priorGiftSkippedByProviso?: boolean;
  /**
   * §24 ceiling = taxableEstateValue − legateeAmountNonHeir − netPriorGiftDeducted
   * 교재: 8,775M − 500M − max(0, 2,960M − 650M) = 8,775M − 500M − 2,310M = 5,965M
   */
  ceiling: number;
  /** 한도 적용 전 공제 합계 */
  rawTotalDeduction: number;
  /** 한도 초과 여부 (rawTotalDeduction > ceiling) */
  wasCapped: boolean;
  /** 최종 적용 공제액 = min(rawTotalDeduction, ceiling) */
  limitedDeduction: number;
}

/**
 * 가업·영농 사후관리 추징이 §24 한도를 다시 계산할 때 쓰는 당초 상속세 신고 내용.
 * 추징세액은 산입액을 **과세가액**에 더해 구한다(§18의2⑤·§18의3④·⑥2호) — 과세표준 한 값으로는 한도를 다시 계산할 수 없다.
 */
export interface OriginalReturnForRecapture {
  /** 상속세 과세가액 (별지 제9호서식 ⑱) */
  taxableEstateValue: number;
  /** §24 한도 적용 전 공제 합계 (가업·영농공제 포함) */
  rawTotalDeduction: number;
  /**
   * §24 공제적용한도액 (부표 3 ㉚). 0이면 가업·영농 공제로 줄어든 세액이 없으므로 「공제받은 금액 없음」으로 보아
   * 추징세액·이자상당액을 0원으로 한다 (사용자 결정 2026-12-26 — 직접 다룬 해석례 미확인).
   */
  deductionLimit: number;
  /** 감정평가수수료 공제액 (별지 제9호서식 ⑳) */
  appraisalFee: number;
}

/** 산입 후 다시 계산한 값 (`recalcAfterAddback`) */
export interface RecaptureRecalculation {
  /** 당초 과세표준 (과세최저한 적용 전) */
  originalTaxBase: number;
  estateValueAfter: number;
  deductionLimitAfter: number;
  deductionAfter: number;
  /** 다시 계산한 과세표준 (과세최저한 적용 전) */
  taxBaseAfter: number;
  /**
   * 당초 과세가액은 §24 단서 금액(5억원) 이하였는데 산입 후 넘는다 — 3호는 당초 판정을 유지하므로
   * 「확인 필요」를 알린다. 해당 없으면 undefined
   */
  section24ThresholdCrossed?: true;
}

// ============================================================
// ② §20 그 밖의 인적공제 4종 (자녀·미성년·연로자·장애인)
// ============================================================

/**
 * §20 그 밖의 인적공제 4종 계산 근거 detail (G7 — echo 패턴, 엔진 산식 변경 0).
 * 엔진이 calcPersonalDeductions에서 이미 계산한 값을 result에 구조화하여 노출.
 * flat 구조 (UI 소비 계약 일치). 산식 문자열은 UI가 한국어로 조립.
 */
export interface PersonalDeductionDetail {
  /** ① 자녀공제 (§20①1호) */
  childCount: number;
  childDeduction: number; // childCount × 5,000만원

  /** ② 미성년자공제 (§20①2호) */
  minorPerHeir: Array<{
    heirId: string;
    name?: string; // 표시용 (id 직접 노출 금지)
    age: number; // 만 나이 (floor)
    remainingYears: number; // 19 − age (§20③ 올림 반영). 2016년 상속은 끝수 버림 — 생일 당일이 아니면 1 적다(최소 1)
    deduction: number; // remainingYears × 1,000만원
    isCohabitant?: boolean; // 동거가족(시령§18①) 여부 — 결과 화면 [동거가족] 구분 (P1)
    isFetus?: boolean; // 태아 — 19년 (§20①2호 「태아를 포함한다」)
  }>;
  minorDeduction: number; // minorPerHeir 합계

  /** ③ 연로자공제 (§20①3호, 배우자·자녀 제외) */
  elderCount: number;
  elderDeduction: number; // elderCount × 5,000만원

  /** ④ 장애인공제 (§20①4호) */
  disabledPerHeir: Array<{
    heirId: string;
    name?: string;
    gender: "male" | "female" | undefined;
    age: number; // 만 나이 (floor)
    lifeExpectancy: number; // 성별·연령별 기대여명 연수 (2017.1.1. 전 상속분 버림·그 뒤 §20③ 올림)
    /** 기대여명 출처 — 「N년 생명표」(상속개시일 현재 공표된 최신 표의 연도) 또는 「직접 입력」 */
    lifeTableLabel?: string;
    deduction: number; // lifeExpectancy × 1,000만원
    isCohabitant?: boolean; // 동거가족(시령§18①) 여부 — 결과 화면 [동거가족] 구분 (P1)
  }>;
  disabledDeduction: number; // disabledPerHeir 합계

  total: number; // 4종 합계
}

// ============================================================
// ⑦ §23 재해손실공제 detail (상증법 §23 + 상증령 §20)
// ============================================================

import type { CasualtyLossInput } from "./inheritance-gift.types";

/**
 * §23 재해손실공제 계산 근거 detail.
 * ⚠️ DeductionLimitCeilingDetail.disasterLossDeduction(§54 §24 3호 분자값)과 별개 구조체.
 */
export interface CasualtyLossDeductionDetail {
  /** 재난 손실 상속재산 가액 합계 (상증령 §20②) */
  lossValue: number;
  /** 보전 가능 금액 합계 (보험금+구상권, §23① 단서) */
  compensatedValue: number;
  /** §23 공제액 = 재산별 (손실가액 − 보전 가능 금액, 0 미만은 0)의 합계 */
  netDeduction: number;
  /** 재산별 명세 (별지 제6호서식 3. ①·②·③) */
  items: { estateItemId: string; lossValue: number; compensatedValue: number; netDeduction: number }[];
  /** §67 신고기한 내 발생 여부 */
  isWithinFilingDeadline: boolean;
  /** 재난 종류 (상증령 §20①) */
  disasterType?: CasualtyLossInput["disasterType"];
  /** 재난 발생일 (YYYY-MM-DD) */
  disasterDate?: string;
}
