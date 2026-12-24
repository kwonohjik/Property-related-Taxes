/**
 * 다필지(여러 필지로 나눠 계산하는 토지) × 이월과세(증여) — **지원하지 않는다**(계획서 `docs/00-pm/parcel-carryover-gift.plan.md` Q-1 a).
 *
 * 다필지 분기(`transfer-tax-multi-parcel-branch.ts`)는 필지 칸(수증자 취득일·증여가액)만 읽는다. 「소득세법」 §97의2①(증여자 취득가액·증여세
 * 필요경비)과 증여자 취득일부터의 보유기간이 통째로 빠지고, 이월과세 비교 상세는 A 시나리오 재계산도 다필지 분기를 타 A·B가 같은 값이 됐다
 * (실측: 양도 5억 · 증여가액 3억 · 증여자 1억 · 증여세 2천만 → 결정세액 80,190,000 대신 49,030,000).
 *
 * ⑧(`validateAssetAcquisition` — 이월과세 분기보다 앞) · ⑫(`refineParcelNoCarryover`) · ⑤(다필지 토글 안 안내)가 **같은 술어·같은 문구**를 쓴다.
 * 선례: 겸용주택 × 이월과세(`mixed-use-carryover-scope.ts`). 부담부증여 양도라도 취득원인이 이월과세면 같이 막는다(다필지 분기는 어느 쪽도 이월과세를 읽지 않는다).
 */
export const PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE =
  "여러 필지로 나눠 계산하는 토지는 이월과세(증여) 취득을 지원하지 않습니다 — 증여자 취득가액·취득일이 계산에 반영되지 않아 계산을 막습니다. 「여러 필지를 각각 다른 시기에 취득」을 끄고 증여자 취득 정보로 계산하세요.";

/** ⑤ 안내 — 증여자가 필지마다 다른 때 취득했으면 한 자산 계산으로 나눠 담을 수 없다는 한계까지 적는다. */
export const PARCEL_CARRYOVER_NOTICE =
  "이월과세(증여) 취득은 여러 필지로 나눠 계산하지 않습니다 — 이 토글을 끄고 「이월과세」 칸에 증여자 취득일·취득가액을 입력하세요. 증여자가 필지마다 다른 때 취득했다면 한 자산 계산으로는 필지별 보유기간·취득가액을 나눠 담을 수 없으니 세무 전문가 확인이 필요합니다.";

/**
 * ⑧·⑤용 — 폼 자산이 다필지 토지이면서 이월과세 취득원인인가. 다필지 판정은 ④ `parcelModeActive`(`transfer-tax-api-primary-context.ts`)와 같다 —
 * 필지가 0개면 ④가 다필지로 보내지 않아 이월과세가 정상 계산되므로 막지 않는다(리뷰 LOW-1).
 */
export function isParcelCarryoverUnsupported(a: { assetKind?: string; parcelMode?: boolean; parcels?: ReadonlyArray<unknown>; acquisitionCause?: string }): boolean {
  return a.assetKind === "land" && a.parcelMode === true && (a.parcels?.length ?? 0) > 0 && a.acquisitionCause === "carryover_gift";
}

/** ⑫용 — API 요청이 필지 목록과 이월과세 취득원인을 함께 싣는가(다필지 분기 진입 조건 = `parcels` 1개 이상). */
export function isParcelCarryoverRequest(d: { parcels?: ReadonlyArray<unknown>; acquisitionCause?: string }): boolean {
  return (d.parcels?.length ?? 0) > 0 && d.acquisitionCause === "carryover_gift";
}
