/**
 * 증여세 사전증여 합산 헬퍼 (상증법 §47 ② 동일인 그룹화)
 *
 * Phase A — donor 식별자 도입 + §58 안분 한도 + §57 한도 산식 분자 산정.
 *
 * 그룹 매핑:
 *   A: father, mother           — 부모 (§47 ② 동일인)
 *   B: grandparent              — 조부모 (§47 ② 동일인, §57 세대생략 대상)
 *   C: spouse
 *   D: lineal_descendant
 *   E: sibling
 *   F: other_relative
 *   G: other
 *
 * Pure function. DB 호출 없음. UI display 책임 없음.
 */

import { isBefore, parseISO, subYears } from "./utc-date";
import { GIFT } from "./legal-codes";
import { safeMultiplyThenDivide } from "./tax-utils";
import type {
  GiftDonorRelation,
  DonorGroup,
  PriorGift,
  CalculationStep,
} from "./types/inheritance-gift.types";

// ============================================================
// 그룹 매핑
// ============================================================

export function getDonorGroup(donor: GiftDonorRelation): DonorGroup {
  switch (donor) {
    case "father":
    case "mother":
      return "A";
    case "grandparent":
      return "B";
    case "spouse":
      return "C";
    case "lineal_descendant":
      return "D";
    case "sibling":
      return "E";
    case "other_relative":
      return "F";
    case "other":
      return "G";
  }
}

export function isSameDonorGroup(
  a: GiftDonorRelation,
  b: GiftDonorRelation,
): boolean {
  return getDonorGroup(a) === getDonorGroup(b);
}

// ============================================================
// §47② 「동일인」 — 관계 그룹이 같아도 다른 사람일 수 있다
// ============================================================

/**
 * «이번 증여자와 같은 사람인가»를 묻는 그룹 — 한 관계 값에 부부가 아닌 두 사람이 섞인다
 * (친·외조부모, 자녀 여럿, 형제자매 여럿, 친족·타인).
 * 부·모(A)와 배우자(C)는 묻지 않는다: 이혼 뒤의 합산 회차는 직전 ⑦ 안분(§58) 근거를 확인하기 전까지
 * 분리하지 않는다 (docs/00-pm/gift-same-donor-aggregation.plan.md §3.2).
 */
const SAME_DONOR_ASKED_GROUPS: ReadonlySet<DonorGroup> = new Set<DonorGroup>(["B", "D", "E", "F", "G"]);

/** 관계만으로는 사람을 구별할 수 없는 증여자인가 — «다른 사람»이라는 답을 받는 그룹 */
export function canBeDifferentPerson(donor: GiftDonorRelation): boolean {
  return SAME_DONOR_ASKED_GROUPS.has(getDonorGroup(donor));
}

type SameDonorRow = Pick<PriorGift, "donor" | "sameDonorAsCurrent" | "donorDeceasedDate" | "specialTreatmentType">;

/** 묻는 그룹에서 «다른 사람»이라고 답한 회차인가 */
export function isAnsweredDifferentDonor(p: Pick<PriorGift, "donor" | "sameDonorAsCurrent">): boolean {
  return p.sameDonorAsCurrent === false && !!p.donor && SAME_DONOR_ASKED_GROUPS.has(getDonorGroup(p.donor));
}

/** §47② 합산 대상 증여자인가 — 같은 관계 그룹이고 «다른 사람»이라고 답하지 않았다 */
export function isAggregationDonor(
  p: Pick<PriorGift, "donor" | "sameDonorAsCurrent">,
  currentDonor: GiftDonorRelation,
): boolean {
  return !!p.donor && isSameDonorGroup(p.donor, currentDonor) && !isAnsweredDifferentDonor(p);
}

/**
 * 금번 증여일 전에 사망했고 부부 합산이 없는 그룹(직계비속·형제자매·친족·타인)의 증여자 —
 * 살아서 이번 증여를 한 사람일 수 없다. 직계존속은 그 배우자가 이번 증여자일 수 있다.
 */
function isDeceasedOtherPerson(p: SameDonorRow, giftDate: string): boolean {
  if (!p.donor || !p.donorDeceasedDate || p.donorDeceasedDate >= giftDate) return false;
  const group = getDonorGroup(p.donor);
  return group !== "A" && group !== "B" && group !== "C";
}

