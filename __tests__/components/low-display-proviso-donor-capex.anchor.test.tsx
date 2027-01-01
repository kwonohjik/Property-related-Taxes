/**
 * anchor — 2026-08 리뷰 Low 2건(표시 전용).
 * 1) 겸용 §97②2호 단서(나목 채택)인데 카드·명세서가 「개산공제」·단서 적용 전 취득가액으로 적던 것.
 * 2) 개산공제라 반영되지 않는 증여자 자본적지출을 비교 카드가 「+금액」으로 적던 것.
 */
import { describe, it, expect, afterAll } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildAcquisitionPriceFormula, buildNecessaryExpenseFormula } from "@/components/calc/results/transfer/DetailedStatementAcqExpenseFormulas";
import { CarryoverComparisonCard } from "@/components/calc/results/transfer/CarryoverComparisonCard";
import { mixedUseDisplayedAcqPrice } from "@/lib/calc/mixed-use-part-acq-split";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calcMixedUseTransferTaxIdN } from "@/__tests__/tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";

const mixed = (capex: number) =>
  calcMixedUseTransferTaxIdN(1_500_000_000, new Date("2024-03-01"), {
    isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
    landAcquisitionDate: new Date("2009-03-01"), buildingAcquisitionDate: new Date("2009-03-01"),
    transferStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
    acquisitionStandardPrice: { housingPrice: 150_000_000, commercialBuildingPrice: 30_000_000, landPricePerSqm: 1_000_000 },
    residencePeriodYears: 10, zoneType: "general_residential", isMetropolitanArea: true, isOneHouseExempt: true, capitalExpenditure: capex,
  } as never, makeMockRates());

const textOf = (el: React.ReactElement) => {
  const c = render(el).container;
  // act 안에서 누른다 — 밖에서 누르면 남은 렌더가 jsdom이 닫힌 뒤에 돌아 「window is not defined」로 실행 전체가 실패한다.
  c.querySelectorAll("button").forEach((b) => fireEvent.click(b));
  return c.textContent ?? "";
};

// 자동 정리가 꺼져 있어 직접 떼어내고, 예약된 React 작업이 jsdom이 닫히기 전에 돌게 잠깐 기다린다
afterAll(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 50));
});

describe("겸용 §97②2호 단서 표시", { timeout: 30_000 }, () => {
  it("나목 채택 — 「개산공제」 산식 대신 필요경비, 취득가액 0", () => {
    const b = mixed(800_000_000);
    expect(b.necessaryExpenseProviso?.chosen).toBe("direct");
    const t = textOf(<MixedUseResultCard breakdown={b} />);
    expect(t).not.toMatch(/- 개산공제 [\d,]+/);
    expect(t).toContain("필요경비 218,181,818 (자본적지출·양도비 중 이 부분 몫)");
    expect(t).toContain("환산취득가액(단서 비교용 · 빼지 않음)");

    const r = mixedUseToFilingResult(b);
    expect(mixedUseDisplayedAcqPrice(b)).toBe(0);
    const acq = mixedUseDisplayedAcqPrice(b);
    expect(buildAcquisitionPriceFormula(r, false, 1_500_000_000, acq, 0)).toContain("취득가액 0");
    expect(buildNecessaryExpenseFormula(r, false, 800_000_000)).toContain("자본적지출·양도비 800,000,000");
    // 명세서 등식: 양도가액 − 취득가액 − 필요경비 = 양도차익
    expect(1_500_000_000 - acq - (r.expenses ?? 0)).toBe(r.transferGain);
  });

  it("가목(개산공제) 채택 — 종전 표시 그대로", () => {
    const b = mixed(500_000_000);
    expect(b.necessaryExpenseProviso?.chosen).toBe("estimated");
    const t = textOf(<MixedUseResultCard breakdown={b} />);
    expect(t).toMatch(/- 개산공제 [\d,]+/);
    expect(t).not.toContain("단서 비교용");
    expect(mixedUseDisplayedAcqPrice(b)).toBeGreaterThan(0);
  });
});

describe("증여자 자본적지출 표시", () => {
  const detail = (mode: string) =>
    calculateTransferTax(
      baseTransferInput({
        propertyType: "general_building", transferType: "burdened_gift", acquisitionCause: "carryover_gift",
        transferDate: new Date("2026-02-16"), acquisitionDate: new Date("2023-06-01"),
        transferPrice: 0, acquisitionPrice: 0, expenses: 0, isOneHousehold: false, householdHousingCount: 0,
        burdenedGiftInfo: {
          valuationMode: mode, lendingDepositTotal: 300_000_000, mortgageDebtAmount: 200_000_000, annualRentTotal: 0,
          landStdPriceAtTransfer: 600_000_000, buildingStdPriceAtTransfer: 200_000_000,
          landStdPriceAtAcquisition: 300_000_000, buildingStdPriceAtAcquisition: 100_000_000,
          carryoverDonorBasis: { landStdPriceAtAcquisition: 100_000_000, buildingStdPriceAtAcquisition: 50_000_000 },
        },
        carryoverTaxation: {
          donorRelation: "lineal", giftRegistryDate: new Date("2023-06-01"), donorAcquisitionDate: new Date("2010-01-01"),
          donorAcquisitionPrice: 100_000_000, useEstimatedAcquisition: false, giftTaxAmount: 0,
          giftDateValuation: 800_000_000, donorCapitalExpenditure: 200_000_000,
        },
      } as never),
      makeMockRates(),
    ).carryoverTaxationDetail!;

  it("개산공제 — 「+금액」 대신 반영하지 않음", () => {
    const t = textOf(<CarryoverComparisonCard detail={detail("sangjeungbeop_standard")} />);
    expect(t).toContain("개산공제를 적용해 반영하지 않음");
    expect(t).not.toContain("+200,000,000");
  });
});
