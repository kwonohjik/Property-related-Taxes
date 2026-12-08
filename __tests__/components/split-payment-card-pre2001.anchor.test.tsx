/**
 * Anchor — RO2612 X-deadline 리뷰 반영: §70② 분납 신설(법률 제6301호, 2001.1.1. 시행 · 부칙 제6조 신청분부터) 전
 * 신고기한분은 분납 카드가 「분납 신청 가능」·분납 일정을 보이지 않는다(엔진·별지 ㊹·⑧과 같은 술어).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SplitPaymentCard } from "@/components/calc/results/installment/SplitPaymentCard";

describe("SplitPaymentCard — 분납 신설 전 신고기한분", () => {
  it("[CARD-PRE2001] 신고기한 2000-09-10 → 카드 없음(미신청·신청 모두)", () => {
    const off = render(<SplitPaymentCard finalTax={50_000_000} filingDeadline="2000-09-10" installmentDueDate="" splitPaymentEnabled={false} />);
    expect(off.container.innerHTML).toBe("");
    off.unmount();
    const on = render(<SplitPaymentCard finalTax={50_000_000} filingDeadline="2000-09-10" installmentDueDate="" splitPaymentEnabled />);
    expect(on.container.innerHTML).toBe("");
  });

  it("[CARD-2001] 신고기한 2000-12-31(일 → §5① 연장 2001년) → 카드 표시", () => {
    render(<SplitPaymentCard finalTax={50_000_000} filingDeadline="2000-12-31" installmentDueDate="2001-02-14" splitPaymentEnabled={false} />);
    expect(screen.getByTestId("split-payment-card")).toBeTruthy();
  });
});
