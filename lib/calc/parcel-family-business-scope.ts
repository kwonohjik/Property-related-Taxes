/**
 * 다필지(여러 필지로 나눠 계산하는 토지) × 가업상속공제 의제 취득가액(「소득세법」 §97의2④) — **지원하지 않는다**(사용자 결정 2026-12-24).
 *
 * 가업상속공제 단계(`transfer-tax-family-business.ts`)는 의제 취득가액을 자산 단위 취득가액 자리에 넣어 다시 계산하는데, 다필지 분기는
 * 필지 칸의 취득가액만 읽어 그 값이 버려진다 — 세액은 공제를 넣지 않은 것과 같은데 결과에는 가업상속공제 상세가 붙었다
 * (실측 mock: 양도가 10억 · 상속 평가액 3억 · 피상속인 취득가 1억 · 적용률 50% → 결정세액 209,970,000 대신 192,330,000).
 *
 * ⑧(`validateAssetAcquisition`) · ⑫(`refineParcels`) · ⑤(다필지 토글 안 안내)가 **같은 문구**를 쓴다.
 * 선례: `parcel-burdened-gift-scope.ts`. 안내하는 우회(필지마다 자산으로 나눠 모두 가업상속공제)는 한 자산 계산과 같은 값이다(FP-3).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { isMultiParcelLand } from "./multi-parcel-sec163-9";
import { sendsFamilyBusinessInheritance } from "./transfer-fb-gate";

export const PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE =
  "여러 필지로 나눠 계산하는 토지는 가업상속공제 의제 취득가액(소득세법 §97의2④)을 지원하지 않습니다 — 입력한 가업상속공제가 필지별 취득가액에 반영되지 않아 계산을 막습니다. 「여러 필지를 각각 다른 시기에 취득」을 끄고, 필지마다 자산을 따로 추가해 가업상속공제를 입력하세요(피상속인 취득가액·상속개시일 현재 자산가액을 필지별로 입력). 가업상속공제를 받지 않은 토지라면 가업상속공제 입력을 해제하세요.";

/** ⑧·⑤용 — ④가 필지 목록과 가업상속공제를 함께 싣는 폼 자산인가. 필지 0개·취득원인이 상속이 아닌 잔재는 ④가 싣지 않아 여기서 막지 않는다. */
export function isParcelFamilyBusinessUnsupported(
  a: Parameters<typeof isMultiParcelLand>[0] & Parameters<typeof sendsFamilyBusinessInheritance>[0] & Pick<AssetForm, "familyBusinessInheritance">,
): boolean {
  return isMultiParcelLand(a) && a.familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance(a);
}

/** ⑫용 — API 요청이 필지 목록과 가업상속공제를 함께 싣는가(다필지 분기 진입 조건 = `parcels` 1개 이상). */
export function isParcelFamilyBusinessRequest(d: { parcels?: ReadonlyArray<unknown>; familyBusinessInheritance?: unknown }): boolean {
  return (d.parcels?.length ?? 0) > 0 && !!d.familyBusinessInheritance;
}
