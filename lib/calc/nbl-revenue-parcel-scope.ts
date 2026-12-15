/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) — **④ 전송 · ⑤ 렌더 · ⑧ 검증이 같이 읽는 술어** (단일 소스). 선례 `nbl-revenue-period-scope.ts`.
 *
 * 따로 쓰면 한쪽만 바뀌어 막다른 길이 된다 — 화면에서 숨은 stale 필지 행이 전송돼 ⑫가 400으로 막거나, 엔진이 읽지 않는 칸을 ⑧이 요구한다.
 * 그래서 «토글이 적용되는가»(`nblRevenuePerParcelApplies`)·«엔진이 필지별로 계산하는가»(`nblRevenuePerParcelOn`)·«전송 칸»(`revenueParcelWireFields`)을 이 파일 하나에 둔다.
 *
 * 규칙(계획서 §0 Q-B · §3):
 *   · 필지가 **2건 이상**이어야 모드가 켜진다(1건은 «합산 1개»와 같아 비활성 — 화면은 토글을 켜면 빈 행을 2건까지 채우고 2건이면 삭제를 막으며, 1건으로 복원된 저장 상태는 ⑭가 `parcels` 키를 빼 단일 계산과 같다).
 *   · 업종 영위 기간(`nblRevenuePeriodOn`)과 **배타**다. 둘 다 true인 저장 상태는 영위 기간이 이긴다 — 이 술어가 거짓이 되고, 전송 칸도 그에 따른다(⑧은 그 상태를 별도 문구로 막는다).
 *   · 켜지면 자산 단위 당해·직전 금액 4칸과 간주임대료(③1호)·공통수입(③2호) 칸은 읽히지 않는다 — ④가 비워 보낸다(v1 미지원 — 숨은 stale 값이 ⑫를 막지 않게).
 *
 * 이 파일은 서버 모듈(`non-business-land-request.ts`)도 import하므로 React 컴포넌트를 import하지 않는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { NblRevenueParcelFormItem } from "@/lib/stores/calc-wizard-asset-nbl-other";
import { consumesRevenueHistory } from "@/lib/tax-engine/non-business-land/land-category";
import { nblRevenuePeriodOn } from "./nbl-revenue-period-scope";

type ParcelScopeAsset = Pick<AssetForm, "nblUseDetailedJudgment" | "nblLandType" | "nblRevenueBusinessType" | "nblRevenuePerParcel" | "nblRevenueParcels" | "nblRevenuePeriodOn">;

/** 필지별 계산을 판정에 쓰려면 필요한 최소 필지 수 — 엔진 `revenueParcelsOf`·⑭ 매퍼·⑫와 같은 값. */
export const REVENUE_PARCEL_MIN = 2;

/** 토글이 이 자산에 적용되는가 — 정밀판정 ON · 기타토지(엔진 `consumesRevenueHistory`) · 수입금액비율 업종 선택. 필지 수·영위 기간 토글은 보지 않는다(⑤가 토글 노출에 쓴다). */
export function nblRevenuePerParcelApplies(asset: Pick<AssetForm, "nblUseDetailedJudgment" | "nblLandType" | "nblRevenueBusinessType">): boolean {
  return !!asset.nblUseDetailedJudgment && consumesRevenueHistory(asset.nblLandType) && !!asset.nblRevenueBusinessType;
}

/** 저장된 필지 행(없으면 빈 목록). */
export function nblRevenueParcelRowsOf(asset: Pick<AssetForm, "nblRevenueParcels">): readonly NblRevenueParcelFormItem[] {
  return asset.nblRevenueParcels ?? [];
}

/** 토글이 켜지고 필지가 2건 이상인데 영위 기간도 켜져 있다 — 배타 위반(⑧이 막는다). */
export function nblRevenueParcelPeriodConflict(asset: ParcelScopeAsset): boolean {
  return nblRevenuePerParcelApplies(asset) && asset.nblRevenuePerParcel === true && nblRevenueParcelRowsOf(asset).length >= REVENUE_PARCEL_MIN && nblRevenuePeriodOn(asset as AssetForm);
}

/** 엔진이 필지별로 계산한다 — 적용 ∧ 토글 ∧ 필지 2건 이상 ∧ 영위 기간 꺼짐. 이 값이 거짓이면 현행(OFF)과 같다. ④ 전송 · ⑤ 렌더 · ⑧ 검증이 같이 읽는다. */
export function nblRevenuePerParcelOn(asset: ParcelScopeAsset): boolean {
  return nblRevenuePerParcelApplies(asset) && asset.nblRevenuePerParcel === true && nblRevenueParcelRowsOf(asset).length >= REVENUE_PARCEL_MIN && !nblRevenuePeriodOn(asset as AssetForm);
}

/**
 * ④ 와이어 — 술어가 거짓이면 **반드시** `false`·`[]`로 덮어 쓴다(`nbl*` prefix-pick은 저장값을 그대로 싣는다 — 숨은 stale 행이 닿으면 ⑧은 건너뛰는데 ⑫가 400으로 막는다).
 * 참이면 필지 행과, 읽히지 않는 자산 단위 칸을 비운 값(`single`)을 함께 돌려준다 — 호출처가 `nblFields` 스프레드 **뒤**에 펼친다.
 */
export function revenueParcelWireFields(asset: ParcelScopeAsset): {
  nblRevenuePerParcel: boolean;
  nblRevenueParcels: NblRevenueParcelFormItem[];
} & Partial<Pick<AssetForm, "nblRevenueCurrentRevenue" | "nblRevenueCurrentLandValue" | "nblRevenuePriorRevenue" | "nblRevenuePriorLandValue" | "nblRevenueCurrentDeposit" | "nblRevenueCurrentRentDays" | "nblRevenuePriorDeposit" | "nblRevenuePriorRentDays" | "nblRevenueCommonApportion" | "nblRevenueCommonRevenue" | "nblRevenueOtherLandValue" | "nblRevenuePriorCommonRevenue" | "nblRevenuePriorOtherLandValue">> {
  if (!nblRevenuePerParcelOn(asset)) return { nblRevenuePerParcel: false, nblRevenueParcels: [] };
  return {
    nblRevenuePerParcel: true,
    nblRevenueParcels: nblRevenueParcelRowsOf(asset).map((r) => ({ id: r.id, landArea: r.landArea, currentRevenue: r.currentRevenue, currentLandValue: r.currentLandValue, priorRevenue: r.priorRevenue, priorLandValue: r.priorLandValue })),
    nblRevenueCurrentRevenue: "", nblRevenueCurrentLandValue: "", nblRevenuePriorRevenue: "", nblRevenuePriorLandValue: "",
    nblRevenueCurrentDeposit: "", nblRevenueCurrentRentDays: "", nblRevenuePriorDeposit: "", nblRevenuePriorRentDays: "",
    nblRevenueCommonApportion: false, nblRevenueCommonRevenue: "", nblRevenueOtherLandValue: "", nblRevenuePriorCommonRevenue: "", nblRevenuePriorOtherLandValue: "",
  };
}
