/**
 * «이번 증여자와 같은 사람인가» 답의 정리 — 답은 «현재 증여자» 기준이라 증여자가 바뀌면 지운다.
 * 증여자 onChange에서 호출한다(useEffect 미러링 아님).
 */
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export function clearSameDonorAnswers(priorGifts: PriorGift[]): PriorGift[] {
  return priorGifts.map((p) =>
    p.sameDonorAsCurrent === undefined ? p : { ...p, sameDonorAsCurrent: undefined },
  );
}
