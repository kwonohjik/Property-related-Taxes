/**
 * 증여 중과(「지방세법」 §13의2②)가 시가표준액 3억원 이상인지로 갈리는 입력 판정 — ⑤⑧⑫가 같이 쓴다.
 * 비우면 엔진은 0원(3억 미만)으로 읽어 중과를 빼므로, 갈리는 경우에는 입력을 요구한다.
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { determineAcquisitionTiming } from "./acquisition-timing";
import { familySaleGiftorInput, resolveFamilySale } from "./acquisition-family-sale";
import { isFamilySale } from "./acquisition-family-sale";
import { convertsToWhole } from "./acquisition-low-price";
import { assessGiftSurcharge } from "./acquisition-surcharge/multi-house";
import { isCoOwnershipSplitHousing } from "./acquisition-surcharge/co-ownership-split";
import { resolveTransitional17473 } from "./acquisition-surcharge/transitional-17473";
import type { AcquisitionTaxInput } from "./types/acquisition.types";

const MESSAGE =
  `조정대상지역 주택의 증여 중과(${ACQUISITION.GIFT_SURCHARGE})는 시가표준액 3억원 이상인지에 따라 갈립니다 — 「물건 상세」의 주택공시가격(시가표준액)을 입력하세요.`;

const WHOLE_MESSAGE =
  `조정대상지역 주택의 지분만 증여받으면 증여 중과(${ACQUISITION.GIFT_SURCHARGE})의 3억원 기준을 전체 주택의 시가표준액으로 판정합니다(${ACQUISITION.GIFT_SURCHARGE_EXCLUSION}①) — 「전체 주택 시가표준액」을 입력하세요.`;

const HOUSE_LAND_MESSAGE =
  `조정대상지역 주택의 부속토지만 증여받으면 증여 중과(${ACQUISITION.GIFT_SURCHARGE})의 3억원 기준을 전체 주택의 시가표준액으로 판정합니다(${ACQUISITION.GIFT_SURCHARGE_EXCLUSION}①) — 「물건 상세」의 「전체 주택의 시가표준액」을 입력하세요.`;

const HOUSE_LAND_SMALLER_MESSAGE =
  "전체 주택의 시가표준액이 부속토지의 시가표준액보다 작습니다 — 두 금액을 확인하세요.";

const GIFT_CAUSES = ["gift", "donation", "burdened_gift"];

const acquisitionDateOf = (input: AcquisitionTaxInput) =>
  determineAcquisitionTiming({ ...input, deemedAcquisitionDate: input.balancePaymentDate }).acquisitionDate;

/**
 * 부속토지만 취득 선택이 증여 중과 판정에만 쓰이는 입력인가 — 증여·기부·부담부증여와 2026.6.1. 전 가족 매매.
 * 이때는 저가 거래 환산(영 §11의3)의 두 시가표준액을 요구하지 않는다.
 */
export function houseLandForGiftOnly(input: AcquisitionTaxInput): boolean {
  if (GIFT_CAUSES.includes(input.acquisitionCause)) return true;
  return isFamilySale(input) && !convertsToWhole(acquisitionDateOf(input));
}

/** 시가표준액 입력 여부와 무관하게, 3억원 이상이면 증여 중과가 붙는 입력인가 */
export function giftSurchargeNeedsStandardValue(input: AcquisitionTaxInput): boolean {
  if (input.propertyType !== "housing" || !input.isRegulatedArea) return false;
  const acquisitionDate = acquisitionDateOf(input);

  // 배우자·직계존비속 매매(§7⑪)는 판정 결과에 따라 증여(전부·일부)가 된다
  const familySale = resolveFamilySale(input, acquisitionDate);
  if (familySale?.outcome === "onerous") return false;
  const cause = familySale ? "gift" : input.acquisitionCause;
  if (!GIFT_CAUSES.includes(cause)) return false;

  const giftor = familySale ? familySaleGiftorInput(input, familySale.outcome).input : input;
  if (!giftor.isRegulatedArea) return false; // 지정 전 매매계약 보호(§13의2④)
  if (isCoOwnershipSplitHousing(true, input.specialRateType, cause)) return false;
  const transitional = resolveTransitional17473({
    ...input,
    acquisitionCause: familySale ? "purchase" : cause, // 부칙 제6조는 매매계약 기준
    acquisitionDate,
  });
  if (transitional.applies) return false;

  return assessGiftSurcharge({
    isHousing: true,
    isRegulatedArea: true,
    wholeStdValue: ACQUISITION_CONST.GIFT_SURCHARGE_STD_VALUE_MIN,
    giftorIs1HHHolder: input.giftorIs1HHHolder,
    giftorRelation: giftor.giftorRelation,
    specialRateType: input.specialRateType,
  }).isSurcharged;
}

/** 필요한데 비어 있으면 안내, 아니면 null */
export function giftSurchargeStandardValueIssue(input: AcquisitionTaxInput): string | null {
  if ((input.wholeHouseStandardValue ?? input.standardValue ?? 0) > 0) return null;
  return giftSurchargeNeedsStandardValue(input) ? MESSAGE : null;
}

/** 지분·부속토지만 취득해 그 시가표준액만으로는 3억원 판정이 안 되는 입력인가 (영 §28의6① — 전체 주택 기준) */
export function giftSurchargeNeedsWholeValue(input: AcquisitionTaxInput): boolean {
  const share = input.acquisitionOwnershipShare ?? 1;
  if (!input.isHouseLandOnly && !(share > 0 && share < 1)) return false;
  // 취득분이 3억원 이상이면 전체 주택도 3억원 이상
  if ((input.standardValue ?? 0) >= ACQUISITION_CONST.GIFT_SURCHARGE_STD_VALUE_MIN) return false;
  return giftSurchargeNeedsStandardValue(input);
}

/** 전체 주택 시가표준액이 필요한데 비었거나 부속토지 값보다 작으면 안내, 아니면 null */
export function giftSurchargeWholeValueIssue(input: AcquisitionTaxInput): string | null {
  const whole = input.wholeHouseStandardValue ?? 0;
  if (whole > 0) {
    const smaller = input.isHouseLandOnly && whole < (input.standardValue ?? 0);
    return smaller && giftSurchargeNeedsStandardValue(input) ? HOUSE_LAND_SMALLER_MESSAGE : null;
  }
  if (!giftSurchargeNeedsWholeValue(input)) return null;
  return input.isHouseLandOnly ? HOUSE_LAND_MESSAGE : WHOLE_MESSAGE;
}
