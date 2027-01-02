/**
 * 자산별 가산세 합계 — 예정신고 값을 주입한 입력 하나가 내는 국세 신고불성실·납부지연 + 농특세분 + 지방소득세분.
 * 단건 finalize(STEP 12)와 같은 leaf를 같은 순서로 부른다. 세액이 같은 감면 조합(조특법 §127⑦)의 가산세를 비교할 때만 쓴다(세액 산출은 엔진이 한다).
 */
import { calculateTransferTaxPenalty } from "./transfer-tax-penalty";
import { computeRuralSurtaxDelayedPenalty } from "./transfer-tax-rural-surtax-penalty";
import { computeLocalIncomePenalty } from "./transfer-tax-local-income-penalty";
import type { PreliminaryFilingTax } from "./transfer-tax-preliminary-filing";
import type { TransferTaxInput } from "./types/transfer.types";

export function preliminaryPenaltyTotal(
  enriched: Pick<TransferTaxInput, "filingPenaltyDetails" | "delayedPaymentDetails">,
  filing: PreliminaryFilingTax,
): number {
  const { filingPenaltyDetails, delayedPaymentDetails } = enriched;
  if (!filingPenaltyDetails && !delayedPaymentDetails) return 0;
  const detail = calculateTransferTaxPenalty({ filing: filingPenaltyDetails, delayedPayment: delayedPaymentDetails });
  const rural = computeRuralSurtaxDelayedPenalty(delayedPaymentDetails, filing.ruralSurtax);
  const local = computeLocalIncomePenalty(filingPenaltyDetails, detail, {
    delayed: delayedPaymentDetails,
    own: { determinedTax: filing.determinedTax, basisDelta: filing.localBasisDelta },
  });
  return detail.totalPenalty + (rural?.penalty ?? 0) + (local?.total ?? 0);
}
