/**
 * §61⑤ 임대료 환산율(상증칙 §15의2 — 2009.4.22. 이전 상속·증여 18%) — 화면·⑧이 평가기준일을 싣는다.
 *
 * 날짜 없이 엔진을 부르면 현행 12%로 계산돼, 같은 카드에서 칩·결과(엔진 18%)와 다른 값을 보인다.
 * 교재 토지(공시지가 3억 · 보증금 2억 · 월세 300만): 12% → 5억 / 18% → 4억.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { EstimatedValuePreview } from "@/components/calc/property-valuation-preview";
import { validateStep, INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const LAND: EstateItem = {
  id: "land-18",
  name: "임대 토지",
  category: "real_estate_land",
  standardPrice: 300_000_000,
  leaseDeposit: 200_000_000,
  monthlyRent: 3_000_000,
};

describe("⚙️ 예상 평가액 미리보기 — 평가기준일별 율", () => {
  it("2008.6.1. 상속 → 400,000,000 (18%)", () => {
    render(<EstimatedValuePreview item={LAND} valuationDate="2008-06-01" />);
    expect(screen.queryAllByText(/400,000,000/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/500,000,000/).length).toBe(0);
  });

  it("2022.4.25. 상속 → 500,000,000 (12%)", () => {
    render(<EstimatedValuePreview item={LAND} valuationDate="2022-04-25" />);
    expect(screen.queryAllByText(/500,000,000/).length).toBeGreaterThan(0);
  });
});

describe("증여 ⑧ 채무인수액 > 평가액 경고 — 엔진과 같은 날짜", () => {
  const form = (giftDate: string): FormState => ({
    ...INITIAL_FORM,
    giftDate,
    giftItems: [{ ...LAND, assumedDebtForGift: 450_000_000 }],
    stockItems: [],
  });

  it("2008.6.1. 증여: 채무 4.5억 > 평가액 4억(18%) → 경고", () => {
    expect(validateStep(1, form("2008-06-01")) ?? "").toContain("평가액(400,000,000원)");
  });

  it("2022.4.25. 증여: 채무 4.5억 ≤ 평가액 5억(12%) → 이 경고 없음", () => {
    expect(validateStep(1, form("2022-04-25")) ?? "").not.toContain("채무인수액(");
  });
});
