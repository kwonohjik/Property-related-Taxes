/**
 * 2027 개정 고지가 읽는 자산별 사실 — **계산 전 입력 화면**용. 고지(`amendment-2027-form-notices.ts`)와 요건 질문의 범위가 함께 쓴다.
 *
 * 결과 화면의 고지(엔진 `transfer-amendment-2027.ts`)가 정본이다. 폼만으로 정해지지 않는 사실 때문에 고지 여부가 갈리면 **띄우지 않는다**:
 * 양도가액을 모르는(미입력·안분·부담부증여) 1세대1주택, 고가주택 기준 이하 1세대1주택(비과세로 본다), 겸용주택의 1세대1주택 항목
 * (주택분 양도가액은 계산해야 나온다), 정밀판정 중인 비사업용 토지가 그렇다.
 * 다주택 중과만은 1세대1주택으로 보일 수 없는 세대의 주택(+권리) 수가 2 이상이고 양도일 조정대상지역이면 «걸릴 수 있음»으로 본다 — 그 밖의 배제 사유는 엔진이 가린다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { clampResidenceToHousingPeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";
import { resolveSurchargeReliefAnswer } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import type { Amendment2027Facts } from "@/lib/tax-engine/data/amendment-2027-notice";
import { amendment2027AssetClassOf } from "@/lib/tax-engine/transfer-amendment-2027";
import { longTermRentalReliefOf } from "@/lib/tax-engine/transfer-amendment-2027";
import { mixedUsageConversionOf } from "@/lib/tax-engine/transfer-amendment-2027";
import { ALL_INCOME_DEDUCTION_IDS } from "@/lib/tax-engine/transfer-reductions/income-deduction-router";
import { isHouseCountedRight, isNotSoleHouse } from "@/lib/tax-engine/long-residence-basic-deduction";
import { judgeTemporaryTwoHouseTiming } from "@/lib/tax-engine/transfer-tax-temporary-two-house-timing";
import { REDUCTION_METADATA } from "@/lib/tax-engine/transfer-reductions/metadata";
import { axisBEffectiveAsset } from "./axis-b-effective-asset";
import { effectiveBundledSaleMode } from "./bundled-sale-mode";
import { calcEffectiveIsRegulatedAtTransfer } from "./effective-regulated-at-acquisition";
import { companionRegulatedFlags } from "./effective-regulated-at-acquisition";
import { highValueThresholdForDisplay } from "./high-value-threshold-display";
import { oneRightHighValueThresholdForDisplay } from "./high-value-threshold-display";
import { heldRightsForEngine, housingPlusRightsOfForm, soleHouseFactsOfCard } from "./house-count-inputs-scope";
import { householdFactsKindOfForm } from "./household-facts-asset";
import { householdFactsFormView } from "./household-facts-view";
import { resolveHouseholdHousingCount } from "./household-house-count";
import { rightsOwnedAtTransfer } from "./household-house-count";
import { parseAmount } from "./number-parse";
import { isOneHouseExemptionAsset } from "./housing-like-asset";
import { isReceiveOnlyFiling } from "./redev-field-scope";
import { isLandContributedReceiveOnlyFiling } from "./redev-field-scope";
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";
import { deriveCalcTemporaryTwoHouse } from "./transfer-tax-api-body-blocks";
import { primaryEnginePropertyType } from "./transfer-tax-api-helpers";
import { calcProvisoMode } from "./transfer-tax-api-residence";
import { isForeignRealEstateForm } from "./transfer-foreign-scope";
import { TEMP_TWO_HOUSE_UI_DEADLINE_YEARS } from "./transfer-temp-two-house-judge";

/** 세액감면(차감형 제외) — 5년 내 세액감면·5년 후 차감인 미분양 조문도 2027년 이후 양도면 모두 차감형이다. */
function isTaxCreditReduction(type: string): boolean {
  return (
    REDUCTION_METADATA[type as keyof typeof REDUCTION_METADATA]?.effectCategory === "tax_amount" &&
    !(ALL_INCOME_DEDUCTION_IDS as readonly string[]).includes(type)
  );
}

/** 물건 **전체** 양도가액 — 폼에서 정해지지 않으면(미입력·일괄 안분·부담부증여) undefined. */
function wholeSalePrice(form: TransferFormData, asset: AssetForm, sameProperty: boolean): number | undefined {
  if (asset.transferType === "burdened_gift") return undefined;
  if (sameProperty) return parseAmount(form.contractTotalPrice) || undefined;
  return effectiveBundledSaleMode(form) === "actual" ? parseAmount(asset.actualSalePrice) || undefined : undefined;
}

