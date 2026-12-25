/** Anchor — 증여세 연부연납을 끄면 숨은 허가일이 안내 카드의 기간(조특법 §30의6 15년)을 바꾸지 않는다 (묶음 G 검토 F-7) */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InstallmentScheduleCard } from "@/components/calc/results/installment/InstallmentScheduleCard";

afterEach(cleanup);

const card = (enabled: boolean, permitDate: string) => (
  <InstallmentScheduleCard
    taxKind="gift" finalTax={500_000_000} giftDate="2023-09-20" filingDeadline="2023-12-31"
    giftSpecialTreatment giftHasOrdinaryPortion={false} enabled={enabled} years="15" futureRate="3.1" permitDate={permitDate}
  />
);

describe("증여세 연부연납 안내 카드", () => {
  it("신청을 끄면 허가일 2023-12-20이 남아 있어도 15년", () => {
    render(card(false, "2023-12-20"));
    expect(screen.getByTestId("installment-schedule-guide").textContent).toContain("15년");
  });
  it("신청을 켜면 허가일이 2024.1.1. 전이라 5년(0~5회)", () => {
    render(card(true, "2023-12-20"));
    expect(screen.getByTestId("installment-schedule-table").querySelectorAll("tbody tr")).toHaveLength(7);
  });
});
