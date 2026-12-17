/**
 * 주거환경개선·재개발 감면(지특법 §74④⑤) anchor 공용 팩토리
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §8)
 *
 * 기본 = 개인 · 비조정 · 1주택 · 비수도권 · 신축(원시취득 2.8%) · 취득일 2025-06-10 · 사업시행계획 인가 2021-03-01 · 관리처분 인가 2023-05-01.
 */
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

/** 신축 주택(사용승인일 = 취득일) — 감면 입력은 x로 얹는다 */
export function urbanBuild(price: number, areaSqm: number, date: string, x: Partial<AcquisitionTaxInput> = {}) {
  return calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "new_construction",
    acquiredBy: "individual",
    constructionCost: price,
    usageApprovalDate: date,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm,
    isMetropolitanRegion: false,
    isUrbanRedevReduction: true,
    urbanRedevPlanApprovalDate: "2021-03-01",
    ...x,
  } as AcquisitionTaxInput);
}

/** 매매(분양·체비지 매수) — 잔금일 = 취득일 */
export function urbanBuy(price: number, areaSqm: number, date: string, x: Partial<AcquisitionTaxInput> = {}) {
  return calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: date,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm,
    isMetropolitanRegion: false,
    isUrbanRedevReduction: true,
    urbanRedevPlanApprovalDate: "2021-03-01",
    ...x,
  } as AcquisitionTaxInput);
}

/** 재개발 소유자(⑤3호) 입력 묶음 */
export const RD_OWNER = {
  urbanRedevProject: "redevelopment",
  urbanRedevClause: "owner",
  urbanRedevOwnerStatus: "owner",
  urbanRedevHousehold: "one_house",
  urbanRedevMgmtPlanDate: "2023-05-01",
} as const;

/** 주거환경개선 소유자(④3호) 입력 묶음 */
export const HI_OWNER = {
  urbanRedevProject: "housing_improvement",
  urbanRedevClause: "owner",
  urbanRedevOwnerStatus: "owner",
  minTaxSameOwnerPriorTax: 0,
} as const;
