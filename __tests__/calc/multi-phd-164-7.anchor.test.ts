/**
 * anchor(⑧·④·⑫·⑭ 다건) — 개별주택가격 미공시 취득 3시점 환산(소득세법 시행령 §164⑦) 자산을 다건(연간 합산)이 받는다
 * (계획서 docs/02-design/features/multi-phd-164-7-support.plan.md §4 M-1~M-13).
 *
 * 종전: ⑧ `validateMultiSupportedMode`가 「단건 계산기에서만 지원」으로 막았고(④·⑫·⑭ 배관이 없었다 — F-12),
 *   이월과세 × 증여자 3시점 환산은 ⑧을 통과한 뒤 ⑫가 화면에 없는 기준시가를 요구해 400이 났다(막다른 길).
 * 지금: 다건 ④가 단건과 같은 빌더(`buildPreHousingDisclosurePayload`)로 싣고 ⑭가 같은 leaf로 옮긴다.
 * 기대값은 하드코딩하지 않고 **같은 폼의 단건 route 결과**로 정한다(M-2 교재 값·M-7 손계산만 예외).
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
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { MULTI_MIXED_USE_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildRows, deriveColumns, type AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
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
const phd = (top: O = {}, extra: O = {}) => form({ ...PHD, ...extra }, top);
const ownerSplit = (selfOwns: "building_only" | "land_only") =>
  form({
    selfOwns, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "1999-05-20", ...PHD,
    ...(selfOwns === "land_only" ? { buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: false } : {}),
  });
const SHARE_50 = { ownershipNumerator: "50", ownershipDenominator: "100", ownershipRemainderThirdParty: "yes" };
/** 일반 주택(실가 · 2015 취득) — 다건 둘째 자산 */
const plain = () =>
  form(
    { acquisitionDate: "2015-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", actualSalePrice: "800000000", addressJibun: "서울특별시 성북구 길음동 21", residencePeriods: [{ moveInDate: "2015-03-01", moveOutDate: "2018-03-01" }] },
    { contractTotalPrice: "800000000" },
  );
/** 토지·건물 취득일 다름 · 신축 — #4559 시료(`transfer.route.phd-sale-split-declared.anchor.test.ts`) */
const saleSplit = (over: O) =>
  ({
    ...createDefaultTransferFormData(), transferDate: "2026-02-16", contractTotalPrice: "715000000", isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: "2", householdNoPresaleRightsConfirmed: true,
    houses: [{ ...OTHER_APT, id: "hX", acquisitionDate: "2009-03-15", officialPrice: "100000000", isApartment: false }],
    assets: [{
      ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", addressJibun: "서울특별시 은평구 테스트동 1", regionCode: "1138010100",
      residenceInputMode: "direct", residencePeriods: [], actualSalePrice: "715000000", acquisitionArea: "212", transferArea: "212", buildingFloorArea: "324.64",
      acquisitionDate: "2014-09-14", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2013-06-01", useEstimatedAcquisition: true,
      isSelfBuilt: true, buildingType: "new", constructionDate: "2014-09-14", usePreHousingDisclosure: true, phdFirstDisclosureDate: "2015-04-30",
      phdFirstDisclosureHousingPrice: "486000000", phdLandPricePerSqmAtAcq: "2360000", phdBuildingStdPriceAtAcq: "220890540", phdLandPricePerSqmAtFirst: "2369000",
      phdBuildingStdPriceAtFirst: "220725560", phdTransferHousingPrice: "627000000", phdLandPricePerSqmAtTransfer: "3486000", phdBuildingStdPriceAtTransfer: "243120400",
      buildingDirectExpenses: "34000000", ...over,
    }],
  }) as unknown as TransferFormData;
