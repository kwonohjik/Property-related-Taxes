/**
 * 앞 회차 §53의2 혼인·출산 증여재산공제 재차감 (별지 제10호서식 부표 3 ⑨).
 *
 * 부표 3 증여재산공제액 ⑯ = ⑨(10년 이내 이미 공제받은 금액) + ⑭(이번 공제받을 금액), 한도 ⑬ = 1억원 − (⑨ + ⑩ + ⑪ + ⑫).
 * 합산 과세가액(③)에 앞 회차 증여가 이미 들어 있으므로, 그 회차에서 받은 혼인·출산 공제를 이번 공제액에 다시 넣어야
 * 과세표준이 이중으로 부풀지 않는다 (상증법 §53의2①·③, §55①4호, 상증령 §46①).
 *
 * 순수 함수 — `calcGiftDeductions`가 게이트(§53의2 시행일·직계존속·비명의신탁)를 걸어 쓴다.
 */

import { GIFT } from "../legal-codes";
import type {
  CalculationStep,
  GiftDonorRelation,
  PriorGift,
} from "../types/inheritance-gift.types";

/** §53의2③ 혼인·출산 공제 통합 한도 — 행별·합계 모두 이 값이 상한이다 */
const PRIOR_MARRIAGE_BIRTH_LIMIT = 100_000_000;

export interface PriorMarriageBirthReapplyRow {
  giftDate: string;
  /** 그 회차 칸 값(행별 1억 상한 적용 후) */
  amount: number;
}

export interface PriorMarriageBirthReapply {
  /** 재차감액 R — 합산 대상 앞 회차 칸의 합(행별 1억·합계 1억 상한) */
  amount: number;
  /** R에 기여한 행 중 증여자가 이번 증여자와 다른 사람(부↔모)이 있다 */
  crossDonor: boolean;
  /** R에 기여한 행(칸 > 0) — 증여일 내림차순 입력 순서 유지 */
  rows: PriorMarriageBirthReapplyRow[];
}

/**
 * 재차감액 R 산출.
 * @param matchedPriorGifts `aggregatePriorGiftsForGift`가 §47② 합산 대상으로 확정한 회차(특례 행은 이미 빠져 있다)
 * @param currentDonor 이번 증여자 — 행 증여자와 다르면 crossDonor
 */
export function computePriorMarriageBirthReapply(
  matchedPriorGifts: readonly PriorGift[],
  currentDonor: GiftDonorRelation,
): PriorMarriageBirthReapply {
  const rows: PriorMarriageBirthReapplyRow[] = [];
  let crossDonor = false;
  for (const p of matchedPriorGifts) {
    if (p.specialTreatmentType !== undefined) continue;
    const amount = Math.min(Math.max(0, p.roundMarriageBirthDeduction ?? 0), PRIOR_MARRIAGE_BIRTH_LIMIT);
    if (amount <= 0) continue;
    rows.push({ giftDate: p.giftDate, amount });
    if (p.donor !== currentDonor) crossDonor = true;
  }
  const amount = Math.min(
    rows.reduce((s, r) => s + r.amount, 0),
    PRIOR_MARRIAGE_BIRTH_LIMIT,
  );
  return { amount, crossDonor, rows };
}

/** breakdown 행 — 「앞 회차 혼인·출산 공제 다시 빼기 (부표 3 ⑨)」 */
export function priorMarriageBirthReapplyStep(reapply: PriorMarriageBirthReapply): CalculationStep {
  const detail = reapply.rows
    .map((r) => `${r.giftDate} 회차 ${r.amount.toLocaleString("ko-KR")}원`)
    .join(", ");
  const capped = reapply.rows.reduce((s, r) => s + r.amount, 0) > reapply.amount;
  return {
    label: "앞 회차 혼인·출산 공제 다시 빼기 (부표 3 ⑨)",
    amount: reapply.amount,
    lawRef: GIFT.MARRIAGE_CUMULATIVE_LIMIT,
    note: `${detail}${capped ? " — 합계 1억원 한도 적용" : ""}`,
  };
}
