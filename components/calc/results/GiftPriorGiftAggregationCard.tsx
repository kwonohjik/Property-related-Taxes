"use client";

/**
 * 증여세 결과 「사전증여 합산 내역 (§47)」 카드 — GiftTaxResultView에서 분리(800줄 정책, RO2612 C2).
 *
 * 회차별 합산 여부는 **엔진 헬퍼** `aggregatePriorGiftsForGift`가 판정한다(single-source-engine-helper).
 * 종전 카드는 입력 회차 전건을 금액과 함께 나열하고 「다른 사람」 답에만 배지를 붙여, 다른 동일인 그룹·
 * 10년 경과·조특법 특례·증여자 사망 회차가 합산된 것처럼 보였다(RO2612 view-gift-10). 같은 화면의
 * 부표1 A24 행(IG-073)은 이미 엔진 판정 집합으로 좁혀져 있었다.
 *
 * 합산 회차 금액은 엔진이 실제로 더한 값(`priorAggregatedValue` — §71 감면농지 회차는 과세부분 ㉯)이다.
 * 판정 입력(증여일·이번 증여자)이 없으면(이전 저장 결과) 종전처럼 입력 목록만 보인다.
 */
import type { GiftDonorRelation, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-aggregation";
import { isAnsweredDifferentDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { needsSameDonorAnswer } from "@/lib/tax-engine/gift-prior-aggregation";
import { GIFT_DONOR_LABELS } from "@/components/calc/prior-gift/meta";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";

export type ResultPriorGift = Pick<
  PriorGift,
  | "giftDate"
  | "giftAmount"
  | "donor"
  | "specialTreatmentType"
  | "donorDeceasedDate"
  | "sameDonorAsCurrent"
  | "farmlandReductionApplied"
  | "farmlandTaxablePortion"
> & { sourceCalculationId?: string };

const BADGE = "inline-flex items-center text-micro border border-violet-300 text-violet-800 dark:border-violet-700 dark:text-violet-300 rounded px-1.5 py-0.5";

export function GiftPriorGiftAggregationCard({
  priorGifts,
  giftDate,
  mainDonor,
  notAggregated = false,
}: {
  priorGifts: ResultPriorGift[];
  giftDate?: string;
  mainDonor?: GiftDonorRelation;
  /** 엔진 echo `priorGiftsNotAggregated` — 이번 증여에 합산할 재산이 없음 */
  notAggregated?: boolean;
}) {
  const rows: PriorGift[] = priorGifts.map((pg) => ({ ...pg, isHeir: false, giftTaxPaid: 0 }));
  const agg = giftDate && mainDonor ? aggregatePriorGiftsForGift(rows, giftDate, mainDonor) : null;

  // 합산 제외 사유 — 엔진 판정 결과 집합에서 읽는다(판정 재구현 금지)
  const excludedReason = (p: PriorGift): string | null => {
    if (agg?.matchedPriorGifts.includes(p) && notAggregated) return "이번 증여에 합산할 재산 없음 · 합산 제외";
    if (!agg || agg.matchedPriorGifts.includes(p)) return null;
    if (p.specialTreatmentType !== undefined) return "조특법 특례 · 일반 합산 제외";
    if (agg.otherGroupPriorGifts.includes(p)) return "다른 증여자 · 합산 제외";
    if (agg.fullyReducedFarmlandPriorGifts.includes(p)) return "§71 전액 감면 농지 · 합산 제외";
    if (agg.deceasedExcludedPriorGifts.includes(p)) return "증여자 사망 · 합산 제외";
    if (agg.fiveYearExpired.includes(p)) return "1999.1.1. 전 증여 5년 경과 · 합산 제외";
    if (!p.donor) return "증여자 미입력 · 합산 제외";
    return agg.belowThresholdExcludedAmount > 0
      ? "10년 경과 또는 합계 1천만원 미만 · 합산 제외"
      : "10년 경과 · 합산 제외";
  };

  return (
    <div className="border rounded-xl overflow-hidden">
      <div className="bg-violet-50 dark:bg-violet-900/20 px-4 py-3">
        <h3 className="text-sm font-semibold text-violet-800 dark:text-violet-200">
          사전증여 합산 내역 (§47)
        </h3>
        <div className="flex flex-wrap gap-1 mt-1">
          <LawArticleModal legalBasis="상증법 §47" label="§47 증여세 과세가액" />
        </div>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((pg, i) => {
          const reason = excludedReason(pg);
          // 「다른 사람」으로 답한 같은 그룹 회차 — 입력 목록 표와 같은 문구·testid (SDU-3)
          const answeredDifferent =
            reason !== null &&
            !!mainDonor &&
            needsSameDonorAnswer(pg, mainDonor, giftDate ?? "") &&
            isAnsweredDifferentDonor(pg);
          const shownAmount = agg && reason === null ? priorAggregatedValue(pg) : pg.giftAmount;
          return (
            <li key={`${pg.giftDate}-${i}`} className="px-4 py-2 flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-gray-600 dark:text-gray-400">
                  {pg.giftDate} {pg.donor && `· ${GIFT_DONOR_LABELS[pg.donor]}`}
                </span>
                {answeredDifferent ? (
                  <span className={BADGE} data-testid={`gift-result-prior-different-donor-${i}`}>
                    다른 사람 · 합산 제외
                  </span>
                ) : (
                  reason !== null && (
                    <span className={BADGE} data-testid={`gift-result-prior-excluded-${i}`}>
                      {reason}
                    </span>
                  )
                )}
                {priorGifts[i].sourceCalculationId && (
                  <span
                    className="inline-flex items-center gap-0.5 text-micro bg-violet-100 text-violet-800 rounded px-1.5 py-0.5"
                    title="저장된 증여세 이력에서 자동 입력된 회차"
                  >
                    📋 이력
                  </span>
                )}
              </div>
              <span className={reason === null ? "font-medium" : "text-muted-foreground"}>
                {formatKRW(shownAmount)}
                {agg && reason === null && shownAmount !== pg.giftAmount && (
                  <span className="ml-1 text-caption text-muted-foreground">(감면농지 과세부분)</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
