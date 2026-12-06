/**
 * §41의3 상장이익 — §63③ 최대주주 할증 100분의 50 초과 입력 (④ 화면·⑧ validate 공용 입력 조립).
 *
 * 필요 여부 술어는 엔진 `isListingGainOver50Required`(정산기준일 2019.12.31. 이전 + 최대주주 + 배제 대상 아님) 하나다 —
 * 화면 칸 노출·⑧ 차단·⑫ 필수가 같은 술어를 부른다(3중 일치). 정산기준일은 엔진이 상장일·보유자 사유일로 도출한다.
 */
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { isListingGainOver50Required } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import { isListingGainExemptKindMissing } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";

type Over50Subject = Parameters<typeof isListingGainOver50Required>[0];

/** 폼 → 엔진 술어 입력. 보유자 사유(사망·증여·양도)를 고르지 않았으면(3개월 경과) 정산기준일은 상장일+3개월 */
export function listingGainOver50Subject(form: DeemedFormState): Over50Subject {
  const kind = form.lgSettlementKind;
  return {
    isMajorShareholder: form.lgMajorShareholder,
    isSurchargeExemptEntity: form.lgSurchargeExempt,
    ...(form.lgSurchargeExempt && form.lgSurchargeExemptKind ? { surchargeExemptKind: form.lgSurchargeExemptKind } : {}),
    eventDate: form.lgEventDate,
    ...(kind === "death" || kind === "gift" || kind === "transfer"
      ? { settlementEvent: { kind, date: form.lgSettlementDate } }
      : {}),
  };
}

/** 할증 배제를 켰는데 사유 구분(중소·결손 / 중견)을 안 골랐나 — ⑧ 차단 */
export function listingGainExemptKindMissing(form: DeemedFormState): boolean {
  return isListingGainExemptKindMissing(listingGainOver50Subject(form));
}

/** 50% 초과 칸을 보이고 ⑧에서 요구해야 하는가 */
export function listingGainOver50Needed(form: DeemedFormState): boolean {
  return isListingGainOver50Required(listingGainOver50Subject(form));
}
