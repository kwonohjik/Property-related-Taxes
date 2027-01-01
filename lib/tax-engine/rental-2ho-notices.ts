/**
 * 장기임대주택(소득세법 시행령 §167의3①2호) 판정 고지 — 묶음 C1. 감면대상장기임대주택(①3호)의 조특법 양도기한 고지도 여기 둔다.
 *
 * 결론은 엔진 판정 그대로 두고, 해석을 확인하지 못한 갈림이 결론을 가를 때만(반사실 재계산 · `rentalCancellationNotices`와 같은 방식)
 * 「확인 필요」를 붙인다.
 */
import { MULTI_HOUSE } from "./legal-codes";
import { RENTAL_2HO_C1 } from "./legal-codes/transfer-rental-housing";
import { RA_CUT } from "./rental-article/rules";
import { registeredDateOf } from "./rental-article/registered-date";
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { isAcquiredOnOrBefore918, isLongTermRentalDutyPeriodPending, isLongTermRentalHousingExempt } from "./multi-house-surcharge-count";
import { isSurchargeExemptRental, isTaxIncentiveRentalDutyPeriodPending } from "./multi-house-surcharge-count";
import { isTaxIncentiveRentalSaleDeadlinePassed } from "./multi-house-surcharge-count";
import { calcTaxIncentiveRentalPeriodYears } from "./multi-house-rental-period";
import { differs, houseLabel, rentalCancellationStatus } from "./rental-cancellation-deeming";
import type {
  HouseInfo,
  MultiHouseSurchargeInput,
  MultiHouseSurchargeResult,
} from "./types/multi-house-surcharge.types";

type Recompute = (alt: MultiHouseSurchargeInput) => MultiHouseSurchargeResult;

/** 대상 행만 바꾼 입력으로 다시 판정해 결론이 달라지면 대상 행마다 문장을 낸다. */
function noticeIfDecides(
  input: MultiHouseSurchargeInput,
  result: MultiHouseSurchargeResult,
  recompute: Recompute,
  targets: HouseInfo[],
  flip: (h: HouseInfo) => HouseInfo,
  sentence: (h: HouseInfo) => string,
): string[] {
  if (targets.length === 0) return [];
  const alt = recompute({ ...input, houses: input.houses.map((h) => (targets.includes(h) ? flip(h) : h)) });
  return differs(result, alt) ? targets.map(sentence) : [];
}

/**
 * SR1225-01 — 도시형 생활주택인 아파트를 아파트 제외 규정(아·자목 아파트 제외 · 마목 2) · 라목 6) 2020.7.11. 이후 신청 아파트)에서 뺀 것이
 * 결론을 가를 때. 민간임대주택에 관한 특별법 §2 5호·6호의2 괄호(2021.3.16. 시행)를 따랐고, 다주택 중과에 직접 적용한 해석은 확인하지 못했다.
 */
function urbanLifeApartmentNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const applied = (h: HouseInfo): boolean => {
    if (!h.isLongTermRental || !h.isApartment || h.isUrbanLifeHousingApartment !== true) return false;
    if (h.rentalType === "H" || h.rentalType === "I") return true;
    const app = h.rentalRegistrationDate?.getTime();
    return (h.rentalType === "E" || h.rentalType === "D") && app != null && app >= RA_CUT.Y2021_03_16;
  };
  return noticeIfDecides(
    input, result, recompute, input.houses.filter(applied),
    (h) => ({ ...h, isUrbanLifeHousingApartment: false }),
    (h) =>
      `${houseLabel(h, input.sellingHouseId, input.houses)}: 도시형 생활주택인 아파트라 아파트 제외 규정을 적용하지 않았습니다(${RENTAL_2HO_C1.URBAN_APT_PAREN} 괄호) — ` +
      `${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS}의 아파트 제외에 이 괄호를 적용한 해석은 확인하지 못했습니다(확인 필요).`,
  );
}

/**
 * SR1225-02 — 사목은 「등록 말소 이후 1년 이내 양도하는 주택」이라 다른 주택을 양도할 때는 장기임대주택으로 보지 않는다
 * (`isGroupExcludable`). 사목을 갖춘 다른 주택을 장기임대주택으로 봤다면 결론이 달라질 때만 알린다.
 */
function saMokOtherHouseNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const targets = input.houses.filter(
    (h) => h.id !== input.sellingHouseId && h.rentalType === "G" && isSurchargeExemptRental(h, input.transferDate),
  );
  return noticeIfDecides(
    input, result, recompute, targets,
    (h) => ({ ...h, isTaxSpecialExemption: true }),
    (h) =>
      `${houseLabel(h, input.sellingHouseId, input.houses)}: 사목은 말소 후 1년 이내에 그 주택을 양도하는 경우만 정합니다 — 다른 주택을 양도할 때는 이 주택을 ` +
      `장기임대주택(${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS})으로 보지 않았습니다. 다른 주택 양도에서 장기임대주택으로 보는지는 해석을 확인하지 못했습니다(확인 필요).`,
  );
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const Y2018_09_14 = Date.UTC(2018, 8, 14);
const Y2020_10_07 = RA_CUT.Y2020_10_07;

/**
 * SR1225-13 — ④ 의제(의무임대기간을 채우기 전 일반주택 양도)로 본 주택에 양도일 전 임대 종료일이 있다. 결론은 두고(결정 Q-9) 확인 필요.
 * 서면-2021-부동산-5609는 §155㉒ 질의라 근거로 단정하지 않는다. 사원용 주택 · 어린이집은 「지금 쓰고 있을 때만」 보는 기존 판정
 * (`dutyPeriodPendingReason`)과 다르다는 점만 적는다.
 */
function endedRentalDutyPendingNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const td = input.transferDate;
  const targets = input.houses.filter(
    (h) =>
      h.id !== input.sellingHouseId &&
      !!h.rentalEndDate && h.rentalEndDate.getTime() < td.getTime() &&
      (isLongTermRentalDutyPeriodPending(h, td) || isTaxIncentiveRentalDutyPeriodPending(h, td)),
  );
  return noticeIfDecides(
    input, result, recompute, targets,
    (h) => ({ ...h, isLongTermRental: false, isTaxIncentiveRental: false }),
    (h) =>
      `${houseLabel(h, input.sellingHouseId, input.houses)}: 양도일 현재 임대하지 않는 주택입니다(임대 종료 ${ymd(h.rentalEndDate!)}) — 의무임대기간을 채우기 전 일반주택 양도` +
      `(${MULTI_HOUSE.DUTY_PERIOD_PENDING_BASIS})의 대상으로 보았지만, 임대를 그만둔 주택도 대상인지는 확인이 필요합니다(확인 필요).`,
  );
}

/**
 * SR1225-16 — 나목 자동말소는 단서(가목 및 다목부터 마목까지) 대상이 아니다. 결론(중과)은 두고(결정 Q-10) 말소 전까지 등록한 것으로
 * 다시 판정해 결론이 달라질 때만 가목 입력을 안내한다(서면-2021-법규재산-6391 — 단기로 등록한 다세대주택에 단서 적용).
 */
function naMokAutoCancelNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const targets = input.houses.filter(
    (h) => h.isLongTermRental && h.rentalType === "B" && h.rentalCancellationReason === "auto" &&
      rentalCancellationStatus(h, input.transferDate) === "not_deemed",
  );
  return noticeIfDecides(
    input, result, recompute, targets,
    (h) => ({ ...h, rentalCancelledDate: undefined, rentalCancellationReason: undefined }),
    (h) =>
      `${houseLabel(h, input.sellingHouseId, input.houses)}: 나목은 단서 대상이 아닙니다(${MULTI_HOUSE.LONG_TERM_RENTAL_AUTO_CANCEL_PROVISO}는 가목 및 다목부터 마목까지만 정합니다) — ` +
      `종전 단기민간임대주택으로 등록했고 가목 요건을 갖췄다면 유형을 가목으로 입력하세요(서면-2021-법규재산-6391 · 확인 필요).`,
  );
}

