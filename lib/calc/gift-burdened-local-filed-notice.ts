/**
 * A-6 — 증여 마법사 부담부증여 양도세의 같은 안내(결과 카드). 노출 조건은 ④가 신고 시기 답을 싣는 범위와 같다.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolvePropertyType } from "./gift-burdened-transfer-api";
import {
  giftBurdenedAddressText,
  giftBurdenedRegionCode,
  giftBurdenedSurchargeReliefInScope,
} from "./gift-burdened-one-house";
import { localFiledFrom2027Text } from "./local-filed-from-2027-notice";

export function giftBurdenedLocalFiledNotice(item: EstateItem, giftDate: string | undefined): string | null {
  const bgt = item.burdenedGiftTransferTax;
  if (!bgt || !giftDate || bgt.filedFrom2027 !== "no" || bgt.surchargeReliefHouse === "no") return null;
  if (resolvePropertyType(item.category, bgt.isHousing) !== "housing") return null;
  if (!giftBurdenedSurchargeReliefInScope(bgt, giftBurdenedRegionCode(item), giftDate, giftBurdenedAddressText(item))) return null;
  return localFiledFrom2027Text(giftDate, true) ?? null;
}

/** 부담부증여 자산 전체 중 첫 안내 — 문장은 증여일로만 정해져 자산마다 같다. */
export function giftBurdenedLocalFiledNoticeOf(items: readonly EstateItem[], giftDate: string | undefined): string | null {
  for (const item of items) {
    const text = giftBurdenedLocalFiledNotice(item, giftDate);
    if (text) return text;
  }
  return null;
}
