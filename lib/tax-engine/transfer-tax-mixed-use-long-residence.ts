/**
 * 겸용주택 — 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서) 판정. 초과분은 주택분에서만 뺀다.
 *
 * 30억원을 물건 전체(상가 포함)로 볼지 주택분으로 볼지 정한 규정이 없다(계획서 V-15). 주택분이 30억원을 넘으면 대상이 아니고,
 * 전체 가액만 넘으면 250만원으로 계산하고 고지한다.
 */
import { LONG_RESIDENCE_MAX_PRICE, isActualOneHouse, judgeLongResidence, type LongResidenceFacts, type LongResidenceVerdict } from "./long-residence-basic-deduction";
import { excludedGainIncome, longResidenceExcess, longResidenceOutcome, scaledPart, type LongResidenceOutcome } from "./long-residence-basic-deduction";
import type { MixedUseHousingPart, MixedUseTotalTax } from "./types/transfer-mixed-use.types";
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

/** 판정하는 물건인가 — 주택분이 비과세이거나 소득이 없으면 뺄 소득이 없고, 주택분만으로 30억원을 넘으면 대상이 아니다. 함께 양도 파트 카드도 이 함수를 쓴다. */
export const isMixedHousingJudged = (hp: Pick<MixedUseHousingPart, "isExempt" | "incomeAmount">, housingPrice: number): boolean =>
  !hp.isExempt && hp.incomeAmount > 0 && housingPrice <= LONG_RESIDENCE_MAX_PRICE;

export function judgeMixedLongResidence(a: {
  longResidence: MixedLongResidence | undefined;
  transferDate: Date;
  /** 물건 전체 양도가액(지분이면 100%) */
  wholePrice: number;
  /** 주택분 양도가액(지분이면 100%) */
  housingPrice: number;
  isUnregistered: boolean;
  housingPart: Parameters<typeof isMixedHousingJudged>[0];
  /** 1세대1주택으로 비과세 판정됐는가(1주택으로 보는 특례 포함) */
  isOneHouse: boolean;
  ownershipRatio: number | undefined;
  isBurdenedGift: boolean;
}): LongResidenceVerdict | undefined {
  const f = a.longResidence;
  if (!f || !isMixedHousingJudged(a.housingPart, a.housingPrice)) return undefined;
  const base = {
    transferDate: a.transferDate, propertyType: "housing" as const, transferPrice: 0, totalPropertyTransferPrice: a.wholePrice, isUnregistered: a.isUnregistered,
    isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: f.residenceMonths, ownershipRatio: a.ownershipRatio,
    transferType: a.isBurdenedGift ? ("burdened_gift" as const) : undefined, longResidenceFacts: f.facts,
  };
  const verdict = judgeLongResidence(base);
  if (!verdict || f.actualOneHouse) return verdict;
  return a.isOneHouse ? { applied: false, reasons: ["deemed_one_house"] } : undefined;
}

/**
 * 주택분 양도소득금액(통산 전) 중 비과세 보유요건(영 §154①)을 채우지 못해 비과세에서 뺀 토지의 몫 — 나중에 취득한 토지는 토지분 전부, 증축으로 늘어난 토지는 그 몫.
 * «그 주택의 소득»이 아니라 초과분을 빼지 않는다(단건 `rawNonHousingIncome`과 같은 규칙).
 */
export function mixedExcludedLandIncome(hp: Pick<MixedUseHousingPart, "partLthd" | "laterLandExemptExcluded" | "extensionLandPart">): number {
  const land = hp.partLthd?.land;
  if (!land) return 0;
  if (hp.laterLandExemptExcluded) return land.taxableGain - land.longTermDeduction;
  return hp.extensionLandPart ? excludedGainIncome(land.taxableGain, land.longTermDeduction, hp.extensionLandPart.gain) : 0;
}

/** 초과분(원)과, 통산 · 소득금액 차감 뒤 주택분 소득 중 비과세에서 뺀 토지의 몫. 일반 공제는 주택이 아닌 부분에서 먼저 빠진 것으로 본다. */
export function mixedLongResidenceExcess(
  lr: { used: number; excludedLandIncome: number } | undefined,
  a: {
    rawHousingIncome: number;
    housingIncome: number;
    otherIncome: number;
    basicDeduction: number;
    /** SR1225-23 — 주택분 세율 파트가 토지·건물로 갈렸을 때 통산·차감 뒤 토지 파트의 소득. 갈리면 이 토지가 곧 비과세에서 뺀 나중 취득 토지라 비율로 나누지 않는다 */
    housingLandIncome?: number;
  },
): { longResidenceBasic: number; excludedLandIncome: number } {
  if (!lr) return { longResidenceBasic: 0, excludedLandIncome: 0 };
  const excludedLandIncome =
    lr.excludedLandIncome > 0 && a.housingLandIncome !== undefined ? a.housingLandIncome : scaledPart(lr.excludedLandIncome, a.rawHousingIncome, a.housingIncome);
  const general = Math.min(a.basicDeduction, Math.max(0, a.housingIncome + a.otherIncome));
  const nonHousingIncome = a.otherIncome + excludedLandIncome;
  const excess = longResidenceExcess({ housingIncome: a.housingIncome - excludedLandIncome, nonHousingIncome, general, used: lr.used });
  // 토지·건물 파트가 갈리면 토지 차손이 다른 자산으로 통산돼 건물 소득이 그대로 남을 수 있다 — 그래도 «그 주택의 소득»(통산 전 합)까지만 뺀다(함께 양도 `withLongResidenceExcess`와 같은 규칙).
  const houseIncome = a.rawHousingIncome - Math.max(0, lr.excludedLandIncome);
  const longResidenceBasic = Math.max(0, Math.min(excess, houseIncome - Math.max(0, general - nonHousingIncome)));
  return { longResidenceBasic, excludedLandIncome };
}

/** 결과에 싣는 판정 — 겸용 단건 */
export const mixedLongResidenceOutcome = (v: LongResidenceVerdict, total: MixedUseTotalTax, used: number): LongResidenceOutcome =>
  longResidenceOutcome(v, {
    amount: total.longResidenceBasicDeduction ?? 0,
    excludedLandIncome: total.longResidenceExcludedLandIncome ?? 0,
    general: total.basicDeduction - (total.longResidenceBasicDeduction ?? 0),
    used,
  });
