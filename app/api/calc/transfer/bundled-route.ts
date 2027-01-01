/**
 * 양도소득세 route 5-a — 일괄양도 분기 (소득세법 시행령 §166⑥).
 *
 * `route.ts`에서 분리(800줄 정책). companionAssets가 있고 안분 키가 갖춰지면 안분 → 자산별 카드 → 다건 엔진을 돌려
 * 응답 `data`를 돌려주고, 일괄양도가 아니면 `null`을 돌려준다(route가 다음 분기로 넘어간다).
 *
 * ⚠️ 성공 응답은 route가 `okJson`으로 감싼다 — 여기서 `NextResponse`를 만들지 않는다(E-14l 비유한 값 가드).
 * ⚠️ `engineInput`을 그대로 고친다(주 자산 토지의 `primaryContextForCompanionRate`) — 종전 route 본문과 같은 동작이다.
 */
import { inheritedShareResidenceMonths } from "@/lib/api/transfer-tax-schema-household-refines";
import { splitInheritedSpouseShareResidence } from "@/lib/api/transfer-tax-schema-household-refines";
import { shareStartsLaterThanPrimary } from "@/lib/api/transfer-tax-schema-household-refines";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import { bundledCrisisOriginNotices } from "./bundled-crisis-origin-notice";
import { earlierShareResidenceNotices } from "./bundled-earlier-share-residence-notice";
import { bundledRightExemptionNotices } from "./bundled-right-4ho-notices";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import type { PropertySchemaInput } from "@/lib/api/transfer-tax-schema";
import {
  calculateTransferTaxAggregateWithUnits,
  type AggregateTransferInput,
  type TransferTaxItemInput,
} from "@/lib/tax-engine/transfer-tax-aggregate";
import { calculateHoldingPeriod } from "@/lib/tax-engine/tax-utils";
import { buildMixedUseCompanionItems } from "./mixed-use-companion-items";
import type { MixedUseCompanionContext } from "./bundled-companion-types";
import { SHARE_HOUSE_FACT_KEYS, type ShareHouseFacts } from "./bundled-companion-types";
import { ROW_COUNT_EXCLUSION_TYPES } from "@/lib/calc/house-count-exclusion-rows";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { buildGbCompanionItems, type GbBgCarryoverUnitDraft } from "./general-building-part-cards";
import { withRedevCommonExpense } from "./engine-input";
import { withAllocatedCommonExpense } from "./engine-input";
import { withMixedUseCommonExpense } from "./engine-input";
import { attachGbCarryoverUnits, toGbCarryoverUnits } from "./bundled-gb-carryover-units";
import { toTransferorBasisInfo } from "@/lib/tax-engine/transfer-tax-carryover-burdened-gift";
import {
  resolveHousingContextFromCompanion,
  buildCompanionEngineInputs,
} from "./bundled-split-helpers";
import { prepareBundledApportionment } from "./bundled-apportionment";
import { burdenedGiftBundleKind } from "@/lib/calc/burdened-gift-transfer-price-scope";
import { shareWholePropertyPrice } from "./bundled-apportionment";
import { appurtenantLimitShareOf } from "./bundled-companion-split";
import { asReverseUnitHouse, resolveReverseAppurtenantUnit, reverseUnitHouseFacts, splitReversePrimaryLand } from "./bundled-reverse-appurtenant";
import { withMixedCardSellingStd } from "./mixed-use-roster-facts";
import { asHouseholdFactsCompanionHouse } from "./bundled-reverse-appurtenant";
import { aggregateWithSameDayRightWarning, withSameDayRightsHeldOnItems } from "@/lib/tax-engine/one-house/same-day-right";
import type { GbBundledAssetDetail } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseBurdenedGiftBreakdown } from "@/lib/tax-engine/types/mixed-use-burdened-gift.types";
import { GB_BG_SELF_BUILT_NOTICE } from "@/lib/tax-engine/general-building-bg-penalty-signal";

const AXIS_B_LATER_SHARE_RESIDENCE_NOTICE =
  "지분별 취득일이 달라 1세대1주택 비과세의 보유·거주 요건을 지분마다 그 지분의 취득시기로 판정했습니다(사전-2022-법규재산-1097 — 상속 지분에 매매·증여로 지분을 더한 사안). " +
  "거주기간은 그 지분의 보유기간 안에서만 셉니다. 증여·상속 지분의 장기보유특별공제 거주 공제율 기산은 사전-2025-법규재산-0506을 따랐고, " +
  "매매로 추가 취득한 지분의 공제율 기산을 정면으로 다룬 해석은 확인하지 못했습니다 — 확인 필요.";
const AXIS_B_LATER_SHARE_SURCHARGE_NOTICE =
  "지분별 취득일이 달라 다주택 중과 배제의 보유기간·취득 시기 요건을 지분마다 그 지분의 취득일로 판정했습니다. 매매로 추가 취득한 지분을 정면으로 다룬 해석은 확인하지 못했습니다 — 확인 필요.";

