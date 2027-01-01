/**
 * 「개정 미반영」 고지를 **엔진 결과에 싣는** 어댑터 — 엔진 입력·결과에서 사실을 읽어 `data/amendment-2027-notice.ts`에 넘긴다.
 *
 * 붙이는 곳은 셋뿐이다: 단건 진입부(`calculateTransferTax` — 비과세·차손·다필지·재개발·§155⑳ 반환이 모두 지난다),
 * 겸용 진입부(`calcMixedUseTransferTax`), 집계(`computeAggregateOnce` — 자산별 고지를 합친다). 일괄·일반건물·다건은 집계를 지난다.
 * 세액은 읽기만 하고 바꾸지 않는다.
 */

import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { amendment2027Notices } from "./data/amendment-2027-notice";
import type { Amendment2027AssetClass, Amendment2027Facts, Amendment2027Notice } from "./data/amendment-2027-notice";
import { assumeSurchargeRelief, hasUnansweredSurchargeRelief, surchargeReliefAnswerOf, withSurchargeReliefReference } from "./transfer-surcharge-relief";
import { withPaidTaxKept } from "./transfer-tax-unpaid-tax";
import { resolveSurchargeReliefAnswer } from "./data/multi-house-surcharge-rate-history";
import { farmingLimitRemainderNotices } from "./farming-limit-remainder-notice";
import { isActualOneHouse, meetsLongResidenceBasics, ownSalePriceOf } from "./long-residence-basic-deduction";
import { calculateHoldingPeriod } from "./tax-utils";
import type { MixedUseAssetInput, MixedUseGainBreakdown } from "./types/transfer-mixed-use.types";
import type { TransferTaxInput } from "./types/transfer.types";
import { isHouseCountedRight } from "./long-residence-basic-deduction";
import type { TransferTaxResult } from "./types/transfer-result.types";

export function amendment2027AssetClassOf(propertyType: TransferTaxInput["propertyType"]): Amendment2027AssetClass {
  switch (propertyType) {
    case "housing":
    case "mixed-use-house":
    case "redevelopment_apt":
      return "housing";
    case "right_to_move_in":
      return "move_in_right";
    case "presale_right":
      return "presale_right";
    case "land":
      return "land";
    default:
      return "other";
  }
}

/**
 * 정정하는 신고의 **당초** 지방소득세만 중과 가산율 완화였을 수 있는가 — 국세는 2026년(원칙 세율), 지방소득세는 2027년(지방세법 §103의3⑪ ·
 * 법률 제22177호 부칙 §10②)에 신고했을 수 있는 2026년 주택 양도. 지방소득세 예정신고기한은 국세 기한 + 2개월이라 일반 양도는 9.1.부터,
 * 부담부증여는 8.1.부터다. 2027년 이후 양도는 국세 · 지방이 함께 완화라 해당 없다. 신고 시기 답은 보지 않는다 — 정정하면서 고친 답일 수 있다.
 * 겸용 파트 카드는 `transferType`을 지우므로 부담부증여 여부를 `longResidenceCard`에서도 읽는다.
 */
export const mayHaveFiledLocalOnlyRelief = (sold: readonly Pick<TransferTaxInput, "transferDate" | "propertyType" | "transferType" | "longResidenceCard">[]): boolean =>
  sold.some((i) => {
    const t = i.transferDate.getTime();
    const from = i.transferType === "burdened_gift" || i.longResidenceCard?.burdenedGift ? Date.UTC(2026, 7, 1) : Date.UTC(2026, 8, 1);
    return t >= from && t < Date.UTC(2027, 0, 1) && amendment2027AssetClassOf(i.propertyType) === "housing";
  });

/** 고른 감면에서 장기임대 특례를 읽는다 — 둘 다 있으면 바뀌는 폭이 큰 §97의3 */
export function longTermRentalReliefOf(types: readonly string[]): Amendment2027Facts["longTermRentalRelief"] {
  if (types.includes("rental_97_3") || types.includes("long_term_rental")) return "97_3";
  return types.includes("rental_97_4") ? "97_4" : undefined;
}

