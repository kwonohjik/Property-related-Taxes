/**
 * anchor — 토지·건물 파트별 세율(소득세법 §104⑤) 자산의 신고서 「세율구분 코드」(부표1 ③) 칸
 * (계획서 docs/02-design/features/split-part-filing-rate-code.plan.md §4 B-1~B-11).
 *
 * 종전: 엔진의 파트별 세율 분기(2호 채택 · 1호 정정 · 부분 비사업용 토지)는 결과에 적용 호(`rateClause`)를 싣지 않아
 *   단건 신고서의 합계·토지·건물 칸과 다건 건별 신고서·합산 열이 모두 빈칸이었다.
 *   다건에서 1호 동액으로 파트를 남기는 분기는 자산 단위 호(건물 취득일 기준)를 실어 파트 호와 다른 코드가 찍혔다(V-5).
 * 지금: 엔진이 파트별 호를 표시 전용 echo(`splitPartRateClauses`)로 싣고, 신고서는 겸용주택과 같은 규칙으로 칸을 채운다.
 *   - 파트 열 = 그 파트 호의 코드 · 과세분(파트 소득금액, 차손 통산 후)이 0이면 빈칸
 *   - 합계 열·한 열 = 과세분이 있는 파트의 코드가 모두 같을 때만 그 코드(Q-1 a)
 *   - 1호(합산 누진)가 이겨도 파트 자기 호(Q-2 a)
 *   - 엔진의 `rateClause`(다건 호별 합산·차손 통산 그룹 키)는 그대로다 — 세액 불변(B-11)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { calculateTransferTax, type TransferTaxInput, type TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { PerPropertyBreakdown, TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { buildRows, deriveColumns, type AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { breakdownToFilingResult, filingTransferPriceOverride } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { resolveFilingRateCode } from "@/components/calc/results/transfer/filing-rate-code";
import { runSingle, buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type O = Record<string, unknown>;
const LABEL = "세율구분 코드";

// ───────────── 라우트 입력(폼) ─────────────
const OTHER_APT = {
  id: "h1", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2021-02-16", officialPrice: "300000000",
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionPrice: "",
  exclusiveArea: "", isUnsoldNewHouse: false, completionDate: "", isSpouseOwned: false, isCoInherited: false,
  decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, isRankingDisqualifiedInheritedHouse: false,
};
/** §164⑦ 3시점 입력 — 교재 길음동 21-15 값 */
const PHD = {
  usePreHousingDisclosure: true, phdHousingType: "individual", phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "430000000",
  phdLandPriceYearAtAcq: "1998", phdLandPricePerSqmAtAcq: "930000", phdBuildingStdPriceAtAcq: "6044400",
  phdLandPriceYearAtFirst: "2004", phdLandPricePerSqmAtFirst: "1470000", phdBuildingStdPriceAtFirst: "3220000",
  phdTransferHousingPrice: "690000000", phdLandPriceYearAtTransfer: "2025", phdLandPricePerSqmAtTransfer: "2548000", phdBuildingStdPriceAtTransfer: "10235000",
};
function form(asset: O, top: O = {}): TransferFormData {
  const a = {
    ...makeDefaultAsset(1), assetKind: "housing", addressJibun: "서울특별시 성북구 길음동 21-15", acquisitionCause: "purchase",
    acquisitionDate: "1999-05-20", useEstimatedAcquisition: true, isAppraisalAcquisition: false, actualSalePrice: "1500000000",
    acquisitionArea: "350", transferArea: "350", standardPricePerSqmAtTransfer: "2548000", buildingStandardPriceAtTransfer: "10235000",
    residenceInputMode: "interval", residencePeriods: [{ moveInDate: "1999-05-20", moveOutDate: "2026-02-16" }],
    ...asset,
  };
  return {
    ...createDefaultTransferFormData(), assets: [a], transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1500000000",
    isOneHousehold: true, householdHousingCount: "2", householdNoPresaleRightsConfirmed: true, houses: [OTHER_APT], ...top,
  } as unknown as TransferFormData;
}
/** 3시점 환산 · 단독 소유 — 토지·건물 두 파트(둘 다 104-1-1) */
const phd = () => form(PHD);
/** 실가 · 토지 2010 · 건물 취득일 별도 — 건물 파트는 양도차손(과세분 0) */
const sep = (bld = "2015-03-01") =>
  form({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-01-01", acquisitionDate: bld, useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "400000000", buildingAcquisitionPrice: "100000000", fixedAcquisitionPrice: "500000000", residencePeriods: [] });
/** 다건 둘째 자산 — 일반 주택(실가) */
const plain = () =>
  form(
    { acquisitionDate: "2015-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", actualSalePrice: "800000000", addressJibun: "서울특별시 성북구 길음동 21", residencePeriods: [{ moveInDate: "2015-03-01", moveOutDate: "2018-03-01" }] },
    { contractTotalPrice: "800000000" },
  );

// ───────────── 엔진 입력 ─────────────
const D = (s: string) => new Date(s);
/** 비주택 · 토지 2010-03-20 · 건물 2021-09-20(1년 6개월 — §104①2호) · 양도 2023-03-20 */
const nonHouse = (o: { landSale?: number; bldSale?: number; bldAcq?: number; landAcqDate?: string } = {}): TransferTaxInput => {
  const landSale = o.landSale ?? 650_000_000;
  const bldSale = o.bldSale ?? 350_000_000;
  const bldAcq = o.bldAcq ?? 200_000_000;
  return baseTransferInput({
    propertyType: "building", transferPrice: landSale + bldSale, transferDate: D("2023-03-20"), acquisitionPrice: 200_000_000 + bldAcq,
    acquisitionDate: D("2021-09-20"), landAcquisitionDate: D(o.landAcqDate ?? "2010-03-20"), isOneHousehold: false, householdHousingCount: 1,
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: landSale, buildingTransferPrice: bldSale,
    landStandardPriceAtTransfer: landSale, buildingStandardPriceAtTransfer: bldSale, landAcquisitionPrice: 200_000_000,
    buildingAcquisitionPrice: bldAcq, expenses: 0, annualBasicDeductionUsed: 0,
  } as Partial<TransferTaxInput>);
};
const partialNbl = (): TransferTaxInput =>
  baseTransferInput({ propertyType: "land", transferPrice: 1_000_000_000, acquisitionPrice: 300_000_000, acquisitionDate: D("2015-01-01"), transferDate: D("2025-06-01"), isNonBusinessLand: true, nonBusinessLandAreaRatio: 0.4, isOneHousehold: false, householdHousingCount: 0 } as Partial<TransferTaxInput>);
const pairLand = () =>
  baseTransferInput({ propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 200_000_000, acquisitionDate: D("2010-01-01"), transferDate: D("2023-03-20"), isOneHousehold: false, householdHousingCount: 0, isNonBusinessLand: false, expenses: 0, annualBasicDeductionUsed: 0 } as Partial<TransferTaxInput>);

// ───────────── 칸 읽기 ─────────────
function codes(r: TransferTaxResult, f: TransferFormData, asset?: unknown): Record<string, string | undefined> {
  const { mode } = deriveColumns(r);
  const row = buildRows(r, mode, f, asset as never).find((x) => x.label.trim() === LABEL);
  return (row?.values ?? {}) as Record<string, string | undefined>;
}
const engineForm = (assetKind: string) => form({ assetKind });
/** 다건: 건별 신고서(한 열) · 합산 신고서의 그 자산 열 */
function multiCodes(props: PerPropertyBreakdown[], aggregated: unknown, f: TransferFormData, idx = 0) {
  const p = props[idx];
  const meta = { properties: props, aggregated } as unknown as AggregateMeta;
  const agg = buildAggregateRows({} as unknown as TransferTaxResult, meta, f).find((x) => x.label.trim() === LABEL);
  const per = buildRows(breakdownToFilingResult(p), "single", f, undefined, filingTransferPriceOverride(p)).find((x) => x.label.trim() === LABEL);
  return { perAsset: (per?.values as O | undefined)?.total, aggColumn: (agg?.values as O | undefined)?.[p.propertyId] };
}
async function routeMulti(f: TransferFormData) {
  const m = await postMulti(await buildMultiBody([f, plain()]));
  expect(m.status).toBe(200);
  const data = (m.json as { data: O & { totalTax: number } }).data;
  return { props: m.props as unknown as PerPropertyBreakdown[], data };
}
const aggOf = (items: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2023, properties: items.map((x, i) => ({ ...x, propertyId: `A${i}`, propertyLabel: `A${i}` }) as unknown as TransferTaxItemInput), annualBasicDeductionUsed: 0 },
    makeMockRates(),
  );

// ───────────── B-1·B-2 라우트 ─────────────
describe("B-1 3시점 환산 · 단독 소유(두 파트 모두 104-1-1) — 합계·토지·건물 1-10", () => {
  it("단건 신고서", async () => {
    const f = phd();
    const s = await runSingle(f);
    expect(s.status).toBe(200);
    expect(codes(s.r as unknown as TransferTaxResult, f, f.assets[0])).toMatchObject({ total: "1-10", land: "1-10", building: "1-10" });
  });
  it("다건 건별 신고서 · 합산 열 — 1-10", async () => {
    const f = phd();
    const { props, data } = await routeMulti(f);
    expect(multiCodes(props, data, f)).toEqual({ perAsset: "1-10", aggColumn: "1-10" });
  });
});

describe("B-2 실가 · 토지·건물 취득일 다름 · 건물 양도차손 — 건물 칸만 빈칸(과세분 0)", () => {
  it("단건 신고서: 합계 1-10 · 토지 1-10 · 건물 빈칸", async () => {
    const f = sep();
    const s = await runSingle(f);
    expect(s.status).toBe(200);
    const c = codes(s.r as unknown as TransferTaxResult, f, f.assets[0]);
    expect(c).toMatchObject({ total: "1-10", land: "1-10" });
    expect(c.building).toBeUndefined();
  });
  it("다건 건별 신고서 · 합산 열 — 1-10", async () => {
    const f = sep();
    const { props, data } = await routeMulti(f);
    expect(multiCodes(props, data, f)).toEqual({ perAsset: "1-10", aggColumn: "1-10" });
  });
});

// ───────────── B-3~B-5 엔진(비주택) ─────────────
describe("B-3 비주택 · 토지 장기 + 건물 1년 6개월 이익 — 파트 열은 각자 호 · 합계는 빈칸(코드가 다르다)", () => {
  it("단건: 토지 1-10 · 건물 1-15 · 합계 빈칸", () => {
    const r = calculateTransferTax(nonHouse(), makeMockRates()) as unknown as TransferTaxResult;
    const c = codes(r, engineForm("general_building"));
    expect(c).toMatchObject({ land: "1-10", building: "1-15" });
    expect(c.total).toBeUndefined();
  });
  const tieAsset = () => nonHouse({ landSale: 1_331_999_995, bldSale: 600_000_000, bldAcq: 300_000_000, landAcqDate: "2018-03-20" });

  it("다건(1호 동액 · 파트를 남기는 분기 · 합산 2호) — 자산 단위 호(104-1-2)를 쓰지 않는다: 건별·합산 열 빈칸", () => {
    // V-5: 이 분기는 `...base`라 자산 echo `rateClause`가 104-1-2(건물 취득일 기준)였고 합산 열에 1-15가 찍혔다.
    // 1년 미만 주택(70%)을 함께 넣어야 합산이 2호를 채택한다.
    const a = aggOf([tieAsset(), { ...pairLand(), propertyType: "housing", householdHousingCount: 1, acquisitionDate: D("2022-10-01") }]);
    const props = a.properties as unknown as PerPropertyBreakdown[];
    expect(a.comparedTaxApplied).not.toBe("general");
    expect((props[0] as unknown as O).rateClause).toBe("104-1-2"); // 그룹 키는 그대로(세액 축)
    const f = engineForm("general_building");
    expect(multiCodes(props, a, f)).toEqual({ perAsset: undefined, aggColumn: undefined });
  });

  it("다건 §104⑤1호(전체 누진) 채택 — 자산 열은 1호의 코드 1-10", () => {
    const a = aggOf([tieAsset(), pairLand()]);
    const props = a.properties as unknown as PerPropertyBreakdown[];
    expect(a.comparedTaxApplied).toBe("general");
    expect((props[0] as unknown as O).rateClause).toBe("104-1-1");
    const f = engineForm("general_building");
    expect(multiCodes(props, a, f)).toEqual({ perAsset: "1-10", aggColumn: "1-10" });
  });
});

describe("B-4 비주택 · 건물 차손 — 건물 칸 빈칸 · 합계 1-10", () => {
  it("단건", () => {
    const r = calculateTransferTax(nonHouse({ bldAcq: 450_000_000 }), makeMockRates()) as unknown as TransferTaxResult;
    const c = codes(r, engineForm("general_building"));
    expect(c).toMatchObject({ total: "1-10", land: "1-10" });
    expect(c.building).toBeUndefined();
  });
});

describe("B-5 1호(합산 누진) 정정 분기 — 파트 자기 호(Q-2 a)", () => {
  it("단건: 토지 1-10 · 건물 1-15 · 합계 빈칸", () => {
    const r = calculateTransferTax(nonHouse({ landSale: 1_500_000_000, bldSale: 500_000_000 }), makeMockRates()) as unknown as TransferTaxResult;
    expect(r.shortTermNote).toContain("보다 크다"); // 정정 분기를 탔다
    const c = codes(r, engineForm("general_building"));
    expect(c).toMatchObject({ land: "1-10", building: "1-15" });
    expect(c.total).toBeUndefined();
  });
});

// ───────────── B-6·B-7 합성 echo ─────────────
function synthetic(parts: O[]): TransferTaxResult {
  const r = calculateTransferTax(nonHouse(), makeMockRates()) as unknown as TransferTaxResult & O;
  return { ...r, splitPartRateClauses: parts } as unknown as TransferTaxResult;
}
describe("B-6 파트 표지(중과 단기 · 비사업용 단기)는 코드표 직접 호출과 같은 코드", () => {
  it("건물 파트 surchargeShortTermClause 104-7-1 · 단기 104-1-3 → 코드표와 같은 값", () => {
    // 주택 split — 파트 열 자산종류는 자산의 종류(주택)다.
    const f = engineForm("housing");
    const r = synthetic([
      { kind: "land", rateClause: "104-1-1", taxed: true },
      { kind: "building", rateClause: "104-1-3", surchargeShortTermClause: "104-7-1", taxed: true },
    ]);
    const want = resolveFilingRateCode({ rateClause: "104-1-3", surchargeShortTermClause: "104-7-1", assetKind: "housing", transferDate: f.transferDate });
    expect(want).toBe("1-84");
    expect(codes(r, f).building).toBe(want);
  });
  it("토지 파트 nonBusinessLandShortTerm · 104-1-2 → 1-35", () => {
    const f = engineForm("general_building");
    const r = synthetic([
      { kind: "land", rateClause: "104-1-2", nonBusinessLandShortTerm: true, taxed: true },
      { kind: "building", rateClause: "104-1-1", taxed: true },
    ]);
    expect(codes(r, f).land).toBe("1-35");
  });
});

describe("B-7 배율 초과 비사업용 파트와 토지 파트가 같은 열 — 코드가 다르면 토지 열 빈칸, 같으면 그 코드", () => {
  it("다름 → 빈칸", () => {
    const r = synthetic([
      { kind: "land", rateClause: "104-1-1", taxed: true },
      { kind: "building", rateClause: "104-1-1", taxed: true },
      { kind: "non_business_land", rateClause: "104-1-8", taxed: true },
    ]);
    const c = codes(r, engineForm("general_building"));
    expect(c.land).toBeUndefined();
    expect(c.building).toBe("1-10");
    expect(c.total).toBeUndefined();
  });
  it("배율 초과 파트 과세분 0 → 토지 열은 토지 파트 코드", () => {
    const r = synthetic([
      { kind: "land", rateClause: "104-1-1", taxed: true },
      { kind: "building", rateClause: "104-1-1", taxed: true },
      { kind: "non_business_land", rateClause: "104-1-8", taxed: false },
    ]);
    expect(codes(r, engineForm("general_building"))).toMatchObject({ total: "1-10", land: "1-10", building: "1-10" });
  });
});

// ───────────── B-8~B-10 회귀 ─────────────
describe("B-8 자산 단위 세율(파트 판정 없음)은 종전 그대로", () => {
  it("주택 · 건물 6개월 → 104-1-3 · 합계 1-84 · 파트 열 빈칸 · echo 없음", async () => {
    const f = sep("2025-08-01");
    const s = await runSingle(f);
    const r = s.r as unknown as TransferTaxResult & O;
    expect(r.rateClause).toBe("104-1-3");
    expect(r.splitPartRateClauses).toBeUndefined();
    const c = codes(r, f, f.assets[0]);
    expect(c.total).toBe("1-84");
    expect(c.land).toBeUndefined();
    expect(c.building).toBeUndefined();
  });
});

describe("B-9 부분 비사업용 토지(한 열) — 두 파트 코드가 늘 달라 빈칸 그대로", () => {
  it("단건 한 열 빈칸 · echo는 실린다", () => {
    const r = calculateTransferTax(partialNbl(), makeMockRates()) as unknown as TransferTaxResult & O;
    expect(r.splitPartRateClauses).toBeDefined();
    expect(codes(r, engineForm("land")).total).toBeUndefined();
  });
});

describe("B-9b 엔진 echo — 비사업용 파트의 단기 표지는 파트 `calcTax` 값 그대로(V-3)", () => {
  it("부분 비사업용 토지 · 9개월 보유 → 비사업용 파트 nonBusinessLandShortTerm", () => {
    const r = calculateTransferTax({ ...partialNbl(), acquisitionDate: D("2024-09-01") }, makeMockRates()) as unknown as TransferTaxResult & O;
    const parts = r.splitPartRateClauses as O[] | undefined;
    const nbl = parts?.find((p) => p.kind === "non_business_land");
    expect(nbl?.rateClause).toBe("104-1-3");
    expect(nbl?.nonBusinessLandShortTerm).toBe(true);
    expect(parts?.find((p) => p.kind === "land")?.nonBusinessLandShortTerm).toBeUndefined();
  });
});

describe("B-10 옛 이력(echo 없음) — 빈칸 · 오류 없음", () => {
  it("단건 결과에서 echo를 지운다", () => {
    const r = calculateTransferTax(nonHouse(), makeMockRates()) as unknown as TransferTaxResult & O;
    const old = { ...r, splitPartRateClauses: undefined } as unknown as TransferTaxResult;
    expect(codes(old, engineForm("general_building"))).toEqual({});
  });
});

// ───────────── B-11 세액 불변 ─────────────
describe("B-11 세액·그룹 키 불변 — 변경 전 실측값(2026-12-21 probe)", () => {
  it("단건 엔진 — 산출세액 · rateClause 없음 유지", () => {
    const cases: [TransferTaxInput, number][] = [
      [nonHouse(), 166_260_000],
      [nonHouse({ bldAcq: 450_000_000 }), 67_650_000],
      [nonHouse({ landSale: 1_500_000_000, bldSale: 500_000_000 }), 500_835_000],
      [partialNbl(), 198_210_000],
    ];
    for (const [inp, tax] of cases) {
      const r = calculateTransferTax(inp, makeMockRates());
      expect(r.calculatedTax).toBe(tax);
      expect(r.rateClause).toBeUndefined();
    }
  });
  it("라우트 단건·다건 총세액", async () => {
    const want: [() => TransferFormData, number, number][] = [
      [phd, 248_142_918, 359_022_918],
      [() => sep(), 271_209_951, 382_089_951],
      [() => sep("2025-08-01"), 768_075_000, 846_461_000],
    ];
    for (const [mk, single, multi] of want) {
      const f = mk();
      const s = await runSingle(f);
      expect((s.r as unknown as TransferTaxResult).totalTax).toBe(single);
      const { data } = await routeMulti(f);
      expect(data.totalTax).toBe(multi);
    }
  });
});
