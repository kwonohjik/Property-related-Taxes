/**
 * 연간 합산 결과 — 폼 1건이 여러 결과 행으로 나뉜 **조각**의 건별 신고서 입력.
 *
 * 일반건물(토지·건물)·겸용주택(주택·상가)·이월과세 채무 인수분(`__purchased`)은 폼 1건이 여러 행이 된다. 건별 신고서(`buildRows` 단일 열)는
 * 양도가액·취득일을 폼에서 읽고 취득가액을 「양도가액 − 양도차익 − 필요경비」로 역산하므로, 조각에 폼 값을 그대로 쓰면 양도가액은 물건 전체가 되고
 * 취득가액도 그만큼 커진다(겸용 20억 · 주택 부수토지 취득 177,419,354 → 1,456,107,880). 합산 신고서의 같은 열과 같은 값을 넘긴다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AggregateTransferResult, PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";
import { gbCarryoverAcqDateOverride, getAcqDateForCard, purchasedPartAcqDateOverride } from "./FilingFormTableDateHelpers";
import { multiFormAssetOf, multiFormPropertyIdOf } from "./multi-result-groups";

export interface MultiPieceFilingProps {
  asset?: AssetForm;
  transferPriceOverride?: number;
  acquisitionDateOverride?: string;
}

/** 조각이 아니면 빈 객체 — 폼 값을 그대로 쓴다. */
export function multiPieceFilingProps(breakdown: PerPropertyBreakdown, form: TransferFormData | undefined, result: AggregateTransferResult | undefined): MultiPieceFilingProps {
  const id = breakdown.propertyId;
  const formId = multiFormPropertyIdOf(id);
  // 매입분 꼬리가 붙은 부모 행(`p1`)은 id가 폼 항목 id 그대로다 — 형제 행이 있는지로 가린다.
  const isPiece = formId !== id || !!result?.properties.some((p) => p.propertyId !== id && multiFormPropertyIdOf(p.propertyId) === id);
  if (!isPiece) return {};
  const asset = multiFormAssetOf(form, id);
  return {
    asset,
    transferPriceOverride: breakdown.transferPrice,
    // 날짜 우선순위는 합산 신고서 열(`buildAggregateRows`)과 같다.
    acquisitionDateOverride: (result && (purchasedPartAcqDateOverride(result.properties, id)?.date ?? gbCarryoverAcqDateOverride(result, id))) ?? getAcqDateForCard(asset, id),
  };
}
