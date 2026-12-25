/**
 * anchor — 자산 하나를 파트(토지·건물 · 필지)로 나눠 계산하는 단건의 §104⑤ 1호 · 2호 선택(2026-12-25 조사 · mock 세율).
 *
 * 「소득세법」 §104⑤ 본문 괄호는 감면이 있으면 «감면세액을 차감한 세액이 더 큰 경우의 산출세액»을 쓰게 한다(2020.1.1. 양도분부터 — 제16834호 부칙 제2조②).
 *   ① 토지·건물을 따로 취득하고 §77이 한 파트만 성립한 단건은 감면 전에 골랐다(최대 2,389,029 과소).
 *   ② 다필지 단건은 2020년 전 양도에도 감면 후로 골랐다(최대 4,252,477 과대).
 *   ③ 다필지에서 감면 없는 필지들의 기본공제 순서를 필지 하나의 세율로 정했다(최대 169,362 과대).
 * 독립 검산: 토지 자산 + 건물 자산 / 필지마다 자산 한 장으로 나눠 다건 엔진에 넣은 값.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const d = (s: string) => new Date(s);
const before = (t: string, y: number, m = 0) => new Date(Date.UTC(d(t).getUTCFullYear() - y, d(t).getUTCMonth() - m, d(t).getUTCDate()));
const asset = (o: object) => baseTransferInput({ isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, expenses: 0, annualBasicDeductionUsed: 0, ...o } as Partial<TransferTaxInput>);
const single = (x: TransferTaxInput) => calculateTransferTax(x, rates);
const aggregate = (xs: TransferTaxInput[]) =>
  calculateTransferTaxAggregate({ taxYear: xs[0].transferDate.getUTCFullYear(), properties: xs.map((x, i) => ({ ...x, propertyId: `A${i}`, propertyLabel: `A${i}` })), annualBasicDeductionUsed: 0 } as never, rates);
type Red = (price: number, t: string) => object;
const E77: Red = (p, t) => ({ type: "public_expropriation", cashCompensation: p, bondCompensation: 0, businessApprovalDate: before(t, 0, 2) });
const E772: Red = (p, t) => ({ type: "replacement_land_comp", cashCompensation: 0, replacementLandComp: p, businessApprovalDate: before(t, 0, 2), transferCause: "public_expropriation" });
const E773: Red = (_p, t) => ({ type: "gb_designated_land", branch: "in_zone", purchaseRoute: "negotiated", designationDate: d("2012-01-01"), triggerDate: before(t, 0, 1), residedFromAcqToTrigger: true });

type Ym = readonly [years: number, months: number];
interface Split { t: string; land: Ym; bld: Ym; lp: number; bp: number; lc: number; bc: number; nbl: boolean }
const split = (s: Split, o: object = {}) =>
  asset({
    propertyType: "building", transferPrice: s.lp + s.bp, transferDate: d(s.t), acquisitionPrice: s.lp * s.lc + s.bp * s.bc, acquisitionDate: before(s.t, ...s.bld), landAcquisitionDate: before(s.t, ...s.land),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: s.lp, buildingTransferPrice: s.bp, landStandardPriceAtTransfer: s.lp, buildingStandardPriceAtTransfer: s.bp,
    landAcquisitionPrice: s.lp * s.lc, buildingAcquisitionPrice: s.bp * s.bc, isNonBusinessLand: s.nbl, reductions: [E77(s.lp + s.bp, s.t)], ...o,
  });
const separated = (s: Split) => [
  asset({ propertyType: "land", transferPrice: s.lp, acquisitionPrice: s.lp * s.lc, acquisitionDate: before(s.t, ...s.land), transferDate: d(s.t), isNonBusinessLand: s.nbl, reductions: [E77(s.lp, s.t)] }),
  asset({ propertyType: "building", transferPrice: s.bp, acquisitionPrice: s.bp * s.bc, acquisitionDate: before(s.t, ...s.bld), transferDate: d(s.t), reductions: [E77(s.bp, s.t)] }),
];
const LOT = 250_000_000;
const nblOf = (ratio: number) => (ratio === 0 ? { isNonBusinessLand: false } : ratio === 1 ? { isNonBusinessLand: true } : { isNonBusinessLand: true, nonBusinessLandAreaRatio: ratio });
const parcels = (t: string, held: readonly Ym[], costs: readonly number[], ratio: number, red: Red) =>
  asset({
    propertyType: "land", transferPrice: LOT * held.length, transferDate: d(t), acquisitionPrice: 0, acquisitionDate: before(t, 15), ...nblOf(ratio), reductions: [red(LOT * held.length, t)],
    parcels: held.map((h, i) => ({ id: `p${i}`, acquisitionDate: before(t, ...h), acquisitionMethod: "actual", acquisitionPrice: LOT * costs[i], acquisitionArea: 100, transferArea: 100, expenses: 0 })),
  });
/** 필지마다 한 장 — 한 필지 중 일부만 비사업용이면 그 부분도 별 자산이다(§104⑤ 후단) */
const cards = (t: string, held: readonly Ym[], costs: readonly number[], ratio: number, red: Red) =>
  held.flatMap((h, i) =>
    ([[true, LOT * ratio], [false, LOT * (1 - ratio)]] as const)
      .filter(([, price]) => price > 0)
      .map(([nbl, price]) => asset({ propertyType: "land", transferPrice: price, transferDate: d(t), acquisitionPrice: price * costs[i], acquisitionDate: before(t, ...h), isNonBusinessLand: nbl, reductions: [red(price, t)] })),
  );

