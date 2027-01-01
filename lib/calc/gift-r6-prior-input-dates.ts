/**
 * 증여세 R-6 탈락 회차 입력 칸 노출 — 「그 회차 납부세액공제」(겹쳐 쌓이지 않는 합산 합산 회차)·「그 회차 증여세 과세가액」(역산 공제가
 * 한도보다 작은 탈락 회차)을 여는 증여일. ⑧·⑫ 게이트(`giftDropoutPriorDeductionIssue`)와 같은 엔진·판정 함수를 쓴다(단일 소스).
 * 증여세 마법사(`components/calc/PriorGiftInput.tsx`)와 같은 판정을 양도세 부담부증여·초과배당 의제 화면이 쓴다.
 */
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { isReducedFarmlandRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundCandidateRows } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundEnteredEarlierMeetsThreshold } from "@/lib/tax-engine/gift-prior-round-rules";
import { roundRowsOn } from "@/lib/tax-engine/gift-prior-round-rules";
import { droppedRoundTaxableValueCheck } from "@/lib/calc/gift-dropped-round-taxable-value";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface R6PriorInputDates {
  /** 「그 회차 납부세액공제」 칸을 여는 증여일 — 겹쳐 쌓이지 않는 합산의 합산 회차 · 뒤 회차가 1천만원 미달로 합산하지 않은 앞 회차 */
  roundCreditDates: string[];
  /**
   * 「그 회차 증여세 과세가액」 칸을 여는 증여일 — 가장 최근 회차(§47② 임계를 입력 행만으로 정할 수 없을 때 — 값이 있어도 판정에 쓰이므로
   * 계속 연다)·만료 회차 대신 쓰는 회차·더 이른 탈락 회차를 합산했는지 정할 수 없는 탈락 회차·역산 공제가 한도보다 작은 탈락 회차. 판정 순서대로(가장 최근 회차 먼저)
   */
  taxableValueDates: string[];
  /** 지금 문구가 고치라고 하는 「그 회차 증여세 과세가액」 회차 — 오류 칸 이동용(엔진 `undecidedRoundDates` 첫 회차) */
  unresolvedValueDate?: string;
}

export function r6PriorInputDates(
  giftDate: string | undefined,
  donor: GiftDonorRelation | undefined,
  priorGifts: readonly PriorGift[],
): R6PriorInputDates {
  if (!giftDate || giftDate.length !== 10 || !donor || priorGifts.length === 0) return { roundCreditDates: [], taxableValueDates: [] };
  const agg = aggregatePriorGiftsForGift([...priorGifts], giftDate, donor);
  const droppedDate = droppedRoundTaxableValueCheck(giftDate, donor, priorGifts)?.droppedDate;
  // 감면 농지 회차 — 앞 증여 합계가 1천만원 미만이면 ⑧·⑫가 이 값을 묻는다(값을 넣은 뒤에도 고칠 수 있게 계속 연다)
  const latestDate = agg.matchedPriorGifts[0]?.giftDate;
  const latestRows = latestDate === undefined ? [] : roundRowsOn(priorGifts, latestDate, giftDate, donor);
  const farmlandDate =
    latestDate !== undefined &&
    latestRows.some(isReducedFarmlandRow) &&
    roundCandidateRows(priorGifts, latestDate, giftDate, donor).some((g) => g.giftDate < latestDate) &&
    !roundEnteredEarlierMeetsThreshold(priorGifts, latestDate, giftDate, donor)
      ? latestDate
      : undefined;
  return {
    roundCreditDates: [...new Set([...(agg.nestedChainRoundDates ?? []), ...(agg.separateRoundCreditDates ?? [])])],
    taxableValueDates: [
      ...new Set([agg.roundThresholdValueDate, ...(agg.extraThresholdValueDates ?? []), droppedDate, farmlandDate].filter((d): d is string => d !== undefined)),
    ],
    ...(agg.undecidedRoundDates ? { unresolvedValueDate: agg.undecidedRoundDates[0] } : {}),
  };
}
