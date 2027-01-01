/**
 * anchor: 같은 날 양도(§103②) 기본공제 순서 후보가 총 부담 · 결정세액으로 갈리지 않을 때 산출 · 감면세액이 화면마다 달랐고,
 * 원 미만 절사 잔액 1~2원이 그 순서를 골랐다. 합산 신고서의 자산별 감면세액 합이 합계 열과 달랐다.
 * 계획서: docs/02-design/features/transfer-bundled-multi-reduction-parity.plan.md
 * 화면 ⑧ → ④ → route(⑫⑭) → 엔진. 2026-12-30 양도 · 2015-01-01 취득 자경농지 · 2015-03-01 상속 비사업용 농지.
 */
import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { beatsTieScore, tieScoreOf } from "@/lib/tax-engine/transfer-tax-aggregate-tie-score";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300", areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100" };
const OWN = { type: "self_farming", farmingYears: "10" };
const INHERITED = { type: "self_farming", farmingYears: "3", decedentFarmingYears: "10", heirContinuedFarming1Year: true };
const INCORP = {
  type: "self_farming", farmingYears: "10", useSelfFarmingIncorporation: true, selfFarmingIncorporationDate: "2025-01-10", selfFarmingIncorporationZone: "residential",
  selfFarmingStandardPriceAtIncorporation: "100000000", selfFarmingStandardPriceAtAcquisition: "50000000", selfFarmingStandardPriceAtTransfer: "100000000",
};
const bought = (sale: number, acq: number, extra: J = {}) => ({
  ...LAND, acquisitionDate: "2015-01-01", fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale), reductions: [OWN], ...extra,
});
const inheritedNbl = (sale: number, value: number, reduction: J, extra: J = {}) => ({
  ...LAND, addressJibun: "강원 원주시 9-9", acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", isNonBusinessLand: true,
  acquisitionDate: "2015-03-01", publishedValueAtInheritance: String(value), fixedAcquisitionPrice: "", actualSalePrice: String(sale), reductions: [reduction], ...extra,
});

const formOf = (assets: J[]) =>
  ({
    ...createDefaultTransferFormData(), transferDate: "2026-12-30", filingDate: "2027-02-28",
    isOneHousehold: false, householdHousingCount: "0", bundledSaleMode: "actual", assetSplitMode: "companion", totalTransferExpense: "0",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  }) as unknown as TransferFormData;

const post = (handler: typeof POST, url: string, body: unknown) =>
  handler(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

async function together(assets: J[]) {
  const f = formOf(assets);
  expect([0, 1, 2, 3, 4, 5, 6].flatMap((s) => collectStepIssues(s, f).map((i) => i.message))).toEqual([]);
  const res = await post(POST, "/api/calc/transfer", buildTransferTaxRequestBody(f));
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return { form: f, r: (json.data.aggregated ?? json.data.result ?? json.data) as J };
}
/** 같은 자산들을 「다건」 화면에 한 건씩 넣는다 — propertyId는 넣은 순서(p1, p2, …)다. */
async function multi(assets: J[]) {
  const res = await post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", {
    taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
    properties: assets.map((a, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `자산${i + 1}`, ...buildPropertyPayload(formOf([a]), false) })),
  });
  const json: J = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data as J;
}
const money = (r: J) => [r.calculatedTax, r.reductionAmount, r.determinedTax];

/** 두 화면 × 두 입력 순서 */
async function allPaths(a: J, b: J) {
  return [(await together([a, b])).r, (await together([b, a])).r, await multi([a, b]), await multi([b, a])].map(money);
}

describe("함께 양도 = 다건 — 총 부담이 같으면 §133 이력이 적은 순서", () => {
  it.each([
    { label: "자경 + 상속", a: bought(120_000_000, 80_000_000), b: inheritedNbl(270_000_000, 70_000_000, INHERITED), expected: 57_160_000 },
    { label: "자경 + 상속(소액)", a: bought(47_659_232, 9_759_485), b: inheritedNbl(162_558_428, 129_072_060, INHERITED), expected: 7_819_111 },
  ])("$label — 산출 · 감면 $expected", async ({ a, b, expected }) => {
    expect(await allPaths(a, b)).toEqual(Array(4).fill([expected, expected, 0]));
  });
});