/** 용도변경 방향 — 비주택 → 주택은 종전 표1·표2 혼합 공제가 걸리는 1세대1주택(거주 2년 이상)만. 그 밖에는 계산이 바뀌지 않는다. */
function usageConversionOf(asset: AssetForm, isHeadHouse: boolean, residenceMonths: number): Amendment2027Facts["usageConversion"] {
  if (asset.assetKind === "general_building") return asset.gbHouseToCommercialConversion === true ? "house_to_non_house" : undefined;
  if (asset.isMixedUseHouse)
    return asset.hasPartialUsageChange === true && asset.partialChangeDirection ? mixedUsageConversionOf(asset.partialChangeDirection) : undefined;
  return isUsageConversionActive(asset) && isHeadHouse && residenceMonths >= 24 ? "non_house_to_house" : undefined;
}

/**
 * 세대가 1세대1주택(§155 의제 포함)으로 **보일 수 있는가** — 맥락은 §154① 단서 카드와 같은 leaf(`calcProvisoMode`)다.
 * 그 leaf는 요건 성립을 보지 않으므로 둘만 더 거른다: 1주택 + 주택 수에 들어가는 분양권·입주권(§89②), 처분기한이 지난 일시적 2주택.
 */
function mayBeOneHouse(view: TransferFormData, transferDate: Date): boolean {
  const mode = calcProvisoMode(view);
  if (mode === "one_house") return !heldRightsForEngine(view).some(isHouseCountedRight);
  if (mode !== "temporary_two_house") return mode !== null;
  const pair = deriveCalcTemporaryTwoHouse(view, view.assets[0]);
  const previousAcquisitionDate = toOptionalDate(pair?.previousAcquisitionDate);
  const newAcquisitionDate = toOptionalDate(pair?.newAcquisitionDate);
  if (!previousAcquisitionDate || !newAcquisitionDate) return true;
  return judgeTemporaryTwoHouseTiming({
    previousAcquisitionDate,
    newAcquisitionDate,
    transferDate,
    deadlineYears: TEMP_TWO_HOUSE_UI_DEADLINE_YEARS,
    oneYearWaived: true,
  }).threeYearMet;
}

/**
 * 세대 기준 자산이 조합원입주권 · 분양권인 묶음에서 함께 양도하는 **주택** 기준의 주택+권리 수. 공용 술어(`housingPlusRightsAtTransfer`)는 권리 양도에
 * 권리를 더하지 않고 세대 주택 수에 함께 파는 주택도 없어서, 엔진이 중과를 거는 주택에 질문이 뜨지 않았다. 넓게 센다 — 실제 산입은 엔진이 정한다.
 */
function companionHousePlusRights(form: TransferFormData, head: AssetForm): number {
  if (isOneHouseExemptionAsset(head.assetKind)) return 0;
  const sold = form.assets.filter((a) => isOneHouseExemptionAsset(a.assetKind)).length;
  const soldRights = form.assets.filter((a) => a.assetKind === "right_to_move_in" || a.assetKind === "presale_right").length;
  const heldRights = rightsOwnedAtTransfer(form.presaleRights, form.transferDate).filter((r) => r.acquisitionDate).length;
  return sold === 0 ? 0 : (parseInt(form.householdHousingCount, 10) || 0) + sold + soldRights + heldRights;
}

/**
 * ④가 보내는 세대 주택 수(명부가 정본)를 칸에 실은 읽기 전용 폼. 자산 종류 변경 · 첫 자산 삭제는 칸을 명부에 맞춰 다시 쓰지 않아,
 * 칸을 그대로 읽으면 중과가 걸리는 주택에 질문과 고지가 뜨지 않는다.
 */
function withSentHouseCount(form: TransferFormData): TransferFormData {
  const count = resolveHouseholdHousingCount({
    primaryKind: householdFactsKindOfForm(form),
    declared: parseInt(form.householdHousingCount || "1", 10) || 0,
    houses: form.houses,
    transferDate: form.transferDate,
    legacyPrecedence: form.legacyHouseCountPrecedence ?? false,
  });
  return { ...form, householdHousingCount: String(count) };
}

/** 자산 카드 하나의 고지 사실 — `form.assets`와 같은 순서다. */
interface AssetNoticeFacts {
  facts: Amendment2027Facts;
  /** 1세대1주택 겸용주택 — 주택분 양도가액을 몰라 주택 공제 개편은 묻지 않는다 */
  isMixedHead: boolean;
  /** 조정대상지역 주택이고 세대의 주택 · 권리가 2 이상 — 1세대1주택 의제(일시적 2주택 등)로 보일 수 있는 세대도 포함한다(의제가 깨지면 중과가 걸린다) */
  surchargePossible: boolean;
}

