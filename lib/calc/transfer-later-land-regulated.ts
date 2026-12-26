/**
 * 나중에 취득한 부수토지의 **토지 취득일 기준 조정대상지역** — ④ 전송·⑤ 안내 공용 leaf (설계 `docs/00-pm/later-land-residence-requirement.plan.md` §3-4).
 *
 * 그 자산의 소재지 + 토지(카드) 취득일로 `judgeRegulatedArea`를 직접 부른다. 주택 쪽 토글·값(`wasRegulatedAtAcquisition`)으로 대신하지 않는다.
 * 엔진은 법정동코드가 있으면 코드로 다시 판정하고 이 값은 코드가 없을 때만 읽는다(`later-land-residence.ts`).
 * 토지가 건물보다 나중 취득이 아니거나 소재지·날짜가 없으면 싣지 않는다.
 */
import { judgeRegulatedArea } from "@/lib/regulated-area";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export type LandLocation = Partial<Pick<AssetForm, "regionCode" | "regionInDesignatedDistrict" | "addressRoad" | "addressJibun">>;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function landRegulatedAtAcquisitionPayload(
  location: LandLocation,
  /** ④가 그 자산에 싣는 값 — 토지(카드) 취득일 · 주택(건물) 취득일 */
  sent: { landDate?: unknown; houseDate?: unknown },
  /** `location`에 법정동코드가 없을 때의 폼-전역 코드(주 자산 ④ `regionCode` 폴백과 같다) */
  formRegionCode?: string,
): { landWasRegulatedAtAcquisition?: boolean } {
  const { landDate, houseDate } = sent;
  if (typeof landDate !== "string" || typeof houseDate !== "string" || !YMD.test(landDate) || !YMD.test(houseDate) || landDate <= houseDate) return {};
  const regionCode = location.regionCode || formRegionCode || undefined;
  const address = location.addressRoad || location.addressJibun || undefined;
  if (!regionCode && !address) return {};
  const judged = judgeRegulatedArea({ address, regionCode, inDistrict: location.regionCode ? location.regionInDesignatedDistrict : undefined }, landDate);
  return { landWasRegulatedAtAcquisition: judged.isRegulated };
}
