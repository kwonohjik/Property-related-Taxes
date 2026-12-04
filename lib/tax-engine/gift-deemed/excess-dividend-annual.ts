/**
 * §41의2 × 「상증법」§43② 소급 1년 합산 — 2020년 배당의 소득세 상당액.
 *
 * 서면-2021-법령해석재산-4837 · 기준-2021-법령해석재산-0131 (2021.12.24.): 1년 이내 초과배당을 합산하는 경우
 * 구 §41의2②·③의 소득세 상당액은 **합산한 초과배당금액**에 규칙 §10의3의 율을 곱한다.
 * 법률 제16846호 부칙 §12: 2020.1.1. 전에 증여한 초과배당은 합산하지 않는다.
 *
 * 합산하는 선행 회차는 **과세된** 초과배당뿐이다(그때 공제한 소득세 상당액을 가진 사전증여 행). 과세 제외
 * 회차의 합산과 2021.1.1. 이후 배당(과세표준 차감·정산 방식)의 합산 방법은 해석을 확인하지 못해 계산하지 않고
 * 결과에 「확인 필요」를 남긴다.
 */
import { parseISO } from "../utc-date";
import { applyExcessDividendRateTable, resolveExcessDividendRateTableEntry } from "../data/gift-deemed-rates";
import { sameClausePriorTotal } from "./same-clause-43-2";
import type { ExcessDividendAnnualAggregation, ExcessDividendPriorGift } from "./types";

const ANNUAL_FROM = "2020-01-01";
const CURRENT_METHOD_FROM = "2021-01-01";

/** 이 사전증여 회차가 당해 배당과 1년 합산할 수 있는 시기인가 — ⑤·④·⑧·엔진 공용 */
export function isExcessDividendAnnualPrior(dividendDate: string, priorDate: string): boolean {
  const current = dividendDate.slice(0, 10);
  const prior = priorDate.slice(0, 10);
  if (current < ANNUAL_FROM || current >= CURRENT_METHOD_FROM || prior < ANNUAL_FROM) return false;
  return sameClausePriorTotal(parseISO(current), [{ date: prior, gain: 1 }]).priorTotal === 1;
}

/** 합산 대상이 있으면 이번 회차의 소득세 상당액 = 합산 금액의 율표값 − 이전 회차에서 공제한 금액 */
export function aggregateExcessDividendIncomeTax(
  dividendDate: Date,
  excessDividendAmount: number,
  priorGifts: ExcessDividendPriorGift[] | undefined,
): { incomeTaxEquivalent: number; aggregation: ExcessDividendAnnualAggregation } | undefined {
  const day = dividendDate.toISOString().slice(0, 10);
  const included = (priorGifts ?? []).filter(
    (p) => p.excessDividendCreditedIncomeTax !== undefined && isExcessDividendAnnualPrior(day, p.giftDate),
  );
  if (included.length === 0) return undefined;
  const priorDividendTotal = included.reduce((a, p) => a + p.giftAmount, 0);
  const priorCreditedIncomeTax = included.reduce((a, p) => a + (p.excessDividendCreditedIncomeTax ?? 0), 0);
  const combinedDividendAmount = priorDividendTotal + excessDividendAmount;
  const combinedIncomeTax = applyExcessDividendRateTable(
    combinedDividendAmount,
    resolveExcessDividendRateTableEntry(dividendDate).table,
  );
  return {
    incomeTaxEquivalent: Math.max(0, combinedIncomeTax - priorCreditedIncomeTax),
    aggregation: {
      priorCount: included.length,
      priorDividendTotal,
      combinedDividendAmount,
      combinedIncomeTax,
      priorCreditedIncomeTax,
    },
  };
}

export function excessDividendAnnualNotice(dividendDate: Date): string | undefined {
  const day = dividendDate.toISOString().slice(0, 10);
  if (day < ANNUAL_FROM) return undefined;
  if (day >= CURRENT_METHOD_FROM)
    return (
      "확인 필요: 1년 이내에 다른 초과배당이 있으면 상증법 §43②(소급 1년 합산) 대상입니다. 2021.1.1. 이후 배당의 " +
      "합산 계산 방법을 정한 해석을 확인하지 못해 합산하지 않았습니다."
    );
  return (
    "확인 필요: 1년 합산(§43②)은 사전증여에서 「과세된 초과배당」으로 표시한 회차만 반영합니다. 1년 이내" +
    "(2020.1.1. 이후)에 증여세액이 소득세 상당액보다 적어 과세되지 않은 초과배당이 있으면 합산 여부를 확인해야 합니다."
  );
}
