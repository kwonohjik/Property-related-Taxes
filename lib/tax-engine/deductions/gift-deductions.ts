/**
 * 증여재산공제 (상증법 §53·§53의2)
 *
 * 관계별 한도 (10년 통산 · 현행) — 증여일별 값은 `resolveGiftDeductionRule`(단일 소스):
 *   배우자              : 600,000,000원
 *   직계존속 (성년)     : 50,000,000원
 *   직계존속 (미성년)   : 20,000,000원
 *   직계비속            : 50,000,000원
 *   기타친족            : 10,000,000원
 *
 * 혼인·출산 증여재산공제 (§53의2):
 *   혼인·출산일 전후 2년 이내 부모로부터 받은 증여 합산 최대 1억원
 *   (기존 직계존속 10년 한도와 별도 적용)
 *
 * 공제 계산:
 *   잔여공제 = max(0, 관계별한도 - 10년내기사용공제)
 *   실제 공제 = min(잔여공제, 합산 증여재산가액 − 합산 사전증여 중 당시 미공제분(`priorUndeductedAmount`))
 *
 * 동시증여(상증령 §46①1호·2호, 교재 방식 — 2026-12-01 H-1 번복):
 *   공제_i = D_i + floor(R_i × V_i / ΣV), 캡 ≤ V_i − 당시 미공제분
 *     V_i = 합산 후 증여세과세가액, D_i = 합산되는 사전증여 때 이미 받은 공제(시기가 다르면 최초부터 순차 공제),
 *     R_i = 한도 − 기사용 − D_i (동시증여분에 안분할 잔여 한도)
 *   캡 초과분 재배분(2026-12-01 사용자 결정 — 해석 근거 확인 필요): 캡(V_i)에 걸려 못 쓴 안분 몫은
 *     같은 풀(같은 관계 한도 공유 동시증여) 상대 건에 V 비율로 다시 안분 — 더 이상 캡에 안 걸릴 때까지 반복(water-filling)
 *
 * 과세최저한(§55② — 증여일 2004.1.1.부터 50만원, 그 전 20만원)은 이 파일이 아니라 공용 헬퍼 `tax-base-minimum.ts`.
 */

import { GIFT } from "../legal-codes";
import { isWithinSec47Window } from "../gift-prior-aggregation";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { parseISO } from "../utc-date";
import { priorMarriageBirthReapplyStep } from "./gift-prior-marriage-birth";
import type { PriorMarriageBirthReapply } from "./gift-prior-marriage-birth";
import type {
  CalculationStep,
  DonorRelation,
  GiftApportionment,
  GiftDeductionInput,
  GiftDeductionResult,
} from "../types/inheritance-gift.types";

// ============================================================
// 관계별 공제 한도 (10년 통산)
// ============================================================

/**
 * §53 관계별 공제 한도(10년 통산) — **현행(2016.1.1.~) 값**. 증여재산공제 계산은 `resolveGiftDeductionRule`을 쓴다.
 * §45의5② 한도 패널(`specific-corp.ts`)만 이 맵을 직접 쓴다(§45의5는 2020.2.11. 전 증여를 차단한다) —
 * 수증자별 §53 구분이 갈릴 때 값을 따로 정의하면 두 개의 진실이 생긴다.
 */
export const GIFT_DEDUCTION_LIMIT: Record<DonorRelation, number> = {
  spouse:                   600_000_000,
  lineal_ascendant_adult:    50_000_000,
  lineal_ascendant_minor:    20_000_000,
  lineal_descendant:         50_000_000,
  other_relative:            10_000_000,
  // §53 열거 밖 — 공제 없음. 이 0이 곧 「제4호로 접지 않는다」의 본체다.
  none:                               0,
};

/** 혼인·출산 공제 최대 한도 (§53의2): 1억원 */
const MARRIAGE_BIRTH_MAX = 100_000_000;

/** 이번 회차 혼인·출산 공제 합계 행 라벨 — 앞 회차 재차감이 있으면 「이번 회차 혼인·출산 공제」로 바꿔 쓴다 */
const MARRIAGE_BIRTH_TOTAL_LABEL = "혼인·출산 공제 합계 (최대 1억, 직계존속 한정)";

// ============================================================
// 증여일별 §53·§53의2 규칙 (단일 소스) — docs/00-pm/gift-deduction-by-year.plan.md §1
//   각 개정은 「시행 이후 상속이 개시되거나 증여받는 분부터」 — 기준일은 증여일(상속은 각 사전증여일).
//   경계는 ISO 문자열 비교. 1997.1.1. 전(구 상속세법)은 확인하지 않았다 — 1997년 규칙을 적용한다
//   (증여세 마법사의 금번 증여일은 ⑧·⑫가 2000.1.1. 전을 차단하고, 상속의 사전증여일만 닿는다).
// ============================================================

