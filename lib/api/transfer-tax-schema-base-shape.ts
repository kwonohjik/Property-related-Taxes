/**
 * ⑫ 양도세 Zod — **단건 기본 필드 객체** (800줄 분리, 2026-09-11)
 *
 * `transfer-tax-schema.ts` 가 825줄로 정책(트리거 800 · 착지 ≤700)을 넘겨 분리했다.
 * 이 파일은 `propertyBaseShape` **하나**만 담는다 — 429줄짜리 객체 리터럴이라
 * 그 자체가 가장 넓은 이음매다. 바깥 선언을 **하나도 참조하지 않는다**(단방향 실측).
 *
 * ⚠️ **여기서 키를 빠뜨리면 Zod 가 조용히 strip 한다** — ⑫는 TypeScript 가 감지하지 못하는
 *    동기화 지점이다(루트 CLAUDE.md 14지점). 필드를 더할 때 ④⑬⑭도 함께 볼 것.
 */

import { longResidenceFactsSchema } from "./long-residence-schema";
import { houseFootprintExtensionSchema } from "./transfer-tax-schema-house-extension";
import { appurtenantExcessFactsSchema } from "./transfer-tax-schema-appurtenant-excess";
import { preDeemedPurchaseSchema } from "./transfer-tax-schema-pre-deemed-purchase";
import { relatedPartyPriceShape } from "./transfer-tax-schema-related-party-price";
import { buyerPaidTaxShape } from "./transfer-tax-schema-buyer-paid-tax";
import { z } from "zod";
import { COMPANION_ASSETS_MAX } from "@/lib/calc/asset-card-count-cap";
import { PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE } from "@/lib/calc/parental-care-age-issue";
import { rentalHousingExceptionSchema } from "./transfer-tax-schema-rental-exception";
import { splitCarryoverShape } from "./transfer-tax-schema-split-carryover";
import { donorBuiltShape, refineDonorBuiltInCarryover } from "./transfer-tax-schema-donor-built";
import { selfBuiltHousingShape } from "./transfer-tax-schema-self-built-housing";
import { landRebuildShape } from "./transfer-tax-schema-land-rebuild";
import { oneRightExemptionFactsSchema } from "./transfer-tax-schema-sub";
import { familyBusinessInheritanceSchema } from "./transfer-tax-schema-family-business";
import {
  temporaryTwoHouseSchema,
  unavoidableOutsideCapitalHouseSchema,
  ruralHouseSchema,
  replacementHouseSchema,
  rightThreeYearExceptionSchema,
  mergedHouseholdFirstHouseSchema,
  longTermMortgageHouseSchema,
  winWinRentalHouseSchema,
  nonBusinessLandRawSchema,
  newHousingDetailsSchema,
  houseSchema,
  presaleRightSchema,
  reductionSchema,
  inheritanceValuationSchema,
  companionAssetSchema,
  sameAdjustmentPeriodSchema,
  parcelSchema,
  preHousingDisclosureSchema,
  mixedUseAssetSchema,
  nonHousingToHousingConversionSchema,
} from "./transfer-tax-schema-sub";
import { burdenedGiftInfoSchema } from "./transfer-tax-burdened-gift-schema";
import { redevelopmentSchema } from "./transfer-tax-redevelopment-schema";
import {
  generalBuildingValuationSchema,
  commercialAppurtenantLandSchema,
  refineCarryoverHouseholdStart,
} from "./transfer-tax-building-schemas";
import { generalBuildingSharesSchema } from "./transfer-tax-building-share-schemas";
import { commercialBuildingValuationRequiredSchema } from "./transfer-tax-schema-commercial-refines";
import { sec163_9AcquisitionShape } from "./transfer-tax-schema-sec163-9-shape";
import {
  isTransferDateBeforeSupported,
  TRANSFER_DATE_BEFORE_SUPPORTED_MESSAGE,
} from "@/lib/tax-engine/data/transfer-supported-period";

