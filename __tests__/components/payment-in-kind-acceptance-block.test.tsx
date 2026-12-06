/**
 * 물납 수납가액 블록(상증령 §75①3호) — 카드 렌더 + 단계 4 검증(⑧)
 * 교재 사례(102,000주 · 1,530,000,000원 · 물납신청세액 396,000,000원 · 2003.1.31. 신청)를 화면 경로로 확인한다.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PaymentInKindAcceptanceBlock } from "@/components/calc/results/payment-in-kind/PaymentInKindAcceptanceBlock";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const STOCK = {
  id: "stk1",
  name: "갑사 주식",
  category: "listed_stock",
  listedStockShares: 102_000,
  isNewlyListedDisposalRestricted: true,
} as unknown as EstateItem;
const RESULT = { valuationResults: [{ estateItemId: "stk1", valuatedAmount: 1_530_000_000 }] } as never;
const INPUTS = {
  enabled: true,
  itemId: "stk1",
  applicationDate: "2003-01-31",
  noticeUnitValue: "5,000",
  declineReasonApplies: true,
  otherEstateValue: "",
};

describe("PaymentInKindAcceptanceBlock — 교재 ㉯ 5,000원", () => {
  it("발송일 전일 가액 510,000,000원으로 79,200주", () => {
    render(
      <PaymentInKindAcceptanceBlock
        result={RESULT}
        estateItems={[STOCK]}
        requestedTax={396_000_000}
        requestedFromLimit={false}
        inputs={INPUTS}
      />,
    );
    expect(screen.getByTestId("pik-sec-verdict").textContent).toContain("발송일 전일 가액으로 수납");
    expect(screen.getByText("79,200주")).toBeTruthy();
    expect(screen.getAllByText("510,000,000").length).toBeGreaterThan(0);
  });

  it("교재 ㉰ 3,000원 — 미달 90,000,000원 가산 · 102,000주", () => {
    render(
      <PaymentInKindAcceptanceBlock
        result={RESULT}
        estateItems={[STOCK]}
        requestedTax={396_000_000}
        requestedFromLimit={false}
        inputs={{ ...INPUTS, noticeUnitValue: "3,000" }}
      />,
    );
    expect(screen.getByText("90,000,000")).toBeTruthy();
    expect(screen.getByText("102,000주")).toBeTruthy();
  });

  it("고른 종목이 없어지면 다시 고르라는 안내", () => {
    render(
      <PaymentInKindAcceptanceBlock
        result={RESULT}
        estateItems={[]}
        requestedTax={396_000_000}
        requestedFromLimit={false}
        inputs={INPUTS}
      />,
    );
    expect(screen.getByTestId("pik-sec-missing-item")).toBeTruthy();
  });
});

describe("단계 4 검증 — 수납가액 하위 토글", () => {
  const on = { ...INITIAL_FORM, paymentInKindEnabled: true, paymentInKindSecEnabled: true };
  it("빈 입력이면 종목·신청일·발송일 전일 평가액 오류", () => {
    const errs = collectStepErrors(4, on).join("\n");
    expect(errs).toContain("물납 신청 종목");
    expect(errs).toContain("물납 신청일");
    expect(errs).toContain("발송일 전일 1주당 평가액");
  });
  it("다 채우면 수납가액 오류 없음", () => {
    const errs = collectStepErrors(4, {
      ...on,
      stockItems: [STOCK],
      paymentInKindSecItemId: "stk1",
      paymentInKindApplicationDate: "2003-01-31",
      paymentInKindSecNoticeUnitValue: "5,000",
    });
    expect(errs.filter((e) => /물납 신청|발송일 전일|다른 재산/.test(e))).toEqual([]);
  });
  it("하위 토글 OFF면 검증하지 않음", () => {
    const errs = collectStepErrors(4, { ...on, paymentInKindSecEnabled: false });
    expect(errs.filter((e) => /물납 신청 종목|물납 신청일/.test(e))).toEqual([]);
  });
});
