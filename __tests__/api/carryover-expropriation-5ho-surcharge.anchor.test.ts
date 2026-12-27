/**
 * anchor — 이월과세 주택의 수용: 다주택 중과 배제(영 §167의3①5호 · §77 감면주택) 선판정은 §77 감면 계산과 **같은 취득일**(증여자, §77⑨)로 한다.
 *
 * 증여 2024-03-01 · 고시 2025-01-02 · 증여자 취득 2010-05-10. 증여일로 보면 「고시일 2년 이전 취득」이 아니라 감면은 적용되는데 중과만 남는다.
 *
 * 손계산: 차익 7억(9억 − 증여자 2억) − 장특 30% = 4.9억 − 250만 = 487,500,000 × 40% − 25,940,000 = 169,060,000
 *   · 감면 15% = 25,359,000 · 결정 143,701,000 · 지방 14,370,100 · 농특(감면의 20%) 5,071,800 → 163,142,900
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (original) => {
  const actual = await original<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: string[], d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const GANGNAM = "1168010100";
const NOTICE = "2025-01-02";

function form(): TransferFormData {
  const other = {
    ...createHouseEntry("b"), region: "capital", regionCode: GANGNAM, acquisitionDate: "2012-05-10", officialPrice: "900000000", isInherited: false,
    isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general", addressJibun: "주소 b",
  };
  const asset = {
    ...makeDefaultAsset(1), assetKind: "housing", addressJibun: "주소 a", regionCode: GANGNAM, residenceInputMode: "direct", residencePeriods: [],
    residencePeriodMonthsAsset: "0", actualSalePrice: "900000000", acquisitionCause: "carryover_gift", acquisitionDate: "2024-03-01",
    carryover: {
      ...CARRYOVER_DEFAULTS, donorRelation: "lineal", donorSameHousehold: "no", giftRegistryDate: "2024-03-01", donorAcquisitionDate: "2010-05-10",
      donorAcquisitionPrice: "200000000", giftDateValuation: "700000000", giftTaxAmount: "0",
    },
    transferCause: "public_expropriation", expropriationNoticeDate: NOTICE, surchargeReliefHouse: "no",
    reductions: [{ type: "public_expropriation", expropriationCash: "900000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: NOTICE }],
  };
  return {
    ...createDefaultTransferFormData(), transferDate: "2026-06-10", isOneHousehold: true, contractTotalPrice: "900000000", householdNoPresaleRightsConfirmed: true,
    householdNoOtherHousesConfirmed: false, residencePeriodMonths: "0", houses: [other], householdHousingCount: "2", isRegulatedArea: true,
    wasRegulatedAtAcquisition: false, assets: [asset],
  } as unknown as TransferFormData;
}

async function post(handler: J, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}

describe("이월과세 × 수용 주택의 5호 중과 배제", () => {
  it("증여자 취득일로 §77이 성립하면 중과도 빠진다 — 단건 = 다건 = 163,142,900", async () => {
    const f = form();
    expect([0, 1, 2, 3].flatMap((step) => collectStepIssues(step, f).map((i) => i.message))).toEqual([]);
    const s = await post(SINGLE, buildTransferTaxRequestBody(f));
    const r = s.result;
    expect(r.carryoverTaxationDetail).toMatchObject({ adoptedScenario: "A" });
    expect(r.multiHouseSurchargeDetail.exclusionReasons.map((x: J) => x.type)).toEqual(["tax_special_exemption"]);
    expect(r).toMatchObject({ calculatedTax: 169_060_000, reductionAmount: 25_359_000, determinedTax: 143_701_000, totalTax: 163_142_900 });
    const m = await post(MULTI, {
      taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
      properties: [{ ...(buildPropertyPayload(f) as J), propertyId: "p1", propertyLabel: "양도 1번" }],
    });
    expect(m.totalTax).toBe(163_142_900);
  });
});
