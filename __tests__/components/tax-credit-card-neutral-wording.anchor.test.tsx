/**
 * @vitest-environment jsdom
 *
 * 세액공제 카드 문구 anchor — 「절감」·「유리」 같은 평가 표현 없이 중립 표현만 쓴다(CLAUDE.md 세금 엔진 규칙).
 * | # | 주장 |
 * |---|---|
 * | N-1 | 헤더 비율은 「세액공제 전 세액의 N%」로 표시한다 |
 * | N-2 | 조특 특례가 있어도 펼친 산출근거 전체에 평가 표현이 없다 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";

afterEach(cleanup);

const base = calcInheritanceTaxCredits({
  creditInput: { isFiledOnTime: true },
  computedTax: 231_000_000,
  generationSkipSurcharge: 0,
  taxableEstateValue: 1_000_000_000,
  deathDate: "2005-01-01",
});

describe("세액공제 카드 중립 표현", () => {
  it("N-1 헤더 — 세액공제 전 세액의 10.0%", () => {
    const { container } = render(<TaxCreditBreakdownCard credit={base} taxBeforeCredit={231_000_000} />);
    expect(container.textContent).toContain("세액공제 전 세액의 10.0%");
  });

  it("N-2 조특 특례 포함 · 산출근거 전부 펼침 — 평가 표현 없음", () => {
    const credit = { ...base, specialTreatmentCredit: 1_000_000 };
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={231_000_000} />);
    for (const b of screen.queryAllByRole("button", { name: /펼치기/ })) fireEvent.click(b);
    expect(container.textContent).toContain("조특 특례 세액공제분 차감 후");
    expect(container.textContent).not.toMatch(/절감|절세|유리|불리/);
  });
});