/** 배우자 5억 → 3억 (법률 제6780호) */
const SPOUSE_300M_FROM = "2003-01-01";
/** 배우자 3억 → 6억 */
const SPOUSE_600M_FROM = "2008-01-01";
/** 직계존속(2호)·직계비속(3호) 분리, 직계존속 5천만(미성년 2천만) */
const LINEAL_SPLIT_FROM = "2014-01-01";
/** 직계비속 5천만 · 기타친족 1천만 */
const DESCENDANT_50M_FROM = "2016-01-01";
/** §53의2 혼인·출산 공제 시행 (법률 제19932호 부칙 §3) */
export const MARRIAGE_BIRTH_FROM = "2024-01-01";

const ISO_DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

export interface GiftDeductionRule {
  /** 관계별 한도 (10년 통산 · 1999.1.1. 전 증여분은 5년) */
  limits: Record<DonorRelation, number>;
  /** 직계존속·직계비속이 같은 호(「직계존비속」)인가 — 2014.1.1. 전 */
  linealMerged: boolean;
  /** §53의2 혼인·출산 공제가 있는가 */
  marriageBirth: boolean;
}

/** §53의2 적용 시기 — 빈 값은 false */
export function isMarriageBirthEraDate(giftDate: string): boolean {
  return giftDate >= MARRIAGE_BIRTH_FROM;
}

/** 법률 제6780호 부칙 §10이 닿는 증여일(배우자 한도 3억 기간) */
export function isSpouseTransitionDate(giftDate: string): boolean {
  return giftDate >= SPOUSE_300M_FROM && giftDate < SPOUSE_600M_FROM;
}

/**
 * 증여일의 §53 규칙. 날짜가 비었거나 형식이 아니면 던진다 — 어느 시기의 한도인지 알 수 없다
 * (현행 값으로 되메우지 않는다). 입력 중인 화면 헬퍼는 호출 전에 날짜를 확인한다.
 */
export function resolveGiftDeductionRule(giftDate: string): GiftDeductionRule {
  if (!ISO_DATE_PREFIX.test(giftDate)) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_DATE,
      "증여재산공제 한도를 정할 증여일(YYYY-MM-DD)이 없습니다.",
    );
  }
  const linealMerged = giftDate < LINEAL_SPLIT_FROM;
  const before2016 = giftDate < DESCENDANT_50M_FROM;
  const limits: Record<DonorRelation, number> = { ...GIFT_DEDUCTION_LIMIT };
  if (isSpouseTransitionDate(giftDate)) limits.spouse = 300_000_000;
  else if (giftDate < SPOUSE_300M_FROM) limits.spouse = 500_000_000;
  if (linealMerged) {
    limits.lineal_ascendant_adult = 30_000_000;
    limits.lineal_ascendant_minor = 15_000_000;
  }
  if (before2016) {
    limits.lineal_descendant = 30_000_000;
    limits.other_relative = 5_000_000;
  }
  return { limits, linealMerged, marriageBirth: isMarriageBirthEraDate(giftDate) };
}

/**
 * 두 관계가 §53의 **같은 호**인가 — 판정 기준은 금번 증여일의 호 구성이다(Q-1).
 * 직계존속 성년·미성년은 항상 같은 호, 2014.1.1. 전에는 직계비속도 같은 호.
 */
export function isSameDeductionClause(
  a: DonorRelation,
  b: DonorRelation,
  currentGiftDate: string,
): boolean {
  const merged = resolveGiftDeductionRule(currentGiftDate).linealMerged;
  const clause = (r: DonorRelation): string => {
    if (r === "lineal_ascendant_adult" || r === "lineal_ascendant_minor") return "lineal_ascendant";
    if (r === "lineal_descendant" && merged) return "lineal_ascendant";
    return r;
  };
  return clause(a) === clause(b);
}

/**
 * 관계별 한도. 2003~2007 배우자는 법률 제6780호 부칙 §10에 따라 max(3억, 2002.12.31. 이전 배우자 증여에서
 * 받은 공제)다(Q-2). 그 공제액은 종전 한도 5억을 넘을 수 없다.
 */
export function relationDeductionLimit(
  relation: DonorRelation,
  giftDate: string,
  spouseDeductedBefore2003?: number,
): number {
  const limit = resolveGiftDeductionRule(giftDate).limits[relation];
  if (relation !== "spouse" || !isSpouseTransitionDate(giftDate)) return limit;
  const formerLimit = resolveGiftDeductionRule("2002-12-31").limits.spouse;
  return Math.max(limit, Math.min(spouseDeductedBefore2003 ?? 0, formerLimit));
}

/** 순차 공제 대상 1건 — `donorRelation`은 §53 관계(수증자 관점) */
export interface SequentialDeductionRow {
  giftDate: string;
  donorRelation: DonorRelation;
  giftAmount: number;
  /**
   * 그 증여가 실제로 받은 공제 합계(과세표준이 명시된 사전증여 — 가액 − 과세표준)를 이 행 §53 공제의 상한으로 쓴다.
   * §53 후단은 「그 증여를 받기 전 10년 이내에 공제받은 금액(§53의2 공제분 제외)」을 빼므로 실제로 덜 받은 회차가 규칙값만큼
   * 한도를 쓰면 안 된다. 다만 이 합계에는 §53의2 공제·§55① 감정평가 수수료가 섞일 수 있어 그대로 쓰지 않고, 규칙값과 작은 쪽.
   */
  deductionCap?: number;
}

