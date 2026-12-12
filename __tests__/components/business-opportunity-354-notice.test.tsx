/**
 * @vitest-environment jsdom
 *
 * §45의4 재산세제과-354 안내 — 당초 증여의제이익 0원이면 「증여세 미적용」 사유에 정산 안내가 붙고,
 * 정산 결과 카드는 당초 0원인데 정산증여의제이익이 있을 때 근거를 밝힌다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { BusinessOpportunityResultSection } from "@/components/calc/results/BusinessOpportunityResultSection";
import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";
import type { BusinessOpportunityInput, BusinessOpportunityYear } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

afterEach(cleanup);

const pct = (p: number) => ({ numer: p * 100, denom: 10_000 });
const year = (end: string, profit: number): BusinessOpportunityYear => ({
  fiscalYearEndDate: end,
  months: 12,
  divisionProfit: profit,
  corpTaxComputed: profit > 0 ? 200_000_000 : 0,
  corpTaxCredits: 0,
  corpIncome: profit > 0 ? 3_000_000_000 : 0,
});
const base = (over: Partial<BusinessOpportunityInput> = {}): BusinessOpportunityInput => ({
  fiscalYearEndDate: "2024-12-31",
  fiscalYearMonths: 12,
  profitMode: "division",
  divisionProfit: 0,
  corpTaxComputed: 0,
  corpTaxCredits: 0,
  corpIncome: 0,
  doneeRatio: pct(40),
  groupRatio: pct(40),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  ...over,
});
const settle = (initialDeemedValue: number, years: BusinessOpportunityYear[]) =>
  base({ settlement: { provisionDate: "2024-03-01", years, initialDeemedValue, initialTaxPaid: 0, filedOnTime: true } });

const exclusionOf = (input: BusinessOpportunityInput) =>
  render(<DeemedGiftResultView result={calcBusinessOpportunityGift(input)} onToGiftTax={() => {}} />).container.querySelector('[data-testid="deemed-exclusion"]');

describe("재산세제과-354 — 당초 0원 결과 화면", () => {
  it("N-1 개시사업연도 이익 0 → 「증여세 미적용」 박스에 회신 그대로의 안내(정산 때 과세 · 정산 신고)", () => {
    const box = exclusionOf(base());
    expect(box?.textContent).toContain("증여세 미적용: 증여의제이익이 없습니다");
    expect(box?.textContent).toContain("개시사업연도 이익이 0보다 크지 않더라도");
    expect(box?.textContent).toContain("재산세제과-354");
    expect(box?.textContent).toContain("정산 신고");
    expect(box?.textContent).not.toContain("확인이 필요합니다");
  });

  it("N-2 이익은 있으나 0원이면 «확인 필요»를 붙여 구분한다", () => {
    const box = exclusionOf(base({ divisionProfit: 1_000_000_000, corpTaxComputed: 1_000_000_000, corpIncome: 2_000_000_000 }));
    expect(box?.textContent).toContain("재산세제과-354");
    expect(box?.textContent).toContain("확인이 필요합니다");
  });

  it("N-3 과세요건 미충족(30% 미만)이면 이 안내가 없다", () => {
    const box = exclusionOf(base({ groupRatio: pct(29), doneeRatio: pct(29) }));
    expect(box?.textContent).toContain("30% 미만");
    expect(box?.textContent).not.toContain("재산세제과-354");
  });
});

describe("재산세제과-354 — 정산 결과 카드", () => {
  const detailOf = (input: BusinessOpportunityInput) => calcBusinessOpportunityGift(input).businessOpportunityDetail!;
  const notice = (c: HTMLElement) => c.querySelector('[data-testid="bo-r-s-zero-initial-notice"]');

  it("N-4 당초 0원 · 정산증여의제이익 10억 → 근거 안내 + 값", () => {
    const { container } = render(<BusinessOpportunityResultSection detail={detailOf(settle(0, [year("2025-12-31", 1_500_000_000), year("2026-12-31", 1_500_000_000)]))} />);
    expect(notice(container)?.textContent).toContain("당초 증여의제이익이 0원이었지만");
    expect(notice(container)?.textContent).toContain("재산세제과-354");
    expect(container.querySelector('[data-testid="bo-r-s-value"]')?.textContent).toBe("1,000,000,000원");
  });

  it("N-5 당초 이익이 있었으면(900,000,000) 안내 없음 · 정산증여의제이익 0이면 안내 없음", () => {
    const up = [year("2025-12-31", 1_500_000_000), year("2026-12-31", 1_500_000_000)];
    const withInitial = render(<BusinessOpportunityResultSection detail={detailOf(settle(900_000_000, up))} />);
    expect(notice(withInitial.container)).toBeNull();
    cleanup();
    const zero = render(<BusinessOpportunityResultSection detail={detailOf(settle(0, [year("2025-12-31", 0), year("2026-12-31", 0)]))} />);
    expect(notice(zero.container)).toBeNull();
    expect(zero.container.querySelector('[data-testid="bo-r-s-value"]')?.textContent).toBe("0원");
  });
});
