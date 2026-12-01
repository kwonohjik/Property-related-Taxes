/**
 * 증여재산공제 (상증법 §53·§53의2)
 *
 * 관계별 한도 (10년 통산):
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
 *   실제 공제 = min(잔여공제, 증여재산가액)
 *
 * 동시증여(상증령 §46①1호·2호, 교재 방식 — 2026-12-01 H-1 번복):
 *   공제_i = D_i + floor(R_i × V_i / ΣV), 캡 ≤ V_i
 *     V_i = 합산 후 증여세과세가액, D_i = 합산되는 사전증여 때 이미 받은 공제(시기가 다르면 최초부터 순차 공제),
 *     R_i = 한도 − 기사용 − D_i (동시증여분에 안분할 잔여 한도)
 *   캡 초과분 재배분(2026-12-01 사용자 결정 — 해석 근거 확인 필요): 캡(V_i)에 걸려 못 쓴 안분 몫은
 *     같은 풀(같은 관계 한도 공유 동시증여) 상대 건에 V 비율로 다시 안분 — 더 이상 캡에 안 걸릴 때까지 반복(water-filling)
 *
 * 단, 증여세 과세표준이 50만원 미만이면 증여세 부과 안 함 (§55 단서).
 */

import { GIFT } from "../legal-codes";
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
 * §53 관계별 공제 한도(10년 통산). §45의5② 한도 패널(`specific-corp.ts`)도 이 맵을 쓴다 —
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

/** 증여세 과세표준 면세 하한 (§55): 50만원 */
const TAX_BASE_MIN = 500_000;

// ============================================================
// 동시증여 풀 안분 + 캡 초과분 재배분 (상증령 §46①2호)
// ============================================================

/** 같은 한도 풀 구성원 — 합산 후 과세가액 V·순차 공제 D·안분 대상 잔여한도 R (§46①1호·2호) */
interface PoolMember {
  value: number;
  priorDeduction: number;
  remaining: number;
}

/** D = min(합산 사전증여 P, 한도 − U), R = 한도 − U − D, P = V − 금번 순 과세가액 */
function toPoolMember(limit: number, value: number, currentNet: number, priorUsed: number): PoolMember {
  const remainingLimit = Math.max(0, limit - priorUsed);
  const priorDeduction = Math.min(Math.max(0, value - currentNet), remainingLimit);
  return { value, priorDeduction, remaining: remainingLimit - priorDeduction };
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
 *   1차: 구성원 i 몫 = floor(R_i × V_i / ΣV). 몫이 여유(V_i − D_i)를 넘는 건은 캡 — 여유만큼만 쓰고 확정.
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
    const capped = active.filter((i) => shares.get(i)! > members[i].value - members[i].priorDeduction);
    for (const i of capped) {
      final[i] = shares.get(i)!;
      settled[i] = true;
      used += members[i].value - members[i].priorDeduction;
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

/**
 * 관계별 기본 공제 (§53)
 *
 * @param input 증여공제 입력
 * @param grossGiftValue 증여재산가액 (평가 후 총액)
 */
export function calcRelationDeduction(
  input: GiftDeductionInput,
  grossGiftValue: number,
  /**
   * 현재(금번) 증여 순 과세가액. grossGiftValue(=10년 합산 후)와의 차 = 합산되는 사전증여 P_i.
   * P_i는 §46①1호 순차 공제로 D_i를 먼저 가져가고, 나머지 한도만 §46①2호로 안분된다.
   * 미지정 시 grossGiftValue로 폴백(P_i=0 — 사전증여 없는 단위테스트·회귀 호환).
   */
  currentNetGiftValue: number = grossGiftValue,
): { relationDeduction: number; breakdown: CalculationStep[]; apportionment?: GiftApportionment } {
  const limit = GIFT_DEDUCTION_LIMIT[input.donorRelation];
  const priorUsed = input.priorUsedDeduction ?? 0;

  // 잔여 공제 가능액
  const remaining = Math.max(0, limit - priorUsed);

  const breakdown: CalculationStep[] = [
    {
      label: `증여재산공제 한도 (${getDonorRelationLabel(input.donorRelation)})`,
      amount: limit,
      lawRef: GIFT.GIFT_DEDUCTION,
    },
    {
      label: "10년 내 기사용 공제",
      amount: -priorUsed,
      note: "이 건에 합산되지 않는 증여분",
    },
    { label: "잔여 공제 가능액", amount: remaining },
  ];

  // 상증령 §46①2호 — 동시증여 안분: 같은 donorRelation 동시증여만 분모에 합산
  const sameGroup = (input.simultaneousGifts ?? []).filter(
    (g) => g.donorRelation === input.donorRelation && g.taxableValue > 0,
  );

  let relationDeduction: number;
  let apportionment: GiftApportionment | undefined;

  if (sameGroup.length === 0) {
    // 단건(회귀 경로): 실제 공제액 = min(잔여, 증여재산가액)
    relationDeduction = Math.min(remaining, grossGiftValue);
  } else {
    // §46①1호 — 이 건에 합산되는 사전증여 P_i는 시기가 다르므로 최초 증여세과세가액부터 순차 공제된다.
    //   그때 받은 공제 D_i = min(P_i, 한도 − 기사용). (실제 받은 총합은 순서와 무관하게 min(한도, 전체 사전증여가액))
    // §46①2호 — 동시증여분에는 남은 한도 R_i = 한도 − 기사용 − D_i 를 합산 후 과세가액 V_i 비율로 안분
    const self = toPoolMember(limit, grossGiftValue, currentNetGiftValue, priorUsed);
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
          toPoolMember(limit, g.taxableValue, g.currentTaxableValue!, g.priorUsedDeduction!),
        ),
      ];
      finalShare = allocatePool(pool).final[0];
    }
    const redistributed = finalShare - apportioned;
    // 과세가액 캡 (공제 합이 합산 후 과세가액 초과 시 전액)
    relationDeduction = Math.min(priorDeduction + finalShare, grossGiftValue);
    apportionment = {
      denominator,
      currentTaxableValue: grossGiftValue,
      priorDeduction,
      remainingLimit: apportionTarget,
      apportionedAmount: apportioned,
      ...(redistributed !== 0 ? { redistributedAmount: redistributed } : {}),
      // 안분이 실제로 공제를 제한(D + 안분액 < 합산 후 과세가액)하면 실효, 아니면 각자 전액
      binding: priorDeduction + finalShare < grossGiftValue,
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
      note: `${apportionTarget.toLocaleString()} × ${grossGiftValue.toLocaleString()} ÷ ${denominator.toLocaleString()}`,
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
        note: `합산 후 과세가액 ${grossGiftValue.toLocaleString()}원 초과분 차감`,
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
      note: `${remainingMBLimit.toLocaleString()} × ${currentNetGiftValue.toLocaleString()} ÷ ${mbDenominator.toLocaleString()}`,
      lawRef: GIFT.SIMULTANEOUS_APPORTIONMENT,
    });
  }
  breakdown.push({
    label: "혼인·출산 공제 합계 (최대 1억, 직계존속 한정)",
    amount: deduction,
    lawRef: GIFT.MARRIAGE_DEDUCTION,
  });

  return { deduction, breakdown, apportionedLimit };
}

