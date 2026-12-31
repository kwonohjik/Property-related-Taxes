/** @vitest-environment jsdom */
/**
 * anchor T27-23 — 다건에 끼워 넣은 3단계의 «기사용 기본공제» 칸은 계산에 쓰이지 않는다.
 *
 * 종전: 칸에 25,000,000원을 넣어도 다건은 공통 설정 값만 써서 기본공제를 다시 뺐고, 안내가 없었다.
 * 이제: 다건 안에서는 칸 대신 공통 설정 안내를 보이고, 자산 폼에 남은 값은 공통 설정 칸 옆에 알린다(자동 합산 없음).
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/calc/transfer-tax" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
const api = vi.hoisted(() => ({ callTransferTaxAPI: vi.fn() }));
vi.mock("@/lib/calc/transfer-tax-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/calc/transfer-tax-api")>()),
  callTransferTaxAPI: api.callTransferTaxAPI,
}));

import TransferTaxCalculator from "@/app/calc/transfer-tax/TransferTaxCalculator";
import { Step5 } from "@/app/calc/transfer-tax/steps/Step5";
import { runPenaltyCalc } from "@/app/calc/transfer-tax/transfer-calc-actions";
import { AggregateSettingsPanel } from "@/components/calc/transfer/AggregateSettingsPanel";
import { useCalcWizardStore, createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { defaultMultiTransferFormData, type PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

afterEach(cleanup);
beforeEach(() => {
  nav.pathname = "/calc/transfer-tax";
  useCalcWizardStore.getState().reset();
  api.callTransferTaxAPI.mockReset();
});

const NOTICE = /이미 쓴 기본공제는 공통 설정의 『연간 기사용 기본공제』에 입력하세요/;
const form = (used = "0") => ({ ...createDefaultTransferFormData(), transferDate: "2027-04-20", annualBasicDeductionUsed: used });
const inputField = () => document.querySelector('[data-field="annualBasicDeductionUsed"]');
const item = (n: number, used: string): PropertyItem => ({
  propertyId: `p${n}`,
  propertyLabel: `양도 ${n}번`,
  form: form(used),
  completionPercent: 100,
});

describe("T27-23 — 다건에 끼워 넣은 3단계", () => {
  it("단건 화면은 입력칸 그대로(data-field 포함)", () => {
    render(<Step5 form={form()} onChange={vi.fn()} />);
    expect(inputField()).not.toBeNull();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("다건 안에서는 칸 대신 안내", () => {
    render(<Step5 form={form("25000000")} onChange={vi.fn()} embeddedInMulti />);
    expect(inputField()).toBeNull();
    expect(screen.queryByText(NOTICE)).not.toBeNull();
  });

  it.each([
    ["/calc/transfer-tax", true],
    ["/calc/transfer-tax/multi", false],
  ])("계산기 배선 %s → 입력칸 %s", (pathname, hasInput) => {
    nav.pathname = pathname;
    useCalcWizardStore.setState({ formData: form(), result: null, currentStep: 2 });
    render(<TransferTaxCalculator />);
    expect(inputField() !== null).toBe(hasInput);
    expect(screen.queryByText(NOTICE) === null).toBe(hasInput);
  });

  it("다건 안의 「가산세 계산하기」는 숨은 값을 싣지 않고, 저장된 값도 지우지 않는다", async () => {
    api.callTransferTaxAPI.mockResolvedValue({ mode: "single", result: { determinedTax: 1 } });
    const cb = { setDeterminedTax: vi.fn(), setUnpaidTax: vi.fn(), setPenaltyResult: vi.fn(), setError: vi.fn() };
    await runPenaltyCalc(form("25000000"), cb, { embeddedInMulti: true });
    expect(api.callTransferTaxAPI.mock.calls.map((c) => c[0].annualBasicDeductionUsed)).toEqual(["0", "0"]);
    api.callTransferTaxAPI.mockClear();
    await runPenaltyCalc(form("2500000"), cb);
    expect(api.callTransferTaxAPI.mock.calls.map((c) => c[0].annualBasicDeductionUsed)).toEqual(["2500000", "2500000"]);
  });
});

describe("T27-23 — 공통 설정 칸 옆 안내", () => {
  it("자산 폼에 남은 값을 자산별로 알리고 합산하지 않는다", () => {
    const onChange = vi.fn();
    render(
      <AggregateSettingsPanel
        form={{ ...defaultMultiTransferFormData, taxYear: 2027, properties: [item(1, "0"), item(2, "2500000")] }}
        onChange={onChange}
      />,
    );
    expect(document.body.textContent).toContain(
      "양도 2번에 적힌 기사용 2,500,000원은 반영되지 않습니다. 이 다건에 포함되지 않은 양도에서 쓴 금액이면 여기에 입력하세요",
    );
    expect(document.body.textContent).not.toContain("양도 1번에 적힌");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("남은 값이 없으면 안내도 없다", () => {
    render(
      <AggregateSettingsPanel
        form={{ ...defaultMultiTransferFormData, properties: [item(1, "0"), item(2, "")] }}
        onChange={vi.fn()}
      />,
    );
    expect(document.body.textContent).not.toContain("반영되지 않습니다. 이 다건에");
  });
});
