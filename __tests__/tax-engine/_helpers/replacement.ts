/**
 * 토지수용 대체취득 감면(지특법 §73) anchor 공용 팩토리
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §8)
 *
 * 기본 = 개인 · 비조정 · 1주택 · 전용 100㎡ · 비수도권 · 매매 · 같은 시·도 · 부재부동산 아님 ·
 * 사업인정고시일 2024-01-01 · 마지막 보상금 받은 날 2024-06-10 · 대체 부동산 계약일 2025-05-01 · 이미 충당 0.
 */
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

export function replBuy(price: number, compensation: number, date: string, x: Partial<AcquisitionTaxInput> = {}) {
  return calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: date,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 100,
    isMetropolitanRegion: false,
    isReplacementReduction: true,
    replacementPath: "replacement",
    replacementStartKind: "project_notice",
    replacementStartDate: "2024-01-01",
    replacementCompensationTotal: compensation,
    replacementCompensationUsed: 0,
    replacementBasisKind: "last_payment",
    replacementBasisDate: "2024-06-10",
    replacementContractDate: "2025-05-01",
    replacementRegion: "same_sido",
    replacementAbsentee: "no",
    ...x,
  } as AcquisitionTaxInput);
}