/** «같은 사람인가» 답이 필요한 회차인가 — ⑤·⑧·⑫ 공용 */
export function needsSameDonorAnswer(
  p: SameDonorRow,
  currentDonor: GiftDonorRelation,
  giftDate: string,
): boolean {
  if (!p.donor || p.specialTreatmentType) return false;
  if (!isSameDonorGroup(p.donor, currentDonor)) return false;
  return SAME_DONOR_ASKED_GROUPS.has(getDonorGroup(p.donor)) && !isDeceasedOtherPerson(p, giftDate);
}

/**
 * 조특법 §71 합산 배제 — §47② 합산 가액. 감면농지 회차(farmlandReductionApplied)이고 과세부분(㉯)이 설정되면
 * giftAmount(전액) 대신 ㉯(farmlandTaxablePortion)로 합산 (감면부분 ㉮ 제외).
 *   항 번호는 금번 증여일 시행본 기준 — 2022.12.31.까지 ⑥, 2023.1.1.부터 ⑦ (`farmlandAggregationExclusionLawRef`).
 * 미설정/비감면이면 giftAmount 전액 (2차 = 재재산-1454 불변). 예규 재산세과-2450·법규재산-2314.
 */
/** 조특법 §71 합산 배제 항 — 금번 증여일 시행본 (2022.12.31.까지 ⑥ · 2023.1.1.부터 ⑦). */
export function farmlandAggregationExclusionLawRef(giftDate: string): string {
  return giftDate < "2023-01-01"
    ? GIFT.FARMLAND_AGGREGATION_EXCLUSION_PRE_2023
    : GIFT.FARMLAND_AGGREGATION_EXCLUSION;
}

export function priorAggregatedValue(p: PriorGift): number {
  return p.farmlandReductionApplied && p.farmlandTaxablePortion != null
    ? p.farmlandTaxablePortion
    : p.giftAmount;
}

// ============================================================
// §47② 합산기간
// ============================================================

/** 합산기간 5년 → 10년 연장의 적용 기준일 — 이 날 전 증여분은 종전 5년 */
export const TEN_YEAR_PERIOD_FROM = "1999-01-01";

/**
 * 사전증여가 `ref`(증여일) 기준 §47② 합산기간 안에 있는가. 경계일 당일 포함.
 * 1999.1.1. 전 증여분은 5년, 이후 증여분은 10년 (상증법 법률 제5582호 부칙 ④ — §47②·§53① 합산기간).
 */
export function isWithinSec47Window(priorGiftDate: string, ref: Date): boolean {
  const years = priorGiftDate < TEN_YEAR_PERIOD_FROM ? 5 : 10;
  return !isBefore(parseISO(priorGiftDate), subYears(ref, years));
}

/** R-6 탈락 회차 후보·그 회차 합산 회차 공통 필터 — 특례 행·합산 대상 아닌 증여자·금번 전 사망한 타인 제외 */
function isDropoutCandidateDonor(g: PriorGift, giftDate: string, currentDonor: GiftDonorRelation): boolean {
  return g.specialTreatmentType === undefined && isAggregationDonor(g, currentDonor) && !isDeceasedOtherPerson(g, giftDate);
}

/** 조특법 §71 감면 농지 회차 가운데 과세부분 ㉯가 가액보다 작은 것(전액 감면 ㉯ 0 포함) */
function isReducedFarmlandRow(g: Pick<PriorGift, "farmlandReductionApplied" | "farmlandTaxablePortion" | "giftAmount">): boolean {
  return g.farmlandReductionApplied === true && g.farmlandTaxablePortion != null && g.farmlandTaxablePortion < g.giftAmount;
}

/**
 * 그 증여일의 회차가 조특법 §71 감면 농지 회차인가(같은 날 행 중 하나라도). 농지 회차가 앞 감면 농지를 합산할 때는 농지가액
 * 전액을 더한다(법규재산-2314 「1차 증여분 농지가액을 합산하여 과세」 · 재재산-1454 ㉡ A+B) — 일반 증여 회차와 다르다.
 */