/**
 * 한 수증자의 여러 증여에 §53 공제를 **날짜순**으로 적용한다 (상증령 §46①1호 · 상속 사전증여용).
 * 각 증여일의 한도에서, 그 증여 전 합산기간(10년 · 1999.1.1. 전 증여분 5년) 안의 같은 호 공제를 뺀다.
 * 같은 날은 입력 순서. 증여일이 비어 있는 행은 공제 0(입력 중인 화면).
 *
 * @returns 입력 순서와 같은 공제액 배열
 */
export function sequentialRelationDeductions(rows: SequentialDeductionRow[]): number[] {
  return sequentialRelationDeductionsWithRemaining(rows).deductions;
}

/**
 * `sequentialRelationDeductions`와 같은 순차 공제 + 각 행 앞에 남은 §53 한도(그 행 증여일 한도 − 앞 행들이 쓴 같은 호 공제, 가액·상한
 * 적용 전). 과세표준 명시 행이 당시 받은 공제를 입력으로 설명할 수 있는지 판정할 때 쓴다(`prior-gift-window-caps.ts`).
 * 증여일이 비어 있는 행의 남은 한도는 0.
 * @param apportionSameDate 같은 날·같은 호 행은 입력 순서가 아니라 가액 비율로 나눈다(상증령 §46①2호) — 증여세 합산만 쓴다.
 *   상속세 사전증여는 같은 날 앞 행까지만 따로 합산해 세액을 구하므로(`derivePriorGiftTaxBase`) 입력 순서 공제가 전제다.
 */
export function sequentialRelationDeductionsWithRemaining(
  rows: readonly SequentialDeductionRow[],
  apportionSameDate = false,
): {
  deductions: number[];
  remaining: number[];
} {
  const deductions = rows.map(() => 0);
  const remainingBefore = rows.map(() => 0);
  const order = rows
    .map((_, i) => i)
    .filter((i) => rows[i].giftDate)
    .sort((a, b) => rows[a].giftDate.localeCompare(rows[b].giftDate));
  const remainingFor = (i: number, before: readonly number[]) => {
    const row = rows[i];
    const ref = parseISO(row.giftDate);
    const used = before
      .filter(
        (j) =>
          isWithinSec47Window(rows[j].giftDate, ref) &&
          isSameDeductionClause(rows[j].donorRelation, row.donorRelation, row.giftDate),
      )
      .reduce((s, j) => s + deductions[j], 0);
    return Math.max(0, relationDeductionLimit(row.donorRelation, row.giftDate) - used);
  };
  const capacityOf = (i: number) => Math.max(0, Math.min(rows[i].giftAmount, rows[i].deductionCap ?? Infinity));
  const settled = new Set<number>();
  order.forEach((i, position) => {
    if (settled.has(i)) return;
    const group = apportionSameDate
      ? order.filter(
          (j) =>
            rows[j].giftDate === rows[i].giftDate &&
            isSameDeductionClause(rows[j].donorRelation, rows[i].donorRelation, rows[i].giftDate),
        )
      : [i];
    const before = apportionSameDate ? order.filter((j) => rows[j].giftDate < rows[i].giftDate) : order.slice(0, position);
    for (const j of group) {
      settled.add(j);
      remainingBefore[j] = remainingFor(j, before);
    }
    if (group.length === 1) {
      deductions[i] = Math.min(capacityOf(i), remainingBefore[i]);
      return;
    }
    const shares = allocatePool(
      group.map((j) => ({ value: rows[j].giftAmount, priorDeduction: 0, remaining: remainingBefore[j], capacity: capacityOf(j) })),
    ).final;
    group.forEach((j, k) => (deductions[j] = Math.min(shares[k], capacityOf(j))));
    // 원 미만 절사로 남은 몫 — 입력 배열에서 앞선 행이 받는다
    let rest = Math.min(...group.map((j) => remainingBefore[j])) - group.reduce((s, j) => s + deductions[j], 0);
    for (const j of group) {
      const extra = Math.max(0, Math.min(rest, capacityOf(j) - deductions[j]));
      deductions[j] += extra;
      rest -= extra;
    }
  });
  return { deductions, remaining: remainingBefore };
}

// ============================================================
// 동시증여 풀 안분 + 캡 초과분 재배분 (상증령 §46①2호)
// ============================================================

/** 같은 한도 풀 구성원 — 합산 후 과세가액 V·순차 공제 D·안분 대상 잔여한도 R·더 받을 수 있는 여유 (§46①1호·2호) */
interface PoolMember {
  value: number;
  priorDeduction: number;
  remaining: number;
  capacity: number;
}

/** D = min(합산 사전증여 P − 미공제분 N, 한도 − U), R = 한도 − U − D, 여유 = V − N − D, P = V − 금번 순 과세가액 */
function toPoolMember(
  limit: number,
  value: number,
  currentNet: number,
  priorUsed: number,
  undeducted: number,
): PoolMember {
  const remainingLimit = Math.max(0, limit - priorUsed);
  const priorDeduction = Math.min(Math.max(0, value - currentNet - undeducted), remainingLimit);
  return {
    value,
    priorDeduction,
    remaining: remainingLimit - priorDeduction,
    capacity: Math.max(0, value - undeducted - priorDeduction),
  };
}

