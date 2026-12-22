/**
 * 증여세 R-6 탈락 회차 입력 칸 노출 — 「그 회차 납부세액공제」(겹쳐 쌓이지 않는 합산 합산 회차)·「그 회차 증여세 과세가액」(역산 공제가
 * 한도보다 작은 탈락 회차)을 여는 증여일. ⑧·⑫ 게이트(`giftDropoutPriorDeductionIssue`)와 같은 엔진·판정 함수를 쓴다(단일 소스).
 * 증여세 마법사(`components/calc/PriorGiftInput.tsx`)와 같은 판정을 양도세 부담부증여·초과배당 의제 화면이 쓴다.
 */
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { droppedRoundTaxableValueCheck } from "@/lib/calc/gift-dropped-round-taxable-value";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface R6PriorInputDates {
  /** 「그 회차 납부세액공제」 칸을 여는 합산 회차 증여일 */
  roundCreditDates: string[];
  /** 「그 회차 증여세 과세가액」 칸을 여는 탈락 회차 증여일 */
  taxableValueDate?: string;
}

export function r6PriorInputDates(
  giftDate: string | undefined,
  donor: GiftDonorRelation | undefined,
  priorGifts: readonly PriorGift[],
): R6PriorInputDates {
  if (!giftDate || giftDate.length !== 10 || !donor || priorGifts.length === 0) return { roundCreditDates: [] };
  const taxableValueDate = droppedRoundTaxableValueCheck(giftDate, donor, priorGifts)?.droppedDate;
  return {
    roundCreditDates: aggregatePriorGiftsForGift([...priorGifts], giftDate, donor).nestedChainRoundDates ?? [],
    ...(taxableValueDate ? { taxableValueDate } : {}),
  };
}