// ============================================================
// 과세표준 50만원 미만 면세 판정 (§55)
// ============================================================

/**
 * 증여세 과세표준이 50만원 미만이면 과세 제외 (§55 단서)
 * @returns true이면 과세 제외
 */
export function isBelowMinTaxBase(taxBase: number): boolean {
  return taxBase > 0 && taxBase < TAX_BASE_MIN;
}

// ============================================================
// 통합 증여공제 계산
// ============================================================

/**
 * 증여재산공제 전체 계산 (§53 + §53의2)
 *
 * @param input 증여공제 입력
 * @param grossGiftValue 증여재산가액 (비과세 차감 전 평가 합계)
 */
export function calcGiftDeductions(
  input: GiftDeductionInput,
  grossGiftValue: number,
  /**
   * 금번 증여 순 과세가액 — grossGiftValue와의 차로 합산 사전증여 P_i를 도출(순차 공제 D_i 계산용).
   * 안분 분자·분모는 합산 후 과세가액 V_i(grossGiftValue) 가중이며 이 값이 아니다. 미지정 시 grossGiftValue 폴백.
   */
  currentNetGiftValue: number = grossGiftValue,
): GiftDeductionResult {
  const { relationDeduction, breakdown: relBreakdown, apportionment } =
    calcRelationDeduction(input, grossGiftValue, currentNetGiftValue);

  // §46①2호 (Phase 2): 동시증여 시 §53의2(혼인·출산) 1억 한도도 §53과 동일 비율 안분.
  const {
    deduction: marriageBirthDeduction,
    breakdown: mbBreakdown,
    apportionedLimit: marriageBirthApportionedLimit,
  } = calcMarriageBirthDeduction(
    input.donorRelation,
    grossGiftValue,
    input.marriageExemption,
    input.birthExemption,
    input.priorUsedMarriageBirthDeduction,
    input.simultaneousGifts,
    currentNetGiftValue,
  );

  // 합계가 합산 증여재산가액을 초과하지 않도록 캡 적용
  // (관계공제 + 혼인·출산공제 각각 캡이 있어도, 합산 시 초과 가능)
  const rawTotal = relationDeduction + marriageBirthDeduction;
  const totalDeduction = Math.min(rawTotal, Math.max(0, grossGiftValue));

  return {
    relationDeduction,
    marriageBirthDeduction,
    totalDeduction,
    breakdown: [
      ...relBreakdown,
      ...mbBreakdown,
      { label: "증여재산공제 합계", amount: totalDeduction, lawRef: GIFT.GIFT_DEDUCTION },
    ],
    appliedLaws: [GIFT.GIFT_DEDUCTION, GIFT.MARRIAGE_DEDUCTION],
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
    lineal_descendant: "직계비속(성년 수증자)",
    other_relative: "기타친족",
    none: "증여재산공제 없음(비친족)",
  };
  return labels[relation];
}
