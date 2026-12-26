/**
 * SR1225-136(사용자 결정 15) — 화면 경로(폼 → ④ → route → 엔진): 바꾼 부분에는 조특법 §97의3 특례를 붙이지 않고 표1(취득일부터)이다.
 * 단건 = 함께 양도(겸용 + 차익 0원 토지 — «바꾼 부분» 카드에서 특례를 뺀다).
 *
 * 시료: 주거 100㎡ · 상가 60㎡(취득 때 주거 50㎡ · 상가 110㎡ — 2025-10-01 용도변경) · 2013-01-01 환산취득 · 2026-03-02 25억 양도 · 1주택 · 2014-01-01 임대.
 * 종전: 바꾼 부분까지 특례 — 단건 83,905,182 · 함께 양도 83,905,184(바꾼 부분 카드 158,184,099 · 25,309,455).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/transfer-tax" }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { redevAptForm, runCalc } from "./_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const MIXED = {
  isMixedUseHouse: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999", mixedCommercialLocalStdPrice: "99999999999", residentialFloorArea: "100", nonResidentialFloorArea: "60",
  mixedUseTotalLandArea: "200", buildingFootprintArea: "100", mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "150000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqHousingBuildingStdPrice: "50000000",
  mixedTransferHousingBuildingStdPrice: "100000000", mixedIsMetropolitanArea: true, useEstimatedAcquisition: true, fixedAcquisitionPrice: "",
  hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house", partialChangeDate: "2025-10-01", partialChangeAcqResidentialArea: "50", partialChangeAcqCommercialArea: "110",
};
const FORM_973 = {
  ...getReductionDefault("rental_97_3"), registrationDate: "2014-01-01", rentalStartDate: "2014-01-01", isTaxRegistered: true, taxRegistrationDate: "2014-01-01", rentIncreaseViolationMode: "none",
  hasVacancyOverGrace: false, isNationalHousingScale: true, region: "capital", officialPriceAtStart: "350000000", isPrivateConstructionRental: true, rentalContinuesToTransfer: true,
  stdPriceAtAcquisition: "300000000", stdPriceAtTransfer: "600000000",
};
const form = (reductions: unknown[]) =>
  redevAptForm({
    kind: "housing", price: "2500000000", count: "1", houses: [],
    assetOver: { ...MIXED, acquisitionDate: "2013-01-01", regionCode: "4113510300", residencePeriods: [], residenceInputMode: "interval", reductions },
    formOver: { transferDate: "2026-03-02", filingDate: "2026-05-31", isOneHousehold: true, residencePeriodMonths: "0" } as never,
  }) as Any;
const LAND = {
  ...makeDefaultAsset(2), assetId: "L", assetKind: "land", landNature: "independent", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000",
  actualSalePrice: "100000000", useEstimatedAcquisition: false, addressJibun: "제주특별자치도 테스트동 9",
};
const bundled = (f: Any) => ({ ...f, assets: [f.assets[0], LAND], assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "2600000000" });
const lthdOf = (r: Any) => Object.fromEntries(r.json.data.aggregated.properties.map((p: Any) => [p.propertyId.split("#")[0], p.longTermHoldingDeduction]));

describe("SR1225-136 결정 15 — 화면 경로 단건 = 함께 양도", () => {
  it.each([
    // [감면, 단건 = 함께 양도 납부세액, 당초 주택분 카드 장특(토지 · 건물)]
    ["특례 없음", [], 136_729_072, [9_188_140, 1_470_102]],
    ["§97의3", [FORM_973], 130_115_497, [22_145_772, 3_543_323]],
  ] as [string, unknown[], number, number[]][])("%s — 바꾼 부분은 표1 26%(65,629,573 · 10,500,731)", async (_l, reductions, payable, orig) => {
    const single = await runCalc(form(reductions));
    expect(single.status).toBe(200);
    expect(single.result.total.totalPayable).toBe(payable);
    expect(single.result.housingPart.usageChangePart).toMatchObject({ landRate: 0.26, landDeduction: 65_629_573, buildingDeduction: 10_500_731 });
    const b = await runCalc(bundled(form(reductions)));
    expect(b.status).toBe(200);
    expect(b.json.data.aggregated.totalTax ?? b.json.data.aggregated.calculatedTax).toBe(payable);
    const lt = lthdOf(b);
    expect([lt["mu-house-land"], lt["mu-house-bld"], lt["mu-house-land-chg"], lt["mu-house-bld-chg"]]).toEqual([...orig, 65_629_573, 10_500_731]);
  });
});
