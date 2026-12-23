/**
 * anchor — 겸용주택 주택분·상가분 상속·증여 취득세 등 부대비용(소득세법 시행령 §163①1호 → §89①3호 · 3차 C-2 · Q-2 b).
 * 계획서 `docs/00-pm/inheritance-incidental-remaining-closed.plan.md` §6 IC3-6·7·10.
 *
 * 엔진이 주택분·상가분 §163⑨ 취득가액(평가액 · 미공시 주택은 영 §164⑦ 가액과 큰 금액) **뒤**에 더한다 — 토지·건물 재분할은 평가액과 같은 비율.
 * §163⑨ 자산 합계 비교는 부대비용을 뺀 합계로 ①②와 ③을 겨룬다(V-4). 시료는 `transfer.route.mixed-use-sec163-9-compare.routes.anchor.test.ts`와 같다.
 * 세액은 실측값(2026-12-23 · 세율 mock) — 부대비용 주택분 50,000,000 · 상가분 30,000,000.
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
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData, type AssetForm, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRatesWithHouseEngine() as never);
});

const T = 3_000_000_000;
const MIX = {
  assetKind: "housing",
  isMixedUseHouse: true,
  mixedCommercialBaseArea: "99999",
  addressJibun: "서울 강남구 역삼동 1",
  acquisitionCause: "inheritance",
  acquisitionDate: "1980-03-01",
  inheritanceStartDate: "1980-03-01",
  decedentAcquisitionDate: "1970-01-01",
  residentialFloorArea: "100",
  nonResidentialFloorArea: "100",
  buildingFootprintArea: "100",
  mixedUseTotalLandArea: "200",
  mixedZoneType: "general_residential",
  mixedTransferHousingPrice: "1600000000",
  mixedTransferHousingBuildingStdPrice: "800000000",
  mixedTransferLandPricePerSqm: "12000000",
  mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "400000000",
  mixedAcqHousingBuildingStdPrice: "380000000",
  mixedAcqCommercialBuildingPrice: "80000000",
  mixedAcqLandPricePerSqm: "1200000",
  actualSalePrice: String(T),
} as Partial<AssetForm>;
const PHD = {
  usePreHousingDisclosure: true,
  useEstimatedAcquisition: true,
  phdFirstDisclosureDate: "2005-04-30",
  phdFirstDisclosureHousingPrice: "600000000",
  phdLandPricePerSqmAtAcq: "1200000",
  phdBuildingStdPriceAtAcq: "300000000",
  phdLandPricePerSqmAtFirst: "4000000",
  phdBuildingStdPriceAtFirst: "350000000",
  phdLandPricePerSqmAtTransfer: "12000000",
  phdBuildingStdPriceAtTransfer: "800000000",
  phdTransferHousingPrice: "1600000000",
  mixedAcqHousingPrice: "",
  mixedAcqHousingBuildingStdPrice: "",
} as Partial<AssetForm>;
const inh = (h: string, c: string) => ({ mixedHousingInheritedValueOverride: h, mixedCommercialInheritedValueOverride: c }) as Partial<AssetForm>;

const asset = (...over: Partial<AssetForm>[]) => Object.assign({ ...makeDefaultAsset(1) }, MIX, ...over) as AssetForm;
function form(a: AssetForm): TransferFormData {
  const f = createDefaultTransferFormData();
  f.transferDate = "2024-08-20";
  f.filingDate = "2024-10-31";
  f.contractTotalPrice = String(T);
  f.householdHousingCount = "2";
  f.isOneHousehold = false;
  f.assets = [a];
  return f;
}
async function run(f: TransferFormData) {
  let body: Record<string, unknown> = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({}) } as unknown as Response;
  }));
  await callTransferTaxAPI(f);
  vi.unstubAllGlobals();
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  const json = await res.json();
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => i.message);
  return { status: res.status, json, body, issues };
}
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { withMixedIncidentalNote } from "@/components/calc/results/mixed-use/mixed-use-incidental-text";
import { incidentalLabel } from "@/components/calc/results/mixed-use/mixed-use-incidental-text";
import { resolveHousingInheritedAcqDirect } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import type { AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { inheritanceIncidentalCostClosedReason, mixedInheritanceIncidentalShown } from "@/lib/calc/inheritance-incidental-cost";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const tot = (h: number, c: number) => ({ housing: h, commercial: c, total: h + c });
const INC = { mixedHousingInheritanceIncidentalCost: "50000000", mixedCommercialInheritanceIncidentalCost: "30000000" } as Partial<AssetForm>;
const Y2010 = { acquisitionDate: "2010-03-01", inheritanceStartDate: "2010-03-01" } as Partial<AssetForm>;
const GIFT2010 = { acquisitionDate: "2010-03-01", acquisitionCause: "gift", inheritanceStartDate: "", decedentAcquisitionDate: "", donorAcquisitionDate: "1970-01-01", mixedHousingGiftValueOverride: "450000000", mixedCommercialGiftValueOverride: "100000000" } as Partial<AssetForm>;
const parts = (r: J) => {
  const res = r.json.data.result;
  return [res.housingPart.estimatedAcquisitionPrice, res.housingPart.inheritedAcquisitionDetail?.incidentalCost, res.commercialPart.estimatedAcquisitionPrice, res.commercialPart.inheritedAcquisitionDetail?.incidentalCost, res.total.determinedTax];
};

describe("IC3-6 의제취득일 이후 상속·증여 — 평가액 뒤 가산", () => {
  it.each([
    ["상속 · 신고가액", [Y2010, inh("450000000", "100000000")], [450_000_000, undefined, 100_000_000, undefined, 726_735_000], [500_000_000, 50_000_000, 130_000_000, 30_000_000, 700_815_000]],
    ["상속 · 보충적 평가(신고가액 없음)", [Y2010], [400_000_000, undefined, 200_000_000, undefined, 710_535_000], [450_000_000, 50_000_000, 230_000_000, 30_000_000, 684_615_000]],
    ["증여 · 신고가액", [GIFT2010], [450_000_000, undefined, 100_000_000, undefined, 726_735_000], [500_000_000, 50_000_000, 130_000_000, 30_000_000, 700_815_000]],
  ] as [string, Partial<AssetForm>[], unknown[], unknown[]][])("%s", async (_n, over, before, after) => {
    const r0 = await run(form(asset(...over)));
    const r1 = await run(form(asset(...over, INC)));
    expect([r0.status, r1.status]).toEqual([200, 200]);
    expect(r1.body.mixedUse).toMatchObject({ housingInheritanceIncidentalCost: 50_000_000, commercialInheritanceIncidentalCost: 30_000_000 });
    expect(parts(r0)).toEqual(before);
    expect(parts(r1)).toEqual(after);
  });
});

describe("IC3-7·10 의제취득일 전 §163⑨ 자산 합계 비교 — 부대비용은 비교에서 빼고 이긴 후보에만", () => {
  it("IC3-10 Σ① 5.5억 + 부대비용 0.8억 = 6.3억 > Σ③ 620,689,654 > Σ① — 그래도 ③ 채택 · 세액 불변 676,747,759", async () => {
    const r = await run(form(asset(inh("450000000", "100000000"), INC)));
    const res = r.json.data.result;
    expect(res.sec163_9Comparison).toMatchObject({ selected: "converted", reported: tot(450_000_000, 100_000_000) });
    expect(parts(r)).toEqual([413_793_103, undefined, 206_896_551, undefined, 676_747_759]);
  });
  it("IC3-7 PHD · Σ① 10억 채택 — 주택분 9억 + 5천만 · 상가분 1억 + 3천만 · 562,935,000 → 535,507,168 · 비교 echo는 부대비용 제외", async () => {
    const r = await run(form(asset(PHD, inh("900000000", "100000000"), INC)));
    expect(r.json.data.result.sec163_9Comparison).toMatchObject({ selected: "reported", reported: tot(900_000_000, 100_000_000) });
    expect(parts(r)).toEqual([950_000_000, 50_000_000, 130_000_000, 30_000_000, 535_507_168]);
  });
});

describe("IC3-14 표시 · 함께 양도 · 술어", () => {
  it("단건 신고서 — 주택·상가 토지 열 각주 · 계산명세 산식 각주", async () => {
    const r = await run(form(asset(Y2010, inh("450000000", "100000000"), INC)));
    const b = r.json.data.result;
    const fr = mixedUseToFilingResult(b);
    const f = form(asset(Y2010));
    const rows = buildRows(fr, deriveColumns(fr).mode, f, f.assets[0], T) as J[];
    const notes = JSON.stringify(rows.find((x) => x.label === "취득가액")?.notes ?? rows.find((x) => x.label === "취득가액"));
    expect(notes).toContain("주택분 취득가액(토지·건물 합계)에 취득세 등 부대비용 50,000,000 포함");
    expect(notes).toContain("상가분 취득가액(토지·건물 합계)에 취득세 등 부대비용 30,000,000 포함");
    expect(withMixedIncidentalNote("X", b.housingPart.inheritedAcquisitionDetail, "housing")).toContain("X ※ 주택분 취득가액(토지·건물 합계)에");
  });
  it("함께 양도(컴패니언) — 파트 카드 취득가액에 평가액 비율로 나뉘어 들어가고 토지 카드에 각주 1회", async () => {
    const land = { ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 2-2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2012-01-01",
      acquisitionArea: "100", transferArea: "100", landNature: "standalone", standardPriceAtAcq: "100000000", standardPriceAtTransfer: "200000000",
      actualSalePrice: "400000000", fixedAcquisitionPrice: "100000000" } as unknown as AssetForm;
    const comp = async (inc: Partial<AssetForm>) => {
      const m = Object.assign({ ...makeDefaultAsset(2) }, MIX, Y2010, inh("450000000", "100000000"), inc) as AssetForm;
      const f = form(m);
      f.assets = [land, m];
      Object.assign(f, { assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: String(T + 400_000_000) });
      const r = await run(f);
      expect(r.status).toBe(200);
      return { ag: r.json.data.aggregated, f };
    };
    const before = await comp({});
    const after = await comp(INC);
    const acq = (ag: J) => Object.fromEntries(ag.properties.map((p: J) => [p.propertyId.split("#")[0], p.acquisitionPrice]));
    expect([before.ag.calculatedTax, after.ag.calculatedTax]).toEqual([829_335_000, 803_415_000]);
    expect(acq(before.ag)).toMatchObject({ "mu-house-land": 108_000_000, "mu-house-bld": 342_000_000, "mu-comm-land": 60_000_000, "mu-comm-bld": 40_000_000 });
    expect(acq(after.ag)).toMatchObject({ "mu-house-land": 120_000_000, "mu-house-bld": 380_000_000, "mu-comm-land": 78_000_000, "mu-comm-bld": 52_000_000 });
    const meta = { properties: after.ag.properties, aggregated: after.ag } as unknown as AggregateMeta;
    const row = buildAggregateRows(aggregateToFilingResult(after.ag), meta, after.f).find((x) => x.label === "취득가액") as J;
    const notes = JSON.stringify(row.notes);
    expect(notes).toContain("주택분(토지·건물 합계) 취득가액에 취득세 등 부대비용 50,000,000 포함");
    expect(notes).toContain("상가분(토지·건물 합계) 취득가액에 취득세 등 부대비용 30,000,000 포함");
  });
  it("술어 — 상속·증여만 · 부담부증여는 칸 없음(자산 사유 burdened_gift) · 매매 없음", () => {
    expect(mixedInheritanceIncidentalShown(asset(Y2010))).toBe(true);
    expect(mixedInheritanceIncidentalShown(asset(GIFT2010))).toBe(true);
    expect(mixedInheritanceIncidentalShown(asset({ acquisitionCause: "purchase" } as Partial<AssetForm>))).toBe(false);
    const bg = asset(Y2010, { transferType: "burdened_gift" } as Partial<AssetForm>);
    expect([mixedInheritanceIncidentalShown(bg), inheritanceIncidentalCostClosedReason(bg)]).toEqual([false, "burdened_gift"]);
    expect(inheritanceIncidentalCostClosedReason(asset(Y2010))).toBe("part_cards");
  });
});

describe("IC3-15 리뷰 게이트 보강 — 지분 · 부담부증여 API 직접 · 행 라벨", () => {
  it("지분 1/2 — ④가 평가액과 같은 share()로 부대비용도 절반(25,000,000 · 15,000,000)", async () => {
    const r = await run(form(asset(Y2010, inh("450000000", "100000000"), INC, { ownershipNumerator: "50", ownershipDenominator: "100" } as Partial<AssetForm>)));
    expect(r.body.mixedUse).toMatchObject({ housingInheritedValue: 225_000_000, housingInheritanceIncidentalCost: 25_000_000, commercialInheritanceIncidentalCost: 15_000_000 });
  });
  it("엔진 — 부담부증여 입력이면 부대비용을 무시(값·각주 모두 없음)", () => {
    const base = { housingInheritedValue: 450_000_000, housingInheritanceIncidentalCost: 50_000_000, acquisitionStandardPrice: { housingPrice: 0 } } as unknown as MixedUseAssetInput;
    expect(resolveHousingInheritedAcqDirect(base).estimatedAcq).toBe(500_000_000);
    const bg = resolveHousingInheritedAcqDirect({ ...base, burdenedGift: {} } as unknown as MixedUseAssetInput);
    expect([bg.estimatedAcq, bg.detail.incidentalCost]).toEqual([450_000_000, undefined]);
  });
  it("결과 행 라벨 꼬리 — 「 + 취득세 등 부대비용 N」 · 없으면 빈 문자열", () => {
    expect(incidentalLabel({ incidentalCost: 50_000_000 })).toBe(" + 취득세 등 부대비용 50,000,000");
    expect(incidentalLabel(undefined)).toBe("");
  });
});
