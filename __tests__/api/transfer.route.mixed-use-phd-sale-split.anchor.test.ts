/**
 * Route(POST) anchor — 겸용주택 × §164⑦ 3-시점 환산(PHD) × 양도가액 계약서 구분 기재
 *
 * 계획서: `docs/00-pm/mixed-use-phd-sale-split.plan.md` §5 · §9
 *
 * 사례: 교재 대현동 겸용주택(양도 2026.2.16. 23억 · 토지 1992.1.1. · 건물 1997.9.12. 별개 취득 → 파트 모델 C5 ·
 * 주택부수토지 90.2㎡ · 상가부수토지 78.1㎡ · 양도시 개별주택가격 872,000,000). 요청 본문은 화면 입력(④
 * `buildTransferTaxRequestBody`)이 만든 것을 그대로 옮겼다.
 *
 * 기대값은 손계산이다(계획서 §9 방식 — 교재 면적으로 다시 계산):
 *  - 양도시 기준시가 4파트: 주택토지 664,629,410 · 주택건물 207,370,590 (3-시점 Step 3 — 872,000,000을 토지 560,683,200 :
 *    건물 174,938,400으로 나눈 값) · 상가토지 485,469,600(6,216,000 × 78.1) · 상가건물 143,511,420
 *  - 기준시가 안분 토지 1,762,332,559 · 건물 537,667,441 → 구분 가액(17억·6억)과 차이 3.54%·11.59% → §100③ 통과
 *  - 2차(각 축 안 주택:상가 = 양도시 기준시가 비율): 주택토지 982,411,068 · 주택건물 354,598,840 · 상가토지 717,588,932 · 상가건물 245,401,160
 *  - 주택 환산(파트별): 토지 982,411,068 × 339,706,295 ÷ 664,629,410 = 502,131,291 · 건물 354,598,840 × 202,820,869 ÷ 207,370,590 = 346,818,923
 *  - 상가 환산(파트별): 토지 717,588,932 × 178,068,000 ÷ 485,469,600 = 263,208,295 · 건물 245,401,160 × 95,373,387 ÷ 143,511,420 = 163,086,253
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRatesWithHouseEngine } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRatesWithHouseEngine());
});

const MIXED_USE = {
  isMixedUseHouse: true,
  residentialFloorArea: 327.6,
  nonResidentialFloorArea: 283.06,
  buildingFootprintArea: 100,
  totalLandArea: 168.3,
  residentialLandAreaOverride: 90.2,
  commercialLandAreaOverride: 78.1,
  landAcquisitionDate: "1992-01-01",
  buildingAcquisitionDate: "1997-09-12",
  transferStandardPrice: { housingPrice: 872_000_000, commercialBuildingPrice: 143_511_420, landPricePerSqm: 6_216_000 },
  acquisitionStandardPrice: { commercialBuildingPrice: 95_373_387, landPricePerSqm: 2_280_000 },
  usePreHousingDisclosure: true,
  preHousingDisclosure: {
    firstDisclosureDate: "2005-04-30",
    firstDisclosureHousingPrice: 465_000_000,
    landPricePerSqmAtAcquisition: 2_280_000,
    buildingStdPriceAtAcquisition: 122_786_445,
    landPricePerSqmAtFirstDisclosure: 1_650_000,
    buildingStdPriceAtFirstDisclosure: 132_678_000,
    transferHousingPrice: 872_000_000,
    landPricePerSqmAtTransfer: 6_216_000,
    buildingStdPriceAtTransfer: 174_938_400,
  },
  residencePeriodYears: 28,
  table2ResidencePeriodYears: 28,
  isMetropolitanArea: true,
  commercialBuildingBaseArea: 100,
  commercialBuildingLocalStdPrice: 100_000_000,
  zoneType: "semi_residential",
  isOneHouseExempt: true,
  transferCause: "general",
  acquisitionByInheritance: false,
  acquisitionByGift: false,
  useActualAcquisition: false,
  useAppraisalSalesAcquisition: false,
  separateAcquisition: { landMode: "estimated", buildingMode: "estimated" },
};

function body(mixedExtra: Record<string, unknown> = {}) {
  return {
    propertyType: "mixed-use-house",
    transferPrice: 2_300_000_000,
    transferDate: "2026-02-16",
    acquisitionPrice: 0,
    acquisitionDate: "1997-09-12",
    expenses: 0,
    useEstimatedAcquisition: false,
    transferCause: "general",
    acquisitionMethod: "actual",
    constructionDate: "1997-09-12",
    landAcquisitionDate: "1992-01-01",
    landAcqMode: "estimated",
    buildingAcqMode: "estimated",
    saleSplitMode: "apportioned",
    isSeparateAcquisition: false,
    householdHousingCount: 1,
    householdRightCount: 0,
    residencePeriodMonths: 341,
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: false,
    regionCode: "1141011200",
    isUnregistered: false,
    isNonBusinessLand: false,
    acquisitionCause: "purchase",
    transferType: "regular",
    isOneHousehold: true,
    reductions: [],
    annualBasicDeductionUsed: 0,
    priorReductionUsage: [],
    specialHouseExclusions: [],
    householdNoPresaleRightsConfirmed: true,
    mixedUse: { ...MIXED_USE, ...mixedExtra },
    buildingFootprintArea: 100,
  };
}

async function post(b: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      body: JSON.stringify(b),
      headers: { "content-type": "application/json" },
    }),
  );
  return { status: res.status, json: await res.json() };
}

const DECLARED = { landTransferPrice: 1_700_000_000, buildingTransferPrice: 600_000_000 };

describe("겸용 PHD — 안분 방식 = 기준시가(C1, 현행 유지)", () => {
  it("[C1] 교재 신고서와 같다 — 양도소득금액 385,580,773 · 산출세액 127,292,309 · 지방 12,729,230", async () => {
    const { status, json } = await post(body());
    expect(status).toBe(200);
    const r = json.data.result;
    expect(r.apportionment.saleSplit).toBeUndefined();
    expect(r.housingPart.phdResult.landHousingAtTransfer).toBe(664_629_410);
    expect(r.housingPart.phdResult.buildingHousingAtTransfer).toBe(207_370_590);
    expect(r.apportionment.housingTransferPrice).toBe(1_336_192_778);
    expect(r.total.aggregateIncome).toBe(385_580_773);
    expect(r.total.transferTax).toBe(127_292_309);
    expect(r.total.localTax).toBe(12_729_230);
  });
});

describe("겸용 PHD — 계약서 구분 기재 토지 17억·건물 6억(C5 별개 취득 파트 모델)", () => {
  it("[C5] 1차 구분 가액 → 2차 양도시 기준시가(3-시점 Step 3 주택 성분) → 주택·상가 파트별 환산", async () => {
    const { status, json } = await post(body(DECLARED));
    expect(status, JSON.stringify(json.error ?? {})).toBe(200);
    const r = json.data.result;
    const ss = r.apportionment.saleSplit;
    expect(ss.basis).toBe("declared");
    expect(ss.deemedUnclear.deemed).toBe(false);
    // 2차 분모 = 3-시점 엔진의 양도시 주택 성분(같은 함수 — 계획서 §4.1)
    expect(ss.transferStd).toEqual({
      housingLand: 664_629_410,
      housingBuilding: 207_370_590,
      commercialLand: 485_469_600,
      commercialBuilding: 143_511_420,
    });
    expect(ss.parts).toEqual({
      housingLand: 982_411_068,
      housingBuilding: 354_598_840,
      commercialLand: 717_588_932,
      commercialBuilding: 245_401_160,
    });
    expect(r.apportionment.housingTransferPrice).toBe(1_337_009_908);
    expect(r.apportionment.commercialTransferPrice).toBe(962_990_092);

    const hp = r.housingPart;
    expect([hp.landTransferPrice, hp.buildingTransferPrice]).toEqual([982_411_068, 354_598_840]);
    expect([hp.landAcqPrice, hp.buildingAcqPrice]).toEqual([502_131_291, 346_818_923]);
    // 개산공제는 취득시 성분 기준 — 구분 기재와 무관하게 그대로
    expect([hp.landAppraisalDed, hp.buildingAppraisalDed]).toEqual([10_191_188, 6_084_626]);
    expect([hp.landTransferGain, hp.buildingTransferGain]).toEqual([470_088_589, 1_695_291]);
    expect(hp.estimatedAcquisitionPrice).toBe(502_131_291 + 346_818_923);

    const cp = r.commercialPart;
    expect([cp.landTransferPrice, cp.buildingTransferPrice]).toEqual([717_588_932, 245_401_160]);
    expect([cp.landAcqPrice, cp.buildingAcqPrice]).toEqual([263_208_295, 163_086_253]);
    expect([cp.landTransferGain, cp.buildingTransferGain]).toEqual([449_038_597, 79_453_706]);
  });
});
