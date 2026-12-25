/**
 * anchor: 자경농지 감면(조특법 §69) 한도를 넘은 부분에 수용 감면(§77)을 적용할 수 있다는 회신 고지 — 세액은 바꾸지 않는다.
 *
 * 토지 20억/5억 · 자경 15년 · 2027-05-20 수용(현금) → 과세표준 1,047,500,000 × 45% − 65,940,000 = 405,435,000, §69 한도 1억 → 총 335,978,500.
 * §69의 남은 한도가 작아 §77을 적용한 신고도 같다. 단건 · 다건 · 함께 양도의 화면과 PDF가 같은 문장을 한 번씩 싣고, 한도에 걸리지 않거나 §77을 적용할 수 없으면 싣지 않는다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step5 } from "@/app/calc/transfer-tax/steps/Step5";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { FARMING_LIMIT_REMAINDER_RULING } from "@/lib/tax-engine/farming-limit-remainder-notice";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const NOTICE_DATE = "2025-06-02";
const E77 = (cash: number, notice = NOTICE_DATE) => ({
  type: "public_expropriation", expropriationCash: String(cash), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: notice, expropriationSelfCultivated: true,
});
const FARM = { type: "self_farming", farmingYears: "15", decedentFarmingYears: "0" };
const land = (price: number, cost: number, reductions: J[], over: J = {}) => ({
  assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2004-03-01", fixedAcquisitionPrice: String(cost), actualSalePrice: String(price),
  acquisitionArea: "1000", transferArea: "1000", areaScenario: "same", addressJibun: "충남 논산시 연산면 77-7", regionCode: "4423010100",
  transferCause: "public_expropriation", expropriationNoticeDate: NOTICE_DATE, reductions, ...over,
});
/** 차익이 없는 토지 */
const plain = land(100_000_000, 100_000_000, [], { addressJibun: "충남 논산시 연산면 8-8", transferCause: "general", expropriationNoticeDate: "" });
function form(assets: J[], over: J = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-05-20", isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual", totalTransferExpense: "0",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
const single = (f: TransferFormData) => post(SINGLE, buildTransferTaxRequestBody(f));
const multi = (fs: TransferFormData[], over: J = {}) =>
  post(MULTI, {
    taxYear: 2027, annualBasicDeductionUsed: 0, basicDeductionAllocation: "MAX_BENEFIT", priorReductionUsage: [],
    properties: fs.map((f, i) => ({ ...(buildPropertyPayload(f) as J), propertyId: `p${i + 1}`, propertyLabel: `자산${i + 1}` })), ...over,
  });
const idsOf = (r: J): string[] => (r.lawChangeNotices ?? []).map((n: J) => n.id);
const ID = "farming_limit_remainder";
const count = (text: string, part: string) => text.split(part).length - 1;

function pdfTexts(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) pdfTexts(c, out);
    return out;
  }
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return pdfTexts((el.type as (p: unknown) => unknown)(el.props), out);
  return pdfTexts(el.props?.children, out);
}
/** 화면에서 「선택 항목 PDF」를 누르고 넘긴 값으로 만든 PDF 글자 */
function pdfFromView(): string {
  fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  const [args, sections] = downloadMock.mock.calls[0] as [J, string[]];
  return pdfTexts(ResultPdfDocument({ ...args, createdAt: "2026-12-25", selectedSectionIds: sections })).join("\n");
}
const expectOnBoth = (text: string) => {
  expect(count(text, FARMING_LIMIT_REMAINDER_RULING)).toBe(1);
  expect(count(pdfFromView(), FARMING_LIMIT_REMAINDER_RULING)).toBe(1);
};

const BOTH = land(2_000_000_000, 500_000_000, [FARM, E77(2_000_000_000)]);

