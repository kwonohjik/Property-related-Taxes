/**
 * 겸용주택 — 법 §104⑦ 다주택 중과 판정(정밀 판정) 조립 (800줄 정책 분리 · NH-09).
 *
 * `transfer-tax-mixed-use.ts`의 해당 블록을 **로직 무변경으로 옮겼다**. 단건 `runMultiHouseSurchargeStep`과 같은 leaf를 쓰고,
 * NH-09로 감면주택(§99·§99의3 등) 중과 배제 선판정(`transfer-tax-mixed-use-reduction-surcharge.ts`)이 여기서 얹힌다.
 */
import { determineMultiHouseSurcharge } from "./multi-house-surcharge";
import { linkTaxIncentiveHouse5ho, withTaxIncentiveHouseNotices } from "./surcharge-tax-incentive-house-link";
import { surchargeHousehold } from "./surcharge-tax-incentive-house-link";
import { withSurchargeExclusionRegime } from "./transfer-reductions";
import { qualifiesOldClause8TemporaryTwoHouse } from "./data/surcharge-old-clauses-era";
import { meetsPublicInstitutionRelocationRegion, relocationContextOf } from "./transfer-tax-temporary-two-house-timing";
import { withRentalResidenceSurchargeHouses, type resolveMixedUseRentalResidence } from "./transfer-tax-mixed-use-rental-residence";
import {
  resolveMixedReductionSurchargeExclusion,
  withReductionExcludedSellingHouse,
} from "./transfer-tax-mixed-use-reduction-surcharge";
import { stripAcquisitionCauseGatedReductions } from "./transfer-reductions/unsold-98-acquisition-cause";
import { selfDeclaredReductionHouseNotices } from "./surcharge-self-declared-reduction-notice";
import { isFallbackSurchargeCandidate } from "./transfer-tax-surcharge-predicate";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { judgeMixedUseOneHouseExemption } from "./transfer-tax-mixed-use-exemption";
import { resolveLowPriceLocalHouse } from "./multi-house-surcharge-count";
import { LOW_PRICE_SMALL_HOUSE_CAP } from "./multi-house-surcharge-exclusion";
import {
  mixedSellingStdBasisNote,
  mixedSellingStdPrice,
  mixedSellingStdWholeExceedsNotice,
  withMixedSellingStdPrice,
} from "./mixed-use-surcharge-std-price";
import type { ExcludedHouse } from "./types/multi-house-surcharge.types";
import type { MixedUseApportionment, MixedUseAssetInput, MixedUseDerivedAreas } from "./types/transfer-mixed-use.types";

type Exemption = ReturnType<typeof judgeMixedUseOneHouseExemption>;

export interface MixedSurchargeJudgeArgs {
  asset: MixedUseAssetInput;
  transferDate: Date;
  transferPrice: number;
  apportionment: MixedUseApportionment;
  /** 상가부수토지 면적 — 양도 주택 기준시가(영 §167의10①9호·§167의3①1호)의 건물 전체 합산에 쓴다(`mixed-use-surcharge-std-price.ts`). */
  derived: Pick<MixedUseDerivedAreas, "commercialLandArea">;
  rentalResidence: ReturnType<typeof resolveMixedUseRentalResidence>;
  rates: Pick<ParsedRates, "houseCountExclusionRules" | "regulatedAreaHistory" | "surchargeSpecialRules">;
  /** §89①3호 판정이 만든 §155 의제 값 — 단건이 `transfer-tax.ts`에서 넘기는 값과 같은 함수의 결과다. */
  exemption: Pick<
    Exemption,
    | "isOneHouseExempt" // SR1225-03 — 감면 고가주택 판정 가액
    | "meetsOneHouseRequirements"
    | "surchargeDeemedOneHouseBy155"
    | "surchargeDeemedOneHouseSource"
    | "surchargeDeemedRestsOnInheritedExclusion"
    | "surchargeMergeRestsOnInheritedExclusion"
    | "surchargeDeemedRestsOnInventoryExclusion" // SR1225-45
    | "surchargeUnavoidableOutsideCapitalSlot"
    | "rightDeemingCitedByOldClause1"
  >;
}

/**
 * 명부 없는 fallback의 양도 주택 사실 — 단건 술어(`resolveSurchargeApplication`)에 넘기는 값이다.
 * 중과가 미치는 것은 주택분이라 `propertyType`은 `"housing"`이다(`transfer-tax-mixed-use.ts` fallback 헤더).
 * 취득일은 **건물 취득일** — ④가 명부 양도 행에 싣는 값(`transfer-tax-api-mixed-use.ts`)과 같아, 위기취득(부칙 제9270호 §14①)·
 * 12의2 보유 2년(§95④)을 명부 경로와 같은 날로 본다(계획서 `surcharge-oos-remaining.plan.md` A).
 */
