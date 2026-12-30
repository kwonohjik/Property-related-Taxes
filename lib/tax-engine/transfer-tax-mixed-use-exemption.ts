/**
 * 겸용주택 §89①3호 **1세대1주택 비과세 판정** — `calcMixedUseTransferTax`에서 800줄 정책으로 분리(E-14d).
 *
 * 한 덩어리로 옮긴 판정 세 축:
 *   · 영 §154① 보유·거주(단서 면제 포함) — 정본 `meetsOneHouseHoldingResidence`
 *   · §89①3호 주택 수 제외 — 조특법(§99의4·§98의9·보유 감면주택) + §155②③ 상속주택(E-14d)
 *   · §155①④⑤ 1세대1주택 의제 — 정본 `resolveDeemedOneHouseBy155` (OH-09)
 *   · §155⑥1호·⑦·⑧ 특례 주택 + 일반주택 의제 — 단건 E-3.6~E-3.8과 같은 술어(S08-3). 비과세 축 전용
 * 그리고 같은 주택 수로 영 §167의10①15호 ① 요소(중과 배제)를 선판정한다(E-14 · E-14d).
 *
 * `warnings`에 in-place push한다(호출부 배열 순서 유지).
 */
import { resolveOneHouseMinHoldingYears } from "./data/one-house-holding-residence-era";
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";
import type { DeemedOneHouseBasis } from "./types/multi-house-surcharge.types";
import { TRANSFER } from "./legal-codes";
import type { MixedUseRentalResidence } from "./transfer-tax-mixed-use-rental-residence";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";
import { calculateHoldingPeriod } from "./tax-utils";
import {
  expropriationProvisoLandCutoff,
  isLaterAcquiredLandHeldTooShort,
  landCoveredByExpropriationProviso,
} from "./transfer-tax-appurtenant-land";
import { houseExtensionLandHeldTooShort } from "./house-extension-land";
import { meetsOneHouseHoldingResidence, resolveDeemedOneHouseBy155 } from "./transfer-tax-exemption";
import { resolveExemptionHoldingStartDate } from "./transfer-tax-exemption-holding";
import { resolveResidenceJudgmentDate } from "./transfer-tax-exemption-holding";
import {
  LATER_LAND_DIRECT_MONTHS_NOTICE,
  LATER_LAND_RESIDENCE_ANALOGY_NOTICE,
  houseWaivesLandResidence,
  laterLandResidenceStatus,
  type LaterLandExclusionCause,
} from "./later-land-residence";
import { resolveWasRegulatedAtAcquisition } from "./transfer-tax-exemption-holding";
import { resolveMixedHouseCountExclusionDate } from "./one-house/gift-household-basis";
import {
  giftHouseholdFactDecides,
  giftHouseholdNotice,
  giftPriorResidenceDecides,
  giftPriorResidenceNotice,
} from "./one-house/gift-household-notice";
import {
  qualifiesCulturalHeritageHouse,
  qualifiesRuralHouse,
  qualifiesUnavoidableOutsideCapital,
} from "./transfer-tax-exemption";
import {
  new994MergeOrderOf,
  surcharge15HouseCount,
  verifiedSpecialAct15Exclusions,
  collectKnownHouseExclusionIds,
  buildInventoryExclusionSteps,
} from "./transfer-tax-house-exclusion-step";
import {
  resolveInheritedHouseExclusionFromInput,
  buildInheritedExclusionSteps,
} from "./transfer-inheritance-exclusion";
import { resolveInheritedSellingHouseId } from "./transfer-inheritance-exclusion";
import { rebuildInheritedGapNotice } from "./one-house/self-rebuild-aggregation";
import { resolveInventoryHouseExclusion } from "./transfer-inventory-house-exclusion";
import { resolvePopulationDecline71_2 } from "./transfer-reductions/population-decline-71-2";
import { resolveHouseCountExclusion, resolveSpecialHouseExclusions } from "./transfer-reductions";
import type { HouseCountExclusionDetail } from "./transfer-reductions/unsold-98-9";
import { resolveArticle89Clause2, type Article89Clause2Result } from "./transfer-tax-89-2-exclusion";
import { article89ExceptionApplied } from "./transfer-tax-89-2-consequences";
import { buildMixedDeemedInput, withInventoryExcluded } from "./transfer-tax-mixed-use-deemed-input";
import type { MixedDeemedOmittedKey } from "./transfer-tax-mixed-use-deemed-input";
import type { DeemedOneHouseReqInput } from "./one-house/merge-deeming";
import { mixedUseUnmetNotices } from "./transfer-tax-mixed-use-unmet-notices";
import { mergeRentalCarveoutNotice } from "./one-house/merge-rental-carveout";
import { mixedUseRequirementReviewNotice } from "./transfer-tax-mixed-use-unmet-notices";
import { mixedUseResidenceYearsLabel } from "./transfer-tax-mixed-use-unmet-notices";
import { decisiveProvisoException } from "./one-house/decisive-proviso";
import { deemedPathProvisoNotices } from "./transfer-tax-one-house-warnings";
import { rental4hoUndeterminedNotice } from "./one-house/era-undetermined";
import { rental4hoFavorableProviso } from "./one-house/era-notice-relevance";
import { mixedUseExemptBasis } from "./transfer-tax-mixed-use-exempt-basis";
import { isOldSurchargeClauseEra } from "./data/surcharge-old-clauses-era";
import { article89Clause2Notices } from "./transfer-tax-89-2-consequences";
import { resolveMixedUseSurchargeDeemed, type MixedUseSurchargeDeemed } from "./transfer-tax-mixed-use-surcharge-deemed";
import { changedPartMeetsOneHouse, mixedConversionReqInput, mixedConversionTemporaryTwoHouse } from "./transfer-tax-mixed-use-usage-change";
import { mixedUsageChangeNotices, mixedUsageChangeRegionUnknownNotice, resolveMixedUsageChange } from "./transfer-tax-mixed-use-usage-change";
import type {
  New994Result,
  Unsold989Result,
  SpecialHouseExclusionResolution,
} from "./transfer-reductions";

/** §155 의제 판정 결과 → 일반 경로 판정의 적용 특례 id(`one-house/deemed-verdict.ts`). 근거 고지 leaf가 이 id를 읽는다. */
function deemedAppliedIds(basis: DeemedOneHouseBasis | undefined): string[] {
  const temp = "155-1-temporary-two-house";
  const marriage = "155-5-marriage-merge";
  const parental = "155-4-parental-care-merge";
  switch (basis) {
    case "temporary_two_house":
      return [temp];
    case "marriage_merge":
      return [marriage];
    case "parental_care_merge":
      return [parental];
    case "marriage_merge_overlap":
      return [marriage, temp];
    case "parental_care_merge_overlap":
      return [parental, temp];
    case "double_merge":
      return [marriage, parental];
    default:
      return [];
  }
}