function isFarmlandRoundOn(
  priorGifts: readonly PriorGift[],
  date: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  return priorGifts.some(
    (g) => g.giftDate === date && g.farmlandReductionApplied === true && isDropoutCandidateDonor(g, giftDate, currentDonor),
  );
}

/**
 * R-6 재차증여 체인 탈락 회차 전부 — 금번 합산기간 밖 + 직전회차(`mostRecentGiftDate`) 합산기간 안 + 직전회차보다 이전 +
 * 동일 그룹(특례 행·금번 전 사망한 타인 제외). 증여일 내림차순(첫 번째가 가장 최근).
 * 직전 회차가 일반 증여 회차면 조특법 §71 전액 감면 농지 회차(과세부분 ㉯ 0)는 §71⑥(2023~ ⑦) 합산 배제로 그 합산에 들지
 * 않았으므로 빼지 않는다(기준 = 직전 회차에 실제로 합산과세됐는가 — 법규과-1429). 직전 회차가 §71 농지 회차면 앞 농지가액
 * 전액이 합산됐으므로(법규재산-2314) 종전대로 둔다.
 * §58② 가산 과세표준(직전 회차 공제 역산)과 이력 조회 메타(`prior-gift-lookup.ts` droppedSubPriorDates — 직접 입력 안내)는
 * 전부를, ⑭는 가장 최근 1건(`findDroppedSubPrior`)을 쓴다.
 */
export function collectDroppedSubPriors(
  priorGifts: readonly PriorGift[],
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const current = parseISO(giftDate);
  const mostRecentDate = parseISO(mostRecentGiftDate);
  const skipFullyReducedFarmland = !isFarmlandRoundOn(priorGifts, mostRecentGiftDate, giftDate, currentDonor);
  return priorGifts
    .filter((g) => {
      if (!isDropoutCandidateDonor(g, giftDate, currentDonor)) return false;
      if (skipFullyReducedFarmland && g.farmlandReductionApplied === true && g.farmlandTaxablePortion === 0) return false;
      return (
        !isWithinSec47Window(g.giftDate, current) && // 금번 합산기간 밖 (matched에서 탈락)
        isWithinSec47Window(g.giftDate, mostRecentDate) && // 직전 합산에 포함됐던 회차
        g.giftDate < mostRecentGiftDate // 직전회차보다 이전
      );
    })
    .sort((a, b) => b.giftDate.localeCompare(a.giftDate));
}

/**
 * R-6 재차증여 체인 탈락 회차 — `collectDroppedSubPriors` 가운데 가장 최근 1건. 직전회차 ⑦에서 이 회차 ⑦을 뺀다.
 * 근거: 대법원 97누13146(1998.11.13.) 「당해 증여의 가액에 가산된 각 증여시에 있어서의 합산과세 산출세액에서 각 그 직전
 * 증여시의 합산과세 산출세액 상당액을 공제한 나머지 금액을 합산하는 방식」 · 재산세과-421(2012.11.22., 현행 §58) 「합산과세
 * 산출세액(1․2차)에서 그 직전 증여(1차) 시의 산출세액을 차감한 금액」 (KoreanLaw MCP 원문 2026-12-22).
 * 남은 회차만으로 세액을 다시 계산하는 방식(재삼46014-1074가 따른 방식)은 97누13146이 배척했다.
 */
