/**
 * anchor — 환산 산식에 적히는 분모 = 환산에 **실제로 쓴** 양도 당시 기준시가 (영 §164⑨ · V-17) + 토지 §164⑧ × 1호 (V-18)
 *
 * 계획서: docs/00-pm/estimated-acq-formula-164-9-denominator.plan.md · 사용자 결정 2026-12-25 Q-1~Q-3 (a) · Q-4 (b).
 *  · F-1·F-2 분모 echo·화면 문장: 문장에 적힌 수로 다시 계산하면 환산취득가액이 나온다(종전 분모 = 특례 전 기준시가)
 *  · F-3 대조(특례 없음·줄일 차액 없음) · F-4 조문 라벨 · F-5 §164⑧ 고지 · F-7 세액 불변
 *  · G §164⑧(동일조정기간) 환산 뒤에 1호 — 토지 ㎡당 트랙이 §164⑧ 값을 버리던 세액 결함
 * 세율은 mock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { NextRequest } from "next/server";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { ExpropriationValuationCard } from "@/components/calc/results/transfer/ExpropriationValuationCard";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { calc, sbForm } from "@/__tests__/calc/_self-built-housing-fixture";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});
afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const L1 = "소득세법 시행령 §164⑨ 1호 적용";
const L2 = "소득세법 시행령 §164⑨ 2호 적용";

const COMMON = { isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, reductions: [], annualBasicDeductionUsed: 0 };
/** 양도가 10억 · 취득 당시 1억 · 양도 당시 2.4억(100㎡ × 240만) */
const base = (o: object = {}) => ({
  ...COMMON, propertyType: "land", transferPrice: 1_000_000_000, transferDate: "2026-03-01", acquisitionPrice: 0, acquisitionDate: "2015-01-01", expenses: 0,
  useEstimatedAcquisition: true, standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 240_000_000, acquisitionCause: "purchase", ...o,
});
const EX = { transferCause: "public_expropriation", standardPricePerSqmAtTransfer: 2_400_000, transferArea: 100, compensationPerSqm: 2_000_000, compensationBasisStdPrice: 2_200_000 };
const HEX = { transferCause: "public_expropriation", housingCompensationTotal: 200_000_000, housingCompensationBasisTotal: 220_000_000 };
const AU = { isAuctionTransfer: true, auctionPrice: 200_000_000 };
const ONE = { propertyType: "housing", isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 120 };
const CT = { acquisitionCause: "carryover_gift", acquisitionDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", carryoverTaxation: { giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2015-01-01", useEstimatedAcquisition: true, giftTaxAmount: 0, giftDateValuation: 800_000_000 } };

async function post(b: Any): Promise<Any> {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(b) }));
  const json = (await res.json()) as Any;
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data.result;
}
/** 상세명세서 「취득가액」 행의 산식 문장 */
function sentence(r: Any, kind: string, price: number, date = "2026-03-01"): string {
  const f = createDefaultTransferFormData();
  f.transferDate = date;
  f.contractTotalPrice = String(price);
  f.assets[0] = { ...f.assets[0], assetKind: kind, actualSalePrice: String(price) } as AssetForm;
  const item = buildStatementItems(r, f, f.assets[0], undefined, undefined).get("acquisitionPrice" as never) as Any;
  return (render(<div>{item.formula}</div>).container.textContent ?? "").replace(/\s+/g, " ");
}
const N = (s: string) => Number(s.replace(/,/g, ""));
/** 문장에 적힌 수 — 결과 = 양도가액 × 분자 ÷ 분모(라벨) */
function parse(s: string) {
  const m = /환산취득가 ([\d,]+) = 양도가액 ([\d,]+) × 취득시 기준시가 ([\d,]+)양도시 기준시가(?:\(([^)]*)\))? ([\d,]+) —/.exec(s);
  expect(m, s).not.toBeNull();
  const [, shown, sale, acq, label, denominator] = m!;
  return { shown: N(shown), recalculated: Number((BigInt(N(sale)) * BigInt(N(acq))) / BigInt(N(denominator))), denominator: N(denominator), label };
}

