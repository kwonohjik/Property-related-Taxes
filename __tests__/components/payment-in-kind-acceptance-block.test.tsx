/**
 * 물납 수납가액 블록(상증령 §75①3호) — 카드 렌더 + 단계 4 검증(⑧)
 * 교재 사례(102,000주 · 1,530,000,000원 · 물납신청세액 396,000,000원 · 2003.1.31. 신청)를 화면 경로로 확인한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PaymentInKindAcceptanceBlock } from "@/components/calc/results/payment-in-kind/PaymentInKindAcceptanceBlock";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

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
  otherEstateValue: "0",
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
    // 가산액·수납가액 산식 풀어쓰기
    expect(
      screen.getByText(
        "미달 세액 가산 = 물납신청세액 396,000,000원 − 발송일 전일 전체평가액 306,000,000원 − 다른 재산 0원",
      ),
    ).toBeTruthy();
    expect(screen.getByText("수납가액 (종목 전체) = 306,000,000원 + 90,000,000원")).toBeTruthy();
  });

  it("㉰에 다른 상속재산(토지 30억)이 있으면 가산 없음 — 102,000주 물납 후 90,000,000원 남음", () => {
    render(
      <PaymentInKindAcceptanceBlock
        result={RESULT}
        estateItems={[STOCK]}
        requestedTax={396_000_000}
        requestedFromLimit={false}
        inputs={{ ...INPUTS, noticeUnitValue: "3,000", otherEstateValue: "3,000,000,000" }}
      />,
    );
    expect(screen.getByTestId("pik-sec-no-addition")).toBeTruthy();
    expect(screen.queryByText(/^미달 세액 가산/)).toBeNull();
    expect(screen.getByText("102,000주")).toBeTruthy();
    expect(screen.getByText("남는 물납신청세액")).toBeTruthy();
    expect(screen.getAllByText("90,000,000").length).toBe(1);
  });

  it("다른 재산 가액이 빈칸이면 가산 판정하지 않고 입력 안내", () => {
    render(
      <PaymentInKindAcceptanceBlock
        result={RESULT}
        estateItems={[STOCK]}
        requestedTax={396_000_000}
        requestedFromLimit={false}
        inputs={{ ...INPUTS, noticeUnitValue: "3,000", otherEstateValue: "" }}
      />,
    );
    expect(screen.getByTestId("pik-sec-missing-other")).toBeTruthy();
    expect(screen.queryByTestId("pik-sec-block")).toBeNull();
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
  it("빈 입력이면 종목·신청일·발송일 전일 평가액·다른 재산 가액 오류", () => {
    const errs = collectStepErrors(4, on).join("\n");
    expect(errs).toContain("물납 신청 종목");
    expect(errs).toContain("물납 신청일");
    expect(errs).toContain("발송일 전일 1주당 평가액");
    expect(errs).toContain("다른 재산 가액을 입력하세요");
  });
  it("다 채우면 수납가액 오류 없음", () => {
    const errs = collectStepErrors(4, {
      ...on,
      stockItems: [STOCK],
      paymentInKindSecItemId: "stk1",
      paymentInKindApplicationDate: "2003-01-31",
      paymentInKindSecNoticeUnitValue: "5,000",
      paymentInKindSecOtherEstateValue: "0",
    });
    expect(errs.filter((e) => /물납 신청|발송일 전일|다른 재산/.test(e))).toEqual([]);
  });
  it("하위 토글 OFF면 검증하지 않음", () => {
    const errs = collectStepErrors(4, { ...on, paymentInKindSecEnabled: false });
    expect(errs.filter((e) => /물납 신청 종목|물납 신청일/.test(e))).toEqual([]);
  });
});
