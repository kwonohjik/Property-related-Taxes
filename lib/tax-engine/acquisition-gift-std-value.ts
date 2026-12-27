/**
 * 증여 중과(「지방세법」 §13의2②)가 시가표준액 3억원 이상인지로 갈리는 입력 판정 — ⑤⑧⑫가 같이 쓴다.
 * 비우면 엔진은 0원(3억 미만)으로 읽어 중과를 빼므로, 갈리는 경우에는 입력을 요구한다.
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { determineAcquisitionTiming } from "./acquisition-timing";
import { familySaleGiftorInput, resolveFamilySale } from "./acquisition-family-sale";
import { assessGiftSurcharge } from "./acquisition-surcharge/multi-house";
import { isCoOwnershipSplitHousing } from "./acquisition-surcharge/co-ownership-split";
import { resolveTransitional17473 } from "./acquisition-surcharge/transitional-17473";
import type { AcquisitionTaxInput } from "./types/acquisition.types";

const MESSAGE =
  `조정대상지역 주택의 증여 중과(${ACQUISITION.GIFT_SURCHARGE})는 시가표준액 3억원 이상인지에 따라 갈립니다 — 「물건 상세」의 주택공시가격(시가표준액)을 입력하세요.`;

/** 시가표준액 입력 여부와 무관하게, 3억원 이상이면 증여 중과가 붙는 입력인가 */
export function giftSurchargeNeedsStandardValue(input: AcquisitionTaxInput): boolean {
  if (input.propertyType !== "housing" || !input.isRegulatedArea) return false;
  const acquisitionDate = determineAcquisitionTiming({
    ...input,
    deemedAcquisitionDate: input.balancePaymentDate,
  }).acquisitionDate;

  // 배우자·직계존비속 매매(§7⑪)는 판정 결과에 따라 증여(전부·일부)가 된다
  const familySale = resolveFamilySale(input, acquisitionDate);
  if (familySale?.outcome === "onerous") return false;
  const cause = familySale ? "gift" : input.acquisitionCause;
  if (!["gift", "donation", "burdened_gift"].includes(cause)) return false;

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