export function calculateBundledTransfer(
  data: PropertySchemaInput,
  engineInput: TransferTaxInput,
  rates: TaxRatesMap,
  transferDate: Date,
  acquisitionDate: Date,
) {
  // companionAssets 존재 시 안분 → 자산별 상속 취득가액 → 다건 엔진
  //
  // 양도가액 결정 모드 (data.bundledSaleMode, 계약서 단위 단일 결정):
  //   - "actual":      §166⑥ 본문. 계약서에 구분 기재된 fixedSalePrice 사용.
  //   - "apportioned": §166⑥ 단서. standardPriceAtTransferForApportion 비율 안분.
  const companions = data.companionAssets ?? [];
  const isActualMode = data.bundledSaleMode === "actual";
  // 지분 모드 식별: primary 또는 모든 companion이 totalPropertyTransferPrice를 가지면 ratio×total로 자동 안분.
  // 별도 안분 키(actual 가액 또는 양도시 기준시가)가 불필요하므로 bundled flow 진입 허용.
  const primaryIsFractional = data.totalPropertyTransferPrice !== undefined;
  const allCompanionsFractional =
    companions.length > 0 && companions.every((c) => c.totalPropertyTransferPrice !== undefined);
  // 완전 지분 모드(축 B): primary·전 companion 모두 fractional (같은 물건 지분 분할).
  // 이때만 각 자산의 확정 양도가액(총계약가×ratio)을 fixedSalePrice로 주입하고 안분 키를 면제한다.
  // 혼합(함께양도 묶음에 지분 자산이 섞임)은 축 B가 아니다 — 지분 자산도 계약서 가액(actual) 또는 안분 키(apportioned)를
  // 가진다(④가 100% 입력 × 지분율로 싣는다). 종전에는 한쪽만 지분이어도 키를 면제해 actual 500·apportioned 양도가액 0이었다
  // (2026-10-10 실측). ⑫ `transfer-tax-schema.ts`의 면제도 같은 판정이다.
  // ⑭ 명시 플래그(⑬ — 화면의 사용자 선택)가 앞선다. 함께 양도 묶음의 전 자산이 지분이면 모양(전 자산 `totalPropertyTransferPrice`)만으로는
  //    축 B와 구분되지 않아, 종전에는 자산별 양도가액을 「총양도가 × 지분율」로 바꿨다(2026-10-18 실측 T1 229,812,000 vs 218,724,000).
  const isFullFractionalBundle = data.fractionalSplitBundle ?? (primaryIsFractional && allCompanionsFractional);
  // 전 자산 부담부증여: 양도가액을 §159가 정한다 → 안분 키·계약서 가액 불필요(⑩과 같은 술어 · 확정 가액 Bᵢ는 안분 준비가 넣는다)
  const isAllBurdenedGift = burdenedGiftBundleKind([data.transferType === "burdened_gift", ...companions.map((c) => c.burdenedGiftInfo !== undefined)]) === "all";
  const bundledOk =
    companions.length > 0 &&
    data.totalSalePrice !== undefined &&
    (
      // 축 B: ratio×total 자동 안분 → 안분 키 불필요
      isFullFractionalBundle ||
      isAllBurdenedGift ||
      // actual 모드: primary 명시 가액 필요
      (isActualMode && data.primaryActualSalePrice !== undefined) ||
      // apportioned 모드: 안분 키 (양도시 기준시가) 필요
      (!isActualMode && data.standardPriceAtTransferForApportion !== undefined)
    );

  if (!bundledOk) return null;

  // (1)~(4.5) 안분 준비·실행 — bundled-split-helpers.ts로 추출 (800줄 정책)
  const { apportionment, adjustedAcq } = prepareBundledApportionment(
    {
      propertyType: data.propertyType,
      totalSalePrice: data.totalSalePrice,
      standardPriceAtTransferForApportion: data.standardPriceAtTransferForApportion,
      expenses: data.expenses,
      acquisitionPrice: data.acquisitionPrice,
      primaryActualSalePrice: data.primaryActualSalePrice,
      primaryInheritanceValuation: data.primaryInheritanceValuation,
      // ⑭ 신고 단위 공통 양도비 (§100② 후단) — 안분은 엔진 Step 5가 수행한다.
      commonTransferExpense: data.commonTransferExpense,
      burdenedGiftInfo: data.transferType === "burdened_gift" ? data.burdenedGiftInfo : undefined,
    },
    companions,
    { isActualMode, isFullFractionalBundle, isAllBurdenedGift },
  );

  // (5) TransferTaxItemInput[] 조립 — 주 자산은 engineInput 파생, 컴패니언은 기본값 + override
  // G-2: companion이 한도 초과 split 대상이면 flatMap으로 두 자산([appurtenant, excess])을 생성.
  //      split 조건: newConstruction + land + areaM2 있음 + excessArea > 0 + 수동 오버라이드 없음
  const primaryHp = calculateHoldingPeriod(acquisitionDate, transferDate);

  // 사례 28 자동 분기 양방향 확장 + 폼-수준 사용자 모드 (헬퍼)
  const housingCtxFromCompanion =
    engineInput.propertyType !== "housing"
      ? resolveHousingContextFromCompanion(
          companions,
          transferDate,
          data.buildingFootprintArea,
          data.isUrbanArea,
          data.bundledSaleMode,
          data.appurtenantLandZone,
        )
      : undefined;

  // G1 — 사례 28 역방향(첫 자산 주택부수토지 + 함께 양도 주택 1건): 주택 카드가 단위의 주택, 첫 자산 토지는 배율 이내·초과로 나눈다.
  const reverseUnit = resolveReverseAppurtenantUnit(engineInput, companions, housingCtxFromCompanion);

  const primaryCtxForSplit = reverseUnit
    ? reverseUnit.houseCtx
    : engineInput.buildingFootprintArea !== undefined ||
    engineInput.manualHoldingPeriodOverride !== undefined
      ? {
          propertyType: engineInput.propertyType,
          holdingMonths: primaryHp.years * 12 + primaryHp.months,
          buildingFootprintArea: engineInput.buildingFootprintArea,
          isUrbanArea: engineInput.isUrbanArea,
          appurtenantLandZone: engineInput.appurtenantLandZone,
          bundledSaleMode: data.bundledSaleMode,
        }
      : housingCtxFromCompanion;

  // #17 후속(K1) — 배율 한도를 주 자산 주택 카드의 토지와 부수토지 카드들이 함께 쓴다.
  const appurtenantLimitShare = reverseUnit?.limitShare ?? appurtenantLimitShareOf(engineInput, companions);

  // 사례 28 — primary가 land이고 housingCtxFromCompanion이 있으면 primaryCtx 주입 (양방향 자동 분기)
  // landNature는 개별 자산에 명시 입력되므로 폼-수준 userModeOverride 불필요.
  if (engineInput.propertyType === "land") {
    if (housingCtxFromCompanion && !engineInput.primaryContextForCompanionRate) {
      engineInput.primaryContextForCompanionRate = {
        propertyType: housingCtxFromCompanion.propertyType,
        holdingMonths: housingCtxFromCompanion.holdingMonths,
        buildingFootprintArea: housingCtxFromCompanion.buildingFootprintArea,
        isUrbanArea: housingCtxFromCompanion.isUrbanArea,
        appurtenantLandZone: housingCtxFromCompanion.appurtenantLandZone,
        bundledSaleMode: housingCtxFromCompanion.bundledSaleMode,
      };
    }
  }

  /**
   * ⑭ 겸용 서브엔진 컨텍스트 — **primary와 컴패니언이 같은 객체를 쓴다**.
   *
   * 폼-전역 값이라 자산마다 달라질 수 없다. 두 곳에서 따로 조립하면 한쪽만 필드를
   * 빠뜨리는 순간 「같은 물건이 자리에 따라 다른 값」이 된다.
   *
   * `globals` 타입은 `MixedUseAssetInputSources`에서 **파생**한다 — leaf에 폼-전역 필드가
   * 늘면 여기서 컴파일이 실패한다.
   * ⚠️ 날짜를 갖는 값은 전부 `engineInput` 변환본이다(Zod 출력은 string).
   */
  const mixedUseCtx = {
    rates,
    globals: {
      oneHouseExemptionProviso: engineInput.oneHouseExemptionProviso,
      temporaryTwoHouse: engineInput.temporaryTwoHouse,
      rightThreeYearException: engineInput.rightThreeYearException, // SR1225-04
      // §155의3 상생임대 (P5-c) — ⚠️ Date 변환본(`engineInput`).
      winWinRentalHouse: engineInput.winWinRentalHouse,
      specialHouseExclusions: engineInput.specialHouseExclusions,
      isSelfCultivatedExpropriatedLand: data.isSelfCultivatedExpropriatedLand,
      rawHouses: data.houses,
      houses: engineInput.houses,
      sellingHouseId: data.sellingHouseId,
      marriageMerge: engineInput.marriageMerge,
      parentalCareMerge: engineInput.parentalCareMerge,
      mergedHouseholdFirstHouse: engineInput.mergedHouseholdFirstHouse, // MHS2612-MS-09
      isFirstTransferredInMerge: engineInput.isFirstTransferredInMerge,
      gracePeriod: engineInput.gracePeriod,
      unavoidableOutsideCapitalHouse: engineInput.unavoidableOutsideCapitalHouse,
    },
  } satisfies MixedUseCompanionContext;

  // 일반건물 자산별 결과 상세(산식 재료) — 자산 id 키. 단건 슬롯과 다른 키다(수정신고 판별자 · `gb-bundled-result-formulas.plan.md`).
  const gbDetailsByAsset: Record<string, GbBundledAssetDetail> = {};
  const onGbDetail = (assetId: string, detail: GbBundledAssetDetail) => {
    gbDetailsByAsset[assetId] = detail;
  };
  // 일반건물 부담부증여 × 이월과세 — §97의2②3호 외부 비교 단위(PR-1). 카드 목록이 정해진 뒤 B 구간 위치로 등록한다.
  const gbCarryoverDrafts: GbBgCarryoverUnitDraft[] = [];
  const onGbCarryoverUnit = (draft: GbBgCarryoverUnitDraft) => {
    gbCarryoverDrafts.push(draft);
  };

  // 전 지분 청산금 수령 단독 신고 — 신고 단위 양도가액은 지분 수령액이다(단건 ④와 같은 규칙). 엔진은 이 신고에서 양도가액을 읽지 않아
  // 세액은 그대로이고, 표시(양도가액·역산 취득가액)가 계약 총액 × 지분율로 나가던 것만 바로잡는다(계획서 `axis-b-receive-only.plan.md` V-2).
  const shareRedev = [data.redevelopment, ...companions.map((c) => c.redevelopment)];
  const apportioned =
    isFullFractionalBundle && shareRedev.every((rd) => rd?.receiveOnlyMode === true && rd.settlementAmount > 0)
      ? apportionment.apportioned.map((a, i) => ({ ...a, allocatedSalePrice: shareRedev[i]!.settlementAmount }))
      : apportionment.apportioned;

  // 겸용 부담부증여 자산별 4부분 명세(PR-B · Q-7) — 자산 id 키(주 자산 `primary`). 증여세는 `aggregated.burdenedGift` 1회.
  const mixedBgDetailsByAsset: Record<string, MixedUseBurdenedGiftBreakdown> = {};
  const onMixedBgDetail = (assetId: string, breakdown: MixedUseBurdenedGiftBreakdown) => {
    mixedBgDetailsByAsset[assetId] = breakdown;
  };
  const mixedRentalNotices: string[] = [];
  const mixedSkippedDeductions = new Map<string, string>();
  const onMixedSkippedDeduction = (assetId: string, notice: string) => void mixedSkippedDeductions.set(assetId, notice);
  // SR1225-22 — 겸용 자산별 중과 판정 기준시가(자산 id 키). 명부는 세대 사실을 덮은 뒤에야 정해지므로 카드 목록이 다 만들어진 뒤 싣는다.
  const mixedSellingStd: Record<string, number> = {};
  const onMixedSellingStd = (assetId: string, price: number) => {
    mixedSellingStd[assetId] = price;
  };
  const buildItems = (a: (typeof apportioned)[number], idx: number): TransferTaxItemInput[] => {
    if (a.assetId === "primary") {
      // 주 자산: engineInput을 복제 + 안분 결과로 양도·취득·필요경비 덮어쓰기
      // 지분 모드: data.totalPropertyTransferPrice는 engineInput에서 이미 상속됨 (...engineInput).
      const primaryItem = {
        ...engineInput,
        transferPrice: a.allocatedSalePrice,
        // 함께양도 묶음의 지분 primary(apportioned) — 물건 전체 양도가액을 안분액 ÷ 지분율로 채운다(12억 분모).
        totalPropertyTransferPrice: shareWholePropertyPrice(
          engineInput.totalPropertyTransferPrice, data.ownershipRatio, a.allocatedSalePrice, isFullFractionalBundle,
        ),
        acquisitionPrice: a.allocatedAcquisitionPrice,
        expenses: a.allocatedExpenses,
        /**
         * ⑭ 의제취득일 전 상속·증여 ③(환산, 영 §176조의2④)의 양도가액 = **이 자산의 §166⑥ 안분 양도가액**이다(계약 총액이 아니다).
         * 컴패니언은 `bundled-split-helpers.ts`가 leaf에 안분 양도가액을 넘긴다. 주 자산은 `engine-input.ts`가 계약 총액으로 만든
         * `inheritedAcquisition.transferPrice`가 남아 엔진(`inheritance-acquisition-helpers.ts` — base 값 우선)이 그 값으로 3자 max를 골랐다
         * (계획서 building-std-pre-deemed-key.plan.md §1.6 · PR-A · 사용자 결정 Q-5 a). `transferPrice`는 pre-deemed 모드에만 있다.
         */
        ...(engineInput.inheritedAcquisition?.transferPrice !== undefined && {
          inheritedAcquisition: { ...engineInput.inheritedAcquisition, transferPrice: a.allocatedSalePrice },
        }),
        ...(engineInput.redevelopment ? { redevelopment: withRedevCommonExpense(engineInput.redevelopment, a.allocatedCommonExpense) } : {}),
        propertyId: "primary",
        propertyLabel: a.assetLabel,
        // F-13 — 주 자산 주택은 배율 이내 부수토지 카드와 「1세대1주택 단위」를 이룬다(합산 엔진이 묶는다).
        //   SR1225-28 — 재개발 완공 아파트도 주택이다(일반 주택 짝과 같은 단위·중과 판정).
        oneHouseUnitRole:
          engineInput.propertyType === "housing" || engineInput.propertyType === "redevelopment_apt" ? ("house" as const) : undefined,
        /**
         * 가산세는 **신고서 단위**로만 부과한다 — 아래 (6)에서 aggregate에 직접 넘긴다.
         * `...engineInput` 스프레드로 자산-수준에도 실리면 `transfer-tax-aggregate.ts:458`이
         * 명시한 「자산별과 신고단위가 동시에 들어오면 둘 다 부과된다」 전제를 깨뜨린다.
         * (실측상 현재는 자산-수준 값이 무시되지만, 그 무시에 의존하지 않는다.)
         */
        filingPenaltyDetails: undefined,
        delayedPaymentDetails: undefined,
      } satisfies TransferTaxItemInput;

      /**
       * ⑭ **주 자산이 겸용주택이면 파트 4~5장으로 대체한다** — 컴패니언과 **같은 leaf**.
       *
       * 🔴 종전에는 이 스프레드가 겸용을 **평범한 주택 item**으로 만들었다. 5-a-2 겸용
       *    분기는 5-a가 `return`해 도달하지 못하므로, 주택·상가 분리가 통째로 사라진
       *    채 200이 나갔다 — 그래서 ⑧이 「주 자산이 겸용이면」 막고 있었다.
       *    그 차단을 여기서 없앤다(⑧도 함께 걷었다).
       *
       * ~~⚠️ 겸용 × 지분 분할은 별도로 계속 차단이다~~ → **그 차단도 2026-09-04에 없어졌다**
       *    (`transfer-tax-validate.ts:81` 목록의 표). 막고 있던 것은
       *    「`totalPropertyTransferPrice`의 의미 충돌」이 아니라 **절대금액 미스케일**이었고
       *    `buildMixedUsePayload`가 해소했다(축 B 60/40 합계 152,203,211 = 단건 일치).
       *    ⚠️ 이 문단은 **이력**이다 — 두 축은 이미 만난다.
       */
      if (data.propertyType === "mixed-use-house" && data.mixedUse) {
        return buildMixedUseCompanionItems(
          withMixedUseCommonExpense(data.mixedUse, a.allocatedCommonExpense),
          primaryItem,
          {
            transferDate,
            mixedUseCtx,
            primaryEngineInput: {
              householdHousingCount: engineInput.householdHousingCount,
              isRegulatedArea: engineInput.isRegulatedArea,
              wasRegulatedAtAcquisition: engineInput.wasRegulatedAtAcquisition,
              presaleRights: engineInput.presaleRights,
            },
          },
          {
            ownershipRatio: data.ownershipRatio,
            isUnregistered: data.isUnregistered,
            totalPropertyTransferPrice: primaryItem.totalPropertyTransferPrice,
            assetId: "primary",
            assetLabel: a.assetLabel ?? "",
            allocatedSalePrice: a.allocatedSalePrice,
            isAxisB: isFullFractionalBundle,
            onMixedBgDetail,
            onNblNotices: (n) => mixedRentalNotices.push(...n), // NBL2611-C5 — 같은 sink(마지막에 중복 문장은 거른다)
            onMixedSkippedDeduction,
            onMixedSellingStd,
            rentalResidence: { input: engineInput, onNotices: (n) => mixedRentalNotices.push(...n) },
          },
        );
      }
      // ⑭ 주 자산 일반건물도 토지·건물(+증축) 파트 카드로 펼친다 — 컴패니언과 같은 leaf(종전엔 토지 1장·취득가액 0으로 계산됐다).
      if (data.propertyType === "general_building" && data.generalBuildingValuation) {
        return buildGbCompanionItems(data.generalBuildingValuation as Record<string, unknown>, primaryItem, {
          ownershipRatio: data.ownershipRatio, assetId: "primary", assetLabel: a.assetLabel ?? "", totalPropertyTransferPrice: data.totalPropertyTransferPrice,
          commonExpense: a.allocatedCommonExpense,
          // §164⑨1호 공익수용 — 단건 `dispatchGeneralBuilding`과 같은 최상위 3필드(빠지면 특례가 조용히 사라진다 · anchor `bundled-gb-expropriation`)
          expropriation: {
            transferCause: primaryItem.transferCause,
            expropriationNoticeDate: primaryItem.appurtenantExcessFacts?.expropriationNoticeDate, // NBL2611-C4
            compensationPerSqm: primaryItem.compensationPerSqm,
            compensationBasisStdPrice: primaryItem.compensationBasisStdPrice,
          },
        }, onGbDetail, onGbCarryoverUnit);
      }
      // 총 양도비 몫을 엔진이 읽는 칸에 — 겸용·일반건물은 위에서 각자 처리했다(Q-5 · 컴패니언과 같은 leaf).
      const plainPrimary = withAllocatedCommonExpense(primaryItem, a.allocatedCommonExpense);
      return reverseUnit ? splitReversePrimaryLand(plainPrimary, reverseUnit, transferDate) : [plainPrimary];
    }
    // 컴패니언 자산 빌드 + 한도 초과 split — bundled-split-helpers.ts로 추출
    const rawC = companions[idx - 1];
    // 축 B — 같은 주택에 산 기간이라 주 자산 값을 승계한다. 컴패니언에는 거주 입력칸이 없다. 부수토지는 `buildCompanionEngineInputs`가 맡는다.
    const inherited =
      rawC.residencePeriodMonths === undefined && isFullFractionalBundle && rawC.landNature !== "appurtenant_to_housing" && engineInput.residencePeriodMonths !== undefined
        ? inheritedShareResidenceMonths(engineInput.residencePeriodMonths, rawC, data)
        : undefined;
    // 종전 · 신축주택 거주를 나눠 보낸 재개발 지분은 그 값을 읽는다(승계 값은 쓰지 않는다).
    const redevSplit = rawC.redevelopment?.priorHouseResidenceMonths !== undefined || rawC.redevelopment?.newHouseResidenceMonths !== undefined;
    const spouseShare = inherited !== undefined && !redevSplit ? splitInheritedSpouseShareResidence(inherited, rawC.carryoverTaxation, data.transferDate) : undefined;
    // 함께양도 묶음의 지분 컴패니언(apportioned) — 물건 전체 양도가액을 안분액 ÷ 지분율로 채운다(12억 분모).
    const c = {
      ...rawC,
      totalPropertyTransferPrice: shareWholePropertyPrice(
        rawC.totalPropertyTransferPrice, rawC.ownershipRatio, a.allocatedSalePrice, isFullFractionalBundle,
      ),
      residencePeriodMonths: rawC.residencePeriodMonths ?? spouseShare?.residencePeriodMonths ?? inherited,
      ...(spouseShare && rawC.carryoverTaxation
        ? { carryoverTaxation: { ...rawC.carryoverTaxation, donorPriorHouseholdResidenceMonths: spouseShare.donorPriorHouseholdResidenceMonths } }
        : {}),
    };
    const built = buildCompanionEngineInputs(c, a, {
      primaryCtxForSplit,
      transferDate,
      primaryAcquisitionCause: data.acquisitionCause,
      primaryEngineInput: {
        householdHousingCount: engineInput.householdHousingCount,
        rosterOnPrimaryAsset: (engineInput.houses?.length ?? 0) > 0, // SR1225-79
        // 세대 단위 — 컴패니언 주택도 §89②·§104⑦ 판정을 받아야 한다(R-5).
        presaleRights: engineInput.presaleRights,
        rightThreeYearException: engineInput.rightThreeYearException,
        // 축 B 지분 카드 전용 사실(주택 지분 판정 사실·세는 대상 제외) — 같은 물건이라 주 카드와 같은 사실이다(#11 별건).
        ...(isFullFractionalBundle
          ? {
              shareHouseFacts: Object.fromEntries(SHARE_HOUSE_FACT_KEYS.map((k) => [k, engineInput[k]])) as ShareHouseFacts,
              shareCountExclusion: {
                reductions: engineInput.reductions.filter((r) => ROW_COUNT_EXCLUSION_TYPES.has(r.type)),
                generalHouseAcquisitionDate: resolveHceGeneralHouseAcquisitionDate(engineInput),
              },
              onShareMixedRentalNotices: (n: string[]) => mixedRentalNotices.push(...n),
            }
          : {}),
        // 입주권 컴패니언 카드의 §89①4호 판정 사실(세대 단위) — 축 B(같은 물건)뿐 아니라 함께 양도(다른 물건)에도 싣는다.
        //   같은 세대·같은 양도일이라 주 카드와 같은 사실을 본다(`companion-right-4ho-open.plan.md` §4). 입주권이 아닌 컴패니언은 주입 쪽이 거른다.
        oneRightHouseholdFacts: {
          householdRightCount: engineInput.householdRightCount,
          householdNoPresaleRightsConfirmed: engineInput.householdNoPresaleRightsConfirmed,
          houses: engineInput.houses,
          sellingHouseId: engineInput.sellingHouseId,
          marriageMerge: engineInput.marriageMerge,
          parentalCareMerge: engineInput.parentalCareMerge,
          isFirstTransferredInMerge: engineInput.isFirstTransferredInMerge,
          contestedRightSaleParentalCareMergeApply: engineInput.contestedRightSaleParentalCareMergeApply,
        },
        isRegulatedArea: engineInput.isRegulatedArea,
        wasRegulatedAtAcquisition: engineInput.wasRegulatedAtAcquisition,
        // §104①4호 단서(영 §167의6) — 세대 단위, 컴패니언 분양권도 같은 사실을 본다.
        presaleRightNoOtherRight: engineInput.presaleRightNoOtherRight,
        presaleRightAgeOrSpouseMet: engineInput.presaleRightAgeOrSpouseMet,
        // 부수토지 컴패니언 전용 상속값 (F12) — 세대 단위 3값과 같은 층위.
        residencePeriodMonths: engineInput.residencePeriodMonths,
        propertyType: engineInput.propertyType,
        buildingFootprintArea: engineInput.buildingFootprintArea,
        isUrbanArea: engineInput.isUrbanArea,
        appurtenantLandZone: engineInput.appurtenantLandZone,
        // G1 역방향 — 부수토지 컴패니언의 짝 주택은 함께 양도 주택이다(배율 분리·거주기간 상속).
        ...(reverseUnit ? reverseUnitHouseFacts(reverseUnit) : {}),
      },
      bundledSaleMode: data.bundledSaleMode,
      appurtenantLimitShare,
      adjustedAcqPrice: adjustedAcq.get(c.assetId)?.price,
      /**
       * ⑭ 겸용 컴패니언 서브엔진 컨텍스트 — **`| null`이라 명시가 강제된다**.
       *
       * `globals`는 `MixedUseAssetInputSources`에서 파생된 타입이라, leaf에 폼-전역 필드가
       * 늘면 여기서 컴파일이 실패한다. 손으로 나열한 목록이었다면 조용히 누락됐을 축이다.
       * ⚠️ 날짜를 갖는 값은 전부 `engineInput` 변환본이다(Zod 출력은 string).
       */
      mixedUseCtx,
      onGbDetail,
      onGbCarryoverUnit,
      isAxisB: isFullFractionalBundle,
      onMixedBgDetail,
      onMixedNblNotices: (n) => mixedRentalNotices.push(...n), // NBL2611-C5
      onMixedSkippedDeduction,
      onMixedSellingStd,
      // D2-R1 — 아래 두 덮어쓰기가 카드에 실을 세대 사실을 겸용 서브엔진도 본다(§155② · §155⑥⑦⑧)
      mixedHouseholdFacts:
        (reverseUnit && c.assetId === reverseUnit.houseAssetId) || (!reverseUnit && data.householdFactsCompanionAssetId === c.assetId) ? engineInput : undefined,
    });
    if (reverseUnit && c.assetId === reverseUnit.houseAssetId) return built.map((it) => asReverseUnitHouse(it, reverseUnit, engineInput));
    // NH-14 후속 — 첫 자산이 주택이 아닌데 이 주택이 세대·주택 현황의 기준 자산이면(④가 id를 싣는다) 본문 최상위 세대 사실은 이 주택의 것이다.
    //   G1 짝 주택과 같은 목록이되 소재지·§154① 단서는 뺀다(독립 토지와 소재지가 다르고, 단서는 첫 자산 거주 섹션 입력 — 계획서 §4).
    if (!reverseUnit && data.householdFactsCompanionAssetId === c.assetId) return built.map((it) => asHouseholdFactsCompanionHouse(it, engineInput));
    return built;
  };
  // 한 자산에서 펼친 카드는 같은 묶음이다(`orderGroup` — 순서 키의 자산 번호). 일반건물은 묶음 안 기본공제 순서도 단건과 같게 한다.
  const itemsRaw: TransferTaxItemInput[] = apportioned.flatMap((a, idx) => {
    const isGb = (a.assetId === "primary" ? data.propertyType : companions[idx - 1]?.assetKind) === "general_building";
    return buildItems(a, idx).map((it) => ({ ...it, orderGroup: a.assetId, ...(isGb ? { orderByPartIncome: true } : {}) }));
  });

  // 축 B(같은 물건 지분 분할 — 한 사람이 나눠 취득해 전부 양도)는 서버가 다자산 구성에서 도출해 표시한다(#11 — 공유와 구별).
  const markSole = (it: TransferTaxItemInput): TransferTaxItemInput =>
    isFullFractionalBundle ? { ...it, soleSplitAcquisition: true } : it;
  // SR1225-60 — 기준시가 안분 방식의 양도가액은 입력값이 아니다(전액 수용이어도 보상액 합계와 다르다).
  const markApportioned = (it: TransferTaxItemInput): TransferTaxItemInput =>
    isActualMode || isFullFractionalBundle ? it : { ...it, transferPriceApportioned: true };
  const items: TransferTaxItemInput[] = itemsRaw.map(markSole).map(markApportioned).map((it) => withMixedCardSellingStd(it, mixedSellingStd));
  const gbCarryoverUnits = toGbCarryoverUnits(gbCarryoverDrafts, items, markSole);

  // (6) 다건 엔진 호출
  const aggregateInput: AggregateTransferInput = {
      taxYear: transferDate.getUTCFullYear(),
      properties: items,
      annualBasicDeductionUsed: data.annualBasicDeductionUsed,
      priorReductionUsage: data.priorReductionUsage ?? [],
      // [A1] 신고서 단위 수정신고·경정청구 — engineInput.amendment는 상단(:308~)에서 Date 변환 완료.
      amendment: engineInput.amendment,
      /**
       * 🔴 G-02: 신고서 단위 신고불성실·납부지연 가산세 (국세기본법 §47의2~§47의4).
       *
       * 종전에는 이 두 필드를 넘기지 않아 **일괄양도에서 가산세가 항상 0원**이었다.
       * 아래 (7)의 2-pass(`:551~`)는 단건 경로 전용이고 이 분기는 그 앞에서 반환하므로,
       * 결정세액 주입은 aggregate가 자체적으로 수행한다(`transfer-tax-aggregate.ts:461~`).
       * 형제 분기는 이미 배선돼 있다 — mixedUse `:404`, GB `:493`.
       */
      filingPenaltyDetails: engineInput.filingPenaltyDetails,
      delayedPaymentDetails: engineInput.delayedPaymentDetails,
      /**
       * ⑭ 축 B × 부담부증여 — 물건 전체 §159를 **1회** 계산해 표시용으로 담는다.
       * 카드별 breakdown을 합치면 증여세가 쪼개진다(집계 M-0.5 주석의 표 참조).
       */
      // 물건 전체 info는 첫 자산의 산정 방식을 쓴다 — 첫 자산이 일반건물 부담부증여 × 이월과세 K-6/K-7이면 그 방식은 당초 증여자 쪽이라
      // 양도인 기준(B)으로 읽어야 계산된다(단건 F27 B와 같은 leaf). A가 채택되면 명세 취득 열은 자산별 합으로 바뀐다(`withCardAcquisitions`).
      burdenedGiftWholeInfo:
        data.burdenedGiftWholeInfo && gbCarryoverDrafts.some((d) => d.assetId === "primary")
          ? toTransferorBasisInfo(data.burdenedGiftWholeInfo)
          : data.burdenedGiftWholeInfo,
      burdenedGiftDate: data.burdenedGiftWholeInfo ? transferDate : undefined,
      /**
       * 일괄양도는 모든 자산의 양도일이 같다 — 어느 자산에 기본공제해도 세액이 같으면 한계세율 높은 자산 → 자산 번호
       * (주 자산 = 자산 1, 이어서 화면 순서)로 정한다(2026-10-16 사용자 결정). 기본값 propertyId 순은 `primary`가
       * `asset-…`보다 늘 뒤이고 함께 양도 자산끼리는 생성 시각 순이다.
       */
      sameDayEqualTaxOrder: "marginalRateThenAssetNumber",
  };
  // 양도일과 같은 날 취득한 권리를 보유로 세면 어느 자산의 결론이 달라질 때만 확인 필요를 싣는다(코드 리뷰 결정 #1) — 단건과 같은 고지.
  const calc = calculateTransferTaxAggregateWithUnits(aggregateInput, rates, undefined, gbCarryoverUnits);
  const aggregated = aggregateWithSameDayRightWarning(
    engineInput,
    calc.result,
    items,
    // A 카드도 같은 변환을 받아야 같은 사실로 비교된다.
    (heldItems) =>
      calculateTransferTaxAggregateWithUnits(
        { ...aggregateInput, properties: heldItems },
        rates,
        undefined,
        gbCarryoverUnits.map((u) => ({ ...u, cardsA: withSameDayRightsHeldOnItems(engineInput, u.cardsA) })),
      ).result,
  );

  // 주택 카드의 단건 엔진이 이미 낸 문장(0061 — `[자산명]` 접두)은 다시 싣지 않는다.
  for (const notice of mixedRentalNotices) {
    if (!aggregated.warnings.some((w) => w.includes(notice))) aggregated.warnings.push(notice);
  }
  // D1-V8 — 그 자산의 카드가 스스로 낸 조문(과세분이 있는 주택 카드)은 겹쳐 싣지 않는다.
  for (const [assetId, notice] of mixedSkippedDeductions) {
    const article = notice.replace(/^\[.*?\] /, "").split(" — ")[0];
    const cards = aggregated.properties.filter((p) => p.propertyId.endsWith(`#${assetId}`));
    if (!cards.some((p) => p.steps.some((s) => s.label.startsWith(article)))) aggregated.warnings.push(notice);
  }
  // 일반건물 부담부증여 × 본인 신축 §114조의2 가산세가 붙었으면 고지(Q-14) — 단건(`runActualGeneralBuildingOnce`)과 같은 문구·같은 조건.
  //   전 자산 부담부증여 묶음에서 카드의 `penaltyAxis`는 GB 부담부증여 카드만 싣는다(일반 양도 GB 카드의 감정 신호는 혼합 묶음이라 ⑧이 막는다).
  if (isAllBurdenedGift && items.some((it) => it.penaltyAxis) && !aggregated.warnings.includes(GB_BG_SELF_BUILT_NOTICE)) {
    aggregated.warnings.push(GB_BG_SELF_BUILT_NOTICE);
  }
  // 함께 양도(다른 물건) 묶음 안 조합원입주권의 §89①4호 — 정면 해석례 없는 판단(보유 해당 여부 · 12억 기준)을 쓴 사실을 고지한다. 축 B는 제외.
  if (!isFullFractionalBundle) {
    const primaryIsRight = engineInput.redevelopment?.subject === "right";
    const rightNotices = bundledRightExemptionNotices(
      [
        {
          isRight: primaryIsRight,
          declaredEligible: primaryIsRight && engineInput.redevelopment?.exemptionEligibleAtApproval === true,
          isOtherHouse: !primaryIsRight && (isOneHouseExemptionAsset(engineInput.propertyType) || engineInput.propertyType === "mixed-use-house"),
        },
        ...companions.map((c) => ({
          isRight: c.assetKind === "right_to_move_in",
          declaredEligible: c.assetKind === "right_to_move_in" && c.redevelopment?.exemptionEligibleAtApproval === true,
          isOtherHouse: isOneHouseExemptionAsset(c.assetKind),
        })),
      ],
      aggregated,
    );
    for (const n of rightNotices) if (!aggregated.warnings.includes(n)) aggregated.warnings.push(n);
    // 두 번째 이후 주택은 증여·상속 취득 경위(집행기준 104-0-10)를 묻지 않아 위기 취득 특례가 그대로 남는다 — 그 사실을 고지한다(세액 불변).
    for (const n of bundledCrisisOriginNotices(companions, aggregated)) if (!aggregated.warnings.includes(n)) aggregated.warnings.push(n);
  }
  // 늦게 취득한 지분 — 비과세 보유·거주 요건을 지분별로 판정했다(사전-2022-법규재산-1097). 매매 추가 지분의 공제율 기산은 정면 해석을 확인하지 못해 고지한다
  // (`axis-b-share-residence-overcount.plan.md` Q-3 a → `mokdong-share-followups.plan.md` Q-3 a로 문구 정정).
  if (
    isFullFractionalBundle &&
    (isOneHouseExemptionAsset(engineInput.propertyType) || engineInput.propertyType === "mixed-use-house") &&
    (engineInput.residencePeriodMonths ?? 0) > 0 &&
    data.isOneHousehold === true &&
    companions.some((c) => shareStartsLaterThanPrimary(c, data))
  ) {
    aggregated.warnings.push(AXIS_B_LATER_SHARE_RESIDENCE_NOTICE);
  }
  if (isFullFractionalBundle) aggregated.warnings.push(...earlierShareResidenceNotices(companions, data, items, aggregated));
  // 늦게 취득한 지분 — 중과 배제의 보유·취득 요건을 그 지분 취득일로 판정했다(`axis-b-late-share-surcharge-and-rhe-dead-end.plan.md` Q-A2 a).
  //   조정대상지역 2주택 이상으로 중과 판정을 받은 카드에만 — 그 밖에는 이 판정이 결론에 닿지 않는다.
  if (isFullFractionalBundle) {
    const laterShareIds = new Set(items.filter((it) => it.houses?.length && it.acquisitionDate > acquisitionDate).map((it) => it.propertyId));
    if (
      aggregated.properties.some(
        (p) => laterShareIds.has(p.propertyId) && p.multiHouseSurchargeDetail?.isRegulatedAtTransfer && p.multiHouseSurchargeDetail.effectiveHouseCount >= 2,
      )
    ) {
      aggregated.warnings.push(AXIS_B_LATER_SHARE_SURCHARGE_NOTICE);
    }
  }
  attachGbCarryoverUnits(calc, aggregated, gbCarryoverDrafts, gbCarryoverUnits, gbDetailsByAsset);
  if (Object.keys(gbDetailsByAsset).length > 0) aggregated.generalBuildingDetailsByAsset = gbDetailsByAsset;
  if (Object.keys(mixedBgDetailsByAsset).length > 0) {
    aggregated.mixedUseBgDetailsByAsset = mixedBgDetailsByAsset;
    for (const d of Object.values(mixedBgDetailsByAsset)) {
      for (const n of d.bundleNotices ?? []) if (!aggregated.warnings.includes(n)) aggregated.warnings.push(n);
    }
  }

  return {
    mode: "bundled" as const,
    apportionment: { ...apportionment, apportioned },
    aggregated,
    /**
     * 축 B(지분 분할 취득) × 부담부증여 — **물건 전체 기준 §159 1건**.
     *
     * 결과뷰(`BundledAllocationCard`)에 이미 §159 명세 카드와 증여세 신고서 양식이
     * 배선돼 있다(일반건물 부담부증여 경로가 쓰던 슬롯) — **같은 슬롯을 재사용**한다.
     * 양도세는 카드별 결과의 합이고, 이 값은 채무비율·증여세처럼 **물건 단위로 하나**인
     * 항목만 담는다(집계 M-0.5).
     */
    ...(aggregated.burdenedGift
      ? { transferBurdenedGiftBreakdown: aggregated.burdenedGift }
      : {}),
  };
}