/** 겸용주택 일부 용도변경 방향 → 고지 사실 */
export function mixedUsageConversionOf(
  direction: NonNullable<MixedUseGainBreakdown["partialUsageChange"]>["direction"],
): NonNullable<Amendment2027Facts["usageConversion"]> {
  return direction === "house_to_commercial" ? "house_to_non_house" : "non_house_to_house";
}

const reliefTypes = (reductions: TransferTaxInput["reductions"] | undefined): string[] => (reductions ?? []).map((r) => r.type);

type ClauseEcho = Pick<TransferTaxResult, "rateClause" | "surchargeShortTermClause">;
const isSurchargeClause = (c: ClauseEcho["rateClause"]) => c === "104-7-1" || c === "104-7-3";
const surchargeClausesOf = (r: Partial<TransferTaxResult>): ClauseEcho[] => [r, ...(r.splitPartRateClauses ?? [])];
/** 중과 후보였던 자산(파트)이 모두 단기세율로 과세됐는가(§104⑨ 비교) */
const shortTermBeatsSurcharge = (clauses: readonly ClauseEcho[]): boolean =>
  !clauses.some((c) => isSurchargeClause(c.rateClause)) && clauses.some((c) => c.surchargeShortTermClause !== undefined);

/**
 * 다주택 중과 **가산율**이 실제로 걸렸는가(유예 아님). 정밀 판정 → 술어 echo → 세율 결과 순으로 읽는다.
 * 세율만 배제된 위기취득(부칙 제9270호 §14①)은 가산율이 없어 완화 대상도 아니다. 이력 재계산 안내(`law-revision-stale.ts`)도 이 술어를 쓴다.
 */
export function multiHouseSurchargeRateApplied(r: Partial<TransferTaxResult>): boolean {
  // 토지 · 건물 취득일이 다르면 자산 단위 표지(건물 취득일 기준 위기취득 배제)와 달리 토지 파트에만 중과가 걸릴 수 있다 — 파트 호를 먼저 본다.
  if (surchargeClausesOf(r).some((c) => isSurchargeClause(c.rateClause) || c.surchargeShortTermClause !== undefined)) return true;
  if (r.isSurchargeSuspended || r.rateSurchargeStatutoryExcluded || r.surchargeExcludedByReduction) return false;
  if (r.surchargeType === "multi_house_2" || r.surchargeType === "multi_house_3plus") return true;
  return r.surchargeEcho?.isRateSurchargeApplied === true;
}

/** 건물·주택에 딸린 토지 카드는 독립된 토지 양도가 아니다 — 토지 전용 고지에서 뺀다(비사업용 여부는 따로 본다). */
function assetClassOf(input: TransferTaxInput): Amendment2027AssetClass {
  const assetClass = amendment2027AssetClassOf(input.propertyType);
  const isPart =
    input.lawChangeNoticeFacts?.partOfBuildingSale === true ||
    input.landNature === "appurtenant_to_housing" ||
    input.oneHouseUnitRole === "appurtenant_land" ||
    input.oneHouseUnitRole === "appurtenant_excess";
  return assetClass === "land" && isPart ? "other" : assetClass;
}

/** 주택이 아닌 건물 · 그 딸린 토지인가(결정 Q-10) — 단독 토지, 주택 부수토지 · 배율 초과분은 아니다 */
function isBusinessBuildingOf(input: TransferTaxInput): boolean {
  const declared = input.lawChangeNoticeFacts?.businessAsset;
  if (declared !== undefined) return declared;
  if (input.landNature === "appurtenant_to_housing" || input.oneHouseUnitRole === "appurtenant_land" || input.oneHouseUnitRole === "appurtenant_excess") return false;
  const assetClass = amendment2027AssetClassOf(input.propertyType);
  return assetClass === "other" || (assetClass === "land" && input.lawChangeNoticeFacts?.partOfBuildingSale === true);
}

