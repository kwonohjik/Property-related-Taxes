/**
 * 국외주식 분할 수령 — 장기할부조건 판정 (소득세법 시행규칙 §78③ · 시행령 §162①3호 · §178의5②)
 *
 * 영 §178의5② «제162조제1항제3호의 규정에 의한 **장기할부조건**의 경우에는 동호의 규정에 의한 양도일 및 취득일을
 * 양도가액 또는 취득가액을 수령하거나 지출한 날로 본다» → 장기할부조건이면 분할 수령액 전부를 **양도일 환율 1회**로 환산한다.
 * 장기할부조건이 아니면 ①(«수령한 날 현재» 환율) — **수령일마다** 그날 환율.
 *
 * 장기할부조건(소칙 §78③ — 대상 «법 제94조제1항 각호» 자산에 국외주식 §94①3호다목이 들어간다):
 *   1호 «계약금을 제외한 해당 자산의 양도대금을 2회이상으로 분할하여 수입할 것»
 *   2호 «… 빠른 날의 다음날부터 최종 할부금의 지급기일까지의 기간이 1년 이상인 것»
 *
 * 사용자 결정 Q-3(2026-11-28): 토글로 고르게 하지 않는다(강행규정) — 사실(행별 날짜·계약금 여부·양도일)을 받아 여기서 판정한다.
 * ⑧ validate · ⑫ Zod · 화면 안내 · 엔진이 **이 함수 하나**를 부른다(복제 금지).
 *
 * 입력 해석(화면 안내와 같다):
 *   - 양도일 = 입력 양도일. 장기할부조건이면 영 §162①3호의 «명의개서 접수일·인도일·사용수익일 중 빠른 날»을 넣도록 안내한다.
 *   - 각 행의 날짜를 그 회차의 지급기일로 본다 — «최종 할부금의 지급기일» = 계약금이 아닌 행 중 가장 늦은 날짜.
 * 기간(2호): 초일 불산입(민법 §157) — 양도일 다음날부터 1년의 만료일(§160)까지 최종 지급기일이 닿으면 «1년 이상».
 */
import { periodEndFrom, isOnOrBeforeDay } from "@/lib/tax-engine/civil-period";

export interface LongTermInstallmentFacts {
  transferDate: Date;
  receipts: ReadonlyArray<{ receiptDate: Date; isDownPayment?: boolean }>;
}

export interface LongTermInstallmentJudgment {
  /** 1호·2호 모두 충족 */
  isLongTerm: boolean;
  /** 계약금을 제외한 분할 수입 횟수 (1호) */
  installmentCount: number;
  /** 1호 — 계약금 제외 2회 이상 */
  countMet: boolean;
  /** 계약금이 아닌 행 중 가장 늦은 날짜 = 최종 할부금 지급기일 (그런 행이 없으면 undefined) */
  finalDueDate?: Date;
  /** 양도일 다음날부터 1년의 만료일 — 최종 지급기일이 이 날 이후(같은 날 포함)면 2호 충족 */
  oneYearPeriodEnd: Date;
  /** 2호 — 기간 1년 이상 */
  periodMet: boolean;
}

/** 1호 「2회 이상」 · 2호 「1년 이상」 */
const MIN_INSTALLMENTS = 2;
const MIN_PERIOD_YEARS = 1;

export function judgeLongTermInstallment(f: LongTermInstallmentFacts): LongTermInstallmentJudgment {
  const installments = f.receipts.filter((r) => r.isDownPayment !== true);
  const installmentCount = installments.length;
  const countMet = installmentCount >= MIN_INSTALLMENTS;
  const finalDueDate = installments.reduce<Date | undefined>(
    (max, r) => (max === undefined || r.receiptDate.getTime() > max.getTime() ? r.receiptDate : max),
    undefined,
  );
  const oneYearPeriodEnd = periodEndFrom(f.transferDate, MIN_PERIOD_YEARS);
  const periodMet = finalDueDate !== undefined && isOnOrBeforeDay(oneYearPeriodEnd, finalDueDate);
  return { isLongTerm: countMet && periodMet, installmentCount, countMet, finalDueDate, oneYearPeriodEnd, periodMet };
}
