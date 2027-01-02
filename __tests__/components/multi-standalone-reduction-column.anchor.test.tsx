/**
 * anchor(⑦ 다건) — 「건별 배분」 표의 「건별 단독감면」은 `standaloneReduction`(단건 계산기 값)만 그린다.
 * 값의 단건 일치는 `__tests__/calc/multi-standalone-reduction.anchor.test.ts`가 본다 — 여기는 화면이다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { calculateTransferTaxAggregate, type AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { ReductionDetailCards } from "@/components/calc/results/transfer/ReductionDetailCards";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const farm = (id: string, transferPrice: number) => ({
  ...baseTransferInput({
    propertyType: "land", isOneHousehold: false, householdHousingCount: 0, transferPrice, acquisitionPrice: 100_000_000,
    acquisitionDate: new Date("2005-02-18"), transferDate: new Date("2023-05-01"), reductions: [{ type: "self_farming", farmingYears: 15 }],
  }),
  propertyId: id,
  propertyLabel: id,
});

const aggregate = (ids: string[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2023, annualBasicDeductionUsed: 0, properties: ids.map((id) => farm(id, 500_000_000) as never) },
    makeMockRates(),
  );

/** route가 싣는 표시 필드를 결과에 얹는다. */
const withField = (r: AggregateTransferResult, of: (id: string) => { amount: number; types: string[] }) => ({
  ...r,
  properties: r.properties.map((p) => ({ ...p, standaloneReduction: of(p.propertyId) })),
});

function view(result: AggregateTransferResult) {
  const properties = result.properties.map((p) => ({ propertyId: p.propertyId, propertyLabel: p.propertyLabel })) as unknown as PropertyItem[];
  const { container } = render(<MultiTransferTaxResultView result={result} properties={properties} taxYear={2023} />);
  const section = container.querySelector('[data-print-id="reduction-recalc"]')!;
  return {
    section,
    // [자산, 건별 산출세액, 건별 단독감면, 감면대상소득, 배분 감면]
    cells: [...section.querySelectorAll("tbody tr")].map((tr) => tr.querySelectorAll("td")[2].textContent),
  };
}

describe("건별 단독감면 열", () => {
  it("필드 값을 그리고, 표 아래에 열의 뜻을 적는다", () => {
    const { section, cells } = view(withField(aggregate(["A", "B"]), (id) => ({ amount: id === "A" ? 12_345_678 : 23_456_789, types: ["self_farming"] })));
    expect(cells).toEqual(["12,345,678", "23,456,789"]);
    expect(section.querySelector('[data-testid="standalone-reduction-note"]')?.textContent).toContain("이 자산만 신고한다고 가정해");
  });

  it("단독 계산에서 고른 감면이 다르면 유형을 함께 적는다", () => {
    const { cells } = view(withField(aggregate(["A"]), () => ({ amount: 100_000_000, types: ["public_expropriation"] })));
    expect(cells).toEqual(["100,000,000공익사업용 토지 수용 (§77)"]);
  });

  it("카드가 여러 장인 물건은 한 번만 — 「물건 전체」", () => {
    const { cells } = view(withField(aggregate(["land#p1", "building#p1"]), () => ({ amount: 69_629_333, types: ["self_farming"] })));
    expect(cells).toEqual(["69,629,333물건 전체", ""]);
  });

  it("옛 저장 결과(필드 없음)는 「—」 — 기본공제 전 값으로 대신하지 않는다", () => {
    expect(view(aggregate(["A", "B"])).cells).toEqual(["—", "—"]);
  });
});

/** 자산 아코디언의 감면 상세 카드 — 합산 문맥에서 자산 단독 감면세액(기본공제 전)을 적으면 「건별 단독감면」 열과 다른 값이 나란히 보인다. */
describe("합산 문맥의 감면 상세 카드는 자산 단독 감면세액을 적지 않는다", () => {
  const details = {
    rental97TaxDetail: {
      id: "rental_97_main", isEligible: true, effectCategory: "tax_amount", reductionRate: 0.5, reductionAmount: 85_030_000,
      isFullExemption: false, rentalGainRatio: 1, legalBasis: "조특법 §97①", ineligibleReasons: [],
    },
    newHousingReductionDetail: {
      isEligible: true, ineligibleReasons: [], matchedArticleCode: "99-1", reductionScope: "tax_amount", reductionRate: 1,
      reductionAmount: 654_600_000, isWithinFiveYearWindow: true, reducibleGain: 1_000_000_000, fiveYearRatio: 1,
      isExcludedFromHouseCount: false, isExcludedFromMultiHouseSurcharge: false, warnings: [],
    },
  };
  const text = (aggregatedContext: boolean) =>
    render(
      <ReductionDetailCards result={details as never} calculatedTax={170_060_000} taxBase={487_500_000} longTermHoldingDeduction={0} aggregatedContext={aggregatedContext} />,
    ).container.textContent!;

  it("다건 · 함께 양도 — §97 카드와 신축주택 카드 모두 금액 없음", () => {
    const shown = text(true);
    expect(shown).not.toContain("85,030,000");
    expect(shown).not.toContain("654,600,000");
    expect(shown).toContain("합산 재계산 후 확정");
  });

  it("단건은 종전대로 금액을 적는다", () => {
    const shown = text(false);
    expect(shown).toContain("85,030,000");
    expect(shown).toContain("654,600,000");
  });
});
