import { acquisitionTaxInputSchema } from "../../../lib/validators/acquisition-input";

/** 4개 감면의 신규 필드를 담아 스키마를 통과시킨 뒤 키가 그대로 남는지 */
export function isZodKeyKept(): boolean {
  const body = {
    propertyType: "housing", acquisitionCause: "purchase", reportedPrice: 200_000_000, acquiredBy: "individual",
    balancePaymentDate: "2026-06-01", houseCountAfter: 1,
    regionCode: "51820",
    isPopDeclineReduction: true, popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: false, popDeclineOrdinanceRate: 0.1,
    isUnsoldAptReduction: true, unsoldAptConfirmed: true, unsoldAptFirstFromBuilder: true, unsoldAptOccupiedUnderYear: true, unsoldAptIsApartment: true, unsoldAptOrdinanceRate: 0.05,
    isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingExistingArea: 10, ruralHousingOvercrowded: false, ruralHousingResided1Year: true, ruralHousingResidentAtAcq: true,
    isVacantHouseReduction: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseDemolishDateKind: "actual", vacantHouseConfirmed: true, vacantHouseMultiUnit: true, vacantHouseAllUnitsVacant: true, vacantHouseOrdinanceRate: 0.25,
  };
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  if (!parsed.success) return false;
  return Object.keys(body).every((k) => (parsed.data as Record<string, unknown>)[k] !== undefined);
}
