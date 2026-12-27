/** anchor — §99의2 감면대상기존주택의 배율 초과 토지 제외가 결과 화면(감면 카드·상세명세서 산식)에 드러난다. 계획서: docs/00-pm/housing-reduction-excess-land.plan.md */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { IncomeDeductionDetailCard } from "@/components/calc/results/transfer/IncomeDeductionDetailCard";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const R992 = {
  type: "unsold_99_2", houseType992: "existing_one_house", contractDate992: D("2013-04-10"), acquisitionPrice992: 200_000_000, exclusiveAreaSqm992: 84, meetsHouseTypeRequirement992: true,
  meetsOneHouseSellerRequirement992: true, isNotRecontract992: true, hasConfirmationSeal992: true, isOfficetel992: false,
  standardPriceAtAcquisition992: 200_000_000, standardPriceAt5Years992: 300_000_000, standardPriceAtTransfer992: 500_000_000,
};
const run = (t: string, one: boolean, area = 1000): Any =>
  calculateTransferTax(baseTransferInput({
    propertyType: "housing", transferPrice: 1_000_000_000, transferDate: D(t), acquisitionPrice: 0, isOneHousehold: one, householdHousingCount: one ? 1 : 2, residencePeriodMonths: one ? 36 : 0,
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000,
    landStandardPriceAtTransfer: 800_000_000, buildingStandardPriceAtTransfer: 200_000_000, acquisitionDate: D("2013-05-01"), landAcquisitionDate: D("2013-05-01"), buildingFootprintArea: 55, acquisitionArea: area,
    appurtenantLandZone: "non_urban", reductions: [R992],
  } as never), makeMockRates());
const card = (r: Any) => render(<IncomeDeductionDetailCard kind="unsold_99_2" result={r.unsold992Detail} calculatedTax={r.calculatedTax} />).container;
const statement = (r: Any, key: string) => render(<>{((buildStatementItems as Any)(r) as Any).get(key)?.formula}</>).container.textContent ?? "";

describe("§99의2 감면대상기존주택 — 배율 초과 토지 제외 표시", () => {
  it("5년 이내: 카드가 제외한 소득과 §90① 산식을 보인다(「산출세액 × 100%」 아님)", () => {
    const r = run("2017-06-01", false);
    const text = card(r).textContent!;
    expect(text).toContain("양도소득금액 277,200,000은 감면 대상에서 뺐습니다");
    expect(r.unsold992Detail.reductionFormula).toBe(
      "산출세액 258,690,000 × (감면소득 426,800,000) ÷ (과세표준 701,500,000) = 157,389,724, 감면소득 = (감면 대상 소득 426,800,000 − 기본공제 0) × 100%",
    );
    const formula = card(r).querySelector('[data-testid="hybrid-excluded-land-formula"]')!.textContent!;
    expect(formula).not.toContain("÷"); // 분수로 그린다
    for (const v of ["산출세액 258,690,000", "감면소득 426,800,000", "과세표준 701,500,000", "157,389,724"]) expect(formula).toContain(v);
    expect(text).not.toContain("감면세액 = 산출세액 × 감면율");
    expect(statement(r, "reductionTargetIncome")).toContain("감면대상 주택과 배율 이내 토지 양도소득금액 426,800,000");
  });
  it("5년 후 · 초과분만 과세: 차감 0의 사유가 기준시가가 아니라 토지 제외다", () => {
    const r = run("2026-06-01", true);
    expect(card(r).textContent).toContain("양도소득금액 233,100,000은 감면 대상에서 뺐습니다");
    const f = statement(r, "incomeDeductionTarget") || [...((buildStatementItems as Any)(r) as Any).values()].map((x: Any) => render(<>{x.formula}</>).container.textContent).join("\n");
    expect(f).toContain("배율을 넘는 토지의 소득을 빼면 감면 대상 양도소득금액이 없다");
    expect(f).not.toContain("기준시가 부호 조건");
  });
  it("초과분이 없으면 종전 표시 그대로", () => {
    const text = card(run("2017-06-01", false, 500)).textContent!;
    expect(text).toContain("감면세액 = 산출세액 × 감면율");
    expect(text).not.toContain("감면 대상에서 뺐습니다");
  });
});