describe("두 감면을 골랐고 §69가 한도에 걸린 신고 — 화면과 PDF에 한 번씩, 세액은 그대로", () => {
  it("단건", async () => {
    const { result } = await single(form([BOTH]));
    expect([result.reductionTypeApplied, result.reductionAmount, result.totalTax]).toEqual(["self_farming", 100_000_000, 335_978_500]);
    expect(idsOf(result)).toContain(ID);
    expectOnBoth(render(<TransferTaxResultView result={result} onReset={vi.fn()} onBack={vi.fn()} />).container.textContent ?? "");
  });
  it("함께 양도", async () => {
    const f = form([BOTH, plain]);
    const d = await single(f);
    expect(d.aggregated.totalTax).toBe(335_978_500);
    expect(idsOf(d.aggregated)).toContain(ID);
    expectOnBoth(render(<BundledAllocationCard aggregated={d.aggregated} apportionment={d.apportionment} formData={f} />).container.textContent ?? "");
  });
  it("다건", async () => {
    const r = await multi([form([BOTH])]);
    expect(r.totalTax).toBe(335_978_500);
    expect(idsOf(r)).toContain(ID);
    const properties = [{ propertyId: "p1", propertyLabel: "자산1" }] as unknown as PropertyItem[];
    expectOnBoth(render(<MultiTransferTaxResultView result={r} properties={properties} taxYear={2027} />).container.textContent ?? "");
  });
  it("5년 한도에 걸려도 같다 — 2025 · 2026년에 1억 7천만원을 감면받아 남은 한도 3천만원", async () => {
    // 토지 7억/3억: 277,500,000 × 38% − 19,940,000 = 85,510,000
    const prior = { priorReductionUsage: [{ year: 2025, type: "self_farming", amount: 100_000_000 }, { year: 2026, type: "self_farming", amount: 70_000_000 }] };
    const f = form([land(700_000_000, 300_000_000, [FARM, E77(700_000_000)])], prior);
    for (const r of [(await single(f)).result, await multi([f], prior)]) {
      expect([r.calculatedTax, r.reductionAmount]).toEqual([85_510_000, 30_000_000]);
      expect(idsOf(r)).toContain(ID);
    }
  });
});

