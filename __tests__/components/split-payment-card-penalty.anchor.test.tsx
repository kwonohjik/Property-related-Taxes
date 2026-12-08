/**
 * Anchor — 분납 카드 「1차 납부」 = 별지 제10호서식 (53) 신고납부 (RO2612 서식 대조)
 *
 * 분납 기준은 가산세를 뺀 결정세액(§70①② — 현행 전제, 해석례 확인 필요)이고, 가산세는 1차 납부에 실린다.
 * 그래서 가산세가 있으면 1차 납부 = (결정세액 + 가산세) − 분납액 = (53).
 * 입력: 2025-01-01 모→자 아파트 10억 · 정기신고 + 납부지연(미납 109,125,000 · 납부일 2025-05-20) · 분납 최대.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { SplitPaymentCard } from "@/components/calc/results/installment/SplitPaymentCard";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const input = {
  giftDate: "2025-01-01",
  donorRelation: "lineal_descendant",
  donor: "mother",
  giftItems: [{ id: "g1", category: "real_estate_apartment", name: "재산", marketValue: 1_000_000_000 }],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_descendant" },
  creditInput: { isFiledOnTime: true },
  filingPenalty: {
    filingStatus: "on_time",
    unpaidTax: 109_125_000,
    paymentDeadline: "2025-04-30",
    actualPaymentDate: "2025-05-20",
  },
  applyInstallmentSplit: true,
} as GiftTaxInput;

describe("SplitPaymentCard — 가산세가 있으면 1차 납부에 포함", () => {
  afterEach(cleanup);

  it("[CARD-PENALTY] 1차 납부 = 별지10호 (53) 109,581,142 · 2차 분납 = (52)", () => {
    const r = calcGiftTax(input);
    const row = (n: string) => r.besshi10Rows.find((x) => x.number === n)!.amount;
    expect(row("(53)")).toBe(109_581_142);

    render(
      <SplitPaymentCard
        finalTax={r.finalTax}
        totalPayableWithPenalty={r.totalPayableWithPenalty}
        filingDeadline="2025-04-30"
        installmentDueDate="2025-06-30"
        splitPaymentEnabled
      />,
    );
    expect(screen.getByTestId("split-payment-first").textContent).toBe(formatKRW(row("(53)")));
    expect(screen.getByTestId("split-payment-second").textContent).toBe(formatKRW(row("(52)")));
    expect(screen.getByTestId("split-payment-penalty").textContent).toBe(formatKRW(456_142));
    expect(screen.getByText("1차 납부 (가산세 포함)")).toBeTruthy();
    // 가산세 종류를 단정하지 않는다(이 사례는 납부지연가산세만 있다) · 기한은 무엇의 기한인지 밝힌다
    expect(screen.getByText("가산세")).toBeTruthy();
    expect(screen.queryByText(/신고불성실/)).toBeNull();
    expect(screen.getByText(`법정신고기한 ${displayDueDate("2025-04-30")}`)).toBeTruthy();
    expect(screen.getByText("1차 납부(가산세 포함) + 분납기한 이내 분납")).toBeTruthy();
  });

  it("[CARD-NO-PENALTY] 가산세 없으면 종전 그대로 — 1차 납부 = 결정세액 − 분납액", () => {
    render(
      <SplitPaymentCard
        finalTax={218_250_000}
        filingDeadline="2025-04-30"
        installmentDueDate="2025-06-30"
        splitPaymentEnabled
      />,
    );
    expect(screen.getByTestId("split-payment-first").textContent).toBe(formatKRW(109_125_000));
    expect(screen.queryByTestId("split-payment-penalty")).toBeNull();
    expect(screen.getByText("1차 납부 (신고기한 이내)")).toBeTruthy();
    expect(screen.getByText(`기한 ${displayDueDate("2025-04-30")}`)).toBeTruthy();
    expect(screen.getByText("신고기한 내 납부 + 분납기한 이내 분납")).toBeTruthy();
  });
});