/** [이름, 본문, 환산취득가액, 실제 분모, 라벨, 결정세액] — 세액·환산취득가액은 수정 전 실측값(표시만 고친다) */
const REDUCED: [string, Any, number, number, string, number][] = [
  ["토지 1호", base(EX), 500_000_000, 200_000_000, L1, 128_124_000],
  ["토지 2호", base(AU), 500_000_000, 200_000_000, L2, 128_124_000],
  ["건물(토지 제외) 1호", base({ propertyType: "building", standardPriceAtAcquisition: 160_000_000, standardPriceAtTransfer: 400_000_000, ...EX }), 444_444_444, 360_000_000, L1, 144_895_733],
  ["건물(토지 제외) 2호", base({ propertyType: "building", ...AU }), 500_000_000, 200_000_000, L2, 128_124_000],
  ["주택 1호(총액)", base({ propertyType: "housing", ...HEX }), 500_000_000, 200_000_000, L1, 128_124_000],
  ["주택 2호", base({ propertyType: "housing", ...AU }), 500_000_000, 200_000_000, L2, 128_124_000],
  ["고가 1주택 1호", base({ ...ONE, ...HEX, transferPrice: 2_000_000_000 }), 1_000_000_000, 200_000_000, L1, 12_782_400],
  ["전액 비과세 1호", base({ ...ONE, ...HEX }), 500_000_000, 200_000_000, L1, 0],
  ["전액 비과세 2호", base({ ...ONE, ...AU }), 500_000_000, 200_000_000, L2, 0],
  ["양도차손 1호", base({ ...EX, standardPriceAtAcquisition: 230_000_000 }), 1_150_000_000, 200_000_000, L1, 0],
  ["양도차손 2호", base({ ...AU, standardPriceAtAcquisition: 230_000_000 }), 1_150_000_000, 200_000_000, L2, 0],
  ["이월과세 A 1호", base({ ...EX, ...CT }), 500_000_000, 200_000_000, L1, 128_124_000],
  ["이월과세 A 2호", base({ ...AU, ...CT }), 500_000_000, 200_000_000, L2, 128_124_000],
];

describe("F-1·F-2·F-4·F-7 특례로 낮아진 분모", () => {
  it.each(REDUCED)("%s", async (_n, body, acq, denominator, label, tax) => {
    const r = await post(body);
    const s = parse(sentence(r, body.propertyType, body.transferPrice));
    expect(s).toEqual({ shown: acq, recalculated: acq, denominator, label });
    expect(r.determinedTax).toBe(tax);
    if (!body.carryoverTaxation) expect([r.estimatedBase, r.estimatedStdPriceAtTransfer]).toEqual([acq, denominator]);
  });

  it("의제취득일 전 상속 토지(③ 환산 채택) — 분모 736,800,000 (종전 1,243,350,000)", () => {
    const r = calculateTransferTax(baseTransferInput({
      propertyType: "land", transferPrice: 920_000_000, transferDate: new Date("2023-02-16"), acquisitionDate: new Date("1985-01-01"), acquisitionPrice: 0, useEstimatedAcquisition: false, isOneHousehold: false, householdHousingCount: 0,
      standardPriceAtTransfer: 1_243_350_000, standardPriceAtAcquisition: 202_620_000, standardPricePerSqmAtTransfer: 6_750_000, transferArea: 184.2, transferCause: "public_expropriation", compensationPerSqm: 4_000_000, compensationBasisStdPrice: 5_000_000,
      inheritedAcquisition: { inheritanceDate: new Date("1983-07-26"), assetKind: "land", standardPriceAtDeemedDate: 202_620_000, standardPriceAtTransfer: 1_243_350_000, transferDate: new Date("2023-02-16"), transferPrice: 920_000_000 },
    } as Partial<TransferTaxInput>), makeMockRates());
    expect(parse(sentence(r, "land", 920_000_000, "2023-02-16"))).toEqual({ shown: 253_000_000, recalculated: 253_000_000, denominator: 736_800_000, label: L1 });
  });

  it("상가(다목) 1호 — 값은 종전에도 맞았고 조문만 붙는다", async () => {
    const o = await calc(sbForm({
      isSelfBuilt: false, buildingType: "", constructionDate: "", assetKind: "commercial_building", acquisitionDate: "2015-06-03", cbEra: "", cbExclusiveArea: "36", cbSharedArea: "33.52", cbLandArea: "12.57",
      cbUnitPriceAtTransfer: "5000000", cbUnitPriceAtFirstOrAcq: "3000000", cbLandPricePerSqmAtAcq: "3978096", cbLandPricePerSqmAtTransfer: "15000000",
      transferCause: "public_expropriation", compensationPerSqm: "4000000", compensationBasisStdPrice: "4500000",
    } as Partial<AssetForm>));
    expect(o.status, JSON.stringify(o.json)).toBe(200);
    expect(parse(sentence(o.result, "commercial_building", 1_000_000_000))).toEqual({ shown: 750_000_000, recalculated: 750_000_000, denominator: 278_080_000, label: L1 });
  });
});

