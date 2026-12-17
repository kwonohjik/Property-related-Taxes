/**
 * HousingPayableTaxCalcCard — 화면 경로(주택별 직전 공시 priorAssessedValue 전송) 혼재 ⓐ 산출근거.
 *
 * 일부 주택만 고지서 직접입력이면 ⓐ = 직접입력 주택 고지서 합 + 자동 주택(주택별 §122 상한 후)인데,
 * 카드는 그 합계 전체를 「직접입력 합계」라고 표시했다(예: 직접 5,000,000 + 자동 1,365,000 → 「직접입력 합계 : 6,365,000원」).
 * 이제 주택별로 그린다 — 직접입력 주택은 고지서 금액, 자동 주택은 기존 산출 행.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HousingPayableTaxCalcCard } from "../../components/calc/results/comprehensive-payable-calc";
import { calculateComprehensiveTax } from "../../lib/tax-engine/comprehensive-tax";

afterEach(cleanup);

const prior = {
  assessedValue: 1_800_000_000,
  isOneHouseOwner: false,
  priorHouseValues: [1_100_000_000, 700_000_000],
  taxableHouseCount: 2,
};
function input(p2Direct?: number) {
  return {
    assessmentYear: 2022,
    isOneHouseOwner: false,
    properties: [
      { propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none", propertyTaxAmount: 5_000_000, priorAssessedValue: 1_100_000_000 },
      {
        propertyId: "p2",
        assessedValue: 1_000_000_000,
        exclusionType: "none",
        priorAssessedValue: 700_000_000,
        ...(p2Direct !== undefined ? { propertyTaxAmount: p2Direct } : {}),
      },
    ],
    previousYearAuto: prior,
  } as never;
}

function open(result: ReturnType<typeof calculateComprehensiveTax>, formProps: object[]) {
  render(<HousingPayableTaxCalcCard result={result} properties={formProps as never} />);
  fireEvent.click(screen.getByRole("button", { name: /종합부동산세 납부할 세액 산출 근거/ }));
  return screen.getByTestId("payable-step2").parentElement!.textContent ?? "";
}

describe("혼재 ⓐ 산출근거 — 주택별 (화면 경로)", () => {
  it("직접입력 주택은 고지서 금액 · 자동 주택은 세부담 상한 행 · 합계는 두 주택의 합 — 「직접입력 합계」에 자동분이 섞이지 않는다", () => {
    const r = calculateComprehensiveTax(input());
    expect(r.propertyTaxCredit.totalPropertyTax).toBe(6_365_000);
    const text = open(r, [{ propertyTaxAmount: "5,000,000" }, {}]);
    expect(text).not.toContain("직접입력 합계 : 6,365,000원");
    expect(text).toContain("≪주택 1≫");
    expect(text).toContain("재산세 부과세액(고지서 기재) : 5,000,000원");
    expect(text).toContain("≪주택 2≫");
    expect(text).toContain("세부담 상한액 : 1,050,000원 × 130% = 1,365,000원");
    expect(text).toContain("부과된 재산세액 합계 : 6,365,000원");
  });

  it("직접입력 주택에는 자동 산출 행(과표·누진공제)을 그리지 않는다 — 고지서 금액과 무관한 표준세율 계산이 보이면 오해", () => {
    const text = open(calculateComprehensiveTax(input()), [{ propertyTaxAmount: "5,000,000" }, {}]);
    // 주택 1(15억, 직접) 자동 산출 행 = 과표 9억 → 9억 × 0.4% − 63만 = 2,970,000. 이 값이 주택 1 아래 보이면 안 된다.
    expect(text).not.toContain("2,970,000원");
  });

  it("전부 직접입력 — 종전 「직접입력 합계」 한 줄 그대로", () => {
    const r = calculateComprehensiveTax(input(3_000_000));
    const text = open(r, [{ propertyTaxAmount: "5,000,000" }, { propertyTaxAmount: "3,000,000" }]);
    expect(text).toContain("직접입력 합계 : 8,000,000원");
    expect(text).not.toContain("≪주택 1≫");
  });

  it("옛 이력(주택별 직접입력 플래그 없음) — 폼에 직접입력이 있으면 종전 표시 유지(하위호환)", () => {
    const r = calculateComprehensiveTax(input());
    const legacy = {
      ...r,
      properties: r.properties.map((p) => {
        const { propertyTaxDirectInput: _drop, ...rest } = p as typeof p & { propertyTaxDirectInput?: boolean };
        return rest;
      }),
    };
    const text = open(legacy as never, [{ propertyTaxAmount: "5,000,000" }, {}]);
    expect(text).toContain("직접입력 합계 : 6,365,000원");
  });
});
