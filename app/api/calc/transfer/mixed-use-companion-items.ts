/**
 * ⑭ 컴패니언 겸용 자산 1건 → 파트 item — `mixed-use-part-cards.ts`에서 옮겼다(800줄 정책 · 착지 700줄 이하). 조립(`buildMixedUseAssetInput`)과
 * 확장 진입을 한곳에 둔다. 파트 카드 펼치기 자체는 `buildMixedUsePartCards`가 한다.
 */
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseBurdenedGiftBreakdown } from "@/lib/tax-engine/types/mixed-use-burdened-gift.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { pickArticle89Clause2Facts } from "@/lib/tax-engine/transfer-tax-89-2-consequences";
import { buildMixedUseAssetInput } from "./mixed-use-asset-input";
import { sameHouseholdInheritanceOf } from "./mixed-use-asset-input";
import type { MixedUseZodPayload } from "./mixed-use-asset-input";
import type { MixedHouseholdFacts, MixedUseCompanionContext } from "./bundled-companion-types";
import { buildMixedUsePartCards } from "./mixed-use-part-cards";

/**
 * ⑭ 겸용 서브엔진 컨텍스트 — 함께 양도 묶음(주 자산·컴패니언)과 연간 합산이 **같은 함수**로 만든다.
 *
 * 폼-전역 값이라 자산마다 달라질 수 없다. 두 곳에서 따로 조립하면 한쪽만 필드를 빠뜨리는 순간 「같은 물건이 자리에 따라 다른 값」이 된다.
 * `globals` 타입은 `MixedUseAssetInputSources`에서 **파생**한다 — leaf에 폼-전역 필드가 늘면 여기서 컴파일이 실패한다.
 * ⚠️ 날짜를 갖는 값은 전부 `engineInput` 변환본이다(Zod 출력은 string) — 원본에서 읽는 것은 `raw` 세 키뿐이다.
 */
export function mixedUseContextOf(
  engineInput: TransferTaxInput,
  raw: { isSelfCultivatedExpropriatedLand?: MixedUseCompanionContext["globals"]["isSelfCultivatedExpropriatedLand"]; houses?: MixedUseCompanionContext["globals"]["rawHouses"]; sellingHouseId?: string },
  rates: TaxRatesMap,
): MixedUseCompanionContext {
  return {
    rates,
    globals: {
      oneHouseExemptionProviso: engineInput.oneHouseExemptionProviso,
      temporaryTwoHouse: engineInput.temporaryTwoHouse,
      rightThreeYearException: engineInput.rightThreeYearException, // SR1225-04
      // §155의3 상생임대 (P5-c) — ⚠️ Date 변환본(`engineInput`).
      winWinRentalHouse: engineInput.winWinRentalHouse,
      specialHouseExclusions: engineInput.specialHouseExclusions,
      isSelfCultivatedExpropriatedLand: raw.isSelfCultivatedExpropriatedLand,
      rawHouses: raw.houses,
      houses: engineInput.houses,
      sellingHouseId: raw.sellingHouseId,
      marriageMerge: engineInput.marriageMerge,
      parentalCareMerge: engineInput.parentalCareMerge,
      mergedHouseholdFirstHouse: engineInput.mergedHouseholdFirstHouse, // MHS2612-MS-09
      isFirstTransferredInMerge: engineInput.isFirstTransferredInMerge,
      gracePeriod: engineInput.gracePeriod,
      unavoidableOutsideCapitalHouse: engineInput.unavoidableOutsideCapitalHouse,
    },
  };
}

/**
 * ⑭ 컴패니언 겸용 자산 1건 → 파트 item 4~5개.
 *
 * `bundled-split-helpers.ts`의 분기에서 이리로 옮겼다 — 조립(`buildMixedUseAssetInput`)과
 * 확장(`buildMixedUsePartCards`)이 여기 함께 있는 편이 응집도가 높고, 그 파일의 800줄 정책도 지킨다.
 */