export const propertyBaseShape = {
  propertyType: z.enum(["housing", "land", "building", "right_to_move_in", "presale_right", "mixed-use-house", "commercial_building", "general_building", "redevelopment_apt"]),
  transferPrice: z.number().int().positive(),
  // 1990-01-01 전 양도는 세율 데이터가 없다 — 500 대신 400(필드 오류)으로 막는다(⑧과 같은 leaf).
  transferDate: z.string().date().refine((d) => !isTransferDateBeforeSupported(d), TRANSFER_DATE_BEFORE_SUPPORTED_MESSAGE),
  acquisitionPrice: z.number().int().nonnegative(),
  /**
   * 12억 안분 분모용 총 물건 양도가액 — 지분 모드 전용 (단독 소유는 미설정).
   * primary 자산이 동일 물건의 한 지분 단계취득인 경우. transferPrice는 이미 × ratio 적용됨.
   */
  totalPropertyTransferPrice: z.number().int().positive().optional(),
  acquisitionDate: z.string().date(),
  // Round 9 (2026-05-06): 자산-수준 매매계약일 (§99·§99의3·§98 시리즈·§97의2·§97의5·§99의2 시한 판정용)
  assetContractDate: z.string().date().optional(),
  /**
   * 취득 원인. "newConstruction" = 자가건축 주택 (영 §162①4호 — 사용승인일 등 기준 취득일).
   * UI에서 사용승인일 helper-text 노출 트리거로도 사용.
   * @deprecated `"burdened_gift"`는 Phase 2(2026-05-12) 이후 deprecation — `transferType: "burdened_gift"` 사용 권장.
   * 레거시 데이터 호환 위해 enum에 유지. 신규 코드는 transferType 분기 사용.
   */
  acquisitionCause: z.enum(["purchase", "inheritance", "gift", "carryover_gift", "newConstruction", "burdened_gift"]).optional(),
  /**
   * 양도 형태 (양도자 관점) — Phase 2(2026-05-12) 신규.
   * "regular": 일반 양도 (매매·교환 등)
   * "burdened_gift": 부담부증여 (소령 §159 — 채무 인수분을 유상 양도로 의제)
   * 부담부증여는 취득 사건이 아니라 양도 사건이므로 acquisitionCause와 별도 차원.
   */
  transferType: z.enum(["regular", "burdened_gift"]).optional(),
  decedentAcquisitionDate: z.string().date().optional(),
  /** ⑫ 상속인이 아닌 수유자(유증·사인증여) — §104②1호 통산·§167의3①7호 미적용 */
  nonHeirBequest: z.boolean().optional(),
  /** ⑫ NH-14 후속 — 첫 자산이 주택이 아닐 때 세대·주택 현황의 기준이 된 함께 양도 주택 id(⑭가 그 카드에 세대 사실을 싣는다). 누락 시 침묵 strip */
  householdFactsCompanionAssetId: z.string().optional(),
  /** ⑫ US-07 — 상속 자산 §98의3·§98의5·§98의7: 상속 당시 분양권 + 상속인 잔금 취득(누락 시 침묵 strip → 엔진이 「확인 필요」로 불성립) */
  inheritedPresaleCompletedByHeir: z.enum(["yes", "no", "unknown"]).optional(),
  /** ⑫ §104⑧ 중과 가산율 완화 대상 답(누락 시 침묵 strip → 원칙 가산율) */
  surchargeReliefHouse: z.enum(["yes", "no", "unknown"]).optional(),
  /** ⑫ 「소득세법」 §103① 단서 — 장기거주 1세대1주택 기본공제 요건 답(비우면 모름) */
  longResidenceFacts: longResidenceFactsSchema.optional(),
  /** ⑫ 부칙 §14② — 2027.1.1. 이후 예정신고 · 확정신고하는가(2026.5.10.~12.31. 양도) */
  filedFrom2027: z.enum(["yes", "no", "unknown"]).optional(),
  decedentSameHouseholdBeforeInheritance: z.boolean().optional(),
  decedentCohabitationHoldingStartDate: z.string().date().optional(),
  decedentCohabitationResidenceMonths: z.number().int().nonnegative().optional(),
  donorAcquisitionDate: z.string().date().optional(),
  /**
   * 증여받은 주택(`acquisitionCause === "gift"`)의 증여자와 증여일부터 양도일까지 계속 같은 세대 — 판정 메뉴가 보낸다 (결정 #38).
   * 미전송 = 미확인(계산기 일반 증여 화면은 이 칸이 없다). `true`면 세대 보유 시작일이 필수(refine).
   */
  giftSameHouseholdContinuous: z.boolean().optional(),
  giftHouseholdHoldingStartDate: z.string().date().optional(),
  /**
   * 증여 전 증여자와 같은 세대로 이 주택에 거주한 기간(개월) — §154① 비과세 거주요건과 표2 대상 판정(거주 2년)에 통산한다(결정 #38-7·#38-9). 미전송 = 미답.
   * `giftSameHouseholdContinuous === true`일 때만 보낸다(refine) — 세대 보유 시작일부터 증여일까지의 개월 수를 넘을 수 없다.
   */
  giftPriorHouseholdResidenceMonths: z.number().int().nonnegative().optional(),
  /**
   * 증여자가 양도 전에 사망했다 / 증여 뒤 이혼했다가 같은 사람과 재결합했다 — 둘 다 「계속 같은 세대」를 묻지 않고 통산 없이 계산하며
   * 엔진이 확인 필요를 고지한다(결정 #34 조건 · #38-6). 재결합이 배우자 증여의 사실인지는 ⑧(`giftHouseholdFactErrors`)이 막고,
   * MHS2612-MS-02부터 관계(`giftDonorRelation`)가 본문에 실리면 ⑫도 같은 규칙으로 막는다(`refinePrimaryAcquisitionInputs`).
   * 관계가 없는 옛 본문·직접 호출은 지금처럼 통과시킨다 — 통산하지 않는 쪽(보수 방향)이라 세액이 줄지 않는다.
   */
  giftDonorDeceased: z.boolean().optional(),
  giftRejoinedAfterDivorce: z.boolean().optional(),
  /**
   * MHS2612-MS-02 — 증여자와의 관계(판정 메뉴·계산기가 답했을 때만). 중과 판정 메뉴가 이월과세(§97의2) 대상 증여 주택의 증여자 취득일 기산
   * 반사실을 낼 때 읽는다(`GiftHouseholdBasis.donorRelation`). 1주택 판정은 읽지 않는다. 값은 이월과세 관계(`carryoverTaxation.donorRelation`)와 같다.
   */
  giftDonorRelation: z.enum(["spouse", "lineal", "other"]).optional(),
  /**
   * 위기 취득 특례(부칙 제14조①)의 취득 경위 배제(집행기준 104-0-10) — 증여를 받은 **당시** 증여자와 같은 세대였는가. `giftSameHouseholdContinuous`(증여일부터 양도일까지 계속)가
   * 「증여 당시 같은 세대였다가 이후 분리」를 별도세대와 가르지 못해 따로 받는다. `giftSameHouseholdContinuous === true`면 보내지 않아도 같은 세대다. 미전송 = 종전 판정 유지.
   */
  giftDonorHouseholdAtGift: z.enum(["same", "separate", "unknown"]).optional(),
  expenses: z.number().int().nonnegative(),
  /** §97①2호 자본적 지출 — §97② 단서 swap 분리 입력용 (선택). 미명시 시 swap 비활성, expenses fallback */
  capitalExpenditure: z.number().int().nonnegative().optional(),
  /** §97①3호 양도비 — §97② 단서 swap 분리 입력용 (선택) */
  transferExpense: z.number().int().nonnegative().optional(),
  /** §97③ 감가상각비 — 사업소득금액 계산 시 필요경비에 산입한 금액. 취득가액에서 공제(선택). 미명시 = 0 */
  depreciationAmount: z.number().int().nonnegative().optional(),
  useEstimatedAcquisition: z.boolean(),
  standardPriceAtAcquisition: z.number().int().positive().optional(),
  standardPriceAtTransfer: z.number().int().positive().optional(),
  // ⑫ 양도 주택의 양도 당시 기준시가 — 명부 없는 중과 판정 구성의 양도 주택 행 전용(엔진 `noRosterSellingHouse`)
  sellingHouseStdPriceAtTransfer: z.number().int().positive().optional(),
  // ⑫ 동일조정기간 양도당시 기준시가 환산 (소령 §164⑧·소칙 §80①~⑤) — 엔진이 게이트, strip 방지
  sameAdjustmentPeriod: sameAdjustmentPeriodSchema.optional(),
  // ⑫ 공익수용 양도당시 기준시가 차감 특례 (소득세법 시행령 §164⑨ 1호) — 엔진이 게이트, strip 방지
  transferCause: z.enum(["general", "public_expropriation"]).optional(),
  // ⑫ NBL2611-C4 — 배율 초과분 수용 의제(영 §168의14③3호)·유예(①) 판정 사실. 누락 시 침묵 strip → 엔진 미도달.
  appurtenantExcessFacts: appurtenantExcessFactsSchema,
  standardPricePerSqmAtTransfer: z.number().int().nonnegative().optional(),
  transferArea: z.number().positive().optional(),
  compensationPerSqm: z.number().int().nonnegative().optional(),
  compensationBasisStdPrice: z.number().int().nonnegative().optional(),
  // ⑫ §164⑨2호 공매·경락 특례 (P4) — 엔진이 게이트, strip 방지
  isAuctionTransfer: z.boolean().optional(),
  auctionPrice: z.number().int().nonnegative().optional(),
  // ⑫ §164⑨1호 주택 총액 트랙 (P5) — 엔진이 게이트, strip 방지
  housingCompensationTotal: z.number().int().nonnegative().optional(),
  housingCompensationBasisTotal: z.number().int().nonnegative().optional(),
  // ⑫ §164⑨1호 건물 split 토지분 트랙 (P6/D6) — 엔진이 게이트, strip 방지
  splitLandCompensationTotal: z.number().int().nonnegative().optional(),
  splitLandCompensationBasisTotal: z.number().int().nonnegative().optional(),
  householdHousingCount: z.number().int().min(0),
  // ⑫ §104①4호 단서(영 §167의6 1·2호) — presale_right 전용. 미제공 시 엔진이 단서 불성립으로 처리.
  presaleRightNoOtherRight: z.boolean().optional(),
  presaleRightAgeOrSpouseMet: z.boolean().optional(),
  // 사례 36 §89①4호 가목 1세대1입주권 비과세 — 세대 조합원입주권 보유 수 (양도일 현재).
  // optional: right_to_move_in 이외 자산 유형에서는 미전달 → 엔진 fallback householdRightCount ?? 0.
  householdRightCount: z.number().int().nonnegative().optional(),
  residencePeriodMonths: z.number().int().nonnegative(),
  // ⑫ 거주 구간(2026-11 리뷰 I-07) — 판정 메뉴 구간 모드만 싣는다. 엔진은 구간 합이 거주 개월과 같을 때만 기한 말일 현재 거주를 센다.
  residenceIntervals: z
    .array(z.object({ start: z.string().date(), end: z.string().date() }).refine((iv) => iv.start <= iv.end, "거주 구간의 전출일이 전입일보다 빠릅니다"))
    .max(60)
    .optional(),
  isRegulatedArea: z.boolean(),
  wasRegulatedAtAcquisition: z.boolean(),
  /** ⑫ 법정동코드 10자리 — 제공 시 엔진 isRegulatedByBjdCode() 정밀 판정, 미제공 시 isRegulatedArea boolean fallback */
  regionCode: z.string().length(10).optional(),
  /** ⑫ 소재 법정동이 「동 안 일부 지구만 조정대상지역」일 때 — 지정 지구 안인가(사용자 선언, `isRegulatedByBjdCode` inDistrict) */
  regionInDesignatedDistrict: z.boolean().optional(),
  isUnregistered: z.boolean(),
  isNonBusinessLand: z.boolean(),
  /** ⑫ 양도 당시 지정지역(§104의2②) 선언 — 비사업용 토지 8호 유예(양도 2009.3.16.~2015.12.31.) 판정용. 미선언 = 모름(중과 유지 + 확인 필요) */
  isDesignatedArea: z.boolean().optional(),
  /**
   * ⑫ §77 공익수용 감면의 농어촌특별세 비과세 판정(농특세령 §4①1호 「직접 경작한 토지」 한정).
   * 없으면 엔진이 「입증되지 않음 = 과세」로 처리한다.
   */
  isSelfCultivatedExpropriatedLand: z.boolean().optional(),
  isSuccessorRightToMoveIn: z.boolean().optional(),
  isOneHousehold: z.boolean(),
  temporaryTwoHouse: temporaryTwoHouseSchema.optional(),
  // ⑫ 판정 메뉴 전용(2026-11 리뷰 D-79 안 A) — 양론 반대 입장 기준으로 다시 도출한 §155① 짝. null = 다시 도출했는데 짝이 없다.
  contestedTemporaryTwoHouse: temporaryTwoHouseSchema.nullable().optional(),
  // ⑫ 판정 메뉴 전용(D-79 C1 변형) — 양론 C1 반대 입장 기준 §155① 짝. null = 다시 도출했는데 짝이 없다.
  contestedGiftedInheritedTemporaryTwoHouse: temporaryTwoHouseSchema.nullable().optional(),
  unavoidableOutsideCapitalHouse: unavoidableOutsideCapitalHouseSchema.optional(),
  ruralHouse: ruralHouseSchema.optional(),
  /** ⑫ §155⑥1호 문화유산 주택 — §156의2⑩·§156의3⑦의 특수주택 판정에도 쓰인다. */
  culturalHeritageHouse: z.boolean().optional(),
  /** ⑫ §155⑥1호 선언 행 id — 그 행이 이미 주택 수에서 빠졌으면 이 선언을 쓰지 않는다(NH-12). 누락하면 침묵 strip. */
  culturalHeritageHouseId: z.string().optional(),
  /**
   * ⑨⑩⑫ §155의2 장기저당담보주택 · §155의3 상생임대주택 — **거주요건 면제 축**.
   *
   * 🔴 P3(`7c9c9df8`)가 엔진 판정을 구현했으나 **입력 경로가 없어 도달 불가**였다
   *    (`transfer.types.ts:607` 「UI 입력 경로는 P4에서 만든다」). 여기서 ⑫를 연다.
   *    입력 화면은 판정 메뉴(P4-2b)에만 둔다 — 계산기 화면에는 추가하지 않는다(D-4).
   */
  longTermMortgageHouse: longTermMortgageHouseSchema.optional(),
  winWinRentalHouse: winWinRentalHouseSchema.optional(),
  /**
   * ⑫ §89①4호 1세대1입주권 — **판정 사실만** (P4-3b).
   * 계산기는 같은 사실을 `redevelopment` 안에 실어 보낸다. 여기 블록은 §166 산식 입력을
   * 지어내지 않고 판정만 받으려는 화면(판정 메뉴)의 운반 상자다 — 규칙은 엔진에 한 벌이다.
   */
  oneRightExemptionFacts: oneRightExemptionFactsSchema.optional(),
  // ⑨⑩⑫ §156의2⑤ 대체주택 비과세 특례
  replacementHouse: replacementHouseSchema.optional(),
  // ⑫ §89② 3년 초과 예외 (§156의2④ · §156의3③ · 시행규칙 §75①) — 엔진이 게이트, strip 방지
  rightThreeYearException: rightThreeYearExceptionSchema.optional(),
  mergedHouseholdFirstHouse: mergedHouseholdFirstHouseSchema.optional(),
  reductions: z.array(reductionSchema).default([]),
  nonBusinessLandRaw: nonBusinessLandRawSchema.optional(),
  houses: z.array(houseSchema).optional(),
  presaleRights: z.array(presaleRightSchema).optional(),
  /**
   * ⑫ §89①4호 가·나목 분양권 게이트(`oneRightPresaleGate`) — 「세대 보유 분양권·입주권이
   * 없습니다」확인(PR-D ⑧). `presaleRights`가 비었을 때만 쓴다 — 엔진이 게이트, strip 방지.
   */
  householdNoPresaleRightsConfirmed: z.boolean().optional(),
  sellingHouseId: z.string().optional(),
  // MHS2612-MS-15 — 새 취득 응답 · ④가 명부에서 뺀 「같은 날 먼저 양도」 행의 취득일(⑫ — 빠지면 Zod가 키를 조용히 지운다).
  marriageMerge: z
    .object({
      marriageDate: z.string().date(),
      newAcquisitionSinceMarriage: z.enum(["yes", "no", "unknown"]).optional(),
      sameDayPriorAcquisitionDates: z.array(z.string().date()).max(50).optional(),
    })
    .optional(),
  isFirstTransferredInMerge: z.boolean().optional(),
  generalHouseGiftedFromDecedentWithin2yr: z.boolean().optional(),
  // ⑫ OH-12c — 위 증여의 증여일(2018-02-13 부칙 게이트) · OH-12 상속개시 당시 보유 권리의 신축주택 선언
  generalHouseGiftDate: z.string().date().optional(),
  generalHouseRightAtInheritance: z.enum(["redevelopment_right", "presale_right", "none"]).optional(),
  // ⑫ §156의2⑥·⑦ · §156의3④·⑤ 상속 권리 예외 축 — 엔진이 게이트, strip 방지
  inheritedRightChoiceWhenBothHeld: z.enum(["redevelopment_right", "presale_right"]).optional(),
  parentalCareMerge: z
    .object({
      mergeDate: z.string().date(),
      // ⑫ 동거봉양 직계존속 연령 요건 선언(결정 #9) — 합가일이 있으면 필수(P-10-V2 · 사용자 결정 2026-12-08: 화면 ⑧과 같은 문구로 400).
      //    엔진의 「없음 = 모름 → 불성립 + 확인 필요」는 직접 호출 안전망으로 남는다(`lib/tax-engine/one-house/parental-care-age.ts`).
      parentAge: z.enum(["over_60", "care_benefit", "none"], {
        error: (iss) => (iss.input === undefined ? PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE : undefined),
      }),
    })
    .optional(),
  // ⑫ 비거주자(§121② 단서 · 시행령 §154⑧2호) — 판정 메뉴 전용 입력. 계산기는 보내지 않는다.
  transferorNonResidentAtTransfer: z.boolean().optional(),
  // ⑫ 잔금 전 멸실 특약(결정 #46) — 판정 메뉴 전용 입력. 계산기는 보내지 않는다.
  demolishedBeforeBalance: z.object({ contractDate: z.string().date() }).optional(),
  // ⑫ 잔금 전 용도변경 특약(집행기준 89-154-3) — 판정 메뉴 전용 입력. 계산기는 보내지 않는다.
  usageChangedBeforeBalance: z.object({ contractDate: z.string().date() }).optional(),
  nonResidentHoldingPeriod: z
    .object({
      startDate: z.string().date().optional(),
      endDate: z.string().date(),
      residedAtConversion: z.boolean().optional(),
    })
    .optional(),
  // ⑫ 보유 중 주택 외 용도 사용 기간(집행기준 89-154-24) — 판정 메뉴 전용 입력. 계산기는 보내지 않는다.
  nonHousingUsePeriod: z
    .object({
      startDate: z.string().date(),
      endDate: z.string().date(),
    })
    .optional(),
  // ⑨⑩⑫ §154① 단서 — 비과세 보유·거주 요건 면제 사유 (propertyBaseShape 공유 → 단건·다건 동시)
  oneHouseExemptionProviso: z
    .object({
      reason: z.enum([
        "rental_5yr_residence",
        "expropriation",
        "overseas_migration",
        "overseas_residence",
        "unavoidable",
        "pre_designation_contract",
        "rental_registration_4ho",
      ]),
      departureDate: z.string().date().optional(),
      // ⑫ 나·다목 「출국일 현재 1주택」 선언 — ⑭ `engine-input.ts`·다건 route
      departureOnlyHouse: z.boolean().optional(),
      expropriationDate: z.string().date().optional(),
      businessApprovalDate: z.string().date().optional(),
      // ⑫ 1호 임차일부터 세대전원 거주 개월(취득 전 임차 포함) — ⑭ `engine-input.ts`
      rentalLeaseResidenceMonths: z.number().int().min(0).optional(),
      // ⑫ O4 5호 「계약금 지급일 현재 무주택」 확인 — 종전엔 키가 없어 strip됐다. 엔진은 이 요건을 판정하지 않고
      //    ⑧·⑫가 담보한다(`transfer-tax-schema-household-refines.ts` — 5호면 true 필수). ⑭ 매핑 없음(엔진 미소비).
      preContractNoHouse: z.boolean().optional(),
      // ⑫ OH-38 삭제 전 4호 판정 사실 — ⑭ `toEngineRental4ho`(lib/api/rental-4ho-coerce.ts)와 같은 키
      rentalRegistration4ho: z
        .object({
          businessRegistrationApplicationDate: z.string().date().optional(),
          rentalRegistrationApplicationDate: z.string().date().optional(),
          regulatedOneHouseAtApplication: z.boolean().optional(),
          statusAtTransfer: z
            .enum(["maintained", "auto_cancelled", "voluntary_cancelled", "demolition_cancelled", "other"])
            .optional(),
          transferredDuringMandatoryPeriod: z.boolean().optional(),
          rentIncreaseOver5Percent: z.boolean().optional(),
          rentIncreaseContractDate: z.string().date().optional(),
          giftSuccessionSeparatedHousehold: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
  // ⑨⑫ OH-22 §154⑤ 단서 최종 1주택 재기산 처분 이력 — ⑭ `toEngineFinalHouseRestart`
  //   (lib/api/final-house-restart-coerce.ts)와 같은 키. propertyBaseShape 공유 → 단건·다건·판정 메뉴 동시.
  finalOneHouseRestart: z
    .object({
      hadOtherHouseDisposal: z.boolean(),
      disposals: z
        .array(
          z.object({
            kind: z.enum(["transfer", "gift", "conversion", "other"]),
            date: z.string().date(),
            temporaryTwoHouseSpecial: z.boolean(),
          }),
        )
        .max(50),
    })
    .optional(),
  // 다주택 중과 한시 유예 조건부 판정 — §167의3①12의2 가·나·다목(§167의10①12의2 미러).
  // 나목(isLandPermitTarget=true): 허가신청·허가·계약금 4요건. 다목(false): 계약·계약금 2요건.
  gracePeriod: z
    .object({
      contractDate: z.string().date(),
      isLandPermitTarget: z.boolean().optional(),
      permitApplicationDate: z.string().date().optional(),
      permitGranted: z.boolean().optional(),
      depositReceiptConfirmed: z.boolean().optional(),
      // @deprecated — 확정 시행령 나·다목 원문에 근거 없음(G3)·regionCode 명단 판정 대체(G6). 판정 미사용, 하위호환만.
      isLandPermitArea: z.boolean().optional(),
      hasTenantInResidence: z.boolean().optional(),
      areaDesignatedDate: z.string().date().optional(),
    })
    .optional(),
  /**
   * 폐지된 레거시 장기임대 감면 입력(§155⑳ 리뷰 V-6 후속). 받고 조용히 버리지 않도록 400 —
   * 정본은 감면 목록 `reductions[].type`의 `rental_97_main`·`rental_97_proviso`·`rental_97_3`·`rental_97_4`·`rental_97_5`.
   */
  rentalReductionDetails: z
    .never({
      error:
        "rentalReductionDetails는 더 이상 받지 않습니다 — 장기임대주택 감면은 감면 목록(reductions)에 " +
        'type "rental_97_main"·"rental_97_proviso"·"rental_97_3"·"rental_97_4"·"rental_97_5"로 입력하세요.',
    })
    .optional(),
  newHousingDetails: newHousingDetailsSchema.optional(),
  acquisitionMethod: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  appraisalValue: z.number().int().nonnegative().optional(),
  // ⑫ 매매사례가액 추계(§176의2③1호) — salesCase 모드 시 엔진에 전달
  similarSalesValue: z.number().int().nonnegative().optional(),
  // ⑫ 의제취득일 전 매수 영 §176조의2④ — 실제 취득일·함께 견줄 실가·배율(⑭ `engine-input.ts`)
  preDeemedPurchase: preDeemedPurchaseSchema.optional(),
  isSelfBuilt: z.boolean().optional(),
  buildingType: z.enum(["new", "extension"]).optional(),
  constructionDate: z.string().date().optional(),
  extensionFloorArea: z.number().nonnegative().optional(),
  // ⑫ Phase 2 증축 — 증축부분 취득시 기준시가 총액(원). §114조의2① 증축부분 환산취득가 분자.
  extensionStdPriceAtAcquisition: z.number().nonnegative().optional(),
  // ⑫ §114조의2① 감정가액 × 증축 — 증축한 부분에 한정한 감정가액(원). 부담부증여는 `burdenedGiftInfo.presumedExtensionAppraisalValue`.
  extensionAppraisalValue: z.number().nonnegative().optional(),
  // ⑫ 일체 주택 본인 신축 × §114조의2 가산세 base 건물분(Q-12) — 단건·다건(= 이 shape 공유). 컴패니언은 `transfer-tax-schema-companion.ts`. 필요한데 없으면 엔진이 400(PR-4).
  selfBuiltHousing: selfBuiltHousingShape.optional(),
  // pre1990Land는 아래 `sec163_9AcquisitionShape` spread에 있다(컴패니언과 단일 소스 · CP-3)
  parcels: z.array(parcelSchema).max(10).optional(),

  // ─── 토지/건물 취득일 분리 (소득령 §166⑥) ────────────────
  /** 토지 취득일 (건물 acquisitionDate와 다를 때) */
  landAcquisitionDate: z.string().date().optional(),
  /** 토지 파트 취득원인 — 「소득세법」 제104조 제2항 단서를 토지 파트에 적용(G-4) */
  landAcquisitionCause: z.enum(["purchase", "inheritance", "gift", "carryover_gift"]).optional(),
  /** 토지 파트 피상속인 취득일 (§104②1호) */
  landDecedentAcquisitionDate: z.string().date().optional(),
  /** 토지 파트 영 §164④ 가액(②, 총액·지분 스케일 후) — 1990.8.30. 전 상속·증여 토지(영 §163⑨ 단서 1호)에서 필수, 엔진이 평가액과 max */
  landSec164Value: z.number().int().positive().optional(),
  /** ②의 지분 반영 전 총액 — 1985.1.1. 전 상속·증여 토지 파트에서 필수(③ 환산취득가액 분자 · 계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §13) */
  landSec164ValueWhole: z.number().int().positive().optional(),
  /** 면적 입력 방식 「일부 양도」 — 단서 구간 차단 사실(D1-4). 그 밖은 무영향 */
  isPartialAreaTransfer: z.boolean().optional(),
  /** 건물 파트 영 §164⑦ 가액(②, 건물 몫 총액·지분 스케일 후) — 2005.4.30. 전 상속·증여 건물(영 §163⑨ 단서 2호, 단독·다가구주택)에서 필수, 엔진이 평가액과 max */
  buildingSec164Value: z.number().int().positive().optional(),
  /** 주택 구분 — 단독·다가구(house_individual)만 단서 2호 ②가 열린다(D2-4). 생략 = 단독이 아님 */
  buildingHouseKind: z.enum(["house_individual", "house_apart"]).optional(),
  /** 비주택 건물 2001.1.1.~2005.4.29. 상속·증여(D2) — 국세청 일괄 고시 오피스텔·상업용 건물인가. "no"만 단서 2호 구간 밖으로 계산한다 */
  buildingBundledStdPrice: z.enum(["yes", "no"]).optional(),
  /** D1-H — 토지를 받을 당시 지금의 주택이 그 위에 있었는가(토지 상속·증여 + 건물 매매). "yes"만 주택 부수토지 단서 2호 비교를 연다 */
  landHouseExisted: z.enum(["yes", "no", "unknown"]).optional(),
  /** D1-H — 토지 몫 영 §164⑦ 가액(②, 총액·지분 스케일 후) — 1990.8.30.~2005.4.29. 상속·증여 주택 부수토지(영 §163⑨ 단서 2호, 받을 당시 주택 있음·단독·다가구)에서 필수 */
  landHouseSec164Value: z.number().int().positive().optional(),
  /** 이 주택의 개별주택가격 최초공시일 — 단독·다가구에서 2005-04-30보다 뒤면 영 §163⑨ 단서 2호 구간의 끝(자산 단위·D2-4·D1-H 공용). 범위는 refine */
  houseFirstDisclosureDate: z.string().date().optional(),
  /** 토지 파트 증여자 취득일 (§104②2호) */
  landDonorAcquisitionDate: z.string().date().optional(),
  /**
   * 4289 — 건물만 증여받고 토지는 매수한 주택(D2 증여)에서 건물 증여자와 증여일부터 양도일까지 계속 같은 세대인가 + 건물 증여 전 같은 세대 거주 개월 수.
   * 게이트·상한·필수 짝은 refine이 `transfer-split-land-residence.ts` leaf로 막는다(엔진·⑧과 같은 규칙). 컴패니언은 키를 받아서 명시 거부한다(strip하면 조용히 버려진다).
   */
  landPartDonorSameHousehold: z.boolean().optional(),
  landPartPriorHouseholdResidenceMonths: z.number().int().nonnegative().optional(),
  /**
   * 역방향 — 토지를 건물보다 나중에 취득한 분리취득 주택(본인이 둘 다 소유)에서 구간 입력의 **토지 보유기간 중 거주 개월**(④가 [토지 취득일, 양도일]과의 겹침을 합해 싣는다).
   * 게이트(토지가 나중 취득)·정수·거주 합계 이하는 refine이 `transfer-land-holding-residence.ts` leaf로 막는다(엔진·⑧과 같은 규칙) — 컴패니언도 받는다(strip하면 직접 입력 상한이 대신 걸려 값이 갈린다).
   */
  landHoldingResidenceMonths: z.number().int().nonnegative().optional(),
  /**
   * 주택 split 파트 이월과세(소득세법 §97의2①) — 증여 사건 1벌 + 파트 N벌. 단건·컴패니언·다건이 같은 shape를 spread한다
   * (이 파일은 `splitAcquisitionShape`를 spread하지 않고 인라인 복사본을 가진다 — 키를 여기에도 둬야 단건이 strip하지 않는다).
   * 설계: transfer-split-part-carryover.engine.design.md §1
   */
  ...splitCarryoverShape,
  /** ⑫ 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③·영 §163⑩) — 10키. 누락 시 침묵 strip. 다건은 거부 규칙 */
  ...relatedPartyPriceShape,
  ...buyerPaidTaxShape, // ⑫ 매수자 부담 양도소득세 합산 — 다건은 거부 규칙
  /** 부동산 전용 — 면적 「일부 양도」 사실(④가 §35 경로 취득 상대방일 때만 싣는다). 취득측 가격 조정 구조 차단(`acq_partial_area`) — 키가 없으면 ⑫가 strip해 ⑧만 막는다 */
  rpAcqPartialArea: z.literal(true).optional(),
  /** 구주택 멸실·신축 통산(해석 (5)) — 주택 split + 건물 신축 호스트 전용. 컴패니언은 `splitAcquisitionShape`가 받아서 명시 거부한다 */
  ...landRebuildShape,
  /** 분리 입력 방식 (@deprecated — landAcqMode/buildingAcqMode + saleSplitMode로 대체. 하위호환용 유지, 엔진 미소비) */
  landSplitMode: z.enum(["apportioned", "actual"]).optional(),
  /**
   * 토지 파트 취득 방식 — 4-way 독립(소득령 §166⑥). ⑫ 침묵 stripping 방지 — 명시 선언 필수.
   */
  landAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  /** 건물 파트 취득 방식 — landAcqMode와 독립 */
  buildingAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  /**
   * 별개 취득(토지·건물 취득시점 상이) — 취득가액 축 파트별 완결 게이트. ⑫ 침묵 stripping 방지.
   * 클라이언트가 `isSeparateAcquisition()`(lib/calc/transfer-tax-split-acq-mode.ts)으로 파생해 전송.
   */
  isSeparateAcquisition: z.boolean().optional(),
  /**
   * 공유지분율 (0<r≤1) — 필요경비 개산공제(§163⑥) base 축소 전용. ⑫ 침묵 stripping 방지.
   * 기준시가는 물건 전체 값을 유지하고 개산공제만 「지분 기준시가 × 3%」가 된다.
   */
  ownershipRatio: z.number().positive().max(1).optional(),
  /**
   * 건물분 취득시 기준시가(§99①1호 나목) — `building` + 별개 취득 전용. ⑫ 침묵 stripping 방지.
   */
  buildingStandardPriceAtAcquisition: z.number().int().positive().optional(),
  /** 취득 당시 계약서 토지·건물 구분금액(#17-6) — 같은 날 취득 주택의 배율 초과분 분리 전용. 둘 다 있어야 하고 합은 취득가액과 같다(엔진이 재검증). ⑫ 침묵 stripping 방지 */
  acqContractLandPrice: z.number().int().nonnegative().optional(),
  acqContractBuildingPrice: z.number().int().nonnegative().optional(),
  /** 영 §166⑧1호 단서 신고 — 양도일 2025.1.1. 이후에만 효력(엔진이 연혁으로 무시) */
  acqContractOtherLaw: z.boolean().optional(),
  /**
   * 양도가액 결정 방식 — 자산 내 토지·건물 분리 축(엔진 명시 입력, §9 M2).
   * "apportioned"(양도시 기준시가 비율 안분, 기본) | "actual"(구분양도 직접입력).
   */
  // "appraisal" = 감정평가액으로 안분 (2026-08-07 3-way 통합 — 엔진은 값의 유무로 판단한다)
  saleSplitMode: z.enum(["apportioned", "actual", "appraisal"]).optional(),
  /** 토지 파트 매매사례가액(추계, §176의2③1호) — landAcqMode==="salesCase" 시 직접입력 */
  landSalesCaseValue: z.number().int().nonnegative().optional(),
  /** 건물 파트 매매사례가액 — buildingAcqMode==="salesCase" 시 직접입력 */
  buildingSalesCaseValue: z.number().int().nonnegative().optional(),
  /** 토지 양도가액 (원) */
  landTransferPrice: z.number().int().positive().optional(),
  /** 건물 양도가액 (원) */
  buildingTransferPrice: z.number().int().positive().optional(),
  /** 공유지분 — 지분 몫으로 줄이기 전 계약서 구분 기재(100%). §100③ 판정 전용(`sale-split-contract-judgment.ts`). */
  contractLandTransferPrice: z.number().int().positive().optional(),
  contractBuildingTransferPrice: z.number().int().positive().optional(),
  /**
   * 양도시 감정평가가액 — 안분 basis 서열 1순위(부가령 §64①1호 단서 · 소령 §166⑥ 차용).
   * `positive()`가 아니라 `nonnegative()`다: 0은 「그 파트를 평가하지 않았다」는 뜻이고,
   * 그 상태를 엔진이 `incomplete`로 **배제 사유에 기록**해야 화면이 이유를 말할 수 있다.
   * 정상 경로에서는 ⑫ refine이 한쪽만 입력(`partialAppraisal`)을 먼저 400으로 막는다 — 이 기록은 직접 엔진 호출의 안전망이다.
   */
  landAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  /** 양도시 감정평가가액 (건물분) */
  buildingAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  /** 감정일자 — 유효 창 [(양도연도−1)-01-01, 양도연도-12-31] 판정에 필수 */
  appraisalDateAtTransfer: z.string().optional(),
  /** 취득 당시 감정평가가액(토지·건물) — 비-별개 취득의 취득가액 총액 안분 basis(소득세법 §100② → 소령 §166⑥ → 부가령 §64①1호 단서). 쌍 규칙은 ⑫ refine. */
  landAppraisalAtAcquisition: z.number().int().nonnegative().optional(),
  buildingAppraisalAtAcquisition: z.number().int().nonnegative().optional(),
  /**
   * 「소득세법 시행령」 제166조 제8항 예외 — 선택 시 §100③ 30% 의제가 발동하지 않는다.
   * 근거 텍스트(`saleSplitExemptionNote`)는 계산에 쓰이지 않아 **전송하지 않는다**(UI 전용).
   */
  saleSplitExemption: z.enum(["other_law", "demolished_land_only"]).optional(),
  /** 토지 취득가액 (원) */
  landAcquisitionPrice: z.number().int().nonnegative().optional(),
  /** 건물 취득가액 (원) */
  buildingAcquisitionPrice: z.number().int().nonnegative().optional(),
  /** D2 건물 상속·증여 취득세 등 부대비용(영 §89①3호) — 건물 파트 취득가액에 더한다 */
  buildingIncidentalCost: z.number().int().nonnegative().optional(),
  /** 토지 자본적지출·필요경비 (원) */
  landDirectExpenses: z.number().int().nonnegative().optional(),
  /** 건물 자본적지출·필요경비 (원) */
  buildingDirectExpenses: z.number().int().nonnegative().optional(),
  /** 토지 양도시 기준시가 — 환산취득가 분리 계산용 */
  landStandardPriceAtTransfer: z.number().int().positive().optional(),
  /** 건물 양도시 기준시가 — 환산취득가 분리 계산용 */
  buildingStandardPriceAtTransfer: z.number().int().positive().optional(),
  /** 취득시 토지 단위 기준시가 (원/㎡) — 안분 비율 산출용 */
  standardPricePerSqmAtAcquisition: z.number().positive().optional(),
  /** 취득 면적 (㎡) — 토지 기준시가 = standardPricePerSqmAtAcquisition × acquisitionArea */
  acquisitionArea: z.number().positive().optional(),

  // ─── 사례 28 — 신축주택 취득일 3-시점 + 부수토지 한도 산정 (영 §162①4호, 영 §154⑦) ────────────────
  /**
   * 사용승인일 (YYYY-MM-DD) — 영 §162①4호 자가건축 주택 취득일 기준.
   * acquisitionCause === "newConstruction" 시 사용.
   * ⑫ TypeScript 미감지 — 미정의 시 침묵 stripping 발생하므로 명시적 선언 필수.
   */
  occupancyApprovalDate: z.string().date().optional(),
  /**
   * 사용검사필증 교부일 (YYYY-MM-DD) — 도시계획법·건축법 용어 차이로 별도 입력 (영 §162①4호).
   * 사용승인일과 동일하면 미입력. 별도 시점인 경우만 입력. G-5 추가.
   * ⑫ TypeScript 미감지 — 미정의 시 침묵 stripping 발생하므로 명시적 선언 필수.
   */
  approvalCertificateDate: z.string().date().optional(),
  /**
   * 임시사용승인일 (YYYY-MM-DD) — 사용승인일보다 이른 경우에만 입력 (영 §162①4호).
   */
  temporaryApprovalDate: z.string().date().optional(),
  /**
   * 사실상 사용일 (YYYY-MM-DD) — 사용승인 전 실제 입주·사용일 (영 §162①4호).
   */
  actualUseDate: z.string().date().optional(),
  /**
   * 건물 정착면적 (㎡) — 부수토지 인정 한도 산정용 (영 §154⑦).
   * 도시지역: × 5배, 도시지역 외: × 10배.
   * ⑫ TypeScript 미감지 — 미정의 시 침묵 stripping 발생하므로 명시적 선언 필수.
   */
  buildingFootprintArea: z.number().positive().optional(),
  /** ⑫ 보유 중 수평 증축(정착면적 증가) — 교차 검증은 `refineHouseFootprintExtension`(`addPropertyRefines`). */
  houseFootprintExtension: houseFootprintExtensionSchema.optional(),
  /**
   * 도시지역 여부 — 부수토지 배율 결정 (영 §154⑦).
   * true: 도시지역(5배 한도), false: 도시지역 외(10배 한도).
   */
  isUrbanArea: z.boolean().optional(),
  /**
   * ⑨⑫ 사례 28 — 부수토지 인정 한도 zone (영 §154⑦, 2022년 개정 후)
   * - "metropolitan_residential": 수도권 도시지역 주거·상업·공업 → 3배
   * - "non_metropolitan_or_green": 수도권 녹지 또는 수도권 외 도시지역 → 5배
   * - "non_urban": 도시지역 외 → 10배
   */
  appurtenantLandZone: z
    .enum(["metropolitan_residential", "non_metropolitan_or_green", "non_urban"])
    .optional(),
  /**
   * ⑨⑫ 토지 성질 명시 입력 (propertyType === "land" 자산).
   * 사용자가 자산 카드에서 선언. 부수토지 판정은 사실 관계 기반.
   * - "appurtenant_to_housing": 주택 부수토지 (§89①3호·영§154⑦ 일체과세 대상)
   * - "non_appurtenant": 독립 나대지 (토지 본래 세율 적용)
   */
  landNature: z
    .enum(["appurtenant_to_housing", "non_appurtenant"])
    .optional(),
  /**
   * ⑨⑫ 토지 세율 수동 지정 — 컴패니언 스키마(`transfer-tax-schema-companion.ts`)와 같은 enum.
   * 「토지 먼저」(주 자산=주택부수토지) 순서에서도 「주택 먼저」의 토지 카드와 같게 동작하도록 연다(없으면 조용히 strip).
   * **세율 축(소득세법 §104①2·3호 괄호·영 §167의5)만 정한다** — 배율 분리·한도 공유·1세대1주택 비과세 단위(§89①3호·영 §154⑦)와 무관.
   * ⑭는 **함께 양도 자산이 있는 토지**(`propertyType === "land"` + `companionAssets`)에만 싣는다 — 엔진 세율 소비가 토지 한정이고,
   * 주택 주 자산에 실리면 route의 분리 컨텍스트 조건이 달라지며, 단독 토지에 실리면 컴패니언 없는 자산에서 새 세율 경로가 열린다.
   */
  manualHoldingPeriodOverride: z
    .enum(["shortTermHousing70", "shortTerm60", "progressive"])
    .optional(),

  // ─── 일괄양도 안분 (소득세법 시행령 §166 ⑥) ────────────────
  /** 함께 양도된 자산들 (2개 이상 일괄 양도 시). 없거나 빈 배열이면 단건으로 처리. */
  companionAssets: z.array(companionAssetSchema).max(COMPANION_ASSETS_MAX).optional(),
  // appurtenantLandRateMode 제거됨 (2026-05-07): 자산별 landNature 명시 입력으로 대체.
  /** 매매계약 상 총 양도가액 (일괄양도 시 필수). 없으면 transferPrice가 총액으로 간주. */
  totalSalePrice: z.number().int().positive().optional(),
  /** 안분 방식 (v1은 standard_price_transfer만 지원) */
  apportionmentMethod: z.literal("standard_price_transfer").optional(),
  /** 주 자산의 양도시점 기준시가 — 일괄양도 안분 키 (apportioned 모드 시 필수) */
  standardPriceAtTransferForApportion: z.number().int().positive().optional(),
  /** 주 자산이 상속 보충적평가액 산정 대상인 경우 */
  primaryInheritanceValuation: inheritanceValuationSchema.optional(),
  /**
   * 일괄양도 양도가액 결정 모드 (계약서 단위 단일 결정).
   * - "actual": 계약서에 자산별 가액이 구분 기재된 경우 (§166⑥ 본문)
   * - "apportioned": 구분 불분명 → 기준시가 비율 안분 (§166⑥ 단서, 기본값)
   */
  bundledSaleMode: z.enum(["actual", "apportioned"]).default("apportioned"),
  /**
   * ⑫ 같은 물건 지분 분할(축 B)인가 — 화면의 사용자 선택에서 온다(④ `buildBundledPrimaryPayload`).
   * 있으면 본문 모양 추론(주 자산·전 컴패니언이 `totalPropertyTransferPrice`를 가짐)보다 앞선다. 없으면(종전 클라이언트) 추론 그대로.
   */
  fractionalSplitBundle: z.boolean().optional(),
  /** actual 모드 시 주 자산의 계약서상 양도가액 (원) */
  primaryActualSalePrice: z.number().int().positive().optional(),
  /**
   * ⑫ **신고 단위 공통 양도비** (원) — 「소득세법」 §100② 후단 (2026-09-05 · 코드리뷰 Q08).
   *
   * 「이 경우 **공통되는 취득가액과 양도비용은 해당 자산의 가액에 비례하여 안분계산한다**」
   *
   * 중개수수료·인지대처럼 **양도 1회에 발생해 자산에 공통**되는 비용을 담는다. 안분은
   * `apportionBundledSale`의 `commonExpenses`가 수행한다 — 결정된 양도가액 비율로 나누고
   * 마지막 자산이 잔액을 흡수해 `Σ = 총액`을 보존한다(`bundled-sale-apportionment.ts:210`).
   *
   * 🔴 그 안분 엔진은 **구현·단위테스트까지 되어 있었는데 프로덕션 호출자가 0건**이었다.
   *    그래서 ④가 폼-수준 총 양도비를 **주 자산에 100%** 싣고 컴패니언에는 0을 보냈다
   *    (`effectiveTransferExpenseFor`는 지분 모드에서만 안분한다) — 화면은 카드마다
   *    「자동 적용」이라 표시하는데 실제로는 §100② 후단과 어긋난 배분이었다.
   *
   * ⚠️ 이 값을 보내면 ④는 **어느 자산에도** 폼-수준 양도비를 싣지 않는다. 자산별
   *    `transferExpense`(직접 입력분)는 그대로 `directExpenses`로 더해진다 —
   *    엔진 계약이 `allocatedExpenses = direct + commonShare`다. 둘 다 실으면 이중 계상이다.
   */
  commonTransferExpense: z.number().int().nonnegative().optional(),
  /** 개별주택가격 미공시 취득 시 3-시점 환산취득가 계산 입력 (§164⑦) */
  preHousingDisclosure: preHousingDisclosureSchema.optional(),
  /**
   * ⑫ 비주택 → 주택 용도변경 (§95⑤·⑥ · 시행령 §154⑤ 단서) — 미정의 시 침묵 stripping 방지.
   * 컴패니언 자산에는 두지 않는다 — Step4의 거주기간·조정대상지역이 전부 assets[0] 전용이라
   * 비-primary 자산은 거주분이 항상 0이 된다(계획 C-26 UI 미노출).
   */
  nonHousingToHousingConversion: nonHousingToHousingConversionSchema.optional(),
  /** 배우자등 이월과세 (§97조의2) — acquisitionCause === "carryover_gift" 시 필수 */
  carryoverTaxation: z.object({
    giftRegistryDate: z.string().date(),
    donorAcquisitionDate: z.string().date(),
    donorAcquisitionPrice: z.number().int().nonnegative().optional(),
    useEstimatedAcquisition: z.boolean(),
    giftTaxAmount: z.number().int().nonnegative(),
    donorCapitalExpenditure: z.number().int().nonnegative().optional(),
    giftDateValuation: z.number().int().nonnegative(),
    /**
     * 당초 증여 때 이 자산에 담보된 채무로서 수증자가 인수한 금액 — 시나리오 A 조각 규칙(증여분·매입분)의 입력.
     * 평가액 이하(`refineCarryoverTaxation`)이고, 조각을 나눌 수 없는 입력과는 함께 못 쓴다. 미전송 = 0(조각 없음). 엔진 shape와 parity.
     */
    giftAssumedDebt: z.number().int().nonnegative().optional(),
    /** §97의2① 관계요건 — 증여자 사망 배제 판정축 */
    donorRelation: z.enum(["spouse", "lineal", "other"]).optional(),
    donorDeceased: z.boolean().optional(),
    /** D45 배우자 예외 사실 — 증여일 현재 1세대1주택을 배우자로부터 증여받음 */
    spouseGiftOneHouseAtGiftDate: z.boolean().optional(),
    /** 결정 #33·#34 — 증여일부터 양도일까지 증여자와 계속 같은 세대(미전송 = 미확인) */
    donorSameHouseholdContinuous: z.boolean().optional(),
    donorHouseholdHoldingStartDate: z.string().date().optional(),
    /** 결정 #38-7 — 증여 전 동일세대 거주 개월(§154① 비과세 거주요건·표2 대상 판정에 통산 · 배우자 이월과세면 공제율에도 더함). 미전송 = 미답, 0 = 거주한 적 없음 */
    donorPriorHouseholdResidenceMonths: z.number().int().nonnegative().optional(),
    /** 지분 분할 카드 전용(첫 카드는 쓰지 않는다) — 엔진 shape와 parity */
    donorPriorHouseholdResidencePartial: z.boolean().optional(),
    /** 결정 #38-6 — 증여 뒤 이혼했다가 같은 배우자와 재결합(배우자 증여만). 「아니오」로 계산하고 확인 필요를 고지한다 */
    donorRejoinedAfterDivorce: z.boolean().optional(),
    /**
     * 환산 모드 분자 — 증여자 취득 당시 기준시가 (설계 D9-8).
     * `carryoverTaxationEngineShape`와 **필드·타입 13개 전부 일치**를 유지해야 한다(V-5).
     *
     * ⚠️ 단건(비-GB) 경로에서는 **현재 아무도 읽지 않는다** — 유일한 소비자가
     *    `general-building-valuation.ts`의 `applyCarryoverEstimationBasis`이고,
     *    단건은 최상위 `standardPriceAtAcquisition/Transfer`(`transfer-tax-api-carryover.ts`
     *    `topLevelOverrides`)로 환산한다. parity 유지 + 향후 침묵 strip 방지용이다
     *    (mutation 실측: 이 줄을 지워도 `__tests__/api`·`calc`·`tax-engine/transfer` 3,040건 전건 green).
     */
    donorStandardPriceAtAcquisition: z.number().int().nonnegative().optional(),
    /** 증여자가 신축·증축한 건물(§114조의2) — 엔진 shape(`carryoverTaxationEngineShape`)과 parity. 환산취득가액일 때만 */
    donorBuilt: donorBuiltShape.optional(),
    exclusionDeclared: z.object({
      expropriationWithin2Years: z.boolean().optional(),
      /**
       * D45 · Q-3 — 옛 이력의 「② 2호 선언」(레거시). 옛 클라이언트가 보내는 `oneHouseExemptionApplies`는
       * 이 객체에 키가 없어 **strip**되고 자동 판정(D-8)으로 계산된다.
       */
      legacyOneHouseExemptionDeclared: z.boolean().optional(),
      isFamilyBusinessInheritedAsset: z.boolean().optional(),
    }).optional(),
  }).superRefine(refineCarryoverHouseholdStart).superRefine(refineDonorBuiltInCarryover).optional(),
  /**
   * §163⑨ 상속·증여 취득가액 운반 4키(pre1990Land·inheritedAcquisition·inheritedHouseValuation·
   * commercialInheritanceValuation) — **컴패니언과 같은 shape**을 spread한다(CP-3 · 목록 복사 금지).
   */
  ...sec163_9AcquisitionShape,
  /** 겸용주택(1세대 1주택 + 상가) 분리계산 입력 — propertyType === "mixed-use-house" 시 필수 */
  mixedUse: mixedUseAssetSchema.optional(),
  /**
   * 토지·건물의 소유자가 다른 경우 본인 소유 부분 지정.
   * "both" (기본): 토지·건물 모두 본인.
   * "building_only": 건물만 본인 (토지는 배우자·타인 소유).
   * "land_only": 토지만 본인.
   * "building_only"/"land_only" 사용 시 landAcquisitionDate 필수.
   */
  selfOwns: z.enum(["both", "building_only", "land_only"]).optional(),
  /** V-3′ 토지만 본인 주택 — 건물(주택) 소유자가 양도일 현재 본인과 같은 세대인가(예·아니오). 필수 여부는 `landOnlyHouseholdIssue` */
  buildingOwnerSameHousehold: z.boolean().optional(),
  /** 토지만 본인 × 같은 세대 — 중간에 세대를 합쳤는가(`true` 합가함 · `false` 처음부터). 필수 여부는 `landOnlyHouseholdMergeIssue` */
  buildingOwnerHouseholdMerged: z.boolean().optional(),
  /** 세대를 합친 날 — `buildingOwnerHouseholdMerged === true`일 때 필수 */
  buildingOwnerHouseholdMergeDate: z.string().date().optional(),
  // buildingFootprintArea / isUrbanArea 는 위 사례 28 블록(신축주택·부수토지)에 선언됨 — 중복 금지
  /** ⑫ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) — 미정의 시 침묵 stripping 방지 */
  rentalHousingException: rentalHousingExceptionSchema.optional(),
  /**
   * ⑫ 상업용건물·오피스텔 환산취득가 계산 입력 (소령 §164⑥, §176조의2②2호).
   * propertyType === "building" + 환산 모드 시 제공. 미정의 시 침묵 stripping 방지를 위해 명시 필수.
   */
  // §164⑥ 괄호 단서(§164⑧ 준용) 필수 입력 superRefine 포함 — 컴패니언과 같은 스키마(CB1)
  commercialBuildingValuation: commercialBuildingValuationRequiredSchema.optional(),
  /**
   * ⑫ 상업용건물·오피스텔 부수토지 기준면적 초과분 판정 입력
   * (「지방세법 시행령」 §101①2호·§101②).
   *
   * 위 환산 필드와 **별개**다 — 취득방법(환산·실거래가·상속) 무관하게 적용된다.
   * 미정의 시 침묵 stripping 방지를 위해 명시 필수.
   */
  commercialAppurtenantLand: commercialAppurtenantLandSchema.optional(),
  /**
   * ⑫ 일반건물(토지+건물 일괄) 환산취득가 계산 입력 (소령 §176의2②, §163⑥).
   * propertyType === "general_building" + 환산 모드 시 제공. 미정의 시 침묵 stripping 방지를 위해 명시 필수.
   */
  generalBuildingValuation: generalBuildingValuationSchema.optional(),
  /**
   * ⑫ 일반건물 × **지분(%) 분할 취득** — 지분별 완결 payload 배열.
   *
   * 존재하면 route가 5-a(일괄)보다 **앞에서** 가로채 지분 루프로 계산한다
   * (`general-building-fractional.ts`). companion 경로를 쓰지 않으므로
   * `companionAssets`의 `assetKind` enum을 넓힐 필요가 없다 — 그 경로의 회귀 0.
   */
  generalBuildingShares: generalBuildingSharesSchema.optional(),
  /**
   * ⑫ 부담부증여 입력 (소령 §159) — sibling 파일 정의.
   * acquisitionCause === "burdened_gift" 일 때 필수. 미정의 시 침묵 stripping 방지를 위해 명시 필수.
   * Phase 1 가드: propertyType === "general_building" 한정 (engine assert).
   */
  burdenedGiftInfo: burdenedGiftInfoSchema.optional(),
  /**
   * ⑫ 축 B(지분 분할 취득) × 부담부증여 — **물건 전체(100%) §159 정보**. 표시 전용.
   *
   * 위 `burdenedGiftInfo`는 축 B에서 채무가 **지분 안분**돼 있어(§159의 B/C 보존)
   * 물건 단위 값을 복원할 수 없다. 특히 **증여세를 카드별로 계산하면 증여재산공제가
   * N번 차감되고 누진이 쪼개진다**(실측 −19,400,000원). 이 필드로 집계가 1회만 계산한다.
   * **세액에는 영향이 없다** — 양도세는 카드별 결과의 합이다.
   */
  burdenedGiftWholeInfo: burdenedGiftInfoSchema.optional(),
  /**
   * ⑫ 가업상속공제 §97의2④ 의제 취득가액 입력 (소령 §163의2③).
   * familyBusinessInheritance 미제공 시 일반 §97 산식 그대로 적용.
   * ★★★ 침묵 stripping 차단: Zod 객체 정의 없으면 route handler에서 자동 제거됨.
   */
  familyBusinessInheritance: familyBusinessInheritanceSchema.optional(),
  /**
   * ⑫ 재개발/재건축 입력 (시행령 §166 본문) — sibling 파일 분리(800줄 정책).
   * propertyType === "redevelopment_apt" 또는 "right_to_move_in" 시 제공.
   * 미정의 시 침묵 stripping 방지를 위해 명시 필수.
   */
  redevelopment: redevelopmentSchema,
  // ⑩ 사례 38/39 — 단독주택 출자 §166③ 2-point 환산취득가 Zod refine은
  // addPropertyRefines (transfer-tax-schema-refines.ts)에 추가됨 — route.ts superRefine 내부 호출
};

