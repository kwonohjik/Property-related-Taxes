/**
 * @vitest-environment jsdom
 *
 * 부표1 라. ㉖ 「중소기업 또는 수혜법인이 50% 이상 출자한 법인여부」 — 주주 명부로 계산한 서식(부표1)에 「해당 없음」이 적힌다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { BoBesshiDeemedSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import type { BoRoster, BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

afterEach(cleanup);

const pct = (p: number) => ({ numer: p * 100, denom: 10_000 });
const ROSTER: BoRoster = {
  shareholders: [
    { id: "kim", name: "김일감", relation: "self", directRatio: pct(40), isCorporate: false },
    { id: "jung", name: "정배우", relation: "relative", directRatio: pct(30), isCorporate: false },
    { id: "etc", name: "기타", relation: "other", directRatio: pct(30), isCorporate: false },
  ],
  intermediaryCorps: [],
  doneeId: "kim",
};
const BASE = {
  fiscalYearEndDate: "2025-12-31",
  fiscalYearMonths: 12,
  corpTaxComputed: 350_000_000,
  corpTaxCredits: 10_000_000,
  corpIncome: 2_200_000_000,
  doneeRatio: pct(1),
  groupRatio: pct(1),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  profitMode: "division",
  divisionProfit: 2_850_000_000,
} satisfies BusinessOpportunityInput;

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
const sec = (input: BusinessOpportunityInput) =>
  render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift(input).businessOpportunityDetail!} />).container;

describe("부표1 ㉖", () => {
  it("K-1 주주 명부 모드 — ㉔㉕㉖ 칸이 같은 행에 있고 ㉖은 「해당 없음」", () => {
    const c = sec({ ...BASE, roster: ROSTER });
    expect(text(c, "bo101-26")).toBe("해당 없음");
    // ㉔·㉕(인적사항 미입력 → 빈칸)과 같은 행 — 칸 순서가 서식과 같다
    const row = c.querySelector('[data-testid="bo101-26"]')?.parentElement;
    const ids = [...(row?.children ?? [])].map((td) => td.getAttribute("data-testid"));
    expect(ids).toEqual(["bo101-24", "bo101-25", "bo101-26", "bo101-27", "bo101-28"]);
  });

  it("K-2 직접 입력(주주 명부 없음)이면 부표1 자체가 없다", () => {
    expect(text(sec({ ...BASE, doneeRatio: pct(44), groupRatio: pct(78) }), "bo101-26")).toBeNull();
  });
});
