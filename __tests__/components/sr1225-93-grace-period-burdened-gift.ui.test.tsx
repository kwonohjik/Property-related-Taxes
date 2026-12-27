/**
 * @vitest-environment jsdom
 *
 * SR1225-93(결정 Q-41) — 한시 유예 나 · 다목 입력 카드: 부담부증여면 칸은 그대로 두고 확인 필요 문장을 단다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GracePeriodSection } from "@/app/calc/transfer-tax/steps/step4-sections/GracePeriodSection";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE } from "@/lib/tax-engine/burdened-gift-eligibility";

afterEach(cleanup);

type Form = ReturnType<typeof createDefaultTransferFormData>;

function renderWith(transferType: "regular" | "burdened_gift") {
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionDate: "2014-01-01", regionCode: "1168010600", transferType };
  const form = Object.assign(f, {
    transferDate: "2026-07-20",
    gracePeriod: { contractDate: "2026-04-20", isLandPermitTarget: false, permitGranted: false, depositReceiptConfirmed: true },
  }) as Form;
  render(<GracePeriodSection form={form} onChange={() => {}} />);
}

describe("SR1225-93 나 · 다목 카드 — 부담부증여 확인 필요", () => {
  it("부담부증여면 확인 필요 문장이 나오고 칸(다목 계약일)은 그대로 있다", () => {
    renderWith("burdened_gift");
    expect(screen.getByTestId("grace-period-burdened-gift-unverified").textContent).toBe(BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE);
    expect(screen.getByTestId("grace-period-basis-da")).toBeTruthy();
  });

  it("일반 양도에는 없다", () => {
    renderWith("regular");
    expect(screen.queryByTestId("grace-period-burdened-gift-unverified")).toBeNull();
  });
});
