import { appliedRental973Echo, redevRental973RateText } from "@/lib/tax-engine/redevelopment-rental973-display";
import type { Rental97Result } from "@/lib/tax-engine/transfer-reductions/types";

/**
 * PDF 「장기보유특별공제 (N%)」 라벨에 율을 붙일지 — 순수 leaf.
 *
 * 가업상속공제 자산 §95④ 후단(`fbLthdDetail`)은 부분별 양도차익 × 부분별 공제율이라 하나의 율이 없다.
 * `longTermHoldingRate`는 공제액 ÷ 과세대상 양도차익(표시 전용)이어서 소수 1자리로 찍으면 공제액과 어긋난다
 * (교재 사례 970,000,000 × 26.3% = 255,110,000 ≠ 255,400,000). 부분별 율은 계산 단계 문구가 싣는다.
 *
 * @param byAggregation 합산 어댑터가 아닌 단건·구 이력에서만 율을 적는 기존 규칙(`ResultPdfTransferSections`)의 판정값
 */
export function lthdRateShownInPdf(r: { fbLthdDetail?: unknown; redevelopmentDetail?: unknown; parcelDetails?: unknown; splitDetail?: unknown }, byAggregation: boolean): boolean {
  // 재개발·재건축은 분기별 율(`redevelopmentDetail`)이고 최상위 율은 0이다 — «(0%)»가 된다.
  // 다필지(2필지 이상)는 공제액 ÷ 과세대상 합이라 어느 필지의 율도 아니다(pdf-transfer-04). 필지별 율은 필지 카드가 싣는다.
  const multiParcel = Array.isArray(r.parcelDetails) && r.parcelDetails.length >= 2;
  // 토지·건물 분리 취득은 파트마다 율이 달라 엔진이 최상위 율을 0으로 둔다 — «(0.0%)»가 된다. 파트별 율은 계산 단계 문구가 싣는다.
  return byAggregation && r.fbLthdDetail === undefined && r.redevelopmentDetail === undefined && r.splitDetail === undefined && !multiParcel;
}

/** 조특법 §97의3 특례를 적용한 자산의 율 표기 「임대분 70% · 그 밖 24%」 — 최상위 율은 두 율을 섞은 값(예 57.2%)이라 쓰지 않는다. 특례가 없으면 undefined. */
export function rental973RateLabel(r: { rental97LthdDetail?: unknown; longTermHoldingDeduction?: unknown }): string | undefined {
  return redevRental973RateText(appliedRental973Echo(r.rental97LthdDetail as Rental97Result | undefined, Number(r.longTermHoldingDeduction)));
}