/** floor(R × V / 분모) — BigInt로 2^53 초과 정밀도 보장 (Math.round 금지) */
function floorShare(remaining: number, value: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number(
    (BigInt(Math.trunc(remaining)) * BigInt(Math.trunc(value))) / BigInt(Math.trunc(denominator)),
  );
}

/**
 * 풀 안분 + 캡 초과분 재배분(water-filling).
 *   1차: 구성원 i 몫 = floor(R_i × V_i / ΣV). 몫이 여유(V_i − N_i − D_i)를 넘는 건은 캡 — 여유만큼만 쓰고 확정.
 *   재배분: 캡 확정 건의 실사용(여유)을 각 건의 R_i에서 빼고, 분모에서 그 건의 V를 빼 남은 건에 다시 안분.
 *           새로 캡에 걸리는 건이 없을 때까지 반복(R_i가 건마다 달라도 각 건 자기 R_i 기준, 동시 확정이라 순서 무관).
 * @returns initial = 1차 몫, final = 확정 몫(캡 건은 캡에 걸린 라운드의 몫, 1차 몫 이상 — 공제는 min(V, D + final))
 */
function allocatePool(members: PoolMember[]): { initial: number[]; final: number[] } {
  const initial: number[] = [];
  const final: number[] = [];
  const settled = members.map(() => false);
  let used = 0;
  for (let round = 0; ; round++) {
    const active = members.map((_, i) => i).filter((i) => !settled[i]);
    if (active.length === 0) break;
    const denominator = active.reduce((sum, i) => sum + members[i].value, 0);
    const shares = new Map(
      active.map((i) => [i, floorShare(Math.max(0, members[i].remaining - used), members[i].value, denominator)]),
    );
    if (round === 0) for (const i of active) initial[i] = shares.get(i)!;
    const capped = active.filter((i) => shares.get(i)! > members[i].capacity);
    for (const i of capped) {
      final[i] = shares.get(i)!;
      settled[i] = true;
      used += members[i].capacity;
    }
    if (capped.length === 0) {
      for (const i of active) final[i] = shares.get(i)!;
      break;
    }
  }
  // R_i가 건마다 다른(U 입력 불일치) 풀에서는 풀 공통 used 때문에 후속 라운드 몫이 1차 몫보다 작아질 수 있다.
  // 재배분은 상대 건이 못 쓴 몫을 받는 것이라 1차 몫 밑으로 내리지 않는다(재배분액 ≥ 0).
  for (const i of final.keys()) final[i] = Math.max(final[i], initial[i]);
  return { initial, final };
}

// ============================================================
// 관계별 공제 계산
// ============================================================

/** 당시 미공제분 때문에 공제가 줄 때만 breakdown에 넣는 행 — 결과 화면 안내가 이 라벨로 찾는다 */
export const DEDUCTIBLE_VALUE_STEP_LABEL = "공제 대상 증여가액";

/**
 * 관계별 기본 공제 (§53)
 *
 * @param input 증여공제 입력
 * @param grossGiftValue 증여재산가액 (평가 후 총액)
 * @param giftDate 금번 증여일 — 한도·호 구성의 기준
 */
