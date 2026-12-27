/**
 * anchor: 겸용주택 실거래가 + 「취득 당시 개별주택가격 미공시」 ⑧ 문구 — 막히는 이유가 그 토글임을 말하지 않고 칸으로 이동하지 않았다.
 * 토글을 끄거나 환산취득가 모드로 입력하라고 적고, 오류를 누르면 토글로 간다. 환산취득가 모드는 막지 않는다(대조).
 */
import { describe, expect, it } from "vitest";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";
import { allIssues } from "./_helpers/redev-one-house-route";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

type Form = ReturnType<typeof createDefaultTransferFormData>;

const MIXED = {
  assetKind: "housing", isMixedUseHouse: true, residentialFloorArea: "60", nonResidentialFloorArea: "40", buildingFootprintArea: "50",
  mixedUseTotalLandArea: "900", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "900000000", mixedTransferCommercialBuildingPrice: "300000000",
  mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "300000000", mixedAcqCommercialBuildingPrice: "100000000", mixedAcqLandPricePerSqm: "1000000",
  acquisitionCause: "purchase", acquisitionDate: "2000-01-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "400000000",
};
const house = (i: number, over: Record<string, unknown> = {}) => ({
  ...makeDefaultAsset(i), addressJibun: `서울 강남구 테스트동 ${i}-1`, assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2000-03-01",
  useEstimatedAcquisition: false, fixedAcquisitionPrice: "300000000", actualSalePrice: "600000000", standardPriceAtTransfer: "500000000",
  standardPriceAtAcq: "250000000", residenceInputMode: "direct", residencePeriods: [], ...over,
});
const mixed = (i: number) => house(i, MIXED);
const form = (td: string, assets: unknown[]): Form =>
  withIdentityHousingBuildingStdOnForm({
    ...createDefaultTransferFormData(), assets, transferDate: td, contractTotalPrice: "1200000000",
    householdHousingCount: "2", isOneHousehold: false, residencePeriodMonths: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
  } as unknown as Form);
const phd = (over: Record<string, unknown>) =>
  allIssues(form("2024-06-01", [house(1, { ...MIXED, usePreHousingDisclosure: true, ...over })])).filter((i) => i.message.includes("개별주택가격 미공시"));

describe("겸용 실거래가 × 개별주택가격 미공시", () => {
  it("토글을 끄는 방법을 적고 그 칸을 가리킨다", () => {
    const [issue] = phd({});
    expect(issue.field).toBe("usePreHousingDisclosure");
    expect(issue.message).toContain("「취득 당시 개별주택가격 미공시」를 끄거나 환산취득가 모드로 입력하세요.");
  });

  it("대조 — 환산취득가 모드는 이 문구로 막지 않는다", () => {
    expect(phd({ useEstimatedAcquisition: true }).filter((i) => i.message.includes("지원하지 않습니다"))).toEqual([]);
  });
});
