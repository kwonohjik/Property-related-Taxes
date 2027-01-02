/**
 * 취득세 마법사 폼 상태 마이그레이션·정규화
 *
 * - sessionStorage에 저장된 구버전 FormState (18 필드 legacy)를
 *   신버전 FormState (~78 필드)로 안전하게 업그레이드
 * - currentStep 4단계 → 6단계 인덱스 변환
 *
 * P5UI-3: normalize.ts 신설
 */

import { INITIAL_FORM, createOwnedHouseInfo, type FormState, type OwnedHouseInfo } from "./shared";
import { normalizeLocalReductions } from "./normalize-local-reductions";
import { normalizeBusinessReductions } from "./normalize-business-reductions";
import type { AcquiredHouseExclusionCode } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";

// ============================================================
// Legacy 폼 (18 필드 구버전) 타입
// ============================================================

/**
 * 4단계 마법사의 구버전 폼 상태 (P5UI 이전 버전)
 * 런타임에서 sessionStorage 값이 이 형태일 수 있음
 */
export interface LegacyFormState {
  propertyType?: string;
  acquisitionCause?: string;
  acquiredBy?: string;
  isNonprofitBusinessOperator?: boolean;
  isMergerOrDivision?: boolean;
  nonRealtyKind?: string;
  vehiclePriceException?: string;
  inheritedVehicleExempt?: string;
  vehicleDeregistrationDate?: string;
  hasOverseasHeir?: boolean;
  hasOverseasDecedent?: boolean;
  reportedPrice?: string;
  marketValue?: string;
  standardValue?: string;
  encumbrance?: string;
  constructionCost?: string;
  houseCountAfter?: string;
  isRegulatedArea?: boolean;
  isLuxuryProperty?: boolean;
  isRelatedParty?: boolean;
  isFirstHome?: boolean;
  isBirthChildcare?: boolean;
  childBirthDate?: string;
  birthOneHomeHousehold?: boolean;
  isJeonseFraudVictim?: boolean;
  isMetropolitan?: boolean;
  areaSqm?: string;
  balancePaymentDate?: string;
  registrationDate?: string;
  contractDate?: string;
  usageApprovalDate?: string;
  jibun?: string;
  road?: string;
  building?: string;
  // 구버전에는 없는 필드들 — undefined로 허용
  [key: string]: unknown;
}

// ============================================================
// currentStep 마이그레이션 (4단계 → 6단계)
// ============================================================

/**
 * 구버전 4단계 인덱스 → 신버전 6단계 인덱스 매핑
 *
 * 구버전 단계 구조:
 *   0: 취득 정보
 *   1: 물건 상세
 *   2: 주택 현황
 *   3: 감면 확인
 *
 * 신버전 단계 구조:
 *   0: 취득 정보
 *   1: 물건 상세
 *   2: 주택 현황
 *   3: 중과 분기
 *   4: 법인·특수
 *   5: 감면 확인
 */
export const LEGACY_STEP_MIGRATION: Record<number, number> = {
  0: 0,
  1: 1,
  2: 2,
  3: 5, // 구버전 감면 → 신버전 감면 (스텝 5)
};

export function migrateStepIndex(legacyStep: number): number {
  return LEGACY_STEP_MIGRATION[legacyStep] ?? 0;
}

// ============================================================
// 폼 상태 정규화 함수
// ============================================================

/**
 * 구버전 또는 부분적 FormState를 최신 FormState로 정규화
 *
 * - 알 수 없는 필드는 INITIAL_FORM default 사용
 * - 기존 필드는 보존
 * - 신규 필드는 INITIAL_FORM 기본값으로 초기화
 */
