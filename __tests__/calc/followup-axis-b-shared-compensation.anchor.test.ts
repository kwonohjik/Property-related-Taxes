/**
 * anchor — 다주택 중과 리뷰 후속: 축 B(같은 물건 지분 분할) 지분 카드의 §77 보상액은 **첫 카드 값 하나**를 ④⑤⑧이 함께 쓴다.
 *
 * 보상액은 물건 단위 사실이고, 영 §167의3①5호 선판정(SR1225-60)은 그 합계를 물건 전체(100%) 양도가액과 견준다. 카드마다 따로 받으면
 * 전액 수용인데도 지분 몫을 적은 카드만 「혼합 보상」으로 읽혀 중과가 붙고, 두 카드에 다른 값을 적으면 카드마다 결론이 갈렸다
 * (고치기 전: (9억,9억) 120,682,900 · (9억,5억) 174,722,900 · (5억,9억) 212,473,700 · (5.4억,3.6억) 311,029,150).
 *
 * 공통 시료: 3주택 · 2026-06-10 양도 · 강남 아파트 4억 → 9억 · 60% · 40% 지분 · 고시 2025-01-02.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { validateStep } from "@/lib/calc/transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { runSingle } from "./_helpers/single-multi-route-parity";

/* eslint-disable @typescript-eslint/no-explicit-any */
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const GANGNAM = "1168010100";
const house = (id: string, acq: string) => ({
  ...createHouseEntry(id), region: "capital", regionCode: GANGNAM, acquisitionDate: acq, officialPrice: "900000000", isApartment: true,
  acquisitionOrigin: "general", addressJibun: `주소 ${id}`,
});
const red77 = (cash: string, bond = "0") => ({
  type: "public_expropriation", expropriationCash: cash, expropriationBond: bond, expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02",
});

/** 60% · 40% 지분 — 카드별 §77 감면 행 */
function split(first: unknown[], second: unknown[]): any {
  const f: any = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: "2026-06-10", isOneHousehold: true, contractTotalPrice: "900000000", householdNoPresaleRightsConfirmed: true,
    householdHousingCount: "3", houses: [house("b", "2016-05-10"), house("c", "2012-01-10")], isRegulatedArea: true,
    wasRegulatedAtAcquisition: false, residencePeriodMonths: "0", assetSplitMode: "fractional",
  });
  const asset = (n: number, num: string, reductions: unknown[]) => ({
    ...makeDefaultAsset(n), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-05-10", actualSalePrice: "900000000",
    fixedAcquisitionPrice: "400000000", addressJibun: "주소 a", regionCode: GANGNAM, residenceInputMode: "direct", residencePeriods: [],
    residencePeriodMonthsAsset: "0", surchargeReliefHouse: "no", transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02",
    ownershipNumerator: num, ownershipDenominator: "100", reductions,
  });
  f.assets = [asset(1, "60", first), asset(2, "40", second)];
  return f;
}
const gate = (f: any) => [0, 1, 2].map((i) => validateStep(i, f)).find(Boolean) ?? null;
const run = async (f: any) => {
  expect(gate(f)).toBeNull();
  const s: any = await runSingle(f);
  expect(s.status).toBe(200);
  return s.json.data.aggregated;
};
const reasons = (p: any): string[] => (p.multiHouseSurchargeDetail?.exclusionReasons ?? []).map((x: any) => x.type);

