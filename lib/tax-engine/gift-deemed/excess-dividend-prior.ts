/**
 * §41의2 초과배당 — 구법 비교·현행 정산 증여세의 §47② 사전증여 매핑.
 * 증여의제 엔진과 증여세 마법사 이관(lib/calc)이 같은 매핑을 쓴다.
 */
import type { GiftDonorRelation, PriorGift } from "../types/inheritance-gift.types";
import type { ExcessDividendGiftTaxContext } from "./types";

/**
 * 증여의제 화면의 관계 → §47② 동일인 그룹. 직계존속 + 세대생략이면 조부모(§57 할증).
 * 부·모는 같은 그룹이라 "father"로 둔다.
 */
export function excessDividendDonor(context: {
  donorRelationship: ExcessDividendGiftTaxContext["donorRelationship"] | "none";
  isGenerationSkip?: boolean;
}): GiftDonorRelation {
  switch (context.donorRelationship) {
    case "lineal_ascendant_adult":
    case "lineal_ascendant_minor":
      return context.isGenerationSkip ? "grandparent" : "father";
    case "spouse":
      return "spouse";
    case "lineal_descendant":
      return "lineal_descendant";
    case "other_relative":
      return "other_relative";
    default:
      return "other";
  }
}

export function isExcessDividendMinorDonee(context: ExcessDividendGiftTaxContext): boolean {
  return context.donorRelationship === "lineal_ascendant_minor" || context.isMinorGenerationSkip === true;
}

/** 입력한 사전증여는 모두 이번 증여자(동일인)의 것이다 */
export function toExcessDividendPriorGifts(context: ExcessDividendGiftTaxContext): PriorGift[] {
  const donor = excessDividendDonor(context);
  return (context.priorGifts ?? []).map((p) => ({
    giftDate: p.giftDate,
    isHeir: true,
    giftAmount: p.giftAmount,
    giftTaxPaid: p.computedTax,
    giftTaxBase: p.giftTaxBase,
    computedTax: p.computedTax,
    additionalGenerationSkipSurcharge: p.additionalGenerationSkipSurcharge,
    roundPriorTaxCredit: p.roundPriorTaxCredit, // 겹쳐 쌓이지 않는 합산 ⑭(재산세과-602)
    roundGiftTaxableValue: p.roundGiftTaxableValue, // ⑧·⑫ 빠진 더 이른 증여 확인(세액 불변)
    roundMarriageBirthDeduction: p.roundMarriageBirthDeduction, // 부표 3 ⑨ — 앞 회차 혼인·출산 공제 재차감
    donorDeceasedDate: p.donorDeceasedDate, // 직계존속의 배우자 회차 — 이번 전 사망이면 §47② 합산 제외·§58 곱셈 안분
    giftTaxTimeBarred: p.giftTaxTimeBarred, // §58① 단서 — 그 세액은 공제 제외·합산 유지
    donor,
    sameDonorAsCurrent: true,
  }));
}
