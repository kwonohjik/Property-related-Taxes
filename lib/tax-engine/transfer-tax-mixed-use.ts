/**
 * 겸용주택(1세대 1주택 + 상가) 양도소득세 분리계산 오케스트레이터
 *
 * 소득세법 시행령 §160 ① 괄호 — 2022.1.1 이후 양도분 **고가주택**:
 *   주택연면적 > 상가연면적이라도 주택부분/상가부분/비사업용토지 강제 분리.
 *   ⚠️ 전체 실지거래가액 12억 이하 + 주택연면적 > 상가연면적 + 1세대1주택이면 §154③ 본문으로
 *   건물 전부가 주택이라 상가분까지 비과세다(OH-17 — `wholeBuildingDeemedHouse`).
 *
 * 설계 문서: docs/02-design/features/transfer-tax-mixed-use-house.engine.design.md
 */

import { estimatedDeductionRate } from "./legal-codes";
import { withReductionChoice } from "./transfer-reduction-choice";
import { MIXED_EXPROPRIATION_SURCHARGED_NOTICE } from "./surcharge-expropriation-5ho";
import { judgeMixedLongResidence, mixedExcludedLandIncome, mixedLongResidenceOutcome } from "./transfer-tax-mixed-use-long-residence";
import { mayHaveFiledWithRelief, withMixedUseAmendment2027Notices } from "./transfer-amendment-2027";
import { withLocalCrisisNotice } from "./transfer-tax-local-crisis-notice";
import { giftHouseholdPriorResidenceMonths } from "./one-house/gift-household-basis";
import { mixedTable2BaseResidenceMonths } from "./one-house/gift-table2-notice";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { parseRatesFromMap, presaleRightStartDate } from "./transfer-tax-helpers";
import { resolveHighValueHouseThreshold } from "./one-house/threshold";
import { judgeMixedUseOneHouseExemption } from "./transfer-tax-mixed-use-exemption";
import { mergeRentalCarveoutSurchargeNotice } from "./one-house/merge-rental-carveout";
import { assembleMixedHousingPart } from "./transfer-tax-mixed-use-housing-assembly";
import { resolveMixedUseRentalResidence } from "./transfer-tax-mixed-use-rental-residence";
import { judgeMixedUseMultiHouseSurcharge, type MixedSurchargeJudgeArgs } from "./transfer-tax-mixed-use-surcharge-judge";
import { judgeMixedUsageChangeSurcharge, mixedUsageChangeSurchargeNotice } from "./transfer-tax-mixed-use-usage-change-surcharge";
import { rewriteChangedPartLthdExcluded } from "./transfer-tax-mixed-use-usage-change";
import { mixedSurchargeFallbackFacts } from "./transfer-tax-mixed-use-surcharge-judge";
import { crisisOriginNotice } from "./multi-house-surcharge-crisis-origin";
import {
  buildMixedReductionSurchargeExclusionStep,
  mixedReductionSurchargeExclusionNotice,
} from "./transfer-tax-mixed-use-reduction-surcharge";
import { resolveSurchargeApplication } from "./transfer-tax-surcharge-predicate";
import { MIXED_LATER_LAND_RATE_NOTICE } from "./transfer-tax-mixed-use-rate-parts";
import { buildMixedRateParts, mixedRateYears, mixedSurchargeAddons } from "./transfer-tax-mixed-use-rate-parts";
import { surchargeClause } from "./transfer-tax-rate-clause";
import type { SurchargeRateClause } from "./transfer-tax-rate-clause";
import { applyMixedAcqModeGainSplits } from "./transfer-tax-mixed-use-acq-mode";
import {
  applyBurdenedGiftAssetOverrides, buildMixedBurdenedGiftStep,
  mixedBurdenedGiftSurchargeNotice, prepareMixedBurdenedGiftOrThrow,
} from "./mixed-use-burdened-gift";
import { computeAmendment } from "./transfer-tax-amendment";
import type { AmendmentInput } from "./types/transfer-amendment.types";
import {
  assertMixedSeparateAcqSupported,
  isMixedUsePerPartAcq,
} from "./mixed-use-part-acq";
import type {
  MixedUseAssetInput,
  MixedUseGainBreakdown,
  MixedUseApportionment,
  MixedUseStep,
} from "./types/transfer-mixed-use.types";
import {
  computeDerivedAreas,
  computeAcqDerivedAreas,
  apportionTransferPrice,
  apportionAcquisitionPrice,
  calcHousingEstimatedAcq,
  calcHousingGainSplit,
  calcCommercialGainSplit,
  calcExcessLandRatio,
  exemptCommercialPartAsHouse,
  buildCommercialPart,
  buildNonBusinessPart,
  buildTotalTax,
} from "./transfer-tax-mixed-use-helpers";
import { isMixedUseSplitTransfer } from "./data/mixed-use-split-era";
import { calcMixedSec163_9Compare } from "./mixed-use-sec163-9-compare";
import { buildMixedIncomeDeductionStep, mixedHousingExcessLandIncome, mixedLandPriorNotice, mixedRateSpecialIdOf, mixedRateSpecialNotice, resolveMixedIncomeDeduction } from "./transfer-tax-mixed-use-income-deduction";
import { excessLandIncludedNotice } from "./transfer-reductions/excess-land-scope";
import { assertMixedInheritedSplitDateSupported } from "./mixed-use-inherited-split-date";
import { hasMixedBuildingExtras, isConversionAcq, prepareMixedSaleSplit, salePartsFor } from "./mixed-use-sale-split";
import { assetContractDateForCause } from "./transfer-reductions/asset-contract-date";
import { mixedNblDeemNotices, resolveMixedNblRate } from "./transfer-tax-mixed-use-nbl-rate";
import { assertMixedMetroSelected } from "./mixed-use-metro-required";
import { assertMixedBuildingUnitSelected } from "./mixed-use-building-unit-required";
import { assertMixedCommercialSiteInputs } from "./mixed-use-commercial-site-required";
import { mixedUseExtensionAddedLandArea } from "./house-extension-land";
import { mixedUseExtensionLandNotice } from "./house-extension-land";
import { mixedCommercialLandUnjudgedNotice, mixedWholeBuildingLandBasisNotice } from "./transfer-tax-mixed-use-nbl-notices";
import { carveCommercialLandForUnit, mixedUnitGuWholeBuildingNotice } from "./transfer-tax-mixed-use-nbl-unit";
import { mixedDeemedScopeNotice, mixedOh17DongNotices, resolveMixedNblBasis } from "./transfer-tax-mixed-use-nbl-basis";
import { resolveMixedCommercialSite, mixedCommercialSiteNotice } from "./transfer-tax-mixed-use-commercial-site";
import { applyDoneeHousehold } from "./one-house/donee-household";
import { doneeHouseholdNotices } from "./one-house/donee-household";
import { landBuildingCrisisSplitNotice } from "./transfer-tax-surcharge-date-notices";

// ──────────────────────────────────────────
// 메인 함수
// ──────────────────────────────────────────

/**
 * 겸용주택 분리계산 메인 함수.
 *
 * @param transferPrice - 총 양도가액 (원)
 * @param transferDate  - 양도일
 * @param asset         - 겸용주택 자산 입력
 * @param rates         - Supabase에서 preload된 세율 맵
 * @param amendment     - 수정신고·경정청구 (국세기본법 §45·§45의2). 신고서 단위(폼-전역) — 자산-수준 아님.
 *                        미전달 시 기존 경로 불변. 2022.1.1 이전 양도(거부) 경로에는 부착하지 않음.
 */
