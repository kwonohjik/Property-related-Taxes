/**
 * ⑤⑦ — 양도세 화면 부담부증여 증여세의 「10년 내 기사용 증여재산공제」 칸과 결과 설명 행 (2026-12-06 리뷰 F-1).
 * 값이 엔진까지 닿는지는 `__tests__/api/transfer.route.bg-gift-tax-prior-used-deduction.anchor.test.ts`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BurdenedGiftDonorTaxBlock } from "@/components/calc/transfer/BurdenedGiftDonorTaxBlock";
import { BurdenedGiftGiftTaxRows } from "@/components/calc/results/transfer/BurdenedGiftGiftTaxRows";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const GIFT_TAX = { grossGiftValue: 1_000_000_000, deduction: 0, taxBase: 600_000_000, computedTax: 120_000_000, filingCredit: 3_600_000, priorGiftCredit: 0, finalTax: 116_400_000, donorRelation: "lineal_ascendant_adult" };

describe("부담부증여 증여세 — 기사용 공제 칸", () => {
  it("⑤ 입력값을 자산 필드 bgPriorUsedDeduction에 쓴다", () => {
    const onChange = vi.fn();
    const asset = { ...makeDefaultAsset(1), transferType: "burdened_gift" } as AssetForm;
    render(<BurdenedGiftDonorTaxBlock asset={asset} onChange={onChange} transferDate="2026-02-16" />);
    const input = screen.getByTestId("bg-prior-used-deduction");
    fireEvent.change(input, { target: { value: "50000000" } });
    expect(onChange).toHaveBeenCalledWith({ bgPriorUsedDeduction: expect.stringMatching(/^50,?000,?000$/) });
  });

  it("⑦ 기사용 공제가 있으면 공제가 줄어든 이유를 한 줄로 보인다", () => {
    render(<table><tbody><BurdenedGiftGiftTaxRows giftTax={{ ...GIFT_TAX, priorUsedDeduction: 50_000_000 } as never} /></tbody></table>);
    expect(screen.getByTestId("bg-gift-tax-prior-used").textContent).toContain("50,000,000");
  });

  it("⑦ 없으면 행이 없다", () => {
    render(<table><tbody><BurdenedGiftGiftTaxRows giftTax={GIFT_TAX as never} /></tbody></table>);
    expect(screen.queryByTestId("bg-gift-tax-prior-used")).toBeNull();
  });
});
