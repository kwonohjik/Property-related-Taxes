/**
 * «이번 증여자와 같은 사람인가» 답의 정리 — 답은 «현재 증여자» 기준이라 증여자가 바뀌면 지운다.
 * 증여자 onChange에서 호출한다(useEffect 미러링 아님).
 */
import { isSameDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export function clearSameDonorAnswers(priorGifts: PriorGift[]): PriorGift[] {
  return priorGifts.map((p) =>
    p.sameDonorAsCurrent === undefined ? p : { ...p, sameDonorAsCurrent: undefined },
  );
}

/**
 * 동시증여 추가 건의 «다른 사람» 답을 `from`번째 건부터 지운다 — 답은 앞선 건들의 증여자 기준이라
 * 주 건·앞 건의 증여자가 바뀌거나 건이 삭제되면 다시 받는다.
 */
export function clearDifferentDonorFlags<T extends { isDifferentDonorFromEarlier?: boolean }>(
  subs: T[],
  from: number,
): T[] {
  return subs.map((sub, i) =>
    i < from || sub.isDifferentDonorFromEarlier === undefined
      ? sub
      : { ...sub, isDifferentDonorFromEarlier: undefined },
  );
}

/** 동시증여에서 `donor`와 같은 §47② 관계 그룹인 앞선 건 — 주 건 + 앞 추가 건. ⑤ 질문 노출과 ⑧이 함께 쓴다 */
export function earlierSameGroupGifts(
  donor: GiftDonorRelation,
  mainDonor: GiftDonorRelation | "",
  earlierSubs: { donor?: GiftDonorRelation | "" }[],
): { label: string; donor: GiftDonorRelation }[] {
  return [mainDonor, ...earlierSubs.map((s) => s.donor)].flatMap((other, i) =>
    other && isSameDonorGroup(donor, other)
      ? [{ label: i === 0 ? "현재 신고 건" : `동시증여 건 ${i}`, donor: other }]
      : [],
  );
}
