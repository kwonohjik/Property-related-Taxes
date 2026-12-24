// @vitest-environment jsdom
/**
 * anchor(배선): 공공매입임대주택 건설용 토지 감면(조특법 §97의10) — 화면 → ④ → ⑧ → ⑫ → ⑭ → 엔진 → 결과 (PR-7)
 *
 * 토지 20억/4억 · 보유 15년 이상 → 산출세액 436,935,000, 15% = 65,540,250, 10% = 43,693,500 (R-7).
 * 일반건물 10억/2억(토지 5억/1억 · 건물 5억/1억) → 산출세액 198,210,000. 토지분 소득 2억 8천만 × 15% = 42,000,000 → 198,210,000 × 42,000,000 ÷ 557,500,000 = 14,932,412.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
import { Step5 } from "@/app/calc/transfer-tax/steps/Step5";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { validateStep2Reductions } from "@/lib/calc/transfer-tax-validate-reductions";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
async function send(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<{ status: number; json: J }> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const { status, json } = await send(handler, body);
  expect(status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const PRL = (over: Record<string, unknown> = {}) => ({ type: "public_rental_land", prlQualified: "yes", prlRule: "", ...over });
const LAND = {
  assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2005-01-01", fixedAcquisitionPrice: "400000000", actualSalePrice: "2000000000",
  acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 1-1", regionCode: "5011010100",
};
const GB = {
  assetKind: "general_building", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", acquisitionDate: "2009-03-01", addressJibun: "제주시 1-2",
  useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", fixedAcquisitionPrice: "200000000", actualSalePrice: "1000000000",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000",
  gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", gbZoneType: "general_residential",
};
function form(transferDate: string, assets: Record<string, unknown>[], over: Record<string, unknown> = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate, isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
const single = async (f: TransferFormData) => (await post(SINGLE, buildTransferTaxRequestBody(f))).result;
const cards = (d: J): Record<string, [string | undefined, number]> =>
  Object.fromEntries(d.aggregated.properties.map((p: J) => [p.propertyId, [p.reductionType, p.reductionAggregated ?? 0]]));

describe("④ → 엔진", () => {
  it("2027년 15% · 2026년은 신고 시기와 선택으로 갈린다", async () => {
    expect((await single(form("2027-03-01", [{ ...LAND, reductions: [PRL()] }]))).reductionAmount).toBe(65_540_250);
    const at = (filedFrom2027: string, prlRule: string) => single(form("2026-12-01", [{ ...LAND, reductions: [PRL({ prlRule })] }], { filedFrom2027 }));
    expect((await at("yes", "amended")).reductionAmount).toBe(65_540_250);
    expect((await at("yes", "prior")).reductionAmount).toBe(43_693_500);
    expect((await at("no", "amended")).reductionAmount).toBe(43_693_500);
    expect((await at("", "")).reductionAmount).toBe(43_693_500);
  });
  it("신고 시기 답은 감면을 고른 2026.8.13.~12.31. 양도에만 싣는다", () => {
    const filed = (d: string, reductions: unknown[]) => (buildTransferTaxRequestBody(form(d, [{ ...LAND, reductions }], { filedFrom2027: "yes" })) as J).filedFrom2027;
    expect(filed("2026-08-13", [PRL()])).toBe("yes");
    expect(filed("2026-08-12", [PRL()])).toBeUndefined();
    expect(filed("2027-01-01", [PRL()])).toBeUndefined();
    expect(filed("2026-12-01", [])).toBeUndefined();
    expect(filed("2026-12-01", [PRL({ prlQualified: "no" })])).toBeUndefined();
  });
  it("다건 — 자산별 payload에 신고 시기가 실린다", async () => {
    const f = form("2026-12-01", [{ ...LAND, reductions: [PRL({ prlRule: "amended" })] }], { filedFrom2027: "yes" });
    const d = await post(MULTI, { taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", properties: [{ ...(buildPropertyPayload(f) as J), propertyId: "p1", propertyLabel: "토지" }] });
    expect(d.reductionAmount).toBe(65_540_250);
  });
  it("함께 양도 — 첫 자산이 아닌 토지의 답도 닿는다", async () => {
    const f = form("2026-12-01", [LAND, { ...LAND, addressJibun: "제주시 1-3", reductions: [PRL({ prlRule: "amended" })] }], { filedFrom2027: "yes", assetSplitMode: "companion" });
    const d = await post(SINGLE, buildTransferTaxRequestBody(f));
    const row = d.aggregated.reductionBreakdown.find((b: J) => b.type === "public_rental_land");
    // 기본공제는 감면이 없는 첫 토지에서 뺀다 — 940,935,000 × 168,000,000 ÷ 2,237,500,000
    expect(row.cappedAggregateReduction).toBe(70_648_974);
  });
});

describe("일반건물 — 토지분만", () => {
  it("단건: 건물 카드에는 감면이 없다", async () => {
    const d = await post(SINGLE, buildTransferTaxRequestBody(form("2027-06-01", [{ ...GB, reductions: [PRL()] }])));
    expect(d.aggregated.calculatedTax).toBe(198_210_000);
    expect(d.aggregated.reductionAmount).toBe(14_932_412);
    const by = cards(d);
    const [landId] = Object.keys(by).filter((k) => by[k][1] > 0);
    expect(landId).toContain("land");
    expect(Object.values(by).filter(([, n]) => n > 0)).toHaveLength(1);
  });
  it("지분 50/50: 둘째 지분의 감면도 신고 시기 답을 읽는다 (2026년 양도 · 15%)", async () => {
    const half = { ownershipNumerator: "50", ownershipDenominator: "100" };
    const f = form(
      "2026-12-01",
      [{ ...GB, ...half, reductions: [PRL({ prlRule: "amended" })] }, { ...GB, ...half, assetKind: "housing", reductions: [PRL({ prlRule: "amended" })] }],
      { filedFrom2027: "yes", assetSplitMode: "fractional", contractTotalPrice: "1000000000" },
    );
    const d = await post(SINGLE, buildTransferTaxRequestBody(f));
    expect(d.aggregated.reductionAmount).toBe(14_932_412);
    expect(Object.values(cards(d)).filter(([, n]) => n > 0)).toHaveLength(2);
  });
});

describe("자산 종류 게이트 · ⑧", () => {
  const issue = (f: TransferFormData) => validateStep2Reductions(2, f)?.message ?? "";
  it("주택에는 고를 수 없고 ⑧ · ⑫가 같은 사유로 막는다", async () => {
    const f = form("2027-06-01", [{ ...LAND, assetKind: "housing", reductions: [PRL()] }]);
    expect(issue(f)).toContain("토지분 소득에만 적용");
    const { status, json } = await send(SINGLE, buildTransferTaxRequestBody(f));
    expect(status).toBe(400);
    expect(JSON.stringify(json)).toContain("토지분 소득에만 적용");
  });
  it("안내한 대로 주택과 토지를 나눠 입력하면 토지 카드에만 감면이 걸린다", async () => {
    const house = { ...LAND, assetKind: "housing", addressJibun: "제주시 1-1", actualSalePrice: "500000000", fixedAcquisitionPrice: "300000000" };
    const f = form("2027-06-01", [house, { ...LAND, landNature: "appurtenant_to_housing", reductions: [PRL()] }], { householdHousingCount: "3", assetSplitMode: "companion" });
    const d = await post(SINGLE, buildTransferTaxRequestBody(f));
    expect(d.aggregated.reductionAmount).toBeGreaterThan(0);
    expect(Object.values(cards(d)).filter(([, n]) => n > 0)).toHaveLength(1);
  });
  it("요건 미답 · 규정 미선택 · 기한후신고 모순을 막는다", () => {
    const at = (row: Record<string, unknown>, over: Record<string, unknown> = {}, d = "2026-12-01") => issue(form(d, [{ ...LAND, reductions: [PRL(row)] }], over));
    expect(at({ prlQualified: "" })).toContain("요건을 모두 충족하는지");
    expect(at({}, { filedFrom2027: "yes" })).toContain("적용할 규정을 선택");
    expect(at({}, { filedFrom2027: "no" })).toBe("");
    expect(at({}, {}, "2027-06-01")).toBe("");
    expect(at({ prlRule: "amended" }, { filedFrom2027: "yes", filingDate: "2027-05-20" })).toBe("");
    // 2026-12-01 양도의 예정신고기한은 2027-02-28(일요일 → 3.1. 공휴일 → 3.2.)
    expect(at({ prlRule: "amended" }, { filedFrom2027: "yes", filingDate: "2027-04-01" })).toContain("기한후신고입니다");
    // 세액이 바뀌지 않으면 막지 않는다 — 종전 규정 선택 · 요건 모름
    expect(at({ prlRule: "prior" }, { filedFrom2027: "yes", filingDate: "2027-04-01" })).toBe("");
    expect(at({ prlQualified: "unknown" }, { filedFrom2027: "yes", filingDate: "2027-04-01" })).toBe("");
  });
});

describe("⑤ 화면", () => {
  const draw = (f: TransferFormData) => {
    const onChange = vi.fn();
    return { ...render(<Step5 form={f} onChange={onChange} />), onChange };
  };
  it("2026.12.1. 양도 — 신고 시기를 묻고, 「예」면 규정을 고르게 한다", () => {
    const at = (over: Record<string, unknown>, d = "2026-12-01") => draw(form(d, [{ ...LAND, reductions: [PRL()] }], over));
    const asked = at({});
    fireEvent.click(within(asked.getByTestId("filed-from-2027-land-0")).getByText("예"));
    expect(asked.onChange).toHaveBeenCalledWith({ filedFrom2027: "yes" });
    expect(asked.queryByTestId("prl-rule-0")).toBeNull();
    cleanup();
    const rule = at({ filedFrom2027: "yes" });
    fireEvent.click(within(rule.getByTestId("prl-rule-0")).getByText("종전 규정 10%"));
    expect(rule.onChange.mock.calls[0][0].assets[0].reductions[0].prlRule).toBe("prior");
    cleanup();
    expect(at({ filedFrom2027: "yes" }, "2027-06-01").queryByTestId("filed-from-2027-land-0")).toBeNull();
  });
  it("다른 감면도 고르면 하나만 적용된다고 알린다", () => {
    const both = (reductions: unknown[]) => draw(form("2027-06-01", [{ ...LAND, reductions }])).container.textContent ?? "";
    expect(both([PRL(), { type: "self_farming", farmingYears: "10" }])).toContain("5년 한도로 줄어드는 금액과 농어촌특별세는 비교하지 않습니다");
    cleanup();
    expect(both([PRL()])).not.toContain("비교하지 않습니다");
  });
  it("결과 카드 — 규정 · 감면세액, 확인 못 한 요건은 사유", async () => {
    const ok = await single(form("2026-12-01", [{ ...LAND, reductions: [PRL({ prlRule: "prior" })] }], { filedFrom2027: "yes" }));
    const { container } = render(<TransferTaxResultView result={ok} onReset={vi.fn()} onBack={vi.fn()} />);
    expect(container.textContent).toContain("10% — 종전 규정(종합한도에 합산하지 않음)");
    expect(container.textContent).toContain("43,693,500");
    cleanup();
    const no = await single(form("2027-06-01", [{ ...LAND, reductions: [PRL({ prlQualified: "unknown" })] }]));
    render(<TransferTaxResultView result={no} onReset={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText(/확인하지 못해 감면하지 않았습니다/)).toBeTruthy();
  });
});
