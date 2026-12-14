/**
 * 「개발제한구역 안」 입력 — 화면 노출·전송·검증이 같은 엔진 술어(`consumesDevelopmentRestrictionZone`)를 읽는다.
 *
 * 영 §168의8④(농지)·§168의10④(목장)·§168의14③1의2호 단서(농지·임야·목장용지)는 도시지역에서 녹지지역 및 개발제한구역을 제외한다.
 * 용도지역(주·상·공)과 겹칠 때만 판정이 바뀌므로 그 조합에서만 묻는다. 안 묻는 조합의 저장값(stale)은 보내지도 읽지도 않는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { consumesDevelopmentRestrictionZone } from "@/lib/tax-engine/non-business-land/land-category";

type Source = Pick<AssetForm, "nblLandType" | "nblZoneType" | "nblExemptAncestor8YearFarming" | "nblIsDevelopmentRestrictionZone">;

/** 이 칸을 화면에 보일 조합인가 (⑤). */
export function showsDevelopmentRestrictionZoneField(asset: Source): boolean {
  return consumesDevelopmentRestrictionZone(asset.nblLandType, asset.nblZoneType, asset.nblExemptAncestor8YearFarming === true);
}

/** 판정에 쓰는 「개발제한구역 안」 값 (④ 전송 · ⑧ 검증 · 클라이언트 미러). 칸이 안 보이는 조합이면 false. */
export function nblDevelopmentRestrictionZoneOf(asset: Source): boolean {
  return showsDevelopmentRestrictionZoneField(asset) && asset.nblIsDevelopmentRestrictionZone === true;
}
