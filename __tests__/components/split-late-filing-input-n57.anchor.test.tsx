/**
 * Anchor — 별지9호 리뷰 2026-12 N-57: 기한 후 신고에는 분납이 없다 — 4단계 입력과 ⑧도 같게 다룬다.
 * 분납을 켜 둔 채 기한 후 신고로 바꾼 값이 남아도, 토글은 꺼져 보이고 연부연납을 막지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { InstallmentInputSection } from "@/components/calc/inheritance/InstallmentInputSection";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { giftInstallmentError } from "@/lib/calc/gift-installment";
import { INITIAL_FORM as GIFT_INITIAL } from "@/components/calc/gift-tax-form-shared";

afterEach(cleanup);

const splitSwitch = () => screen.getByRole("switch", { name: /분납 신청/ });
const deferralSwitch = () => screen.getByRole("switch", { name: /연부연납 신청/ });
const view = (isFiledOnTime: boolean) =>
  render(
    <InstallmentInputSection
      form={{ ...INITIAL_FORM, deathDate: "2026-05-10", isFiledOnTime, isUnfiled: false, splitPaymentEnabled: true }}
      set={() => {}}
    />,
  );
const isDisabled = (el: HTMLElement) => el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled");

describe("N-57 · 4단계 입력", () => {
  it("기한 후 신고: 분납 토글은 꺼지고 잠기며, 연부연납은 막지 않는다", () => {
    view(false);
    expect(splitSwitch().getAttribute("aria-checked")).toBe("false");
    expect(isDisabled(splitSwitch())).toBe(true);
    expect(isDisabled(deferralSwitch())).toBe(false);
    expect(screen.queryByText("분납 희망액")).toBeNull();
  });

  it("정기신고: 종전대로", () => {
    view(true);
    expect(splitSwitch().getAttribute("aria-checked")).toBe("true");
    expect(isDisabled(splitSwitch())).toBe(false);
    expect(isDisabled(deferralSwitch())).toBe(true);
  });

  it("⑧ 증여: 기한 후 신고면 남은 분납 토글과 연부연납을 함께 켜도 분납 때문에 막지 않는다", () => {
    const form = { ...GIFT_INITIAL, giftDate: "2026-05-10", splitPaymentEnabled: true, installmentEnabled: true };
    expect(giftInstallmentError({ ...form, filingStatus: "on_time" }, [])).toContain("동시에 신청할 수 없습니다");
    expect(giftInstallmentError({ ...form, filingStatus: "late" }, []) ?? "").not.toContain("분납");
  });
});