export function buildMixedUseCompanionItems(
  mixedUse: MixedUseZodPayload,
  companionEngine: TransferTaxItemInput,
  ctx: {
    transferDate: Date;
    mixedUseCtx: MixedUseCompanionContext | null;
    primaryEngineInput: {
      householdHousingCount: number;
      isRegulatedArea: boolean;
      wasRegulatedAtAcquisition: boolean;
      presaleRights?: TransferTaxItemInput["presaleRights"];
    };
  },
  asset: {
    ownershipRatio: number | undefined;
    isUnregistered: boolean | undefined;
    /** §89①3호 12억 분모(영 §156①·②) — 지분 양도 전용. */
    totalPropertyTransferPrice: number | undefined;
    assetId: string;
    assetLabel: string;
    allocatedSalePrice: number;
    /** 묶음이 지분 분할 취득(축 B — `isFullFractionalBundle`)인가 — 겸용 부담부증여가 재배분 모델 대신 단건 규칙으로 계산된다(PR-C). */
    isAxisB?: boolean;
    /** 묶음 안 겸용 BG 4부분 명세 수집(자산 id 키) — `bundled-route.ts`가 `aggregated.mixedUseBgDetailsByAsset`에 싣는다. */
    onMixedBgDetail?: (assetId: string, breakdown: MixedUseBurdenedGiftBreakdown) => void;
    /** 배율 초과분 수용 의제·유예 고지 수집(NBL2611-C5) — `bundled-route.ts`가 결과 `warnings`에 싣는다. */
    onNblNotices?: (notices: string[]) => void;
    /** D1-V8 — 겸용 엔진의 소득 차감 «적용 불가» 사유 수집(자산 id 키) */
    onMixedSkippedDeduction?: (assetId: string, notice: string) => void;
    /** SR1225-22 — 중과 판정에 쓴 양도 주택 기준시가 수집(자산 id 키) */
    onMixedSellingStd?: (assetId: string, price: number) => void;
    /**
     * §155⑳ 거주주택 · §155④⑤ 합가 상대 쪽 임대 — 선언을 받는 주 자산만 넘긴다(`route.ts`와 같은 `engineInput`).
     * 상가 카드의 주택 취급(§154③ 본문)이 이 판정을 본다. 근거 문장은 서브엔진 `warnings`가 버려지므로 `onNotices`로 돌려준다.
     */
    rentalResidence?: { input: TransferTaxInput; onNotices: (notices: string[]) => void };
    /** 빌드 뒤 route가 카드에 덮어쓸 세대 사실(`CompanionBuildContext.mixedHouseholdFacts`) — 주 자산 · 덮어쓰지 않는 컴패니언은 undefined. */
    householdFacts?: MixedHouseholdFacts;
    /**
     * 연간 합산의 독립 신고 건 — 함께 양도 묶음이 아니라 겸용 엔진을 **단건과 같은 입력**으로 돌린다(부담부증여 채무 재배분·「증여세는 계약 단위 1회」 없음).
     * `onWarnings`는 단건 겸용 결과가 보이는 고지 전부를 돌려준다.
     */
    /** `onMixedAsset` — 겸용 엔진에 넣은 입력(연간 합산 「건별 단독감면」이 같은 입력으로 다시 계산한다) */
    standalone?: { onWarnings: (warnings: string[]) => void; onMixedAsset: (mixedAsset: MixedUseAssetInput) => void };
  },
): TransferTaxItemInput[] {
  /**
   * ⑩ refine이 `mixed_use_house`에 `mixedUse`를 강제하고 route는 항상 컨텍스트를 넘기므로
   * 여기 도달할 수 없다. **조용히 일반 주택으로 계산하는 대신 시끄럽게 실패한다** —
   * 침묵 오산이 이 축의 유일한 위험이기 때문이다.
   */
  if (!ctx.mixedUseCtx) {
    throw new Error("겸용주택 컴패니언에 서브엔진 컨텍스트가 없습니다");
  }
  const g = ctx.mixedUseCtx.globals;
  /**
   * SR1225-136(D2-R1) — 파트 카드가 비과세를 판정할 세대 사실. route는 빌드 뒤 값이 있는 키만 카드에 덮으므로(`asHouseholdFactsCompanionHouse` ·
   * `asReverseUnitHouse`) 같은 규칙으로 고른다. 카드가 명부를 가지면 카드는 §155② · §155⑥1호·⑦·⑧을 판정한다 — 서브엔진도 같은 사실로 판정해야
   * 바꾼 부분을 비과세에서 떼는 판정(`usageChangeCarve`)과 §154③ 본문(상가 카드의 주택 취급)이 카드 판정과 갈리지 않는다.
   * 명부가 없는 카드는 두 판정을 하지 않는다 → 서브엔진도 하지 않는다(종전 동작).
   */
  const fact = <K extends keyof MixedHouseholdFacts>(k: K): MixedHouseholdFacts[K] => asset.householdFacts?.[k] ?? companionEngine[k];
  const cardHasRoster = fact("houses") !== undefined;
  const mixedAsset = buildMixedUseAssetInput({
    mixedUse,
    transferDate: ctx.transferDate,
    // ── 자산-수준 ──
    ownershipRatio: asset.ownershipRatio,
    isUnregistered: asset.isUnregistered,
    totalPropertyTransferPrice: asset.totalPropertyTransferPrice,
    reductions: companionEngine.reductions,
    /**
     * 가산세는 **신고서 단위**로만 부과한다 — route가 aggregate에 직접 넘긴다.
     * 파트 카드에 실으면 같은 신고 1건의 가산세가 카드 수만큼 배가된다.
     */
    filingPenaltyDetails: undefined,
    delayedPaymentDetails: undefined,
    assetContractDate: companionEngine.assetContractDate,
    // 서브엔진 `total`은 버리므로 세액에는 닿지 않는다 — 단기세율(§104②1호)·§77⑨는 카드(aggregate item)가 물려받은
    // `companionEngine.decedentAcquisitionDate`로 단건 엔진이 판정한다(anchor `transfer.route.companion-mixed-use-inheritance-decedent`).
    // 단건 겸용 route와 같은 입력을 만들기 위해서만 싣는다.
    decedentAcquisitionDate:
      companionEngine.acquisitionCause === "inheritance" ? companionEngine.decedentAcquisitionDate : undefined,
    nonHeirBequest: companionEngine.acquisitionCause === "inheritance" ? companionEngine.nonHeirBequest : undefined,
    // ── 물건 단위(지역) — **이 item의 값**. 주 자산 item은 `engineInput`, 컴패니언은 ④가 그 소재지·취득일로 판정한 값(없으면 주 자산 값)이다. ──
    //   종전엔 첫 자산의 법정동코드·「취득 당시 조정」을 받아 둘째 겸용이 첫 자산 소재지로 거주요건을 판정했다.
    //   법정동코드는 컴패니언 자기 코드다(⑭ `bundled-split-helpers.ts` — 겸용만). 없으면 불리언이 취득일 판정이라 상가를 주택으로 바꾼 부분의
    //   용도변경일 거주요건을 보지 못한다(SR1225-136 — anchor `transfer.route.sr1225-136-mixed-usage-change-companion-region`).
    wasRegulatedAtAcquisition: companionEngine.wasRegulatedAtAcquisition,
    regionCode: companionEngine.regionCode,
    regionInDesignatedDistrict: companionEngine.regionInDesignatedDistrict,
    landWasRegulatedAtAcquisition: companionEngine.landWasRegulatedAtAcquisition,
    // ── 폼-전역(세대 단위) — primary와 같은 값을 상속한다 ──
    oneHouseExemptionProviso: g.oneHouseExemptionProviso,
    temporaryTwoHouse: g.temporaryTwoHouse,
    rightThreeYearException: g.rightThreeYearException, // SR1225-04
    // §155의3 상생임대 (P5-c) — primary와 같은 폼-전역 값을 상속한다.
    winWinRentalHouse: g.winWinRentalHouse,
    /**
     * 증여 세대 사실(결정 #38 후속) — **이 item에서** 고른다(`article89Clause2Facts`와 같은 이유). 파트 카드 비과세는 카드마다 도는 단건 엔진이
     * 같은 item의 `giftHouseholdBasis`로 §154①을 판정하므로, 서브엔진(§154③ 본문 — 상가 카드의 주택 취급)도 같은 사실을 봐야 둘이 갈리지 않는다.
     * 주 자산이 겸용인 묶음은 primary item(`...engineInput`)에 값이 있고, 함께 양도하는 겸용은 입력 경로가 없어 undefined다(⑤⑧④ 첫 자산만).
     */
    giftHouseholdBasis: companionEngine.giftHouseholdBasis,
    giftDonorHouseholdAtGift: companionEngine.giftDonorHouseholdAtGift, // 위기 취득 특례 취득 경위 배제 — 같은 item에서 고른다
    // §154⑧3호 동일세대 상속 보유 통산 — 위 증여 세대 사실과 같은 이유로 이 item에서 고른다(파트 카드 단건 판정이 같은 item의 `decedent*`를 읽는다).
    sameHouseholdInheritance: sameHouseholdInheritanceOf(companionEngine),
    householdHousingCount: ctx.primaryEngineInput.householdHousingCount,
    // §155②③ 상속주택 제외(E-14d) — 카드가 명부를 가질 때만 카드와 같은 사실로 싣는다(위 `cardHasRoster`).
    inheritedHouseExclusion: cardHasRoster
      ? {
          generalHouseGiftedFromDecedentWithin2yr: fact("generalHouseGiftedFromDecedentWithin2yr"),
          generalHouseGiftDate: fact("generalHouseGiftDate"),
          generalHouseRightAtInheritance: fact("generalHouseRightAtInheritance"),
        }
      : undefined,
    /**
     * §89② 세대 사실(E-7) — **이 컴패니언 item에서** 고른다. 파트 카드의 비과세는 카드마다 도는 단건 엔진이 같은 item으로
     * §89②를 판정하므로, 서브엔진(§154③ 본문 — 상가 카드의 주택 취급)도 같은 입력으로 판정해야 둘이 갈리지 않는다.
     */
    article89Clause2Facts: pickArticle89Clause2Facts(companionEngine),
    specialHouseExclusions: g.specialHouseExclusions,
    // §155⑥1호·⑦·⑧ 특례 주택 선언(S08-3) — 위 상속주택 제외와 같은 규칙(카드가 명부를 가질 때만 · 카드와 같은 사실).
    article155SpecialHouses: cardHasRoster
      ? {
          ruralHouse: fact("ruralHouse"),
          culturalHeritageHouse: fact("culturalHeritageHouse"),
          culturalHeritageHouseId: fact("culturalHeritageHouseId"),
          unavoidableOutsideCapitalHouse: fact("unavoidableOutsideCapitalHouse"),
        }
      : undefined,
    rentalResidenceInput: asset.rentalResidence?.input,
    isOneHousehold: companionEngine.isOneHousehold ?? false,
    isRegulatedArea: companionEngine.isRegulatedArea ?? ctx.primaryEngineInput.isRegulatedArea,
    isSelfCultivatedExpropriatedLand: g.isSelfCultivatedExpropriatedLand,
    priorReductionUsage: [],
    annualBasicDeductionUsed: undefined, // 집계 엔진이 묶음 전체에서 한 번 뺀다
    // ── §104⑦ 중과 판정 입력 ──
    rawHouses: g.rawHouses,
    houses: g.houses,
    sellingHouseId: g.sellingHouseId,
    presaleRights: ctx.primaryEngineInput.presaleRights,
    marriageMerge: g.marriageMerge,
    parentalCareMerge: g.parentalCareMerge,
    mergedHouseholdFirstHouse: g.mergedHouseholdFirstHouse, // MHS2612-MS-09
    isFirstTransferredInMerge: g.isFirstTransferredInMerge,
    gracePeriod: g.gracePeriod,
    unavoidableOutsideCapitalHouse: g.unavoidableOutsideCapitalHouse,
    // 겸용 × 부담부증여 — 함께 양도 묶음 안이면 엔진이 재배분 채무(`assumedDebtOverride`)·구분 불분명·보충적평가 승만 규칙으로 계산한다(MB-19~21 · PR-B).
    //   `transferType`이 부담부증여인 item만 싣는다 — info는 ④가 컴패니언·주 자산 모두 `buildBurdenedGiftInfo`로 만들고 묶음이면 override를 얹는다.
    //   증여자의 취득원인(MB-5·8·9·15가 읽는 값)은 아래 `acquisitionCause`(= item의 취득원인) 그대로다 — 단건의 `data.acquisitionCause`와 같은 출처.
    burdenedGift: companionEngine.transferType === "burdened_gift" ? companionEngine.burdenedGiftInfo : undefined,
    burdenedGiftInBundle: companionEngine.transferType === "burdened_gift" && !asset.standalone ? true : undefined,
    burdenedGiftAxisB: companionEngine.transferType === "burdened_gift" && asset.isAxisB === true ? true : undefined,
    acquisitionCause: companionEngine.acquisitionCause,
    // US-07 — 분양권 상속 답도 그 자산의 것이다(컴패니언 item은 상속일 때만 싣는다 — `bundled-split-helpers.ts`). 취득 원인과 함께 있어야 STEP 0.45 게이트가 카드 판정과 갈리지 않는다.
    inheritedPresaleCompletedByHeir: companionEngine.inheritedPresaleCompletedByHeir,
    surchargeReliefHouse: companionEngine.surchargeReliefHouse,
    filedFrom2027: companionEngine.filedFrom2027,
    longResidence: undefined, // 서브엔진 `total`은 버린다 — 기본공제는 집계가 카드의 `longResidenceFacts`로 판정한다
    // NBL2611-C5 — 배율 초과분 수용 의제·유예 사실도 그 자산의 item 값이다(주 자산 묶음은 primary item = `...engineInput`).
    appurtenantExcessFacts: companionEngine.appurtenantExcessFacts,
  });
  asset.standalone?.onMixedAsset(mixedAsset);
  return buildMixedUsePartCards(
    companionEngine,
    mixedAsset,
    asset.allocatedSalePrice,
    ctx.transferDate,
    ctx.mixedUseCtx.rates,
    asset.assetId,
    asset.assetLabel,
    asset.onMixedBgDetail ? (b) => asset.onMixedBgDetail!(asset.assetId, b) : undefined,
    // 묶음에는 겸용이 둘 이상일 수 있어 어느 자산의 고지인지 `[자산명]` 접두로 밝힌다(0061 고지와 같은 규약).
    asset.onNblNotices ? (n) => asset.onNblNotices!(n.map((t) => (asset.assetLabel ? `[${asset.assetLabel}] ${t}` : t))) : undefined,
    asset.rentalResidence?.onNotices,
    asset.onMixedSellingStd ? (price) => asset.onMixedSellingStd!(asset.assetId, price) : undefined,
    (n) => asset.onMixedSkippedDeduction?.(asset.assetId, asset.assetLabel ? `[${asset.assetLabel}] ${n}` : n),
    asset.standalone?.onWarnings,
  );
}
