/**
 * @vitest-environment jsdom
 *
 * §69 신고세액공제 카드 산식 자기일관 anchor (RO2612 별건 1)
 *   「= 기준 × 3% = 공제액」이 산술로 성립해야 한다 — 김남산 291,360,000 × 3% = 8,740,800
 *   (종전에는 공제액이 상속인별 반올림 합 8,740,799라 화면 등식이 틀렸다).
 *   fine-print는 총액 반올림 + 상속인별 1원 배분을 적는다.
 */
import { it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";

afterEach(cleanup);

it("기준 291,360,000 × 3% = 8,740,800 · fine-print 총액 반올림·상속인별 1원 배분", () => {
  const credit = calcInheritanceTaxCredits({
    creditInput: { isFiledOnTime: true },
    computedTax: 291_360_000,
    generationSkipSurcharge: 0,
    taxableEstateValue: 2_128_400_000,
    taxBase: 1_128_400_000,
    deathDate: "2026-06-14",
  });
  expect(credit.filingCredit).toBe(8_740_800);
  const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={291_360_000} />);
  fireEvent.click(screen.getByRole("button", { name: /신고세액공제 \(3%\) 산출근거 펼치기/ }));
  const text = (container.textContent ?? "").replace(/\s+/g, " ");
  expect(text).toMatch(/291,360,000\s?원? × 3% = 8,740,800/);
  expect(text).toContain("신고분 세액 × 3%(원 미만 반올림) — 상속인별 금액은 합계가 같도록 나머지가 큰 상속인부터 1원씩 배분");
});