export function calcRelationDeduction(
  input: GiftDeductionInput,
  grossGiftValue: number,
  giftDate: string,
  /**
   * 현재(금번) 증여 순 과세가액. grossGiftValue(=10년 합산 후)와의 차 = 합산되는 사전증여 P_i.
   * P_i는 §46①1호 순차 공제로 D_i를 먼저 가져가고, 나머지 한도만 §46①2호로 안분된다.
   * 미지정 시 grossGiftValue로 폴백(P_i=0 — 사전증여 없는 단위테스트·회귀 호환).
   */
  currentNetGiftValue: number = grossGiftValue,
  /** 합산 사전증여 중 그때 공제받지 못한 금액 — 이번 공제 대상이 아니다 (`priorUndeductedAmount`) */
  priorUndeducted: number = 0,
): { relationDeduction: number; breakdown: CalculationStep[]; apportionment?: GiftApportionment } {
  const limit = relationDeductionLimit(input.donorRelation, giftDate, input.spouseDeductedBefore2003);
  const transitionRaised = limit > resolveGiftDeductionRule(giftDate).limits[input.donorRelation];
  const priorUsed = input.priorUsedDeduction ?? 0;

  // 잔여 공제 가능액
  const remaining = Math.max(0, limit - priorUsed);

  const breakdown: CalculationStep[] = [
    {
      label: `증여재산공제 한도 (${getDonorRelationLabel(input.donorRelation)})`,
      amount: limit,
      lawRef: transitionRaised ? GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA : GIFT.GIFT_DEDUCTION,
      ...(transitionRaised
        ? { note: "2002.12.31. 이전 배우자 증여에서 받은 공제가 3억원을 넘어 그 금액까지" }
        : {}),
    },
    {
      label: "10년 내 기사용 공제",
      amount: -priorUsed,
      note: "이 건에 합산되지 않는 증여분",
    },
    { label: "잔여 공제 가능액", amount: remaining },
  ];

  // §53 후단 「해당 증여가액에서 공제받을 금액」 — 당시 미공제분은 다시 공제하지 않는다
  const deductibleValue = Math.max(0, grossGiftValue - priorUndeducted);
  if (deductibleValue < Math.min(remaining, grossGiftValue)) {
    breakdown.push({
      label: DEDUCTIBLE_VALUE_STEP_LABEL,
      amount: deductibleValue,
      note: `합산 과세가액 ${grossGiftValue.toLocaleString("ko-KR")}원 − 합산 사전증여 중 당시 공제받지 못한 ${priorUndeducted.toLocaleString("ko-KR")}원`,
      lawRef: GIFT.GIFT_DEDUCTION,
    });
  }

  // 상증령 §46①2호 — 동시증여 안분: §53 같은 호(증여일 기준) 동시증여만 분모에 합산
  const sameGroup = (input.simultaneousGifts ?? []).filter(
    (g) => isSameDeductionClause(g.donorRelation, input.donorRelation, giftDate) && g.taxableValue > 0,
  );

  let relationDeduction: number;
  let apportionment: GiftApportionment | undefined;

  if (sameGroup.length === 0) {
    // 단건(회귀 경로): 실제 공제액 = min(잔여, 증여재산가액)
    relationDeduction = Math.min(remaining, deductibleValue);
  } else {
    // §46①1호 — 이 건에 합산되는 사전증여 P_i는 시기가 다르므로 최초 증여세과세가액부터 순차 공제된다.
    //   그때 받은 공제 D_i = min(P_i, 한도 − 기사용). (실제 받은 총합은 순서와 무관하게 min(한도, 전체 사전증여가액))
    // §46①2호 — 동시증여분에는 남은 한도 R_i = 한도 − 기사용 − D_i 를 합산 후 과세가액 V_i 비율로 안분
    const self = toPoolMember(limit, grossGiftValue, currentNetGiftValue, priorUsed, priorUndeducted);
    const priorDeduction = self.priorDeduction;
    const apportionTarget = self.remaining;
    const denominator = sameGroup.reduce((s, g) => s + g.taxableValue, grossGiftValue);
    // 캡 초과분 재배분은 피어의 D_j·R_j를 도출할 입력(금번 순 과세가액·U_j)이 모두 있을 때만 — 없으면 1차 안분만(종전 동작)
    const poolComplete = sameGroup.every(
      (g) => g.currentTaxableValue !== undefined && g.priorUsedDeduction !== undefined,
    );
    const apportioned = floorShare(apportionTarget, grossGiftValue, denominator);
    let finalShare = apportioned;
    if (poolComplete) {
      const pool = [
        self,
        ...sameGroup.map((g) =>
          toPoolMember(limit, g.taxableValue, g.currentTaxableValue!, g.priorUsedDeduction!, g.priorUndeductedAmount ?? 0),
        ),
      ];
      finalShare = allocatePool(pool).final[0];
    }
    const redistributed = finalShare - apportioned;
    // 과세가액 캡 (공제 합이 합산 후 과세가액 초과 시 전액)
    relationDeduction = Math.min(priorDeduction + finalShare, deductibleValue);
    apportionment = {
      denominator,
      currentTaxableValue: grossGiftValue,
      priorDeduction,
      remainingLimit: apportionTarget,
      apportionedAmount: apportioned,
      ...(redistributed !== 0 ? { redistributedAmount: redistributed } : {}),
      // 안분이 실제로 공제를 제한(D + 안분액 < 합산 후 과세가액)하면 실효, 아니면 각자 전액
      binding: priorDeduction + finalShare < deductibleValue,
    };
    if (priorDeduction > 0) {
      breakdown.push({
        label: "합산 사전증여 때 받은 공제 (순차 공제)",
        amount: priorDeduction,
        lawRef: GIFT.SEQUENTIAL_DEDUCTION,
      });
    }
    breakdown.push({
      label: "동시증여 안분",
      amount: apportioned,
      note: `${apportionTarget.toLocaleString("ko-KR")} × ${grossGiftValue.toLocaleString("ko-KR")} ÷ ${denominator.toLocaleString("ko-KR")}`,
      lawRef: GIFT.SIMULTANEOUS_APPORTIONMENT,
    });
    if (redistributed !== 0) {
      breakdown.push({
        label: "캡 초과분 재배분",
        amount: redistributed,
        note: "같은 한도를 공유하는 동시증여 상대 건이 과세가액 한도로 못 쓴 몫을 V 비율로 다시 안분 (해석 근거 확인 필요)",
        lawRef: GIFT.SIMULTANEOUS_APPORTIONMENT,
      });
    }
    // 캡이 실제로 걸린 경우만 — 순차 + 안분 + 재배분 + 캡 행의 합이 「증여재산공제 적용액」과 같도록 맞춘다
    const capAdjustment = relationDeduction - (priorDeduction + finalShare);
    if (capAdjustment < 0) {
      breakdown.push({
        label: "과세가액 한도 적용",
        amount: capAdjustment,
        note: `공제 대상 증여가액 ${deductibleValue.toLocaleString("ko-KR")}원 초과분 차감`,
      });
    }
  }

  breakdown.push({
    label: "증여재산공제 적용액",
    amount: relationDeduction,
    lawRef: GIFT.GIFT_DEDUCTION,
  });

  return { relationDeduction, breakdown, apportionment };
}

