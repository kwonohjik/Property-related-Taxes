/** 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 anchor 공용 시료 (계획 acquisition-business-58-2-58-3-80.plan.md §1·§8) */
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const common = { acquiredBy: "corporation", houseCountAfter: 1, isRegulatedArea: false } as const;

/** 시군구 코드 시료 — 강릉시(비수도권) · 수원(수도권) · 연천군(수도권 접경 인구감소지역) */
export const SGG = { nonCapital: "51150", capital: "41110", capitalDecline: "41800", nonCapitalDecline: "51230" } as const;

/** 매매(유상) — 잔금일 2026-12-15 · 등기일 2026-12-20 (계획 §1 공통) */
export const bought = (propertyType: "land" | "building", price: number, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    ...common, propertyType, acquisitionCause: "purchase", reportedPrice: price,
    balancePaymentDate: "2026-12-15", registrationDate: "2026-12-20", ...x,
  } as AcquisitionTaxInput);

/** 건물 신축(원시취득) 공사비 — 사용승인일이 취득일 */
export const built = (cost: number, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    ...common, propertyType: "building", acquisitionCause: "new_construction", reportedPrice: 0,
    constructionCost: cost, usageApprovalDate: "2026-12-15", ...x,
  } as AcquisitionTaxInput);

/** §58의2 설립자(직접 사용) 공통 입력 */
export const kc = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, ...x,
});
/** §58의3 창업중소기업 공통 입력 — 창업일 2022-03-01 · 청년 → 취득 2026-12-15는 5년 안 */
export const su = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: true, startupOutsideCongestion: "yes",
  startupIndustry: "manufacturing", startupIndustryExcluded: false, startupNotExcludedCase: true, startupSameBusiness: true,
  startupSme: true, startupDirectUseWhole: true,
  startupFoundedRegionCode: SGG.nonCapital, startupPropertyRegionCode: SGG.nonCapital, ...x,
});
/** §80 공장 지방 이전 공통 입력 — 요건 날짜 모두 충족(취득 2026-12-15 · 토지만 취득(동시 취득 아님) · 착공 2027-02-01 · 사업 시작 2027-01-10) */
export const fr = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isFactoryRelocReduction: true, factoryRelocFromMajorCity: true, factoryRelocToOutsideCongestion: "yes", factoryRelocMovedAfter2022: true,
  factoryRelocIndustryScale: true, factoryRelocOldOperationStartDate: "2015-03-01", factoryRelocOldOperationStopDate: "2026-12-01",
  factoryRelocOldLeased: "no", factoryRelocNewBusinessStartDate: "2027-01-10", factoryRelocOldClosedDate: "2027-03-31",
  factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: "2027-02-01", minTaxSameOwnerPriorTax: 0, ...x,
});
