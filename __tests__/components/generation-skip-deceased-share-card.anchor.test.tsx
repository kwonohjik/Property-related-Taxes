/**
 * §57 할증 카드 ⑨ — 합산에서 빠진 사망 증여자의 할증을 뺀 비율을 보인다(사용자 결정 2027-01-01).
 * 시료: 조부모 같은 날 1억(사망)·2억(생존) 할증 합계 1,200만 → 1,200만 × 2억/3억 = 800만.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GenerationSkipSurchargeBreakdownCard } from "@/components/calc/results/GenerationSkipSurchargeBreakdownCard";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const row = (giftAmount: number, surcharge: number, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2023-03-01", donor: "grandparent", sameDonorAsCurrent: true, isHeir: false, giftAmount, giftTaxPaid: 0,
  giftTaxBase: 250_000_000, computedTax: 40_000_000, wasGenerationSkip: true, additionalGenerationSkipSurcharge: surcharge, ...extra,
});

describe("GenerationSkipSurchargeBreakdownCard — 사망 증여자분 제외", () => {
  it("⑨ 산식에 할증 합계와 가액 비율이 보이고, 사망자가 없으면 보이지 않는다", () => {
    const calc = (priors: PriorGift[]) =>
      calcGiftTax({
        giftDate: "2025-06-01", donor: "grandparent", donorRelation: "lineal_ascendant_adult", isGenerationSkip: true, isMinorDonee: false,
        giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }], priorGiftsWithin10Years: priors,
        deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true },
      });
    const show = (priors: PriorGift[]) => {
      const r = calc(priors);
      const view = render(<GenerationSkipSurchargeBreakdownCard detail={r.generationSkipSurchargeDetail!} computedTax={r.computedTax} />);
      fireEvent.click(screen.getByRole("button", { name: "할증과세 산출근거 펼치기" }));
      const text = screen.getByTestId("generation-skip-prior-surcharge-formula").textContent ?? "";
      view.unmount();
      return text;
    };
    const shared = show([row(100_000_000, 12_000_000, { donorDeceasedDate: "2024-01-01" }), row(200_000_000, 0)]);
    for (const part of ["12,000,000", "200,000,000", "300,000,000", "확인 필요"]) expect(shared).toContain(part);
    expect(show([row(100_000_000, 12_000_000), row(200_000_000, 0)])).not.toContain("확인 필요");
  });
});