/** SR1225-19 · SR1225-20 — 양도 주택 자신의 사목 · 마목 입력이 불성립한 갈래를 안내한다(결론은 그대로). */
function sellingRentalInputNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult): string[] {
  const h = input.houses.find((x) => x.id === input.sellingHouseId);
  const td = input.transferDate;
  if (!h?.isLongTermRental || !result.surchargeApplicable || isSurchargeExemptRental(h, td)) return [];
  if (h.rentalType === "G") {
    return [
      `양도 주택: 사목은 자진말소 후 1년 이내 양도만 정합니다(${MULTI_HOUSE.LONG_TERM_RENTAL_VOLUNTARY_CANCEL_BASIS}) — 임대의무기간이 끝나 자동말소됐다면 ` +
        `말소 전 유형(가·다·라·마목)을 고르고 말소 사유를 「자동말소」로 입력하세요.`,
    ];
  }
  const registered = registeredDateOf(h.rentalRegisteredDate, h.rentalRegistrationDate);
  if (h.rentalType === "E" && registered && registered.getTime() >= RA_CUT.Y2020_08_18 && isLongTermRentalDutyPeriodPending(h, td)) {
    return [
      `양도 주택: 2020.8.18. 이후 등록한 마목 장기일반민간임대주택은 임대기간 10년이 모자라 중과를 배제하지 않았습니다 — ` +
        `자동말소된 뒤 다시 등록한 주택이면 처음 등록일과 자동말소로 입력하세요(사전-2021-법규재산-0909 · 기획재정부 재산세제과-861 · 확인 필요).`,
    ];
  }
  return [];
}

/**
 * SR1225-68 — 마목 1) · 아목 4) 「1주택 이상을 보유한 상태에서 새로 취득한 조정대상지역에 있는」 결격 칩. 취득일 · 법정동코드를 아는 행만.
 * 2018.9.13. 이전 취득은 종전 규정이라 칩을 켜도 결격으로 보지 않는다(`toNormalizedFromHouse`) — 입력이 어긋난다고 알린다.
 */
function regulatedNewAcquisitionNotices(input: MultiHouseSurchargeInput): string[] {
  const td = input.transferDate;
  return input.houses.flatMap((h) => {
    if (!h.isLongTermRental || (h.rentalType !== "E" && h.rentalType !== "H") || !h.regionCode || !h.acquisitionDate) return [];
    const label = houseLabel(h, input.sellingHouseId, input.houses);
    const ma = h.rentalType === "E";
    const clause = ma ? `${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS} 마목 1)` : `${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS} 아목 4)`;
    if (h.isExcluded918Rule && isAcquiredOnOrBefore918(h)) {
      const why = ma
        ? `${RENTAL_2HO_C1.ADDENDA_29242_PRE_0913}에 따라 종전 규정을 적용합니다`
        : "아목 4) 단서가 이미 공고된 조정대상지역은 2018년 9월 13일 이전 취득을 결격에서 뺍니다";
      return [`${label}: 2018년 9월 13일 이전에 취득한 주택이라 ${clause}의 조정대상지역 신규 취득 결격으로 보지 않았습니다 — ${why}. 결격 칸을 켠 입력이 맞는지 확인하세요.`];
    }
    if (h.acquisitionDate.getTime() < Y2018_09_14) return [];
    const reg = isRegulatedByBjdCode(h.regionCode, ymd(h.acquisitionDate));
    if (h.isExcluded918Rule) {
      return !reg.isRegulated && reg.confidence === "high"
        ? [`${label}: 취득일(${ymd(h.acquisitionDate)})에 조정대상지역으로 지정된 적이 없는 지역으로 조회됩니다 — ${clause} 결격 칸을 켠 입력이 맞는지 확인이 필요합니다(확인 필요).`]
        : [];
    }
    const heldOther = input.houses.some((o) => o.id !== h.id && o.acquisitionDate && o.acquisitionDate.getTime() < h.acquisitionDate.getTime());
    const chipDecides = isLongTermRentalHousingExempt(h, td) || isLongTermRentalDutyPeriodPending(h, td);
    return reg.isRegulated && heldOther && chipDecides
      ? [`${label}: 다른 주택을 보유한 상태에서 조정대상지역(${reg.basis})에서 취득한 주택이라 ${clause}의 결격 사유일 수 있습니다 — 공고일 전 계약 · 계약금 지급이 아니면 결격 칸을 켜세요(확인 필요).`]
      : [];
  });
}