describe("F-3 대조 — 분모·문장 불변, 조문 없음", () => {
  it.each([
    ["특례 없음", base()],
    ["1호인데 줄일 차액 없음", base({ ...EX, compensationPerSqm: 9_000_000, compensationBasisStdPrice: 2_400_000 })],
    ["2호인데 경락가가 더 높음", base({ isAuctionTransfer: true, auctionPrice: 300_000_000 })],
    ["이월과세 A · 특례 없음", base(CT)],
  ])("%s", async (_n, body) => {
    const r = await post(body);
    expect(parse(sentence(r, "land", 1_000_000_000))).toEqual({ shown: 416_666_666, recalculated: 416_666_666, denominator: 240_000_000, label: undefined });
    expect(r.determinedTax).toBe(154_124_000);
  });
});

/** §164⑧ 가목 — 취득·양도 당시 1.61억 · 전기 1.49억 · 보유 8개월 ÷ 12 → 169,000,000 */
const SAP = { sameAdjustmentPeriod: { formula: "prev", priorStandardPrice: 149_000_000, adjustmentMonths: 12 }, acquisitionDate: "2025-07-28", transferDate: "2026-03-24", standardPriceAtAcquisition: 161_000_000, standardPriceAtTransfer: 161_000_000 };
const NOTE = "시행령 §164⑧·시행규칙 §80①에 따라 환산한 값";

describe("F-5 §164⑧ 고지 — 분모가 정말 §164⑧ 값일 때만", () => {
  it("§164⑧만 — 고지 유지", async () => {
    const s = sentence(await post(base({ propertyType: "housing", ...SAP })), "housing", 1_000_000_000);
    expect(parse(s)).toMatchObject({ denominator: 169_000_000, label: undefined });
    expect(s).toContain(NOTE);
  });
  it("§164⑧ × 2호(1.65억) · §164⑧ × 주택 1호(1.65억) — 분모 165,000,000 · 고지 없음", async () => {
    for (const [o, label] of [[{ isAuctionTransfer: true, auctionPrice: 165_000_000 }, L2], [{ transferCause: "public_expropriation", housingCompensationTotal: 165_000_000, housingCompensationBasisTotal: 168_000_000 }, L1]] as const) {
      const s = sentence(await post(base({ propertyType: "housing", ...SAP, ...o })), "housing", 1_000_000_000);
      expect(parse(s)).toEqual({ shown: 975_757_575, recalculated: 975_757_575, denominator: 165_000_000, label });
      expect(s).not.toContain(NOTE);
    }
  });
});

