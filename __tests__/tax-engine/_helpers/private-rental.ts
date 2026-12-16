/**
 * 민간임대사업자 취득세 감면(지특법 §31①② · §31의3①②) anchor 공용 팩토리
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §8)
 *
 * 기본 = 개인 · 비조정 · 1주택 · 공공지원 등록 · 공동주택(아파트 외) 55㎡ · 건축주로부터 최초 분양(② 경로).
 * 등록일 = 취득일(기한 안). 2022.1.1. 이후 취득의 최소납부 합산 칸은 0으로 둔다.
 */
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

export function rentalBuy(price: number, date: string, x: Partial<AcquisitionTaxInput> = {}) {
  return calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: date,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 55,
    isMetropolitanRegion: false,
    isPrivateRentalReduction: true,
    rentalRegistrationType: "public_support",
    rentalRegistrationDate: date,
    rentalUnitKind: "other_multi_unit",
    rentalFirstFromBuilder: true,
    minTaxSameOwnerPriorTax: 0,
    ...x,
  } as AcquisitionTaxInput);
}

export const rentalNotes = (r: ReturnType<typeof rentalBuy>) => r.warnings.join(" | ");
