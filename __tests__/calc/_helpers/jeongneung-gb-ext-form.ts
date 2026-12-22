/**
 * 교재 정릉동 299-△ 증축 근생(사례 33의 2026.2.19. 양도판 · Image #27) 폼 — 일반건물 증축 anchor 공용.
 * 2003 일괄 매입 2억(일괄 취득 시 필요경비 8백만) + 2007 증축(환산) · 양도 3.3억. 기준시가는 앱 건물 기준시가 계산기 값.
 */
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

type O = Record<string, unknown>;

export function jeongneungGbExtForm(over: O = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2026-02-19",
    filingDate: "2026-04-30",
    contractTotalPrice: "330000000",
    householdHousingCount: "0",
    assets: [
      {
        ...makeDefaultAsset(1),
        addressJibun: "서울특별시 성북구 정릉동 299-△",
        assetKind: "general_building",
        acquisitionCause: "purchase",
        gbBuildingAcquisitionCause: "purchase",
        hasSeperateLandAcquisitionDate: false,
        landAcquisitionDate: "2003-03-17",
        acquisitionDate: "2003-03-17",
        useEstimatedAcquisition: false,
        fixedAcquisitionPrice: "200000000",
        gbBundledAcquisitionExpenses: "8000000",
        gbAcqLandPricePerSqm: "1400000",
        gbAcqBuildingValue: "16997190",
        gbLandArea: "57",
        gbBuildingArea: "167.45",
        gbOriginalBuildingArea: "83.73",
        gbBuildingFootprintArea: "57",
        gbZoneType: "general_residential",
        gbTransferLandPricePerSqm: "6262000",
        gbTransferBuildingValue: "8373000",
        gbHasExtension: true,
        gbExtensionDate: "2007-07-24",
        gbExtensionArea: "83.72",
        gbExtensionAcquisitionCause: "newConstruction",
        gbExtensionAcquisitionMode: "estimated",
        gbTransferExtensionBuildingStdPrice: "48306440",
        gbAcquisitionExtensionBuildingStdPrice: "40604200",
        actualSalePrice: "330000000",
        ...over,
      },
    ],
  } as unknown as TransferFormData;
}
