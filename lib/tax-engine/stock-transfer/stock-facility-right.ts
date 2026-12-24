/**
 * 시설물이용권(회원권 · 법 §94①4호 나목) — 판정 술어와 시기 경계의 단일 소스.
 *
 * 저장·전송 형태는 `marketType: "other_asset"` + `otherAssetKind`다. 다목·라목 주식과 시장 유형이 같으므로
 * 회원권 여부는 **반드시 이 술어로** 가른다(엔진·④·⑧·⑫·화면 공용).
 */

export type FacilityRightKind = "facility_right" | "facility_right_share";

type FacilityFacts = { marketType?: string; otherAssetKind?: string };

/** 회원권(이용권 또는 주주회원권)인가 */
export function isFacilityRight(x: FacilityFacts): boolean {
  return (
    x.marketType === "other_asset" &&
    (x.otherAssetKind === "facility_right" || x.otherAssetKind === "facility_right_share")
  );
}

/** 이용권이 딸린 주식(주주회원권)인가 — 기준시가가 시가표준액이 아니다(영 §165⑧1호) */
export function isFacilityRightShare(x: FacilityFacts): boolean {
  return isFacilityRight(x) && x.otherAssetKind === "facility_right_share";
}

/** 의제취득일(영 §162⑦1호) — 그 전 취득분은 취득가액 산정 규정이 달라 계산하지 않는다 */
export const FACILITY_ACQUISITION_MIN_DATE = "1985-01-01";
/** 시가표준액 기준 규정 — 대통령령 제21301호 부칙 제3조(시행 후 양도하는 분부터) */
export const FACILITY_TRANSFER_MIN_DATE = "2009-02-04";
/** 시가표준액 대체 산식(소칙 §81③ — 2009.4.14. 신설) — 기획재정부령 제71호 부칙 제3조(시행 후 양도하는 분부터) */
export const FACILITY_SUBSTITUTE_TRANSFER_MIN_DATE = "2009-04-14";
/** 이월과세 세액 비교(법 §97의2②3호) 시행일 — 법률 제14389호 부칙 제1조 단서 */
export const FACILITY_CARRYOVER_TRANSFER_MIN_DATE = "2017-07-01";
/** 증여자 자본적지출 승계(법 §97의2①2호) — 이 날 이후 양도분부터 */
export const FACILITY_DONOR_CAPEX_TRANSFER_MIN_DATE = "2024-01-01";