export function mixedSurchargeFallbackFacts(asset: MixedUseAssetInput) {
  return {
    propertyType: "housing" as const,
    isRegulatedArea: asset.surchargeFallback?.isRegulatedArea ?? asset.multiHouse?.isRegulatedArea ?? false,
    householdHousingCount: asset.surchargeFallback?.householdHousingCount ?? 0,
    acquisitionDate: asset.buildingAcquisitionDate,
    // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10) — 단건 fallback과 같은 술어 입력. 동일세대 상속은 `sameHouseholdInheritance`(상속 · 동일세대 · 개시일 확인 시에만 싣는다)가 같은 사실이다.
    acquisitionCause: asset.acquisitionCause,
    decedentSameHouseholdBeforeInheritance: asset.sameHouseholdInheritance ? true : undefined,
    giftHouseholdBasis: asset.giftHouseholdBasis,
    giftDonorHouseholdAtGift: asset.giftDonorHouseholdAtGift,
    surchargeReliefHouse: asset.surchargeReliefHouse,
    filedFrom2027: asset.filedFrom2027,
  };
}

/** 지방 저가주택(영 §167의3①1호)으로 주택 수에서 뺀 사유 */
const LOW_PRICE_LOCAL_REASONS: ReadonlySet<ExcludedHouse["reason"]> = new Set(["low_price_local_300", "low_price_non_capital"] as const);

