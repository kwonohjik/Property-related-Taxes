/**
 * anchor — 일반건물 토지분·건물분 상속·증여 취득세 등 부대비용(소득세법 시행령 §163①1호 → §89①3호 · 3차 C-1 · Q-1 a).
 * 계획서 `docs/00-pm/inheritance-incidental-remaining-closed.plan.md` §6 IC3-*.
 *
 * ④ `gbSec1639Acquisition`이 §163⑨ 단서 max **뒤** 파트 슬롯(C1 평가액 · 파트 취득가액)에 더한다 → 실가 C1 · 파트 입력 · 환산 경로의 실가 파트 ·
 * 의제취득일 전 ①② 채택이 같은 값을 쓴다. ③(환산)이 이긴 파트는 슬롯을 읽지 않아 0. 카드 echo `inheritanceIncidentalCost`가 상세명세서·신고서 각주가 된다.
 * 세액은 실측값(2026-12-23 · 세율 mock) — 부대비용 토지 6,000,000 · 건물 4,000,000.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { allIssues, captureBody, newForm } from "../calc/_one-house-pr3a-calc-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { applyShareScale } from "@/lib/calc/transfer-tax-api-gb-shares";
import {
  gbInheritanceIncidentalPartState,
  inheritanceIncidentalCostClosedReason,
} from "@/lib/calc/inheritance-incidental-cost";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const BASE: Partial<AssetForm> = {
  assetKind: "general_building", addressJibun: "서울 강남구 역삼동 1",
  gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "150000000", gbLandArea: "205", gbBuildingArea: "300", gbBuildingFootprintArea: "135",
  gbZoneType: "general_residential", gbTransferLandPricePerSqm: "5514000", gbTransferBuildingValue: "259072400", actualSalePrice: "1600000000",
  acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", hasSeperateLandAcquisitionDate: false,
  acquisitionDate: "2010-05-01", useEstimatedAcquisition: false,
};
const gbAsset = (id: number, ...over: Partial<AssetForm>[]) => Object.assign({ ...makeDefaultAsset(id) }, BASE, ...over) as AssetForm;
const landAsset = (id: number) =>
  ({
    ...makeDefaultAsset(id), addressJibun: "서울 강남구 테스트동 2-2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2012-01-01",
    acquisitionArea: "100", transferArea: "100", landNature: "standalone", standardPriceAtAcq: "100000000", standardPriceAtTransfer: "200000000",
    actualSalePrice: "400000000", fixedAcquisitionPrice: "100000000",
  }) as unknown as AssetForm;
const ROLES = ["단건", "주 자산", "컴패니언"] as const;
type Role = (typeof ROLES)[number];
function formOf(role: Role, over: Partial<AssetForm>): TransferFormData {
  const f = newForm() as unknown as Record<string, unknown>;
  if (role === "단건") Object.assign(f, { transferDate: "2026-02-16", filingDate: "2026-05-31", contractTotalPrice: "1600000000", assets: [gbAsset(1, over)] });
  else {
    const gb = gbAsset(role === "컴패니언" ? 2 : 1, over);
    const other = landAsset(role === "컴패니언" ? 1 : 2);
    Object.assign(f, {
      transferDate: "2026-02-16", filingDate: "2026-05-31", assets: role === "컴패니언" ? [other, gb] : [gb, other],
      assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "2000000000",
    });
  }
  return f as unknown as TransferFormData;
}
async function run(f: TransferFormData) {
  const body = (await captureBody(f)) as J;
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
  const j = (await res.json()) as J;
  expect(res.status, JSON.stringify(j).slice(0, 300)).toBe(200);
  const aggregated = j.data.aggregated as AggregateTransferResult;
  const gb = aggregated.properties.filter((p) => !p.propertyId.startsWith("primary") || p.propertyId.includes("#"))
    .filter((p) => /^(land|building)/.test(p.propertyId));
  const cards = Object.fromEntries(gb.map((p) => [p.propertyId.split("#")[0], [p.acquisitionPrice, p.inheritanceIncidentalCost]]));
  return { issues: allIssues(f).length, tax: aggregated.calculatedTax, cards, aggregated, data: j.data };
}

const INH = (d: string): Partial<AssetForm> => ({
  acquisitionCause: "inheritance", gbBuildingAcquisitionCause: "inheritance", landAcquisitionDate: d, acquisitionDate: d, decedentAcquisitionDate: "1960-01-01",
  publishedValueAtInheritance: "300000000", gbBuildingInheritedValue: "100000000", hasSeperateLandAcquisitionDate: false,
} as Partial<AssetForm>);
const GIFT = (d: string): Partial<AssetForm> => ({
  acquisitionCause: "gift", gbBuildingAcquisitionCause: "gift", landAcquisitionDate: d, acquisitionDate: d, hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual",
  landAcquisitionPrice: "400000000", buildingAcquisitionPrice: "200000000",
} as Partial<AssetForm>);
const LAND_INH_BLD_EST: Partial<AssetForm> = {
  acquisitionCause: "inheritance", gbBuildingAcquisitionCause: "purchase", landAcquisitionDate: "2005-05-01", acquisitionDate: "2010-05-01",
  decedentAcquisitionDate: "1990-01-01", publishedValueAtInheritance: "300000000", hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "estimated",
} as Partial<AssetForm>;
const INC = { gbLandInheritanceIncidentalCost: "6000000", gbBuildingInheritanceIncidentalCost: "4000000" } as Partial<AssetForm>;

describe("IC3-1·3 C1 상속 · 증여 — 파트 취득가액에 그 파트 부대비용 (단건 · 함께 양도 주 자산 · 컴패니언)", () => {
  it.each([
    ["C1 상속 2005", INH("2005-05-01"), { 단건: [315_810_000, 312_870_000], "주 자산": [408_135_000, 404_985_000], 컴패니언: [408_135_000, 404_985_000] }, { land: [306_000_000, 6_000_000], building: [104_000_000, 4_000_000] }],
    ["증여 2005 (분리 입력)", GIFT("2005-05-01"), { 단건: [257_010_000, 254_070_000], "주 자산": [347_730_000, 344_790_000], 컴패니언: [347_730_000, 344_790_000] }, { land: [406_000_000, 6_000_000], building: [204_000_000, 4_000_000] }],
  ] as [string, Partial<AssetForm>, Record<Role, [number, number]>, Record<string, [number, number]>][])("%s", async (_n, c, tax, cards) => {
    for (const role of ROLES) {
      const before = await run(formOf(role, c));
      const after = await run(formOf(role, { ...c, ...INC }));
      expect([role, after.issues, before.tax, after.tax]).toEqual([role, 0, ...tax[role]]);
      expect(after.cards).toMatchObject(cards);
    }
  }, 60_000);
});

describe("IC3-2 단서 max 뒤 가산 · IC3-4·5 의제취득일 전 ③ 채택 파트는 0", () => {
  it("1988 상속 — 건물 max(평가액 1억, 영 §164⑤ 1.5억) 뒤 +4,000,000 = 154,000,000", async () => {
    const r = await run(formOf("단건", { ...INH("1988-05-01"), ...INC }));
    expect(r.cards).toMatchObject({ land: [306_000_000, 6_000_000], building: [154_000_000, 4_000_000] });
    expect(r.tax).toBe(298_170_000); // 부대비용 없으면 301,110,000
  });
  it("1980 상속 — 토지 ①② 채택(+6,000,000) · 건물 ③ 환산 채택(부대비용 0 · 각주 없음)", async () => {
    const before = await run(formOf("단건", INH("1980-05-01")));
    const r = await run(formOf("단건", { ...INH("1980-05-01"), ...INC }));
    expect(before.cards).toMatchObject({ land: [300_000_000, undefined], building: [172_731_161, undefined] });
    expect(r.cards).toMatchObject({ land: [306_000_000, 6_000_000], building: [172_731_161, undefined] });
    expect([before.tax, r.tax]).toEqual([293_104_038, 291_340_038]);
  });
  it("1980 상속 — 건물 평가액이 ③보다 크면(①② 채택) 건물도 +4,000,000 (리뷰 게이트 anchor 보강)", async () => {
    const c = { ...INH("1980-05-01"), gbBuildingInheritedValue: "300000000" } as Partial<AssetForm>;
    const r = await run(formOf("단건", { ...c, ...INC }));
    expect(r.cards).toMatchObject({ land: [306_000_000, 6_000_000], building: [304_000_000, 4_000_000] });
  });
});

describe("IC3-11 환산 경로의 실가 파트(토지 상속 + 건물 매매 환산) — 카드 echo", () => {
  it("토지 +6,000,000 · 건물(환산) 불변 · 건물 칸은 열리지 않는다", async () => {
    const r = await run(formOf("단건", { ...LAND_INH_BLD_EST, ...INC }));
    expect(r.cards).toMatchObject({ land: [306_000_000, 6_000_000], building: [172_731_161, undefined] });
    expect(r.tax).toBe(291_340_038); // 부대비용 없으면 293,104,038
  });
});

describe("IC3-12 표시 — 상세명세서 · 합산 신고서 각주(같은 leaf)", () => {
  it("C1 상속: 토지·건물 취득가액 산식 끝과 신고서 취득가액 행 각주", async () => {
    const f = formOf("단건", { ...INH("2005-05-01"), ...INC });
    const { aggregated } = await run(f);
    const meta = { properties: aggregated.properties, aggregated } as unknown as AggregateMeta;
    const adapted = aggregateToFilingResult(aggregated);
    const items = buildStatementItems(adapted, f, f.assets[0], meta, undefined);
    const acq = items.get("acquisitionPrice")!;
    expect(acq.perAsset?.[0].formula).toContain("※ 토지분 취득가액에 취득세 등 부대비용 6,000,000 포함 (소득세법 시행령 §89 ① 3호)");
    expect(acq.perAsset?.[1].formula).toContain("※ 건물분 취득가액에 취득세 등 부대비용 4,000,000 포함");
    const row = buildAggregateRows(adapted, meta, f).find((x) => x.label === "취득가액") as J;
    expect(JSON.stringify(row.notes)).toContain("건물분 취득가액에 취득세 등 부대비용 4,000,000 포함");
  });
});

describe("IC3-13 사이드바 · 지분 축소 · 술어", () => {
  it("계산 전 사이드바 — 증여 파트 칸 합 600,000,000 + 부대비용 10,000,000 (계산 후 엔진 값 610,000,000과 같다)", async () => {
    const f = formOf("단건", { ...GIFT("2005-05-01"), ...INC });
    const { data } = await run(f);
    const pre = computeTransferPerAssetSummary(f, null) as J;
    const post = computeTransferPerAssetSummary(f, data) as J;
    expect([pre.rows[0].acqPrice, post.rows[0].acqPrice]).toEqual([610_000_000, 610_000_000]);
  });
  it("지분 — 각주 echo도 파트 슬롯과 같은 100% 기준이라 같이 줄인다", () => {
    const out = applyShareScale({ landAcquisitionPrice: 306_000_000, landInheritanceIncidentalCost: 6_000_000, buildingInheritanceIncidentalCost: 4_000_000 }, 0.5);
    expect(out).toMatchObject({ landAcquisitionPrice: 153_000_000, landInheritanceIncidentalCost: 3_000_000, buildingInheritanceIncidentalCost: 2_000_000 });
  });
  it("파트 상태 — 상속 open · 분리 입력 증여 open · 분리 OFF 증여 안내 · 매매 없음 · 부담부증여 없음(자산 사유 burdened_gift)", () => {
    const a = (o: Partial<AssetForm>) => gbAsset(1, o);
    expect(gbInheritanceIncidentalPartState(a(INH("2005-05-01")), "building")).toBe("open");
    expect(gbInheritanceIncidentalPartState(a(GIFT("2005-05-01")), "land")).toBe("open");
    expect(gbInheritanceIncidentalPartState(a({ ...GIFT("2005-05-01"), hasSeperateLandAcquisitionDate: false }), "land")).toBe("bundled_gift");
    expect(gbInheritanceIncidentalPartState(a(LAND_INH_BLD_EST), "building")).toBeNull();
    const bg = a({ ...INH("2005-05-01"), transferType: "burdened_gift" } as Partial<AssetForm>);
    expect([gbInheritanceIncidentalPartState(bg, "land"), inheritanceIncidentalCostClosedReason(bg)]).toEqual([null, "burdened_gift"]);
    expect(inheritanceIncidentalCostClosedReason(a(INH("2005-05-01")))).toBe("part_cards");
    // 레거시 부담부증여 원인값(acquisitionCause) — ④ isBurdenedGiftGb와 같은 축으로 닫는다(리뷰 L-2)
    expect(gbInheritanceIncidentalPartState(a({ ...INH("2005-05-01"), acquisitionCause: "burdened_gift" } as Partial<AssetForm>), "building")).toBeNull();
  });
});
