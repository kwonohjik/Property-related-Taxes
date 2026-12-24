/** @vitest-environment jsdom */
/**
 * 매수자 부담 양도소득세 — 켜기 전 계산이 남긴 다건 자동 백업
 *
 * 토글을 끄고 계산하면 다건 store에 그 자산이 자동으로 백업된다. 켜고 다시 계산했는데 백업이 남아 있으면
 * 다건 화면이 부담세액을 뺀 매매대금만으로 계산한다. 사용자가 다건에서 만든 자산은 지우면 안 된다.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
vi.mock("@/lib/storage/use-auto-save-calculation", () => ({ useAutoSaveCalculation: () => ({ savedId: null }) }));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: string[], d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => false,
}));

import { POST } from "@/app/api/calc/transfer/route";
import TransferTaxCalculator from "@/app/calc/transfer-tax/TransferTaxCalculator";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { readAutoBackupPropertyId, useMultiTransferStore } from "@/lib/stores/multi-transfer-tax-store";

function form(asset: Partial<AssetForm>): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "500000000", totalTransferExpense: "0",
    householdHousingCount: "0", isOneHousehold: false, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [{
      ...makeDefaultAsset(1), addressJibun: "서울 강동구 테스트동 1-1", regionCode: "1174010100", assetKind: "presale_right",
      acquisitionCause: "purchase", acquisitionDate: "2025-08-07", actualSalePrice: "500000000", fixedAcquisitionPrice: "230000000", ...asset,
    }],
  } as TransferFormData;
}
const OFF = {};
const ON: Partial<AssetForm> = { buyerPaysTransferTax: true, buyerPaidTaxScope: "with_surtaxes" };
const properties = () => useMultiTransferStore.getState().form.properties;

/** 같은 화면(마운트 유지)에서 입력을 바꾸고 마지막 단계의 계산 버튼을 누른다 */
async function calculate(asset: Partial<AssetForm>, totalTax: number) {
  act(() => useCalcWizardStore.setState({ formData: form(asset), result: null, currentStep: 3 }));
  fireEvent.click(screen.getByRole("button", { name: "세금 계산하기" }));
  await waitFor(() => {
    const r = useCalcWizardStore.getState().result as { result?: { totalTax: number } } | null;
    expect(r?.result?.totalTax).toBe(totalTax);
  }, { timeout: 20_000 });
}
const TAX_OFF = 205_975_000;
const TAX_ON = 895_543_477;

beforeEach(() => {
  useCalcWizardStore.getState().reset();
  useMultiTransferStore.getState().reset();
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
    POST(new NextRequest(`http://localhost${String(input)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: String(init?.body) })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("켜기 전 자동 백업", () => {
  it("끄고 계산 → 백업 1건 · 켜고 다시 계산 → 백업이 비워진다 · 다시 끄면 백업이 돌아온다", async () => {
    render(<TransferTaxCalculator />);
    await calculate(OFF, TAX_OFF);
    expect(properties().map((p) => p.form.contractTotalPrice)).toEqual(["500000000"]);
    await calculate(ON, TAX_ON);
    expect(properties()).toEqual([]);
    expect(readAutoBackupPropertyId()).toBeNull();
    await calculate(OFF, TAX_OFF);
    expect(properties()).toHaveLength(1);
  }, 60_000);

  it("백업 뒤 다건에 자산을 더했으면 켜고 계산해도 하나도 지우지 않는다", async () => {
    render(<TransferTaxCalculator />);
    await calculate(OFF, TAX_OFF);
    act(() => useMultiTransferStore.getState().addProperty({ propertyId: "user-2", propertyLabel: "양도 2번", form: form(OFF), completionPercent: 0 }));
    const before = properties().map((p) => p.propertyId);
    await calculate(ON, TAX_ON);
    expect(properties().map((p) => p.propertyId)).toEqual(before);
  }, 60_000);

  it("사용자가 다건에서 만든 1건만 있으면 켜고 계산해도 그대로다", async () => {
    useMultiTransferStore.getState().addProperty({ propertyId: "user-1", propertyLabel: "양도 1번", form: form(OFF), completionPercent: 0 });
    render(<TransferTaxCalculator />);
    await calculate(ON, TAX_ON);
    expect(properties().map((p) => p.propertyId)).toEqual(["user-1"]);
  }, 60_000);
});