/** 이월과세(배우자 증여) × 증여자 취득가액 3시점 환산 */
const CARRYOVER_PHD = {
  giftRegistryDate: "2021-06-01", donorAcquisitionDate: "1999-05-20", donorAcquisitionCause: "purchase",
  useEstimatedAcquisition: true, estimationMode: "phd",
  donorStandardPriceAtAcquisition: "", donorStandardPriceAtTransfer: "", donorAcquisitionPrice: "", partEstimated: false,
  giftTaxAmount: "0", giftTaxCalculated: "", giftTaxBase: "", donorCapitalExpenditure: "", giftDateValuation: "900,000,000",
  donorRelation: "spouse", donorDeceased: false, spouseGiftOneHouseAtGiftDate: false, donorSameHousehold: "no",
  donorHouseholdHoldingStartDate: "", donorPriorHouseholdResidenceMonths: "",
  donorBuilt: false, donorBuiltType: "", donorBuiltDate: "", donorBuiltExtensionArea: "", donorBuiltExtensionStdPrice: "",
  donorBuiltLandPricePerSqm: "", donorBuiltLandArea: "", donorBuiltBuildingStdAtAcq: "",
  exclusionDeclared: { expropriationWithin2Years: false, legacyOneHouseExemptionDeclared: false, isFamilyBusinessInheritedAsset: false },
};
/** 1990.8.30. 전 취득 주택 — 취득시 ㎡당 공시지가 칸은 비우고 영 §164④ 토지등급 환산이 채운다 */
const PRE1990 = {
  acquisitionDate: "1988-03-01", phdLandPricePerSqmAtAcq: "", phdLandPriceYearAtAcq: "", pre1990Enabled: true, pre1990GradeMode: "value",
  pre1990PricePerSqm_1990: "1100000", pre1990Grade_current: "185000", pre1990Grade_prev: "98400", pre1990Grade_atAcq: "77100",
  residencePeriods: [{ moveInDate: "1988-03-01", moveOutDate: "2026-02-16" }],
};

/** 같은 폼을 단건·다건으로 돌려 세액·자산 결과가 같은지 본다. */
async function expectParity(f: TransferFormData) {
  expect(collectStepIssues(0, f)).toEqual([]);
  expect(validateMultiSupportedMode(f)).toBeNull();
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
  const body = await buildMultiBody([f]);
  const m = await postMulti(body);
  expect(m.status, JSON.stringify(m.json).slice(0, 400)).toBe(200);
  expect(m.totalTax).toBe(s.totalTax);
  const p = m.props[0] as O;
  expect(p.transferGain).toBe(s.r.transferGain);
  expect(p.longTermHoldingDeduction).toBe(s.r.longTermHoldingDeduction);
  expect(p.preHousingDisclosureDetail).toBeDefined();
  return { s, m, p, body: (body.properties as O[])[0] };
}

describe("다건 — §164⑦ 3시점 환산 자산: 단건과 같은 세액", () => {
  it("M-1 단독 소유 · 2주택", async () => {
    await expectParity(phd());
  });

  it("M-2 건물만 본인(교재 길음동) — 총세액 110,149", async () => {
    const { m } = await expectParity(ownerSplit("building_only"));
    expect(m.totalTax).toBe(110_149);
  });

  it("M-3 토지만 본인", async () => {
    await expectParity(ownerSplit("land_only"));
  });

  it("M-4 1세대 1주택 고가(표2)", async () => {
    const { s } = await expectParity(phd({ householdHousingCount: "1", houses: [] }));
    expect(s.r.lthdTable2OneHouseAxis).toBe(true);
  });

  for (const [name, over] of [
    ["일괄 양도가액", { saleSplitMode: "apportioned" }],
    ["양도가액 구분 기재", { saleSplitMode: "actual", landTransferPrice: "500000000", buildingTransferPrice: "215000000" }],
  ] as [string, O][]) {
    it(`M-5 토지·건물 취득일 다름 · ${name} — 자산 echo 파트 양도가액·출처가 단건과 같다`, async () => {
      const { s, p } = await expectParity(saleSplit(over));
      const part = (x: O) => {
        const sd = x.splitDetail as { land: O; building: O; preHousingDisclosureDetail?: O };
        return { land: sd.land.transferPrice, building: sd.building.transferPrice, source: sd.preHousingDisclosureDetail?.saleSplitSource };
      };
      expect(part(p)).toEqual(part(s.r));
    });
  }

  it("M-6 이월과세 × 증여자 3시점 — 종전 400(화면에 없는 기준시가 요구) · 지금 200", async () => {
    const f = form({
      ...PHD, usePreHousingDisclosure: false, acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01",
      useEstimatedAcquisition: false, carryover: CARRYOVER_PHD, residencePeriods: [],
    });
    const s = await runSingle(f);
    expect((s.r.carryoverTaxationDetail as O | undefined)?.isEligible).toBe(true);
    const { body } = await expectParity(f);
    expect(body.preHousingDisclosure).toEqual(s.body.preHousingDisclosure);
  });

  it("M-7 3시점 자산 + 일반 주택 합산 — 각 자산 결과가 그 자산 단건과 같고 총세액은 손계산과 같다", async () => {
    const f1 = phd();
    const f2 = plain();
    const [s1, s2] = [await runSingle(f1), await runSingle(f2)];
    const m = await postMulti(await buildMultiBody([f1, f2]));
    expect(m.status, JSON.stringify(m.json).slice(0, 400)).toBe(200);
    for (const [p, s] of [[m.props[0], s1], [m.props[1], s2]] as [O, Awaited<ReturnType<typeof runSingle>>][]) {
      expect(p.transferGain).toBe(s.r.transferGain);
      expect(p.longTermHoldingDeduction).toBe(s.r.longTermHoldingDeduction);
    }
    // (625,177,313 + 240,000,000 − 2,500,000) × 42% − 35,940,000 = 326,384,471 · 지방소득세 32,638,447
    expect(m.totalTax).toBe(359_022_918);
  });

  it("M-11 1990.8.30. 전 취득 주택 — §164④ 토지등급 환산값을 다건 본문도 같게 싣는다", async () => {
    const { s, body } = await expectParity(phd({}, PRE1990));
    const landAcq = (b: O) => (b.preHousingDisclosure as O).landPricePerSqmAtAcquisition;
    expect(landAcq(s.body)).toBeGreaterThan(0);
    expect(landAcq(body)).toBe(landAcq(s.body));
  });

  it("M-12 지분 50% — 단독 소유 · 1주택 고가", async () => {
    await expectParity(phd({}, SHARE_50));
    await expectParity(phd({ householdHousingCount: "1", houses: [] }, SHARE_50));
  });
});