export function calcMixedUseTransferTax(
  transferPriceInput: number,
  transferDate: Date,
  callerAsset: MixedUseAssetInput,
  rates: TaxRatesMap,
  amendment?: AmendmentInput,
): MixedUseGainBreakdown {
  // 부담부증여 수증자가 같은 세대(또는 모름)면 §155①·②·④⑤ 의제가 서지 않는다 — 단건 진입부와 같은 leaf.
  const assetInput = applyDoneeHousehold(callerAsset, callerAsset.burdenedGift);
  // §127⑦ — 겹치는 세액감면은 끝까지 계산한 세액으로 고른다(단건 진입부와 같은 leaf).
  const core = (a: MixedUseAssetInput) =>
    withReductionChoice(a.reductions,
      (reductions) => calcMixedUseCore(transferPriceInput, transferDate, reductions ? { ...a, reductions } : a, rates, amendment),
      (x) => x.total.determinedTax + x.total.localTax + x.total.ruralSurtax,
    );
  // V-11 — 상속 자산은 매매계약일을 읽지 않는다(단건 진입부와 같은 leaf · 겸용은 `calculateTransferTax`를 거치지 않는다).
  const asset =
    assetInput.assetContractDate && !assetContractDateForCause(assetInput.acquisitionCause, assetInput.assetContractDate)
      ? { ...assetInput, assetContractDate: undefined }
      : assetInput;
  // §163⑨ 단서 자산 합계 비교(PR-6) — 후보마다 아래 본문을 다시 부른다. 2022 전 양도(거부)는 비교하지 않는다.
  // 부담부증여(§159)도 같다 — 후보를 채무비율 곱하기 전 금액으로 비교하고 이긴 후보의 결과(부분별 채무비율 적용)를 쓴다(PR-7b-7a-2·7b · Q-36).
  //   의제취득일 전의 ③ 후보는 prepare가 `converted_pre_deemed` 경로로 계산한다(양도가액 = 증여가액의 쪽 몫).
  const run = (a: MixedUseAssetInput) => withMixedUseAmendment2027Notices(transferDate, a, a.sec163_9Compare && isMixedUseSplitTransfer(transferDate) ? (b) => calcMixedSec163_9Compare(b, core) : core);
  // SR1225-58 — 위기 취득 주택분의 지방소득세 병기(Q-35 · 단건 진입부와 같은 leaf)
  const result = withLocalCrisisNotice(run(asset), asset, () => run({ ...asset, assumeLocalCrisisSurcharge: true }), (x) => x.total.localTax, asset.assumeLocalCrisisSurcharge === true);
  const doneeNotices = doneeHouseholdNotices({
    d: asset.doneeHousehold,
    facts: { ...asset.multiHouse, temporaryTwoHouse: callerAsset.temporaryTwoHouse },
    result,
    recomputeSeparate: () => run({ ...asset, temporaryTwoHouse: callerAsset.temporaryTwoHouse, doneeHousehold: "separate" }),
    taxOf: (x) => x.total.determinedTax + x.total.localTax,
    exemptWithOthers: !!result.housingPart?.exemptBasis && (asset.householdHousingCountForExclusion ?? 1) > 1,
  });
  return doneeNotices.length > 0 ? { ...result, warnings: [...result.warnings, ...doneeNotices] } : result;
}

