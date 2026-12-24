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
    expect(r.saleSplit).toBeUndefined();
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
    const ss = r.saleSplit;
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

/** 토지·건물 취득일이 같은 총액 모델 — 별개 취득 입력을 뺀다. */
function totalModel(mixedExtra: Record<string, unknown> = {}, top: Record<string, unknown> = {}) {
  const b = { ...body({ landAcquisitionDate: "1997-09-12", ...mixedExtra }), landAcquisitionDate: "1997-09-12", ...top } as Record<string, unknown>;
  const mu = { ...(b.mixedUse as Record<string, unknown>) };
  delete mu.separateAcquisition;
  delete b.landAcqMode;
  delete b.buildingAcqMode;
  return { ...b, mixedUse: mu };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ok(b: unknown): Promise<any> {
  const { status, json } = await post(b);
  expect(status, JSON.stringify(json.error ?? {})).toBe(200);
  return json.data.result;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const expenseSum = (r: any) =>
  r.housingPart.landAppraisalDed + r.housingPart.buildingAppraisalDed + r.commercialPart.landAppraisalDed + r.commercialPart.buildingAppraisalDed;

describe("겸용 PHD — 그 밖의 조합", () => {
  it("[C2] 총액 모델(토지·건물 취득일 같음) + 구분 기재 — 파트 양도가액·파트별 환산이 C5와 같다", async () => {
    const r = await ok(totalModel(DECLARED));
    expect(r.separateAcquisition).toBeUndefined();
    expect(r.saleSplit.parts).toEqual({
      housingLand: 982_411_068, housingBuilding: 354_598_840, commercialLand: 717_588_932, commercialBuilding: 245_401_160,
    });
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([502_131_291, 346_818_923]);
    expect(r.housingPart.estimatedAcquisitionPrice).toBe(848_950_214);
    expect([r.commercialPart.landAcqPrice, r.commercialPart.buildingAcqPrice]).toEqual([263_208_295, 163_086_253]);
  });

  it("[C2b] 2차 분모 = 3-시점 엔진의 양도시 주택 성분 — 겸용 비-PHD 산식(정수 절사)과 1원 갈리는 단가에서도 같다", async () => {
    // 6,216,013 × 90.2㎡ = 560,684,372.6 — 절사하면 주택토지 성분이 664,629,740(1원 적다). 분모가 둘이면 여기서 갈린다(계획서 §4.1 V-1).
    const r = await ok(totalModel({
      ...DECLARED,
      preHousingDisclosure: { ...MIXED_USE.preHousingDisclosure, landPricePerSqmAtTransfer: 6_216_013 },
    }));
    expect(r.housingPart.phdResult.landHousingAtTransfer).toBe(664_629_741);
    expect(r.saleSplit.transferStd.housingLand).toBe(r.housingPart.phdResult.landHousingAtTransfer);
    expect(r.saleSplit.transferStd.housingBuilding).toBe(r.housingPart.phdResult.buildingHousingAtTransfer);
  });

  it("[C3] 구분 가액이 §100③ 30% 이상 차이(토지 22억·건물 1억) → 불분명 의제 → C1과 원 단위까지 같다", async () => {
    const r = await ok(body({ landTransferPrice: 2_200_000_000, buildingTransferPrice: 100_000_000 }));
    expect(r.saleSplit).toBeUndefined();
    expect(r.saleSplitFallback.reason).toBe("deemed_to_std");
    expect(r.apportionment.housingTransferPrice).toBe(1_336_192_778);
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([520_542_543, 310_788_739]);
    expect(r.total.aggregateIncome).toBe(385_580_773);
    expect(r.total.transferTax).toBe(127_292_309);
  });

  it("[C4] 감정평가가액 15억:5억 → 1차 17.25억·5.75억 → 2차 기준시가 → 주택 파트별 환산", async () => {
    const r = await ok(body({ landAppraisalAtTransfer: 1_500_000_000, buildingAppraisalAtTransfer: 500_000_000 }));
    expect(r.saleSplit.basis).toBe("appraisal");
    expect(r.saleSplit.landBuilding).toEqual({ land: 1_725_000_000, building: 575_000_000 });
    expect(r.saleSplit.parts).toEqual({
      housingLand: 996_858_289, housingBuilding: 339_823_889, commercialLand: 728_141_711, commercialBuilding: 235_176_111,
    });
    // 996,858,289 × 339,706,295 ÷ 664,629,410 · 339,823,889 × 202,820,869 ÷ 207,370,590
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([509_515_574, 332_368_136]);
    expect([r.commercialPart.landAcqPrice, r.commercialPart.buildingAcqPrice]).toEqual([267_079_005, 156_290_992]);
  });

  it("[C6] 상속 취득(§163⑨ 의제) + 구분 기재 — 양도가액만 구분 가액, 취득가액은 그대로 · 양도비 몫 합 = 입력", async () => {
    const INH = { acquisitionByInheritance: true, sec163_9Compare: { era: "clause", cause: "inheritance" }, housingInheritedValue: 400_000_000, commercialInheritedValue: 200_000_000, transferExpense: 30_000_000 };
    const top = { acquisitionCause: "inheritance", decedentAcquisitionDate: "1980-01-01" };
    const base = await ok(totalModel(INH, top));
    const r = await ok(totalModel({ ...INH, ...DECLARED }, top));
    expect([r.housingPart.landTransferPrice, r.housingPart.buildingTransferPrice]).toEqual([982_411_068, 354_598_840]);
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([base.housingPart.landAcqPrice, base.housingPart.buildingAcqPrice]);
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([339_706_295, 202_820_869]);
    // 양도비 3천만 = 주택 17,439,259(4파트 양도가액 비율) + 상가 12,560,741 — 주택분 안에서 토지:건물은 구분 가액 비율
    expect([r.housingPart.landAppraisalDed, r.housingPart.buildingAppraisalDed]).toEqual([12_814_056, 4_625_203]);
    expect(expenseSum(r)).toBe(30_000_000);
  });

  it("[C7·C10] §97②2호 단서(나목) 채택 — 가목 = 파트별 환산 합 + 개산공제 · 필요경비 합 = 자본적지출 + 양도비", async () => {
    const r = await ok(totalModel({ ...DECLARED, capitalExpenditure: 1_500_000_000, transferExpense: 30_000_000 }));
    // 가목 = 주택 848,950,214 + 16,275,814 + 상가 263,208,295 + 163,086,253 + 5,342,040 + 2,861,201
    expect(r.necessaryExpenseProviso).toEqual({ estimatedSide: 1_299_723_817, directSide: 1_530_000_000, chosen: "direct" });
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([0, 0]);
    expect([r.housingPart.landAppraisalDed, r.housingPart.buildingAppraisalDed]).toEqual([637_298_224, 377_472_053]);
    expect(expenseSum(r)).toBe(1_530_000_000);
  });

  it("[C8] 단서 + 건물 귀속 양도비 1천만 + 상가 감가상각비(파트 모델) — 주택건물 몫 5,909,980이 필요경비에 들어간다", async () => {
    const extras = { capitalExpenditure: 1_500_000_000, transferExpense: 30_000_000, buildingDirectTransferExpense: 10_000_000, commercialBuildingDepreciation: 20_000_000 };
    const r = await ok(body({ ...DECLARED, ...extras }));
    expect(r.necessaryExpenseProviso.chosen).toBe("direct");
    // C7(건물 귀속 양도비 없음) 377,472,053 + 10,000,000 × 207,370,590 ÷ 350,882,010 = 5,909,980
    expect(r.housingPart.buildingAppraisalDed).toBe(377_472_053 + 5_909_980);
    expect(expenseSum(r)).toBe(1_540_000_000);
  });

  it("[C8b] 본문(가목) 채택 + 상가 감가상각비 2천만 — 상가건물 환산취득가액에서 뺀다", async () => {
    const r = await ok(totalModel({ ...DECLARED, buildingDirectTransferExpense: 10_000_000, commercialBuildingDepreciation: 20_000_000 }));
    expect(r.necessaryExpenseProviso.chosen).toBe("estimated");
    expect(r.commercialPart.buildingAcqPrice).toBe(163_086_253 - 20_000_000);
  });

  it("[C11] 공유지분 1/2 — 지분 몫 구분 가액 · §100③은 계약서(100%) 금액 · 개산공제는 지분 반영 base", async () => {
    const r = await ok({
      ...body({
        landTransferPrice: 850_000_000,
        buildingTransferPrice: 300_000_000,
        contractLandTransferPrice: 1_700_000_000,
        contractBuildingTransferPrice: 600_000_000,
      }),
      transferPrice: 1_150_000_000,
      ownershipRatio: 0.5,
      totalPropertyTransferPrice: 2_300_000_000,
    });
    expect(r.saleSplit.deemedUnclear.contract.declared).toEqual({ land: 1_700_000_000, building: 600_000_000 });
    // 2차는 물건 전체 기준시가 비율: 850,000,000 × 664,629,410 ÷ 1,150,099,010 · 300,000,000 × 207,370,590 ÷ 350,882,010
    expect(r.saleSplit.parts).toEqual({
      housingLand: 491_205_534, housingBuilding: 177_299_420, commercialLand: 358_794_466, commercialBuilding: 122_700_580,
    });
    expect([r.housingPart.landAcqPrice, r.housingPart.buildingAcqPrice]).toEqual([251_065_645, 173_409_461]);
    // 339,706,295 × 1/2 = 169,853,147 → × 3% · 202,820,869 × 1/2 = 101,410,434 → × 3%
    expect([r.housingPart.landAppraisalDed, r.housingPart.buildingAppraisalDed]).toEqual([5_095_594, 3_042_313]);
  });

  it("[C9] 보유 중 일부 용도변경과 함께면 여전히 막는다", async () => {
    const { status, json } = await post(body({
      ...DECLARED,
      separateAcquisition: undefined,
      partialUsageChange: { direction: "house_to_commercial", acqResidentialArea: 500, acqCommercialArea: 110.66, usageChangeDate: "2010-01-01" },
    }));
    expect(status).toBe(400);
    expect(json.error.fieldErrors["mixedUse.landTransferPrice"][0]).toMatch(/보유 중 일부 용도변경/);
  });
});
