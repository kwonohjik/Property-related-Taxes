/**
 * anchor(⑦) — 2005.4.30. 전 상속 겸용주택에 §164⑧ 준용 가액을 직접 넣으면, 결과 카드가 「최초공시 × 합계 ÷ 합계」 산식 대신 입력값임을 적는다.
 * 두 합계가 같아 종전 산식은 최초공시 가격(200,000,000)을 유도하므로 표시값과 어긋난다. 계획서: docs/00-pm/mixed-163-9-direct-housing-price.plan.md
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { calcMixedUseTransferTaxIdN as calcMixed } from "../tax-engine/_helpers/mixed-use-identity-std";
import { MixedUseCalculationSections } from "@/components/calc/results/mixed-use/MixedUseCalculationSections";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const PRICE = 197_983_501;
const calc = (firstBuilding: number) =>
  calcMixed(
    1_500_000_000, D("2024-03-01"),
    {
      residentialFloorArea: 100, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 200,
      landAcquisitionDate: D("2005-04-09"), buildingAcquisitionDate: D("2005-04-09"),
      transferStandardPrice: { housingPrice: 600_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 5_000_000, housingBuildingPrice: 100_000_000 },
      acquisitionStandardPrice: { housingPrice: PRICE, commercialBuildingPrice: 50_000_000, landPricePerSqm: 1_400_000 },
      acquisitionByInheritance: true, sec163_9Compare: { era: "clause", cause: "inheritance", commercialOutsideClause: true },
      usePreHousingDisclosure: true,
      preHousingDisclosure: {
        firstDisclosureDate: D("2005-04-30"), firstDisclosureHousingPrice: 200_000_000, landArea: 100,
        landPricePerSqmAtAcquisition: 1_400_000, buildingStdPriceAtAcquisition: 40_000_000,
        landPricePerSqmAtFirstDisclosure: 1_400_000, buildingStdPriceAtFirstDisclosure: firstBuilding,
        transferHousingPrice: 600_000_000, landPricePerSqmAtTransfer: 5_000_000, buildingStdPriceAtTransfer: 100_000_000,
      },
      isMetropolitanArea: true, residencePeriodYears: 0,
    } as unknown as MixedUseAssetInput,
    makeMockRates(),
  );
const draw = (firstBuilding: number) =>
  render(
    <MixedUseCalculationSections
      breakdown={calc(firstBuilding)} selectedPrintIds={new Set()} openSections={{ apportion: true, housing: true, commercial: true, nbl: true, total: true }}
      toggleSection={() => {}} allSectionsOpen setAllSections={() => {}}
    />,
  ).container.textContent ?? "";

describe("직접 입력한 준용 가액의 결과 표시", () => {
  it("합계가 같으면 직접 입력 라벨·값, 최초공시 비율 산식 없음", () => {
    const t = draw(40_000_000);
    expect(t).toContain("취득당시 주택가액 (§164⑧ 준용 · 직접 입력)");
    expect(t).toContain(PRICE.toLocaleString());
    expect(t).toContain("취득시 합산기준시가 180,000,000 = 최초공시 합산기준시가 180,000,000");
    expect(t).not.toContain("환산 개별주택가격");
    expect(t).not.toContain("최초공시 개별주택가격 200,000,000");
  });
  it("합계가 다르면 종전 환산 산식 그대로", () => {
    const t = draw(50_000_000);
    expect(t).toContain("환산 개별주택가격");
    expect(t).toContain("최초공시 개별주택가격 200,000,000");
    expect(t).not.toContain("직접 입력한 가액");
  });
});
