/**
 * 앞 증여를 가산할 일반 스트림이 있는가 — 없으면 §47② 합산을 하지 않는다.
 *
 * 합산배제증여재산(상증법 §47② 단서)과 조특법 특례 재산(§30의5⑪, 가업승계는 §30의6⑤ 준용)에는 앞의 일반 증여를 가산하지 않는다.
 * 이번 증여가 그런 재산뿐이면 일반 스트림에 과세할 것이 없다. 종전에는 앞 증여만으로 과세표준을 만들고 앞 산출세액을 공제해,
 * 공제가 그 세액보다 작으면(부과제척기간 만료 회차 — §58① 단서, 회차 산출세액이 다시 계산한 값과 다른 경우) 차액이 결정세액에 남았다.
 * 일반 증여재산마다 인수한 채무가 그 가액 이상일 때도 같다 — 채무액 부분은 양도(소득세법 §88 1호 후단)라 이번에 증여받은 재산이 없다
 * (사용자 결정 2026-12-25). 비과세(§46)·과세가액 불산입(§52·§52의2) 금액이 채무를 뺀 나머지를 모두 덮을 때도 이번 증여에 과세할 재산이 없어
 * 합산하지 않는다(사용자 결정 2026-12-26 — 이 경우를 다룬 해석례는 찾지 못했다).
 * 증여자가 대납한 세액은 일반 증여라 그 금액이 있으면 합산한다(gift-tax-grossup.ts).
 */
import { aggregatePriorGiftsForGift } from "./gift-prior-aggregation";
import { sameDateTaxBaseNotices } from "./gift-prior-read-rows";
import { GIFT } from "./legal-codes";
import type { PriorAggregationResult } from "./gift-prior-aggregation";
import type { EstateItem, GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

/** 재산마다 인수한 채무가 평가액 이상인가 — 한 재산의 채무로 채무 없는 다른 증여재산을 덮지 않게 재산별로 본다 */
export function everyItemFullyIndebted<T extends Pick<EstateItem, "assumedDebtForGift">>(
  items: readonly T[],
  valueOf: (item: T, index: number) => number,
): boolean {
  return (
    items.some((i) => (i.assumedDebtForGift ?? 0) > 0) &&
    items.every((i, idx) => (i.assumedDebtForGift ?? 0) >= valueOf(i, idx))
  );
}

/** 이번 증여에 과세할 재산이 남지 않는 까닭 — 채무가 재산마다 전액(`debt`) · 비과세·불산입액이 나머지 전액(`exempt`) · 남으면 undefined */
export type NothingTaxable = "debt" | "exempt" | undefined;

export function nothingTaxableReason<T extends Pick<EstateItem, "assumedDebtForGift">>(
  items: readonly T[],
  valueOf: (item: T, index: number) => number,
  /** 비과세·과세가액 불산입 인정액(`evaluateExemptions`의 totalExemptAmount) */
  exemptAmount: number,
  /** 재산 목록 밖에서 일반 스트림으로 넘어온 가액(특례 한도 초과분·사업무관자산분) */
  spilledValue = 0,
): NothingTaxable {
  if (spilledValue === 0 && everyItemFullyIndebted(items, valueOf)) return "debt";
  const remaining = items.reduce((s, item, i) => s + Math.max(0, valueOf(item, i) - (item.assumedDebtForGift ?? 0)), spilledValue);
  return exemptAmount > 0 && exemptAmount >= remaining ? "exempt" : undefined;
}

/**
 * 합산된 앞 증여가 같은 날 행뿐이면(앞선 날 1천만원 미달분도 없음) 그 행의 공제는 이번 계산이 자동으로 한다. 「10년 내 기사용 공제」에
 * 값이 있으면 같은 공제가 두 번 빠질 수 있어 알린다 — 다른 증여분일 수 있어 막지 않는다.
 */
function withSameDateUsedDeductionNotice(
  aggregation: PriorAggregationResult,
  giftDate: string,
  priorUsedDeduction: number | undefined,
): PriorAggregationResult {
  const { matchedPriorGifts, belowThresholdExcludedAmount } = aggregation;
  if (!((priorUsedDeduction ?? 0) > 0) || matchedPriorGifts.length === 0 || belowThresholdExcludedAmount > 0) return aggregation;
  if (matchedPriorGifts.some((g) => g.giftDate !== giftDate)) return aggregation;
  const notice =
    "같은 날 사전증여 행의 증여재산공제는 이번 계산에 함께 들어 있습니다. 「10년 내 기사용 공제」에 그 같은 날 증여분의 공제액이 " +
    "들어 있으면 그 금액을 빼고 다시 계산하세요 (상증법 §53 후단).";
  return { ...aggregation, warnings: [...aggregation.warnings, notice] };
}

export function aggregatePriorGiftsForOrdinaryStream(p: {
  priorGifts: PriorGift[];
  giftDate: string;
  donor: GiftDonorRelation;
  /** 일반 스트림에 이번 증여재산이 있는가 */
  hasCurrentGift: boolean;
  /** 증여자 대납 가산액(§36) — 일반 증여 */
  donorPaidTaxAddition: number;
  /** 이번 일반 증여재산에 과세할 것이 남지 않는 까닭(`nothingTaxableReason`) */
  nothingTaxable: NothingTaxable;
  /** `nothingTaxable`이 `exempt`일 때 표시할 비과세·불산입 조문 */
  exemptLaws: readonly string[];
  /** 일반 증여재산이 없을 때 가산하지 않는 근거 조문 */
  lawRef: string;
  /** 「10년 내 기사용 공제」 입력 — 같은 날 행의 공제를 여기에도 넣었을 수 있어 알린다 */
  priorUsedDeduction: number | undefined;
}): { aggregation: PriorAggregationResult; skipped: boolean } {
  const aggregation = aggregatePriorGiftsForGift(p.priorGifts, p.giftDate, p.donor);
  const count = aggregation.matchedPriorGifts.length;
  if (count === 0 || p.donorPaidTaxAddition > 0 || (p.hasCurrentGift && !p.nothingTaxable)) {
    const noted = withSameDateUsedDeductionNotice(aggregation, p.giftDate, p.priorUsedDeduction);
    const baseNotices = sameDateTaxBaseNotices(aggregation, p.priorGifts, p.giftDate, p.donor);
    return { aggregation: { ...noted, warnings: [...noted.warnings, ...baseNotices] }, skipped: false };
  }
  const reason = {
    debt: { text: "인수한 채무가 증여재산가액 이상이라 이번에 증여받은 재산이 없어", lawRef: GIFT.ASSUMED_DEBT_IS_TRANSFER },
    exempt: { text: "이번 일반 증여재산에서 인수한 채무와 비과세·과세가액 불산입 금액을 빼면 과세할 금액이 없어", lawRef: p.exemptLaws.join(" · ") },
    none: { text: "이번 증여에 앞 증여와 합산할 재산이 없어", lawRef: p.lawRef },
  }[p.nothingTaxable ?? "none"];
  return {
    aggregation: {
      ...aggregatePriorGiftsForGift([], p.giftDate, p.donor),
      warnings: [`${reason.text} 앞 증여 ${count}건을 과세가액에 가산하지 않았습니다(${reason.lawRef}).`],
    },
    skipped: true,
  };
}