/**
 * SR1225-69 — 단서 · 사목의 소급은 대통령령 제31083호 부칙 제4조① 「해당 주택을 양도한 분」이다. 2020.8.18.~10.6. 양도에서 다른 주택의
 * 단서 적용이 결론을 가르면 알린다(결정 Q-37 — 배제 유지).
 */
function addenda4RetroactiveNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const td = input.transferDate.getTime();
  if (td < RA_CUT.Y2020_08_18 || td >= Y2020_10_07) return [];
  const targets = input.houses.filter(
    (h) => h.id !== input.sellingHouseId && h.isLongTermRental && rentalCancellationStatus(h, input.transferDate) === "auto_deemed",
  );
  return noticeIfDecides(
    input, result, recompute, targets,
    (h) => ({ ...h, rentalCancellationReason: undefined }),
    (h) =>
      `${houseLabel(h, input.sellingHouseId, input.houses)}: ${RENTAL_2HO_C1.ADDENDA_31083_RETROACTIVE}은 2020.8.18. 이후 말소된 「해당 주택을 양도한 분」에 ${MULTI_HOUSE.LONG_TERM_RENTAL_AUTO_CANCEL_PROVISO}를 소급합니다 — ` +
      `다른 주택을 양도한 경우에도 적용되는지 확인이 필요합니다(확인 필요). 이 계산은 적용했습니다.`,
  );
}

/** 3호 주택이 조특법 양도기한 경과로 빠진 행의 고지 — ⑥ 주택 수 제외 선언만 있는 행(`surcharge-tax-incentive-house-link`)도 같은 문장을 쓴다. */
export const taxIncentiveRentalSaleDeadlineNotice = (label: string, regionAssumed = false): string =>
  `${label}: 조특법 감면 임대주택의 양도기한(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_SALE_DEADLINE} — 2031.12.31., 수도권 소재 아파트는 2029.12.31.)이 지난 양도일이라 ` +
  `양도소득세가 감면되는 임대주택(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS})으로 보지 않았습니다` +
  `${regionAssumed ? "(주소가 없어 수도권 소재로 보았습니다)" : ""}. 이 기한을 중과 배제에 직접 적용한 해석은 확인하지 못했습니다(확인 필요).`;

/**
 * 조특법 양도기한 경과로 3호에서 빠진 것이 결론을 가를 때. 반사실은 사목 고지처럼 무조건 배제되는 5호 표지로 세운다.
 * 양도 주택은 5년을 못 채웠으면 기한과 무관하게 3호가 아니다(보유 주택은 ④가 기간을 면제한다).
 */
function taxIncentiveRentalSaleDeadlineNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const td = input.transferDate;
  const targets = input.houses.filter(
    (h) =>
      h.isTaxIncentiveRental === true && h.isNationalSizeHousing === true && isTaxIncentiveRentalSaleDeadlinePassed(h, td) &&
      (h.id !== input.sellingHouseId || calcTaxIncentiveRentalPeriodYears(h, td) >= 5),
  );
  return noticeIfDecides(
    input, result, recompute, targets,
    (h) => ({ ...h, isTaxSpecialExemption: true }),
    (h) => taxIncentiveRentalSaleDeadlineNotice(houseLabel(h, input.sellingHouseId, input.houses), h.isApartment && h.regionAssumed === true),
  );
}

export function rental2hoNotices(
  input: MultiHouseSurchargeInput,
  result: MultiHouseSurchargeResult,
  recompute: Recompute,
): string[] {
  return [
    ...urbanLifeApartmentNotices(input, result, recompute),
    ...saMokOtherHouseNotices(input, result, recompute),
    ...endedRentalDutyPendingNotices(input, result, recompute),
    ...naMokAutoCancelNotices(input, result, recompute),
    ...sellingRentalInputNotices(input, result),
    ...regulatedNewAcquisitionNotices(input),
    ...addenda4RetroactiveNotices(input, result, recompute),
    ...taxIncentiveRentalSaleDeadlineNotices(input, result, recompute),
  ];
}