export function findDroppedSubPrior(
  priorGifts: readonly PriorGift[],
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift | undefined {
  return collectDroppedSubPriors(priorGifts, mostRecentGiftDate, giftDate, currentDonor)[0];
}

export type DropoutNeedsDirectInput = "farmland_partial";

/**
 * drop-out 뺄셈(직전 ⑦ − 탈락 ⑦)의 전제 — 탈락 회차 ⑦이 직전 회차 ⑦ 안에 그대로 들어 있음 — 가 깨졌는가.
 *   farmland_partial: 직전 회차가 일반 증여 회차인데 탈락 회차(같은 날 행 포함 — 행 순서 무관)에 §71 감면 농지(㉯ < 가액)가
 *     있다 — 직전 회차 ⑦에는 ㉯만, 탈락 회차 ⑦은 농지 전액 기준. 정할 해석이 없어 ⑧·⑫가 막는다.
 * 확인 필요(사용자 결정 대기, 2026-12-22): 탈락 회차가 합산한 더 이른 회차가 직전 회차 합산기간 밖인 겹쳐 쌓이지 않는 합산
 *   (예: 법규과-2208 5차 — 2011 회차 ⑦에 2003분)은 뺄셈이 과대(⑭ 0까지)다. 97누13146 문언(차례로 빼기)과 재산세과-602(각 회차
 *   산출세액 − 그 회차 납부세액공제의 합)가 다른 값을 낸다 — 지금은 종전 뺄셈 그대로.
 */
function dropoutPremiseBroken(
  priorGifts: readonly PriorGift[],
  dropped: PriorGift,
  mostRecentGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): DropoutNeedsDirectInput | undefined {
  if (isFarmlandRoundOn(priorGifts, mostRecentGiftDate, giftDate, currentDonor)) return undefined;
  const droppedRound = priorGifts.filter(
    (g) => g.giftDate === dropped.giftDate && isDropoutCandidateDonor(g, giftDate, currentDonor),
  );
  return droppedRound.some(isReducedFarmlandRow) ? "farmland_partial" : undefined;
}

/**
 * 증여자 사망 합산제외 회차 가운데 그 회차(roundGiftDate) 합산에 함께 들었던 것 — 서일46014-11750 곱셈 안분 대상.
 * 금번 증여일 전에 사망했고, 그 회차 증여일 당시에는 살아 있었으며(그 전 사망이면 그 회차 ⑦에 없음), 그 회차 합산기간 안·그보다 이전.
 */
function collectDeceasedDroppedPriors(
  priorGifts: readonly PriorGift[],
  roundGiftDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const current = parseISO(giftDate);
  const round = parseISO(roundGiftDate);
  return priorGifts.filter((g) => {
    if (g.specialTreatmentType !== undefined) return false;
    // 부부가 아닌 사망자는 그 회차(이번 증여자의 증여)에 합산됐을 수 없다
    if (!isAggregationDonor(g, currentDonor) || isDeceasedOtherPerson(g, giftDate)) return false;
    if (!g.donorDeceasedDate) return false;
    if (!isBefore(parseISO(g.donorDeceasedDate), current)) return false; // 금번 전 사망
    // 그 회차 증여일 당시 생존해야 그 회차 ⑦(부·모 합산)에 포함됨 — 그 전 사망이면 이미 제외돼
    // 곱셈안분 분모(gross)에 넣으면 ⑧ 과소 산정(서일46014-11750 '직전회차=합산' 전제 불성립).
    if (isBefore(parseISO(g.donorDeceasedDate), round)) return false;
    return (
      isWithinSec47Window(g.giftDate, round) && // 그 회차 합산에 포함됐던 회차
      g.giftDate < roundGiftDate // 그 회차보다 이전
    );
  });
}

// ============================================================
// 합산 결과 타입
// ============================================================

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
   * 만료 표시가 없으면 totalAdditionalSurcharge와 같다.
   */
  paidAdditionalSurcharge?: number;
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
   * drop-out(사망 합산제외 없음) 시 §58② 「가산한 증여재산의 과세표준」(법규과-2208 을설) — 금번 ⑤ 상한 전 값.
   * = 직전 회차 ⑤ − max(0, 탈락 행 가액 합 − 직전 회차 공제). `resolveEffectivePriorAggregation`이 min(금번 ⑤, max(0, ·)).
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
   * drop-out 시 가산재산 산출세액 ⑭ = matched[0].computedTax − 탈락한 직전 사전증여 computedTax.
   * 직전회차 전체값(totalComputedTax)이 아닌 그 회차의 순증 산출세액 (§58 ⑭ 정합).
   * drop-out 없으면 totalComputedTax와 동일.
   */
  marginalPriorComputedTax: number;
  /**
   * 증여자 사망 합산제외 (서일46014-11750): 사망으로 §47② 합산에서 빠진 prior가
   * 직전회차(matched[0])에 함께 합산됐던 경우 true → ⑧을 곱셈 안분으로 보정.
   * R-6 drop-out(뺄셈)과 배타 — gift-tax STEP 6.5에서 `if(deceased) else if(dropout)`.
   */
  priorRoundHadDeceasedExclusion: boolean;
  /**
   * 사망 안분 시 가산재산 산출세액 ⑧ = 직전회차 ⑦ × 생존(모)분 가액 / (생존분 + 사망제외분) gross.
   * 사망 제외 없으면 totalComputedTax와 동일.
   */
  deceasedMarginalComputedTax: number;
  /** 사망 안분 분자 = 생존 증여자(모)분 증여재산가액 (결과 echo). */
  deceasedSurvivingPriorAmount: number;
  /** 사망 안분 분모 = 부·모 합산 증여재산가액(gross) (결과 echo). */
  deceasedAggregationDenominator: number;
  /**
   * 가장 최근 합산 회차의 ⑤ = giftTaxBase (§58·§57 한도 산식 분자).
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
  breakdown: CalculationStep[];
  /** 다른 그룹 priorGifts 무시 안내 등 */
  warnings: string[];
}