describe("§69의 남은 한도가 작아 §77을 적용한 신고 — 한도 안에서 받을 수 있던 자경농지 감면이 계산에 없다", () => {
  // 2025년 1억원 · 2026년 7천만원을 감면받아 §69의 남은 5년 한도는 3천만원. §77은 405,435,000 × 15% = 60,815,250 → (405,435,000 − 60,815,250) × 1.1.
  // 회신 방식이면 감면은 30,000,000 + (405,435,000 − 30,000,000) × 15% = 86,315,250이다.
  const used = (in2026: number) => ({ priorReductionUsage: [{ year: 2025, type: "self_farming", amount: 100_000_000 }, { year: 2026, type: "self_farming", amount: in2026 }] });
  const three = async (in2026: number) => {
    const f = form([BOTH], used(in2026));
    return [(await single(f)).result, (await single(form([BOTH, plain], used(in2026)))).aggregated, await multi([f], used(in2026))];
  };
  /** 편입일까지의 소득만 감면되는 자경농지 — 편입 전 비율 = (편입일 기준시가 − 10만) ÷ 10만 */
  const partial = (stdAtIncorporation: number) => land(2_000_000_000, 500_000_000, [{
    ...FARM, useSelfFarmingIncorporation: true, selfFarmingIncorporationDate: "2025-06-02", selfFarmingIncorporationZone: "residential", selfFarmingIncorporationLocation: "gun_or_eup_myeon",
    selfFarmingStandardPriceAtAcquisition: "100000", selfFarmingStandardPriceAtIncorporation: String(stdAtIncorporation), selfFarmingStandardPriceAtTransfer: "200000",
  }, E77(2_000_000_000)]);
  const SEVENTY_SEVEN = "수용 감면만 적용했습니다";

  it.each([70_000_000, 90_000_000])("단건 = 함께 양도 = 다건 — 2026년 기감면 %d", async (in2026) => {
    for (const r of await three(in2026)) {
      expect([r.calculatedTax, r.reductionAmount, r.totalTax]).toEqual([405_435_000, 60_815_250, 379_081_725]);
      const own = (r.lawChangeNotices ?? []).filter((n: J) => n.id === ID);
      expect(own).toHaveLength(1);
      expect(own[0].text).toContain(SEVENTY_SEVEN);
      expect(own[0].text).not.toContain("자경농지 감면이 한도에 걸려 줄었습니다");
    }
  });
  it("감면 이력이 없어도 연 한도 1억원보다 §77이 크면 같다 — 40억/5억: 1,035,435,000 × 15% = 155,315,250", async () => {
    const f = form([land(4_000_000_000, 500_000_000, [FARM, E77(4_000_000_000)])]);
    for (const r of [(await single(f)).result, await multi([f])]) {
      expect([r.calculatedTax, r.reductionAmount, r.totalTax]).toEqual([1_035_435_000, 155_315_250, 968_131_725]);
      expect(idsOf(r)).toContain(ID);
    }
  });
  it("화면과 PDF에 한 번씩 — 단건 · 함께 양도 · 다건", async () => {
    const [a, , c] = await three(70_000_000);
    expectOnBoth(render(<TransferTaxResultView result={a} onReset={vi.fn()} onBack={vi.fn()} />).container.textContent ?? "");
    cleanup();
    downloadMock.mockReset();
    const f = form([BOTH, plain], used(70_000_000));
    const d = await single(f);
    expectOnBoth(render(<BundledAllocationCard aggregated={d.aggregated} apportionment={d.apportionment} formData={f} />).container.textContent ?? "");
    cleanup();
    downloadMock.mockReset();
    const properties = [{ propertyId: "p1", propertyLabel: "자산1" }] as unknown as PropertyItem[];
    expectOnBoth(render(<MultiTransferTaxResultView result={c} properties={properties} taxYear={2027} />).container.textContent ?? "");
  });
  it("한도를 이미 다 썼으면 싣지 않는다 — §69로 받을 금액이 없어 회신 방식도 토지 전체에 §77이다", async () => {
    for (const r of await three(100_000_000)) {
      expect(r.reductionAmount).toBe(60_815_250);
      expect(idsOf(r)).not.toContain(ID);
    }
  });
  it("함께 신고한 다른 자경농지가 한도를 일부 쓰고 남은 한도가 있으면 싣고, 다 썼으면 싣지 않는다", async () => {
    const farmOnly = (price: number, cost: number) => land(price, cost, [FARM], { addressJibun: "충남 논산시 연산면 9-9" });
    // 과세소득 1,050,000,000 + 35,000,000 − 250만 = 1,082,500,000 → 421,185,000. 자경만 고른 토지의 감면 421,185,000 × 35,000,000 ÷ 1,082,500,000 = 13,617,990 < 남은 한도 3천만원
    const partly = await multi([form([BOTH]), form([farmOnly(100_000_000, 50_000_000)])], used(70_000_000));
    expect(partly.reductionBreakdown.map((b: J) => b.type).sort()).toEqual(["public_expropriation", "self_farming"]);
    expect(partly.reductionBreakdown.find((b: J) => b.type === "self_farming").cappedAggregateReduction).toBe(13_617_990);
    expect(idsOf(partly)).toContain(ID);
    // 편입 전 비율 3%면 421,185,000 × 31,500,000 ÷ 1,082,500,000 = 12,256,191 ≤ 남은 한도 30,000,000 − 13,617,990 = 16,382,010
    expect(idsOf(await multi([form([partial(103_000)]), form([farmOnly(100_000_000, 50_000_000)])], used(70_000_000)))).not.toContain(ID);
    const all = await multi([form([BOTH]), form([farmOnly(2_000_000_000, 500_000_000)])], used(70_000_000));
    expect(all.reductionBreakdown.find((b: J) => b.type === "self_farming").cappedAggregateReduction).toBe(30_000_000);
    expect(idsOf(all)).not.toContain(ID);
  });
  const farmingOf = (r: J) => r.selfFarmingReductionDetail ?? r.properties[0].selfFarmingReductionDetail;

  it("§69를 골라도 남은 한도 안이면 싣지 않는다 — 편입 전 비율 5%: 405,435,000 × 52,500,000 ÷ 1,047,500,000 = 20,320,133", async () => {
    const f = form([partial(105_000)], used(70_000_000));
    for (const r of [(await single(f)).result, await multi([f], used(70_000_000))]) {
      expect(farmingOf(r)).toMatchObject({ qualifies: true, partialReductionApplied: true, reducibleIncome: 52_500_000 });
      expect(r.reductionAmount).toBe(60_815_250);
      expect(idsOf(r)).not.toContain(ID);
    }
  });
  it("편입 전 비율 10%면 40,640,262원이라 싣고, 다른 자산의 차손을 받아 26,003,209원이 되면 싣지 않는다", async () => {
    const own = form([partial(110_000)], used(70_000_000));
    for (const r of [(await single(own)).result, await multi([own], used(70_000_000))]) {
      expect(r.reductionAmount).toBe(60_815_250);
      expect(idsOf(r)).toContain(ID);
    }
    // 1,050,000,000 − 345,000,000 − 250만 = 702,500,000 × 42% − 35,940,000 = 259,110,000. §69 대상 소득도 105,000,000 × 705 ÷ 1,050 = 70,500,000으로 준다
    const loss = land(100_000_000, 445_000_000, [], { addressJibun: "충남 논산시 연산면 8-8", transferCause: "general", expropriationNoticeDate: "" });
    const r = await multi([own, form([loss])], used(70_000_000));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([259_110_000, 38_866_500]);
    expect(idsOf(r)).not.toContain(ID);
  });
});

