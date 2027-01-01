/** (3) 저가양수·고가양도 §35 — 기존 detectBargainTransfer(본칙 정정본) DeemedGiftResult 어댑터 */
import { detectBargainTransfer, type BargainTransferInput } from "../bargain-transfer";
import { GIFT } from "../legal-codes";
import { bargainListedExclusionNotice } from "../inheritance-gift-2028";
import { relatedPartyAnnualAggregationNotice } from "../related-party-price-notices";
import type { DeemedGiftResult } from "./types";

export function calcBargainTransferGift(input: BargainTransferInput): DeemedGiftResult {
  const r = detectBargainTransfer(input);
  const listedExclusionNotice = bargainListedExclusionNotice(input.isRelatedParty, input.isExcludedTransaction, input.giftDate);
  return {
    type: "bargain_transfer",
    applied: r.isSubjectToGiftTax,
    deemedGiftValue: r.deemedGiftAmount,
    breakdown: r.breakdown,
    exclusionReason: r.exclusionReason,
    legalBasis: GIFT.BARGAIN_TRANSFER,
    thresholdEcho: {
      rateThresholdMet: r.thresholdCheck.rateThresholdMet,
      absoluteThresholdMet: r.thresholdCheck.absoluteThresholdMet,
    },
    ...(listedExclusionNotice ? { listedExclusionNotice } : {}),
    // 상증법 §43② · 상증령 §32의4 1의2호 — 1년 내 동일 거래 합산은 입력이 없어 1건 기준. 차액을 계산한 경우만 고지(세액 불변 ·
    // 사용자 결정 2026-12-07 «고지만» — 합산 시 3억 공제를 1년에 한 번만 하는지 해석례 미확보). 가격 조정(RP-2)과 같은 문구.
    ...(r.priceDifference > 0 ? { annualAggregationNotice: relatedPartyAnnualAggregationNotice(input.transactionType) } : {}),
  };
}