export function judgeMixedUseMultiHouseSurcharge(args: MixedSurchargeJudgeArgs) {
  const { asset, transferDate, transferPrice, apportionment, derived, rentalResidence, rates, exemption } = args;
  const { houseCountExclusionRules, regulatedAreaHistory, surchargeSpecialRules } = rates;
  const {
    isOneHouseExempt,
    meetsOneHouseRequirements,
    surchargeDeemedOneHouseBy155,
    surchargeDeemedOneHouseSource,
    surchargeDeemedRestsOnInheritedExclusion,
    surchargeMergeRestsOnInheritedExclusion,
    surchargeDeemedRestsOnInventoryExclusion,
    surchargeUnavoidableOutsideCapitalSlot,
    rightDeemingCitedByOldClause1,
  } = exemption;

  // ── 법 §104⑦ 다주택 중과 판정 ────────────────────────────────────────────────
  // 주택 수 산정·배제 주택·혼인합가 차감·한시 유예는 전부 정본
  // `determineMultiHouseSurcharge`가 갖고 있다. 겸용은 그 결과만 받아 쓴다.
  //
  // ⚠️ `houseCountExclusionRules`가 없으면(DB 키 부재) 판정을 **건너뛴다** — 단건 엔진
  //    (`transfer-tax.ts:184`)과 동일한 가드다. 예외를 던지지 않으므로 테스트에서
  //    `makeMockRates()`를 쓰면 중과가 조용히 스킵된다(계획서 R-9).
  const rosterHouse = withRentalResidenceSurchargeHouses(asset, rentalResidence);
  // 양도 주택 행의 «양도 당시 기준시가» — 겸용 화면에는 이 칸이 없어 종전엔 0(= 미입력)이 실렸다. 집행기준 104-167의10-6 · 소령 §154③:
  // 주택 연면적 > 주택 외 → 건물 전체, 그 밖 → 주택분(`mixed-use-surcharge-std-price.ts`). 값이 없으면(undefined) 종전 값 그대로 둔다.
  const sellingStd = mixedSellingStdPrice(asset, derived);
  const multiHouse =
    rosterHouse && sellingStd
      ? { ...rosterHouse, houses: withMixedSellingStdPrice(rosterHouse.houses, rosterHouse.sellingHouseId, sellingStd.price) }
      : rosterHouse;
  // ⑥ 주택 수 제외의 확인된 영 §167의3①5호 조문 → 10호 「일반주택」 판정의 5호 주택 — 단건(`runMultiHouseSurchargeStep`)과 같은 leaf
  const judgeMixedSurcharge = (houses: NonNullable<typeof multiHouse>["houses"]) =>
    determineMultiHouseSurcharge(
      {
        ...multiHouse!,
        houses,
        transferDate,
        // §155⑤ 1세대1주택 의제 중과배제(배제2) 게이트 — 위에서 만든 §154① 통합 판정을
        // 그대로 넘긴다. 단건이 `transfer-tax.ts:202`에서 넘기는 값과 **같은 함수의 결과**다.
        sellingHouseMeetsOneHouseRequirements: meetsOneHouseRequirements,
        // §167의10①15호 ① 요소 — §155① 의제 성립. 단건과 **같은 정본 함수**를 쓴다
        // (기한 규칙 재구현 금지 — 계획서 F-2). `temporaryTwoHouse` 미주입 시 undefined.
        // E-14d — §155②③(상속주택 + 일반주택) 경로(`inherited_general_house`)도 담는다.
        deemedOneHouseBy155: surchargeDeemedOneHouseBy155,
        deemedOneHouseSource: surchargeDeemedOneHouseSource,
        deemedRestsOnInheritedExclusion: surchargeDeemedRestsOnInheritedExclusion,
        mergeRestsOnInheritedExclusion: surchargeMergeRestsOnInheritedExclusion,
        deemedRestsOnInventoryExclusion: surchargeDeemedRestsOnInventoryExclusion, // SR1225-45
        unavoidableOutsideCapitalHouse:
          surchargeUnavoidableOutsideCapitalSlot ?? multiHouse!.unavoidableOutsideCapitalHouse,
        // E-7 — §156의2·§156의3 의제의 구 §167의11①1호 인용 범위(단건 `runMultiHouseSurchargeStep`과 같은 값).
        rightDeemingCitedByOldClause1,
        // E-14e — 구 §167의10①8호(2023.2.28. 전 양도분). 단건과 같은 leaf · 실제 소유 주택 수(조심2021중1803).
        oldClause8TemporaryTwoHouse: qualifiesOldClause8TemporaryTwoHouse({
          isOneHousehold: multiHouse!.isOneHousehold,
          householdHousingCount: asset.householdHousingCountForExclusion,
          transferDate,
          temporaryTwoHouse: asset.temporaryTwoHouse,
          // §155⑯ 세대 5년 — 재산세제과-129. 단건(`transfer-tax-judgment-steps.ts`)과 같은 지역 술어.
          publicInstitutionRelocationMet:
            asset.temporaryTwoHouse !== undefined &&
            meetsPublicInstitutionRelocationRegion(asset.temporaryTwoHouse, relocationContextOf({ ...asset, transferDate })),
        }),
      },
      houseCountExclusionRules!,
      regulatedAreaHistory ?? null,
      surchargeSpecialRules,
      multiHouse!.isRegulatedArea,
    );
  // NH-09 — 단건 STEP 0.45와 같은 leaf·인자로 감면주택(§99·§99의3 등) 중과 배제를 선판정해 양도 주택 행에 얹는다(소령 §167의3①5호·§167의10①2호).
  //   명부가 없어도 fallback이 중과를 걸 수 있으면 같은 선판정을 돌린다 — 단건 STEP 0.45(`transfer-tax-precalc.ts` `isFallbackSurchargeCandidate`)와 같은 게이트.
  const reductionExclusion =
    (multiHouse && houseCountExclusionRules) || (!multiHouse && isFallbackSurchargeCandidate(mixedSurchargeFallbackFacts(asset)))
      ? resolveMixedReductionSurchargeExclusion(asset, transferDate, transferPrice, apportionment, isOneHouseExempt)
      : undefined;
  const mixedHouses = multiHouse
    ? withReductionExcludedSellingHouse(
        linkTaxIncentiveHouse5ho(multiHouse.houses, asset.specialHouseExclusions, transferDate, multiHouse.sellingHouseId),
        multiHouse.sellingHouseId,
        reductionExclusion ?? { excluded: false },
      )
    : undefined;
  const judgedSurcharge =
    multiHouse && mixedHouses && houseCountExclusionRules
      ? withTaxIncentiveHouseNotices(
          judgeMixedSurcharge(mixedHouses),
          mixedHouses,
          asset.specialHouseExclusions,
          transferDate,
          multiHouse.sellingHouseId,
          judgeMixedSurcharge,
        )
      : undefined;
  // 기준시가 판정 범위 고지 — 호출부가 결과 `warnings`에 합치도록 `sellingStdNotices`로 넘긴다(함께 양도 카드는 하위 엔진의 판정 카드를 그리지 않는다). 소형주택·지방 저가로 배제했으면 어느 범위로 봤는지, 주택분만 보면 배제되나
  // 전체는 초과한 사례(집행기준)는 그 사실을 알린다. 판정 echo 자체(`exclusionReasons`·`warnings`)에도 같은 근거를 남긴다.
  const isStdPriceReason = (type: string) => type === "low_price_two_house" || type === "low_price_local_house";
  // 9호(1억원)는 2주택 전용이고, 1호(지방 3억원)는 주택 수와 관계없다(SR1225-73). 1호의 지역·상한은 판정 함수를 주택분 값으로 불러 그대로 쓴다.
  const sellingRow = multiHouse?.houses.find((h) => h.id === multiHouse.sellingHouseId);
  const localByHousingOnly =
    sellingStd && sellingRow && houseCountExclusionRules
      ? resolveLowPriceLocalHouse({ ...sellingRow, transferOfficialPrice: sellingStd.housingOnly }, houseCountExclusionRules)
      : null;
  const wholeExceeds =
    judgedSurcharge && sellingStd && judgedSurcharge.surchargeApplicable
      ? [
          judgedSurcharge.effectiveHouseCount === 2 ? mixedSellingStdWholeExceedsNotice(sellingStd, LOW_PRICE_SMALL_HOUSE_CAP, "small") : undefined,
          localByHousingOnly ? mixedSellingStdWholeExceedsNotice(sellingStd, localByHousingOnly.threshold, "local") : undefined,
        ].filter((w): w is string => w !== undefined)
      : [];
  // US-19 · SR1225-142 · SR1225-128 — 5호 자기 선언 고지(단건 `runMultiHouseSurchargeStep`과 같은 leaf · 감면 표지를 얹기 전 명부로 본다)
  const declaredNotices =
    judgedSurcharge && multiHouse
      ? selfDeclaredReductionHouseNotices(
          multiHouse.houses,
          multiHouse.sellingHouseId,
          transferDate,
          stripAcquisitionCauseGatedReductions(asset.reductions, asset.acquisitionCause, asset.inheritedPresaleCompletedByHeir).reductions,
          reductionExclusion ?? { excluded: false },
          judgedSurcharge,
        )
      : [];
  const withStdBasis =
    judgedSurcharge && sellingStd
      ? {
          ...judgedSurcharge,
          exclusionReasons: judgedSurcharge.exclusionReasons.map((x) =>
            isStdPriceReason(x.type) ? { ...x, detail: `${x.detail} · ${mixedSellingStdBasisNote(sellingStd, x.type === "low_price_local_house" ? "local" : "small")}` } : x,
          ),
          warnings: wholeExceeds.length > 0 ? [...judgedSurcharge.warnings, ...wholeExceeds] : judgedSurcharge.warnings,
        }
      : judgedSurcharge;
  const multiHouseSurcharge =
    withStdBasis && declaredNotices.length > 0 ? { ...withStdBasis, warnings: [...withStdBasis.warnings, ...declaredNotices] } : withStdBasis;
  const sellingStdNotices = [
    ...(multiHouseSurcharge?.exclusionReasons ?? []).filter((x) => sellingStd && isStdPriceReason(x.type)).map((x) => `다주택 중과 배제 — ${x.detail}`),
    // SR1225-73 — 1호로 양도 주택이 주택 수에서 빠져 1채가 되면 배제 사유(`exclusionReasons`)가 없다. 그때도 어느 범위로 봤는지 알린다.
    ...(sellingStd?.wholeBuilding && multiHouseSurcharge?.isRegulatedAtTransfer && !multiHouseSurcharge.exclusionReasons.some((x) => isStdPriceReason(x.type))
      ? multiHouseSurcharge.excludedHouses
          .filter((x) => x.houseId === multiHouse?.sellingHouseId && LOW_PRICE_LOCAL_REASONS.has(x.reason))
          .map((x) => `양도 주택을 중과 판정 주택 수에서 뺐습니다 — ${x.detail} · ${mixedSellingStdBasisNote(sellingStd, "local")}`)
      : []),
    ...wholeExceeds,
  ];
  // 배제 근거를 세대 구성(산입 조합원입주권·분양권 유무)에 맞춘다 — 단건 `runMultiHouseSurchargeStep`과 같은 leaf (NH-82)
  return {
    multiHouseSurcharge,
    sellingStdNotices,
    /** SR1225-22 — 명부 양도 행에 쓴 «양도 당시 기준시가». 명부가 없거나 값이 없으면 undefined */
    sellingStdPrice: multiHouse && sellingStd ? sellingStd.price : undefined,
    reductionExclusion:
      reductionExclusion && multiHouse && houseCountExclusionRules
        ? withSurchargeExclusionRegime(
            reductionExclusion,
            surchargeHousehold(multiHouse.presaleRights ?? [], houseCountExclusionRules, multiHouseSurcharge),
          )
        : reductionExclusion,
  };
}
