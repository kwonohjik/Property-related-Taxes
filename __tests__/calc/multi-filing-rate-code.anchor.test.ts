/**
 * anchor — 다건 「건별 상세」 자산별 신고서의 ③ 세율구분 코드가 비던 결함(트랙 A)
 * (계획서 docs/02-design/features/multi-filing-rate-code-blank.plan.md §3 A-1~A-6).
 *
 * 종전: 자산 echo에는 엔진 호(`rateClause` 등)가 있고 합산 신고서 자산 열은 그 값으로 코드를 적는데,
 *   자산별 신고서 어댑터(`breakdownToFilingResult`)가 그 필드를 싣지 않아 단건 빌더(`buildRows`)가 빈칸을 냈다.
 * 지금: 어댑터가 세율 echo를 그대로 싣는다 — 자산별 신고서 = 단건 신고서 = 합산 신고서 자산 열.
 * 기대값은 하드코딩하지 않고 같은 폼의 단건 결과·`resolveFilingRateCode` 직접 호출로 정한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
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
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { buildRows, deriveColumns, type AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { resolveFilingRateCode } from "@/components/calc/results/transfer/filing-rate-code";
import { breakdownToFilingResult, filingTransferPriceOverride } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { runSingle, buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type O = Record<string, unknown>;
const OTHER_APT = {
  id: "h1", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2021-02-16", officialPrice: "300000000",
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionPrice: "",
  exclusiveArea: "", isUnsoldNewHouse: false, completionDate: "", isSpouseOwned: false, isCoInherited: false,
  decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, isRankingDisqualifiedInheritedHouse: false,
};
/** §164⑦ 3시점 입력 — 교재 길음동 21-15 값 + 앱 계산기 건물 기준시가 */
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
const ownerSplit = (selfOwns: "building_only" | "land_only") =>
  form({
    selfOwns, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "1999-05-20", ...PHD,
    ...(selfOwns === "land_only" ? { buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false } : {}),
  });
/** 일반 주택(실가 · 2015 취득) — 다건 둘째 자산 */
const plain = () =>
  form(
    { acquisitionDate: "2015-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", actualSalePrice: "800000000", addressJibun: "서울특별시 성북구 길음동 21", residencePeriods: [{ moveInDate: "2015-03-01", moveOutDate: "2018-03-01" }] },
    { contractTotalPrice: "800000000" },
  );
