"use client";

/**
 * 증여세 가산세 — 서식(신고)별 몫 카드.
 *
 * 한 계산에 일반분(별지 제10호)과 합산배제분·명의신탁분·조특법 특례분(별지 제10호의2)이 함께 있으면
 * 가산세(신고불성실 국세기본법 §47의2·§47의3)를 서식(신고)별 결정세액에 각각 산정한다(`penaltyStreams`).
 * 합계 카드(`GiftCoreResultCard` 총 납부세액)와 이 카드의 몫 합이 같은 값이다 — 한 곳에서만 계산한 echo를 읽는다.
 * 합계 결정세액(finalTax)은 바뀌지 않는다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { GiftPenaltyStreamShare } from "@/lib/tax-engine/gift-penalty-streams";

const amountCell = "text-right font-mono tabular-nums whitespace-nowrap";

export function GiftPenaltyStreamsCard({ shares }: { shares: GiftPenaltyStreamShare[] }) {
  const finalTaxSum = shares.reduce((s, x) => s + x.finalTax, 0);
  const penaltySum = shares.reduce((s, x) => s + x.totalPenalty, 0);
  const hasNominee = shares.some((s) => s.key === "nominee_trust");
  const nomineeWithAggExcl = hasNominee && shares.some((s) => s.key === "aggregation_excluded");
  return (
    <ToneCard tone="rose" title="가산세 — 서식(신고)별 산정" bodyClassName="space-y-2">
      <div data-testid="gift-penalty-streams-card" className="space-y-2">
        <p className="text-xs text-rose-800 dark:text-rose-200">
          일반분·합산배제분·특례분은 신고서가 서로 달라 가산세를 서식별 결정세액에 각각 산정해 더했습니다.
          결정세액 합계는 그대로입니다. 가산세는 분납 대상이 아니라 전액 신고 때 납부하며, 분납은 결정세액
          합계(가산세 제외) 기준입니다.
          {hasNominee &&
            ` 명의신탁 의제분은 실제소유자가 납세의무자(${GIFT.NOMINEE_TRUST_TAXPAYER})라 가산세·분납을 수증자 몫과 따로 산정합니다.`}
          {nomineeWithAggExcl &&
            " 합산배제증여재산 카드의 결정세액은 합산배제분과 명의신탁 몫을 더한 값입니다."}
        </p>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-rose-800 dark:text-rose-200">
              <th className="py-1 font-semibold">서식</th>
              <th className={`py-1 font-semibold ${amountCell}`}>결정세액</th>
              <th className={`py-1 font-semibold ${amountCell}`}>가산세</th>
            </tr>
          </thead>
          <tbody>
            {shares.map((s) => (
              <tr key={s.key} className="border-t border-rose-200" data-testid={`gift-penalty-stream-${s.key}`}>
                <td className="py-1">{s.label}</td>
                <td className={`py-1 ${amountCell}`}>{formatKRW(s.finalTax)}</td>
                <td className={`py-1 ${amountCell}`} data-testid={`gift-penalty-stream-${s.key}-penalty`}>
                  {formatKRW(s.totalPenalty)}
                </td>
              </tr>
            ))}
            <tr className="border-t border-rose-300 font-semibold">
              <td className="py-1">합계</td>
              <td className={`py-1 ${amountCell}`}>{formatKRW(finalTaxSum)}</td>
              <td className={`py-1 ${amountCell}`} data-testid="gift-penalty-streams-total">
                {formatKRW(penaltySum)}
              </td>
            </tr>
          </tbody>
        </table>
        {shares.map((s) =>
          s.filingPenaltyDetail ? (
            <div key={s.key}>
              <p className="mt-2 text-xs font-semibold text-rose-800 dark:text-rose-200">{s.label}</p>
              <FilingPenaltyDetailCard detail={s.filingPenaltyDetail} />
            </div>
          ) : null,
        )}
      </div>
    </ToneCard>
  );
}