/** 자산별 사실 — 고지와 중과 가산율 완화 질문(`surcharge-relief-scope.ts`)이 같은 판정을 쓴다. */
export function amendment2027FormFacts(form: TransferFormData): AssetNoticeFacts[] {
  // 국외 부동산은 자산마다 양도일이 따로 있고 이 개정의 대상이 아니다.
  if (isForeignRealEstateForm(form) || !form.assets?.length) return [];
  // 청산금 수령 단독 신고는 청산금분 양도일로 계산한다(④ `receiveOnlyTransferDate`와 같은 조건).
  const saleDate = (form.assets.every((a) => isReceiveOnlyFiling(a)) && form.assets[0].redevSettlementSaleDate) || form.transferDate;
  const transferDate = toOptionalDate(saleDate);
  if (!transferDate) return [];

  const fullFractional = isFullFractionalBundle(form.assets, form.assetSplitMode);
  const sameProperty = form.assets.length === 1 || fullFractional;
  // 1세대1주택 사실의 대상 주택 — Step4 ②·④와 같은 세대 기준 자산.
  const view = householdFactsFormView(form);
  const head = view.assets[0];
  const oneHouseContext = mayBeOneHouse(view, transferDate);
  const isSoleHouse = !isNotSoleHouse(soleHouseFactsOfCard(form, form.assets.indexOf(head)));
  const sent = withSentHouseCount(form);
  const housePlusRights = housingPlusRightsOfForm(sent) >= 2;
  const surchargeCount = !oneHouseContext && housePlusRights;
  const twoOrMore = housePlusRights || companionHousePlusRights(sent, head) >= 2;
  const primaryRegulated = calcEffectiveIsRegulatedAtTransfer(form);
  const holdsPresaleRight = heldRightsForEngine(view).some((x) => x.type === "presale_right" && isHouseCountedRight(x));
  const residenceMonths = clampResidenceToHousingPeriod(
    head,
    form.transferDate,
    form.residencePeriodMonths,
    isUsageConversionActive(head) ? head.residentialUseStartDate : undefined,
  ).months;

  return form.assets.map((raw, i) => {
    const asset = axisBEffectiveAsset(form, i);
    const assetClass = amendment2027AssetClassOf(primaryEnginePropertyType(asset));
    const isHousing = assetClass === "housing";
    const isSurchargeAsset = isHousing && !isLandContributedReceiveOnlyFiling(asset); // 토지 출자 청산금은 주택의 양도가 아니다(SR1225-34)
    const isMixed = asset.assetKind === "housing" && asset.isMixedUseHouse;
    const isHeadHouse = isHousing && oneHouseContext && (raw === head || fullFractional);
    const price = wholeSalePrice(form, asset, sameProperty);
    // 함께 양도하는 다른 물건은 자산마다 미등기 여부를 답한다.
    const isUnregistered = sameProperty || i === 0 ? form.isUnregistered : asset.isUnregistered;
    const withinExemption = (threshold: number) => !isUnregistered && (price === undefined || price <= threshold);
    const regulated =
      sameProperty || i === 0
        ? primaryRegulated
        : (companionRegulatedFlags(asset, form.transferDate).isRegulatedArea ?? primaryRegulated);
    const types = (asset.reductions ?? []).map((r) => r.type);

    const facts: Amendment2027Facts = {
      transferDate,
      assetClass,
      isFullyExempt:
        (isHeadHouse && !isMixed && withinExemption(highValueThresholdForDisplay(saleDate).amount)) ||
        (assetClass === "move_in_right" &&
          asset.redevExemptionEligibleAtApproval === "yes" &&
          withinExemption(oneRightHighValueThresholdForDisplay(saleDate).amount)),
      isOneHouse: isHeadHouse && !isMixed && isSoleHouse,
      isMultiHouseSurchargeApplied: isSurchargeAsset && surchargeCount && regulated,
      surchargeRelief: resolveSurchargeReliefAnswer(transferDate, raw.surchargeReliefHouse || undefined, form.filedFrom2027 || undefined),
      isNonBusinessLand: asset.assetKind === "land" && asset.isNonBusinessLand === true && !asset.nblUseDetailedJudgment,
      isUnregistered,
      residenceMonths: isHeadHouse ? residenceMonths : undefined,
      totalTransferPrice: price,
      isCapitalArea: isCapitalAreaByRegionCode(asset.regionCode || (i === 0 ? form.regionCode : undefined)),
      usageConversion: usageConversionOf(asset, isHeadHouse, residenceMonths),
      longTermRentalRelief: longTermRentalReliefOf(types),
      // 겸용은 주택 면적이 더 큰 1세대1주택이면 건물 전부가 주택일 수 있어(§154③ 본문) 화면에서는 싣지 않는다 — 결과가 계산으로 가른다.
      isBusinessBuilding: isMixed
        ? !(isHeadHouse && (parseFloat(asset.residentialFloorArea) || 0) > (parseFloat(asset.nonResidentialFloorArea) || 0))
        : assetClass === "other",
      isRegulatedArea: isSurchargeAsset && !(isHeadHouse && isMixed) && regulated,
      holdsPresaleRight: isHousing && holdsPresaleRight,
      hasTaxCreditReduction: types.some(isTaxCreditReduction),
    };
    return { facts, isMixedHead: isHeadHouse && isMixed, surchargePossible: isSurchargeAsset && twoOrMore && regulated };
  });
}
