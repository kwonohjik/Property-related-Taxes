/**
 * @vitest-environment jsdom
 *
 * anchor(⑤) — 판정 메뉴에서 비주택 → 주택 용도변경을 선언하고 거주기간을 **개월 수로 직접** 입력하면 안내가 뜬다.
 *
 * 구간 입력은 ④(`clampResidenceToHousingPeriod`)가 용도변경 전 거주를 잘라 내지만, 개월 수에는 시점이 없어 자를 수 없다.
 * 계산기(Step4 C-10b)에만 안내가 있었다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step3 } from "@/app/calc/one-house-exemption/steps/Step3";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const NOTICE = "judgment-conversion-direct-residence-notice";
function form(asset: Record<string, unknown>): OneHouseJudgmentFormData {
  return {
    ...createInitialOneHouseJudgmentForm(),
    isOneHousehold: true,
    transferDate: "2026-06-01",
    contractTotalPrice: "1000000000",
    assets: [{ ...makeDefaultAsset(1), assetKind: "housing", acquisitionDate: "2019-06-01", ...asset }],
  } as OneHouseJudgmentFormData;
}
const converted = { hasNonHousingConversion: true, residentialUseStartDate: "2023-03-01" };
const shown = (asset: Record<string, unknown>) => {
  cleanup();
  render(<Step3 form={form(asset)} onChange={() => {}} />);
  return screen.queryByTestId(NOTICE);
};

describe("판정 메뉴 — 용도변경 + 거주 개월 직접 입력 안내", () => {
  it("직접 입력이면 용도변경일을 담아 안내한다", () => {
    const n = shown({ ...converted, residenceInputMode: "direct", residencePeriodMonthsAsset: "48" });
    expect(n?.textContent).toContain("2023-03-01");
    expect(n?.textContent).toContain("제154조 제1항");
  });
  it.each([
    ["구간 입력", { ...converted, residenceInputMode: "interval" }],
    ["용도변경 없음", { residenceInputMode: "direct", residencePeriodMonthsAsset: "48" }],
  ])("%s 이면 없다", (_n, asset) => {
    expect(shown(asset)).toBeNull();
  });
});