describe("G 토지 §164⑧ × 1호 — §164⑧로 정한 양도 당시 기준시가에서 출발한다 (V-18)", () => {
  const NB = { isSelfBuilt: false, buildingType: "", constructionDate: "" };
  const LAND = { ...NB, assetKind: "land", acquisitionDate: "2025-07-28", standardPricePerSqmAtAcq: "1610000", standardPricePerSqmAtTransfer: "1610000", standardPriceAtAcq: "161000000", standardPriceAtTransfer: "161000000", buildingStandardPriceAtAcq: "", buildingStandardPriceAtTransfer: "" };
  const BLD = { ...NB, assetKind: "building", acquisitionDate: "2025-07-28", standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "1000000", standardPriceAtAcq: "161000000", standardPriceAtTransfer: "161000000", buildingStandardPriceAtAcq: "61000000", buildingStandardPriceAtTransfer: "61000000" };
  const ON = { sapEnabled: true, sapFormula: "prev", sapPriorStdPrice: "149000000", sapAdjustMonths: "12" };
  const E = (c: string, b: string) => ({ transferCause: "public_expropriation", compensationPerSqm: c, compensationBasisStdPrice: b });
  const form = (o: object) => sbForm(o as Partial<AssetForm>, { transferDate: "2026-03-24" });
  const run = async (o: object) => {
    const r = await calc(form(o));
    expect(r.issues).toEqual([]);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.result as Any;
  };
  const card = (d: Any) => (render(<ExpropriationValuationCard detail={d} />).container.textContent ?? "").replace(/\s+/g, " ");

  it("G-1 줄일 차액 없음 — §164⑧만 적용한 것과 같다: 분모 169,000,000 · 결정세액 20,003,639 (종전 161,000,000 · 0)", async () => {
    const [only, both] = [await run({ ...LAND, ...ON }), await run({ ...LAND, ...ON, ...E("9000000", "9000000") })];
    expect(both.expropriationValuationDetail).toMatchObject({ denominator: 169_000_000, sec164_8StandardTotal: 169_000_000 });
    expect([only.transferGain, both.transferGain]).toEqual([42_507_279, 42_507_279]);
    expect([only.determinedTax, both.determinedTax]).toEqual([20_003_639, 20_003_639]);
    const s = sentence(both, "land", 1_000_000_000, "2026-03-24");
    expect(parse(s)).toMatchObject({ denominator: 169_000_000, label: undefined });
    expect(s).toContain(NOTE);
  });
  it("G-2 보상가가 공시지가와 §164⑧ 값 사이(㎡당 165만) — 주택 총액·공매와 같은 규칙: 분모 165,000,000", async () => {
    const r = await run({ ...LAND, ...ON, ...E("1650000", "1680000") });
    expect(r.expropriationValuationDetail).toMatchObject({ denominator: 165_000_000, chosenPerSqm: 1_650_000 });
    expect(r.estimatedBase).toBe(975_757_575);
  });
  it("G-3 차액 있음(㎡당 150만) — 분모 150,000,000 · 환산취득가액 1,073,333,333 불변", async () => {
    const r = await run({ ...LAND, ...ON, ...E("1500000", "1550000") });
    expect([r.expropriationValuationDetail.denominator, r.estimatedBase]).toEqual([150_000_000, 1_073_333_333]);
  });
  it("G-4 §164⑧ 없는 1호 — echo 키가 없고 분모 = ㎡당 최솟값 × 면적", async () => {
    const r = await run({ ...LAND, ...E("1500000", "1550000") });
    expect(r.expropriationValuationDetail.denominator).toBe(150_000_000);
    expect(r.expropriationValuationDetail).not.toHaveProperty("sec164_8StandardTotal");
  });
  it("G-5 입력 총액이 ㎡당 × 면적과 다를 뿐 §164⑧이 아니면 종전대로 ㎡당 × 면적", async () => {
    const r = await post(base({ ...EX, compensationPerSqm: 9_000_000, compensationBasisStdPrice: 9_000_000, standardPriceAtTransfer: 250_000_000 }));
    expect(r.expropriationValuationDetail.denominator).toBe(240_000_000);
  });
  it("G-6 건물(토지 제외) — 토지분 차액만 뺀다: 차액 없음 169,000,000 · 차액 1천만 159,000,000", async () => {
    const [a, b] = [await run({ ...BLD, ...ON, ...E("9000000", "9000000") }), await run({ ...BLD, ...ON, ...E("900000", "950000") })];
    expect([a, b].map((r) => r.expropriationValuationDetail.denominator)).toEqual([169_000_000, 159_000_000]);
  });
  it("G-7 근거 카드 — §164⑧ 환산액을 후보로 보이고 마지막 줄이 분모를 만든다", async () => {
    const [none, mid, bld] = [await run({ ...LAND, ...ON, ...E("9000000", "9000000") }), await run({ ...LAND, ...ON, ...E("1650000", "1680000") }), await run({ ...BLD, ...ON, ...E("900000", "950000") })];
    expect(card(none.expropriationValuationDetail)).toContain("적용 기준시가 169,000,000 (환산취득가액 분모)");
    expect(card(none.expropriationValuationDetail)).toContain("양도당시 기준시가 총액 (소득세법 시행령 §164 ⑧ 환산)← 적용(최솟값)169,000,000");
    const m = card(mid.expropriationValuationDetail);
    expect(m).toContain("적용 기준시가 1,650,000 / ㎡ × 면적 100㎡ = 165,000,000 (환산취득가액 분모)");
    expect(m).not.toContain("1,610,000");
    expect(card(bld.expropriationValuationDetail)).toContain("토지분 900,000 / ㎡ × 면적 100㎡ + 건물분(시행령 §164⑧ 환산으로 오른 금액 포함) 69,000,000 = 159,000,000");
  });
  it("G-8 ⑥ 사이드바 계산 전 취득가액 = 엔진 환산취득가액", async () => {
    for (const c of ["9000000", "1650000", "1500000"]) {
      const o = { ...LAND, ...ON, ...E(c, c) };
      const r = await run(o);
      expect(computeTransferPerAssetSummary(form(o), null).rows[0].acqPrice, c).toBe(r.estimatedBase);
    }
  });
});
