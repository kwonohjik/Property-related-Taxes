/**
 * §41의3·§41의5 요건 판정 S2 — 폼 칸 ↔ 엔진 사실 키. ④(전송)·⑧(공란 차단)·⑤(질문 표시)가 같은 매핑을 쓴다.
 * 어떤 사실을 묻는지는 엔진 `listingRequiredFacts`가 정한다(단일 소스).
 */
import {
  LISTING_FACT_BLANK_MESSAGE,
  listingRequiredFacts,
  type ListingFactKey,
} from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";

/** 엔진 사실 키 → 폼 칸 */
export const LISTING_FACT_FORM_KEY = {
  relatedToMajor: "lgRelatedToMajor",
  sourceIsMajor: "lgSourceIsMajor",
  fundGiftDate: "lgFundGiftDate",
  sellerIsMajor: "lgSellerIsMajor",
  otherCorpHeldByMajor: "lgOtherCorpHeld",
  becomesMajorOfOtherCorp: "lgBecomesMajor",
  mergerCounterpartRelated: "lgMergerCounterpart",
  unfairMethodRecognized: "lgUnfairMethod",
} as const satisfies Record<ListingFactKey, keyof DeemedFormState>;

/** 현재 경로가 묻는 사실 키(경로 미선택·잘못된 경로면 빈 배열) */
export function listingFactKeysFromForm(form: DeemedFormState): ListingFactKey[] {
  if (!form.lgAcqRoute) return [];
  return listingRequiredFacts(form.lgEventType, form.lgAcqRoute) ?? [];
}

/** ④ — 묻는 사실 중 답한 것만 엔진 입력으로(공란은 ⑧이 막는다) */
export function listingFactsFromForm(form: DeemedFormState): Partial<ListingGainInput> {
  const out: Record<string, string> = {};
  for (const key of listingFactKeysFromForm(form)) {
    const v = form[LISTING_FACT_FORM_KEY[key]];
    if (v) out[key] = v;
  }
  return out as Partial<ListingGainInput>;
}

/** ⑧ — 경로·사실 공란 문구(없으면 null) */
export function listingFactsBlankError(form: DeemedFormState): string | null {
  if (!form.lgAcqRoute) return "주식을 어떻게 증여받거나 취득했는지(취득 경로) 선택하세요";
  const keys = listingRequiredFacts(form.lgEventType, form.lgAcqRoute);
  if (!keys) return "다른 법인 주식 취득(3호)은 합병상장이익에만 있습니다 — 취득 경로를 다시 선택하세요";
  for (const key of keys) if (!form[LISTING_FACT_FORM_KEY[key]]) return LISTING_FACT_BLANK_MESSAGE[key];
  return null;
}