describe("원 미만 절사 잔액은 순서를 고르지 않는다", () => {
  // 종전에는 잔액 0인 후보(산출 19,163,217 · 89,547,600 · 15,186,134)가 1원 때문에 이겼다
  it.each([
    { label: "R1", a: inheritedNbl(256_931_647, 179_488_298, INHERITED), b: bought(57_252_488, 5_797_435), expected: [18_874_264, 18_874_263, 1] },
    { label: "R2", a: bought(244_505_420, 112_588_043), b: inheritedNbl(261_738_947, 21_917_481, INHERITED), expected: [89_293_393, 89_293_392, 1] },
    { label: "R3", a: bought(141_105_900, 88_244_974), b: bought(131_596_476, 70_589_260, { addressJibun: "강원 원주시 5-5", isNonBusinessLand: true, reductions: [INCORP] }), expected: [14_956_116, 14_956_115, 1] },
  ])("$label — 두 화면 · 두 입력 순서 모두 같다", async ({ a, b, expected }) => {
    expect(await allPaths(a, b)).toEqual(Array(4).fill(expected));
  });
  it("대조 — 산출세액이 같으면 실제로 덜 내는 쪽(결정 0)이 남는다", async () => {
    const a = bought(62_568_880, 6_371_026, { acquisitionDate: "2015-06-10", isNonBusinessLand: true });
    const b = { ...inheritedNbl(38_973_528, 36_333_811, INHERITED), decedentAcquisitionDate: "1986-01-10", acquisitionDate: "2001-08-15" };
    expect(money((await together([a, b])).r)).toEqual([9_535_531, 9_535_531, 0]);
  });
});

/** 화면 입력으로는 두 기준이 갈리는 시료를 만들지 못해 술어로 고정한다. */
it("총 부담이 같으면 산출세액이 커도 §133 5년 한도를 덜 쓰는 후보", () => {
  const score = (calculatedTax: number, farming: number) =>
    tieScoreOf({
      totalTax: 0, determinedTax: 0, calculatedTax,
      reductionBreakdown: [{ type: "self_farming", cappedAggregateReduction: farming }, { type: "rental_97_main", cappedAggregateReduction: calculatedTax - farming }],
    }, 2026);
  const lessLimit = score(53_000_000, 3_000_000);
  const smallerTax = score(50_000_000, 10_000_000);
  expect([beatsTieScore(lessLimit, smallerTax), beatsTieScore(smallerTax, lessLimit)]).toEqual([true, false]);
});

describe("합산 신고서 — 자산별 감면세액의 합 = 합계", () => {
  const columnsOf = (r: J, form: TransferFormData, label: string) => {
    const rows = buildAggregateRows(aggregateToFilingResult(r), { properties: r.properties, aggregated: r, ownershipMap: new Map(), landNatureMap: new Map() }, form);
    return rows.find((x) => x.label === label)!.values as unknown as Record<string, number>;
  };
  it("산출세액(참고)은 자산 단독 누진이라 감면 칸이 그보다 클 수 있다 — 결정 0", async () => {
    const { r, form } = await together([bought(150_000_000, 80_000_000), bought(130_000_000, 80_000_000, { addressJibun: "강원 원주시 5-5" })]);
    const row = (label: string) => Object.entries(columnsOf(r, form, label)).filter(([k]) => k !== "total").map(([, v]) => v);
    expect([row("산출세액"), row("감면세액"), row("결정세액")]).toEqual([[6_744_000, 4_590_000], [9_592_917, 6_852_083], [0, 0]]);
  });
  const second = (sale: number, acq: number, extra: J = {}) => bought(sale, acq, { addressJibun: "강원 원주시 5-5", ...extra });
  it.each([
    { label: "자경 2건 전액 감면", assets: [bought(150_000_000, 80_000_000), second(130_000_000, 80_000_000)] },
    { label: "자경 + 감면 없는 토지", assets: [bought(150_000_000, 80_000_000), second(300_000_000, 80_000_000, { reductions: [] })] },
    { label: "§133 한도", assets: [bought(800_000_000, 80_000_000), second(600_000_000, 80_000_000), bought(100_000_000, 80_000_000, { addressJibun: "강원 원주시 6-6" })] },
  ])("$label — 함께 양도 · 다건", async ({ assets }) => {
    const bundled = await together(assets);
    for (const r of [bundled.r, await multi(assets)]) {
      const { total, ...columns } = columnsOf(r, bundled.form, "감면세액");
      expect(total).toBe(r.reductionAmount);
      expect(Object.values(columns).reduce((s, v) => s + (v ?? 0), 0)).toBe(total);
    }
  });
});