describe("축 B 지분 카드 §77 보상액 — 첫 카드 값을 함께 쓴다", () => {
  it.each([
    ["첫 카드 9억 · 둘째 9억", "900000000", "900000000", 120_682_900, true],
    ["첫 카드 9억 · 둘째 5억", "900000000", "500000000", 120_682_900, true],
    ["첫 카드 9억 · 둘째 3.6억(지분 몫)", "900000000", "360000000", 120_682_900, true],
    ["첫 카드 9억 · 둘째 0(빈 기본행)", "900000000", "0", 120_682_900, true],
    ["첫 카드 5억 · 둘째 9억 — 두 카드 모두 혼합 보상", "500000000", "900000000", 311_029_150, false],
    ["첫 카드 5.4억 · 둘째 3.6억 — 두 카드 모두 혼합 보상", "540000000", "360000000", 311_029_150, false],
  ])("%s", async (_l, first, second, total, excluded) => {
    const a = await run(split([red77(first)], [red77(second)]));
    const want = excluded ? ["tax_special_exemption"] : [];
    expect(a.properties.map(reasons)).toEqual([want, want]);
    expect(a.totalTax).toBe(total);
  });

  it("④ 둘째 카드 본문은 첫 카드의 현금 · 채권 보상액을 싣는다 · 만기특약은 카드 자신의 값", () => {
    const second = { ...red77("1", "1"), expropriationBondHoldingYears: "3" };
    const body: any = buildTransferTaxRequestBody(split([red77("600000000", "300000000")], [second]));
    expect(body.companionAssets[0].reductions).toEqual([
      expect.objectContaining({ type: "public_expropriation", cashCompensation: 600_000_000, bondCompensation: 300_000_000, bondHoldingYears: 3 }),
    ]);
  });

  it("⑧ 첫 카드 보상액이 비면 첫 카드에서 막는다(둘째 카드에 값이 있어도)", () => {
    const issue = gate(split([red77("0")], [red77("900000000")]));
    expect(issue).toContain("현금 또는 채권 보상액");
  });

  it("대조 — 첫 카드에 §77 행이 없으면 지분 카드는 자기 값을 쓴다(⑤도 입력 가능)", () => {
    const f = split([], [red77("900000000")]);
    expect(gate(f)).toBeNull();
    const body: any = buildTransferTaxRequestBody(f);
    expect(body.companionAssets[0].reductions[0].cashCompensation).toBe(900_000_000);
  });

  it("대조 — 함께 양도(서로 다른 물건)는 카드 자신의 값이다", () => {
    const f = split([red77("900000000")], [red77("360000000")]);
    f.assetSplitMode = "companion";
    f.assets[1].actualSalePrice = "400000000";
    f.contractTotalPrice = "1300000000";
    const body: any = buildTransferTaxRequestBody(f);
    expect(body.companionAssets[0].reductions[0].cashCompensation).toBe(360_000_000);
  });

  it("④ 일반건물 지분(GB shares)도 첫 카드 값을 싣는다", () => {
    const f: any = createDefaultTransferFormData();
    Object.assign(f, {
      transferDate: "2026-06-10", isOneHousehold: false, residencePeriodMonths: "0", contractTotalPrice: "1000000000",
      householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true, assetSplitMode: "fractional",
    });
    const gb = (n: number, num: string, acq: string, cash: string) => ({
      ...makeDefaultAsset(n), assetKind: "general_building", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase",
      useEstimatedAcquisition: true, landAcqMode: "estimated", buildingAcqMode: "estimated", gbLandArea: "100", gbBuildingArea: "200",
      gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000", gbAcqLandPricePerSqm: "1,000,000",
      gbAcqBuildingValue: "100,000,000", gbZoneType: "general_residential", addressJibun: "테스트 9", regionCode: "2826010100",
      actualSalePrice: "1000000000", acquisitionDate: acq, ownershipNumerator: num, ownershipDenominator: "100",
      transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02", reductions: [red77(cash)],
    });
    f.assets = [gb(1, "60", "2009-03-01", "1000000000"), gb(2, "40", "2015-03-01", "400000000")];
    const body: any = buildTransferTaxRequestBody(f);
    expect(body.generalBuildingShares.map((s: any) => s.reductions?.[0]?.cashCompensation ?? body.reductions[0].cashCompensation)).toEqual([1_000_000_000, 1_000_000_000]);
  });
});
