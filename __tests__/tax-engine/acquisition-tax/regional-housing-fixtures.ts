/** 인구감소지역·미분양·농어촌 주택개량·빈집 감면 anchor 공용 시료 (계획 acquisition-pop-decline-unsold-rural-vacant.plan.md §8 — 개인·비조정·1주택) */
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

/** 시군구 코드 시료 — 고성군(수도권 밖 인구감소지역) · 강릉시(관심지역) · 연천군(수도권 접경 인구감소지역) · 경주시(수도권 밖) · 수원(수도권) */
export const SGG = { decline: "51820", interest: "51150", capitalBorder: "41800", nonCapital: "47130", capital: "41110" } as const;

export const house = (price: number, date: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: date,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 84,
    ...x,
  } as AcquisitionTaxInput);

/** 신축(원시취득) — 공사비 + 사용승인일이 취득일 */
export const built = (cost: number, date: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "new_construction",
    acquiredBy: "individual",
    reportedPrice: 0,
    constructionCost: cost,
    usageApprovalDate: date,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 120,
    ...x,
  } as AcquisitionTaxInput);

export const pop = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  regionCode: SGG.decline, isPopDeclineReduction: true, popDeclineHousehold: "no_house", ...x,
});
export const unsold = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  regionCode: SGG.nonCapital, isUnsoldAptReduction: true, unsoldAptIsApartment: true, unsoldAptConfirmed: true,
  unsoldAptFirstFromBuilder: true, unsoldAptOccupiedUnderYear: true, ...x,
});
export const rural = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingOvercrowded: false, ...x,
});
export const vacant = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isVacantHouseReduction: true, vacantHouseConfirmed: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseMultiUnit: false, ...x,
});
