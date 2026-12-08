"use client";

/**
 * 증여세 가산세 — 서식(신고)별 몫 카드.
 *
 * 한 계산에 일반분(별지 제10호)과 합산배제분·명의신탁분·조특법 특례분(별지 제10호의2)이 함께 있으면
 * 가산세(신고불성실 국세기본법 §47의2·§47의3)를 서식(신고)별 결정세액에 각각 산정한다(`penaltyStreams`).
 * 합계 카드(`GiftCoreResultCard` 총 납부세액)와 이 카드의 몫 합이 같은 값이다 — 한 곳에서만 계산한 echo를 읽는다.
 * 합계 결정세액(finalTax)은 바뀌지 않는다.
 *
 * 가산세가 0원이고 명의신탁 몫도 없으면(기한 내 정상 신고인 병존) 그릴 내용이 없어 카드를 숨긴다 —
 * 엔진 echo(`penaltyStreams`)는 별지 제10호 (52) 판정에 쓰이므로 그대로 둔다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { GiftPenaltyStreamShare } from "@/lib/tax-engine/gift-penalty-streams";
import { isNomineeTransitionDate } from "@/lib/tax-engine/gift-nominee-trust-era";

const amountCell = "text-right font-mono tabular-nums whitespace-nowrap";

export function GiftPenaltyStreamsCard({
  shares,
  giftDate,
}: {
  shares: GiftPenaltyStreamShare[];
  /** 증여일(의제일) — 명의신탁 의제일이 2018.12.31. 개정 부칙 §6 경과조치 확인 대상인지 판정 */
  giftDate?: string;
}) {
  const finalTaxSum = shares.reduce((s, x) => s + x.finalTax, 0);
  const penaltySum = shares.reduce((s, x) => s + x.totalPenalty, 0);
  const hasNominee = shares.some((s) => s.key === "nominee_trust");
  if (penaltySum === 0 && !hasNominee) return null;
  const nomineeWithAggExcl = hasNominee && shares.some((s) => s.key === "aggregation_excluded");
  return (
    <ToneCard tone="rose" title="가산세 — 서식(신고)별 산정" bodyClassName="space-y-2">
      <div data-testid="gift-penalty-streams-card" className="space-y-2">
        <p className="text-xs text-rose-800 dark:text-rose-200">
          서식(신고)이 둘 이상이라 — 특례분은 별지 제10호의2서식, 일반분·합산배제분은 상증법 §55① 호별로 과세표준을
          따로 산정하므로(합산배제분을 일반분과 별도 장으로 신고하는지는 확인 필요) — 가산세를 각 몫의 결정세액에
          각각 산정해 더했습니다. 결정세액 합계는 그대로입니다. 가산세는 분납 대상이 아니며(§70① 결정세액 기준)
          1차 납부에 포함됩니다. 이 계산기는 분납을 결정세액 합계(가산세 제외) 기준으로 계산합니다 — 서식별
          분납과 다를 수 있습니다(확인 필요).
          {hasNominee &&
            ` 명의신탁 의제분은 실제소유자가 납세의무자(${GIFT.NOMINEE_TRUST_TAXPAYER})라 가산세·분납을 수증자 몫과 따로 산정합니다. 이 몫도 수증자와 같은 신고 상태·분납 신청을 전제로 계산했으니, 실제소유자의 신고가 다르면 따로 계산하세요(확인 필요).`}
          {hasNominee &&
            isNomineeTransitionDate(giftDate) &&
            " 이 날 의제되는 분이 2019.1.1. 전에 소유권을 취득하고 명의개서를 하지 않은 것이면 종전 규정(납세의무자=명의자, 합산배제 아님)에 따르므로 이 분리 산정이 맞지 않습니다(2018.12.31. 개정 부칙 §6 — 확인 필요)."}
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
