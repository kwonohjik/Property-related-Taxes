/**
 * anchor — 연간 합산에서 폼 1건이 여러 행으로 나뉜 조각(일반건물 토지·건물 · 겸용 주택·상가 · 이월과세 채무 인수분)의 건별 신고서가
 * 합산 신고서의 같은 열과 같다(`multi-piece-filing-props.ts`).
 *
 * 종전: 건별 신고서가 폼의 물건 전체 양도가액을 읽고 취득가액을 역산해, 겸용 20억의 주택 부수토지가 양도 2,000,000,000 · 취득 1,456,107,880이었다
 * (합산 신고서 열 721,311,474 · 177,419,354). 취득일도 지분·토지 취득일이 아니라 첫 자산·건물 것이었다. 세액은 같았다.
 * 폼 → ④ → ⑫⑭ → 합산 엔진 → ⑦(건별 표 props · 합산 표 행).
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
import { POST } from "@/app/api/calc/transfer/multi/route";
import { perPropertyFilingProps } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { buildAggregateMeta } from "@/components/calc/results/transfer/build-aggregate-meta";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildMultiItemPayload } from "@/lib/calc/multi-transfer-tax-api";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { MIX, MIX_BG, mkForm, type J } from "../api/_helpers/sr1225-mixed-forms";

const GB = (o: J = {}): J => ({
  ...makeDefaultAsset(2), addressJibun: "서울특별시 강남구 역삼동 77-7", assetKind: "general_building", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", gbBuildingAcquisitionCause: "purchase",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential", gbTransferLandPricePerSqm: "2000000", gbTransferBuildingValue: "200000000",
  gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000", actualSalePrice: "1000000000", fixedAcquisitionPrice: "600000000", ...o,
});
const GB_BG = {
  transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1000000000", bgMortgageDebtAmount: "500000000", bgMortgageSetAmount: "500000000",
  bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "converted", bgDoneeSameHousehold: "no", fixedAcquisitionPrice: "",
};
const plain = (...assets: J[]) => mkForm({ houses: [], assets, form: { isOneHousehold: false, householdHousingCount: "0" } });
/** 2021-06-01 증여 — 5년 안에 양도해야 이월과세가 적용돼 증여분·매입분으로 나뉜다 */
const withinFiveYears = (a: J) => ({ ...plain(a), transferDate: "2026-05-01" });
const mix = (o: J = {}) => mkForm({ assets: [MIX(o)] });
const share = (id: string, numerator: string, o: J) => GB({ assetId: id, ownershipNumerator: numerator, ownershipDenominator: "100", ...o });
const CO = {
  ...CARRYOVER_DEFAULTS, giftRegistryDate: "2021-06-01", donorAcquisitionDate: "2005-01-01", donorAcquisitionPrice: "300000000", giftTaxAmount: "60000000", donorCapitalExpenditure: "40000000",
  giftDateValuation: "600000000", donorRelation: "spouse", donorSameHousehold: "no", giftDebtAssumed: true, giftAssumedDebt: "100000000",
};
const CO_LAND = { ...makeDefaultAsset(1), assetKind: "land", landNature: "standalone", acquisitionArea: "100", transferArea: "100", acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", actualSalePrice: "1000000000", addressJibun: "테스트 3", carryover: CO };
const CO_GB = GB({
  acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", useEstimatedAcquisition: true, landAcqMode: "estimated", buildingAcqMode: "estimated", fixedAcquisitionPrice: "",
  carryover: { ...CO, donorRelation: "lineal", donorAcquisitionPrice: "150000000", giftDateValuation: "400000000", donorCapitalExpenditure: "", giftTaxAmount: "", giftTaxCalculated: "30000000", giftTaxBase: "1000000000" },
});

const CASES: [string, J, number][] = [
  ["일반건물", plain(GB()), 2],
  ["일반건물 · 자본적지출·양도비", plain(GB({ capitalExpenditure: "30000000", transferExpense: "10000000" })), 2],
  ["일반건물 · 토지를 먼저 취득", plain(GB({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-02-01" })), 2],
  ["일반건물 · 배율 초과 토지", plain(GB({ gbBuildingFootprintArea: "10", gbLandArea: "400" })), 3],
  ["일반건물 · 부담부증여", plain(GB(GB_BG)), 2],
  ["일반건물 · 지분 60/40 따로 취득", { ...plain(share("s1", "60", { fixedAcquisitionPrice: "360000000" }), share("s2", "40", { acquisitionDate: "2018-05-01", fixedAcquisitionPrice: "300000000" })), contractTotalPrice: "1000000000" }, 4],
  ["일반건물 · 이월과세 채무 인수분", withinFiveYears(CO_GB), 3],
  ["토지 · 이월과세 채무 인수분", withinFiveYears(CO_LAND), 2],
  ["겸용 · 2주택", mix(), 4],
  ["겸용 · 자본적지출·양도비", mix({ capitalExpenditure: "30000000", transferExpense: "10000000" }), 4],
  ["겸용 · 환산취득가액", mix({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "" }), 4],
  ["겸용 · 배율 초과 토지", mix({ mixedUseTotalLandArea: "1200", mixedResidentialLandAreaOverride: "", mixedCommercialLandAreaOverride: "" }), 5],
  ["겸용 · 지분 60%", mix({ ownershipNumerator: "60", ownershipDenominator: "100" }), 4],
  ["겸용 · 부담부증여", mkForm({ assets: [MIX_BG({ bgDoneeSameHousehold: "no" })] }), 4],
];

async function calc(form: J): Promise<J> {
  const body = { taxYear: 2026, annualBasicDeductionUsed: 0, properties: [{ propertyId: "p1", propertyLabel: "양도 1번", ...buildMultiItemPayload(form, false) }] };
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer/multi", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
/** 행 id → 건별 신고서 칸과 합산 신고서 열. 합산이 비우는 칸(일반건물 파트 세액 · 자산별 지방세)은 대조하지 않는다. */
function cells(result: J, form: J) {
  const property = { propertyId: "p1", propertyLabel: "양도 1번", form } as J;
  const aggregateRows = buildRows(result, "aggregate", form, undefined, undefined, undefined, undefined, buildAggregateMeta(result, [property]));
  return (result.properties as J[]).map((p) => {
    const props = perPropertyFilingProps(p, property, result);
    const rows = buildRows(props.result, deriveColumns(props.result).mode, props.formData, props.asset, props.transferPriceOverride, props.acquisitionDateLabel, props.acquisitionDateOverride);
    const own = rows.flatMap((r) => {
      const column = aggregateRows.find((a) => a.label === r.label)?.values[p.propertyId];
      return column === null || column === undefined || column === "-" ? [] : [[r.label.trim(), r.values.total ?? 0, column] as const];
    });
    return { id: p.propertyId as string, own };
  });
}

describe("조각의 건별 신고서 = 합산 신고서의 같은 열", () => {
  it.each(CASES)("%s", async (_n, form, count) => {
    const result = await calc(form);
    const pieces = cells(result, form);
    expect(pieces).toHaveLength(count);
    for (const { id, own } of pieces) {
      expect(own.map(([label]) => label)).toEqual(expect.arrayContaining(["양도일자", "취득일자", "보유기간", "양도가액", "취득가액", "필요경비", "전체 양도차익"]));
      expect(own.map(([label, value]) => [label, value]), id).toEqual(own.map(([label, , column]) => [label, column]));
    }
  });
  it("겸용 20억 — 주택 부수토지는 양도 721,311,474 · 취득 177,419,354", async () => {
    const form = mix();
    const land = cells(await calc(form), form).find((c) => c.id.startsWith("mu-house-land"))!.own;
    const of = (label: string) => land.find(([l]) => l === label)?.[1];
    expect([of("양도가액"), of("취득가액"), of("전체 양도차익")]).toEqual([721_311_474, 177_419_354, 543_892_120]);
  });
});