describe("다건 — 본문(④)과 부정 짝", () => {
  it("M-10 다건 본문의 preHousingDisclosure = 단건 본문 · 취득시 기준시가는 싣지 않는다(단건과 같다)", async () => {
    const f = phd({}, { standardPriceAtAcq: "100000000" });
    const s = await runSingle(f);
    expect(s.body.standardPriceAtAcquisition).toBeUndefined();
    const p0 = ((await buildMultiBody([f])).properties as O[])[0];
    expect(p0.preHousingDisclosure).toBeDefined();
    expect(p0.preHousingDisclosure).toEqual(s.body.preHousingDisclosure);
    expect(p0.standardPriceAtAcquisition).toBeUndefined();
  });

  it("M-8 PHD 토글이 켜져 있어도 실가 모드면 단건·다건 모두 3시점 값을 싣지 않고 세액이 같다", async () => {
    const f = phd({}, { useEstimatedAcquisition: false, fixedAcquisitionPrice: "300000000" });
    expect(validateMultiSupportedMode(f)).toBeNull();
    const s = await runSingle(f);
    const body = await buildMultiBody([f]);
    expect(s.body.preHousingDisclosure).toBeUndefined();
    expect((body.properties as O[])[0].preHousingDisclosure).toBeUndefined();
    const m = await postMulti(body);
    expect(m.status).toBe(200);
    expect(m.totalTax).toBe(s.totalTax);
  });

  it("M-9 겸용주택 3시점은 겸용 차단이 그대로 막는다", () => {
    expect(validateMultiSupportedMode(phd({}, { isMixedUseHouse: true }))).toBe(MULTI_MIXED_USE_UNSUPPORTED_MESSAGE);
  });
});

describe("다건 — 합산 신고서(M-13)", () => {
  it("M-13 3시점 자산 열의 금액 행 = 그 자산 단건 신고서 합계 열", async () => {
    const f1 = phd();
    const s = await runSingle(f1);
    const single = s.r as unknown as TransferTaxResult;
    const { mode } = deriveColumns(single);
    const sRows = new Map(buildRows(single, mode, f1, f1.assets[0]).map((r) => [r.label.trim(), (r.values as O).total]));
    const m = await postMulti(await buildMultiBody([f1, plain()]));
    expect(m.status).toBe(200);
    const props = m.props as unknown as PerPropertyBreakdown[];
    const meta = { properties: props, aggregated: (m.json as { data: O }).data } as unknown as AggregateMeta;
    const aggRows = buildAggregateRows({} as unknown as TransferTaxResult, meta, f1);
    const labels = ["양도가액", "취득가액", "필요경비", "전체 양도차익", "과세대상 양도차익", "장기보유특별공제", "양도소득금액"];
    for (const label of labels) {
      const row = aggRows.find((x) => x.label.trim() === label);
      expect(row, label).toBeDefined();
      expect((row!.values as O)[props[0].propertyId], label).toBe(sRows.get(label));
    }
  });
});
