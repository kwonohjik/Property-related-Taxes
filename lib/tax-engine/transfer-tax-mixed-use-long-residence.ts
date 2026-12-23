/**
 * 겸용주택 — 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서) 판정. 초과분은 주택분에서만 뺀다.
 *
 * 30억원을 물건 전체(상가 포함)로 볼지 주택분으로 볼지 정한 규정이 없다(계획서 V-15). 주택분이 30억원을 넘으면 대상이 아니고,
 * 전체 가액만 넘으면 250만원으로 계산하고 고지한다.
 */
import { LONG_RESIDENCE_MAX_PRICE, isActualOneHouse, judgeLongResidence, type LongResidenceFacts, type LongResidenceVerdict } from "./long-residence-basic-deduction";
import type { TransferTaxInput } from "./types/transfer.types";

export interface MixedLongResidence {
  /** 특례 없이 실제로 1세대 1주택인가(`isActualOneHouse`) */
  actualOneHouse: boolean;
  residenceMonths: number;
  facts?: LongResidenceFacts;
}

/** 단건 route · 함께 양도 파트 카드가 `TransferTaxInput`에서 만드는 사실 */
export const mixedLongResidenceOf = (i: TransferTaxInput): MixedLongResidence => ({
  actualOneHouse: isActualOneHouse(i),
  residenceMonths: i.residencePeriodMonths,
  facts: i.longResidenceFacts,
});

export function judgeMixedLongResidence(a: {
  longResidence: MixedLongResidence | undefined;
  transferDate: Date;
  /** 물건 전체 양도가액(지분이면 100%) */
  wholePrice: number;
  /** 주택분 양도가액(지분이면 100%) */
  housingPrice: number;
  isUnregistered: boolean;
  /** 주택분이 비과세이거나 차손이라 뺄 소득이 없다 */
  isHousingExempt: boolean;
  /** 1세대1주택으로 비과세 판정됐는가(1주택으로 보는 특례 포함) */
  isOneHouse: boolean;
  ownershipRatio: number | undefined;
  isBurdenedGift: boolean;
}): LongResidenceVerdict | undefined {
  const f = a.longResidence;
  if (!f || a.isHousingExempt || a.housingPrice > LONG_RESIDENCE_MAX_PRICE) return undefined;
  const base = {
    transferDate: a.transferDate, propertyType: "housing" as const, transferPrice: 0, totalPropertyTransferPrice: a.wholePrice, isUnregistered: a.isUnregistered,
    isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: f.residenceMonths, ownershipRatio: a.ownershipRatio,
    transferType: a.isBurdenedGift ? ("burdened_gift" as const) : undefined, longResidenceFacts: f.facts,
  };
  const verdict = judgeLongResidence(base);
  if (!verdict || f.actualOneHouse) return verdict;
  return a.isOneHouse ? { applied: false, reasons: ["deemed_one_house"] } : undefined;
}
