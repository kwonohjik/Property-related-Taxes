/**
 * 상속세 사전증여 두 목록의 일치 — 과세가액에 더하는 목록(`preGiftsWithin10Years`)과 증여세액공제용 목록(`creditInput.priorGifts`).
 *
 * 화면(InheritanceTaxForm)은 한 배열을 두 곳에 싣는다. 서버에 직접 보낸 요청이 한쪽만 싣거나 값을 다르게 실으면
 * 가산과 공제가 서로 다른 증여를 보고 세액을 냈다 — ⑫가 이 술어로 막는다. 순서와 키 순서는 보지 않는다.
 * 증여세(`priorGiftsWithin10Years`)는 목록이 하나뿐이라 대상이 아니다.
 */
import { stableStringify } from "@/lib/storage/content-hash";

export const PRIOR_GIFT_LISTS_MISMATCH_MESSAGE =
  "상속세 과세가액에 더하는 사전증여와 증여세액공제에 쓰는 사전증여가 서로 다릅니다. 두 목록에 같은 증여를 같은 금액으로 보내야 합니다 (상속세 및 증여세법 §13① · §28①).";

const canonical = (rows: readonly unknown[] | undefined) => (rows ?? []).map(stableStringify).sort();

export function priorGiftListsMismatch(
  aggregated: readonly unknown[] | undefined,
  credited: readonly unknown[] | undefined,
): boolean {
  const a = canonical(aggregated);
  const b = canonical(credited);
  return a.length !== b.length || a.some((row, i) => row !== b[i]);
}