const shortTerm = () => form({ acquisitionDate: "2025-08-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "1300000000", residencePeriods: [] });
const land = () =>
  form({ assetKind: "land", landNature: "standalone", acquisitionDate: "2010-01-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", residencePeriods: [] }, { houses: [], householdHousingCount: "0" });

const RATE_CODE = "세율구분 코드";
/** 신고서 ③ 합계 열 — 비었으면 undefined */
function codeOf(res: TransferTaxResult, f: TransferFormData, asset?: TransferFormData["assets"][number], override?: number) {
  const { mode } = deriveColumns(res);
  return (buildRows(res, mode, f, asset, override).find((r) => r.label.trim() === RATE_CODE)?.values as O | undefined)?.total;
}
/** 화면 `perPropertyFilingProps`와 같은 입력 — 어댑터 결과 + 소유 파트 양도가액 override */
const perAssetCode = (p: PerPropertyBreakdown, f: TransferFormData) => codeOf(breakdownToFilingResult(p), f, undefined, filingTransferPriceOverride(p));

describe("A-1~A-4 자산별 신고서 코드 = 단건 신고서 = 합산 신고서 자산 열", () => {
  for (const [name, mk, expected] of [
    ["A-1 일반 주택", plain, "1-10"],
    ["A-2 주택 1년 미만 보유", shortTerm, "1-84"],
    ["A-3 3시점 환산 · 건물만 본인", () => ownerSplit("building_only"), "1-10"],
    ["A-4 토지", land, "1-10"],
  ] as [string, () => TransferFormData, string][]) {
    it(name, async () => {
      const f = mk();
      const s = await runSingle(f);
      expect(s.status).toBe(200);
      const single = codeOf(s.r as unknown as TransferTaxResult, f, f.assets[0]);
      expect(single).toBe(expected);
      const m = await postMulti(await buildMultiBody([f, plain()]));
      expect(m.status).toBe(200);
      const props = m.props as unknown as PerPropertyBreakdown[];
      expect(perAssetCode(props[0], f)).toBe(single);
      const meta = { properties: props, aggregated: (m.json as { data: O }).data } as unknown as AggregateMeta;
      const agg = buildAggregateRows({} as unknown as TransferTaxResult, meta, f).find((r) => r.label.trim() === RATE_CODE);
      expect((agg?.values as O)[props[0].propertyId]).toBe(single);
    });
  }
});

describe("A-5 세율 echo 필드별 — 어댑터가 실어야 단건 빌더가 같은 코드를 낸다", () => {
  /** 실제 다건 응답의 일반 주택 자산 echo를 바탕으로 필드만 바꾼다 */
  async function base() {
    const f = plain();
    const m = await postMulti(await buildMultiBody([f]));
    expect(m.status).toBe(200);
    return { f, p: m.props[0] as unknown as PerPropertyBreakdown };
  }
  const CASES: [string, Partial<PerPropertyBreakdown>][] = [
    ["중과 2주택(104-7-1)", { rateClause: "104-7-1" }],
    ["중과 + 입주권·분양권 산입 세대", { rateClause: "104-7-1", surchargeHouseholdHasCountedRight: true }],
    ["단기세율이 이긴 중과 후보(§104⑦ 후단)", { rateClause: "104-1-3", surchargeShortTermClause: "104-7-1" }],
    ["조특법 §98 20% 특례", { rateClause: "104-1-1", specialRateBasis: "unsold_98" }],
  ];
  for (const [name, over] of CASES) {
    it(name, async () => {
      const { f, p } = await base();
      const b = { ...p, ...over } as PerPropertyBreakdown;
      const expected = resolveFilingRateCode({
        rateClause: b.rateClause,
        specialRateBasis: b.specialRateBasis,
        assetKind: f.assets[0].assetKind,
        transferDate: f.transferDate,
        nblSurchargeExcluded: b.nblSurchargeExcluded,
        nonBusinessLandShortTerm: b.nonBusinessLandShortTerm,
        surchargeShortTermClause: b.surchargeShortTermClause,
        surchargeHouseholdHasCountedRight: b.surchargeHouseholdHasCountedRight === true,
      });
      expect(expected).toBeDefined();
      expect(perAssetCode(b, f)).toBe(expected);
    });
  }

  it("비사업용 토지 단기(1-36) · 부칙 배제(1-10) — 토지 자산", async () => {
    const f = land();
    const m = await postMulti(await buildMultiBody([f]));
    const p = m.props[0] as unknown as PerPropertyBreakdown;
    const st = { ...p, rateClause: "104-1-3", nonBusinessLandShortTerm: true } as PerPropertyBreakdown;
    expect(perAssetCode(st, f)).toBe("1-36");
    const excluded = { ...p, rateClause: "104-1-8", nblSurchargeExcluded: true } as PerPropertyBreakdown;
    expect(perAssetCode(excluded, f)).toBe("1-10");
    expect(perAssetCode({ ...p, rateClause: "104-1-8" } as PerPropertyBreakdown, f)).toBe("1-11");
  });

  it("필드마다 코드가 실제로 갈린다(이 표가 아무것도 지키지 않는 것을 막는다)", () => {
    const at = (o: O) =>
      resolveFilingRateCode({ rateClause: "104-7-1", assetKind: "housing", transferDate: "2026-02-16", ...o } as Parameters<typeof resolveFilingRateCode>[0]);
    expect(at({ surchargeHouseholdHasCountedRight: true })).not.toBe(at({}));
    expect(at({ rateClause: "104-1-3", surchargeShortTermClause: "104-7-1" })).not.toBe(at({ rateClause: "104-1-3" }));
    expect(at({ rateClause: "104-1-1", specialRateBasis: "unsold_98" })).not.toBe(at({ rateClause: "104-1-1" }));
  });
});

describe("A-6 옛 이력 — 세율 echo가 없는 자산은 빈칸 그대로", () => {
  it("rateClause 없는 breakdown → 코드 없음 · 다른 칸은 그대로 그린다", async () => {
    const f = plain();
    const m = await postMulti(await buildMultiBody([f]));
    const { rateClause: _rc, ...old } = m.props[0] as unknown as PerPropertyBreakdown;
    expect(perAssetCode(old as PerPropertyBreakdown, f)).toBeUndefined();
    const res = breakdownToFilingResult(old as PerPropertyBreakdown);
    const { mode } = deriveColumns(res);
    expect((buildRows(res, mode, f).find((r) => r.label.trim() === "양도가액")?.values as O).total).toBe(800_000_000);
  });
});