function calcMixedUseCore(
  transferPriceInput: number,
  transferDate: Date,
  assetInput: MixedUseAssetInput,
  rates: TaxRatesMap,
  amendment?: AmendmentInput,
): MixedUseGainBreakdown {
  // 겸용 × 부담부증여(소령 §159) — 가드(MB-1~MB-18)는 STEP 1 거부보다 **앞**에서 평가해 throw한다
  // (2022 이전 양도가 `buildRejectionResult`의 「단일 자산 모드로 재계산」 문구로 새면 BG에 틀린 안내가 나간다).
  // BG면 양도가액은 «인수 채무 합계»이고, 취득 경로 플래그는 BG 모드가 정본으로 덮어쓴다.
  const bg = assetInput.burdenedGift
    ? prepareMixedBurdenedGiftOrThrow({ ...assetInput, burdenedGift: assetInput.burdenedGift, transferDate, isCompanion: assetInput.burdenedGiftInBundle === true, isAxisB: assetInput.burdenedGiftAxisB === true })
    : undefined;
  const transferPrice = bg ? bg.debt.total : transferPriceInput;
  const asset = bg ? applyBurdenedGiftAssetOverrides(assetInput, bg) : assetInput;
  // 상속·증여 × 토지·건물 취득일 중 한쪽만 1985.1.1. 전 — 계산하지 않는다(⑫가 먼저 막는다 · 부담부증여는 위 prepare MB-16)
  assertMixedInheritedSplitDateSupported(assetInput);

  // STEP 1: 2022.1.1 이전 양도일 거부 — ⑧(`validateMixedUseAsset`)과 같은 leaf
  if (!isMixedUseSplitTransfer(transferDate)) {
    return buildRejectionResult(
      "2022.1.1 이전 양도분은 겸용주택 분리계산 범위 외입니다. 단일 자산 모드로 재계산하세요.",
    );
  }

  // B1 — 파트 모델(`separateAcquisition` 존재)의 결합 제외 7종·값 누락은 계산 전에 막는다(⑫·⑧과 같은 leaf).
  assertMixedSeparateAcqSupported(asset);
  const isPartAcqModel = isMixedUsePerPartAcq(asset);

  const warnings: string[] = collectWarnings(asset);
  const steps: MixedUseStep[] = [];

  // 누진세율 brackets + 기본공제 한도 (DB 세율)
  const parsedRates = parseRatesFromMap(rates);
  const {
    brackets,
    basicDeductionRules,
    oneHouseSpecialRules,
    // §104⑦ 다주택 중과 판정용 — `houseCountExclusionRules`는 **optional**이다(DB 키 부재 시 undefined).
    houseCountExclusionRules,
    surchargeSpecialRules,
    regulatedAreaHistory,
    // F17-B — 조특법 §69 자경농지 감면 규칙(감면 계산이 요구한다).
    selfFarmingRules,
  } = parsedRates;

  // §155⑳ 거주주택 · §155④⑤ 합가 상대 쪽 임대 — 단건과 같은 판정 함수(`transfer-tax-mixed-use-rental-residence.ts`)
  const rentalResidence = resolveMixedUseRentalResidence(asset, parsedRates);
  if (rentalResidence) warnings.push(...rentalResidence.notices);

  // ── §89①3호 1세대1주택 비과세 판정 (§154① 보유·거주 · 주택 수 제외 · §155 의제) — 800줄 정책 분리(E-14d) ──
  const {
    meetsOneHouseRequirements,
    isUnregistered,
    isOneHouseExempt,
    exemptBasis,
    article89ExceptionApplied,
    mergeRentalNotice,
    laterLandExclusionCause,
    laterLandNotices,
    extensionLandHeldTooShort,
    usageChangeCarve,
    usageChangeNotices,
    surchargeDeemedOneHouseBy155,
    surchargeDeemedOneHouseSource,
    surchargeDeemedRestsOnInheritedExclusion, surchargeMergeRestsOnInheritedExclusion, surchargeDeemedRestsOnInventoryExclusion,
    surchargeUnavoidableOutsideCapitalSlot,
    rightDeemingCitedByOldClause1,
    new994Detail: mixedNew994Detail,
    unsold989Detail: mixedUnsold989Detail,
    houseCountExclusionDetails: mixedHouseCountExclusionDetails,
    specialHouseExclusionDetail: mixedSpecialHouseExclusionDetail,
  } = judgeMixedUseOneHouseExemption(
    asset,
    transferDate,
    oneHouseSpecialRules,
    warnings,
    presaleRightStartDate(parsedRates),
    rentalResidence,
  );
  if (mergeRentalNotice) warnings.push(mergeRentalNotice);

  // NH-09 — 감면주택 중과 배제 선판정(아래 §104⑦ 블록)이 고가주택 판정 가액으로 주택분 안분 결과를 읽으므로 안분을 먼저 한다(계산은 순수 — 순서만 앞당김).
  // 파생값 (면적 비율)
  const derived = computeDerivedAreas(asset);
  // NBL2611-V4-HS06 — 수도권 여부 미선택 + 배율이 갈리면 기본값(수도권)으로 계산하지 않는다(⑧·⑫가 먼저 막으므로 직접·내부 호출 방어선).
  assertMixedCommercialSiteInputs(asset); // 상가 부수토지 판정의 바닥면적·용도지역 미제공 — 판정을 생략하고 계산하지 않는다(자동 fallback 금지 · 시행령 §101①2호)
  assertMixedBuildingUnitSelected(asset, transferDate); // §106② 건물 구분 미선택 — 1동으로 간주해 계산하지 않는다(자동 fallback 금지)
  assertMixedMetroSelected(asset, transferDate);
  // 보유 중 일부 용도변경 시 취득시 면적 파생값 (시행령 §166⑥)
  const acqDerived = computeAcqDerivedAreas(asset, derived);

  // STEP 2: 양도가액 안분 — 계약서 구분·감정가액 입력이 있으면 1차 토지:건물 → 2차 주택:상가(`mixed-use-sale-split.ts`).
  // 입력이 없거나 기준시가로 귀결되면 `base`(현행 기준시가 비율) 그대로다.
  const saleSplit = prepareMixedSaleSplit({
    asset, derived, transferPrice, transferDate, base: apportionTransferPrice(transferPrice, asset, derived),
  });
  const apportionmentBase = saleSplit.apportionment;
  const housingSalePart = saleSplit.parts ? salePartsFor(saleSplit.parts, "housing", asset.transferExpense ?? 0) : undefined;
  const commercialSalePart = saleSplit.parts ? salePartsFor(saleSplit.parts, "commercial", asset.transferExpense ?? 0) : undefined;
  // BG — 양도가액은 «채무 귀속으로 정한 부분별 양도가액»(B_h'·B_c')으로 덮어쓴다. 고가주택 안분 분모는 주택분 증여가액 C_h(해석 B) — 공유지분이면 물건 전체 주택분(`housingJudgment` · 영 §156①).
  const apportionment: MixedUseApportionment = bg
    ? { ...apportionmentBase, housingTransferPrice: bg.debt.housingDebt, commercialTransferPrice: bg.debt.commercialDebt, wholeHousingTransferPrice: bg.value.housingJudgment }
    : apportionmentBase;

  // ── 법 §104⑦ 다주택 중과 판정 + 감면주택 중과 배제 선판정(NH-09) — `transfer-tax-mixed-use-surcharge-judge.ts` ──
  const surchargeJudgeArgs: MixedSurchargeJudgeArgs = {
    asset, transferDate, transferPrice, apportionment, derived, rentalResidence,
    rates: { houseCountExclusionRules, regulatedAreaHistory, surchargeSpecialRules },
    exemption: {
      isOneHouseExempt,
      meetsOneHouseRequirements,
      surchargeDeemedOneHouseBy155,
      surchargeDeemedOneHouseSource,
      surchargeDeemedRestsOnInheritedExclusion, surchargeMergeRestsOnInheritedExclusion, surchargeDeemedRestsOnInventoryExclusion,
      surchargeUnavoidableOutsideCapitalSlot,
      rightDeemingCitedByOldClause1,
    },
  };
  const { multiHouseSurcharge, reductionExclusion, sellingStdNotices, sellingStdPrice } = judgeMixedUseMultiHouseSurcharge(surchargeJudgeArgs);
  // 판정 경고는 결과 화면의 「확인이 필요한 사항」(`warnings`)에 모은다. 판정 카드(SR1225-25)는 여기 합친 문장을 다시 그리지 않는다 — 정밀 판정의 「모름·미입력 = 혜택 불성립 + 확인 필요」·
  // 위기취득 경위(집행기준 104-0-10) 고지가 화면에서 사라지지 않게 여기서 합류한다(중복 제거). `sellingStdNotices`는 기준시가 판정 범위 고지(집행기준 104-167의10-6)다.
  for (const w of [...(multiHouseSurcharge?.warnings ?? []), ...sellingStdNotices]) if (!warnings.includes(w)) warnings.push(w);

  // §95② 본문 괄호 — 「제104조 제7항 각 호에 따른 자산」의 장기보유특별공제 **배제**.
  //
  // ⚠️ 술어가 `surchargeApplicable`이 **아니다**. 2008 위기취득 배제(부칙 §9270호 §14①)는
  //    **세율만** 배제하고 `surchargeType`은 유지하므로 §104⑦ 각 호 해당 자산인 것은 변함이 없다
  //    → 장특 배제는 존속한다(서울행정법원 2024구단72950 국승 ·
  //    `types/multi-house-surcharge.types.ts:410-412`). 반면 한시 유예(§167의3①12의2)는
  //    각 호에서 빼주는 것이라 장특이 살아난다. 단건 정본도 같은 조합이다
  //    (`transfer-tax-helpers.ts:458-461` — `isSurcharge && !isSuspended`).
  //
  // ⚠️ 적용 범위는 **주택분 한정**이다. §104⑦의 대상이 「주택(이에 딸린 토지를 포함한다)」이므로
  //    상가건물·상가부수토지, 배율초과 비사업용 토지(§104①8호 자산)에는 미치지 않는다.
  /**
   * 🔴 **정밀 판정이 없으면 원시 플래그로 fallback한다** (2026-08-25).
   *
   * 종전에는 `multiHouseSurcharge === undefined`이면 중과가 **통째로 미적용**됐다. 그런데 그
   * 객체는 `houses[]`가 있어야만 조립된다(`route.ts` — 「`houses` 미전송이면 undefined」)
   * ⇒ 사용자가 **세대 보유 주택 목록을 채우지 않으면** 조정지역 다주택인데도 중과가 안 걸렸다.
   * 실측 505,484,136원 과소과세(세율 0.65 → 0.45 · 주택분 장특공제 0 → 445,655,171).
   *
   * 일반 주택(`housing`)·재개발APT는 같은 상황에서 fallback으로 중과가 걸린다 —
   * **겸용만 달랐다**(자산 종류가 세액을 가르는 좌우 불일치).
   *
   * 🔑 `propertyType`으로 **`"housing"`을 넘긴다.** §104⑦의 대상은 「주택」이고 겸용에서
   *    중과가 미치는 것은 **주택분**이다(아래 두 번째 ⚠️). `"mixed-use-house"`를 넘기면
   *    `SURCHARGE_FALLBACK_PROPERTY_TYPES`를 넓혀야 하는데, 그 집합은 일괄·직접호출 경로의
   *    `calculateTransferTax`도 함께 보므로 **이 결함과 무관한 곳까지 움직인다**.
   *
   * ⚠️ fallback은 **근사**다 — 주택 수 제외(영 §167의3① 각 호)·상속 5년 배제·혼인 합가 차감을
   *    반영하지 못한다. 그래서 정밀 판정이 있으면 leaf가 **그것을 우선**하고(재판정 없음),
   *    fallback으로 계산했을 때는 아래에서 경고를 남긴다.
   */
  //   fallback도 양도 주택 자신의 사실(건물 취득일 · 감면주택 선판정)은 본다 — 단건과 같은 술어 입력(리뷰 US-08 · US-38 · 12의2 보유 2년).
  // MHS2612-MS-20 — 겸용은 재개발 완공APT가 아니라 `redevelopment`·`carryoverHoldingStartDate`(fallback 전용 칸)를 싣지 않는다(미도달).
  const surchargeApplication = resolveSurchargeApplication(
    { ...mixedSurchargeFallbackFacts(asset), transferDate, surchargeExcludedByReduction: reductionExclusion?.excluded === true },
    multiHouseSurcharge,
    surchargeSpecialRules,
  );

  /**
   * 정밀 판정 없이 원시 플래그로 **실제 중과를 건** 경우 — 화면에 근사임을 알린다.
   *
   * ⚠️ 술어가 `isSurchargeCase`가 **아니다**. 한시 유예(영 §167의3①12의2) 중에는 `case`가
   *    true여도 세율·장특 어느 쪽도 움직이지 않는다 — 그때 「중과를 적용했습니다」를 띄우면
   *    **하지 않은 일을 했다고 말하는 것**이 된다(실측: 2026-05-09 양도에서 경고만 떴다).
   */
  const surchargeFromFallback =
    multiHouseSurcharge === undefined && surchargeApplication.isSurchargeApplied;
  // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10) — 정밀 판정은 `multiHouseSurcharge.warnings`가 같은 문장을 싣는다(여기서는 fallback만).
  if (multiHouseSurcharge === undefined && surchargeApplication.crisisOriginBar && surchargeApplication.isRateSurchargeApplied) {
    warnings.push(crisisOriginNotice(surchargeApplication.crisisOriginBar));
  }
  for (const n of [landBuildingCrisisSplitNotice(asset.landAcquisitionDate, asset.buildingAcquisitionDate, surchargeApplication)]) if (n) warnings.push(n); // SR1225-51 — 주택분 판정일은 건물 취득일(세액 불변)
  if (rentalResidence?.mergeCarved && surchargeApplication.isRateSurchargeApplied) {
    const source = asset.rentalResidenceInput!;
    warnings.push(
      mergeRentalCarveoutSurchargeNotice(source, multiHouseSurcharge?.effectiveHouseCount ?? source.householdHousingCount, meetsOneHouseRequirements),
    );
  }

  // §95② 본문 괄호 — 「제104조 제7항 각 호에 따른 자산」의 장기보유특별공제 **배제**.
  //
  // ⚠️ 술어가 `surchargeApplicable`이 **아니다**. 2008 위기취득 배제(부칙 §9270호 §14①)는
  //    **세율만** 배제하고 `surchargeType`은 유지하므로 §104⑦ 각 호 해당 자산인 것은 변함이 없다
  //    → 장특 배제는 존속한다(서울행정법원 2024구단72950 국승 ·
  //    `types/multi-house-surcharge.types.ts:410-412`). 반면 한시 유예(§167의3①12의2)는
  //    각 호에서 빼주는 것이라 장특이 살아난다. 단건 정본도 같은 조합이다
  //    (`transfer-tax-helpers.ts:458-461` — `isSurcharge && !isSuspended`).
  //    leaf의 `isSurchargeApplied`가 정확히 그 조합(`isSurchargeCase && !isSuspended`)이다.
  const surchargeLthdExcluded = surchargeApplication.isSurchargeApplied;
  // SR1225-136(사용자 결정 14) — 비과세에서 뗀 바꾼 부분은 15호 등의 「같은 항의 요건을 모두 충족하는 주택」이 아니다 → §154① 요건 미충족으로 다시 판정
  const usageChangeSurcharge = usageChangeCarve ? judgeMixedUsageChangeSurcharge(surchargeJudgeArgs, surchargeSpecialRules) : undefined;
  if (usageChangeSurcharge?.echo.lthdExcluded) for (const list of [warnings, usageChangeNotices]) rewriteChangedPartLthdExcluded(list); // D2-S1 후속

  if (surchargeFromFallback) {
    warnings.push(
      "다른 보유 주택 목록이 입력되지 않아 「세대 보유 주택 수」와 조정대상지역 여부만으로 다주택 중과를 적용했습니다. " +
        "주택 수 제외 특례(소득세법 시행령 §167의3① 각 호)·상속주택 5년 배제·혼인 합가 차감은 반영되지 않았습니다 — " +
        "정확한 판정을 원하시면 보유 주택 목록을 입력하세요.",
    );
  }

  // SR1225-60 — §77 혼합 보상이라 5호로 잇지 않은 채 중과가 남았다(단건과 같은 고지)
  if (reductionExclusion?.expropriation5ho === "mixed" && surchargeApplication.isSurchargeApplied) warnings.push(MIXED_EXPROPRIATION_SURCHARGED_NOTICE);

  steps.push(buildApportionmentStep(apportionment));
  if (bg) steps.unshift(buildMixedBurdenedGiftStep(bg));
  if (reductionExclusion?.excluded) {
    steps.push(buildMixedReductionSurchargeExclusionStep(reductionExclusion));
    warnings.push(mixedReductionSurchargeExclusionNotice(reductionExclusion));
  }

  // STEP 2.5: 취득가액 총액 안분 (법 §100²) — 실거래가(R1) 또는 감정/매매사례(R-B) 총액을
  // 취득시 기준시가 비율로 주택분/상가분에 안분(양도가액 안분의 취득시 미러). 개산공제 차이는 각 part에서.
  const acqApportionment =
    asset.useActualAcquisition || asset.useAppraisalSalesAcquisition
      ? apportionAcquisitionPrice(asset.acquisitionActualTotalPrice ?? 0, asset, acqDerived)
      : undefined;

  // STEP 3: 주택부분 환산취득가액 (§97 또는 §164⑦ PHD, 또는 실가 안분분)
  // PHD + 보유 중 용도변경 케이스에서 시점별 면적 분리를 위해 acqDerived도 전달
  let housingAcqResult = calcHousingEstimatedAcq(
    apportionment.housingTransferPrice,
    asset,
    derived,
    transferDate,
    acqDerived,
    acqApportionment?.housingAcqPrice,
    apportionment.commercialTransferPrice,
  );

  // STEP 4: 주택 양도차익 (토지/건물 분리)
  let housingGainSplit = calcHousingGainSplit(
    apportionment.housingTransferPrice,
    housingAcqResult,
    asset,
    derived,
    transferDate,
    acqDerived,
    undefined,
    housingSalePart,
  );
  // 새 안분 + 환산 — 주택분 환산취득가액은 파트별 환산의 합이다(Q-8). 총액 환산값을 그대로 두면 표시·단서 비교가 어긋난다.
  if (housingSalePart && isConversionAcq(asset)) {
    housingAcqResult = { ...housingAcqResult, estimatedAcq: housingGainSplit.landAcqPrice + housingGainSplit.buildingAcqPrice };
  }

  // STEP 5·6: 12억 초과 비과세 안분 + 주택부수토지 배율초과 분리
  // 🚨 Critical: isOneHouseExempt 인자 전달 — 다주택자(false) 시 12억 비과세 미적용·표1
  const splitExcessResult = calcExcessLandRatio(asset, derived, transferDate);

  /**
   * OH-17 — 「소득세법 시행령」 §154③ **본문**: 「법 제89조제1항제3호를 적용할 때 … 그 전부를 주택으로
   * 본다. 다만, 주택의 연면적이 주택 외의 부분의 연면적보다 적거나 같을 때에는 주택외의 부분은 주택으로
   * 보지 아니한다.」 ⇒ 주택 연면적이 **더 크면** 건물 전부가 주택이고, 고가 여부는 그 전부의 실지거래가액
   * (§156② — 공유지분이면 물건 전체, §156①)으로 본다. 12억 이하면 고가주택이 아니므로 §160① 괄호
   * (「주택 외의 부분은 주택으로 보지 않는다」 — **고가주택 한정**, 2022-01-01 시행)도 걸리지 않는다
   * ⇒ 1세대1주택 비과세가 **상가 부분까지** 미친다.
   *
   * 🔑 이 분기는 **비과세가 성립할 때만** 연다(`isOneHouseExempt`). §154③은 §89①3호(비과세) 적용 조문이라
   *    비과세 요건을 못 갖춘 세대의 과세 계산(세율·장특·중과)은 종전 분리 그대로다.
   * ✅ L-10 — 전체 12억 **초과**면 고가주택 **판정**은 이 전체 가액(§156②·법규과-3154)이고, 12억 초과분
   *    **산식**은 주택 부분(§160① 괄호·법규과-3156)이다 ⇒ `buildHousingPart`에 판정 가액만 따로 넘긴다.
   */
  const mainTextWholeHouse = asset.residentialFloorArea > asset.nonResidentialFloorArea;
  const wholeBuildingPrice = asset.totalPropertyTransferPrice ?? transferPrice;
  const wholeBuildingDeemedHouse =
    isOneHouseExempt &&
    !usageChangeCarve && // SR1225-136 — 바꾼 부분을 뗐으면 건물 전부를 주택으로 보지 않는다(1405 — 남은 상가도 과세)
    mainTextWholeHouse &&
    wholeBuildingPrice <= resolveHighValueHouseThreshold(transferDate);
  // 비과세 축(영 §154③ — OH-17은 건물 전체 한도)과 비사업용 축(「지방세법」 §106② — 1동 안분 · 1구 ≥ 50% 전체)을 가른다 — `resolveMixedNblBasis`(계획서 §12).
  const nblBasis = resolveMixedNblBasis(asset, wholeBuildingDeemedHouse, splitExcessResult);
  const { nblUnitWhole, oh17Dong, excessResult } = nblBasis;
  // 주택 부분 증축(계획서 §11) — 늘어난 한도 내 주택부수토지. 보유요건 판정은 위 비과세 판정, 면적은 본문 여부·배율이 정해진 여기서 잰다.
  const extensionLand =
    extensionLandHeldTooShort && asset.houseExtension
      ? (mixedUseExtensionAddedLandArea({
          ...asset,
          residentialLandArea: derived.residentialLandArea,
          residentialFootprintArea: derived.residentialFootprintArea,
          preExtensionResidentialFloorArea: asset.houseExtension.preExtensionResidentialFloorArea,
          preExtensionFootprintArea: asset.houseExtension.preExtensionFootprintArea,
          multiplier: excessResult.multiplier,
          wholeBuildingDeemedHouse,
        }) ?? undefined)
      : undefined;

  // STEP 7-prep: 상가부분 양도차익 (period-split에서도 housing 직전 commercial gain 필요)
  let commercialGainSplit = calcCommercialGainSplit(
    apportionment.commercialTransferPrice,
    asset,
    derived,
    transferDate,
    acqDerived,
    housingAcqResult,
    acqApportionment?.commercialAcqPrice,
    undefined,
    commercialSalePart,
  );

  const modeSplits = applyMixedAcqModeGainSplits({
    asset, bg, isPartAcqModel, apportionment, derived, transferDate, acqDerived, acqApportionment,
    housingAcqResult, housingGainSplit, commercialGainSplit, housingSalePart, commercialSalePart,
  });
  housingGainSplit = modeSplits.housingGainSplit;
  commercialGainSplit = modeSplits.commercialGainSplit;
  housingAcqResult = modeSplits.housingAcqResult;
  const { necessaryExpenseProviso, separateAcquisitionEcho, bgApplied } = modeSplits;

  // §154⑧3호 표2 '대상 판정'용 통산 거주 연수 — 미제공 시 실거주로 fallback(비상속·별도세대 = 실거주).
  // 결정 #38-9: 증여 전 동일세대 거주 개월을 더한다 — 비과세 거주요건(`transfer-tax-mixed-use-exemption.ts`)과 같은 leaf·같은 값이다.
  // 공제율의 거주분은 `asset.residencePeriodYears`(본인 거주) 그대로다(사전-2025-법규재산-0506).
  const table2ResidenceYears = Math.floor((mixedTable2BaseResidenceMonths(asset) + giftHouseholdPriorResidenceMonths(asset.giftHouseholdBasis)) / 12);

  // 주택부분 조립(12억 안분 · 장특 · 조특법 §97의3·§97의4 임대 특례)과 그 고지 — `transfer-tax-mixed-use-housing-assembly.ts`
  const { housingPart, rental97Detail, unsold982Detail, lthdSpecialNotices } = assembleMixedHousingPart({
    asset, transferDate, transferPrice, apportionment, housingAcqResult, housingGainSplit, excessResult, table2ResidenceYears,
    isOneHouseExempt, isUnregistered, surchargeLthdExcluded, laterLandExclusionCause, extensionLand,
    usageChangeCarve: usageChangeCarve && { ...usageChangeCarve, surchargeLthdExcluded: usageChangeSurcharge?.echo.lthdExcluded },
    highValueJudgmentBase: mainTextWholeHouse && !usageChangeCarve ? wholeBuildingPrice : undefined, // SR1225-136 — 뗐으면 양도 때 주택 부분 전체(추가 결정 5)
    isRentalResidence: rentalResidence?.deemed === true,
    warnings,
  });
  lthdSpecialNotices.unshift(...usageChangeNotices); // SR1225-136 — 함께 양도 카드도 보유 기산 · 바꾼 부분 고지를 받는다
  const usageChangeSurchargeNotice = usageChangeSurcharge && mixedUsageChangeSurchargeNotice(usageChangeSurcharge, { application: surchargeApplication, judgment: multiHouseSurcharge });
  if (usageChangeSurchargeNotice) for (const list of [warnings, lthdSpecialNotices]) list.push(usageChangeSurchargeNotice); // SR1225-136(결정 14) — 함께 양도 카드도 받는다
  // ⚠️ 상가분에는 `surchargeLthdExcluded`를 넘기지 않는다 — §104⑦의 대상은
  //    「주택(이에 딸린 토지 포함)」이라 상가건물·상가부수토지는 그 자산이 아니다.
  const splitCommercialPart = buildCommercialPart(commercialGainSplit, isUnregistered);
  // 상가 부수토지가 «건축물 부속토지»로 남는 경로(1동 · 주거 < 50% 1구 · 단서 · OH-17 1동) — 건축물 바닥면적 × §101② 배율 초과 비율(입력이 있을 때만 · 계획서 PR-A1·A3).
  const nblRate = resolveMixedNblRate(asset, transferDate); // NBL2611-C5 — 수용 의제·유예도 같은 자리에서(가산율 0 + deemedBusiness)
  const siteJudgement = resolveMixedCommercialSite(asset, derived.commercialLandArea, nblUnitWhole, wholeBuildingDeemedHouse, nblRate, oh17Dong);
  // OH-17 — §154③ 본문 + 전체 12억 이하 비과세: 상가 부분도 주택 → 소득금액 0, 배율 초과 토지분만 비사토로.
  //   1동이면 한도 초과 몫은 일반 과세이되, 그중 기준면적(§101)도 넘는 몫(두 비율 중 작은 쪽 · 계획서 Q-C ⓐ)만 비사업용이다.
  const oh17SiteRatio = oh17Dong ? siteJudgement.site?.nonBizRatio : undefined;
  const commercialAsHouse = wholeBuildingDeemedHouse
    ? exemptCommercialPartAsHouse(splitCommercialPart, excessResult.nonBizRatio, laterLandExclusionCause !== null, extensionLand, oh17Dong, oh17SiteRatio)
    : undefined;
  // §106②2호(1구) — 비과세가 아니므로 상가 건물·잔여 토지는 그대로 과세하고 상가 토지분의 배율 초과 몫만 비사업용 토지로 옮긴다(`exemptCommercialPartAsHouse`와 다르다).
  const unitCarve = nblUnitWhole ? carveCommercialLandForUnit(commercialGainSplit, excessResult.nonBizRatio, isUnregistered) : undefined;
  const siteCarve = !commercialAsHouse && siteJudgement.site && siteJudgement.site.nonBizRatio > 0
    ? carveCommercialLandForUnit(commercialGainSplit, siteJudgement.site.nonBizRatio, isUnregistered)
    : undefined;
  // OH-17 · 1동 — 판정 echo에 비과세 한도와의 겹침(실제로 옮긴 비율)을 싣는다. 결과 산식·함께 양도 카드가 이 비율을 그대로 쓴다.
  const siteEcho = siteJudgement.site
    ? oh17SiteRatio !== undefined
      ? { ...siteJudgement.site.echo, oh17Dong: { limitExcessRatio: excessResult.nonBizRatio, appliedRatio: Math.min(excessResult.nonBizRatio, oh17SiteRatio) } }
      : siteJudgement.site.echo
    : undefined;
  const oh17SiteMoved = oh17SiteRatio !== undefined && siteEcho?.oh17Dong !== undefined && siteEcho.oh17Dong.appliedRatio > 0;
  const commercialPart = commercialAsHouse?.part ?? unitCarve?.part ?? siteCarve?.part ?? splitCommercialPart;
  if (housingPart.extensionLandPart) {
    warnings.push(mixedUseExtensionLandNotice({ area: housingPart.extensionLandPart, housingGain: housingPart.extensionLandPart.gain, commercialGain: commercialAsHouse?.part.extensionLandGain }));
  }
  if (commercialAsHouse && oh17Dong) {
    warnings.push(...mixedOh17DongNotices(asset, nblBasis, siteJudgement.site !== undefined, laterLandExclusionCause));
  } else if (commercialAsHouse) {
    warnings.push(
      `주택 연면적(${asset.residentialFloorArea}㎡)이 주택 외 연면적(${asset.nonResidentialFloorArea}㎡)보다 커 ` +
        `건물 전부를 주택으로 봅니다(소득세법 시행령 §154③ 본문) — 전체 실지거래가액이 고가주택 기준 이하라 ` +
        mixedDeemedScopeNotice(laterLandExclusionCause),
    );
  }

  // NBL2611-V4-BX04·BX05 — 상가 부수토지의 비사업용 판정 한계 고지(세액 불변 · Q-8 (가)). OH-17이면 상가 부수토지를 주택 배율로 가른 사실, 아니면 기준면적 미판정.
  const landNotice = commercialAsHouse && !oh17Dong
    ? (excessResult.excessArea > 0 ? mixedWholeBuildingLandBasisNotice(excessResult.multiplier) : undefined)
    : nblUnitWhole
      ? mixedUnitGuWholeBuildingNotice(
          excessResult.multiplier, asset.residentialFloorArea, asset.nonResidentialFloorArea,
          surchargeApplication.isRateSurchargeApplied && surchargeApplication.effectiveSurchargeType !== "none",
        )
      : siteJudgement.site
        ? mixedCommercialSiteNotice(siteEcho ?? siteJudgement.site.echo)
        : (siteJudgement.notice ?? mixedCommercialLandUnjudgedNotice(derived.commercialLandArea));
  if (landNotice) warnings.push(landNotice);

  steps.push(buildHousingStep(housingPart, apportionment));
  steps.push(buildCommercialStep(commercialPart, apportionment));

  // STEP 8: 비사업용토지 부분 (배율초과 시)
  // NBL2611-V4-HS01 — 위기취득(2009.3.16.~2012.12.31. 토지 취득)이면 +10%p 가산 배제(부칙 제9270호 §14①) · V10-BX09 — 한도 비교 대상 echo.
  const nonBusinessLandPart = buildNonBusinessPart(
    housingPart,
    nblBasis.nblExcess,
    housingGainSplit.landHoldingYears,
    isUnregistered,
    {
      additionalTransferredGain: commercialAsHouse?.nonBusinessTransferredGain ?? unitCarve?.carvedGain ?? siteCarve?.carvedGain ?? 0,
      rate: nblRate,
      ...(siteCarve && siteJudgement.site
        ? { commercialSite: { ...siteJudgement.site.echo, carvedGain: siteCarve.carvedGain } }
        : oh17SiteMoved && siteEcho && commercialAsHouse
          ? { commercialSite: { ...siteEcho, carvedGain: commercialAsHouse.nonBusinessTransferredGain } }
          : {}),
      excessBasis: oh17Dong && nblBasis.nblExcess !== excessResult
        ? { landArea: derived.residentialLandArea, footprintArea: derived.residentialFootprintArea, wholeBuildingDeemedHouse: false, basis: "unit_dong_106_2" }
        : wholeBuildingDeemedHouse
        ? { landArea: asset.totalLandArea, footprintArea: asset.buildingFootprintArea, wholeBuildingDeemedHouse: true }
        : nblUnitWhole
          ? { landArea: asset.totalLandArea, footprintArea: asset.buildingFootprintArea, wholeBuildingDeemedHouse: false, basis: "unit_gu_106_2" }
          : { landArea: derived.residentialLandArea, footprintArea: derived.residentialFootprintArea, wholeBuildingDeemedHouse: false },
    },
  );
  if (nonBusinessLandPart) {
    steps.push(buildNonBusinessStep(nonBusinessLandPart, excessResult, derived));
    warnings.push(...mixedNblDeemNotices(asset, transferDate));
  }

  // STEP 9: 합산 세액
  // §104①2·3호 단기세율 판정용 파트 — 주택분(주택+부수토지, §104①2호 괄호) 1개(토지를 나중에 취득해 세율이 갈리면 토지·건물 2개) +
  // 상가 토지·건물 각 1개. 상가는 §94①1호상 토지·건물이 별개 자산이라 보유기간이 따로 간다.
  //
  // 주택분 기산은 건물 취득일이다. 부수토지는 토지·건물 중 **늦은 취득일**부터 센다 — 토지를 나중에 취득했으면 단기세율은 토지에만 걸린다(SR1225-23).
  const { landInherited, landRateYears, buildingRateYears } = mixedRateYears(asset, transferDate);
  const { surchargeAddon, localSurchargeAddon } = mixedSurchargeAddons(surchargeApplication, transferDate, asset.assumeLocalCrisisSurcharge === true);

  // P6(계획서 D-8) — 배율초과 비사업용 토지도 §104⑤2호 파트로 들어가므로 종전의
  // 「중과 세율 가산 미적용」 경고는 더 이상 사실이 아니다. 삭제했다.
  // NH-33 · US-13 — 조특법 §99·§99의3·§98의3~§98의8 주택분 양도소득금액 차감(Q-14 (a)) — 라우터가 주택분 소득을 기초로 차감액을 정한다. 적용·불가 사유 모두 step으로 싣는다.
  const incomeDeduction = resolveMixedIncomeDeduction({
    asset, transferDate, transferPrice, apportionment, housingIncome: housingPart.incomeAmount, isUnregistered, isOneHouseExempt,
    excessLandIncome: mixedHousingExcessLandIncome(nonBusinessLandPart, housingPart),
  });
  // §98의3·5·6·7·8 — 배율 초과 부수토지도 차감 대상에 넣은 사실과 확인 필요(함께 양도 카드도 같은 배열로 받는다)
  const excessLandNotice = incomeDeduction?.excessLandIncome && incomeDeduction.reducible > 0 ? excessLandIncludedNotice(incomeDeduction.appliedId!) : undefined;
  if (excessLandNotice) {
    warnings.push(excessLandNotice);
    lthdSpecialNotices.push(excessLandNotice);
  }
  lthdSpecialNotices.push(...laterLandNotices); // 나중 취득 부수토지 판정 고지 — 같은 배열(`warnings`에는 판정 함수가 이미 실었다)
  const landPriorNotice = mixedLandPriorNotice(incomeDeduction, asset); // US-13 · Q-7 (b) — 세액 불변
  if (landPriorNotice) warnings.push(landPriorNotice);
  const rateSpecialId = mixedRateSpecialIdOf(incomeDeduction);
  const rateSpecialNotice = mixedRateSpecialNotice(rateSpecialId, Math.min(landRateYears(housingGainSplit.landHoldingYears), buildingRateYears(housingGainSplit.buildingHoldingYears)));
  if (rateSpecialNotice && housingPart.incomeAmount > 0) warnings.push(rateSpecialNotice);
  const rateParts = buildMixedRateParts({
    housingPart, housingGainSplit, commercialGainSplit, commercialPart, nonBusinessLandPart,
    landRateYears, buildingRateYears, surchargeAddon, localSurchargeAddon, brackets, isUnregistered,
    usageChangeSurcharge: usageChangeSurcharge?.ratePart, // SR1225-136(결정 14)
    housingBasicRateOnly: unsold982Detail?.isEligible === true || rateSpecialId !== undefined, // 조특법 §98의2①2호 · §98의3④2호 · §98의5③2호 · §98의6③2호
    // 신고서 ③ — 중과 호는 주택 수 판정이 정한다(가산율은 시기마다 2주택·3주택 값이 달라 호를 못 가른다)
    ...(surchargeAddon !== undefined && surchargeApplication.effectiveSurchargeType !== "none" ? { surchargeClause: surchargeClause(surchargeApplication.effectiveSurchargeType) as SurchargeRateClause, surchargeRelief: surchargeApplication.reliefHouse === "yes" } : {}),
  });
  const housingRatePartsSplit = rateParts?.some((p) => p.kind === "housing_land") === true;
  if (housingRatePartsSplit) {
    warnings.push(MIXED_LATER_LAND_RATE_NOTICE);
    lthdSpecialNotices.push(MIXED_LATER_LAND_RATE_NOTICE); // 함께 양도 카드가 같은 배열로 받는다
  }
  // §103① — 연 한도에서 같은 해 다른 양도에 쓴 공제를 뺀 나머지만 공제한다(단건 `calcBasicDeduction`과 같은 규칙).
  const priorBasicDeduction = asset.annualBasicDeductionUsed ?? 0;
  const longResidence = judgeMixedLongResidence({
    longResidence: asset.longResidence, transferDate, wholePrice: asset.totalPropertyTransferPrice ?? transferPrice,
    housingPrice: apportionment.wholeHousingTransferPrice ?? apportionment.housingTransferPrice, isUnregistered, housingPart,
    isOneHouse: exemptBasis !== undefined, ownershipRatio: asset.ownershipRatio, isBurdenedGift: asset.burdenedGift !== undefined,
  });
  const total = buildTotalTax(
    housingPart.incomeAmount,
    commercialPart.incomeAmount,
    nonBusinessLandPart?.incomeAmount ?? 0,
    brackets,
    Math.max(0, basicDeductionRules.annualLimit - priorBasicDeduction),
    rateParts,
    isUnregistered,
    /**
     * 산출세액 이후 — 조특법 감면 · 농특세 · 가산세 (F17-B).
     * 종전에는 이 축이 통째로 없어 폼에서 §77을 골라도 세액이 안 움직였다(실측 Δ 0).
     */
    {
      reductions: asset.reductions,
      selfFarmingRules,
      transferDate,
      acquisitionDate: asset.landAcquisitionDate,
      // 조특법 §77⑨·§77의3③ — 상속받은 토지는 피상속인 취득일로 「취득 시기」 요건을 판정한다.
      // 수유자(상속인 아닌 유증·사인증여)는 소급하지 않는다 — 단건 `reductionAcquisitionDatesOf`와 같은 선(계획서 `sp69-77-non-heir-bequest.plan.md`).
      expropriationAcquisitionDate:
        landInherited && asset.nonHeirBequest !== true ? asset.decedentAcquisitionDate : undefined,
      nonHeirBequest: asset.nonHeirBequest,
      transferCause: asset.transferCause, // §77의2① 「시행자에게 양도」 요건의 대체값 (NBL2611-C11)
      // CB-05 — §97의2①2호·§97의5①1호처럼 **계약일이 기준**인 조문의 시한 판정용.
      assetContractDate: asset.assetContractDate,
      priorReductionUsage: asset.priorReductionUsage,
      filingPenaltyDetails: asset.filingPenaltyDetails,
      delayedPaymentDetails: asset.delayedPaymentDetails,
      isSelfCultivatedExpropriatedLand: asset.isSelfCultivatedExpropriatedLand,
      warnings,
    },
    incomeDeduction,
    nblRate.additionalRate,
    longResidence?.applied ? { used: priorBasicDeduction, excludedLandIncome: mixedExcludedLandIncome(housingPart) } : undefined,
  );
  if (priorBasicDeduction > 0 && !isUnregistered) total.basicDeductionPriorUsed = priorBasicDeduction;
  // 조특법 §97의3·§97의4·§98의2 — 감면세액이 아니라 주택분 장특에 이미 반영했다. 상세만 감면 카드·신고서 코드가 읽는 자리에 싣는다.
  if (rental97Detail || unsold982Detail) total.reductionDetails = { ...total.reductionDetails, ...(rental97Detail ? { rental97LthdDetail: rental97Detail } : {}), ...(unsold982Detail ? { unsold982Detail } : {}) };
  // 차감 step — 적용이든 적용 불가든 사유를 남긴다(주택분 차감 후 소득은 통산 안분 반영값).
  if (incomeDeduction?.stepLabel) {
    steps.push(
      buildMixedIncomeDeductionStep(
        incomeDeduction,
        housingPart.incomeAmount,
        total.incomeDeduction?.reducibleIncome ?? 0,
      ),
    );
  }
  steps.push(buildTotalStep(total));
  if (bg && bgApplied) {
    warnings.push(...bgApplied.notices, ...[mixedBurdenedGiftSurchargeNotice(bg, surchargeApplication, transferDate, multiHouseSurcharge?.surchargeSuspensionBasis)].filter((n): n is string => !!n));
  }

  // 계산 경로 메타 (학습·검증용) — 표2 사유 표시는 게이트에 쓴 통산 값(table2ResidenceYears)을 그대로 주입
  // (재계산 시 게이트와 drift 위험 — feedback_engine_result_display_drift).
  const calculationRoute = buildCalculationRoute(
    asset,
    housingPart,
    excessResult,
    commercialPart,
    table2ResidenceYears,
    isOneHouseExempt,
  );

  // 보유 중 일부 용도변경 메타 (결과 카드 표시용)
  const partialUsageChange = buildPartialUsageChangeMeta(asset, housingAcqResult.phdScopeBranch);

  // 수정신고(경정)·경정청구 — 끝단 append (국세기본법 §45·§45의2).
  // 기준값은 total.transferTax(본세) — 단건 finalize의 determinedTax와 동일 축(지방소득세 제외).
  // amendment 없으면 undefined → 무영향(additive). finalize STEP 12.5 · redevelopment Step H.5와 동일 패턴.
  // ⚠️ buildRejectionResult 경로에는 부착하지 않는다 — 계산 불가 상태이지 '세액 0'이라는 유효한 결과가 아니다
  //    (determinedTax=0으로 부착 시 refundTax = 당초 전액 오표시).
  const amendmentDetail = amendment
    ? computeAmendment(amendment, total.transferTax, total.ruralSurtax, total.localBasisDelta, mayHaveFiledWithRelief([{ transferDate, propertyType: "mixed-use-house" }]))
    : undefined;
  if (amendmentDetail?.latePaymentNotice) warnings.push(amendmentDetail.latePaymentNotice);
  return {
    splitMode: "post-2022",
    lumpDeductionRate: estimatedDeductionRate(isUnregistered),
    ...(necessaryExpenseProviso ? { necessaryExpenseProviso } : {}),
    apportionment,
    ...(acqApportionment
      ? { acquisitionApportionment: { totalAcqPrice: asset.acquisitionActualTotalPrice ?? 0, housingStd: acqApportionment.housingStd, commercialStd: acqApportionment.commercialStd } }
      : {}),
    // 비과세 근거 echo — 결과 「근거:」 줄(`mixed-use-exempt-basis-row.plan.md`). 세액 불변.
    housingPart: { ...housingPart, ...(exemptBasis ? { exemptBasis } : {}), ...(article89ExceptionApplied ? { article89ExceptionApplied } : {}) },
    // 함께 양도 파트 카드는 서브엔진 `warnings`를 버린다 — ⑳·0061 고지를 판정 뒤 문형 그대로 넘긴다(D-72).
    ...(rentalResidence ? { rentalResidenceNotices: [...rentalResidence.notices, ...(mergeRentalNotice ? [mergeRentalNotice] : [])] } : {}),
    ...(lthdSpecialNotices.length > 0 ? { lthdSpecialNotices } : {}),
    ...(housingRatePartsSplit ? { housingRatePartsSplit } : {}),
    commercialPart,
    nonBusinessLandPart,
    total,
    ...(longResidence ? { longResidenceDeduction: mixedLongResidenceOutcome(longResidence, total, priorBasicDeduction) } : {}),
    steps,
    calculationRoute,
    warnings,
    // §104⑦ 판정 echo — 세율·장특 배제와 결과 카드 표시가 **같은 값**을 보게 한다.
    multiHouseSurcharge,
    ...(sellingStdPrice !== undefined ? { surchargeSellingStd: { price: sellingStdPrice, notices: sellingStdNotices } } : {}), // SR1225-22
    // §89①3호 주택수 제외 echo (D4-02) — 근거 카드가 조문을 표시할 수 있게 한다.
    new994Detail: mixedNew994Detail,
    unsold989Detail: mixedUnsold989Detail,
    houseCountExclusionDetails: mixedHouseCountExclusionDetails,
    specialHouseExclusionDetail: mixedSpecialHouseExclusionDetail,
    /**
     * §95② 배제 echo — 카드가 `multiHouseSurcharge`로 **재도출하던 것**을 대체한다.
     * fallback 경로에는 그 객체가 없어 카드가 배제를 못 알아봤다(실측: 「표1, 0.0%」로 표시).
     */
    ...(surchargeLthdExcluded
      ? {
          surchargeLthdExclusion: {
            houseCount:
              multiHouseSurcharge?.effectiveHouseCount ??
              asset.surchargeFallback?.householdHousingCount ??
              0,
            fromFallback: surchargeFromFallback,
          },
        }
      : {}),
    ...(usageChangeSurcharge ? { usageChangeSurcharge: usageChangeSurcharge.echo } : {}), // SR1225-136(결정 14)
    partialUsageChange,
    amendmentDetail,
    ...(separateAcquisitionEcho ? { separateAcquisition: separateAcquisitionEcho } : {}),
    ...(saleSplit.echo ? { saleSplit: saleSplit.echo } : {}),
    ...(saleSplit.fallback ? { saleSplitFallback: saleSplit.fallback } : {}),
    ...(hasMixedBuildingExtras(asset)
      ? {
          buildingExtras: {
            commercialBuildingDepreciation: asset.commercialBuildingDepreciation ?? 0,
            buildingDirectTransferExpense: asset.buildingDirectTransferExpense ?? 0,
          },
        }
      : {}),
    ...(bgApplied ? { burdenedGift: bgApplied.breakdown } : {}),
    // 상속 취득 게이트 echo (소령 §163⑨) — UI 재판정 방지용 단일 소스.
    acquisitionByInheritance: asset.acquisitionByInheritance,
    // §164⑨1호 공익수용 특례 산출근거 (계획 P7/D8) — 주택분(라목 총액)·상가분(가목 토지). 적용 시만.
    expropriationDetail:
      housingAcqResult.expropriationDetail || commercialGainSplit.expropriationDetail
        ? {
            housing: housingAcqResult.expropriationDetail,
            commercialLand: commercialGainSplit.expropriationDetail,
          }
        : undefined,
  };
}

// ── 800줄 정책 분리(2026-08-07 W-8) — 표시용 빌더는 별도 파일 ──
import {
  buildCalculationRoute,
  collectWarnings,
  buildRejectionResult,
  buildApportionmentStep,
  buildHousingStep,
  buildCommercialStep,
  buildNonBusinessStep,
  buildTotalStep,
  buildPartialUsageChangeMeta,
} from "./transfer-tax-mixed-use-steps";
