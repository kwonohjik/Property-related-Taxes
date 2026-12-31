/**
 * route anchor — 조특법 §97의2① 양도기한 (2027.1.1. 시행 · 법률 제22152호, 적용례·경과조치 없음)
 *
 * 「…2031년 12월 31일까지(수도권에 소재하는 아파트를 양도하는 경우에는 2029년 12월 31일까지) 양도하는 경우에는 … 면제한다.」
 * 폼 → ④ 본문 → ⑫ Zod → ⑭ → 엔진을 통째로 태운다. ⑫·라우터 `buildInput`은 명시 매핑이라 새 키가 빠지면 조용히 사라진다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { createDefaultTransferFormData, type AssetForm, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { validateStep2Reductions } from "@/lib/calc/transfer-tax-validate-reductions";
import { checkReductionPeriod } from "@/lib/tax-engine/transfer-reductions/period-check";
import { POST } from "@/app/api/calc/transfer/route";
import { captureBody } from "../calc/_one-house-pr3a-calc-route";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, date) => loadFallbackTransferRates(date) as never);
});

function form(transferDate: string, capitalApartment: boolean | null | undefined): TransferFormData {
  const reduction = {
    ...getReductionDefault("rental_97_2" as never),
    registrationDate: "2000-07-01", rentalStartDate: "2000-07-01", isTaxRegistered: true,
    rentIncreaseViolationMode: "none", rentalContinuesToTransfer: true, hasVacancyOverGrace: false,
    rental972Type: "construction", isNationalHousing: true, hasNewRentalPlus2Units: true,
    isCapitalAreaApartment972: capitalApartment,
  };
  const asset = Object.assign({ ...makeDefaultAsset(1) }, {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2000-06-01",
    actualSalePrice: "900,000,000", fixedAcquisitionPrice: "200,000,000", assetContractDate: "", reductions: [reduction],
  }) as unknown as AssetForm;
  return Object.assign(createDefaultTransferFormData(), {
    transferDate, contractTotalPrice: "900000000", assets: [asset], isOneHousehold: false, householdHousingCount: "2",
  }) as TransferFormData;
}

async function run(transferDate: string, capitalApartment: boolean | null | undefined) {
  const body = await captureBody(form(transferDate, capitalApartment));
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
  }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  const r = json.data?.result ?? json.data;
  const d = r.rental97TaxDetail;
  return { eligible: d?.isEligible as boolean, codes: (d?.ineligibleReasons ?? []).map((x: { code: string }) => x.code), reduction: r.reductionAmount, calculated: r.calculatedTax };
}
const step8 = (d: string, a: boolean | null | undefined) => validateStep2Reductions(2, form(d, a))?.message ?? "";

describe("§97의2 양도기한 — 경계일", () => {
  it.each([
    ["2029-12-31", true],
    ["2031-12-31", false],
  ] as const)("%s · 수도권 아파트=%s → 산출세액 전액 면제", async (d, apt) => {
    const r = await run(d, apt);
    expect(r.eligible, JSON.stringify(r.codes)).toBe(true);
    expect(r.calculated).toBeGreaterThan(0);
    expect(r.reduction).toBe(r.calculated);
  });
  it.each([
    ["2030-01-01", true, "CAPITAL_APARTMENT_SALE_DEADLINE"],
    ["2031-12-31", true, "CAPITAL_APARTMENT_SALE_DEADLINE"],
    ["2030-01-01", null, "MISSING_CAPITAL_APARTMENT"],
    ["2032-01-01", false, "OUT_OF_PERIOD"],
    ["2032-01-01", true, "OUT_OF_PERIOD"],
  ] as const)("%s · 수도권 아파트=%s → 감면 0 (%s)", async (d, apt, code) => {
    const r = await run(d, apt);
    expect(r.eligible).toBe(false);
    expect(r.codes).toEqual([code]);
    expect(r.reduction).toBe(0);
  });
  it("2029.12.31.까지는 답이 없어도(옛 저장값 포함) 종전대로 면제한다", async () => {
    expect((await run("2029-12-31", null)).eligible).toBe(true);
    expect((await run("2025-08-01", undefined)).eligible).toBe(true);
  });
});

describe("⑧ — 답이 결과를 가르는 양도일에만 묻는다", () => {
  const RE = /수도권에 소재하는 아파트인지 선택하세요/;
  it("2030.1.1.~2031.12.31. 미답은 막고, 답하면 통과한다", () => {
    expect(step8("2030-01-01", null)).toMatch(RE);
    expect(step8("2031-12-31", undefined)).toMatch(RE);
    expect(step8("2030-01-01", true)).toBe("");
    expect(step8("2030-01-01", false)).toBe("");
  });
  it("그 밖의 양도일은 묻지 않는다", () => {
    expect(step8("2029-12-31", null)).toBe("");
    expect(step8("2032-01-01", null)).toBe("");
  });
});

it("화면 시한 게이트 — 2032.1.1.부터 닫히고 사유가 양도기한을 말한다", () => {
  const at = (d: string) => checkReductionPeriod("rental_97_2", { transferDate: new Date(d), acquisitionDate: new Date("2000-06-01"), rental972Type: "construction" });
  expect(at("2031-12-31").inPeriod).toBe(true);
  expect(at("2032-01-01").inPeriod).toBe(false);
  expect(at("2032-01-01").failReason).toContain("2031.12.31.");
});
