/**
 * anchor: 이월과세 **토지** — 주택용 환산 화면(G-1)과 부담부증여 당초 증여자 「건물 기준시가」 칸(G-2).
 * 계획서: docs/00-pm/carryover-land-fields-g1-g2.plan.md
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (orig) => {
  const { makeMockRates } = await import("@/__tests__/tax-engine/_helpers/mock-rates");
  return { ...((await orig()) as object), preloadTaxRates: vi.fn(async () => makeMockRates()), loadFallbackTransferRates: vi.fn(() => makeMockRates()) };
});

import { BurdenedGiftCarryoverBlock } from "@/components/calc/transfer/BurdenedGiftCarryoverBlock";
import { CarryoverEstimationSection } from "@/components/calc/transfer/CarryoverEstimationSection";
import { bgForm, bodyOf } from "@/__tests__/calc/_helpers/carryover-donor-built-bg-form";
import { validateStep } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { carryoverEstimationModeSupported } from "@/lib/calc/phd-toggle-scope";
import { POST } from "@/app/api/calc/transfer/route";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const asset = (over: Record<string, unknown> = {}, co: Record<string, unknown> = {}) =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2023-06-01",
    acquisitionArea: "100",
    transferArea: "100",
    carryover: {
      ...CARRYOVER_DEFAULTS,
      giftRegistryDate: "2023-06-01",
      donorAcquisitionDate: "2000-06-01",
      giftDateValuation: "600,000,000",
      giftTaxAmount: "0",
      donorRelation: "lineal",
      donorSameHousehold: "no",
      ...co,
    },
    ...over,
  }) as AssetForm;

const bg = (over: Record<string, unknown> = {}) =>
  asset({
    transferType: "burdened_gift",
    bgValuationMode: "sangjeungbeop_standard",
    bgLendingDepositTotal: "300,000,000",
    bgMortgageDebtAmount: "200,000,000",
    bgDonorRelation: "lineal_descendant",
    bgAcquisitionMethod: "actual",
    standardPriceAtTransfer: "800,000,000",
    standardPriceAtAcq: "400,000,000",
    bgCoDonorLandStdPriceAtAcq: "100,000,000",
    ...over,
  });

async function totalTax(a: AssetForm): Promise<number> {
  const body = await bodyOf(bgForm(a));
  const res = await POST(
    new Request("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "9.9.9.9" },
      body: JSON.stringify(body),
    }) as never,
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return (json.data.result ?? json.data.aggregated).totalTax;
}

describe("G-2 토지 — 당초 증여자 건물 기준시가 칸", () => {
  it("화면에 토지 칸만 있다", () => {
    const { container } = render(<BurdenedGiftCarryoverBlock asset={bg()} onChange={() => {}} coDonorNeedsStdPrice />);
    expect(container.querySelector('[data-testid="bg-codonor-land-std"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="bg-codonor-building-std"]')).toBeNull();
  });

  it("건물 칸이 빈칸·0이면 토지 값만으로 계산한다", async () => {
    for (const building of ["", "0"]) {
      expect(validateStep(0, bgForm(bg({ bgCoDonorBuildingStdPriceAtAcq: building })))).toBeNull();
      expect(await totalTax(bg({ bgCoDonorBuildingStdPriceAtAcq: building }))).toBe(104_538_500);
    }
  });

  it("건물 칸에 금액이 남았으면 그 칸을 보이고 막는다 — 조용히 더하거나 버리지 않는다", () => {
    const stray = bg({ bgCoDonorBuildingStdPriceAtAcq: "50,000,000" });
    const { container } = render(<BurdenedGiftCarryoverBlock asset={stray} onChange={() => {}} coDonorNeedsStdPrice />);
    expect(container.querySelector('[data-testid="bg-codonor-building-std"]')).not.toBeNull();
    expect(container.textContent).toContain("토지에는 건물이 없습니다");
    for (const land of ["100,000,000", "0", ""])
      expect(validateStep(0, bgForm(bg({ bgCoDonorLandStdPriceAtAcq: land, bgCoDonorBuildingStdPriceAtAcq: "50,000,000" })))).toContain("토지 칸에 옮기고");
  });

  it("토지 칸이 비면 「토지 기준시가」를 요구한다", () => {
    const msg = validateStep(0, bgForm(bg({ bgCoDonorLandStdPriceAtAcq: "" })));
    expect(msg).toContain("취득 당시 토지 기준시가");
    expect(msg).not.toContain("토지·건물");
  });

  it("건물(토지 제외) 자산은 두 칸 그대로", () => {
    const { container } = render(<BurdenedGiftCarryoverBlock asset={bg({ assetKind: "building" })} onChange={() => {}} coDonorNeedsStdPrice />);
    expect(container.querySelectorAll('[data-testid^="bg-codonor-"][data-testid$="-std"]').length).toBe(2);
  });
});

describe("G-1 환산 방식과 문구", () => {
  const radios = (kind: string, over: Record<string, unknown> = {}) => {
    const a = asset({ assetKind: kind, ...over }, { useEstimatedAcquisition: true, estimationMode: "general" });
    const view = render(
      <CarryoverEstimationSection asset={a} carryover={a.carryover!} transferDate="2026-02-16" onCarryoverChange={() => {}} onAssetChange={() => {}} />,
    );
    return { count: view.container.querySelectorAll('input[type="radio"]').length, text: view.container.textContent ?? "" };
  };

  it.each([
    ["land", {}, 1],
    ["commercial_building", {}, 1],
    ["building", {}, 1],
    ["building", { hasSeperateLandAcquisitionDate: true }, 3],
    ["housing", {}, 3],
  ])("%s %o → 방식 %i개", (kind, over, count) => {
    expect(radios(kind as string, over as Record<string, unknown>).count).toBe(count);
  });

  it("토지 화면에 주택 문구·§163⑨가 없고 공시지가·§176의2②가 있다", () => {
    const { text } = radios("land");
    expect(text).not.toMatch(/공동주택|개별주택/);
    expect(text).not.toContain("§163⑨");
    expect(text).toContain("개별공시지가");
    expect(text).toContain("§176의2②");
  });

  it("1990.8.30. 전 증여자 취득 토지 — 취득시 §164④ 계산 버튼", () => {
    const a = asset({}, { useEstimatedAcquisition: true, estimationMode: "general", donorAcquisitionDate: "1988-05-01" });
    const { container } = render(
      <CarryoverEstimationSection asset={a} carryover={a.carryover!} transferDate="2026-02-16" onCarryoverChange={() => {}} onAssetChange={() => {}} />,
    );
    expect(container.querySelector('[data-testid="carryover-land-sec164-open"]')).not.toBeNull();
    cleanup();
    const after = asset({}, { useEstimatedAcquisition: true, estimationMode: "general" });
    const v = render(
      <CarryoverEstimationSection asset={after} carryover={after.carryover!} transferDate="2026-02-16" onCarryoverChange={() => {}} onAssetChange={() => {}} />,
    );
    expect(v.container.querySelector('[data-testid="carryover-land-sec164-open"]')).toBeNull();
  });

  it("남은 phd 값이 있는 토지는 ⑧이 일반 환산을 고르게 한다", () => {
    expect(carryoverEstimationModeSupported("land", "phd")).toBe(false);
    const a = asset({}, { useEstimatedAcquisition: true, estimationMode: "phd" });
    expect(validateStep(0, bgForm(a))).toContain("일반 기준시가 환산");
  });
});
