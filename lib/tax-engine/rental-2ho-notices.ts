/**
 * 장기임대주택(소득세법 시행령 §167의3①2호) 판정 고지 — 묶음 C1.
 *
 * 결론은 엔진 판정 그대로 두고, 해석을 확인하지 못한 갈림이 결론을 가를 때만(반사실 재계산 · `rentalCancellationNotices`와 같은 방식)
 * 「확인 필요」를 붙인다.
 */
import { MULTI_HOUSE } from "./legal-codes";
import { RA_CUT } from "./rental-article/rules";
import { isSurchargeExemptRental } from "./multi-house-surcharge-count";
import { differs, houseLabel } from "./rental-cancellation-deeming";
import type {
  HouseInfo,
  MultiHouseSurchargeInput,
  MultiHouseSurchargeResult,
} from "./types/multi-house-surcharge.types";

type Recompute = (alt: MultiHouseSurchargeInput) => MultiHouseSurchargeResult;

/** 양도 주택은 「양도 주택」, 나머지는 명부 이름(SR1225-65). */
export const rentalHouseLabel = (input: MultiHouseSurchargeInput, id: string): string =>
  id === input.sellingHouseId ? "양도 주택" : houseLabel(id);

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
 * SR1225-01 — 도시형 생활주택인 아파트를 아파트 제외 규정(아·자목 아파트 제외 · 마목 2) 2020.7.11. 이후 신청 아파트)에서 뺀 것이
 * 결론을 가를 때. 민간임대주택에 관한 특별법 §2 5호·6호의2 괄호(2021.3.16. 시행)를 따랐고, 다주택 중과에 직접 적용한 해석은 확인하지 못했다.
 */
function urbanLifeApartmentNotices(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult, recompute: Recompute): string[] {
  const applied = (h: HouseInfo): boolean => {
    if (!h.isLongTermRental || !h.isApartment || h.isUrbanLifeHousingApartment !== true) return false;
    if (h.rentalType === "H" || h.rentalType === "I") return true;
    const app = h.rentalRegistrationDate?.getTime();
    return (h.rentalType === "E" || h.rentalType === "C") && app != null && app >= RA_CUT.Y2021_03_16;
  };
  return noticeIfDecides(
    input, result, recompute, input.houses.filter(applied),
    (h) => ({ ...h, isUrbanLifeHousingApartment: false }),
    (h) =>
      `${rentalHouseLabel(input, h.id)}: 도시형 생활주택인 아파트라 아파트 제외 규정을 적용하지 않았습니다(민간임대주택에 관한 특별법 §2 5호·6호의2 괄호) — ` +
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
      `${rentalHouseLabel(input, h.id)}: 사목은 말소 후 1년 이내에 그 주택을 양도하는 경우만 정합니다 — 다른 주택을 양도할 때는 이 주택을 ` +
      `장기임대주택(${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS})으로 보지 않았습니다. 다른 주택 양도에서 장기임대주택으로 보는지는 해석을 확인하지 못했습니다(확인 필요).`,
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
  ];
}