/** 세대가 주택 수에 들어가는 분양권을 가졌는가(조특법 §97의12② 고지) */
const holdsCountedPresaleRight = (rights: TransferTaxInput["presaleRights"]): boolean =>
  (rights ?? []).some((x) => x.type === "presale_right" && isHouseCountedRight(x));

/** 양도일 현재 비거주자인가 — 판정 메뉴가 넘긴 사실이거나 장기거주 기본공제 질문의 답 */
const isNonResident = (input: TransferTaxInput): boolean => input.transferorNonResidentAtTransfer === true || input.longResidenceFacts?.nonResident === "yes";

/** 세대 1주택인가 — 비과세 판정이 섰거나(고가주택 초과분 과세 포함), 실제 1세대 1주택. 비거주자는 개정 규정에서 빠진다(소득세법 §121②). */
function isOneHouseSale(input: TransferTaxInput, r: TransferTaxResult): boolean {
  if (isNonResident(input)) return false;
  // §155⑳은 임대주택을 함께 보유한 세대다 — 부분 비과세 표지가 있어도 실제 1주택일 때만(수도권 이주 감면 조특법 §71의3①2호는 다른 주택이 없어야 한다).
  if (r.rentalHousingExceptionDetail?.applied === true) return isActualOneHouse(input);
  if (r.isPartialExempt === true || r.isExemptCore === true) return true;
  return isActualOneHouse(input);
}

/** 주택 공제 개편(§95②)이 닿지 않는가 — 보유 3년 미만, 중과로 공제 배제(세율만 배제된 위기취득 포함), 승계·토지 출자 입주권 */
function isOutsideLongResidenceDeduction(input: TransferTaxInput, r: TransferTaxResult): boolean {
  if (input.propertyType === "right_to_move_in" && (input.isSuccessorRightToMoveIn === true || input.redevelopment?.originalAssetType === "land")) return true;
  if (r.surchargeEcho?.isSurchargeApplied === true || r.rateSurchargeStatutoryExcluded === true) return true;
  return calculateHoldingPeriod(r.lthdStartDate ?? input.acquisitionDate, input.transferDate).years < 3;
}

export function amendment2027NoticesForTransfer(input: TransferTaxInput, r: TransferTaxResult): Amendment2027Notice[] {
  const splitNbl = r.splitDetail?.nonBusinessLandPart;
  // 12억원 안분 · 파트 통산 뒤에는 양도차익 합계가 0 이하여도 과세표준이나 기본공제가 있을 수 있다 — 그때는 차손이 아니다.
  const hasNoGain = r.transferGain <= 0 && r.taxBase <= 0 && r.basicDeduction <= 0;
  const nonResident = isNonResident(input);
  // 주택분은 비과세이고 배율 초과 부수토지만 과세된 결과 — 주택 항목은 닿지 않는다.
  const landExclusion = r.housingLandExemptExclusion;
  const onlyExcessLandTaxed = r.isExemptCore === true && landExclusion?.excessLand === true && !landExclusion.laterLand && !landExclusion.extensionLand;
  // 단건 차손은 세액이 없어 어느 규정도 닿지 않는다. 집계(`skipBasicDeduction`)는 중과·비사업용 세율이 차손 통산의 세율군을 가르므로 남긴다.
  // 비과세 결과의 양도차익 0은 차손이 아니다 — 비거주자에게는 그 비과세가 적용되지 않을 수 있다.
  if (hasNoGain && input.skipBasicDeduction !== true && !(r.isExempt && nonResident)) return [];
  const notices = amendment2027Notices({
    transferDate: input.transferDate,
    assetClass: assetClassOf(input),
    isFullyExempt: r.isExempt,
    isOneHouse: isOneHouseSale(input, r),
    isMultiHouseSurchargeApplied: multiHouseSurchargeRateApplied(r),
    surchargeRelief: surchargeReliefAnswerOf(input),
    isShortTermRateApplied: shortTermBeatsSurcharge(surchargeClausesOf(r)),
    isNonBusinessLand:
      r.surchargeType === "non_business_land" ||
      (splitNbl !== undefined && !splitNbl.deemedBusiness) ||
      r.commercialNblPart !== undefined ||
      (r.nonBusinessLandJudgmentDetail?.isNonBusinessLand ?? input.isNonBusinessLand),
    isNonBusinessLandRateExcluded: r.nblSurchargeExcluded === true,
    isUnregistered: input.isUnregistered === true,
    residenceMonths: input.residencePeriodMonths,
    totalTransferPrice: input.totalPropertyTransferPrice ?? input.transferPrice,
    isCapitalArea: isCapitalAreaByRegionCode(input.regionCode),
    usageConversion:
      input.lawChangeNoticeFacts?.usageConversion ??
      (input.houseToCommercialConversion === true
        ? "house_to_non_house"
        : r.usageConversionDetail !== undefined
          ? "non_house_to_house"
          : undefined),
    longTermRentalRelief: longTermRentalReliefOf(reliefTypes(input.reductions)),
    isBusinessBuilding: isBusinessBuildingOf(input),
    isRegulatedArea: !onlyExcessLandTaxed && input.isRegulatedArea === true,
    holdsPresaleRight: !onlyExcessLandTaxed && holdsCountedPresaleRight(input.presaleRights),
    isOutsideLongResidenceDeduction: isOutsideLongResidenceDeduction(input, r),
    hasTaxCreditReduction: r.reductionAmount > 0,
    hasNoGain,
    nonResident,
    longResidence: hasNoGain ? undefined : r.longResidenceDeduction,
  });
  return onlyExcessLandTaxed ? notices.filter((n) => !HOUSE_ONLY_IDS.has(n.id)) : notices;
}

