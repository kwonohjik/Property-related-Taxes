/**
 * §57 할증 카드 ⑧ — 상증령 부칙(제26960호) §9 분리(2016 전분 30% + 나머지 40%) 표시.
 * 교재 사례 B(2014 10억 + 2017 20억, 미성년 손자) 엔진 결과를 그대로 렌더한다.
 */
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { GenerationSkipSurchargeBreakdownCard } from "@/components/calc/results/GenerationSkipSurchargeBreakdownCard";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";

describe("GenerationSkipSurchargeBreakdownCard — 2016 전분 30% 분리", () => {
  const r = calcGiftTax({
    giftDate: "2017-05-05",
    donorRelation: "lineal_ascendant_minor",
    donor: "grandparent",
    giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
    priorGiftsWithin10Years: [
      {
        giftDate: "2014-05-05",
        donor: "grandparent",
        isHeir: false,
        giftAmount: 1_000_000_000,
        giftTaxPaid: 0,
        computedTax: 234_000_000,
        giftTaxBase: 980_000_000,
        wasGenerationSkip: true,
        additionalGenerationSkipSurcharge: 70_200_000,
      },
    ],
    isGenerationSkip: true,
    isMinorDonee: true,
    deductionInput: { donorRelation: "lineal_ascendant_minor" },
    creditInput: { isFiledOnTime: false },
  });

  it("⑧ 분리 산식 = 103,200,000 + 275,200,000 = 378,400,000 · 헤더 ⑫ 308,200,000", () => {
    render(
      <GenerationSkipSurchargeBreakdownCard
        detail={r.generationSkipSurchargeDetail!}
        computedTax={r.computedTax}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "할증과세 산출근거 펼치기" }));
    const split = screen.getByTestId("gen-skip-pre2016-split");
    expect(split.textContent).toContain("103,200,000");
    expect(split.textContent).toContain("275,200,000");
    expect(split.textContent).toContain("378,400,000");
    expect(screen.getByText(/상증령 부칙\(제26960호\) §9/)).toBeTruthy();
    expect(screen.getByText("+ 308,200,000")).toBeTruthy();
  });

  // 2017 증여 — 2016.2.5. 이후라 ⑩ 한도 없음(상증령 §46의3②), ⑪ = ⑨ 70,200,000
  it("⑩ 「—」·한도 없음 안내 · ⑪ = ⑨ 누계", () => {
    const view = render(
      <GenerationSkipSurchargeBreakdownCard
        detail={r.generationSkipSurchargeDetail!}
        computedTax={r.computedTax}
      />,
    );
    const card = within(view.container);
    expect(r.generationSkipSurchargeDetail!.surchargeCreditLimit).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "할증과세공제 한도액 산출근거 펼치기" }));
    expect(card.getByText(/2016\.2\.5\. 이후 증여는 한도 없이/)).toBeTruthy();
    expect(card.getByText("—")).toBeTruthy();
    fireEvent.click(card.getByRole("button", { name: "차감 기할증과세액 산출근거 펼치기" }));
    expect(card.getByText(/⑪ = ⑨ 기할증과세액 누계/)).toBeTruthy();
  });
});
