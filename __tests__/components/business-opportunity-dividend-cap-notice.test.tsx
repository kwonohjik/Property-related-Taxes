/**
 * @vitest-environment jsdom
 *
 * §45의4 배당소득 공제 비율 1 한도(국세청 2026 신고안내 사례 1 · 사용자 결정 2026-12-11) — 엔진 echo `dividendRatioCapped`가 켜질 때만
 * 결과 카드에 «확인 필요» 고지가 나온다(당초·정산 각각).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { BusinessOpportunityResultSection } from "@/components/calc/results/BusinessOpportunityResultSection";
import type { BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

afterEach(cleanup);

const base = (over: Partial<BusinessOpportunityInput>): BusinessOpportunityInput => ({
  fiscalYearEndDate: "2024-12-31",
  fiscalYearMonths: 12,
  profitMode: "division",
  divisionProfit: 1_000_000_000,
  corpTaxComputed: 200_000_000,
  corpTaxCredits: 0,
  corpIncome: 2_000_000_000,
  doneeRatio: { numer: 40, denom: 100 },
  groupRatio: { numer: 40, denom: 100 },
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  dividendIncome: 50_000_000,
  ...over,
});

const renderFor = (input: BusinessOpportunityInput) =>
  render(<BusinessOpportunityResultSection detail={calcBusinessOpportunityGift(input).businessOpportunityDetail!} />);

describe("§45의4 배당 공제 비율 1 한도 고지", () => {
  it("당초 — 비율 2.25(배당가능이익 10억)면 고지 · 공제액 = 배당소득 50,000,000", () => {
    const { queryByTestId } = renderFor(base({ distributableProfit: 1_000_000_000 }));
    expect(queryByTestId("bo-r-dividend-cap-notice")).not.toBeNull();
    expect(queryByTestId("bo-r-dividend")?.textContent).toBe("50,000,000원");
  });

  it("당초 — 비율 0.45(배당가능이익 50억)면 고지 없음", () => {
    const { queryByTestId } = renderFor(base({ distributableProfit: 5_000_000_000 }));
    expect(queryByTestId("bo-r-dividend-cap-notice")).toBeNull();
    expect(queryByTestId("bo-r-dividend")?.textContent).toBe("22,500,000원");
  });

  it("정산 — 영 ⑥ 비율이 1 이상이면 정산 카드에 고지", () => {
    const years = [
      { fiscalYearEndDate: "2025-12-31", months: 12, divisionProfit: 1_500_000_000, corpTaxComputed: 200_000_000, corpTaxCredits: 0, corpIncome: 3_000_000_000, distributableProfit: 1_000_000_000 },
      { fiscalYearEndDate: "2026-12-31", months: 12, divisionProfit: 1_500_000_000, corpTaxComputed: 200_000_000, corpTaxCredits: 0, corpIncome: 3_000_000_000, distributableProfit: 1_000_000_000 },
    ];
    const { queryByTestId } = renderFor(
      base({
        distributableProfit: 1_000_000_000,
        settlement: { provisionDate: "2024-03-01", years, dividendIncome: 100_000_000, initialDeemedValue: 900_000_000, initialTaxPaid: 203_700_000, filedOnTime: true },
      }),
    );
    expect(queryByTestId("bo-r-s-dividend-cap-notice")).not.toBeNull();
    expect(queryByTestId("bo-r-s-dividend")?.textContent).toBe("100,000,000원");
  });
});