/** 주택 자체의 과세소득이 있어야 닿는 항목 */
const HOUSE_ONLY_IDS: ReadonlySet<Amendment2027Notice["id"]> = new Set(["basic_deduction", "basic_deduction_applied", "capital_area_relocation", "long_residence_deduction"]);

/**
 * 장기거주주택 기본공제(§103① 단서) — 1주택으로 «보는» 특례(일시적 2주택 · 장기임대주택 보유 거주주택 등)로 1세대1주택이 된 결과에 미적용 사유를 싣는다.
 * §155⑳ 경로는 판정도 초과분 계산도 하지 않는다 — 주택 수가 1로 입력돼 있어도 여기서 미적용으로 싣는다.
 */
function withDeemedOneHouse(input: TransferTaxInput, r: TransferTaxResult): TransferTaxResult {
  const rentalSpecial = r.rentalHousingExceptionDetail?.applied === true;
  if (r.isExempt || r.transferGain <= 0 || r.longResidenceDeduction) return r;
  // 비과세에서 뺀 토지만 담은 겸용 카드는 비과세 판정이 없어 겸용 엔진의 결론을 읽는다.
  if (!(rentalSpecial || isOneHouseSale(input, r) || input.longResidenceCard?.oneHouse === true) || !meetsLongResidenceBasics({ ...input, ownSalePrice: ownSalePriceOf(input.selfOwns, r.splitDetail) })) return r;
  return { ...r, longResidenceDeduction: { applied: false, reasons: ["deemed_one_house"] } };
}

/** 단건 결과에 고지를 싣는다 — 해당 항목이 없으면 결과를 그대로 돌려준다(키를 만들지 않는다). */
export function withAmendment2027Notices(
  input: TransferTaxInput,
  r: TransferTaxResult,
  /** 같은 계산을 다른 입력으로 다시 — 완화 대상인지 모르는 중과 주택의 병기 세액용. 집계의 자산 단위 호출(`skipBasicDeduction`)은 집계가 신고 전체로 다시 돌린다. */
  recalculate: (input: TransferTaxInput) => TransferTaxResult,
): TransferTaxResult {
  const judged = withDeemedOneHouse(input, r);
  // 다건의 자산 단위 호출은 한도를 신고 전체로 다시 적용하므로 집계가 싣는다.
  const lawChangeNotices = [...amendment2027NoticesForTransfer(input, judged), ...(input.skipBasicDeduction === true ? [] : farmingLimitRemainderNotices(judged, input.transferDate.getUTCFullYear(), input.priorReductionUsage ?? []))];
  if (lawChangeNotices.length === 0) return judged;
  const out = { ...judged, lawChangeNotices };
  return input.skipBasicDeduction !== true && hasUnansweredSurchargeRelief(out)
    ? withSurchargeReliefReference(out, recalculate(assumeSurchargeRelief(input)))
    : out;
}