/**
 * §53의2 적용 대상 관계 판정
 *
 * §53의2①②는 "직계존속으로부터" 증여받은 경우에만 적용.
 * 배우자·직계비속·기타친족 증여는 비적격.
 */
export function isMarriageBirthEligibleRelation(relation: DonorRelation): boolean {
  return relation === "lineal_ascendant_adult" || relation === "lineal_ascendant_minor";
}

/**
 * 혼인·출산 증여재산공제 (§53의2)
 *
 * 적용 요건:
 *   - 증여자가 직계존속이어야 함 (§53의2① "직계존속으로부터" 명문)
 *   - 혼인·출산 합산 통합한도 1억원 (§53의2③)
 *   - §53 관계공제와 별도 적용 (별개 한도)
 *   - §53의2③ 수증자 통산 기공제액 차감: 잔여 = max(0, 1억 − priorUsedMarriageBirthDeduction)
 *
 * @param donorRelation   증여자-수증자 관계 — 직계존속일 때만 적용
 * @param grossGiftValue  합산 증여재산가액 (과세가액 상한 캡 적용용)
 * @param marriageExemption 혼인공제 금액 (≤ 1억)
 * @param birthExemption    출산공제 금액 (≤ 1억)
 * @param priorUsedMarriageBirthDeduction §53의2③ 기공제 누계액 — 미입력 시 0 (기존 동작 보존)
 * @param simultaneousGifts §46①2호 동시증여 — 같은 직계존속 동시증여 시 1억 한도 안분 (Phase 2)
 * @param currentNetGiftValue 안분 분자·분모 기준 = 현재 순 과세가액 (미지정 시 grossGiftValue 폴백)
 */
export function calcMarriageBirthDeduction(
  donorRelation: DonorRelation,
  grossGiftValue: number,
  marriageExemption?: number,
  birthExemption?: number,
  priorUsedMarriageBirthDeduction?: number,
  simultaneousGifts?: GiftDeductionInput["simultaneousGifts"],
  currentNetGiftValue: number = grossGiftValue,
): { deduction: number; breakdown: CalculationStep[]; apportionedLimit?: number } {
  // §53의2 게이트: 직계존속 증여가 아니면 공제 불가
  if (!isMarriageBirthEligibleRelation(donorRelation)) {
    return { deduction: 0, breakdown: [] };
  }

  const marriage = Math.max(0, Math.min(marriageExemption ?? 0, MARRIAGE_BIRTH_MAX));
  const birth = Math.max(0, Math.min(birthExemption ?? 0, MARRIAGE_BIRTH_MAX));

  // §53의2③ 수증자 통산 기공제 차감
  const priorUsedMB = priorUsedMarriageBirthDeduction ?? 0;
  // 잔여 한도: max(0, 1억 − min(기공제, 1억)) — 기공제가 1억 초과해도 음수 방지
  const remainingMBLimit = Math.max(0, MARRIAGE_BIRTH_MAX - Math.min(priorUsedMB, MARRIAGE_BIRTH_MAX));

  // 상증령 §46①2호 — 동시증여 시 잔여 1억 한도도 §53과 동일 과세가액 비율 안분 (직계존속 동시증여만).
  // window 자격: 혼인/출산 2년 window는 수증자 기준(혼인일 전후 2년)이고 동시증여는 같은 날이므로,
  //   현재 증여가 window 내(혼인/출산공제 요청)이면 같은 날 직계존속 동시증여도 전부 window 내 →
  //   분모는 §53과 동일(전부 1억 한도 공유). 단, 같은 날에 window 밖 직계존속 증여가 섞이는 케이스는
  //   현 입력 구조(window 플래그 없음)로 구분 불가 — 미지원(전부 window 내 가정).
  const sameGroup = (simultaneousGifts ?? []).filter(
    (g) => g.donorRelation === donorRelation && g.taxableValue > 0,
  );
  let effectiveMBLimit = remainingMBLimit;
  let apportionedLimit: number | undefined;
  let mbDenominator = currentNetGiftValue;
  if (sameGroup.length > 0) {
    // §53의2는 §53과 달리 금번 순 과세가액 기준 안분(Q-1 — 교재 사례 없음, 현행 유지). 피어도 금번 순 과세가액으로.
    mbDenominator = sameGroup.reduce((s, g) => s + (g.currentTaxableValue ?? g.taxableValue), currentNetGiftValue);
    effectiveMBLimit =
      mbDenominator > 0
        ? Number(
            (BigInt(Math.trunc(remainingMBLimit)) * BigInt(Math.trunc(currentNetGiftValue))) /
              BigInt(Math.trunc(mbDenominator)),
          )
        : 0;
    apportionedLimit = effectiveMBLimit;
  }

  // 혼인 + 출산 합산 후 (안분된) 잔여 한도 적용 (§53의2③ + §46①2호)
  const combinedMax = Math.min(marriage + birth, effectiveMBLimit);

  // 합산 증여재산가액 상한 캡 — totalDeduction이 과세가액 초과 방지
  const deduction = Math.min(combinedMax, Math.max(0, grossGiftValue));

  if (deduction <= 0) {
    return { deduction: 0, breakdown: [] };
  }

  const breakdown: CalculationStep[] = [];

  if (marriage > 0) {
    breakdown.push({ label: "혼인 증여재산공제", amount: marriage, lawRef: GIFT.MARRIAGE_DEDUCTION });
  }
  if (birth > 0) {
    breakdown.push({ label: "출산 증여재산공제", amount: birth, lawRef: GIFT.MARRIAGE_DEDUCTION });
  }
  // 기공제 차감이 있는 경우에만 breakdown에 명시 표시
  if (priorUsedMB > 0) {
    breakdown.push({
      label: "§53의2③ 기사용 공제 (수증자 통산)",
      amount: -priorUsedMB,
      lawRef: GIFT.MARRIAGE_CUMULATIVE_LIMIT,
    });
    breakdown.push({
      label: "잔여 공제 가능액",
      amount: remainingMBLimit,
      lawRef: GIFT.MARRIAGE_CUMULATIVE_LIMIT,
    });
  }
  if (apportionedLimit !== undefined) {
    breakdown.push({
      label: "혼인·출산공제 동시증여 안분",
      amount: apportionedLimit,
      note: `${remainingMBLimit.toLocaleString("ko-KR")} × ${currentNetGiftValue.toLocaleString("ko-KR")} ÷ ${mbDenominator.toLocaleString("ko-KR")}`,
      lawRef: GIFT.SIMULTANEOUS_APPORTIONMENT,
    });
  }
  breakdown.push({
    label: MARRIAGE_BIRTH_TOTAL_LABEL,
    amount: deduction,
    lawRef: GIFT.MARRIAGE_DEDUCTION,
  });

  return { deduction, breakdown, apportionedLimit };
}

