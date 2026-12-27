/**
 * MHS2612-MS-18 — §155⑳ 시나리오 A(거주주택 + 장기임대) 폼 빌더(단건·다건 route anchor 공용).
 * 강남 거주주택 · 카드 918 임대주택 `units`호(2019-03-01 등록) · 명부는 `houses` 인자로 넘긴 행만(없으면 명부 없음).
 */
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

export type RentalAForm = ReturnType<typeof createDefaultTransferFormData>;

export const GANGNAM = "1168010100";

/** 명부의 임대주택 행 — 「장기임대」 표시만(등록 유형 매트릭스 없음) */
export const rentalRoster = (id: string): HouseEntry => ({
  id,
  region: "capital",
  regionCode: GANGNAM,
  acquisitionDate: "2016-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: true,
  rentalType: "A", rentalStartOfficialPrice: "300000000", // SR1225-12 — 유형 필수(결과 불변 유형)
  isApartment: false,
  isOfficetel: false,
  isUnsoldHousing: false,
});

const unit = (unitId: string) => ({
  ...makeDefaultRentalUnit(),
  unitId,
  businessRegistrationDate: "2019-03-01",
  rentalRegistrationDate: "2019-03-01",
  standardPriceAtRentalStart: "250,000,000",
  rentalInputMode: "direct" as const,
  rentalMonths: "90",
  requirementsConfirmed: true,
});

export function rentalAForm(opts: {
  transferDate: string;
  acquisitionDate: string;
  count: number;
  units: number;
  houses?: HouseEntry[];
  sale?: string;
  acq?: string;
}): RentalAForm {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionDate: opts.acquisitionDate,
    fixedAcquisitionPrice: opts.acq ?? "500,000,000",
    regionCode: GANGNAM,
    residenceInputMode: "direct",
    residencePeriodMonthsAsset: "48",
  };
  f.assets[0].rentalHousingException = {
    ...f.assets[0].rentalHousingException,
    applyException: true,
    scenario: "A",
    rentalUnits: Array.from({ length: opts.units }, (_, i) => unit(`u${i + 1}`)),
  };
  return Object.assign(f, {
    transferDate: opts.transferDate,
    contractTotalPrice: opts.sale ?? "1,500,000,000",
    residencePeriodMonths: "0",
    householdHousingCount: String(opts.count),
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: false,
    houses: opts.houses ?? [],
  });
}
