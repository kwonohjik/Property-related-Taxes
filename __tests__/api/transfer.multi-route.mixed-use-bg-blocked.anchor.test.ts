/**
 * anchor — 연간 합산(다건 `/api/calc/transfer/multi`) × 겸용주택 × 부담부증여: 겸용 1건은 2027-01-02부터 계산하고(단건 = 연간 합산은
 * `__tests__/calc/multi-mixed-use.anchor.test.ts`), **한 건 안의 여러 자산(묶음)은 계속 막는다**.
 *
 * PR-B는 단건 계산기의 함께 양도 묶음(`/api/calc/transfer`)만 열었다. 연간 합산은 묶음을 ⑧(`validateMultiSupportedMode`)과 ⑫(`MULTI_REJECT_RULES.companionAssets`)가 각자 막는다.
 * 서버는 자산 종류와 겸용 입력 중 한쪽만 온 본문도 거부한다 — 일반 주택으로 계산되기 때문이다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { MULTI_COMPANION_UNSUPPORTED_MESSAGE, MULTI_MIXED_USE_INPUT_REQUIRED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const BG_INFO = {
  valuationMode: "sangjeungbeop_standard", lendingDepositTotal: 0, mortgageDebtAmount: 100_000_000, annualRentTotal: 0,
  landStdPriceAtTransfer: 0, buildingStdPriceAtTransfer: 1_200_000_000, landStdPriceAtAcquisition: 0, buildingStdPriceAtAcquisition: 600_000_000,
  donorRelation: "lineal_descendant", debtAttribution: { housing: 0, commercial: 0, unallocated: 100_000_000 },
};
/** ⑫ 겸용 서브객체 필수 필드를 채운 최소 유효 값 — 거부 규칙(`MULTI_REJECT_RULES.mixedUse`)이 키 존재와 자산 종류만 보므로 값은 계산에 쓰이지 않는다. */
const MIXED_USE = {
  isMixedUseHouse: true, residentialFloorArea: 100, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 200,
  landAcquisitionDate: "2010-03-15", buildingAcquisitionDate: "2010-03-15", residencePeriodYears: 0,
  transferStandardPrice: { housingPrice: 600_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 5_000_000, housingBuildingPrice: 100_000_000 },
  acquisitionStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 2_500_000, housingBuildingPrice: 50_000_000 },
};
const item = (over: object = {}) => ({
  propertyId: "p1", propertyLabel: "p1", propertyType: "housing" as const, transferDate: "2026-02-16", acquisitionDate: "2015-06-01",
  transferPrice: 100_000_000, acquisitionPrice: 50_000_000, expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 1,
  isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, reductions: [], residencePeriodMonths: 0,
  transferType: "burdened_gift", burdenedGiftInfo: BG_INFO, ...over,
});
async function call(properties: object[]) {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer/multi", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taxYear: 2026, properties, annualBasicDeductionUsed: 0 }),
  }));
  return { status: res.status, text: JSON.stringify(await res.json()) };
}
const mixedBg = (id: number) => ({
  ...makeDefaultAsset(id), assetKind: "housing", isMixedUseHouse: true, transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard",
}) as unknown as AssetForm;
const houseBg = (id: number) => ({ ...makeDefaultAsset(id), assetKind: "housing", transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard" }) as unknown as AssetForm;

describe("연간 합산 × 겸용 부담부증여 — 묶음·불완전한 본문은 막힘", () => {
  it("[MB-M1] 서버: 자산 종류가 겸용이 아닌데 겸용 입력(mixedUse)만 실린 부담부증여 건 → 400", async () => {
    const r = await call([item({ mixedUse: MIXED_USE })]);
    expect(r.status).toBe(400);
    expect(r.text).toContain(MULTI_MIXED_USE_INPUT_REQUIRED_MESSAGE);
  });

  it("[MB-M2] 서버: 한 건 내 다자산(companionAssets)에 겸용 부담부증여 컴패니언 → 400 (한 건 내 다자산은 단건 계산기에서만)", async () => {
    const r = await call([item({ companionAssets: [{ assetId: "m2", assetLabel: "겸용", assetKind: "mixed_use_house", transferType: "burdened_gift", burdenedGiftInfo: BG_INFO, mixedUse: MIXED_USE, transferPrice: 100_000_000, acquisitionDate: "2010-03-15", acquisitionCause: "purchase" }] })]);
    expect(r.status).toBe(400);
    expect(r.text).toContain(MULTI_COMPANION_UNSUPPORTED_MESSAGE);
  });

  it("[MB-M3] ⑧: 겸용 부담부증여 1건은 받고, 주택 + 겸용 부담부증여 묶음은 한 건 내 다자산으로 막는다", () => {
    const base = createDefaultTransferFormData();
    expect(validateMultiSupportedMode({ ...base, assets: [mixedBg(1)] } as never)).toBeNull();
    expect(validateMultiSupportedMode({ ...base, assets: [houseBg(1), mixedBg(2)] } as never)).toBe(MULTI_COMPANION_UNSUPPORTED_MESSAGE);
  });
});
