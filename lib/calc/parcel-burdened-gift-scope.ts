/**
 * 다필지(여러 필지로 나눠 계산하는 토지) × 부담부증여 — **지원하지 않는다**(계획서 `docs/00-pm/companion-multi-parcel-support.plan.md` Q-2 a).
 *
 * 다필지 분기(`transfer-tax-multi-parcel-branch.ts`)는 필지 칸의 취득가액을 그대로 뺀다. 「소득세법 시행령」 §159①1호는 취득가액에도
 * 채무비율(채무액 ÷ 증여가액)을 곱하는데 그 단계가 통째로 빠져 취득가액이 전액 공제됐다
 * (실측: 증여가액 10억 · 채무 6억 · 취득가 1억 · 같은 날 취득한 필지 2개 → 결정세액 141,540,000 대신 129,060,000).
 *
 * ⑧(`validateAssetAcquisition`) · ⑫(`refineParcelNoBurdenedGift`) · ⑤(다필지 토글 안 안내)가 **같은 술어·같은 문구**를 쓴다.
 * 선례: 다필지 × 이월과세(`parcel-carryover-scope.ts`). 안내하는 우회(필지마다 자산으로 나눠 모두 부담부증여)는 한 자산 계산과 같은 값이다(BP-3).
 */
import { isMultiParcelLand } from "./multi-parcel-sec163-9";

export const PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE =
  "여러 필지로 나눠 계산하는 토지는 부담부증여를 지원하지 않습니다 — 필지별 취득가액에 채무비율이 반영되지 않아 계산을 막습니다. 「여러 필지를 각각 다른 시기에 취득」을 끄고, 필지마다 자산을 따로 추가해 모두 부담부증여로 입력하세요(증여가액·채무·취득가액을 필지별로 입력).";

type ParcelAsset = Parameters<typeof isMultiParcelLand>[0];

/** ⑧·⑤용 — 폼 자산이 다필지 토지이면서 부담부증여인가. 필지가 0개면 ④가 다필지로 보내지 않아 정상 계산되므로 막지 않는다. */
export function isParcelBurdenedGiftUnsupported(a: ParcelAsset & { transferType?: string; acquisitionCause?: string }): boolean {
  return isMultiParcelLand(a) && isBurdenedGift(a);
}

/** ⑫용 — API 요청이 필지 목록과 부담부증여를 함께 싣는가(다필지 분기 진입 조건 = `parcels` 1개 이상). */
export function isParcelBurdenedGiftRequest(d: { parcels?: ReadonlyArray<unknown>; transferType?: string; acquisitionCause?: string; burdenedGiftInfo?: unknown }): boolean {
  return (d.parcels?.length ?? 0) > 0 && (isBurdenedGift(d) || d.burdenedGiftInfo !== undefined);
}

/** ④ `isBurdenedGift`(`transfer-tax-api-primary-context.ts`)와 같은 판정 — 옛 저장분은 취득원인에 값이 있다. */
function isBurdenedGift(a: { transferType?: string; acquisitionCause?: string }): boolean {
  return a.transferType === "burdened_gift" || a.acquisitionCause === "burdened_gift";
}