// ============================================================
// 합산 함수
// ============================================================

/**
 * 동일인 §47 ② 합산 + §58·§57 한도 산식용 데이터 추출.
 *
 * @param priorGifts 사용자가 입력한 사전증여 전체
 * @param giftDate 금번 증여일 (10년 경과 필터링 기준)
 * @param currentDonor 금번 증여자 (그룹 일치 필터링 기준)
 */
export function aggregatePriorGiftsForGift(
  priorGifts: PriorGift[],
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorAggregationResult {
  // 날짜 비교 전부 parseISO(local 자정)로 통일 — new Date(UTC 자정)와 혼용 시
  // 사망 당일 경계가 타임존(KST)에서 오작동. CLAUDE.md "new Date 직접 호출 금지" 정책 부합.
  const current = parseISO(giftDate);
  // §47②: "해당 증여일 전 10년 이내에 동일인으로부터 받은 증여재산가액"
  // boundary = subYears(증여일, 10). 경계일 당일 포함, 전일 제외 (민법 §160②).
  // 수정: differenceInYears(만 연수 절사 버그) → isBefore(일 단위, 경계일 전일 제외).
  const boundary47 = subYears(current, 10);
  const matched: PriorGift[] = [];
  const otherGroupPriorGifts: PriorGift[] = [];
  const deceasedExcludedPriorGifts: PriorGift[] = [];
  const fiveYearExpired: PriorGift[] = [];
  const warnings: string[] = [];

  for (const gift of priorGifts) {
    // §30의5⑪·§30의6⑤: 조특법 특례 prior (specialTreatmentType 설정)는
    // §47② 일반 합산에서 제외 — 특례 스트림에서 기간무관 별도 합산됨.
    if (gift.specialTreatmentType !== undefined) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 조특법 특례(${gift.specialTreatmentType}) 적용 prior → §47② 일반 합산 제외, 특례 스트림에서 기간무관 합산됨 (§30의5⑪)`,
      );
      continue;
    }

    // 사전증여일이 boundary보다 이전이면 도과(10년 초과) → 제외
    if (isBefore(parseISO(gift.giftDate), boundary47)) continue;

    if (!gift.donor) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 증여자 미입력으로 §47 합산 제외`,
      );
      continue;
    }

    // 10년 안이어도 1999.1.1. 전 증여분은 종전 5년 — 합산·§53 후단 echo 모두에서 뺀다
    const expiredByAddendum = !isWithinSec47Window(gift.giftDate, current);

    if (!isAggregationDonor(gift, currentDonor)) {
      warnings.push(
        isSameDonorGroup(gift.donor, currentDonor)
          ? `사전증여 ${gift.giftDate} (증여자=${gift.donor}) — 이번 증여자와 다른 사람 → §47② 합산 제외, 별개 신고 대상`
          : `사전증여 ${gift.giftDate} (증여자=${gift.donor})는 현 증여자(${currentDonor})와 다른 동일인 그룹 — §47 합산 제외, 별개 신고 대상`,
      );
      if (!expiredByAddendum) otherGroupPriorGifts.push(gift);
      continue;
    }

    if (expiredByAddendum) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 1999.1.1. 전 증여분은 종전 합산기간 5년이 지나 §47② 합산과 §53 공제 한도에서 제외 (${GIFT.AGGREGATION_PERIOD_BEFORE_1999})`,
      );
      fiveYearExpired.push(gift);
      continue;
    }

    // 증여자 사망 합산제외 (재산-58·재삼46014-1228): 금번 증여일 전에 그 회차 증여자가
    // 사망하면 사망자 생전 증여재산은 §47② 합산 제외 (동일그룹이라도 사망분만 선별).
    // 사망일 ≥ 금번 증여일(증여 후 사망)은 무효 → 합산 유지.
    if (
      gift.donorDeceasedDate &&
      isBefore(parseISO(gift.donorDeceasedDate), current)
    ) {
      warnings.push(
        `사전증여 ${gift.giftDate} (증여자=${gift.donor}) — 증여자가 금번 증여일 전 사망(${gift.donorDeceasedDate}) → §47② 합산 제외 (재산-58·재삼46014-1228)`,
      );
      deceasedExcludedPriorGifts.push(gift);
      continue;
    }

    matched.push(gift);
  }

  // giftDate 내림차순: 첫 번째가 가장 최근
  matched.sort((a, b) => b.giftDate.localeCompare(a.giftDate));

  // §47② 임계: 동일인 10년 이내 증여재산가액 합계가 1천만원 미만이면 가산하지 않음.
  // 임계 미달 시 matched를 비워 totalAmount·§58 기납부세액공제(totalComputedTax·priorAddedTaxBase)·
  // §57 세대생략 한도 연계값을 일괄 무력화 (부분 잔존 시 §58에서 미가산분 세액이 공제되는 모순 방지).
  const rawAggregatedTotal = matched.reduce(
    (s, p) => s + priorAggregatedValue(p),
    0,
  );
  let belowThresholdExcludedAmount = 0;
  if (rawAggregatedTotal < GIFT.AGGREGATION_THRESHOLD) {
    if (matched.length > 0) {
      warnings.push(
        `동일인 10년 이내 사전증여 합계 ${rawAggregatedTotal.toLocaleString("ko-KR")}원 < 1천만원 → §47② 미달로 합산 제외 (기납부세액공제·세대생략 한도 연계값 무력화). 그 회차에서 받은 증여재산공제는 §53 후단 10년 한도에 들어가므로 「10년 내 기사용 공제」로 입력해야 합니다.`,
      );
      belowThresholdExcludedAmount = rawAggregatedTotal;
      matched.length = 0;
    }
  }

  const totalAmount = matched.reduce((s, p) => s + priorAggregatedValue(p), 0);
  const totalTaxPaid = matched.reduce((s, p) => s + p.giftTaxPaid, 0);
  const totalComputedTax = matched[0]?.computedTax ?? 0;
  const priorAddedTaxBase = matched[0]?.giftTaxBase ?? 0;

  // §58① 단서 — 가장 최근 합산 회차가 부과제척기간 만료로 부과되지 아니한 회차면 공제 ⑦은 만료 안 된 가장 최근 회차의 ⑦
  //   (같은 증여일 행끼리 만료 표시가 다르면 ⑧·⑫ `giftPriorTimeBarredIssue`가 막는다)
  let timeBarredCreditComputedTax: number | undefined;
  let timeBarredLatestRoundDate: string | undefined;
  let timeBarredSubstituteNeedsMarginal: boolean | undefined;
  if (matched[0]?.giftTaxTimeBarred === true) {
    timeBarredLatestRoundDate = matched[0].giftDate;
    const substitute = matched.find((p) => p.giftTaxTimeBarred !== true);
    timeBarredCreditComputedTax = substitute?.computedTax ?? 0;
    // 대신 쓰는 회차의 ⑦에 이번 합산에 들지 않은 회차(합산기간 밖 drop-out·사망 증여자)가 들어 있으면 그 몫을 뺄 근거가 없다 —
    //   ⑧·⑫ `giftPriorTimeBarredIssue`가 막는다(자동 안분 금지). 판정은 만료 회차가 아니라 대신 쓰는 회차 기준이다.
    timeBarredSubstituteNeedsMarginal =
      substitute !== undefined &&
      (collectDroppedSubPriors(priorGifts, substitute.giftDate, giftDate, currentDonor).length > 0 ||
        collectDeceasedDroppedPriors(priorGifts, substitute.giftDate, giftDate, currentDonor).length > 0);
    warnings.push(
      `사전증여 ${matched[0].giftDate} — 증여세 부과제척기간 만료로 부과되지 아니한 회차라 그 세액은 납부세액공제에서 뺍니다. ` +
        `§47② 합산은 그대로 합니다 (${GIFT.PRIOR_TAX_CREDIT_PROVISO})`,
    );
  }

  // R-6: 재차증여 체인 drop-out 감지 (대법원 97누13146 · 재산세과-421)
  //   직전회차(matched[0])가 그 자신의 사전증여를 합산했고, 그 사전증여가 금번 합산기간에서
  //   탈락한 경우 → matched[0].computedTax는 그 사전증여분을 포함 → 가산재산 산출세액 ⑭은 순증분으로 축소.
  let priorRoundHadDropout = false;
  let droppedSubPrior: PriorGift | undefined;
  let dropoutNeedsDirectInput: DropoutNeedsDirectInput | undefined;
  let marginalPriorComputedTax = totalComputedTax;
  const mostRecent = matched[0];
  if (mostRecent) {
    droppedSubPrior = findDroppedSubPrior(priorGifts, mostRecent.giftDate, giftDate, currentDonor);
    if (droppedSubPrior) {
      priorRoundHadDropout = true;
      dropoutNeedsDirectInput = dropoutPremiseBroken(
        priorGifts,
        droppedSubPrior,
        mostRecent.giftDate,
        giftDate,
        currentDonor,
      );
      marginalPriorComputedTax = Math.max(
        0,
        (mostRecent.computedTax ?? 0) - (droppedSubPrior.computedTax ?? 0),
      );
    }
  }

  // 증여자 사망 합산제외 — 곱셈 안분 marginal (서일46014-11750)
  //   사망으로 §47② 합산에서 빠진 prior가 직전회차(matched[0])에 함께 합산됐던 경우,
  //   ⑧ = 직전회차 ⑦ × 생존(모)분 가액 / (생존분 + 사망제외분) gross 가액.
  //   분모 = 부·모 합산 증여재산가액(gross) — 서일46014-11750 동결. R-6 뺄셈과 별개(STEP 6.5 배타).
  //   C4a 가드: 직전회차 본인이 사망자면 matched에서 제외돼 mostRecent 부재 → 분기 미진입.
  let priorRoundHadDeceasedExclusion = false;
  let deceasedMarginalComputedTax = totalComputedTax;
  let deceasedSurvivingPriorAmount = 0;
  let deceasedAggregationDenominator = 0;
  if (mostRecent) {
    const deceasedDropped = collectDeceasedDroppedPriors(priorGifts, mostRecent.giftDate, giftDate, currentDonor);
    if (deceasedDropped.length > 0) {
      priorRoundHadDeceasedExclusion = true;
      // 서일46014-11750 분모는 "부·모 합산 gross 증여재산가액" — 분자(생존분)도 동일 gross 기준으로
      // 통일해야 안분비 정합 (생존자가 감면농지 회차일 때 ㉯ 치환으로 분자만 축소되는 비대칭 방지).
      deceasedSurvivingPriorAmount = mostRecent.giftAmount; // 생존(모)분 gross 가액
      const deceasedSum = deceasedDropped.reduce((s, g) => s + g.giftAmount, 0);
      deceasedAggregationDenominator = deceasedSurvivingPriorAmount + deceasedSum;
      deceasedMarginalComputedTax =
        deceasedAggregationDenominator > 0
          ? safeMultiplyThenDivide(
              mostRecent.computedTax ?? 0,
              deceasedSurvivingPriorAmount,
              deceasedAggregationDenominator,
            )
          : (mostRecent.computedTax ?? 0);
    }
  }

  // §58② drop-out 가산 과세표준 (법규과-2208 을설 · 사용자 결정 K1 2026-12-11) — 사망 안분 분기는 resolveEffectivePriorAggregation(금번 §54는 안분 base에서 제외, 2026-12-19)
  //   직전 회차 신고 공제(역산)를 상증령 §46①1호(최초의 증여세과세가액부터 순차 공제)대로 탈락 행부터 배분하고,
  //   가산 행에 실제로 적용된 몫만 뺀다: 직전 ⑤ − max(0, 탈락 행 가액 합 − 직전 회차 공제).
  //   공제가 0 이상이면 대수적으로 min(직전 ⑤, 가산 행 가액 합)과 같다 — 탈락 행 가액은 공제 부호 판정에만 영향.
  let dropoutPriorAddedTaxBase: number | undefined;
  let dropoutPriorRoundDeduction: number | undefined;
  if (mostRecent && priorRoundHadDropout && !priorRoundHadDeceasedExclusion) {
    const droppedSum = collectDroppedSubPriors(priorGifts, mostRecent.giftDate, giftDate, currentDonor).reduce(
      (s, p) => s + priorAggregatedValue(p),
      0,
    );
    const prevTaxBase = mostRecent.giftTaxBase ?? 0;
    dropoutPriorRoundDeduction = droppedSum + totalAmount - prevTaxBase;
    dropoutPriorAddedTaxBase = prevTaxBase - Math.max(0, droppedSum - dropoutPriorRoundDeduction);
  }

  const totalAdditionalSurcharge = matched.reduce(
    (s, p) => s + (p.additionalGenerationSkipSurcharge ?? 0),
    0,
  );
  // 부과제척기간 만료로 부과되지 아니한 회차의 할증세액은 「납부한」 할증과세액이 아니다(상증령 §46의3② — §58① 단서와 같은 취지)
  const paidAdditionalSurcharge = matched
    .filter((p) => p.giftTaxTimeBarred !== true)
    .reduce((s, p) => s + (p.additionalGenerationSkipSurcharge ?? 0), 0);
  const nonParentLinealAmount =
    getDonorGroup(currentDonor) === "B" ? totalAmount : 0;
  const nonParentLinealPre2016Amount =
    getDonorGroup(currentDonor) === "B"
      ? matched
          .filter((p) => p.giftDate < "2016-01-01")
          .reduce((s, p) => s + priorAggregatedValue(p), 0)
      : 0;

  const breakdown: CalculationStep[] = matched.map((p) => ({
    label:
      p.farmlandReductionApplied && p.farmlandTaxablePortion != null
        ? `§47 합산 (${p.giftDate}, 증여자=${p.donor}, ${farmlandAggregationExclusionLawRef(giftDate)} 농지 과세부분 ㉯)`
        : `§47 합산 (${p.giftDate}, 증여자=${p.donor})`,
    amount: priorAggregatedValue(p),
    lawRef: GIFT.AGGREGATION_SAME_PERSON,
  }));

  return {
    matchedPriorGifts: matched,
    totalAmount,
    totalTaxPaid,
    totalComputedTax,
    ...(timeBarredCreditComputedTax !== undefined
      ? { timeBarredCreditComputedTax, timeBarredLatestRoundDate, timeBarredSubstituteNeedsMarginal }
      : {}),
    paidAdditionalSurcharge,
    priorRoundHadDropout,
    droppedSubPrior,
    ...(dropoutNeedsDirectInput !== undefined && !priorRoundHadDeceasedExclusion ? { dropoutNeedsDirectInput } : {}),
    dropoutPriorAddedTaxBase,
    dropoutPriorRoundDeduction,
    marginalPriorComputedTax,
    priorRoundHadDeceasedExclusion,
    deceasedMarginalComputedTax,
    deceasedSurvivingPriorAmount,
    deceasedAggregationDenominator,
    priorAddedTaxBase,
    totalAdditionalSurcharge,
    nonParentLinealAmount,
    nonParentLinealPre2016Amount,
    belowThresholdExcludedAmount,
    otherGroupPriorGifts,
    deceasedExcludedPriorGifts,
    fiveYearExpired,
    breakdown,
    warnings,
  };
}

// 가산재산 산출세액·과표 보정(사망 안분 / R-6 drop-out / §58① 단서) — gift-prior-effective.ts로 분리(파일 크기 정책)
export { resolveEffectivePriorAggregation, resolveMarginalPriorAggregation } from "./gift-prior-effective";

// ============================================================
// 도출 헬퍼 — wasGenerationSkip 자동 도출 (PriorGift.wasGenerationSkip 미입력 시)
// ============================================================

export function resolveWasGenerationSkip(
  donor: GiftDonorRelation | undefined,
  explicit: boolean | undefined,
): boolean {
  if (explicit !== undefined) return explicit;
  return donor === "grandparent";
}