describe("AR-1 토지·건물 따로 취득 × §77 한 파트만 성립", () => {
  const S: Split = { t: "2026-02-16", land: [1, 6], bld: [15, 0], lp: 1e9, bp: 2.5e8, lc: 0.4, bc: 0.3, nbl: false };
  it("감면 후 세액이 더 큰 2호(266,435,000 − 4,115,250)를 쓴다 — 종전 1호 266,460,000 − 6,800,281", () => {
    const r = single(split(S));
    expect([r.calculatedTax, r.reductionAmount, r.totalTax]).toEqual([266_435_000, 4_115_250, 289_374_775]);
    expect(r.shortTermNote).toContain("감면세액을 차감한 세액이 더 커서");
  });
  it("반대로 2호가 커도 감면 후 1호가 더 크면 1호를 쓴다", () => {
    const s: Split = { t: "2026-02-16", land: [5, 0], bld: [2, 1], lp: 3e8, bp: 2e8, lc: 0.125, bc: 0.1875, nbl: true };
    const r = single(split(s));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([132_560_000, 11_855_129]); // 2호 134,320,000
    expect(r.shortTermNote).toContain("보다 작지만 감면세액을 차감한 세액이 더 커서");
    expect(r.totalTax).toBe(aggregate(separated(s)).totalTax);
  });
  it("2019년 양도는 감면 전에 큰 쪽이다(괄호 시행 전)", () => {
    const old = { ...S, t: "2019-06-20" };
    expect(single(split(old)).totalTax).toBe(aggregate(separated(old)).totalTax);
  });
  it("§133 5년 한도로 두 감면이 같아지면 감면 전에 큰 쪽이다 — 실제 차감액으로 비교한다", () => {
    const used = { priorReductionUsage: [{ year: 2025, type: "public_expropriation", amount: 300_000_000 }] };
    const r = single(split(S, used));
    expect([r.reductionAmount, r.calculatedTax]).toEqual([0, 266_460_000]);
  });
});

const YEARS = ["2016-06-20", "2018-06-20", "2019-06-20", "2021-06-20", "2023-03-20", "2026-02-16"];
describe("AR-2 격자 — 토지 자산 + 건물 자산으로 나눈 계산과 같다", () => {
  it.each(YEARS)("%s 양도", (t) => {
    const HELD: [Ym, Ym][] = [[[5, 0], [1, 6]], [[5, 0], [2, 1]], [[5, 0], [0, 8]], [[1, 6], [15, 0]], [[0, 8], [15, 0]], [[2, 1], [15, 0]]];
    let judged = 0;
    for (const [land, bld] of HELD) for (const lp of [2.5e8, 1e9]) for (const bp of [2.5e8, 5e8]) for (const lc of [0.2, 0.4, 0.6]) for (const bc of [0.1, 0.3]) for (const nbl of [false, true]) {
      // 2016년 양도 비사업용 토지의 장기보유특별공제 기산 단서(2016.1.1.)가 토지·건물 분리 자산에는 없어 양도소득금액부터 다르다 — 감면과 무관한 별건.
      if (nbl && t.startsWith("2016")) continue;
      const s: Split = { t, land, bld, lp, bp, lc, bc, nbl };
      const got = single(split(s)), want = aggregate(separated(s)), id = JSON.stringify(s);
      if (got.publicExpropriationDetail?.partWise) judged++;
      expect.soft(got.calculatedTax, id).toBe(want.calculatedTax);
      expect.soft(Math.abs(got.totalTax - want.totalTax), id).toBeLessThanOrEqual(3);
    }
    expect(judged).toBeGreaterThan(50);
  }, 30_000);
});

it("AR-4 다필지 기본공제 순서 — 지방소득세·농어촌특별세까지 더한 총 부담으로 고른다(결정세액만 보면 105,762,029)", () => {
  const args = ["2026-02-16", [[15, 0], [10, 0], [1, 6]], [0.125, 0.21875, 0.84375], 1, E773] as const;
  expect([single(parcels(...args)).totalTax, aggregate(cards(...args)).totalTax]).toEqual([104_956_650, 104_956_650]);
});

describe("AR-3 격자 — 필지마다 자산 한 장으로 나눈 계산과 같다", () => {
  it.each(YEARS)("%s 양도", (t) => {
    const HELD: Ym[][] = [[[15, 0], [1, 6]], [[15, 0], [0, 8]], [[15, 0], [10, 0], [1, 6]], [[15, 0], [8, 0], [1, 6]]];
    for (const held of HELD) for (const c1 of [0.2, 0.6, 0.95]) for (const c2 of [0.2, 0.6, 0.95]) for (const ratio of [0, 0.4, 1]) for (const red of [E77, E772, E773]) {
      const costs = [c1, c2, 0.4];
      const got = single(parcels(t, held, costs, ratio, red)), want = aggregate(cards(t, held, costs, ratio, red)), id = JSON.stringify([red(1, t), held, costs, ratio]);
      expect.soft(got.calculatedTax, id).toBe(want.calculatedTax);
      expect.soft(Math.abs(got.totalTax - want.totalTax), `${id} ${got.totalTax} ${want.totalTax}`).toBeLessThanOrEqual(5);
    }
  }, 30_000);
});
