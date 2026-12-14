/**
 * §53의2③ 수증자별 합산 1억 캡 — stateful accumulator (single-source).
 *
 * Plan:   docs/00-pm/inheritance-prior-gift-followup-3items.plan.md (항목 A)
 * Design: docs/02-design/features/inheritance-prior-gift-followup-3items.engine.design.md
 *
 * 상증법 §53의2③: 제1항(혼인)·제2항(출산) 공제는 **합하여 1억원**을 한도 — 수증자(doneeId)별 통합.
 *
 * 현행 3 위치(§24 분자 `computePriorGiftDeductionForLimit`·§19 배우자 `spouseGiftTaxBase`·
 * 자동도출 `derivePriorGiftTaxBase`)는 모두 per-gift `min(x,1억)`만 적용 → 동일 수증자 다건이면
 * 합산 1억 초과 가능(과대공제). 본 capper로 doneeId 기반 합산 캡을 통일한다.
 *
 * ⚠️ 3 위치는 서로 다른 배열·필터를 순회하므로 인덱스 공유 불가 → 각 호출처가 자기 순회 시작 시
 *    `marriageBirthDeductionsByDate`(증여일 순)로 행별 적용액을 구한다.
 *    캡은 doneeId별 독립 누적이므로 호출처마다 별도 인스턴스라도 동일 doneeId 합산 결과는 같다.
 *
 * 2024.1.1. 전 증여에는 §53의2가 없다(법률 제19932호 부칙 §3) — 그 회차는 0이고 1억 한도도 쓰지 않는다.
 *
 * v1 한계: doneeId 없는 수동 경로 다건은 동일 수증자 식별 불가 → solo 키로 각 per-gift 1억
 *          (합산 캡 미보장). 수증자 선택(doneeId) 경로는 정상 합산.
 */

import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";

/** §53의2 통합 한도 (혼인+출산) */
const MARRIAGE_BIRTH_MAX = 100_000_000;

export interface MarriageBirthCapper {
  /**
   * gift의 §53의2 공제액에 수증자별 합산 1억 캡을 적용한 유효액 반환.
   * 동일 doneeId 누적이 1억 도달 시 이후 0(경계 건은 잔여만). doneeId 없으면 단건(per-gift 1억).
   */
  take(gift: { giftDate: string; doneeId?: string; marriageBirthDeduction?: number }): number;
}

/**
 * 행마다 적용할 §53의2 공제 — 증여일 순(같은 날은 입력 순)으로 수증자별 합산 1억 캡을 채운다. `applies`가 거짓인 행은 0이고
 * 한도도 쓰지 않는다. §53의2③ 「공제받았거나 받을 금액」은 먼저 증여받은 회차부터 쓰므로 입력 순서로 채우면 같은 사실을
 * 다른 순서로 넣었을 때 회차별 과세표준·기납부 증여세 자동값이 달라진다(2026-12-14 사전증여 리뷰 4번 별건 ④).
 */
export function marriageBirthDeductionsByDate<T extends { giftDate: string; doneeId?: string; marriageBirthDeduction?: number }>(
  gifts: readonly T[],
  applies: (g: T, i: number) => boolean,
): number[] {
  const capper = makeMarriageBirthCapper();
  const out = gifts.map(() => 0);
  gifts
    .map((_, i) => i)
    .sort((a, b) => (gifts[a].giftDate < gifts[b].giftDate ? -1 : gifts[a].giftDate > gifts[b].giftDate ? 1 : a - b))
    .forEach((i) => {
      if (applies(gifts[i], i)) out[i] = capper.take(gifts[i]);
    });
  return out;
}

export function makeMarriageBirthCapper(): MarriageBirthCapper {
  const used = new Map<string, number>();
  let solo = 0;
  return {
    take(gift) {
      const raw = Math.min(gift.marriageBirthDeduction ?? 0, MARRIAGE_BIRTH_MAX);
      if (raw <= 0 || !isMarriageBirthEraDate(gift.giftDate)) return 0;
      const key = gift.doneeId ?? `__mb_solo_${solo++}__`;
      const remaining = Math.max(0, MARRIAGE_BIRTH_MAX - (used.get(key) ?? 0));
      const effective = Math.min(raw, remaining);
      used.set(key, (used.get(key) ?? 0) + effective);
      return effective;
    },
  };
}
