// @vitest-environment jsdom
/**
 * anchor(배선): 장기거주 1세대1주택 기본공제 요건 답이 화면 → ④ → ⑫ → ⑭ → 엔진까지 닿는다 (PR-6 · 「소득세법」 §103① 단서)
 *
 * 20억/10억 · 보유 12년 · 거주 10년 → 양도소득금액 8천만. 확인하면 25,000,000 공제 → 7,440,000, 아니면 12,840,000.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { detectBasicDeductionOverlap, longResidenceExcessOf } from "@/lib/calc/cross-104-5-history";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { longResidenceScope } from "@/lib/calc/long-residence-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";
import { withIdentityStdInBody } from "../tax-engine/_helpers/mixed-use-identity-std";

afterEach(cleanup);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const OK = { relatedBuyer: "no", nonResident: "no" };
async function send(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<{ status: number; json: J }> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const { status, json } = await send(handler, body);
  expect(status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const HOUSE = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "1000000000", actualSalePrice: "2000000000",
  addressJibun: "제주시 1-1", regionCode: "5011010100", residenceInputMode: "direct", residencePeriodMonthsAsset: "120", longResidenceFacts: OK,
};
function form(asset: Record<string, unknown> = {}, over: Record<string, unknown> = {}, more: Record<string, unknown>[] = []): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2027-06-01", contractTotalPrice: "2000000000", isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...over,
    assets: [{ ...HOUSE, ...asset }, ...more].map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
const facts = (f: TransferFormData) => (buildTransferTaxRequestBody(f) as J).longResidenceFacts;
const single = async (f: TransferFormData) => (await post(SINGLE, buildTransferTaxRequestBody(f))).result;

describe("④ 전송 범위 = ⑤ 노출 범위", () => {
  it("거주 10년 · 30억 이하 · 실제 1주택 · 과세 주택에서만 싣는다", () => {
    expect(facts(form())).toEqual(OK);
    expect(facts(form({}, { transferDate: "2026-12-31" }))).toBeUndefined();
    expect(facts(form({ residencePeriodMonthsAsset: "119" }))).toBeUndefined();
    expect(facts(form({}, { contractTotalPrice: "3000000001" }))).toBeUndefined();
    expect(facts(form({}, { contractTotalPrice: "1200000000" }))).toBeUndefined();
    expect(facts(form({}, { householdHousingCount: "2", householdNoOtherHousesConfirmed: false }))).toBeUndefined();
    expect(facts(form({}, { isUnregistered: true }))).toBeUndefined();
    expect(facts(form({ longResidenceFacts: undefined }))).toBeUndefined();
  });
  it("「양도 상대방」에서 고른 값이 있으면 그 값이 답이다", () => {
    const rp = (rpSaleCounterparty: string) => facts(form({ rpSaleCounterparty, rpSaleMarketValue: "2000000000", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" } })).relatedBuyer;
    expect([rp("related_person"), rp("unrelated")]).toEqual(["yes", "no"]);
  });
});

describe("화면 → 엔진", () => {
  it("단건 — 7,440,000 · 총 8,184,000, 모르면 12,840,000 + 고지", async () => {
    const [on, off] = [await single(form()), await single(form({ longResidenceFacts: undefined }))];
    expect([on.basicDeduction, on.calculatedTax, on.totalTax]).toEqual([25_000_000, 7_440_000, 8_184_000]);
    expect(off.calculatedTax).toBe(12_840_000);
    expect(off.lawChangeNotices.find((n: J) => n.id === "basic_deduction").text).toContain("특수관계인인지 확인하지 못했습니다");
  });
  it("배우자와 1/2씩 — 전체 20억 · 내 몫 소득 4천만 → 990,000, 배우자가 아니면 4,365,000", async () => {
    const half = (coOwnerSpouse: string) =>
      single(form({ ownershipNumerator: "1", ownershipDenominator: "2", fixedAcquisitionPrice: "1000000000", longResidenceFacts: { ...OK, coOwnerSpouse } }));
    expect((await half("yes")).calculatedTax).toBe(990_000);
    expect((await half("no")).calculatedTax).toBe(4_365_000);
  });
  it("지분을 나눠 취득해 전부 양도 — 첫 카드의 답이 물건 전체에 닿고 초과분 합계는 2,250만이다", async () => {
    const share = { ownershipNumerator: "1", ownershipDenominator: "2" };
    const f = form(share, { assetSplitMode: "fractional", bundledSaleMode: "apportioned" }, [{ ...HOUSE, ...share, longResidenceFacts: undefined }]);
    const r = (await post(SINGLE, buildTransferTaxRequestBody(f))).aggregated;
    expect([r.basicDeduction, r.longResidenceBasicDeduction, r.calculatedTax]).toEqual([25_000_000, 22_500_000, 7_440_000]);
    // 카드마다 소득이 1,500만이면 두 카드에서 나눠 빠진다 — 둘째 카드에도 첫 카드의 답이 닿아야 한다.
    const small = { ...share, fixedAcquisitionPrice: "1625000000" };
    const g = form(small, { assetSplitMode: "fractional", bundledSaleMode: "apportioned" }, [{ ...HOUSE, ...small, longResidenceFacts: undefined }]);
    const s = (await post(SINGLE, buildTransferTaxRequestBody(g))).aggregated;
    expect([s.totalIncomeAfterOffset, s.basicDeduction, s.properties.map((p: J) => p.longResidenceBasicDeduction)]).toEqual([30_000_000, 25_000_000, [12_500_000, 10_000_000]]);
  });
  it("다건 — 자산별 답, 기사용 상한은 2027년부터 2,500만원", async () => {
    const body = (f: TransferFormData, o: object = {}) => ({ taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }], ...o });
    expect((await post(MULTI, body(form()))).calculatedTax).toBe(7_440_000);
    expect((await post(MULTI, body(form({ longResidenceFacts: undefined })))).calculatedTax).toBe(12_840_000);
    expect((await post(MULTI, body(form(), { annualBasicDeductionUsed: 25_000_000 }))).basicDeduction).toBe(0);
    expect((await send(MULTI, body(form(), { annualBasicDeductionUsed: 25_000_001 }))).status).toBe(400);
  });
  it("단건 기사용 상한 — 2026년 250만원, 2027년 2,500만원", async () => {
    const status = async (transferDate: string, used: string) => (await send(SINGLE, buildTransferTaxRequestBody(form({}, { transferDate, annualBasicDeductionUsed: used })))).status;
    expect([await status("2026-12-31", "2500001"), await status("2027-06-01", "25000000"), await status("2027-06-01", "25000001")]).toEqual([400, 200, 400]);
  });
});

describe("겸용 (계획서 B-10)", () => {
  const mixed = (over: object = {}) => withIdentityStdInBody({
    transferPrice: 2_500_000_000, transferDate: "2027-06-01", acquisitionPrice: 1_000_000_000, acquisitionDate: "2015-06-01", expenses: 0,
    useEstimatedAcquisition: false, householdHousingCount: 1, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
    isNonBusinessLand: false, isOneHousehold: true, reductions: [], annualBasicDeductionUsed: 0, residencePeriodMonths: 120, propertyType: "mixed-use-house",
    mixedUse: {
      isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
      landAcquisitionDate: "2015-06-01", buildingAcquisitionDate: "2015-06-01",
      transferStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
      acquisitionStandardPrice: { housingPrice: 150_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 1_000_000 },
      residencePeriodYears: 10, zoneType: "general_residential", isOneHouseExempt: true,
    },
    ...over,
  } as never);
  const run = async (over: object = {}) => (await post(SINGLE, mixed(over))).result;
  it("초과분은 주택분에서만 빠진다 — 산출 120,155,680", async () => {
    const [on, off] = [await run({ longResidenceFacts: OK }), await run()];
    expect([off.total.basicDeduction, off.total.transferTax]).toEqual([2_500_000, 129_155_680]);
    expect([on.total.basicDeduction, on.total.taxBase, on.total.transferTax]).toEqual([25_000_000, 365_239_201, 120_155_680]);
    expect(on.total.aggregateIncome).toBe(off.total.aggregateIncome);
    expect(off.lawChangeNotices.some((n: J) => n.id === "basic_deduction")).toBe(true);
  });
  it("전체만 30억을 넘으면 250만원 + 고지, 실제 1주택이 아니면 적용하지 않는다", async () => {
    const over = await run({ longResidenceFacts: OK, transferPrice: 3_000_000_001 });
    expect(over.total.basicDeduction).toBe(2_500_000);
    expect(over.longResidenceDeduction.reasons).toEqual(["whole_price"]);
    expect((await run({ longResidenceFacts: OK, householdHousingCount: 2 })).total.basicDeduction).toBe(2_500_000);
  });
});

describe("함께 양도", () => {
  const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "300000000", addressJibun: "제주시 9-9", regionCode: "5011010100" };
  const MIXED = {
    ...HOUSE, isMixedUseHouse: true, acquisitionDate: "2015-06-01", residentialFloorArea: "60", nonResidentialFloorArea: "40", buildingFootprintArea: "50", mixedUseTotalLandArea: "100",
    mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "300000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "150000000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqLandPricePerSqm: "1000000",
  };
  const bundled = async (house: Record<string, unknown>, price: string) => {
    const total = String(Number(price) + 300_000_000);
    const body = buildTransferTaxRequestBody(withIdentityHousingBuildingStdOnForm(form({ ...house, actualSalePrice: price }, { contractTotalPrice: total, assetSplitMode: "companion" }, [LAND])));
    return (await post(SINGLE, body)).aggregated;
  };
  const byId = (r: J) => r.properties.map((p: J) => [p.propertyId, p.longResidenceBasicDeduction ?? 0]);
  it("주택 + 토지 — 초과분은 주택에서만 빠진다", async () => {
    const [on, off] = [await bundled(HOUSE, "2000000000"), await bundled({ ...HOUSE, longResidenceFacts: undefined }, "2000000000")];
    expect(on.basicDeduction).toBe(25_000_000);
    expect(byId(on).map((x: J) => x[1])).toEqual([22_500_000, 0]);
    expect(off.basicDeduction).toBe(2_500_000);
  });
  it("「안분」이면 주택 가액을 모르므로 묻고, 딸린 토지 카드는 주택과 합쳐 12억 · 30억을 본다", () => {
    const apportioned = form({}, { contractTotalPrice: "2300000000", assetSplitMode: "companion", bundledSaleMode: "apportioned" }, [LAND]);
    expect(longResidenceScope(apportioned)?.assetIndex).toBe(0);
    const unit = (house: string, land: string) =>
      longResidenceScope(form({ actualSalePrice: house }, { contractTotalPrice: String(Number(house) + Number(land)), assetSplitMode: "companion" }, [{ ...LAND, landNature: "appurtenant", actualSalePrice: land }]));
    expect(unit("1100000000", "900000000")).toBeDefined();
    expect(unit("600000000", "600000000")).toBeUndefined();
    expect(unit("2000000000", "1000000001")).toBeUndefined();
  });
  it("재개발 신축주택 — 나눠 입력한 거주기간으로 묻는다", () => {
    const apt = (prior: string, next: string, single: string) =>
      longResidenceScope(form({ assetKind: "redevelopment_apt", redevPriorHouseResidenceMonths: prior, redevNewHouseResidenceMonths: next, residencePeriodMonthsAsset: single }));
    expect(apt("70", "60", "0")).toBeDefined();
    expect(apt("40", "20", "130")).toBeUndefined();
  });
  it("겸용 단건 = 겸용 + 차익 없는 토지 — 주택 건물이 차손이어도 초과분이 같다", async () => {
    for (const [acq, floor] of [["2300000000", "80"], ["1000000000", "60"], ["2450000000", "80"]]) {
      const house = { ...MIXED, fixedAcquisitionPrice: acq, residentialFloorArea: floor };
      const price = "2900000000";
      const one = (await post(SINGLE, buildTransferTaxRequestBody(withIdentityHousingBuildingStdOnForm(form(house, { contractTotalPrice: price }))))).result.total;
      const f = form({ ...house, actualSalePrice: price }, { contractTotalPrice: "2950000000", assetSplitMode: "companion" }, [{ ...LAND, fixedAcquisitionPrice: "50000000", actualSalePrice: "50000000" }]);
      const two = (await post(SINGLE, buildTransferTaxRequestBody(withIdentityHousingBuildingStdOnForm(f)))).aggregated;
      expect([two.longResidenceBasicDeduction ?? 0, two.taxBase], `${acq}/${floor}`).toEqual([one.longResidenceBasicDeduction ?? 0, one.taxBase]);
    }
  });
  it("겸용 + 토지 — 주택분 카드에서만 빠지고, 상가를 포함한 전체가 30억을 넘으면 적용하지 않는다", async () => {
    const on = await bundled(MIXED, "2500000000");
    const [housing, rest] = [byId(on).filter((x: J) => String(x[0]).startsWith("mu-house")), byId(on).filter((x: J) => !String(x[0]).startsWith("mu-house"))];
    expect(housing.reduce((s: number, x: J) => s + x[1], 0)).toBe(22_500_000);
    expect(rest.every((x: J) => x[1] === 0)).toBe(true);
    const over = await bundled(MIXED, "3000000001");
    expect(over.longResidenceBasicDeduction).toBeUndefined();
    expect(over.lawChangeNotices.find((n: J) => n.id === "basic_deduction").text).toContain("30억원을 넘습니다");
  });
});

describe("§104⑤ 크로스 — 초과분은 기타자산과 나눠 쓰는 250만원이 아니다", () => {
  it("부동산 2,500만(초과분 2,250만) + 기타자산 0은 중복이 아니다", () => {
    const re = { basicDeduction: 25_000_000, longResidenceDeduction: { applied: true, reasons: [], amount: 22_500_000 } };
    const general = re.basicDeduction - longResidenceExcessOf(re);
    expect(detectBasicDeductionOverlap({ realEstateBasicDeduction: general, otherAssetBasicDeduction: 0 }).exceeded).toBe(false);
    expect(detectBasicDeductionOverlap({ realEstateBasicDeduction: general, otherAssetBasicDeduction: 2_500_000 }).excess).toBe(2_500_000);
    expect(longResidenceExcessOf({ basicDeduction: 2_500_000 })).toBe(0);
  });
});

describe("Step4 질문", () => {
  const box = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`[data-testid="long-residence-${id}"]`);
  it("답을 첫 주택 카드에 저장하고, 공유 질문은 지분 양도에만 뜬다", () => {
    const onChange = vi.fn();
    const { container } = render(<Step4 form={form({ longResidenceFacts: undefined })} onChange={onChange} />);
    fireEvent.click(within(box(container, "relatedBuyer")!).getByLabelText("아니오"));
    expect(onChange.mock.calls.at(-1)![0].assets[0].longResidenceFacts).toEqual({ relatedBuyer: "no" });
    expect(box(container, "coOwnerSpouse")).toBeNull();
    cleanup();
    expect(box(render(<Step4 form={form({ ownershipNumerator: "1", ownershipDenominator: "2" })} onChange={onChange} />).container, "coOwnerSpouse")).not.toBeNull();
    cleanup();
    expect(box(render(<Step4 form={form({}, { transferDate: "2026-12-31" })} onChange={onChange} />).container, "relatedBuyer")).toBeNull();
  });
});
