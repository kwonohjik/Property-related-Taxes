/**
 * anchor — 이월과세 비교 카드(미채택 A·B 요약)의 장기보유특별공제 행 (소득세법 §97의2②3호 비교 · 2026-12-25 사용자 요청 조사).
 *
 * | # | 종전 | 지금 |
 * |---|---|---|
 * | CL-1 | A 카드에 장특·과세표준·산출세액 행이 없음(엔진이 값을 안 실음 — 양도차익 다음이 결정세액) | B 카드와 같은 행 |
 * | CL-2 | 재개발·분리 취득 자산 「장기보유특별공제 (0%) 21,080,330」 | 율 없이 금액만 |
 * | CL-3 | §97의3 특례 — 섞은 율 | 「임대분 70% · 그 밖 26%」 |
 * | CL-4 | 율이 하나인 자산 · 공제 0원 | 종전 그대로 |
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { CarryoverScenarioAFilingCard } from "@/components/calc/results/transfer/CarryoverScenarioAFilingCard";
import { CarryoverScenarioBFilingCard } from "@/components/calc/results/transfer/CarryoverScenarioBFilingCard";
import { scenarioLthdLabel } from "@/components/calc/results/transfer/CarryoverScenarioSummaryCard";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { case44RedevelopmentInfo } from "../tax-engine/transfer-tax/redevelopment/_helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const R973 = {
  type: "rental_97_3", registrationDate: D("2014-01-01"), rentalStartDate: D("2014-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-01-01"),
  isNationalHousingScale: true, officialPriceAtStart: 200_000_000, region: "capital", rentalContinuesToTransfer: true, isPrivateConstructionRental: true,
};
/** 증여 2024-01-01 · 증여자 취득 2010-01-01 · 양도 2027-03-02 9억. `donorPrice`가 증여 평가액 5억보다 크면 B가 채택된다. */
const detail = (over: Any = {}, donorPrice = 300_000_000): Any =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: 900_000_000, transferDate: D("2027-03-02"), acquisitionDate: D("2024-01-01"), acquisitionPrice: 500_000_000, expenses: 0,
      isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, acquisitionCause: "carryover_gift", standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 400_000_000,
      carryoverTaxation: { giftRegistryDate: D("2024-01-01"), donorAcquisitionDate: D("2010-01-01"), donorAcquisitionPrice: donorPrice, giftDateValuation: 500_000_000, giftTaxAmount: 0, useEstimatedAcquisition: false },
      ...over,
    } as never),
    makeMockRates(),
  ).carryoverTaxationDetail;
const cardA = (d: Any) => render(<CarryoverScenarioAFilingCard scenarioA={d.scenarioA} adopted={false} transferPrice={900_000_000} />).container.textContent ?? "";
const cardB = (d: Any) => render(<CarryoverScenarioBFilingCard scenarioB={d.scenarioB} adopted={false} transferPrice={900_000_000} />).container.textContent ?? "";

describe("이월과세 비교 카드 — 장기보유특별공제 행", () => {
  it("CL-1 B가 채택되면 A 카드도 장특 → 과세표준 → 산출세액을 적는다", () => {
    const d = detail({}, 700_000_000);
    expect(d.adoptedScenario).toBe("B");
    // 2억 × 30%(증여자 취득일부터 17년 → 표1 한도 30%) = 60,000,000 · 과세표준 2억 − 6천만 − 250만
    expect(d.scenarioA).toMatchObject({ transferGain: 200_000_000, longTermHoldingDeduction: 60_000_000, longTermHoldingRate: 0.3, taxBase: 137_500_000 });
    expect(cardA(d)).toContain(`양도차익200,000,000장기보유특별공제 (30%)60,000,000과세표준137,500,000산출세액${d.scenarioA.calculatedTax.toLocaleString("ko-KR")}결정세액`);
  });

  it("CL-2 재개발 — 분기마다 율이 달라 「(0%)」를 적지 않는다", () => {
    const d = detail({ propertyType: "redevelopment_apt", redevelopment: { ...case44RedevelopmentInfo(), approvalDate: D("2024-01-02") } });
    expect(d.scenarioB.longTermHoldingRate).toBe(0);
    expect(d.scenarioB.longTermHoldingDeduction).toBeGreaterThan(0);
    const won = d.scenarioB.longTermHoldingDeduction.toLocaleString("ko-KR");
    expect(cardB(d)).toContain(`장기보유특별공제${won}`);
    expect(cardB(d)).not.toContain("(0%)");
    expect(cardA(d)).toContain(`장기보유특별공제${d.scenarioA.longTermHoldingDeduction.toLocaleString("ko-KR")}`);
  });

  it("CL-3 §97의3 특례 — 두 율을 적는다", () => {
    const d = detail({ reductions: [R973] }, 700_000_000);
    expect(d.adoptedScenario).toBe("B");
    expect(d.scenarioA.longTermHoldingRateText).toBe("임대분 70% · 그 밖 30%");
    // 2억 × 2/3 × 70% + 나머지 × 30%
    expect(d.scenarioA.longTermHoldingDeduction).toBe(Math.floor(133_333_333 * 0.7) + Math.floor(66_666_667 * 0.3));
    expect(cardA(d)).toContain("장기보유특별공제 (임대분 70% · 그 밖 30%)113,333,333");
  });

  it("CL-4 율이 하나면 종전 표기 · 옛 이력(A 값 없음)은 행을 그리지 않는다", () => {
    const d = detail();
    expect(d.adoptedScenario).toBe("A");
    expect(d.scenarioB.longTermHoldingRateText).toBeUndefined();
    expect(cardB(d)).toContain("장기보유특별공제 (6%)24,000,000");
    expect(scenarioLthdLabel({ longTermHoldingDeduction: 0, longTermHoldingRate: 0 })).toBe("장기보유특별공제 (0%)");
    expect(scenarioLthdLabel({ longTermHoldingDeduction: 5 })).toBe("장기보유특별공제");
    const { longTermHoldingDeduction: _l, longTermHoldingRate: _r, taxBase: _t, calculatedTax: _c, ...old } = d.scenarioA;
    void [_l, _r, _t, _c];
    expect(cardA({ scenarioA: old })).not.toContain("장기보유특별공제");
  });
});