export function normalizeAcquisitionForm(
  legacy: Partial<LegacyFormState> | null | undefined
): FormState {
  if (!legacy) return { ...INITIAL_FORM };

  // 기본값에서 시작하여 legacy 값으로 덮어쓰기
  const form: FormState = {
    ...INITIAL_FORM,

    // 기존 18 필드 — legacy 값 우선 (있으면 사용, 없으면 INITIAL_FORM default)
    propertyType: (legacy.propertyType as string) || INITIAL_FORM.propertyType,
    acquisitionCause: (legacy.acquisitionCause as string) || INITIAL_FORM.acquisitionCause,
    acquiredBy: (legacy.acquiredBy as string) || INITIAL_FORM.acquiredBy,
    isNonprofitBusinessOperator: typeof legacy.isNonprofitBusinessOperator === "boolean"
      ? legacy.isNonprofitBusinessOperator
      : INITIAL_FORM.isNonprofitBusinessOperator,
    isMergerOrDivision: typeof legacy.isMergerOrDivision === "boolean" ? legacy.isMergerOrDivision : INITIAL_FORM.isMergerOrDivision,
    nonRealtyKind: typeof legacy.nonRealtyKind === "string" ? legacy.nonRealtyKind : INITIAL_FORM.nonRealtyKind,
    vehiclePriceException: typeof legacy.vehiclePriceException === "string" ? legacy.vehiclePriceException : INITIAL_FORM.vehiclePriceException,
    inheritedVehicleExempt: typeof legacy.inheritedVehicleExempt === "string" ? legacy.inheritedVehicleExempt : INITIAL_FORM.inheritedVehicleExempt,
    vehicleDeregistrationDate: typeof legacy.vehicleDeregistrationDate === "string" ? legacy.vehicleDeregistrationDate : INITIAL_FORM.vehicleDeregistrationDate,
    hasOverseasHeir: typeof legacy.hasOverseasHeir === "boolean" ? legacy.hasOverseasHeir : INITIAL_FORM.hasOverseasHeir,
    hasOverseasDecedent: typeof legacy.hasOverseasDecedent === "boolean" ? legacy.hasOverseasDecedent : INITIAL_FORM.hasOverseasDecedent,
    reportedPrice: (legacy.reportedPrice as string) ?? INITIAL_FORM.reportedPrice,
    marketValue: (legacy.marketValue as string) ?? INITIAL_FORM.marketValue,
    standardValue: (legacy.standardValue as string) ?? INITIAL_FORM.standardValue,
    encumbrance: (legacy.encumbrance as string) ?? INITIAL_FORM.encumbrance,
    constructionCost: (legacy.constructionCost as string) ?? INITIAL_FORM.constructionCost,
    houseCountAfter: (legacy.houseCountAfter as string) || INITIAL_FORM.houseCountAfter,
    isRegulatedArea: typeof legacy.isRegulatedArea === "boolean"
      ? legacy.isRegulatedArea
      : INITIAL_FORM.isRegulatedArea,
    isLuxuryProperty: typeof legacy.isLuxuryProperty === "boolean"
      ? legacy.isLuxuryProperty
      : INITIAL_FORM.isLuxuryProperty,
    isRelatedParty: typeof legacy.isRelatedParty === "boolean"
      ? legacy.isRelatedParty
      : INITIAL_FORM.isRelatedParty,
    isFirstHome: typeof legacy.isFirstHome === "boolean"
      ? legacy.isFirstHome
      : INITIAL_FORM.isFirstHome,
    isBirthChildcare: typeof legacy.isBirthChildcare === "boolean"
      ? legacy.isBirthChildcare
      : INITIAL_FORM.isBirthChildcare,
    childBirthDate: (legacy.childBirthDate as string) ?? INITIAL_FORM.childBirthDate,
    birthOneHomeHousehold: typeof legacy.birthOneHomeHousehold === "boolean"
      ? legacy.birthOneHomeHousehold
      : INITIAL_FORM.birthOneHomeHousehold,
    isJeonseFraudVictim: typeof legacy.isJeonseFraudVictim === "boolean"
      ? legacy.isJeonseFraudVictim
      : INITIAL_FORM.isJeonseFraudVictim,
    isMetropolitan: typeof legacy.isMetropolitan === "boolean"
      ? legacy.isMetropolitan
      : INITIAL_FORM.isMetropolitan,
    areaSqm: (legacy.areaSqm as string) ?? INITIAL_FORM.areaSqm,
    balancePaymentDate: (legacy.balancePaymentDate as string) ?? INITIAL_FORM.balancePaymentDate,
    registrationDate: (legacy.registrationDate as string) ?? INITIAL_FORM.registrationDate,
    contractDate: (legacy.contractDate as string) ?? INITIAL_FORM.contractDate,
    usageApprovalDate: (legacy.usageApprovalDate as string) ?? INITIAL_FORM.usageApprovalDate,
    jibun: (legacy.jibun as string) ?? INITIAL_FORM.jibun,
    road: (legacy.road as string) ?? INITIAL_FORM.road,
    building: (legacy.building as string) ?? INITIAL_FORM.building,
    dong: (legacy.dong as string) ?? INITIAL_FORM.dong,
    ho: (legacy.ho as string) ?? INITIAL_FORM.ho,

    // 신규 필드 — legacy에 있으면 사용, 없으면 INITIAL_FORM 기본값
    isRuralRegion: typeof legacy.isRuralRegion === "boolean"
      ? (legacy.isRuralRegion as boolean)
      : INITIAL_FORM.isRuralRegion,
    isSmallHouseFirstHome: typeof legacy.isSmallHouseFirstHome === "boolean"
      ? (legacy.isSmallHouseFirstHome as boolean)
      : INITIAL_FORM.isSmallHouseFirstHome,
    isDepopulationAreaFirstHome: typeof legacy.isDepopulationAreaFirstHome === "boolean"
      ? (legacy.isDepopulationAreaFirstHome as boolean)
      : INITIAL_FORM.isDepopulationAreaFirstHome,
    isUnder40FirstHome: typeof legacy.isUnder40FirstHome === "boolean"
      ? (legacy.isUnder40FirstHome as boolean)
      : INITIAL_FORM.isUnder40FirstHome,
    isOfficetelFirstHome: typeof legacy.isOfficetelFirstHome === "boolean"
      ? (legacy.isOfficetelFirstHome as boolean)
      : INITIAL_FORM.isOfficetelFirstHome,
    firstHomeIncomeWithin70M: typeof legacy.firstHomeIncomeWithin70M === "boolean"
      ? (legacy.firstHomeIncomeWithin70M as boolean)
      : INITIAL_FORM.firstHomeIncomeWithin70M,

    isUrbanRegenerationArea: typeof legacy.isUrbanRegenerationArea === "boolean"
      ? (legacy.isUrbanRegenerationArea as boolean)
      : INITIAL_FORM.isUrbanRegenerationArea,
    isTemporaryTwoHouse: typeof legacy.isTemporaryTwoHouse === "boolean"
      ? (legacy.isTemporaryTwoHouse as boolean)
      : INITIAL_FORM.isTemporaryTwoHouse,
    previousHouseAcquisitionDate: (legacy.previousHouseAcquisitionDate as string) ?? INITIAL_FORM.previousHouseAcquisitionDate,
    previousHouseRegion: (legacy.previousHouseRegion as string) ?? INITIAL_FORM.previousHouseRegion,
    newHouseRegion: (legacy.newHouseRegion as string) ?? INITIAL_FORM.newHouseRegion,
    wholeHouseStandardValue: (legacy.wholeHouseStandardValue as string) ?? INITIAL_FORM.wholeHouseStandardValue,
    isMetropolitanRegion: typeof legacy.isMetropolitanRegion === "boolean"
      ? (legacy.isMetropolitanRegion as boolean)
      : INITIAL_FORM.isMetropolitanRegion,

    giftorRelation: (legacy.giftorRelation as string) ?? INITIAL_FORM.giftorRelation,
    giftDebtRepaymentProven: legacy.giftDebtRepaymentProven === true,
    giftorIs1HHHolder: typeof legacy.giftorIs1HHHolder === "boolean"
      ? (legacy.giftorIs1HHHolder as boolean)
      : INITIAL_FORM.giftorIs1HHHolder,
    saleSellerRelation: (legacy.saleSellerRelation as string) ?? INITIAL_FORM.saleSellerRelation,
    saleProvenPayment: (legacy.saleProvenPayment as string) ?? INITIAL_FORM.saleProvenPayment,
    isHouseLandOnly: legacy.isHouseLandOnly === true,
    isHouseLandBuildingOwner: legacy.isHouseLandBuildingOwner === true,

    contractDateBeforeRegulation: typeof legacy.contractDateBeforeRegulation === "boolean"
      ? (legacy.contractDateBeforeRegulation as boolean)
      : INITIAL_FORM.contractDateBeforeRegulation,
    regulationDesignationDate: (legacy.regulationDesignationDate as string) ?? INITIAL_FORM.regulationDesignationDate,
    hasContractDepositProof: typeof legacy.hasContractDepositProof === "boolean"
      ? (legacy.hasContractDepositProof as boolean)
      : INITIAL_FORM.hasContractDepositProof,
    // [E-6] 법률 제17473호 부칙 제6조 (2026-09-30 신규) — 기존 저장본엔 없다
    saleContractDate: typeof legacy.saleContractDate === "string"
      ? (legacy.saleContractDate as string)
      : INITIAL_FORM.saleContractDate,
    ownedHouseAtSaleContract: typeof legacy.ownedHouseAtSaleContract === "boolean"
      ? (legacy.ownedHouseAtSaleContract as boolean)
      : INITIAL_FORM.ownedHouseAtSaleContract,
    // 법률 제16855호 부칙 제14조 (2026-11-29 신규) — 기존 저장본엔 없다
    isApartmentPresaleContract: typeof legacy.isApartmentPresaleContract === "boolean"
      ? (legacy.isApartmentPresaleContract as boolean)
      : INITIAL_FORM.isApartmentPresaleContract,

    isCorpMetroSurcharge: typeof legacy.isCorpMetroSurcharge === "boolean"
      ? (legacy.isCorpMetroSurcharge as boolean)
      : INITIAL_FORM.isCorpMetroSurcharge,
    luxuryType: (legacy.luxuryType as string) ?? INITIAL_FORM.luxuryType,

    isMetropolitanCongestion: typeof legacy.isMetropolitanCongestion === "boolean"
      ? (legacy.isMetropolitanCongestion as boolean)
      : INITIAL_FORM.isMetropolitanCongestion,
    isHeadquarterNewBuild: typeof legacy.isHeadquarterNewBuild === "boolean"
      ? (legacy.isHeadquarterNewBuild as boolean)
      : INITIAL_FORM.isHeadquarterNewBuild,
    isNonUrbanFactory: typeof legacy.isNonUrbanFactory === "boolean"
      ? (legacy.isNonUrbanFactory as boolean)
      : INITIAL_FORM.isNonUrbanFactory,
    factoryComponent: (legacy.factoryComponent as string) ?? INITIAL_FORM.factoryComponent,
    isWithin5YearsOfEstablishment: typeof legacy.isWithin5YearsOfEstablishment === "boolean"
      ? (legacy.isWithin5YearsOfEstablishment as boolean)
      : INITIAL_FORM.isWithin5YearsOfEstablishment,
    excludedBusinessType: (legacy.excludedBusinessType as string) ?? INITIAL_FORM.excludedBusinessType,
    isDormantCorpAcquisition: typeof legacy.isDormantCorpAcquisition === "boolean"
      ? (legacy.isDormantCorpAcquisition as boolean)
      : INITIAL_FORM.isDormantCorpAcquisition,
    dormantCorpType: (legacy.dormantCorpType as string) ?? INITIAL_FORM.dormantCorpType,

    specialRateType: (legacy.specialRateType as string) ?? INITIAL_FORM.specialRateType,
    isOneHouseHousehold: typeof legacy.isOneHouseHousehold === "boolean"
      ? (legacy.isOneHouseHousehold as boolean)
      : INITIAL_FORM.isOneHouseHousehold,
    isSelfCultivatedFarmlandInheritance: typeof legacy.isSelfCultivatedFarmlandInheritance === "boolean"
      ? (legacy.isSelfCultivatedFarmlandInheritance as boolean)
      : INITIAL_FORM.isSelfCultivatedFarmlandInheritance,

    isSelfCultivatedFarmer: typeof legacy.isSelfCultivatedFarmer === "boolean"
      ? (legacy.isSelfCultivatedFarmer as boolean)
      : INITIAL_FORM.isSelfCultivatedFarmer,
    farmingYears: (legacy.farmingYears as string) ?? INITIAL_FORM.farmingYears,
    farmlandArea: (legacy.farmlandArea as string) ?? INITIAL_FORM.farmlandArea,
    farmlandLocationDistance: (legacy.farmlandLocationDistance as string) ?? INITIAL_FORM.farmlandLocationDistance,
    residesInSameOrAdjacentJurisdiction: typeof legacy.residesInSameOrAdjacentJurisdiction === "boolean"
      ? (legacy.residesInSameOrAdjacentJurisdiction as boolean)
      : INITIAL_FORM.residesInSameOrAdjacentJurisdiction,
    isSuccessorFarmer: legacy.isSuccessorFarmer === true,
    nonFarmIncomeBelowLimit: legacy.nonFarmIncomeBelowLimit === true,
    farmlandOutsideUrbanArea: legacy.farmlandOutsideUrbanArea === true,
    // 저장값 보존 — 이상값은 `resolveSelfCultivationLandKind`(화면·④·⑧ 공용)가 논·밭·과수원으로 읽는다
    selfCultivationLandKind: typeof legacy.selfCultivationLandKind === "string"
      ? (legacy.selfCultivationLandKind as FormState["selfCultivationLandKind"])
      : INITIAL_FORM.selfCultivationLandKind,
    existingFarmlandArea: typeof legacy.existingFarmlandArea === "string"
      ? legacy.existingFarmlandArea
      : INITIAL_FORM.existingFarmlandArea,
    isFarmlandPromotionArea: legacy.isFarmlandPromotionArea === true,

    // 민간임대사업자 감면 — 저장 문자열 그대로 보존(RA-3). 이상값은 `resolveRentalUnitKind`·엔진이 미선택·불성립으로 읽는다
    isPrivateRentalReduction: legacy.isPrivateRentalReduction === true,
    rentalRegistrationType: typeof legacy.rentalRegistrationType === "string"
      ? (legacy.rentalRegistrationType as FormState["rentalRegistrationType"])
      : INITIAL_FORM.rentalRegistrationType,
    rentalRegistrationDate: typeof legacy.rentalRegistrationDate === "string"
      ? legacy.rentalRegistrationDate
      : INITIAL_FORM.rentalRegistrationDate,
    rentalRegistrationApplyDate: typeof legacy.rentalRegistrationApplyDate === "string"
      ? legacy.rentalRegistrationApplyDate
      : INITIAL_FORM.rentalRegistrationApplyDate,
    rentalPermitDate: typeof legacy.rentalPermitDate === "string"
      ? legacy.rentalPermitDate
      : INITIAL_FORM.rentalPermitDate,
    rentalUnitKind: typeof legacy.rentalUnitKind === "string"
      ? (legacy.rentalUnitKind as FormState["rentalUnitKind"])
      : INITIAL_FORM.rentalUnitKind,
    rentalFirstFromBuilder: legacy.rentalFirstFromBuilder === true,
    rentalLongTerm20Units: legacy.rentalLongTerm20Units === true,
    rentalInHousingTradeReportArea: typeof legacy.rentalInHousingTradeReportArea === "string"
      ? (legacy.rentalInHousingTradeReportArea as FormState["rentalInHousingTradeReportArea"])
      : INITIAL_FORM.rentalInHousingTradeReportArea,
    minTaxSameOwnerPriorTax: typeof legacy.minTaxSameOwnerPriorTax === "string"
      ? legacy.minTaxSameOwnerPriorTax
      : INITIAL_FORM.minTaxSameOwnerPriorTax,

    // 토지수용 등 대체취득 감면 — 저장 문자열 그대로 보존. 이상값은 ⑧·엔진이 미입력·불성립으로 읽는다
    isReplacementReduction: legacy.isReplacementReduction === true,
    replacementPath: typeof legacy.replacementPath === "string"
      ? (legacy.replacementPath as FormState["replacementPath"])
      : INITIAL_FORM.replacementPath,
    replacementStartKind: typeof legacy.replacementStartKind === "string"
      ? (legacy.replacementStartKind as FormState["replacementStartKind"])
      : INITIAL_FORM.replacementStartKind,
    replacementRegion: typeof legacy.replacementRegion === "string"
      ? (legacy.replacementRegion as FormState["replacementRegion"])
      : INITIAL_FORM.replacementRegion,
    replacementInDesignatedArea: typeof legacy.replacementInDesignatedArea === "string"
      ? (legacy.replacementInDesignatedArea as FormState["replacementInDesignatedArea"])
      : INITIAL_FORM.replacementInDesignatedArea,
    replacementAbsentee: typeof legacy.replacementAbsentee === "string"
      ? (legacy.replacementAbsentee as FormState["replacementAbsentee"])
      : INITIAL_FORM.replacementAbsentee,
    replacementPriceProven: typeof legacy.replacementPriceProven === "string"
      ? (legacy.replacementPriceProven as FormState["replacementPriceProven"])
      : INITIAL_FORM.replacementPriceProven,
    replacementBasisKind: typeof legacy.replacementBasisKind === "string" && legacy.replacementBasisKind
      ? (legacy.replacementBasisKind as FormState["replacementBasisKind"])
      : INITIAL_FORM.replacementBasisKind,
    replacementStartDate: typeof legacy.replacementStartDate === "string"
      ? legacy.replacementStartDate
      : INITIAL_FORM.replacementStartDate,
    replacementCompensationTotal: typeof legacy.replacementCompensationTotal === "string"
      ? legacy.replacementCompensationTotal
      : INITIAL_FORM.replacementCompensationTotal,
    replacementCompensationUsed: typeof legacy.replacementCompensationUsed === "string"
      ? legacy.replacementCompensationUsed
      : INITIAL_FORM.replacementCompensationUsed,
    replacementBasisDate: typeof legacy.replacementBasisDate === "string"
      ? legacy.replacementBasisDate
      : INITIAL_FORM.replacementBasisDate,
    replacementContractDate: typeof legacy.replacementContractDate === "string"
      ? legacy.replacementContractDate
      : INITIAL_FORM.replacementContractDate,
    replacementPresaleDate: typeof legacy.replacementPresaleDate === "string"
      ? legacy.replacementPresaleDate
      : INITIAL_FORM.replacementPresaleDate,
    replacementOldStandardValue: typeof legacy.replacementOldStandardValue === "string"
      ? legacy.replacementOldStandardValue
      : INITIAL_FORM.replacementOldStandardValue,
    replacementIsPresale: legacy.replacementIsPresale === true,
    replacementIsSelfFarmer: legacy.replacementIsSelfFarmer === true,

    // 주거환경개선·재개발 감면 — 저장 문자열 그대로 보존. 이상값은 ⑧·엔진이 미입력·불성립으로 읽는다
    isUrbanRedevReduction: legacy.isUrbanRedevReduction === true,
    urbanRedevProject: typeof legacy.urbanRedevProject === "string"
      ? (legacy.urbanRedevProject as FormState["urbanRedevProject"])
      : INITIAL_FORM.urbanRedevProject,
    urbanRedevClause: typeof legacy.urbanRedevClause === "string"
      ? (legacy.urbanRedevClause as FormState["urbanRedevClause"])
      : INITIAL_FORM.urbanRedevClause,
    urbanRedevOwnerStatus: typeof legacy.urbanRedevOwnerStatus === "string"
      ? (legacy.urbanRedevOwnerStatus as FormState["urbanRedevOwnerStatus"])
      : INITIAL_FORM.urbanRedevOwnerStatus,
    urbanRedevImproveMethod: typeof legacy.urbanRedevImproveMethod === "string"
      ? (legacy.urbanRedevImproveMethod as FormState["urbanRedevImproveMethod"])
      : INITIAL_FORM.urbanRedevImproveMethod,
    urbanRedevHousehold: typeof legacy.urbanRedevHousehold === "string"
      ? (legacy.urbanRedevHousehold as FormState["urbanRedevHousehold"])
      : INITIAL_FORM.urbanRedevHousehold,
    urbanRedevIsSuccessor: typeof legacy.urbanRedevIsSuccessor === "string"
      ? (legacy.urbanRedevIsSuccessor as FormState["urbanRedevIsSuccessor"])
      : INITIAL_FORM.urbanRedevIsSuccessor,
    urbanRedevOldScopeType: typeof legacy.urbanRedevOldScopeType === "string"
      ? (legacy.urbanRedevOldScopeType as FormState["urbanRedevOldScopeType"])
      : INITIAL_FORM.urbanRedevOldScopeType,
    urbanRedevPlanApprovalDate: typeof legacy.urbanRedevPlanApprovalDate === "string"
      ? legacy.urbanRedevPlanApprovalDate
      : INITIAL_FORM.urbanRedevPlanApprovalDate,
    urbanRedevMgmtPlanDate: typeof legacy.urbanRedevMgmtPlanDate === "string"
      ? legacy.urbanRedevMgmtPlanDate
      : INITIAL_FORM.urbanRedevMgmtPlanDate,
    urbanRedevLiquidationAmount: typeof legacy.urbanRedevLiquidationAmount === "string"
      ? legacy.urbanRedevLiquidationAmount
      : INITIAL_FORM.urbanRedevLiquidationAmount,
    urbanRedevSuccessorPriorBase: typeof legacy.urbanRedevSuccessorPriorBase === "string"
      ? legacy.urbanRedevSuccessorPriorBase
      : INITIAL_FORM.urbanRedevSuccessorPriorBase,

    // 농업용 시설·귀농인·서민주택 감면 — 저장 문자열 그대로 보존. 이상값은 ⑧·엔진이 미입력·불성립으로 읽는다
    isAgriFacilityReduction: legacy.isAgriFacilityReduction === true,
    agriFacilityKind: typeof legacy.agriFacilityKind === "string"
      ? (legacy.agriFacilityKind as FormState["agriFacilityKind"])
      : INITIAL_FORM.agriFacilityKind,
    farmerResidesNearOwnFarmland: legacy.farmerResidesNearOwnFarmland === true,
    isReturnFarmerReduction: legacy.isReturnFarmerReduction === true,
    returnFarmDate: typeof legacy.returnFarmDate === "string" ? legacy.returnFarmDate : INITIAL_FORM.returnFarmDate,
    returnFarmerPriorResidence: legacy.returnFarmerPriorResidence === true,
    returnFarmerNoFarming1yr: legacy.returnFarmerNoFarming1yr === true,
    returnFarmerRuralResidence: legacy.returnFarmerRuralResidence === true,
    isSeominHouseReduction: legacy.isSeominHouseReduction === true,
    seominHousehold: typeof legacy.seominHousehold === "string"
      ? (legacy.seominHousehold as FormState["seominHousehold"])
      : INITIAL_FORM.seominHousehold,
    seominPriorSaleDate: typeof legacy.seominPriorSaleDate === "string" ? legacy.seominPriorSaleDate : INITIAL_FORM.seominPriorSaleDate,
    seominResideIntent: legacy.seominResideIntent === true,

    // 농특세 서민주택 판정 — 저장 문자열 그대로 보존. 이상값은 ⑧(`isNatHousingKind` 등)이 미선택과 같이 막는다(RA-3)
    natHousingKind: typeof legacy.natHousingKind === "string"
      ? (legacy.natHousingKind as FormState["natHousingKind"])
      : INITIAL_FORM.natHousingKind,
    natHousingLandRatio: typeof legacy.natHousingLandRatio === "string"
      ? (legacy.natHousingLandRatio as FormState["natHousingLandRatio"])
      : INITIAL_FORM.natHousingLandRatio,
    natHousingWithinUnits: typeof legacy.natHousingWithinUnits === "string"
      ? (legacy.natHousingWithinUnits as FormState["natHousingWithinUnits"])
      : INITIAL_FORM.natHousingWithinUnits,
    natHousingNonScaleBase: typeof legacy.natHousingNonScaleBase === "string" ? legacy.natHousingNonScaleBase : INITIAL_FORM.natHousingNonScaleBase,
    natHousingNonScaleBaseGratuitous: typeof legacy.natHousingNonScaleBaseGratuitous === "string"
      ? legacy.natHousingNonScaleBaseGratuitous
      : INITIAL_FORM.natHousingNonScaleBaseGratuitous,

    // 국가유공자 대부금(§29①)·천재지변 피해(§92) 감면 — 저장 문자열 그대로 보존. 이상값은 ⑧·엔진이 미입력·불성립으로 읽는다
    isVeteranLoanReduction: legacy.isVeteranLoanReduction === true,
    veteranLoanAmount: typeof legacy.veteranLoanAmount === "string" ? legacy.veteranLoanAmount : INITIAL_FORM.veteranLoanAmount,
    veteranLoanReceiptDate: typeof legacy.veteranLoanReceiptDate === "string" ? legacy.veteranLoanReceiptDate : INITIAL_FORM.veteranLoanReceiptDate,
    isCalamityReduction: legacy.isCalamityReduction === true,
    calamityLossDate: typeof legacy.calamityLossDate === "string" ? legacy.calamityLossDate : INITIAL_FORM.calamityLossDate,
    calamityOldFloorArea: typeof legacy.calamityOldFloorArea === "string" ? legacy.calamityOldFloorArea : INITIAL_FORM.calamityOldFloorArea,
    calamityNewFloorArea: typeof legacy.calamityNewFloorArea === "string" ? legacy.calamityNewFloorArea : INITIAL_FORM.calamityNewFloorArea,
    calamityBuildingValue: typeof legacy.calamityBuildingValue === "string" ? legacy.calamityBuildingValue : INITIAL_FORM.calamityBuildingValue,
    calamityBereavedRelation: typeof legacy.calamityBereavedRelation === "string"
      ? (legacy.calamityBereavedRelation as FormState["calamityBereavedRelation"])
      : INITIAL_FORM.calamityBereavedRelation,
    calamityDeathConfirmed: legacy.calamityDeathConfirmed === true,

    // 인구감소지역 §75의5·미분양 §33의3·농어촌 주택개량 §16·빈집 §75의6 감면 — 저장 문자열 그대로 보존
    ...normalizeLocalReductions(legacy),
    // 지식산업센터 §58의2·창업중소기업 §58의3·공장 지방 이전 §80 감면 — 저장 문자열 그대로 보존
    ...normalizeBusinessReductions(legacy),

    // 행 단위 기본값 보강 — 이후 추가된 칸(contractDate·otherTiedHeirResides 등)이 없는 저장본도
    // 폼 계약(모든 칸 존재)을 지키게 한다.
    ownedHouses: Array.isArray(legacy.ownedHouses)
      ? (legacy.ownedHouses as OwnedHouseInfo[]).map((h) => ({
          ...createOwnedHouseInfo(String(h?.id ?? "")),
          ...h,
        }))
      : INITIAL_FORM.ownedHouses,
    trustedHouseCount: (legacy.trustedHouseCount as string) ?? INITIAL_FORM.trustedHouseCount,

    acquisitionOwnershipShare: (legacy.acquisitionOwnershipShare as string) ?? INITIAL_FORM.acquisitionOwnershipShare,
    coOwnersAllInHousehold: typeof legacy.coOwnersAllInHousehold === "boolean"
      ? (legacy.coOwnersAllInHousehold as boolean)
      : INITIAL_FORM.coOwnersAllInHousehold,

    acquiredViaRight: typeof legacy.acquiredViaRight === "boolean"
      ? (legacy.acquiredViaRight as boolean)
      : INITIAL_FORM.acquiredViaRight,
    rightAcquisitionDate: (legacy.rightAcquisitionDate as string) ?? INITIAL_FORM.rightAcquisitionDate,
    acquiredViaPreMarriageRight: typeof legacy.acquiredViaPreMarriageRight === "boolean"
      ? (legacy.acquiredViaPreMarriageRight as boolean)
      : INITIAL_FORM.acquiredViaPreMarriageRight,
    marriageDate: (legacy.marriageDate as string) ?? INITIAL_FORM.marriageDate,

    isHansiBenefitNewBuild: typeof legacy.isHansiBenefitNewBuild === "boolean"
      ? (legacy.isHansiBenefitNewBuild as boolean)
      : INITIAL_FORM.isHansiBenefitNewBuild,
    isHansiBenefitLeaseRegistered: typeof legacy.isHansiBenefitLeaseRegistered === "boolean"
      ? (legacy.isHansiBenefitLeaseRegistered as boolean)
      : INITIAL_FORM.isHansiBenefitLeaseRegistered,
    isHansiBenefitUnsoldApt: typeof legacy.isHansiBenefitUnsoldApt === "boolean"
      ? (legacy.isHansiBenefitUnsoldApt as boolean)
      : INITIAL_FORM.isHansiBenefitUnsoldApt,
    acquiredHouseExclusion: typeof legacy.acquiredHouseExclusion === "string"
      ? (legacy.acquiredHouseExclusion as AcquiredHouseExclusionCode)
      : INITIAL_FORM.acquiredHouseExclusion,
    isMultiHouseholdWithUnitArea: typeof legacy.isMultiHouseholdWithUnitArea === "boolean"
      ? (legacy.isMultiHouseholdWithUnitArea as boolean)
      : INITIAL_FORM.isMultiHouseholdWithUnitArea,


    // P5UI 누락 필드
    majorShareholderDate: (legacy.majorShareholderDate as string) ?? INITIAL_FORM.majorShareholderDate,
    actualUsageDate: (legacy.actualUsageDate as string) ?? INITIAL_FORM.actualUsageDate,

    // 간주취득 — 과점주주
    deemedMajorIsListed: typeof legacy.deemedMajorIsListed === "boolean"
      ? (legacy.deemedMajorIsListed as boolean)
      : INITIAL_FORM.deemedMajorIsListed,
    deemedMajorIsFoundingShare: typeof legacy.deemedMajorIsFoundingShare === "boolean"
      ? (legacy.deemedMajorIsFoundingShare as boolean)
      : INITIAL_FORM.deemedMajorIsFoundingShare,
    deemedMajorCorporateAssetValue:
      (legacy.deemedMajorCorporateAssetValue as string) ?? INITIAL_FORM.deemedMajorCorporateAssetValue,
    deemedMajorPrevShareRatio:
      (legacy.deemedMajorPrevShareRatio as string) ?? INITIAL_FORM.deemedMajorPrevShareRatio,
    deemedMajorNewShareRatio:
      (legacy.deemedMajorNewShareRatio as string) ?? INITIAL_FORM.deemedMajorNewShareRatio,
    deemedMajorShareholderDate:
      (legacy.deemedMajorShareholderDate as string) ?? INITIAL_FORM.deemedMajorShareholderDate,
    // §15② 단서 물건별 구분 (2026-09-12 신규) — 기존 저장 이력엔 없다. 반드시 기본값으로 내려앉힌다.
    deemedMajorUseBuckets: typeof legacy.deemedMajorUseBuckets === "boolean"
      ? (legacy.deemedMajorUseBuckets as boolean)
      : INITIAL_FORM.deemedMajorUseBuckets,
    deemedMajorAssetBuckets: Array.isArray(legacy.deemedMajorAssetBuckets)
      ? (legacy.deemedMajorAssetBuckets as FormState["deemedMajorAssetBuckets"])
      : INITIAL_FORM.deemedMajorAssetBuckets,

    // 간주취득 — 지목변경
    deemedLandPrevCategory:
      (legacy.deemedLandPrevCategory as string) ?? INITIAL_FORM.deemedLandPrevCategory,
    deemedLandNewCategory:
      (legacy.deemedLandNewCategory as string) ?? INITIAL_FORM.deemedLandNewCategory,
    deemedLandChangeDate:
      (legacy.deemedLandChangeDate as string) ?? INITIAL_FORM.deemedLandChangeDate,
    deemedLandRegistrationDate:
      (legacy.deemedLandRegistrationDate as string) ?? INITIAL_FORM.deemedLandRegistrationDate,
    deemedLandPrevStandardValue:
      (legacy.deemedLandPrevStandardValue as string) ?? INITIAL_FORM.deemedLandPrevStandardValue,
    deemedLandNewStandardValue:
      (legacy.deemedLandNewStandardValue as string) ?? INITIAL_FORM.deemedLandNewStandardValue,
    deemedLandActualPriceKnown: typeof legacy.deemedLandActualPriceKnown === "boolean"
      ? (legacy.deemedLandActualPriceKnown as boolean)
      : INITIAL_FORM.deemedLandActualPriceKnown,
    deemedLandActualPrice:
      (legacy.deemedLandActualPrice as string | undefined) ?? INITIAL_FORM.deemedLandActualPrice,

    // 간주취득 — 건물 개수
    deemedRenovationType:
      (legacy.deemedRenovationType as "structural_change" | "use_change" | "major_repair")
      ?? INITIAL_FORM.deemedRenovationType,
    deemedRenovationDate:
      (legacy.deemedRenovationDate as string) ?? INITIAL_FORM.deemedRenovationDate,
    deemedRenovationActualUsageDate:
      (legacy.deemedRenovationActualUsageDate as string) ?? INITIAL_FORM.deemedRenovationActualUsageDate,
    deemedRenovationPrevStandardValue:
      (legacy.deemedRenovationPrevStandardValue as string) ?? INITIAL_FORM.deemedRenovationPrevStandardValue,
    deemedRenovationNewStandardValue:
      (legacy.deemedRenovationNewStandardValue as string) ?? INITIAL_FORM.deemedRenovationNewStandardValue,

    // 연부취득 — legacy에 없으면 INITIAL_FORM 기본값
    isInstallmentAcquisition: typeof legacy.isInstallmentAcquisition === "boolean"
      ? (legacy.isInstallmentAcquisition as boolean)
      : INITIAL_FORM.isInstallmentAcquisition,
    installmentContractDate:
      (legacy.installmentContractDate as string) ?? INITIAL_FORM.installmentContractDate,
    installmentTotalContractPrice:
      (legacy.installmentTotalContractPrice as string) ?? INITIAL_FORM.installmentTotalContractPrice,
    installments: Array.isArray(legacy.installments)
      ? (legacy.installments as FormState["installments"])
      : INITIAL_FORM.installments,
  };

  return form;
}
