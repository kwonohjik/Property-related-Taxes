/**
 * ⑭ Route handler — Zod 검증 통과 데이터 → 단건 엔진 input 매핑
 *
 * route.ts 800줄 정책에 따라 분리(2026-08-04, Phase A-0).
 *
 * ⚠️ **14 동기화 지점 ⑭**다 — 여기에 필드를 빠뜨리면 TypeScript가 잡지 못하고
 *    Zod를 통과한 값이 엔진에 도달하지 않는다(침묵 strip). 신규 필드 추가 시
 *    ⑫(Zod 정의) · ⑬(body spread) · ⑭(이 파일) 3계층을 grep으로 자가 점검할 것.
 *    루트 CLAUDE.md "Definition of Done — 14개 동기화 지점".
 *
 * Date 변환은 호출부(route.ts)가 `toDate`로 끝낸 값을 인자로 받는다 —
 * 이 모듈은 `toOptionalDate`만 자체 호출한다(`lib/api/date-coerce.ts` 필수 경로).
 */
import { toEngineParcels } from "./route-parcels";
import { toEngineAppurtenantExcessFacts } from "@/lib/api/appurtenant-excess-coerce";
import { toEngineOneHouseExemptionProviso } from "@/lib/api/exemption-proviso-coerce";
import { toEngineFinalHouseRestart } from "@/lib/api/final-house-restart-coerce";
import type { z } from "zod";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { toDate, toOptionalDate } from "@/lib/api/date-coerce";
import { toEngineCarryoverTaxation } from "@/lib/api/carryover-engine-input";
import { toEngineLandRebuild } from "@/lib/api/transfer-tax-schema-land-rebuild";
import { toEngineLandSameHousehold } from "@/lib/api/transfer-tax-schema-land-household";
import { mapTemporaryTwoHouseEraFacts } from "@/lib/api/temp-two-house-era-route-map";
import { mapGiftHouseholdBasis } from "@/lib/api/gift-household-basis-route-map";
import { mapReductionsToEngine } from "./route-reductions-mapper";
import { buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { buildNblEngineInputGiftBasis } from "@/lib/calc/non-business-land-request";
import {
  mapHousesToEngine,
  mapGracePeriodToEngine,
  mapPresaleRightsToEngine,
  mapSameDayPresaleRightsToEngine,
  householdNoPresaleRightsConfirmedAtTransfer,
} from "@/lib/api/transfer-route-multi-house";
import { mapSpecialHouseExclusionsToEngine } from "@/lib/api/transfer-route-multi-house";
import { toEngineSec163_9Inputs } from "./route-inherited-acquisition";
import { toEngineCommercialBuildingValuation } from "@/lib/api/commercial-valuation-coerce";
import { toRentalHousingExceptionEngineInput } from "./_rental-engine-input";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { composeSplitCarryover } from "@/lib/tax-engine/transfer-split-carryover-compose";

type ValidatedTransferInput = z.infer<typeof propertySchema>;

/** Zod 검증 데이터 + 변환 완료 Date → 단건 엔진 input. */
export function buildTransferEngineInput(
  data: ValidatedTransferInput,
  transferDate: Date,
  acquisitionDate: Date,
  assetContractDate: Date | undefined,
): TransferTaxInput {
  return {
    propertyType: data.propertyType,
    transferPrice: data.transferPrice,
    /** 지분 모드: 12억 안분 분모용 총 물건 양도가액 (단독 소유는 undefined) */
    totalPropertyTransferPrice: data.totalPropertyTransferPrice,
    transferDate,
    acquisitionPrice: data.acquisitionPrice,
    acquisitionDate,
    assetContractDate,
    expenses: data.expenses,
    /** §97② 단서 swap 분리 입력 — 미명시 시 undefined 유지 (swap 비활성, legacy expenses 사용) */
    capitalExpenditure: data.capitalExpenditure,
    transferExpense: data.transferExpense,
    /** §97③ 감가상각비 — 취득가액에서 공제. 미명시 시 undefined(종전과 동일) */
    depreciationAmount: data.depreciationAmount,
    useEstimatedAcquisition: data.useEstimatedAcquisition,
    standardPriceAtAcquisition: data.standardPriceAtAcquisition,
    standardPriceAtTransfer: data.standardPriceAtTransfer,
    // ⑭ 양도 주택의 양도 당시 기준시가 — 명부 없는 중과 판정 구성의 양도 주택 행(TS 미감지 strip 주의)
    sellingHouseStdPriceAtTransfer: data.sellingHouseStdPriceAtTransfer,
    // ⑭ §164⑧ 동일조정기간 환산 (TS 미감지 침묵 strip 주의 — 중첩 객체 통째 매핑).
    //    날짜 필드가 없어 coerceDates는 불요하다.
    sameAdjustmentPeriod: data.sameAdjustmentPeriod,
    // ⑭ §164⑨ 특례 (TS 미감지 침묵 strip 주의): 1호 per-sqm(가~다목)·2호 공매경락·1호 주택총액(라목)
    transferCause: data.transferCause,
    // ⑭ NBL2611-C4 — 배율 초과분 수용 의제·유예 사실(⑫ 스키마 `appurtenantExcessFacts`). 누락 시 침묵 strip.
    appurtenantExcessFacts: toEngineAppurtenantExcessFacts(data.appurtenantExcessFacts),
    standardPricePerSqmAtTransfer: data.standardPricePerSqmAtTransfer,
    transferArea: data.transferArea,
    compensationPerSqm: data.compensationPerSqm, compensationBasisStdPrice: data.compensationBasisStdPrice,
    isAuctionTransfer: data.isAuctionTransfer, auctionPrice: data.auctionPrice, // 2호
    housingCompensationTotal: data.housingCompensationTotal, housingCompensationBasisTotal: data.housingCompensationBasisTotal, // 1호 주택총액
    splitLandCompensationTotal: data.splitLandCompensationTotal, splitLandCompensationBasisTotal: data.splitLandCompensationBasisTotal, // 1호 건물 split 토지분(P6)
    householdHousingCount: data.householdHousingCount,
    // ⑭ §104①4호 단서(영 §167의6 1·2호) — presale_right 전용(TS 미감지 침묵 strip 주의)
    presaleRightNoOtherRight: data.presaleRightNoOtherRight,
    presaleRightAgeOrSpouseMet: data.presaleRightAgeOrSpouseMet,
    // ⑭ 사례 36 §89①4호 가목 1세대1입주권 비과세 — 조합원입주권 보유 수 (TypeScript 미감지 영역)
    // optional: right_to_move_in 이외 자산 유형에서는 미전달 → 엔진 fallback (householdRightCount ?? 0)
    householdRightCount: data.householdRightCount,
    residencePeriodMonths: data.residencePeriodMonths,
    // ⑭ I-07 — 거주 구간 string → Date(date-coerce)
    residenceIntervals: data.residenceIntervals?.map((iv, i) => ({
      start: toDate(iv.start, `residenceIntervals.${i}.start`),
      end: toDate(iv.end, `residenceIntervals.${i}.end`),
    })),
    isRegulatedArea: data.isRegulatedArea,
    wasRegulatedAtAcquisition: data.wasRegulatedAtAcquisition,
    // ⑭ 법정동코드 — Zod 통과 시 string(10), 미제공 시 undefined (Date 변환 불필요)
    regionCode: data.regionCode,
    regionInDesignatedDistrict: data.regionInDesignatedDistrict,
    isUnregistered: data.isUnregistered,
    isNonBusinessLand: data.isNonBusinessLand,
    // ⑭ 지정지역 선언 — 비사업용 토지 8호 유예 판정(양도 2009.3.16.~2015.12.31.). 미전달 = 모름.
    isDesignatedArea: data.isDesignatedArea,
    // ⑭ §77 농특세 비과세 판정(농특세령 §4①1호) — 미전달 시 엔진이 과세로 처리한다.
    isSelfCultivatedExpropriatedLand: data.isSelfCultivatedExpropriatedLand,
    isSuccessorRightToMoveIn: data.isSuccessorRightToMoveIn,
    acquisitionCause: data.acquisitionCause,
    decedentAcquisitionDate: toOptionalDate(data.decedentAcquisitionDate),
    nonHeirBequest: data.nonHeirBequest,
    // ⑭ US-07 — 상속일 때만 읽는다(엔진도 같은 게이트)
    inheritedPresaleCompletedByHeir: data.acquisitionCause === "inheritance" ? data.inheritedPresaleCompletedByHeir : undefined,
    longResidenceFacts: data.longResidenceFacts, // ⑭ §103① 단서 요건 답
    filedFrom2027: data.filedFrom2027, // ⑭ 부칙 §14② 신고 시기
    surchargeReliefHouse: data.surchargeReliefHouse, // ⑭ §104⑧ 완화 대상 답
    decedentSameHouseholdBeforeInheritance: data.decedentSameHouseholdBeforeInheritance,
    decedentCohabitationHoldingStartDate: toOptionalDate(data.decedentCohabitationHoldingStartDate),
    decedentCohabitationResidenceMonths: data.decedentCohabitationResidenceMonths,
    // ⑭ 비주택 → 주택 용도변경 §95⑤·⑥ — 날짜만 Date로, 절사 개월은 number 그대로.
    nonHousingToHousingConversion: data.nonHousingToHousingConversion
      ? {
          residentialUseStartDate: toDate(
            data.nonHousingToHousingConversion.residentialUseStartDate,
            "nonHousingToHousingConversion.residentialUseStartDate",
          ),
          residenceMonthsTrimmed: data.nonHousingToHousingConversion.residenceMonthsTrimmed,
        }
      : undefined,
    donorAcquisitionDate: toOptionalDate(data.donorAcquisitionDate),
    // ⑭ 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10) — 증여 당시 증여자 세대. `giftHouseholdBasis`(1주택 판정 축)와 별개 사실이라 최상위 입력으로 싣는다. 다건 route도 같은 값을 싣는다.
    giftDonorHouseholdAtGift: data.giftDonorHouseholdAtGift,
    // ⑭ 결정 #38 — 증여받은 주택의 증여자와 같은 세대 사실. 다건 route도 같은 함수를 쓴다(#38-3). **답한 경우에만** 만든다 —
    //    칸이 없는 경로(계산기 D2 등)는 미전송이고, 그때는 종전 판정(증여일 기준)에 엔진이 확인 필요를 고지한다.
    //    결정 #38-6 — 증여자 사망·이혼 후 재결합은 「계속 같은 세대」를 묻지 않고(미전송) 통산 없이 계산하며 엔진이 확인 필요를 고지한다.
    giftHouseholdBasis: mapGiftHouseholdBasis({
      acquisitionCause: data.acquisitionCause,
      acquisitionDate: data.acquisitionDate,
      donorAcquisitionDate: data.donorAcquisitionDate,
      giftSameHouseholdContinuous: data.giftSameHouseholdContinuous,
      giftHouseholdHoldingStartDate: data.giftHouseholdHoldingStartDate,
      giftPriorHouseholdResidenceMonths: data.giftPriorHouseholdResidenceMonths,
      giftDonorDeceased: data.giftDonorDeceased,
      giftRejoinedAfterDivorce: data.giftRejoinedAfterDivorce,
      giftDonorRelation: data.giftDonorRelation, // MHS2612-MS-02 — 중과 메뉴 이월과세 반사실(1주택 판정은 읽지 않음)
    }),
    // ⑭ 이월과세 §97의2 — spread + 일자만 덮어쓰기(근거·주의는 `lib/api/carryover-engine-input.ts` 머리주석).
    carryoverTaxation: toEngineCarryoverTaxation(data.carryoverTaxation, "carryoverTaxation"),
    isOneHousehold: data.isOneHousehold,
    temporaryTwoHouse: data.temporaryTwoHouse ? toEngineTemporaryTwoHouse(data.temporaryTwoHouse, "temporaryTwoHouse") : undefined,
    // ⑭ 판정 메뉴 전용(D-79 안 A) — 양론 반대 입장 §155① 짝. 같은 변환 · null(짝 없음)은 그대로 전달한다.
    contestedTemporaryTwoHouse:
      data.contestedTemporaryTwoHouse === null
        ? null
        : data.contestedTemporaryTwoHouse
          ? toEngineTemporaryTwoHouse(data.contestedTemporaryTwoHouse, "contestedTemporaryTwoHouse")
          : undefined,
    // ⑭ 판정 메뉴 전용(D-79 C1 변형) — 양론 C1 반대 입장 §155① 짝. 위와 같은 변환.
    contestedGiftedInheritedTemporaryTwoHouse:
      data.contestedGiftedInheritedTemporaryTwoHouse === null
        ? null
        : data.contestedGiftedInheritedTemporaryTwoHouse
          ? toEngineTemporaryTwoHouse(data.contestedGiftedInheritedTemporaryTwoHouse, "contestedGiftedInheritedTemporaryTwoHouse")
          : undefined,
    // ⑭ §155⑧ — resolvedDate는 string이라 Date 변환 필수. 해소일 ↔ 「양도일 현재 미해소」 택일(⑫ 검증, #31) — 미해소 선택도 전달한다.
    unavoidableOutsideCapitalHouse: data.unavoidableOutsideCapitalHouse
      ? {
          reason: data.unavoidableOutsideCapitalHouse.reason,
          resolvedDate: toOptionalDate(data.unavoidableOutsideCapitalHouse.resolvedDate),
          unresolvedAtTransfer: data.unavoidableOutsideCapitalHouse.unresolvedAtTransfer,
          houseId: data.unavoidableOutsideCapitalHouse.houseId,
          regionCode: data.unavoidableOutsideCapitalHouse.regionCode,
        }
      : undefined,
    // ⑭ §155⑦ — acquisitionDate만 Date 변환 대상. 나머지는 boolean·number라 그대로 통과.
    ruralHouse: data.ruralHouse
      ? {
          ...data.ruralHouse,
          acquisitionDate: toOptionalDate(data.ruralHouse.acquisitionDate),
        }
      : undefined,
    // ⑭ §156의2⑤ 대체주택 비과세 특례 — string 일자 → Date 변환 (date-coerce)
    replacementHouse: data.replacementHouse
      ? {
          businessApprovalDate: toDate(data.replacementHouse.businessApprovalDate, "replacementHouse.businessApprovalDate"),
          completionDate: toOptionalDate(data.replacementHouse.completionDate),
          soldBeforeCompletion: data.replacementHouse.soldBeforeCompletion,
          replacementResidenceMonths: data.replacementHouse.replacementResidenceMonths,
          willResideNewHouse: data.replacementHouse.willResideNewHouse,
        }
      : undefined,
    /**
     * ⑭ §89② 3년 초과 예외 — `completionDate`만 string → Date 변환한다.
     * ⚠️ `kind`를 보고 갈라야 한다 — `delay`·`none` 갈래에는 날짜가 없다.
     *    통째로 spread하면 `Date < string` 비교가 조용히 false가 되는 함정에 걸린다
     *    (memory `feedback_api_zod_schema_sync` · `lib/api/date-coerce.ts` 규약).
     */
    rightThreeYearException:
      data.rightThreeYearException === undefined
        ? undefined
        : data.rightThreeYearException.kind === "new_house"
          ? {
              ...data.rightThreeYearException,
              completionDate: toDate(
                data.rightThreeYearException.completionDate,
                "rightThreeYearException.completionDate",
              ),
            }
          : data.rightThreeYearException,
    /**
     * ⑭ §89② 합가 예외 — 날짜 필드가 없어 그대로 넘긴다(합가일은 `marriageMerge`·
     * `parentalCareMerge`가 이미 변환한다).
     */
    mergedHouseholdFirstHouse: data.mergedHouseholdFirstHouse,
    // ⑭ §155⑥1호 문화유산 주택 — boolean이라 그대로 통과.
    culturalHeritageHouse: data.culturalHeritageHouse,
    culturalHeritageHouseId: data.culturalHeritageHouseId,
    /**
     * ⑭ §155의2 장기저당담보주택 — `contractDate`만 string → Date 변환 대상.
     *
     * 🔴 통째로 spread하면 `contractDate`가 **string인 채로** 엔진에 들어간다. 엔진은
     *    `contractDate.getFullYear()`를 부르지 않고 **날짜 비교만** 하므로 조용히 틀린 답이
     *    나온다(`Date < string` silent false — `lib/api/date-coerce.ts` 규약).
     *    ⇒ 명시 변환 후 나머지 필드를 **하나씩** 옮긴다.
     */
    longTermMortgageHouse: data.longTermMortgageHouse
      ? {
          contractDate: toDate(
            data.longTermMortgageHouse.contractDate,
            "longTermMortgageHouse.contractDate",
          ),
          borrowerAgeAtContract: data.longTermMortgageHouse.borrowerAgeAtContract,
          contractYears: data.longTermMortgageHouse.contractYears,
          maturityLumpSumRepayment: data.longTermMortgageHouse.maturityLumpSumRepayment,
          transferredBeforeMaturity: data.longTermMortgageHouse.transferredBeforeMaturity,
          isTransferredHouseMortgaged: data.longTermMortgageHouse.isTransferredHouseMortgaged,
          parentalCareMerge: data.longTermMortgageHouse.parentalCareMerge,
        }
      : undefined,
    /**
     * ⑭ §89①4호 1세대1입주권 **판정 사실** (P4-3b).
     *
     * 🔴 `otherHouseAcquisitionDate`는 **반드시 Date로** 바꾼다 — 엔진이
     *    `input.transferDate <= deadline`으로 3년 요건을 잰다. string이 그대로 도달하면
     *    `Date <= string` 비교가 **조용히 false**가 되어 나목이 통째로 사라진다.
     */
    oneRightExemptionFacts: data.oneRightExemptionFacts
      ? {
          eligibleAtApproval: data.oneRightExemptionFacts.eligibleAtApproval,
          otherHouseAcquisitionDate: toOptionalDate(
            data.oneRightExemptionFacts.otherHouseAcquisitionDate,
          ),
          // 문자열 enum이라 변환 없이 그대로 — 빠지면 사유가 있어도 나목이 조용히 불성립한다(S05-4).
          otherHouseDisposalDelayReason: data.oneRightExemptionFacts.otherHouseDisposalDelayReason,
          // ⑭ 나목 ⑱ 「그 방법으로 양도」(D-06) — boolean이라 그대로.
          otherHouseDisposalDelayDisposedByThatMethod: data.oneRightExemptionFacts.otherHouseDisposalDelayDisposedByThatMethod,
          // E-3 후속 — 분양권 요건 연혁(인가일 < 2022-01-01이면 종전 규정). 같은 이유로 Date 변환 필수.
          approvalDate: toOptionalDate(data.oneRightExemptionFacts.approvalDate),
          // #13 — 토지 출자 게이트(`landContributionBlocksOneRight`)가 판정 메뉴 상자에서도 돌게 한다. enum·boolean이라 변환 없음.
          originalAssetType: data.oneRightExemptionFacts.originalAssetType,
          landHouseholdOwnedBuilding: data.oneRightExemptionFacts.landHouseholdOwnedBuilding,
        }
      : undefined,
    // ⑭ §155의3 상생임대주택 — `winWinContractDate`만 Date 변환(2021-12-20~2026-12-31 창 판정에 쓰인다).
    //   `winWinLeaseEndDate`도 2026 개정(제36737호) 양도기한 산정에 Date가 필요해 같이 변환한다.
    // ⑭ §154⑧1호 자가 재건축 · 원조합원 기존주택 — Date 변환
    selfRebuiltHouse: data.selfRebuiltHouse
      ? {
          previousAcquisitionDate: toDate(data.selfRebuiltHouse.previousAcquisitionDate, "selfRebuiltHouse.previousAcquisitionDate"),
          originalMember: data.selfRebuiltHouse.originalMember,
          demolitionDate: toOptionalDate(data.selfRebuiltHouse.demolitionDate),
          previousResidenceMonths: data.selfRebuiltHouse.previousResidenceMonths,
        }
      : undefined,
    winWinRentalHouse: data.winWinRentalHouse
      ? {
          winWinContractDate: toDate(
            data.winWinRentalHouse.winWinContractDate,
            "winWinRentalHouse.winWinContractDate",
          ),
          increaseRatePct: data.winWinRentalHouse.increaseRatePct,
          priorLeaseMonths: data.winWinRentalHouse.priorLeaseMonths,
          winWinLeaseMonths: data.winWinRentalHouse.winWinLeaseMonths,
          winWinLeaseEndDate: toOptionalDate(data.winWinRentalHouse.winWinLeaseEndDate),
        }
      : undefined,
    // 감면 매핑 — route-reductions-mapper.ts로 분리 (800줄 정책, 2026-06-11)
    reductions: mapReductionsToEngine(data.reductions, data.filedFrom2027),
    annualBasicDeductionUsed: data.annualBasicDeductionUsed,
    priorReductionUsage: data.priorReductionUsage ?? [],
    // P5 모드 2 (⑭): string 일자 → Date 변환 — 다건 route와 같은 leaf
    specialHouseExclusions: mapSpecialHouseExclusionsToEngine(data.specialHouseExclusions),
    // ⑭ NBL 정밀판정: raw 평면 → mapAssetToNblInput(nested + Date 일괄) 공용 헬퍼 (origin/master #223·#224)
    nonBusinessLandDetails: buildNblEngineInput(data.nonBusinessLandRaw),
    // ⑭ 이월과세 배제(시나리오 B) 채택 시 NBL 소유기간 기산은 수증일 — 같은 raw를 일반 증여로 다시 매핑(NBL2611-R23)
    nonBusinessLandDetailsIfCarryoverExcluded: buildNblEngineInputGiftBasis(data.nonBusinessLandRaw, data.carryoverTaxation?.giftRegistryDate),
    // ⑭ 다주택 중과 houses[]·presaleRights — Date 변환 + 9유형/P2 필드 매핑 헬퍼 (800줄 정책)
    houses: mapHousesToEngine(data.houses, data.transferDate),
    // 양도일 현재 보유분만(양도일 당일·이후 취득 권리는 제외 — 코드 리뷰 결정 #1). 같은 날 취득분은 확인 필요 고지용으로 따로 싣는다.
    presaleRights: mapPresaleRightsToEngine(data.presaleRights, data.transferDate),
    sameDayAcquiredPresaleRights: mapSameDayPresaleRightsToEngine(data.presaleRights, data.transferDate),
    undatedRightCount: data.undatedRightCount, // ⑭ SR1225-36 — 개수만 받은 권리(⑫가 명부 · 권리 목록과 함께 오는 것을 막는다)
    // ⑭ §89①4호 가·나목 분양권 게이트 — PR-D ⑧ 확인 echo (roster-required-other-assets §4-6).
    //   입력한 권리가 모두 양도일 이후 취득분이면 「없음」 확인을 다시 요구하지 않는다.
    householdNoPresaleRightsConfirmed: householdNoPresaleRightsConfirmedAtTransfer(
      data.presaleRights,
      data.transferDate,
      data.householdNoPresaleRightsConfirmed,
    ),
    sellingHouseId: data.sellingHouseId,
    gracePeriod: mapGracePeriodToEngine(data.gracePeriod),
    marriageMerge: data.marriageMerge
      ? {
          marriageDate: new Date(data.marriageMerge.marriageDate),
          // ⑭ MHS2612-MS-15 — 새 취득 응답은 그대로, 같은 날 먼저 양도 행 취득일은 date-coerce
          ...(data.marriageMerge.newAcquisitionSinceMarriage
            ? { newAcquisitionSinceMarriage: data.marriageMerge.newAcquisitionSinceMarriage }
            : {}),
          ...(data.marriageMerge.sameDayPriorAcquisitionDates?.length
            ? {
                sameDayPriorAcquisitionDates: data.marriageMerge.sameDayPriorAcquisitionDates.map((d) =>
                  toDate(d, "marriageMerge.sameDayPriorAcquisitionDates"),
                ),
              }
            : {}),
        }
      : undefined,
    parentalCareMerge: data.parentalCareMerge
      ? {
          mergeDate: new Date(data.parentalCareMerge.mergeDate),
          ...(data.parentalCareMerge.parentAge ? { parentAge: data.parentalCareMerge.parentAge } : {}),
        }
      : undefined,
    isFirstTransferredInMerge: data.isFirstTransferredInMerge,
    generalHouseGiftedFromDecedentWithin2yr: data.generalHouseGiftedFromDecedentWithin2yr,
    // ⑭ OH-12c·OH-12 — string 일자 → Date (date-coerce)
    generalHouseGiftDate: toOptionalDate(data.generalHouseGiftDate),
    generalHouseRightAtInheritance: data.generalHouseRightAtInheritance,
    inheritedRightChoiceWhenBothHeld: data.inheritedRightChoiceWhenBothHeld,
    // ⑭ 비거주자 — 판정 메뉴 전용 입력(date-coerce)
    transferorNonResidentAtTransfer: data.transferorNonResidentAtTransfer,
    // ⑭ 잔금 전 멸실 특약 — 판정 메뉴 전용 입력(date-coerce)
    demolishedBeforeBalance: data.demolishedBeforeBalance
      ? { contractDate: toDate(data.demolishedBeforeBalance.contractDate, "demolishedBeforeBalance.contractDate") }
      : undefined,
    // ⑭ 잔금 전 용도변경 특약 — 판정 메뉴 전용 입력(date-coerce)
    usageChangedBeforeBalance: data.usageChangedBeforeBalance
      ? { contractDate: toDate(data.usageChangedBeforeBalance.contractDate, "usageChangedBeforeBalance.contractDate") }
      : undefined,
    nonResidentHoldingPeriod: data.nonResidentHoldingPeriod
      ? {
          startDate: toOptionalDate(data.nonResidentHoldingPeriod.startDate),
          endDate: toDate(data.nonResidentHoldingPeriod.endDate, "nonResidentHoldingPeriod.endDate"),
          residedAtConversion: data.nonResidentHoldingPeriod.residedAtConversion,
        }
      : undefined,
    // ⑭ 주택 외 용도 사용 기간(집행기준 89-154-24) — 판정 메뉴 전용 입력(date-coerce)
    nonHousingUsePeriod: data.nonHousingUsePeriod
      ? {
          startDate: toDate(data.nonHousingUsePeriod.startDate, "nonHousingUsePeriod.startDate"),
          endDate: toDate(data.nonHousingUsePeriod.endDate, "nonHousingUsePeriod.endDate"),
        }
      : undefined,
    // ⑭ §154① 단서 — string 일자 → Date 변환 (date-coerce)
    oneHouseExemptionProviso: toEngineOneHouseExemptionProviso(data.oneHouseExemptionProviso),
    // ⑭ OH-22 §154⑤ 단서 처분 이력 — 날짜는 date-coerce(`toEngineFinalHouseRestart`)
    finalOneHouseRestart: toEngineFinalHouseRestart(data.finalOneHouseRestart),
    // [C7 수정] 신축/미분양 감면 정밀 입력
    newHousingDetails: data.newHousingDetails
      ? {
          ...data.newHousingDetails,
          acquisitionDate: new Date(data.newHousingDetails.acquisitionDate),
          transferDate: new Date(data.newHousingDetails.transferDate),
        }
      : undefined,
    // §114조의2 가산세 판정 필드
    acquisitionMethod: data.acquisitionMethod,
    appraisalValue: data.appraisalValue,
    // ⑭ 매매사례가액 추계(§176의2③1호) — salesCase 모드 시 엔진에 전달 (TypeScript 미감지 영역)
    similarSalesValue: data.similarSalesValue,
    // ⑭ 의제취득일 전 매수 영 §176조의2④ — 날짜만 Date로(⑫ 통과 후 여기서 빠지면 침묵 strip)
    preDeemedPurchase: data.preDeemedPurchase
      ? { ...data.preDeemedPurchase, originalAcquisitionDate: toDate(data.preDeemedPurchase.originalAcquisitionDate, "preDeemedPurchase.originalAcquisitionDate") }
      : undefined,
    isSelfBuilt: data.isSelfBuilt,
    buildingType: data.buildingType,
    constructionDate: toOptionalDate(data.constructionDate),
    extensionFloorArea: data.extensionFloorArea,
    // ⑭ Phase 2 증축 — 침묵 strip 방지 명시 매핑
    extensionStdPriceAtAcquisition: data.extensionStdPriceAtAcquisition,
    extensionAppraisalValue: data.extensionAppraisalValue,
    // ⑭ 일체 주택 본인 신축 × §114조의2 가산세 base 건물분(Q-12) — 누락 시 침묵 strip → 엔진이 입력 부재로 400(PR-4 이전에는 200 + 종전 전체 base). 중첩 객체에 Date 없음.
    selfBuiltHousing: data.selfBuiltHousing,
    // 토지/건물 취득일 분리 (선택)
    landAcquisitionDate: toOptionalDate(data.landAcquisitionDate),
    // §104②1·2호 토지 파트 통산 (G-4) — Date 변환 필수
    landAcquisitionCause: data.landAcquisitionCause,
    landDecedentAcquisitionDate: toOptionalDate(data.landDecedentAcquisitionDate),
    // D1-4 영 §163⑨ 단서 1호 — ②(영 §164④ 가액)와 일부 양도 사실. 엔진 split 파트가 max/차단
    landSec164Value: data.landSec164Value,
    landSec164ValueWhole: data.landSec164ValueWhole,
    isPartialAreaTransfer: data.isPartialAreaTransfer,
    // D2-4 영 §163⑨ 단서 2호 — 건물 몫 ②(영 §164⑦ 가액)와 주택 구분. 엔진 split 파트가 max/차단
    buildingSec164Value: data.buildingSec164Value,
    buildingHouseKind: data.buildingHouseKind,
    buildingBundledStdPrice: data.buildingBundledStdPrice,
    landHouseExisted: data.landHouseExisted,
    landHouseSec164Value: data.landHouseSec164Value,
    // 주택별 개별주택가격 최초공시일 — 영 §163⑨ 단서 2호 구간의 끝(자산 단위·D2-4·D1-H 공용). leaf가 YYYY-MM-DD 문자열로 비교한다
    houseFirstDisclosureDate: data.houseFirstDisclosureDate,
    landDonorAcquisitionDate: toOptionalDate(data.landDonorAcquisitionDate),
    // ⑭ 4289 — 건물 증여 전 동일세대 거주(D2 증여 호스트). 게이트·상한은 엔진 진입 leaf(`transfer-split-land-residence.ts`)가 막는다. 컴패니언은 매핑하지 않는다(⑫가 명시 거부).
    landPartDonorSameHousehold: data.landPartDonorSameHousehold,
    landPartPriorHouseholdResidenceMonths: data.landPartPriorHouseholdResidenceMonths,
    // ⑭ 역방향 — 토지를 건물보다 나중에 취득한 주택의 토지 보유기간 중 거주 개월(구간 입력 · ④가 계산). 게이트·상한은 엔진 진입 leaf(`transfer-land-holding-residence.ts`)가 막는다. 직접 입력은 없고 엔진이 보유 개월로 상한한다.
    landHoldingResidenceMonths: data.landHoldingResidenceMonths,
    // ⑭ 나중 취득 부수토지 거주요건의 토지 취득일 기준 조정대상지역 여부
    landWasRegulatedAtAcquisition: data.landWasRegulatedAtAcquisition,
    landSameHousehold: toEngineLandSameHousehold(data.landSameHousehold), // ⑭ 증여·상속 토지의 동일세대 사실
    // ⑭ 구주택 멸실·신축 통산(해석 (5)) — Date 변환은 공용 변환기. 컴패니언은 매핑하지 않는다(⑫가 명시 거부).
    landRebuildPriorHouse: toEngineLandRebuild(data.landRebuildPriorHouse),
    // ⑭ 주택 split 파트 이월과세(§97의2①) — 와이어(사건 1벌 + 파트 N벌) → 엔진 input. Date 변환·증여세 안분은 합성기가 한다(TypeScript 미감지 영역).
    // 컴패니언은 매핑하지 않는다(`bundled-split-helpers.ts`) — ⑫(leaf S0)가 컴패니언의 파트 이월과세를 명시 거부한다.
    ...composeSplitCarryover(data),
    landSplitMode: data.landSplitMode,
    // ⑭ 파트별 취득 모드 + 양도 분리 모드 — TypeScript 미감지 영역(엔진 명시 입력, §9 M2)
    landAcqMode: data.landAcqMode,
    buildingAcqMode: data.buildingAcqMode,
    isSeparateAcquisition: data.isSeparateAcquisition,
    // 개산공제(§163⑥) base 축소 — 기준시가는 raw, 엔진이 개산공제에서만 적용
    ownershipRatio: data.ownershipRatio,
    buildingStandardPriceAtAcquisition: data.buildingStandardPriceAtAcquisition,
    acqContractLandPrice: data.acqContractLandPrice,
    acqContractBuildingPrice: data.acqContractBuildingPrice,
    acqContractOtherLaw: data.acqContractOtherLaw,
    saleSplitMode: data.saleSplitMode,
    landSalesCaseValue: data.landSalesCaseValue,
    buildingSalesCaseValue: data.buildingSalesCaseValue,
    landTransferPrice: data.landTransferPrice,
    buildingTransferPrice: data.buildingTransferPrice,
    contractLandTransferPrice: data.contractLandTransferPrice,
    contractBuildingTransferPrice: data.contractBuildingTransferPrice,
    landAppraisalAtTransfer: data.landAppraisalAtTransfer,
    buildingAppraisalAtTransfer: data.buildingAppraisalAtTransfer,
    // ⚠️ JSON 경유 후 **문자열**로 도착한다 — `Date`로 바꾸지 않으면 엔진의 창 비교
    // (`getTime()`)가 런타임에 깨진다(`lib/api/date-coerce.ts`).
    appraisalDateAtTransfer: toOptionalDate(data.appraisalDateAtTransfer),
    landAppraisalAtAcquisition: data.landAppraisalAtAcquisition,
    buildingAppraisalAtAcquisition: data.buildingAppraisalAtAcquisition,
    saleSplitExemption: data.saleSplitExemption,
    landAcquisitionPrice: data.landAcquisitionPrice,
    buildingAcquisitionPrice: data.buildingAcquisitionPrice,
    buildingIncidentalCost: data.buildingIncidentalCost,
    landDirectExpenses: data.landDirectExpenses,
    buildingDirectExpenses: data.buildingDirectExpenses,
    landStandardPriceAtTransfer: data.landStandardPriceAtTransfer,
    buildingStandardPriceAtTransfer: data.buildingStandardPriceAtTransfer,
    standardPricePerSqmAtAcquisition: data.standardPricePerSqmAtAcquisition,
    acquisitionArea: data.acquisitionArea,
    selfOwns: data.selfOwns,
    buildingOwnerSameHousehold: data.buildingOwnerSameHousehold,
    landOnlyBuildingSoldTogether: data.landOnlyBuildingSoldTogether, // SR1225-140
    buildingOwnerHouseholdMerged: data.buildingOwnerHouseholdMerged,
    buildingOwnerHouseholdMergeDate: toOptionalDate(data.buildingOwnerHouseholdMergeDate),
    // 1990.8.30. 이전 취득 토지 기준시가 환산 · 상속 취득가액 의제 · 상속 주택 환산 보조 · 상속 상가 §164⑥ —
    // §163⑨ 4키는 컴패니언과 **같은 leaf**로 변환한다(CP-3 · `route-inherited-acquisition.ts`).
    ...toEngineSec163_9Inputs(data, transferDate, data.transferPrice),
    // 개별주택가격 미공시 취득 환산 (§164⑦) — 문자열 날짜 → Date 변환
    preHousingDisclosure: data.preHousingDisclosure
      ? {
          ...data.preHousingDisclosure,
          firstDisclosureDate: new Date(data.preHousingDisclosure.firstDisclosureDate),
        }
      : undefined,
    // 다필지 분리 계산 (환지·합병 등) — 문자열 날짜 → Date 변환
    parcels: toEngineParcels(data.parcels),
    // 신고불성실·지연납부 가산세 (선택)
    //
    // 🔴 G-05 ⑭ — `lateFiling` 은 이 spread 를 타고 그대로 엔진에 닿는다. 날짜를 여기서
    //    `new Date()` 로 바꾸지 않는 것이 **의도**다: 공용 leaf `late-filing-reduction.ts`
    //    가 `parseISO` 로 받는 계약이고, 저장소는 `new Date(문자열)` 직접 호출을 금지한다
    //    (`lib/api/date-coerce.ts` 정책 — JSON 경유 후 `Date < string` silent false 함정).
    filingPenaltyDetails: data.filingPenaltyDetails
      ? { ...data.filingPenaltyDetails }
      : undefined,
    delayedPaymentDetails: data.delayedPaymentDetails
      ? {
          unpaidTax: data.delayedPaymentDetails.unpaidTax,
          ...(data.delayedPaymentDetails.unpaidTaxMode
            ? { unpaidTaxMode: data.delayedPaymentDetails.unpaidTaxMode }
            : {}),
          // ⑭ NH-38 — 기납부 농특세(optional이라 TS가 누락을 못 잡는다 — 빠지면 농특세 전액 미납으로 계산)
          ...(data.delayedPaymentDetails.paidRuralSurtax !== undefined
            ? { paidRuralSurtax: data.delayedPaymentDetails.paidRuralSurtax }
            : {}),
          paymentDeadline: new Date(data.delayedPaymentDetails.paymentDeadline),
          actualPaymentDate: data.delayedPaymentDetails.actualPaymentDate
            ? new Date(data.delayedPaymentDetails.actualPaymentDate)
            : undefined,
        }
      : undefined,
    // 수정신고(경정) — Date 변환 (toOptionalDate 정책)
    amendment: data.amendment
      ? {
          originalDeterminedTax: data.amendment.originalDeterminedTax,
          // ⑭ NH-39 — 당초 농특세(optional — 빠지면 당초 0으로 읽혀 농특세 전액이 추가 납부로 나온다)
          originalRuralSurtax: data.amendment.originalRuralSurtax,
          originalLocalDeterminedTax: data.amendment.originalLocalDeterminedTax, // ⑭ 당초 지방소득세 — 없으면 «모름»(0과 다르다)
          applyUnderReportingPenalty: data.amendment.applyUnderReportingPenalty,
          underReportingReason: data.amendment.underReportingReason,
          underReductionMode: data.amendment.underReductionMode,
          statutoryFilingDeadline: toOptionalDate(data.amendment.statutoryFilingDeadline),
          amendedFilingDate: toOptionalDate(data.amendment.amendedFilingDate),
          priorAssessmentNotified: data.amendment.priorAssessmentNotified,
          applyLatePaymentPenalty: data.amendment.applyLatePaymentPenalty,
          amendedPaymentDate: toOptionalDate(data.amendment.amendedPaymentDate),
          // 경정청구 — §45의2 (correctionKind·claimReasonType 통과, posteriorEventDate Date 변환)
          correctionKind: data.amendment.correctionKind,
          claimReasonType: data.amendment.claimReasonType,
          posteriorEventDate: toOptionalDate(data.amendment.posteriorEventDate),
        }
      : undefined,
    // ⑭ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) — Date 변환 필수
    // 주의: toDate()/toOptionalDate() 헬퍼 사용 (lib/api/date-coerce.ts 정책)
    rentalHousingException: toRentalHousingExceptionEngineInput(data.rentalHousingException),
    // ⑭ 사례 28 — 부수토지 한도 산정 (영 §154⑦). occupancyApprovalDate 등은 UI에서 acquisitionDate로 변환됨.
    buildingFootprintArea: data.buildingFootprintArea,
    // ⑭ 보유 중 수평 증축 — Date 변환
    houseFootprintExtension: data.houseFootprintExtension
      ? { extensionDate: toDate(data.houseFootprintExtension.extensionDate, "houseFootprintExtension.extensionDate"), preExtensionFootprintArea: data.houseFootprintExtension.preExtensionFootprintArea }
      : undefined,
    isUrbanArea: data.isUrbanArea,
    appurtenantLandZone: data.appurtenantLandZone,
    // ⑭ 부수토지 일체과세 판정 (§89①3호·영§154⑦) — landNature는 Zod 검증되나 매핑 누락 시 엔진 미도달.
    // primaryContextForCompanionRate가 설정된 bundled 토지-primary에서 resolveCompanionLandRate가
    // landNature !== "appurtenant_to_housing"(undefined 포함)이면 applied=false로 일체과세 미발동.
    landNature: data.landNature,
    // ⑭ 토지 세율 수동 지정 — 컴패니언 경로(bundled-split-helpers)와 대칭. **함께 양도 자산이 있는 토지**에만 싣는다(⑫ 주석) —
    //    컴패니언 없는 단독 토지는 종전처럼 지정을 읽지 않는다(`landNature`와 같은 범위 — 다건 ⑫ 무효과 목록 근거).
    manualHoldingPeriodOverride:
      data.propertyType === "land" && (data.companionAssets?.length ?? 0) > 0 ? data.manualHoldingPeriodOverride : undefined,
    // ⑭ 상업용건물·오피스텔 환산취득가 서브객체 (TypeScript 미감지 — 명시 매핑 필수)
    //    최초고시일(`firstDisclosureDate`, G-12 (b))은 문자열 → Date 변환 필수 — 변환 없이 닿으면 §164⑧ 준용 C가 조용히 빠진다(`toEngineCommercialBuildingValuation`).
    ...(data.commercialBuildingValuation ? { commercialBuildingValuation: toEngineCommercialBuildingValuation(data.commercialBuildingValuation) } : {}),
    // ⑭ 상업용건물 부수토지 초과분 판정 (「지방세법 시행령」 §101①2호·§101②).
    // Date 변환 없음(면적·용도지역·플래그만). 누락 시 STEP 0.62가 no-op으로 조용히 지나간다.
    ...(data.commercialAppurtenantLand ? { commercialAppurtenantLand: data.commercialAppurtenantLand } : {}),
    // ⑭ 일반건물 환산취득가 (TypeScript 미감지). ⑭ 부담부증여 §159 — Date 변환 없음.
    ...(data.burdenedGiftInfo ? { burdenedGiftInfo: data.burdenedGiftInfo } : {}),
    // ⑭ 재개발/재건축 (시행령 §166) — Date 4개 변환 (approvalDate/settlementSaleDate/firstDisclosureDate/completionDate)
    ...(data.redevelopment ? { redevelopment: toEngineRedevelopment(data.redevelopment) } : {}),
    // ⑭ Phase 2 (2026-05-12): transferType 패스스루 — 양도 형태 (양도자 관점)
    // "burdened_gift" 시 엔진 §159 분기 활성. 미지정 시 "regular" 자동 보정.
    ...(data.transferType !== undefined ? { transferType: data.transferType } : {}),
    // ⑭ 가업상속공제 §97의2④ (TypeScript 미감지 — 명시 매핑 필수). inheritanceDate: string 그대로.
    ...(data.familyBusinessInheritance ? { familyBusinessInheritance: data.familyBusinessInheritance } : {}),
    ...(data.generalBuildingValuation ? (() => {
      const buildingAcq = toOptionalDate(data.generalBuildingValuation.buildingAcquisitionDate);
      // #4-a: 토지 상속·증여 보조 필드 Date 변환
      const decedentAcq = toOptionalDate(data.generalBuildingValuation.decedentAcquisitionDate);
      const donorAcq = toOptionalDate(data.generalBuildingValuation.donorAcquisitionDate);
      return {
        generalBuildingValuation: {
          ...data.generalBuildingValuation,
          totalTransferPrice: data.transferPrice,               // 최상위 양도가액 주입
          transferDate,                                          // 이미 Date 변환됨
          acquisitionDate,                                       // 이미 Date 변환됨
          // ⑭ 건물 취득일 string → Date 변환 (소득세법 §114조의2 ① 5년 기산점)
          ...(buildingAcq ? { buildingAcquisitionDate: buildingAcq } : {}),
          ...(decedentAcq ? { decedentAcquisitionDate: decedentAcq } : {}),
          ...(donorAcq ? { donorAcquisitionDate: donorAcq } : {}),
        },
      };
    })() : {}),
  };
}

/**
 * ⑭ 시행령 §166 서브객체의 **Date 변환 단일 소스** — 단건·컴패니언이 함께 쓴다.
 *
 * `RedevelopmentInfo`에서 `Date` 타입인 필드는 **정확히 5개 + 중첩 1개**다(타입 전수 확인:
 * `approvalDate` · `settlementSaleDate` · `firstDisclosureDate` · `completionDate` ·
 * `otherHouseAcquisitionDate` · 중첩 `householdBuilding.acquisitionDate`). 거주기간 4필드는 표시용 pass-through라 문자열 그대로 둔다.
 *
 * 🔑 컴패니언 경로(`bundled-split-helpers.ts`)가 이 함수를 부른다. 변환을 복제하면
 *    한쪽만 필드가 늘어 **그 경로에서만 `Date < string` silent false**가 난다 —
 *    이 저장소가 `lib/api/date-coerce.ts`를 둔 이유와 같은 실패 모드다.
 */
/** ⑭ §155① 짝 — 엔진 `temporaryTwoHouse`(판정 메뉴 양론 반대 입장 짝 `contestedTemporaryTwoHouse`도 같은 변환 · D-79). */
function toEngineTemporaryTwoHouse(
  tt: NonNullable<ValidatedTransferInput["temporaryTwoHouse"]>,
  path: string,
): NonNullable<TransferTaxInput["temporaryTwoHouse"]> {
  return {
    previousAcquisitionDate: toDate(tt.previousAcquisitionDate, `${path}.previousAcquisitionDate`),
    newAcquisitionDate: toDate(tt.newAcquisitionDate, `${path}.newAcquisitionDate`),
    // ⑭ §155⑯·⑱ — 날짜가 아닌 boolean·enum이라 변환 없이 그대로 통과시킨다.
    //    여기서 명시 전달하지 않으면 침묵 strip되어 처분기한 5년·기한 예외가 미도달한다.
    publicInstitutionRelocation: tt.publicInstitutionRelocation,
    relocatedSigunguCode: tt.relocatedSigunguCode,
    newHouseSigunguCode: tt.newHouseSigunguCode,
    disposalDelayReason: tt.disposalDelayReason,
    // ⑭ §155①2호 — 신규 취득 당시 조정 여부·계약일·전입·임차인 단서(OH-01 A2b). 단건·다건 공용.
    ...mapTemporaryTwoHouseEraFacts(tt),
  };
}

export function toEngineRedevelopment(
  redev: NonNullable<z.infer<typeof propertySchema>["redevelopment"]>,
) {
  return {
    ...redev,
    approvalDate: toDate(redev.approvalDate, "redevelopment.approvalDate"),
    settlementSaleDate: toOptionalDate(redev.settlementSaleDate),
    firstDisclosureDate: toOptionalDate(redev.firstDisclosureDate),
    completionDate: toOptionalDate(redev.completionDate),
    householdBuilding: redev.householdBuilding
      ? {
          ...redev.householdBuilding,
          acquisitionDate: toDate(redev.householdBuilding.acquisitionDate, "redevelopment.householdBuilding.acquisitionDate"),
        }
      : undefined,
    otherHouseAcquisitionDate: toOptionalDate(redev.otherHouseAcquisitionDate),
  };
}

/**
 * 총 양도비의 이 자산 몫(§100② 후문 · `allocatedCommonExpense`)을 엔진이 실제로 읽는 칸에 싣는다 — Q-5(2026-11-12).
 *
 * 엔진은 자본적지출·양도비(선언 채널)가 하나라도 있으면 `expenses`(= 직접 + 공통 몫)를 읽지 않고, 환산이면 선언 채널만
 * §97②2호 단서 비교에 쓴다(`transfer-tax-helpers.ts`). 그래서 몫이 통째로 사라졌다 — 실측(토지 2건 · 총 양도비 2천만):
 * 실가 자본적지출 주 자산 +3,291,428 · 컴패니언 +2,468,571 · 양도비 +864,000 · 환산 단서 미발동 +5,823,772.
 * 약속은 「총 양도비 한 번 입력 ≡ 각 자산 양도비 칸에 그 몫 직접 입력」이다(`transfer.route.gb-bundled-common-expense` BC-4).
 *
 * 일반건물 `withBundledCommonExpense`와 같은 규칙 — 실가이고 선언 채널이 없으면 `expenses`가 몫을 그대로 싣으므로 건드리지 않는다.
 *
 * 부담부증여(소령 §159)는 **항상** 양도비 칸에 싣는다 — §159 안분(`burdened-gift-acquisition.ts`)은 선언 채널만 읽어 옛 덩어리 `expenses`가
 * 통째로 버려졌다(2026-11-12 실측: 토지 2건 · 총 양도비 2천만이 세액 0원 반영 · 자산 칸 양도비 1천만씩과 비교해 +1,872,000). 일반건물 부담부증여
 * `withBurdenedGiftCommonExpense`와 같은 성질 판단이다(폼 「총 양도비」= 양도비 · 소득세법 §97①3호 · §100② 후문).
 * 재개발(§166 — 아래 `withRedevCommonExpense`)은 자기 경로가 몫을 다룬다. 겸용·일반건물은 호출부가 거른다.
 */
export function withCommonExpenseInDeclaredChannel<
  T extends { capitalExpenditure?: number; transferExpense?: number; useEstimatedAcquisition?: boolean; redevelopment?: unknown; burdenedGiftInfo?: unknown },
>(item: T, commonExpense: number | undefined): T {
  if (!commonExpense || commonExpense <= 0 || item.redevelopment) return item;
  const declared = item.capitalExpenditure !== undefined || item.transferExpense !== undefined;
  if (!declared && !item.useEstimatedAcquisition && !item.burdenedGiftInfo) return item;
  return { ...item, transferExpense: (item.transferExpense ?? 0) + commonExpense };
}

/**
 * 주 자산·컴패니언 공용 — 다필지는 엔진이 필지 칸만 읽으므로 몫을 내부 필드로 넘겨 필지에 나눈다(계획서 parcel-bundled-common-expense Q-1 a ·
 * 빠지면 몫이 사라진다 — 실측 155,140,000 vs 153,644,000). 그 밖은 위 규칙 그대로.
 */
export function withAllocatedCommonExpense<T extends Parameters<typeof withCommonExpenseInDeclaredChannel>[0] & { parcels?: readonly unknown[]; parcelCommonTransferExpense?: number }>(
  item: T,
  commonExpense: number | undefined,
): T {
  return item.parcels?.length ? { ...item, parcelCommonTransferExpense: commonExpense } : withCommonExpenseInDeclaredChannel(item, commonExpense);
}

/**
 * 겸용주택 — 총 양도비의 이 자산 몫(§100② 후문)을 겸용 서브객체의 **자산 단위 양도비**(`mixedUse.transferExpense`)에 더한다(2026-11-12).
 *
 * 겸용 엔진은 그 칸만 읽어 양도시 기준시가로 주택분·상가분에 나누고(`transfer-mixed-use.types.ts` `transferExpense`), 파트 카드는 엔진 칸
 * (`capitalExpenditure`·`transferExpense`)을 비운다(`mixed-use-part-cards.ts` neutralized — 카드마다 다시 빼는 배가 방지). 그래서 몫이 옛 덩어리
 * `expenses`로만 와서 통째로 버려졌다 — 주 자산·컴패니언 모두, 선언 채널 유무와 무관(실측: 겸용 + 주택 · 총 양도비 2천만 → 과세표준 445,300,002 ↔
 * 자산 칸 양도비 1천만씩 438,300,003). 자산 칸 양도비로 넣은 것과 같은 칸·같은 안분이다.
 */
export function withMixedUseCommonExpense<T extends { transferExpense?: number }>(mixedUse: T, commonExpense: number | undefined): T {
  return commonExpense && commonExpense > 0 ? { ...mixedUse, transferExpense: (mixedUse.transferExpense ?? 0) + commonExpense } : mixedUse;
}

/** 총 양도비의 이 자산 몫(§100② 후문)을 §166 양도비에 더한다 — 안분 결과의 `expenses`는 §166 산식이 읽지 않는다. 일반건물 `withBundledCommonExpense`와 같은 자리. */
export function withRedevCommonExpense<T extends { transferExpense?: number }>(redev: T, commonExpense: number | undefined): T {
  return commonExpense && commonExpense > 0 ? { ...redev, transferExpense: (redev.transferExpense ?? 0) + commonExpense } : redev;
}
