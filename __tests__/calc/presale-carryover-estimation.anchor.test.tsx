/**
 * anchor: 분양권 × 이월과세 × 환산 — 주택용 환산 방식(phd·apd) 차단, 기준시가 안내, 개산공제율 표시.
 * 계획서: docs/00-pm/presale-carryover-estimation.plan.md
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (orig) => {
  const { makeMockRates } = await import("@/__tests__/tax-engine/_helpers/mock-rates");
  return { ...((await orig()) as object), preloadTaxRates: vi.fn(async () => makeMockRates()), loadFallbackTransferRates: vi.fn(() => makeMockRates()) };
});

import { CarryoverEstimationSection } from "@/components/calc/transfer/CarryoverEstimationSection";
import { bgForm, bodyOf } from "@/__tests__/calc/_helpers/carryover-donor-built-bg-form";
import { validateStep } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { POST } from "@/app/api/calc/transfer/route";
import { radioValues } from "../components/_helpers/radio-values";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const asset = (over: Record<string, unknown> = {}, co: Record<string, unknown> = {}) =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "presale_right",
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
      useEstimatedAcquisition: true,
      estimationMode: "general",
      donorStandardPriceAtAcquisition: "200,000,000",
      donorStandardPriceAtTransfer: "500,000,000",
      ...co,
    },
    ...over,
  }) as AssetForm;

const PHD = {
  phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "300,000,000", phdTransferHousingPrice: "500,000,000",
  phdLandPricePerSqmAtAcq: "1,000,000", phdLandPricePerSqmAtFirst: "1,500,000", phdLandPricePerSqmAtTransfer: "3,000,000",
  phdBuildingStdPriceAtAcq: "50,000,000", phdBuildingStdPriceAtFirst: "60,000,000", phdBuildingStdPriceAtTransfer: "80,000,000",
  phdHousingType: "individual", phdLandAreaSqm: "100",
};

const formOf = (a: AssetForm) => {
  const f = bgForm(a);
  f.contractTotalPrice = "1,000,000,000";
  return f;
};

const view = (a: AssetForm) =>
  render(
    <CarryoverEstimationSection asset={a} carryover={a.carryover!} transferDate="2026-03-01" onCarryoverChange={() => {}} onAssetChange={() => {}} />,
  ).container;

describe("P-1 분양권은 일반 기준시가 환산만", () => {
  it("라디오 값이 general 하나다", () => {
    expect(radioValues(view(asset()), "carryoverEstimationMode")).toEqual(["general"]);
  });

  it("남은 phd·apd 입력은 ⑧이 막고 ④는 3-시점 값을 싣지 않는다", async () => {
    for (const estimationMode of ["phd", "apd"]) {
      const f = formOf(asset(PHD, { estimationMode }));
      expect(validateStep(0, f)).toContain("환산 방식");
      expect(JSON.stringify(await bodyOf(f))).not.toContain("preHousingDisclosure");
    }
  });

  it("general 총세액은 그대로", async () => {
    const res = await POST(
      new Request("http://localhost/api/calc/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "8.8.8.8" },
        body: JSON.stringify(await bodyOf(formOf(asset()))),
      }) as never,
    );
    expect((await res.json()).data.result.totalTax).toBe(393_030_000);
  });
});

describe("P-2 · P-3 분양권·입주권의 안내와 개산공제 표시", () => {
  for (const assetKind of ["presale_right", "right_to_move_in"]) {
    it(`${assetKind} — 납입액 + 프리미엄(§165①) · 1% = 2,000,000`, () => {
      const t = view(asset({ assetKind })).textContent!;
      expect(t).toContain("납입한 금액 + 프리미엄");
      expect(t).not.toContain("공동주택가격 또는 개별주택가격");
      expect(t).toContain("취득시 기준시가 × 1%");
      expect(t).toContain("2,000,000");
      expect(t).not.toContain("6,000,000");
    });
  }

  it("주택은 3% · 세 방식 그대로", () => {
    const c = view(asset({ assetKind: "housing" }));
    expect(radioValues(c, "carryoverEstimationMode")).toEqual(["general", "phd", "apd"]);
    expect(c.textContent).toContain("취득시 기준시가 × 3%");
    expect(c.textContent).toContain("6,000,000");
  });
});

describe("P-4 · Q-3 지분 모드 안내", () => {
  const share = { ownershipNumerator: "50", ownershipDenominator: "100", ownershipRemainderThirdParty: "yes" };

  it("토지 — 면적도 물건 전체, 미리보기는 지분율 적용 전", () => {
    const t = view(asset({ assetKind: "land", ...share })).textContent!;
    expect(t).toContain("면적도 물건 전체 면적");
    expect(t).toContain("지분율 적용 전");
  });

  it("주택 — 면적 문구는 없다 · 지분이 아니면 둘 다 없다", () => {
    const h = view(asset({ assetKind: "housing", ...share })).textContent!;
    expect(h).not.toContain("면적도 물건 전체 면적");
    expect(h).toContain("지분율 적용 전");
    cleanup();
    const l = view(asset({ assetKind: "land" })).textContent!;
    expect(l).not.toContain("면적도 물건 전체 면적");
    expect(l).not.toContain("지분율 적용 전");
  });
});
