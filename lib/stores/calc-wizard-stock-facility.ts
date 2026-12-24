/**
 * 주식 양도세 폼 — 회원권(시설물이용권 · 소득세법 §94①4호 나목) 슬라이스 (①②③).
 *
 * 양도가액·취득가액·매매사례가액·증여자 값·필요경비는 기존 주식 칸을 같이 쓴다. 여기에는 회원권에만 있는 값만 둔다.
 */
export interface StockFacilityFormSlice {
  /** "" = 회원권이 아님. `marketType: "other_asset"`일 때만 의미가 있다 */
  otherAssetKind: "" | "facility_right" | "facility_right_share";
  /** 취득 당시 시가표준액(원) */
  facilityStdPriceAtAcquisition: string;
  /** 양도 당시 시가표준액(원) */
  facilityStdPriceAtTransfer: string;
  /** 추계 취득가액의 종류 — 계산은 매매사례가액과 같다 */
  facilityEstimateBasis: "sale_case" | "appraisal";
}

export function createInitialStockFacilitySlice(): StockFacilityFormSlice {
  return {
    otherAssetKind: "",
    facilityStdPriceAtAcquisition: "",
    facilityStdPriceAtTransfer: "",
    facilityEstimateBasis: "sale_case",
  };
}

/** 저장된 폼 복원 — 회원권 이전 이력에는 키가 없으므로 기본값("" = 주식)으로 채운다 */
export function normalizeStockFacilitySlice(raw: Record<string, unknown>): StockFacilityFormSlice {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const kind = raw.otherAssetKind;
  return {
    otherAssetKind:
      raw.marketType === "other_asset" && (kind === "facility_right" || kind === "facility_right_share") ? kind : "",
    facilityStdPriceAtAcquisition: str(raw.facilityStdPriceAtAcquisition),
    facilityStdPriceAtTransfer: str(raw.facilityStdPriceAtTransfer),
    facilityEstimateBasis: raw.facilityEstimateBasis === "appraisal" ? "appraisal" : "sale_case",
  };
}