describe("싣지 않는 신고", () => {
  it("두 감면이 한도 하나를 함께 쓰던 2024년 양도 — §77이 한도 1억원을 다 써 남은 한도가 없다", async () => {
    // 60억/5억: 3,847,500,000 × 45% − 65,940,000 = 1,665,435,000. §69 · §77 모두 1억원에 걸린다
    const notice = "2022-06-02";
    const asset = land(6_000_000_000, 500_000_000, [FARM, E77(6_000_000_000, notice)], { expropriationNoticeDate: notice });
    for (const r of [(await single(form([asset], { transferDate: "2024-05-20" }))).result, (await single(form([asset, plain], { transferDate: "2024-05-20" }))).aggregated]) {
      expect([r.calculatedTax, r.reductionAmount]).toEqual([1_665_435_000, 100_000_000]);
      expect((r.publicExpropriationDetail ?? r.properties[0].publicExpropriationDetail).isEligible).toBe(true);
      expect(idsOf(r)).not.toContain(ID);
    }
  });
  const cases: [string, J][] = [
    ["한도에 걸리지 않음 — 산출세액이 1억원 아래", land(700_000_000, 300_000_000, [FARM, E77(700_000_000)])],
    ["§77을 고르지 않음", land(2_000_000_000, 500_000_000, [FARM])],
    ["§77 취득 시기 요건을 채우지 못함(고시일 2년 안 취득)", land(2_000_000_000, 500_000_000, [FARM, E77(2_000_000_000, "2006-01-02")], { expropriationNoticeDate: "2006-01-02" })],
    ["§77만 고름", land(2_000_000_000, 500_000_000, [E77(2_000_000_000)])],
  ];
  it.each(cases)("%s", async (_name, asset) => {
    const f = form([asset]);
    for (const r of [(await single(f)).result, (await single(form([asset, plain]))).aggregated, await multi([f])]) {
      expect(r.reductionAmount).toBeGreaterThan(0);
      expect(idsOf(r)).not.toContain(ID);
    }
  });
  it("다건 — 한도에 걸린 자경농지와 §77을 고른 자산이 다른 자산이면 싣지 않는다", async () => {
    const r = await multi([form([land(2_000_000_000, 500_000_000, [FARM])]), form([land(700_000_000, 300_000_000, [E77(700_000_000)])])]);
    expect(idsOf(r)).not.toContain(ID);
  });
});

describe("감면 선택 화면", () => {
  it("두 감면을 함께 고르면 회신과 확인 필요를 적고, «서로 다른 필지만 가능»이라고 단정하지 않는다", () => {
    const { container } = render(<Step5 form={form([BOTH])} onChange={vi.fn()} />);
    const text = container.textContent ?? "";
    expect(text).toContain(FARMING_LIMIT_REMAINDER_RULING);
    expect(text).toContain("이 계산은 자산마다 감면 하나만 적용합니다 — 확인 필요");
    expect(text).not.toContain("서로 다른 필지");
  });
  it("하나만 고르면 안내가 없다", () => {
    const { container } = render(<Step5 form={form([land(2_000_000_000, 500_000_000, [FARM])])} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain("서면인터넷방문상담5팀-3235");
  });
});