export function withMixedUseAmendment2027Notices(
  transferDate: Date,
  asset: MixedUseAssetInput,
  calculate: (asset: MixedUseAssetInput) => MixedUseGainBreakdown,
): MixedUseGainBreakdown {
  const r = calculate(asset);
  if (r.splitMode !== "post-2022") return r;
  const nonResident = asset.longResidence?.facts?.nonResident === "yes";
  const notices = amendment2027Notices({
    transferDate,
    assetClass: "housing",
    // 주택분이 비과세여도 상가분은 과세다 — 주택 항목만 거르고 비사업용 토지·감면 고지는 남긴다.
    isFullyExempt: false,
    isOneHouse: !nonResident && !r.housingPart.isExempt && r.housingPart.exemptBasis !== undefined,
    isMultiHouseSurchargeApplied:
      r.surchargeLthdExclusion !== undefined && r.multiHouseSurcharge?.rateSurchargeStatutoryExcluded !== true,
    surchargeRelief: resolveSurchargeReliefAnswer(transferDate, asset.surchargeReliefHouse, asset.filedFrom2027),
    isShortTermRateApplied: shortTermBeatsSurcharge(r.total.partRateClauses ?? []),
    isNonBusinessLand: r.nonBusinessLandPart !== null && !r.nonBusinessLandPart.deemedBusiness,
    isUnregistered: asset.isUnregistered === true,
    residenceMonths: asset.residencePeriodYears * 12,
    // 30억원 판정이 상가를 포함하는지는 미확정이다(계획서 V-15) — 주택분만으로도 30억원을 넘을 때만 거른다.
    totalTransferPrice: r.apportionment.wholeHousingTransferPrice ?? r.apportionment.housingTransferPrice,
    isCapitalArea: isCapitalAreaByRegionCode(asset.regionCode),
    usageConversion: r.partialUsageChange && mixedUsageConversionOf(r.partialUsageChange.direction),
    longTermRentalRelief: longTermRentalReliefOf(reliefTypes(asset.reductions)),
    // §154③ 본문으로 건물 전부가 주택이면 상가분이 없다.
    isBusinessBuilding: r.commercialPart.deemedHouseBy154_3Main !== true && r.commercialPart.transferGain > 0,
    isRegulatedArea: !r.housingPart.isExempt && (asset.surchargeFallback?.isRegulatedArea ?? asset.multiHouse?.isRegulatedArea) === true,
    holdsPresaleRight: !r.housingPart.isExempt && holdsCountedPresaleRight(asset.article89Clause2Facts?.presaleRights ?? asset.multiHouse?.presaleRights),
    isOutsideLongResidenceDeduction:
      r.surchargeLthdExclusion !== undefined || calculateHoldingPeriod(asset.buildingAcquisitionDate, transferDate).years < 3,
    hasTaxCreditReduction: (r.total.reductionAmount ?? 0) > 0,
    nonResident,
    longResidence: r.longResidenceDeduction,
  });
  const lawChangeNotices = r.housingPart.isExempt ? notices.filter((n) => !HOUSE_ONLY_IDS.has(n.id)) : notices;
  if (lawChangeNotices.length === 0) return r;
  const out = { ...r, lawChangeNotices };
  if (!hasUnansweredSurchargeRelief(out)) return out;
  const { determinedTax, localTax, totalPayable, localIncomePenalty } = calculate(
    withPaidTaxKept<MixedUseAssetInput>({ ...asset, surchargeReliefHouse: "yes", filedFrom2027: "yes" }, r.total.determinedTax),
  ).total;
  return withSurchargeReliefReference(out, { determinedTax, localIncomeTax: localTax, totalTax: totalPayable, localIncomePenalty });
}