export function judgeMixedUseOneHouseExemption(
  asset: MixedUseAssetInput,
  transferDate: Date,
  oneHouseSpecialRules: OneHouseSpecialRulesData,
  warnings: string[],
  /** §88 10호 「분양권」 정의 시행일 — 단건과 같은 값(`presaleRightStartDate(parsedRates)`). §89② 분양권 축 게이트. */
  presaleRightStartDate?: Date,
  /** §155⑳ 거주주택·§155④⑤ 합가 상대 쪽 임대 판정 — `resolveMixedUseRentalResidence` */
  rentalResidence?: MixedUseRentalResidence,
): {
  /** 영 §154① 보유·거주 충족 — 중과 배제2(§155⑤ 의제) 게이트로도 쓴다. */
  meetsOneHouseRequirements: boolean;
  isUnregistered: boolean;
  isOneHouseExempt: boolean;
  /** 비과세 근거 문구(`mixedUseExemptBasis`) — 비과세(`isOneHouseExempt`)일 때만. */
  exemptBasis: string | undefined;
  /** §89② 예외(영 §156의2·§156의3)로 받은 비과세의 표시 줄 — 단건·판정 메뉴와 같은 leaf. 비과세(`isOneHouseExempt`)일 때만. */
  article89ExceptionApplied: { label: string; legalBasis: string[] } | undefined;
  /** 0061 합가 상대 쪽 임대 적용 고지 — 판정 뒤 실제 근거로 고른 문형(D-72). 비과세(`isOneHouseExempt`)일 때만(단건과 같다). */
  mergeRentalNotice: string | undefined;
  /** 주택보다 나중에 취득한 부수토지가 보유·거주요건(영 §154①)에 못 미친 원인 — 그 토지분은 비과세에서 뺀다(분리취득 G-3과 같은 규칙). `null` = 제외 없음. */
  laterLandExclusionCause: LaterLandExclusionCause | null;
  /** 위 판정의 고지 — `warnings`에도 같은 문장이 있다. 함께 양도 파트 카드가 결과 경고로 옮기도록 오케스트레이터가 `lthdSpecialNotices`에 싣는다. */
  laterLandNotices: string[];
  /**
   * 주택 부분 증축(`asset.houseExtension`)으로 늘어난 주택부수토지가 증축일(토지가 더 늦으면 토지 취득일)부터 보유요건 미만이고 수용 단서가 덮지 않는다 —
   * 면적은 배율·본문 여부가 정해진 뒤 오케스트레이터가 잰다(`mixedUseExtensionAddedLandArea`). G-3이 토지 전체를 이미 뺐으면 false.
   */
  extensionLandHeldTooShort: boolean;
  /** SR1225-136 — 일부가 이미 주택이던 겸용의 바꾼 부분을 비과세에서 뗀다(`buildHousingPart`). 떼지 않으면 undefined. */
  usageChangeCarve: { changedArea: number; residentialFloorArea: number } | undefined;
  /** SR1225-136 — 보유 기산 · 바꾼 부분 고지(`warnings`에도 있다). 함께 양도 카드가 결과 경고로 옮긴다. */
  usageChangeNotices: string[];
  /** §89② 판정(E-7) — `article89Clause2Facts` 미전달이면 undefined(판정하지 않음). */
  article89Clause2: Article89Clause2Result | undefined;
  new994Detail: New994Result | undefined;
  unsold989Detail: Unsold989Result | undefined;
  houseCountExclusionDetails: HouseCountExclusionDetail[] | undefined;
  specialHouseExclusionDetail: SpecialHouseExclusionResolution | undefined;
} & MixedUseSurchargeDeemed {
  // ── 영 §154① 본문 — 1세대1주택 비과세 **보유 2년** 요건 ─────────────────────────
  // 「소득세법」 제89조 제1항 제3호 가목이 위임한 같은 법 시행령 제154조 제1항 본문:
  //   "…해당 주택의 **보유기간이 2년 이상**인 것"
  //
  // 종전에는 호출부가 넘긴 `isOneHouseExempt`를 그대로 신뢰해, 「1세대 해당」 토글만 켜면
  // **보유 1일이어도 12억 비과세**가 적용됐다(과소과세). 일반 단건 엔진은 정본
  // `meetsOneHouseHoldingResidence`(transfer-tax-exemption.ts)로 이미 판정하고 있었다 —
  // 겸용만 그 규칙을 쓰지 않던 내부 불일치다.
  //
  // 기산일은 **건물 취득일**이다. §154①의 보유기간은 「해당 **주택**」의 보유기간이고,
  // 겸용 건물의 주택 부분 취득일이 곧 건물 취득일이기 때문이다. 예외는 증여받은 겸용주택에서 증여자와 계속 같은
  // 세대가 확인된 경우 하나다 — 단건과 같은 leaf가 세대 보유 시작일부터 통산한다(아래 `giftHouseholdBasis`).
  //
  // 본문 후단은 **취득 당시 조정대상지역**이면 거주 2년을 더 요구하고, **단서**는
  //   "제1호부터 제3호까지 … 그 **보유기간 및** 거주기간의 제한을 받지 않으며 제5호에 해당하는
  //    경우에는 거주기간의 제한을 받지 않는다"
  // 고 정한다(법제처 실측 2026-07-31 · 시행령 MST 286211).
  //
  // ⚠️ **판정을 쪼개지 않는다.** 종전 P3a는 보유 축만 따로 구현했다가 단서가 보유요건까지
  //    면제한다는 점을 놓쳐, 수용·해외이주 등에 해당하는데도 보유 2년 미만이면 비과세를
  //    배제했다(**과다과세**). 단서 면제는 정본의 `meetsHolding` **내부**에 있으므로
  //    거주 축을 AND로 덧붙이는 방식으로는 고칠 수 없다 — 정본 함수 하나를 부른다.
  // SR1225-136 — 상가 → 주택 용도변경(영 §154⑤ 단서). 전부 상가였던 건물은 정본 입력(`nonHousingToHousingConversion`)으로 싣는다.
  const usageChange = resolveMixedUsageChange(asset);
  const exemptionReqInput = {
    // 주택 부분의 취득일 = 건물 취득일. §154①의 보유기간은 「해당 **주택**」의 보유기간이고
    // 겸용 건물의 주택 부분 취득일이 곧 건물 취득일이다.
    acquisitionDate: asset.buildingAcquisitionDate,
    transferDate,
    // 거주기간은 §154⑧3호 **통산값**(동일세대 상속분 포함)을 쓴다. API 변환
    // (`transfer-tax-api-mixed-use.ts` `table2ResidencePeriodYears`)이 `consolidateResidenceMonths`로 이미 통산해
    // 보내므로 `decedentCohabitationResidenceMonths`는 **넘기지 않는다**(넘기면 통산이 두 번 걸린다).
    residencePeriodMonths: (asset.table2ResidencePeriodYears ?? asset.residencePeriodYears) * 12,
    /**
     * §154⑧3호 동일세대 상속 — 「상속개시 전에 … 동일세대로서 거주하고 보유한 기간」의 **보유** 통산.
     * 정본 `sameHouseholdInheritanceHoldingStart`가 보유 기산일과 「취득 당시」 조정대상지역 · 거주요건 경과규정 기준일을
     * 같은 날로 옮긴다(M4). 거주 개월은 위에서 이미 통산했으므로 이 3키만 싣는다 — 정본 거주 합산은 미전달 개월을 0으로 더한다.
     * 🔴 종전에는 거주 이중 통산을 막으려고 `acquisitionCause`·`decedent*`를 통째로 뺐는데 보유 backdate까지 막혀,
     *    동일세대 상속 겸용 1주택이 보유 2년 미달로 과세됐다(일반 주택은 비과세 — `mixed-use-inherit-same-household-holding.plan.md`).
     */
    ...(asset.sameHouseholdInheritance
      ? {
          acquisitionCause: "inheritance" as const,
          decedentSameHouseholdBeforeInheritance: true,
          decedentCohabitationHoldingStartDate: asset.sameHouseholdInheritance.holdingStartDate,
        }
      : {}),
    oneHouseExemptionProviso: asset.oneHouseExemptionProviso,
    regionCode: asset.regionCode,
    // 지구 한정 동의 「지정 지구 안인가」 선언 — 정본이 `regionCode`와 짝으로 읽는다(결정 #57 · D-77). 빼면 「지구 밖」 답이 지정(medium)으로 읽혀 거주요건이 걸린다.
    regionInDesignatedDistrict: asset.regionInDesignatedDistrict,
    // 미주입 시 false — 조정대상지역이 아니면 거주요건 자체가 없다(종전 동작 불변).
    wasRegulatedAtAcquisition: asset.wasRegulatedAtAcquisition ?? false,
    /**
     * §155의3① 상생임대주택 — **§154①의 거주기간 제한 면제** (P5-c).
     *
     * 🔴 `ResidenceReqInput`이 이 필드를 **포함**하는데(`transfer-tax-exemption-requirements.ts`)
     *    겸용만 넘기지 않아, 상생임대주택인데도 거주 2년 미달이면 비과세가 **배제**됐다
     *    (과다과세). 같은 필드가 아래 표2 게이트도 연다 — 법문이 §154①과 §159의4를 함께
     *    열거하므로 **두 지점을 동시에** 배선해야 축이 어긋나지 않는다.
     *
     * 🔑 §155의2(장기저당담보)는 여기 오지 않는다 — 공용 술어에 일부러 넣지 않은 축이고
     *    (다른 의제 경로로 면제가 샌다) 호출부 2곳에서만 주입한다. 겸용 × §155의2는 별개 축.
     */
    winWinRentalHouse: asset.winWinRentalHouse,
    /**
     * 결정 #38 후속 — 증여받은 겸용주택의 「증여자와 계속 같은 세대」 사실. 단건과 **같은 leaf**(`gift-household-basis.ts`)가
     * 정본 안에서 §154① 보유 기산(세대 보유 시작일 통산)·「취득 당시」 조정대상지역·경과규정 기준일을 정한다 — 여기서 날짜를 고르지 않는다.
     * 장기보유특별공제·세율 보유기간은 건물 취득일(증여일) 그대로다(아래 주택분 계산은 이 입력을 읽지 않는다).
     */
    giftHouseholdBasis: asset.giftHouseholdBasis,
    ...mixedConversionReqInput(usageChange), // SR1225-136
  };
  // 경고 문구용 §154① 보유기간 — 정본과 같은 기산일(세대 통산이 성립하면 세대 보유 시작일, 아니면 건물 취득일).
  const exemptionHoldingStart = resolveExemptionHoldingStartDate(exemptionReqInput);
  const exemptionHolding = calculateHoldingPeriod(exemptionHoldingStart, transferDate);
  const meetsOneHouseRequirements = meetsOneHouseHoldingResidence(
    exemptionReqInput,
    oneHouseSpecialRules.one_house_exemption,
  );
  // §91① — 미등기양도자산에는 **비과세 규정을 적용하지 아니한다**. 주택분 12억 비과세도 배제.
  const isUnregistered = asset.isUnregistered === true;
  /**
   * §89①3호 **주택수 제외** — 겸용 경로만 이 축을 건너뛰고 있었다 (D4-02).
   *
   * §99의4①·§98의9①은 「그 주택을 해당 1세대의 소유주택이 **아닌 것으로 보아** 소득세법
   * §89①3호를 적용한다」로 **양도자산의 종류를 제한하지 않는다** — 겸용주택 양도에도 적용된다.
   * 보유 감면주택(§98의2④ 등)·상속주택(§155②③)도 같은 층위다.
   *
   * 판정은 일반 경로와 **같은 정본 함수**를 쓴다. 「판정을 쪼개지 않는다」 — 위 §154① 요건과
   * 같은 규약이다. 주택 수가 미전달이면 종전 동작(호출부 판정을 그대로 신뢰)을 유지한다.
   */
  let houseCountExclusionApplied = 0;
  // E-14a — 그중 15호·13호 포섭이 해석으로 확인된 조특법 제외(보유 감면주택·§99의4·§98의9 — 단건과 같은 leaf)
  let verifiedSpecial: ReturnType<typeof verifiedSpecialAct15Exclusions> = {
    specialActVerified15Count: 0,
    specialActVerified15Basis: [],
  };
  let mixedNew994Detail: New994Result | undefined;
  let mixedUnsold989Detail: Unsold989Result | undefined;
  let mixedHouseCountExclusionDetails: HouseCountExclusionDetail[] | undefined;
  let mixedSpecialHouseExclusionDetail: SpecialHouseExclusionResolution | undefined;
  // PR-3(§155④⑤ 합가 전 구성 — `knownHouseExclusionHouseIds`)가 빼고 셀 행 id 재료 — houseId가
  // 있는 적용 건만 아래 `collectKnownHouseExclusionIds`가 거른다.
  let hceAppliedForMerge: HouseCountExclusionDetail[] = [];
  let specialEntriesForMerge: SpecialHouseExclusionResolution["entries"] = [];
  if (asset.householdHousingCountForExclusion !== undefined) {
    const hce = resolveHouseCountExclusion(asset.reductions ?? [], {
      // D4-05 — 단건(`resolveHceGeneralHouseAcquisitionDate`)과 같은 우선순위: 동일세대 상속 개시일 → 증여 세대 통산 → 건물 취득일(V-4).
      generalHouseAcquisitionDate: resolveMixedHouseCountExclusionDate(asset),
      transferDate,
      // §99의4 D5 합가 맥락 — 일반 경로와 **같은 함수**(`new994MergeOrderOf`). 겸용 명부(`multiHouse.houses`)에도 `mergeOrigin`이 실린다.
      mergeOrder: new994MergeOrderOf({
        marriageMerge: asset.multiHouse?.marriageMerge,
        parentalCareMerge: asset.multiHouse?.parentalCareMerge,
        houses: asset.multiHouse?.houses,
      }),
    });
    const special = resolveSpecialHouseExclusions(asset.specialHouseExclusions, transferDate);
    mixedNew994Detail = hce.new994Detail;
    mixedUnsold989Detail = hce.unsold989Detail;
    mixedHouseCountExclusionDetails = hce.details.length > 0 ? hce.details : undefined;
    mixedSpecialHouseExclusionDetail = special.entries.length > 0 ? special : undefined;
    houseCountExclusionApplied = hce.appliedList.length + special.excludedCount;
    verifiedSpecial = verifiedSpecialAct15Exclusions(special, hce.appliedList);
    hceAppliedForMerge = hce.appliedList;
    specialEntriesForMerge = special.entries;
  }
  const isOneHouseholdForHouseCount = asset.multiHouse?.isOneHousehold ?? asset.isOneHousehold ?? false;
  /**
   * E-14d — §155②③ 상속주택 제외. 단건과 **같은 정본**(`resolveInheritedHouseExclusionFromInput`)에 명부·괄호 사실을
   * 넘긴다. 일반주택 취득일은 §154① 보유 기산과 같은 **건물 취득일**이다. §155②는 「1세대가」 요건이라 비1세대면 판정하지 않는다.
   */
  const inheritedExclusion =
    asset.inheritedHouseExclusion && asset.householdHousingCountForExclusion !== undefined && isOneHouseholdForHouseCount
      ? resolveInheritedHouseExclusionFromInput(
          {
            ...asset.inheritedHouseExclusion,
            houses: asset.multiHouse?.houses,
            sellingHouseId: asset.multiHouse?.sellingHouseId,
            acquisitionDate: asset.buildingAcquisitionDate,
            transferDate,
            doneeHousehold: asset.doneeHousehold,
          },
          // 단건(`resolveExemptionHouseCountExclusions`)과 같다 — 조특법으로 이미 뺀 행은 상속주택 제외 후보에서 뺀다(NH-13).
          new Set(collectKnownHouseExclusionIds({ hceApplied: hceAppliedForMerge, specialEntries: specialEntriesForMerge })),
        )
      : undefined;
  const inheritedExcludedCount = inheritedExclusion?.excludedCount ?? 0;
  /**
   * 조특법 §71의2① 인구감소지역주택(결정 #42) — 겸용 경로는 `runHouseCountExclusionStep`을 타지 않고 위 두 resolver를 직접 부르므로 여기서도 같은 평가기를
   * 부른다(안 부르면 겸용 양도에서만 조용히 빠진다). 선언이 아니라 명부에서 도출 — 같은 행을 다른 제외가 이미 뺐으면 한 번만 뺀다.
   */
  if (
    asset.householdHousingCountForExclusion !== undefined &&
    isOneHouseholdForHouseCount &&
    asset.multiHouse?.houses &&
    asset.multiHouse.sellingHouseId
  ) {
    const pop = resolvePopulationDecline71_2({
      houses: asset.multiHouse.houses,
      sellingHouseId: asset.multiHouse.sellingHouseId,
      transferDate,
      presaleRights: asset.multiHouse.presaleRights ?? [],
      alreadyExcludedIds: new Set(
        collectKnownHouseExclusionIds({
          hceApplied: hceAppliedForMerge,
          specialEntries: specialEntriesForMerge,
          inheritedExcludedHouses: inheritedExclusion?.excludedHouses,
        }),
      ),
      otherExcludedCount: houseCountExclusionApplied + inheritedExcludedCount,
      householdHousingCount: asset.householdHousingCountForExclusion,
      sellingIsHousing: true,
    });
    if (pop.entries.length > 0) {
      const merged = {
        entries: [...specialEntriesForMerge, ...pop.entries],
        excludedCount: (mixedSpecialHouseExclusionDetail?.excludedCount ?? 0) + pop.excludedCount,
      };
      mixedSpecialHouseExclusionDetail = merged;
      specialEntriesForMerge = merged.entries;
      houseCountExclusionApplied += pop.excludedCount;
      verifiedSpecial = verifiedSpecialAct15Exclusions(merged, hceAppliedForMerge);
    }
  }
  // PR-3 — §155④⑤ 합가 전 구성 판정(`resolveMergeComposition`)이 명부에서 뺄 행 id(사용자 결정 Q-4).
  // 중과 15호 ① 요소·§155①④⑤ 의제(`deemedInput`)와 공유하는 목록 — 재고주택 id를 **넣지 않는다**(중과 주택 수 불변 · R1).
  const knownHouseExclusionHouseIds = collectKnownHouseExclusionIds({
    hceApplied: hceAppliedForMerge,
    specialEntries: specialEntriesForMerge,
    inheritedExcludedHouses: inheritedExclusion?.excludedHouses,
  });
  /**
   * 재고주택(`isInventoryHouse`, 집행기준 89-154-5) — 비과세 주택 수 축 전용(`effectiveHouseCount`·§89②·§155⑥⑦⑧ 상대방 대조). 단건과 같은 leaf·같은 게이트
   * (1세대 · 양도 행·이미 빠진 행 건너뜀). `deemedInput`(§155①④⑤·중과 15호 ① 요소 공유)에는 반영하지 않는다 — 겸용 §155①④⑤×재고의 비과세는 열지 않는다(확인 필요).
   * SR1225-45 — 중과 15호 ① 요소는 `deemedInput`으로 서지 않을 때만 재고를 뺀 의제(`exemptionDeemed155`)를 잇는다(`resolveMixedUseSurchargeDeemed`).
   */
  const inventoryExclusion =
    asset.householdHousingCountForExclusion !== undefined && asset.multiHouse?.sellingHouseId
      ? resolveInventoryHouseExclusion(
          { isOneHousehold: isOneHouseholdForHouseCount, houses: asset.multiHouse.houses, sellingHouseId: asset.multiHouse.sellingHouseId, propertyType: "housing" },
          new Set(knownHouseExclusionHouseIds),
        )
      : { excludedHouses: [], excludedCount: 0 };
  // ⑳ 불성립이면 카드의 임대 호를 주택 수에 되돌린다 · 합가 상대 쪽 임대 행은 뺀다 — 단건 `restoreRentalUnitsToHouseCount`·`mergeRentalExcluded`와 같은 규칙.
  const rentalRestoredUnits = rentalResidence?.restoredUnits ?? 0;
  const mergeRentalExcluded = rentalResidence?.mergeCarved ? (rentalResidence.mergeRentalRowId ? 1 : 0) : 0;
  const effectiveHouseCount =
    asset.householdHousingCountForExclusion !== undefined
      ? Math.max(asset.householdHousingCountForExclusion + rentalRestoredUnits - houseCountExclusionApplied - inheritedExcludedCount - inventoryExclusion.excludedCount, 0)
      : undefined;
  /**
   * §155 1세대1주택 의제(① 일시적 2주택 · ④⑤ 합가) — 비과세 주택 수 축과 중과 배제(§167의10①15호
   * ① 요소)가 **같은 정본**(`resolveDeemedOneHouseBy155`)을 한 번 판정해 함께 쓴다(OH-09).
   *
   * 🔴 종전에는 이 판정을 중과 배제에만 넘기고, 비과세 주택 수 축은 ④가 만든 `isOneHouseExempt`
   *    (UI가 사라진 `temporaryTwoHouseSpecial` 토글)를 그대로 믿었다 — 명부에서 §155①이 도출돼도
   *    겸용 경로만 「다주택 전액 과세」였고, 저장분의 토글 true는 1년·3년 타이밍 없이 비과세를 열었다.
   *    §154①(보유·거주)은 아래 `meetsOneHouseRequirements`가 따로 AND한다(단건 E-3과 같은 분담).
   */
  const surcharge15Count = surcharge15HouseCount(
    (asset.householdHousingCountForExclusion ?? 0) + rentalRestoredUnits,
    inheritedExcludedCount,
    houseCountExclusionApplied + mergeRentalExcluded,
    verifiedSpecial.specialActVerified15Count,
  );
  // SR1225-136 — §155① 종전·신규 순서도 용도변경일로 본다(서면-2024-법규재산-0823 질의3 · 전부 상가였던 건물)
  const deemedAsset = { ...asset, temporaryTwoHouse: mixedConversionTemporaryTwoHouse(asset.temporaryTwoHouse, usageChange, transferDate) };
  const deemedInput = buildMixedDeemedInput(deemedAsset, exemptionReqInput, {
    householdHousingCount: surcharge15Count,
    knownHouseExclusionCount: houseCountExclusionApplied + inheritedExcludedCount + mergeRentalExcluded,
    inheritedHouseExclusionCount: inheritedExcludedCount,
    knownHouseExclusionHouseIds: rentalResidence?.mergeRentalRowId
      ? [...knownHouseExclusionHouseIds, rentalResidence.mergeRentalRowId]
      : knownHouseExclusionHouseIds,
  });
  // SR1225-04 — 의제 판정 입력 키 누락 가드(선택 필드라 빠뜨려도 tsc가 조용하다)
  const _deemedKeyCoverage: [
    Exclude<keyof DeemedOneHouseReqInput, keyof typeof deemedInput | MixedDeemedOmittedKey> extends never ? true : never,
  ] = [true];
  void _deemedKeyCoverage;
  const deemedOneHouseBy155 = resolveDeemedOneHouseBy155(deemedInput, oneHouseSpecialRules);
  const inventoryIds = inventoryExclusion.excludedHouses.map((h) => h.houseId);
  const exemptionDeemedInput = withInventoryExcluded(deemedInput, inventoryIds);
  const exemptionDeemed155Base =
    inventoryIds.length === 0 ? deemedOneHouseBy155 : resolveDeemedOneHouseBy155(exemptionDeemedInput, oneHouseSpecialRules);
  /**
   * D2-T1 · D2-U1 — D3: §155⑦ 농어촌주택 또는 §155⑥1호 문화유산 주택이 겹친 3주택의 §155①(단건 E-3 `specialHouseTemporaryTwoHouseOverlapCountHolds`와
   * 같은 두 갈래). 위 입력은 ⑥·⑦을 싣지 않아 이 갈래가 비과세 축에서만 빠졌다(중과 15호 ① 요소는 D2-S1로 받는다). 선언을 실어 다시 판정해
   * §155①로 설 때만 받는다 — ⑥·⑦ 단독(2주택)은 아래 `special155Basis`가 맡는다.
   */
  const overlapDeems = (facts: Pick<DeemedOneHouseReqInput, "ruralHouse" | "culturalHeritageHouse" | "culturalHeritageHouseId">) =>
    exemptionDeemed155Base === undefined &&
    resolveDeemedOneHouseBy155({ ...exemptionDeemedInput, ...facts }, oneHouseSpecialRules) === "temporary_two_house";
  const declared = asset.article155SpecialHouses;
  const ruralOverlapDeemed = declared?.ruralHouse !== undefined && overlapDeems({ ruralHouse: declared.ruralHouse });
  const heritageOverlapDeemed =
    !ruralOverlapDeemed &&
    declared?.culturalHeritageHouse === true &&
    overlapDeems({ culturalHeritageHouse: true, culturalHeritageHouseId: declared.culturalHeritageHouseId });
  /** D3로 선 경우, 주택 수에서 뺀 특례 주택의 조문 — 고지용 */
  const overlapExcludedClause = ruralOverlapDeemed
    ? `${TRANSFER.TEMPORARY_TWO_HOUSE}⑦ 농어촌주택`
    : heritageOverlapDeemed
      ? `${TRANSFER.CULTURAL_HERITAGE_HOUSE} 문화유산 주택`
      : undefined;
  const exemptionDeemed155: DeemedOneHouseBasis | undefined = overlapExcludedClause ? "temporary_two_house" : exemptionDeemed155Base;
  // 제외 후 1채 이하면 주택 수 축이 충족된다(§89①3호 가목). 제외가 0이면 호출부 판정 그대로.
  // §155 의제가 성립하면 「1세대1주택으로 보아」 주택 수 축이 충족된다(OH-09).
  // E-14i — 제외 분기도 「1세대가」(§89①3호가목·영 §154①)를 본다. 조특법 §99의4①·§98의9①·§98의7② 등은 주택 수에서
  //   뺄 뿐 1세대 요건을 대신하지 않는다. 단건 `checkExemptionCore`의 `!input.isOneHousehold` · 위 상속 제외(E-14d)와 같은 값.
  /**
   * §155⑥1호·⑦·⑧ — 특례 주택과 일반주택을 「각각 1개씩 소유」한 1세대가 일반주택을 양도하면 「1개의 주택을 소유하고 있는 것으로
   * 보아 제154조제1항을 적용」한다(S08-3). 겸용주택의 주택 부분은 §154③상 §89①3호의 「주택」이라 일반주택이다 — 단건
   * `checkExemptionCore`(E-3.7 ⑧ → E-3.6 ⑥ → E-3.8 ⑦)와 **같은 술어·같은 순서**, 주택 수는 제외 후 값(`effectiveHouseCount`)이다.
   * §154①(보유·거주)은 아래 `meetsOneHouseRequirements`가 따로 AND한다. 이 `special155Basis`는 비과세 축 전용이다 — 중과 15호 ① 요소는
   * 제외 후 2주택이 된 세대의 ⑥·⑧만 `culturalOrUnavoidableDeemingBasis`로 따로 판정한다(#16). 선언은 `asset.article155SpecialHouses`뿐이라 미전달이면 판정하지 않는다.
   */
  const special155Facts = asset.article155SpecialHouses;
  const special155Input =
    special155Facts && effectiveHouseCount !== undefined && isOneHouseholdForHouseCount
      ? {
          householdHousingCount: effectiveHouseCount,
          inheritedHouseExclusionCount: inheritedExcludedCount,
          transferDate,
          ruralHouse: special155Facts.ruralHouse,
          culturalHeritageHouse: special155Facts.culturalHeritageHouse,
          culturalHeritageHouseId: special155Facts.culturalHeritageHouseId,
          unavoidableOutsideCapitalHouse: special155Facts.unavoidableOutsideCapitalHouse,
          // 이미 주택 수에서 빠진 행은 ⑥⑦⑧ 상대방으로 다시 쓰지 않는다(NH-12) — 단건 `exemptionJudgeInput`과 같은 목록(재고주택 행 포함 — 비과세 축 전용).
          knownHouseExclusionHouseIds: exemptionDeemedInput.knownHouseExclusionHouseIds,
        }
      : undefined;
  const special155Basis = special155Input
    ? qualifiesUnavoidableOutsideCapital(special155Input)
      ? TRANSFER.UNAVOIDABLE_OUTSIDE_CAPITAL
      : qualifiesCulturalHeritageHouse(special155Input)
        ? TRANSFER.CULTURAL_HERITAGE_HOUSE
        : qualifiesRuralHouse(special155Input)
          ? `${TRANSFER.TEMPORARY_TWO_HOUSE}⑦`
          : undefined
    : undefined;
  const houseCountOkWithoutSpecial155 =
    (effectiveHouseCount !== undefined && houseCountExclusionApplied + inheritedExcludedCount + inventoryExclusion.excludedCount > 0
      ? isOneHouseholdForHouseCount && effectiveHouseCount <= 1
      : (asset.isOneHouseExempt ?? true) && rentalRestoredUnits === 0) ||
    exemptionDeemed155 !== undefined ||
    rentalResidence?.deemed === true;
  const houseCountOk = houseCountOkWithoutSpecial155 || special155Basis !== undefined;
  // ⑦ E-14d — 단건 산식 step과 **같은 문구**(`buildInheritedExclusionSteps`)를 경고로 싣는다(제외·불성립 사유).
  if (inheritedExclusion) {
    for (const st of buildInheritedExclusionSteps(
      inheritedExclusion,
      (asset.householdHousingCountForExclusion ?? 0) - houseCountExclusionApplied,
    )) {
      warnings.push(`${st.label}: ${st.formula} — ${st.legalBasis}`);
    }
  }
  // 재고주택 — 단건 step과 같은 문구(`buildInventoryExclusionSteps`)
  for (const st of buildInventoryExclusionSteps(
    inventoryExclusion,
    Math.max((asset.householdHousingCountForExclusion ?? 0) - houseCountExclusionApplied - inheritedExcludedCount, 0),
  )) {
    warnings.push(`${st.label}: ${st.formula} — ${st.legalBasis}`);
  }
  if (houseCountExclusionApplied > 0) {
    warnings.push(
      `주택 수 제외 ${houseCountExclusionApplied}채 적용 — 세대 보유 ${asset.householdHousingCountForExclusion}채에서 ` +
        `${Math.max((asset.householdHousingCountForExclusion ?? 0) - houseCountExclusionApplied, 0)}채로 보아 1세대1주택 비과세를 판정했습니다 ` +
        `(조특법 §99의4①·§98의9① 등 · 소득세법 §89①3호 의제 — 다주택 중과 주택 수는 불변).`,
    );
  }
  /**
   * E-7 — 「소득세법」 §89②: 주택과 조합원입주권·분양권을 함께 보유한 1세대가 그 주택을 양도하면 §89①3호를 적용하지
   * 않는다(단서 예외 영 §156의2·§156의3). 겸용주택의 주택 부분도 §154③상 §89①3호의 「주택」이다. 단건 `checkExemption`과
   * **같은 leaf**를 같은 모양의 입력(비과세 주택 수 = 제외 후 · §154① 요건 입력)으로 부른다. 배제 **확정**만 비과세를 끄고,
   * 판정 보류는 종전 동작(적용) + 단건과 같은 고지다. 세대 사실이 없거나 주택 수가 없으면 판정하지 않는다(종전 동작).
   */
  const clause2Facts = asset.article89Clause2Facts;
  const clause2Judge = (householdHousingCount: number, knownIds: ReadonlyArray<string> | undefined = deemedInput.knownHouseExclusionHouseIds) =>
    resolveArticle89Clause2(
      {
        ...clause2Facts!,
        ...exemptionReqInput,
        propertyType: "housing",
        isOneHousehold: isOneHouseholdForHouseCount,
        householdHousingCount,
        // §89② 단서 특수주택(이농·국가유산)에 이미 주택 수에서 빠진 행을 다시 쓰지 않는다(NH-12 · V-14). 비과세 축만 재고주택 행을 더한다(R1).
        knownHouseExclusionHouseIds: knownIds,
        inheritedHouseExclusionCount: inheritedExcludedCount,
      },
      presaleRightStartDate,
    );
  const article89Clause2 =
    clause2Facts && effectiveHouseCount !== undefined
      ? clause2Judge(effectiveHouseCount, exemptionDeemedInput.knownHouseExclusionHouseIds)
      : undefined;
  const clause2Excluded = article89Clause2?.status === "excluded";
  const isOneHouseExempt = houseCountOk && meetsOneHouseRequirements && !isUnregistered && !clause2Excluded;
  // 자가 재건축 × 공사 중 상속개시 — 단건(`collectEraUndetermined`)과 같은 문구. 겸용은 §154⑧1호 통산 대상이 아니라 멸실일이 실리지 않는다.
  const rebuildGap =
    isOneHouseExempt && inheritedExclusion
      ? rebuildInheritedGapNotice({
          houses: asset.multiHouse?.houses,
          sellingHouseId: resolveInheritedSellingHouseId({ houses: asset.multiHouse?.houses, sellingHouseId: asset.multiHouse?.sellingHouseId }),
          completionDate: asset.buildingAcquisitionDate,
          demolitionDate: undefined,
          excludedHouses: inheritedExclusion.excludedHouses,
        })
      : undefined;
  if (rebuildGap) warnings.push(rebuildGap.reason);
  /**
   * 결정 #38 후속 — 증여받은 겸용주택의 세대 사실 확인 필요 고지. 단건(`collectEraUndetermined`)과 **같은 문구·같은 반사실 규칙**
   * (`gift-household-notice.ts`)이고, 겸용 결과에는 판정 보류 칸이 없어 경고로 싣는다. 세대 사실만 바꾼 §154① 판정이 결론을 가를 때만
   * 낸다 — 주택 수·미등기·§89② 배제로 이미 과세면 말하지 않는다(단건 게이트와 같은 방향).
   */
  const giftBasis = asset.giftHouseholdBasis;
  const giftNotice = giftHouseholdNotice(giftBasis, "gift");
  if (
    giftBasis &&
    giftNotice &&
    isOneHouseholdForHouseCount &&
    houseCountOk &&
    !isUnregistered &&
    !clause2Excluded &&
    giftHouseholdFactDecides(giftBasis, String(meetsOneHouseRequirements), (b) =>
      String(meetsOneHouseHoldingResidence({ ...exemptionReqInput, giftHouseholdBasis: b }, oneHouseSpecialRules.one_house_exemption)),
    )
  ) {
    warnings.push(giftNotice.reason);
  }
  // 결정 #38-7 — 증여 전 동일세대 거주 개월 고지. 같은 문구·같은 반사실 규칙(`gift-household-notice.ts`). 개월을 바꾼 §154① 판정이 결론을 가를 때만.
  const giftPriorNotice = giftPriorResidenceNotice(giftBasis);
  if (
    giftBasis &&
    giftPriorNotice &&
    isOneHouseholdForHouseCount &&
    houseCountOk &&
    !isUnregistered &&
    !clause2Excluded &&
    giftPriorResidenceDecides(giftBasis, String(meetsOneHouseRequirements), (b) =>
      String(meetsOneHouseHoldingResidence({ ...exemptionReqInput, giftHouseholdBasis: b }, oneHouseSpecialRules.one_house_exemption)),
    )
  ) {
    warnings.push(giftPriorNotice.reason);
  }
  // §155⑥⑦⑧ 의제가 비과세를 연 경우 — 겸용주택에 이 특례를 적용한 정면 해석례가 없어 사실대로 알린다(S08-3).
  //   D2-T1 · D2-U1 — ⑥·⑦을 뺀 3주택의 §155①(D3)도 겸용주택을 그 항의 「일반주택」으로 본 것이라 같은 고지를 낸다.
  if (((!houseCountOkWithoutSpecial155 && special155Basis !== undefined) || overlapExcludedClause) && isOneHouseExempt) {
    warnings.push(
      `겸용주택의 주택 부분을 「${overlapExcludedClause ? `${overlapExcludedClause}을 뺀 §155①` : special155Basis}」에 따라 1세대1주택으로 보아 영 §154①을 적용했습니다 — ` +
        "같은 영 §154③이 겸용주택을 주택으로 보고 §155⑥·⑦·⑧의 「일반주택」에서 겸용주택을 빼는 문언은 없으나, " +
        "겸용주택 양도에 이 특례를 정면으로 적용한 해석례는 확인하지 못했습니다 — 확인 필요",
    );
  }
  warnings.push(
    ...article89Clause2Notices(article89Clause2, isOneHouseExempt, transferDate, {
      // 미선언·확인 필요 고지는 선언이 비과세를 바꿀 때만(G5-8). 겸용 경로는 중과 적용 여부가 이 시점에 없어 구 §167의11①1호 시대 양도는 그대로 둔다.
      coreWouldPass: houseCountOk && meetsOneHouseRequirements && !isUnregistered,
      surchargeDeclarationMatters: isOldSurchargeClauseEra(transferDate),
    }),
  );
  // 4호 미충족 · §155① 취득 선후 — 일반 경로와 같은 문장·같은 게이트(1세대 · 비과세 아님 · 핵심 판정 불성립 — 단건 `coreWouldPass`).
  if (exemptionDeemedInput.isOneHousehold && !isOneHouseExempt && !(houseCountOk && meetsOneHouseRequirements && !isUnregistered)) {
    warnings.push(
      ...mixedUseUnmetNotices(exemptionDeemedInput, oneHouseSpecialRules, {
        transferDate,
        oneHouseExemptionProviso: asset.oneHouseExemptionProviso,
      }),
    );
  }
  // 삭제 전 §154①4호 미선택 안내 — 일반 경로와 같은 함수·같은 조건. 1주택은 그대로 내고(Q-3 a), 일시적 2주택·합가는
  //   4호가 성립한다고 채운 반사실 판정이 비과세일 때만 낸다(일반 경로 `rental4hoDecides`와 같은 반사실 입력 · G-5).
  //   미등기는 일반 경로도 내지 않는다.
  if (exemptionDeemedInput.isOneHousehold && !isUnregistered) {
    const rental4hoNotice = rental4hoUndeterminedNotice(exemptionDeemedInput, oneHouseSpecialRules, isOneHouseExempt, {
      rental4hoDecides: () => {
        if (clause2Excluded) return false;
        const proviso = rental4hoFavorableProviso(transferDate);
        const deemedWith4ho = resolveDeemedOneHouseBy155({ ...exemptionDeemedInput, oneHouseExemptionProviso: proviso }, oneHouseSpecialRules);
        return (
          (houseCountOk || deemedWith4ho !== undefined) &&
          meetsOneHouseHoldingResidence({ ...exemptionReqInput, oneHouseExemptionProviso: proviso }, oneHouseSpecialRules.one_house_exemption)
        );
      },
    });
    if (rental4hoNotice) warnings.push(rental4hoNotice.reason);
  }
  // 일시적 2주택 · 합가 의제가 깨져 주택 수 축이 서지 않으면 아래 자체 §154① 문장이 나가지 않는다 — 정본 요건 검토표의
  //   미충족 행을 일반 계산기와 같은 문장으로 알린다(`mixed-use-unmet-reason-calc.plan.md` Q-1 a). 위 고지와 같은 사유는 뺀다.
  //   주택 수 축이 서지 않으면 비과세(`isOneHouseExempt`)도 아니다 — 따로 묻지 않는다.
  if (exemptionDeemedInput.isOneHousehold && !houseCountOk) {
    const reviewNotice = mixedUseRequirementReviewNotice(exemptionDeemedInput, oneHouseSpecialRules, {
      isUnregistered,
      article89Clause2,
    }, warnings);
    if (reviewNotice) warnings.push(reviewNotice);
  }
  // §155 의제 경로의 §154① 단서(5호 · 삭제 전 4호) 회신 근거·확인 필요 — 일반 경로와 같은 문장을 경고로 싣는다(근거 이름은 아래 「근거:」 줄).
  const decisiveProviso = isOneHouseExempt
    ? decisiveProvisoException(exemptionReqInput, oneHouseSpecialRules.one_house_exemption)
    : undefined;
  // 비과세 근거 — 일반 경로 `exemptReason`에 해당하는 문구를 결과 「근거:」 줄로 싣는다(`mixed-use-exempt-basis-row.plan.md` Q-1 a).
  //   1주택 단서 근거는 종전 경고 문장(#3380)에서 이 줄로 옮겼다(Q-2 a). §155 의제 경로의 회신 고지(아래)는 경고에 남긴다.
  const exemptBasis = isOneHouseExempt
    ? mixedUseExemptBasis({
        deemedOneHouseBy155: exemptionDeemed155,
        mergeFacts: exemptionDeemedInput,
        rentalResidenceDeemed: rentalResidence?.deemed === true,
        ruralOverlap: ruralOverlapDeemed,
        ruralKind: declared?.ruralHouse?.kind,
        heritageOverlap: heritageOverlapDeemed,
        special155Basis: houseCountOkWithoutSpecial155 ? undefined : special155Basis,
        decisiveProviso,
      })
    : undefined;
  if (decisiveProviso) {
    warnings.push(
      ...deemedPathProvisoNotices([
        decisiveProviso.id,
        ...deemedAppliedIds(exemptionDeemed155),
        ...(special155Basis !== undefined ? ["155-6-special-house"] : []),
      ]),
    );
  }
  // 배제 확정 — 단건은 판정 결과(`article89Clause2`)를 결과 카드가 보여 주지만 겸용 결과뷰에는 그 칸이 없다 ⇒ 경고로 사유를 싣는다.
  if (clause2Excluded && houseCountOk && meetsOneHouseRequirements && !isUnregistered) {
    warnings.push(
      "세대가 주택과 조합원입주권·분양권을 함께 보유한 상태에서 겸용주택을 양도해 「소득세법」 §89②에 따라 " +
        "1세대1주택 비과세(§89①3호)를 적용하지 않았습니다 — 시행령 §156의2·§156의3의 예외를 적용하지 않았습니다(해당 여부는 판정 메뉴에서 확인 필요). 주택분도 과세됩니다.",
    );
  }
  if (houseCountOk && !meetsOneHouseRequirements) {
    // 어느 요건이 걸렸는지 사용자가 판별할 수 있도록 세 축을 모두 싣는다(침묵 과세 방지).
    const r = oneHouseSpecialRules.one_house_exemption;
    const holdingLabel =
      exemptionHoldingStart.getTime() === asset.buildingAcquisitionDate.getTime()
        ? "건물 보유기간"
        : usageChange && exemptionHoldingStart.getTime() === usageChange.date.getTime()
          ? "상가를 주택으로 바꾼 날부터 보유기간" // SR1225-136
          : "세대 통산 보유기간";
    warnings.push(
      `${holdingLabel} ` +
        `${exemptionHolding.years}년 ${exemptionHolding.months}개월 · ` +
        `거주기간 ${mixedUseResidenceYearsLabel(exemptionReqInput.residencePeriodMonths)} · ` +
        // 판정(`meetsOneHouseResidenceRequirement`)과 같은 술어 — 법정동 코드 · 통산 기산일(§154⑧3호 · 증여 세대 통산) 기준.
        //   종전 입력 플래그를 그대로 써서 직접 API에서 판정과 반대 문구가 나왔다(V-3 · 2026-11-11 실측).
        `취득 당시 조정대상지역 ${resolveWasRegulatedAtAcquisition(exemptionReqInput) ? "해당" : "미해당"} — ` +
        `1세대1주택 비과세 요건(보유 ${resolveOneHouseMinHoldingYears(transferDate, r.minHoldingYears)}년, 조정대상지역 취득 시 거주 ` +
        `${r.regulatedAreaMinResidenceYears}년, 소득세법 시행령 §154①) 미충족으로 주택분도 과세됩니다.`,
    );
  }

  // SR1225-136 — 일부가 이미 주택이던 건물은 바꾼 부분만 용도변경일부터 다시 판정한다(양도일과 무관 · 추가 결정 6). 못 미치면 그 부분을 뗀다(1405).
  //   취득 때도 주택이 더 컸던 건물은 떼지 않고 확인 필요만 알린다(추가 결정 4).
  const changedPartUnmet =
    !!usageChange && usageChange.shape !== "all_commercial" && usageChange.changedArea > 0 && isOneHouseExempt &&
    !changedPartMeetsOneHouse(exemptionReqInput, usageChange, oneHouseSpecialRules.one_house_exemption);
  const usageChangeCarve =
    changedPartUnmet && usageChange?.shape === "partial"
      ? { changedArea: usageChange.changedArea, residentialFloorArea: asset.residentialFloorArea }
      : undefined;
  const usageChangeNotices =
    usageChange && isOneHouseholdForHouseCount
      ? mixedUsageChangeNotices({
          change: usageChange, transferDate, residentialFloorArea: asset.residentialFloorArea, carved: usageChangeCarve !== undefined, changedPartUnmet, isOneHouseExempt,
        })
      : [];
  const regionUnknown = usageChange && isOneHouseholdForHouseCount // SR1225-136 — 코드 없는 소재지의 용도변경일 지역 판정
    ? mixedUsageChangeRegionUnknownNotice({
        exemptionReqInput, change: usageChange, rule: oneHouseSpecialRules.one_house_exemption, isOneHouseExempt,
        exemptionEligible: houseCountOk && !isUnregistered && !clause2Excluded,
      })
    : undefined;
  if (regionUnknown) usageChangeNotices.push(regionUnknown);
  warnings.push(...usageChangeNotices);

  /**
   * 중과 배제 ① 요소 — 단건 `resolveSurchargeDeemedOneHouseDetail`과 같은 순서·같은 술어(E-7)(`transfer-tax-mixed-use-surcharge-deemed.ts`).
   * §89② 게이트는 15호 주택 수로 다시 판정한다(단건과 같은 값).
   */
  const surchargeDeemed = resolveMixedUseSurchargeDeemed({
    isOneHousehold: isOneHouseholdForHouseCount,
    surcharge15Count,
    rawHouseCount: asset.householdHousingCountForExclusion ?? 0,
    inheritedExcludedCount,
    specialActExcludedCount: houseCountExclusionApplied,
    verifiedSpecial,
    transferDate,
    deemedOneHouseBy155,
    deemedInput,
    rentalResidenceDeemed: rentalResidence?.deemed === true,
    special155Facts,
    clause2ForSurcharge: clause2Facts ? clause2Judge(surcharge15Count) : undefined,
    oneHouseSpecialRules,
    inventoryExcludedCount: inventoryIds.length, // SR1225-45
    inventoryDeemedOneHouseBy155: inventoryIds.length > 0 ? exemptionDeemed155 : undefined,
    inventoryClause2ForSurcharge:
      clause2Facts && inventoryIds.length > 0
        ? clause2Judge(Math.max(surcharge15Count - inventoryIds.length, 0), exemptionDeemedInput.knownHouseExclusionHouseIds)
        : undefined,
  });

  /**
   * 분리취득 G-3(`isLaterAcquiredLandExemptExcluded`)과 같은 규칙 — 영 §154①의 보유기간은 「해당 주택」의 것이라 주택보다
   * **나중에** 취득한 부수토지는 그 토지를 취득한 날부터 센다. 보유요건(양도일 연혁 2년·3년) 미만이면 그 토지분은
   * 1세대1주택 비과세 대상이 아니다. 같은 항 단서 2호 가목(수용)이 덮는 토지(사업인정 고시일 전 취득 — 5A)는 그대로 비과세다.
   * 종전 겸용 엔진은 보유요건을 건물 취득일 하나로만 판정해 나중 토지도 통째로 비과세했다.
   */
  const laterLandHoldingUnmet =
    isOneHouseExempt &&
    isLaterAcquiredLandHeldTooShort(asset.landAcquisitionDate, asset.buildingAcquisitionDate, transferDate) &&
    !landCoveredByExpropriationProviso(asset.landAcquisitionDate, expropriationProvisoLandCutoff(exemptionReqInput));
  // 거주요건 — 조정대상지역에서 나중에 산 토지는 그 토지 보유기간 중 2년 거주(`later-land-residence.ts`). 부담부증여는 G-3과 같이 대상 밖.
  const laterLandResidence =
    isOneHouseExempt && !asset.burdenedGift
      ? laterLandResidenceStatus({
          landAcquisitionDate: asset.landAcquisitionDate,
          houseAcquisitionDate: asset.buildingAcquisitionDate,
          houseJudgmentDate: resolveResidenceJudgmentDate(exemptionReqInput),
          transferDate,
          regionCode: asset.regionCode,
          regionInDesignatedDistrict: asset.regionInDesignatedDistrict,
          landWasRegulatedAtAcquisition: asset.landWasRegulatedAtAcquisition,
          residencePeriodMonths: asset.residencePeriodYears * 12,
          landHoldingResidenceMonths: asset.landHoldingResidencePeriodYears === undefined ? undefined : asset.landHoldingResidencePeriodYears * 12,
          waived: houseWaivesLandResidence(exemptionReqInput, asset.landAcquisitionDate),
        })
      : "not_applicable";
  const laterLandExclusionCause = laterLandHoldingUnmet ? "holding" : laterLandResidence === "unmet" ? "residence" : null;
  const laterLandNotices =
    laterLandExclusionCause === "holding"
      ? [
          "주택보다 나중에 취득한 부수토지는 그 토지를 취득한 날부터 보유기간을 계산해 보유요건(「소득세법 시행령」 제154조 제1항) " +
            "미만이므로 그 토지분은 1세대1주택 비과세에서 제외했습니다.",
        ]
      : laterLandExclusionCause === "residence"
        ? [LATER_LAND_RESIDENCE_ANALOGY_NOTICE]
        : laterLandResidence === "met_by_direct_months"
          ? [LATER_LAND_DIRECT_MONTHS_NOTICE]
          : [];
  warnings.push(...laterLandNotices);

  // 증축 증가분(2단계) — 1단계 단독주택(`resolveHouseExtensionLandExclusion`)과 같은 기산·같은 단서.
  const ext = asset.houseExtension;
  const extStart = ext && (ext.extensionDate.getTime() >= asset.landAcquisitionDate.getTime() ? ext.extensionDate : asset.landAcquisitionDate);
  const extensionLandHeldTooShort =
    !!extStart && isOneHouseExempt && !laterLandExclusionCause && houseExtensionLandHeldTooShort(extStart, transferDate) &&
    !landCoveredByExpropriationProviso(extStart, expropriationProvisoLandCutoff(exemptionReqInput));

  return {
    meetsOneHouseRequirements,
    isUnregistered,
    isOneHouseExempt,
    exemptBasis,
    // 겸용 근거 문구에는 §156의2⑤ 같은 §89② 예외 조문이 들어가지 않는다 — 중복 제거 목록은 비운다.
    article89ExceptionApplied: article89ExceptionApplied(article89Clause2, isOneHouseExempt, []),
    // 단건 `oneHouseJudgmentWarnings`와 같은 leaf·같은 입력(적용 특례 id) — 합가 의제로 열렸으면 「§155④를 적용했습니다」, 아니면 「합가 의제 없이」(D-72).
    mergeRentalNotice:
      rentalResidence?.mergeCarved && isOneHouseExempt && asset.rentalResidenceInput
        ? mergeRentalCarveoutNotice(asset.rentalResidenceInput, deemedAppliedIds(exemptionDeemed155))
        : undefined,
    laterLandExclusionCause,
    laterLandNotices,
    extensionLandHeldTooShort,
    usageChangeCarve,
    usageChangeNotices,
    ...surchargeDeemed,
    article89Clause2,
    new994Detail: mixedNew994Detail,
    unsold989Detail: mixedUnsold989Detail,
    houseCountExclusionDetails: mixedHouseCountExclusionDetails,
    specialHouseExclusionDetail: mixedSpecialHouseExclusionDetail,
  };
}
