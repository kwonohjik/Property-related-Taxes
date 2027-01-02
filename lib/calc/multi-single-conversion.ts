/**
 * 연간 합산(다건)이 **단건 ④ 본문을 그대로** 건별 항목으로 쓰는 자산 (계획서 `docs/00-pm/multi-open-five-blocked-types.plan.md` Q-1 a · 사용자 결정 2027-01-02).
 *
 * 다필지 토지(「소득세법」 §114⑦)·가업상속 자산(§97의2④)·재개발 완공 APT와 조합원입주권(시행령 §166 · 승계취득분 §97①1호)·겸용주택은 단건 엔진이 서브객체를 직접 읽어 합산 엔진도 그대로 계산한다. 막혔던 이유는 다건 ④⑭가
 * 그 키와 딸린 규칙(자산 단위 취득가액 0 · 가장 이른 필지 취득일 등)을 옮기지 않은 것뿐이다. 키를 하나씩 다건에 더하면 빠진 키가 200으로 다른 세액이 되므로
 * 단건 ④(`buildTransferTaxRequestBody`)·⑭(`buildTransferEngineInput` — `multi/route-property-input.ts`)를 함께 쓴다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isMultiParcelLand } from "./multi-parcel-sec163-9";
import { sendsFamilyBusinessInheritance } from "./transfer-fb-gate";
import { buildTransferTaxRequestBody } from "./transfer-tax-api";

/** 단건 변환에 맡기는 건인가 — 재개발·입주권·겸용주택은 자산 종류로, 나머지는 ④가 `parcels`·`familyBusinessInheritance`를 싣는 조건과 같은 술어로 가른다. */
export function usesSingleConversion(form: TransferFormData): boolean {
  const a = form.assets?.[0];
  if (!a || form.assets.length > 1) return false;
  if (a.assetKind === "redevelopment_apt" || a.assetKind === "right_to_move_in") return true;
  if (a.assetKind === "housing" && a.isMixedUseHouse) return true; // route가 카드로 펼친다(`multi-mixed-use-expansion.ts`)
  return isMultiParcelLand(a) || (a.familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance(a));
}

/**
 * 단건 ④ 본문 → 다건 `properties[]` 항목. 신고 단위 값(기사용 기본공제 · 5년 감면 이력)은 다건 본문이 따로 싣고 건별 스키마에는 그 키가 없다.
 * 신고서 단위 수정신고면 건별 가산세를 뺀다(G-28 — `buildPropertyPayload`와 같은 규칙).
 */
export function singleConversionPayload(form: TransferFormData, filingUnitAmendment: boolean) {
  const { amendment: _amendment, filingPenaltyDetails, delayedPaymentDetails, ...rest } = buildTransferTaxRequestBody({
    ...form,
    amendmentMode: false, // 건별 수정신고 값은 연간 합산이 읽지 않는다 — 켜진 채 남으면 단건 ④가 건별 가산세까지 뺀다
  }) as Record<string, unknown>;
  void _amendment;
  return {
    ...rest,
    ...(!filingUnitAmendment && filingPenaltyDetails ? { filingPenaltyDetails } : {}),
    ...(!filingUnitAmendment && delayedPaymentDetails ? { delayedPaymentDetails } : {}),
  };
}
