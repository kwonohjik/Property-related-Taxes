/**
 * N-59 — 재산·채무 카드에서 구한 금액이 없어졌는데 직접 입력 칸에 값이 남으면 배지 자리에 알린다.
 * 계산·직접 입력은 막지 않는다. 부정형 단언에는 양성 대조를 붙인다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";

afterEach(cleanup);

const NONE = { value: 0, reason: "", breakdown: [], isApplicable: false };
const AUTOS: Step4Autos = {
  spouse: NONE,
  netFin: NONE,
  cohabit: { ...NONE, securedDebt: 0 },
  farming: NONE,
  legatee: NONE,
};

function renderStep4(overrides: Partial<FormState> = {}, autos: Step4Autos = AUTOS) {
  const set = vi.fn();
  const form = { ...INITIAL_FORM, ...overrides } as FormState;
  render(<Step4 form={form} set={set} autos={autos} />);
  return { set };
}

const alerts = () => screen.queryAllByTestId("auto-suggest-no-source");

describe("N-59 원천 카드가 없는 직접 입력값 알림", () => {
  it.each([
    ["netFinancialAssets", "500,000,000", "순 금융재산"],
    ["farmingAssetValue", "1,000,000,000", "영농상속재산가액"],
  ] as const)("%s — 알리고, 「입력값 지우기」는 칸을 비운다", (field, value, label) => {
    const { set } = renderStep4({ [field]: value } as Partial<FormState>);
    expect(alerts()).toHaveLength(1);
    const text = alerts()[0].textContent!;
    expect(text).toContain(label);
    expect(text).toContain("재산·채무 카드에서 구한 금액이 없습니다");
    expect(text).toContain(`${value}원이 직접 입력한 금액으로 계산에 전달됩니다`);
    expect(set).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "입력값 지우기" }));
    expect(set).toHaveBeenCalledWith({ [field]: "" });
  });

  it.each(["", "0"])("값이 「%s」이면 알리지 않는다", (value) => {
    renderStep4({ netFinancialAssets: value, farmingAssetValue: value });
    expect(alerts()).toHaveLength(0);
  });

  it("비거주자는 두 공제가 없으므로 알리지 않는다", () => {
    renderStep4({ decedentType: "non_resident", netFinancialAssets: "500,000,000", farmingAssetValue: "1,000,000,000" });
    expect(alerts()).toHaveLength(0);
  });

  it("배우자 실제 상속액·상속주택가액 칸에는 알리지 않는다", () => {
    renderStep4({
      heirs: [{ id: "s", relation: "spouse", name: "배우자" }] as FormState["heirs"],
      spouseActualAmount: "500,000,000",
      cohabitHouseStdPrice: "500,000,000",
    });
    expect(alerts()).toHaveLength(0);
  });

  it("카드에서 구한 금액이 있으면 종전 불일치 경고를 그대로 보인다", () => {
    renderStep4(
      { netFinancialAssets: "500,000,000" },
      { ...AUTOS, netFin: { value: 200_000_000, reason: "자동 도출", breakdown: [], isApplicable: true } },
    );
    expect(alerts()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "제안값으로 변경" })).toBeTruthy();
  });
});
