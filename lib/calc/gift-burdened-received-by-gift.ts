/**
 * 증여세 부담부증여 양도 경로 — 증여자가 그 자산을 **증여받아** 취득한 경우의 이월과세 차단 (⑤·⑧ 공용).
 *
 * 「소득세법」 §97의2①: 양도일부터 소급하여 10년(2023.1.1. 전 증여분은 5년) 이내에 배우자·직계존비속에게 증여받은 자산을 양도하면
 * 취득가액을 당초 증여자 기준으로 한다. 부담부증여의 양도분도 같다(재산세과-1059). 이 화면에는 당초 증여자의 취득 정보를 받는 칸이 없어
 * 계산하지 않고 양도소득세 계산기(부담부증여)로 안내한다. 기간은 엔진 `judgeCarryoverEligibility`가 정한다(따로 적지 않는다).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { judgeCarryoverEligibility } from "@/lib/tax-engine/transfer-tax-carryover-eligibility";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

type ReceivedByGiftFields = Pick<BurdenedGiftTransferTaxInput, "acquisitionCause" | "receivedByGift" | "receivedGiftFrom" | "acquisitionDate">;

/** 상속으로 취득했다고 답했으면 증여 질문은 닫힌다(남은 답을 읽지 않는다). */
export function giftBurdenedReceivedByGift(bgt: ReceivedByGiftFields): boolean {
  return bgt.receivedByGift === true && bgt.acquisitionCause !== "inheritance";
}

/** 이월과세 기간 안인가 — 취득일(= 증여받은 날)이나 증여일이 없으면 아직 모른다(false). */
export function giftBurdenedCarryoverApplies(bgt: ReceivedByGiftFields, giftDate: string | undefined): boolean {
  if (!giftBurdenedReceivedByGift(bgt) || (bgt.receivedGiftFrom !== "spouse" && bgt.receivedGiftFrom !== "lineal")) return false;
  const received = toOptionalDate(bgt.acquisitionDate as Date | string | undefined);
  const transfer = toOptionalDate(giftDate);
  if (!received || !transfer) return false;
  return judgeCarryoverEligibility(
    { giftRegistryDate: received, donorRelation: bgt.receivedGiftFrom } as Parameters<typeof judgeCarryoverEligibility>[0],
    transfer,
  ).isEligible;
}

export const GIFT_BURDENED_CARRYOVER_ERROR =
  "배우자·직계존비속에게 증여받은 지 10년(2022.12.31. 이전 증여분은 5년) 안에 넘기는 자산은 당초 증여자의 취득가액으로 계산합니다(소득세법 §97의2). " +
  "이 화면에는 그 입력 칸이 없으니 「양도소득세 함께 계산」을 끄고, 양도소득세 계산기에서 취득 원인 「이월과세」 · 양도 유형 「부담부증여」로 계산하세요.";

/** ⑧ — 관계 미선택이거나 이월과세 대상이면 막는다. */
export function giftBurdenedReceivedByGiftError(bgt: ReceivedByGiftFields, giftDate: string | undefined): string | null {
  if (!giftBurdenedReceivedByGift(bgt)) return null;
  if (!bgt.receivedGiftFrom) return "증여받은 자산이면 누구에게 증여받았는지 선택하세요 (소득세법 §97의2 이월과세 판정).";
  return giftBurdenedCarryoverApplies(bgt, giftDate) ? GIFT_BURDENED_CARRYOVER_ERROR : null;
}