// ============================================================
// 통합 증여공제 계산
// ============================================================

/**
 * 앞 회차 혼인·출산 공제 재차감(부표 3 ⑨)이 이번 증여에 실제로 적용되는 금액 — §53의2 시행일 이후 + 이번 증여 직계존속.
 * `calcGiftDeductions`와 오케스트레이터의 §53 미공제분 하한(`priorUndeductedAmount`)이 같은 게이트를 쓴다.
 */
export function appliedPriorMarriageBirth(
  reapply: PriorMarriageBirthReapply,
  donorRelation: DonorRelation,
  giftDate: string,
): number {
  return resolveGiftDeductionRule(giftDate).marriageBirth && isMarriageBirthEligibleRelation(donorRelation)
    ? reapply.amount
    : 0;
}

/**
 * 증여재산공제 전체 계산 (§53 + §53의2)
 *
 * @param input 증여공제 입력
 * @param grossGiftValue 증여재산가액 (비과세 차감 전 평가 합계)
 * @param giftDate 금번 증여일 — §53 한도·호 구성과 §53의2 적용 여부의 기준
 */
export function calcGiftDeductions(
  input: GiftDeductionInput,
  grossGiftValue: number,
  giftDate: string,
  /**
   * 금번 증여 순 과세가액 — grossGiftValue와의 차로 합산 사전증여 P_i를 도출(순차 공제 D_i 계산용).
   * 안분 분자·분모는 합산 후 과세가액 V_i(grossGiftValue) 가중이며 이 값이 아니다. 미지정 시 grossGiftValue 폴백.
   */
  currentNetGiftValue: number = grossGiftValue,
  /** 합산 사전증여 중 당시 미공제분 — §53 관계공제에만 쓴다 (`priorUndeductedAmount`) */
  priorUndeducted: number = 0,
  /**
   * 앞 회차 §53의2 혼인·출산 공제 재차감(부표 3 ⑨) — 오케스트레이터가 `computePriorMarriageBirthReapply`로 산출해 넘긴다.
   * §53의2 시행일 이후 + 직계존속 증여일 때만 쓰며, 이번 요청의 혼인·출산 공제 유무와 무관하다.
   */
  priorMarriageBirth?: PriorMarriageBirthReapply,
): GiftDeductionResult {
  const { relationDeduction, breakdown: relBreakdown, apportionment } =
    calcRelationDeduction(input, grossGiftValue, giftDate, currentNetGiftValue, priorUndeducted);
  const { marriageBirth: marriageBirthEra } = resolveGiftDeductionRule(giftDate);
  const transitionRaised =
    relationDeductionLimit(input.donorRelation, giftDate, input.spouseDeductedBefore2003) >
    resolveGiftDeductionRule(giftDate).limits[input.donorRelation];

  // §46①2호 (Phase 2): 동시증여 시 §53의2(혼인·출산) 1억 한도도 §53과 동일 비율 안분.
  const {
    deduction: marriageBirthDeduction,
    breakdown: mbBreakdown,
    apportionedLimit: marriageBirthApportionedLimit,
    // §53의2 게이트 — 2024.1.1. 전 증여에는 이 공제가 없다 (법률 제19932호 부칙 §3)
  } = marriageBirthEra
    ? calcMarriageBirthDeduction(
        input.donorRelation,
        grossGiftValue,
        input.marriageExemption,
        input.birthExemption,
        input.priorUsedMarriageBirthDeduction,
        input.simultaneousGifts,
        currentNetGiftValue,
      )
    : { deduction: 0, breakdown: [] as CalculationStep[], apportionedLimit: undefined };
  const marriageBirthIgnored =
    !marriageBirthEra &&
    isMarriageBirthEligibleRelation(input.donorRelation) &&
    (input.marriageExemption ?? 0) + (input.birthExemption ?? 0) > 0;

  // 부표 3 ⑨ — 앞 회차에서 이미 공제받은 혼인·출산 공제를 다시 뺀다 (이번 요청 유무와 무관)
  const reapply =
    priorMarriageBirth && appliedPriorMarriageBirth(priorMarriageBirth, input.donorRelation, giftDate) > 0
      ? priorMarriageBirth
      : undefined;
  const reappliedAmount = reapply?.amount ?? 0;
  const mbStepsLabeled = reapply
    ? mbBreakdown.map((s) =>
        s.label === MARRIAGE_BIRTH_TOTAL_LABEL ? { ...s, label: "이번 회차 혼인·출산 공제" } : s,
      )
    : mbBreakdown;

  // 합계가 합산 증여재산가액을 초과하지 않도록 캡 적용
  // (관계공제 + 혼인·출산공제 각각 캡이 있어도, 합산 시 초과 가능)
  const rawTotal = relationDeduction + reappliedAmount + marriageBirthDeduction;
  const totalDeduction = Math.min(rawTotal, Math.max(0, grossGiftValue));

  return {
    relationDeduction,
    marriageBirthDeduction,
    totalDeduction,
    breakdown: [
      ...relBreakdown,
      ...(reapply ? [priorMarriageBirthReapplyStep(reapply)] : []),
      ...mbStepsLabeled,
      ...(reapply
        ? [
            {
              label: "혼인·출산 공제 합계 (앞 회차 + 이번)",
              amount: reappliedAmount + marriageBirthDeduction,
              lawRef: GIFT.MARRIAGE_CUMULATIVE_LIMIT,
            },
          ]
        : []),
      ...(marriageBirthIgnored
        ? [{ label: "혼인·출산 증여재산공제 — 2024.1.1. 전 증여라 적용 없음", amount: 0, lawRef: GIFT.MARRIAGE_BIRTH_ERA_ADDENDA }]
        : []),
      { label: "증여재산공제 합계", amount: totalDeduction, lawRef: GIFT.GIFT_DEDUCTION },
    ],
    appliedLaws: [
      GIFT.GIFT_DEDUCTION,
      ...(marriageBirthEra ? [GIFT.MARRIAGE_DEDUCTION] : []),
      ...(transitionRaised ? [GIFT.SPOUSE_DEDUCTION_TRANSITION_ADDENDA] : []),
    ],
    ...(reapply
      ? { priorMarriageBirthReapplied: reappliedAmount, priorMarriageBirthCrossDonor: reapply.crossDonor }
      : {}),
    ...(marriageBirthIgnored
      ? {
          warnings: [
            `혼인·출산 증여재산공제는 2024.1.1. 이후 증여받는 경우부터 적용되어 입력한 공제액을 반영하지 않았습니다 (${GIFT.MARRIAGE_BIRTH_ERA_ADDENDA}).`,
          ],
        }
      : {}),
    // 불변식: §53의2 안분 조건(직계존속 게이트 + sameGroup>0)은 §53 안분 조건(sameGroup>0, 전 관계)의
    // 부분집합 → marriageBirthApportionedLimit이 set이면 apportionment는 항상 존재. 침묵 소실 불가.
    apportionment: apportionment
      ? { ...apportionment, marriageBirthApportionedLimit }
      : undefined,
  };
}

// ============================================================
// 10년 합산 증여가액 계산 (§47)
// ============================================================

/**
 * 동일인(같은 관계 그룹)으로부터 10년 이내 증여받은 재산가액 합산 (§47)
 * 현재 증여액 + 과거 증여액을 합산하여 과세표준 기준으로 사용.
 *
 * @param currentGiftValue 현재 증여재산가액
 * @param priorGiftAmounts 10년 이내 과거 증여가액 목록
 */
export function aggregateGiftWithin10Years(
  currentGiftValue: number,
  priorGiftAmounts: number[],
): number {
  const priorTotal = priorGiftAmounts.reduce((s, a) => s + a, 0);
  return currentGiftValue + priorTotal;
}

// ============================================================
// 내부 헬퍼
// ============================================================

function getDonorRelationLabel(relation: DonorRelation): string {
  const labels: Record<DonorRelation, string> = {
    spouse: "배우자",
    lineal_ascendant_adult: "직계존속(성년 수증자)",
    lineal_ascendant_minor: "직계존속(미성년 수증자)",
    lineal_descendant: "직계비속(자녀→부모 증여)",
    other_relative: "기타친족",
    none: "증여재산공제 없음(비친족)",
  };
  return labels[relation];
}
