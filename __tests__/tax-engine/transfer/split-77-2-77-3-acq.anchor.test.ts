/**
 * anchor — 토지·건물을 따로 취득한 자산 × 조특법 §77의2(대토보상)·§77의3(개발제한구역): 취득 시기 요건을 토지와 건물 각각의 취득일로 판정한다
 * (사용자 결정 2026-12-25 · mock 세율).
 *
 * 종전: 건물 취득일 하나로 자산 전체를 판정했다 — 건물 2010 · 토지 2024면 토지분까지 감면(38,024,000), 토지 2010 · 건물 2024면 감면 0.
 * 독립 검산: 토지 자산 + 건물 자산으로 나누고 보상액도 양도가액대로 나눠 다건 엔진에 넣은 값.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const d = (s: string) => new Date(s);
type Ym = readonly [years: number, months: number];
const before = (t: string, y: number, m = 0) => new Date(Date.UTC(d(t).getUTCFullYear() - y, d(t).getUTCMonth() - m, d(t).getUTCDate()));
const asset = (o: object) => baseTransferInput({ isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, expenses: 0, annualBasicDeductionUsed: 0, ...o } as Partial<TransferTaxInput>);
const single = (x: TransferTaxInput) => calculateTransferTax(x, rates);
const aggregate = (xs: TransferTaxInput[]) =>
  calculateTransferTaxAggregate({ taxYear: xs[0].transferDate.getUTCFullYear(), properties: xs.map((x, i) => ({ ...x, propertyId: `A${i}`, propertyLabel: `A${i}` })), annualBasicDeductionUsed: 0 } as never, rates);

type Red = (price: number, t: string) => object;
const rl = (cash = 0): Red => (p, t) => ({ type: "replacement_land_comp", cashCompensation: p * cash, replacementLandComp: p * (1 - cash), businessApprovalDate: before(t, 0, 2), transferCause: "public_expropriation" });
/** 지정일 = 양도 21년 6개월 전 — 25년 보유 40% · 21년 보유 25% · 그 뒤 취득 없음 */
const gb: Red = (_p, t) => ({ type: "gb_designated_land", branch: "in_zone", purchaseRoute: "negotiated", designationDate: before(t, 21, 6), triggerDate: before(t, 0, 1), residedFromAcqToTrigger: true });
interface Split { t: string; land: Ym; bld: Ym; lp: number; bp: number; lc: number; bc: number; nbl?: boolean }
const split = (s: Split, red: Red, o: object = {}) =>
  asset({
    propertyType: "building", transferPrice: s.lp + s.bp, transferDate: d(s.t), acquisitionPrice: s.lp * s.lc + s.bp * s.bc, acquisitionDate: before(s.t, ...s.bld), landAcquisitionDate: before(s.t, ...s.land),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: s.lp, buildingTransferPrice: s.bp, landStandardPriceAtTransfer: s.lp, buildingStandardPriceAtTransfer: s.bp,
    landAcquisitionPrice: s.lp * s.lc, buildingAcquisitionPrice: s.bp * s.bc, isNonBusinessLand: s.nbl ?? false, reductions: [red(s.lp + s.bp, s.t)], ...o,
  });
const separated = (s: Split, red: Red) => [
  asset({ propertyType: "land", transferPrice: s.lp, acquisitionPrice: s.lp * s.lc, acquisitionDate: before(s.t, ...s.land), transferDate: d(s.t), isNonBusinessLand: s.nbl ?? false, reductions: [red(s.lp, s.t)] }),
  asset({ propertyType: "building", transferPrice: s.bp, acquisitionPrice: s.bp * s.bc, acquisitionDate: before(s.t, ...s.bld), transferDate: d(s.t), reductions: [red(s.bp, s.t)] }),
];
const T = "2026-02-16";
const S = (land: Ym, bld: Ym, o: Partial<Split> = {}): Split => ({ t: T, land, bld, lp: 5e8, bp: 3e8, lc: 0.6, bc: 0.5, ...o }); // 양도차익 토지 2억 · 건물 1.5억

describe("SR-1 대토보상(§77의2)", () => {
  it("건물만 요건을 채우면 건물분만 감면한다", () => {
    const r = single(split(S([2, 1], [15, 0]), rl()));
    // 소득 토지 200,000,000 + 건물 105,000,000 · 과세표준 302,500,000 × 40% − 25,940,000 = 95,060,000 · 감면소득 42,000,000
    expect([r.calculatedTax, r.reductionAmount]).toEqual([95_060_000, 13_198_413]);
    expect(r.replacementLandDetail!.partWise).toMatchObject({ eligiblePart: "split", eligibleIncome: 105_000_000, excludedIncome: 200_000_000, basicDeductionOnExcluded: 2_500_000, parcels: { eligibleName: "건물분", excludedName: "토지분" } });
    expect(r.warnings?.join()).toContain("토지와 건물의 취득일이 달라 「조세특례제한법」 제77조의2 제1항");
  });
  it("토지만 채우면 토지분만 감면한다 — 종전에는 0", () => {
    const r = single(split(S([15, 0], [2, 1]), rl()));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([89_310_000, 17_396_034]); // 140,000,000 × 40% ÷ 287,500,000
  });
  it("상속이어도 각자의 취득일로 본다 · 판정이 같으면 종전 계산", () => {
    const inh = { acquisitionCause: "inheritance", decedentAcquisitionDate: before(T, 30), landAcquisitionCause: "purchase" };
    expect(single(split(S([15, 0], [2, 1]), rl(), inh)).replacementLandDetail!.partWise!.parcels!.eligibleName).toBe("토지분");
    const landInherited = { landAcquisitionCause: "inheritance", landDecedentAcquisitionDate: before(T, 30) };
    expect(single(split(S([2, 1], [15, 0]), rl(), landInherited)).replacementLandDetail!.partWise!.parcels!.eligibleName).toBe("건물분");
    expect(single(split(S([15, 0], [10, 0]), rl())).replacementLandDetail!.partWise).toBeUndefined();
  });
});

describe("SR-2 개발제한구역(§77의3) — 감면율까지 토지·건물마다", () => {
  it("토지 40% · 건물 25% — 기본공제는 감면율이 낮은 건물분에서", () => {
    const r = single(split(S([25, 0], [21, 0]), gb));
    // 소득 토지 140,000,000 · 건물 105,000,000 · 과세표준 242,500,000 × 38% − 19,940,000 = 72,210,000
    expect(r.gbDesignatedLandDetail!.partWise!.parcels!.tiers!.map((x) => [x.name, x.rate, x.basicDeduction, x.reducibleIncome])).toEqual([["건물분", 0.25, 2_500_000, 25_625_000], ["토지분", 0.4, 0, 56_000_000]]);
    expect([r.calculatedTax, r.reductionAmount]).toEqual([72_210_000, Math.floor((72_210_000 * 81_625_000) / 242_500_000)]);
    expect(r.warnings?.join()).toContain("건물분은(는) 25%, 토지분은(는) 40%로 감면했습니다");
  });
  it("상속받은 파트는 피상속인 취득일이다(§77의3③) · 거주 요건 미충족이면 감면이 없다", () => {
    const r = single(split(S([5, 0], [21, 0]), gb, { landAcquisitionCause: "inheritance", landDecedentAcquisitionDate: before(T, 30) }));
    expect(r.gbDesignatedLandDetail!.partWise!.parcels!.tiers!.map((x) => [x.name, x.rate])).toEqual([["건물분", 0.25], ["토지분", 0.4]]);
    const no: Red = (p, t) => ({ ...gb(p, t), residedFromAcqToTrigger: false });
    expect(single(split(S([25, 0], [5, 0]), no)).reductionAmount).toBe(0);
  });
});

it("SR-3 겹친 감면(§127⑦) — 하나씩만 신청한 계산 중 부담이 작은 쪽과 같다", () => {
  for (const [land, bld] of [[[25, 0], [2, 1]], [[2, 1], [21, 0]], [[21, 0], [25, 0]], [[15, 0], [1, 6]]] as [Ym, Ym][]) {
    const s = S(land, bld), p = s.lp + s.bp;
    const got = single(split(s, rl(), { reductions: [gb(p, T), rl()(p, T)] }));
    expect(got.totalTax, JSON.stringify([land, bld])).toBe(Math.min(single(split(s, gb)).totalTax, single(split(s, rl())).totalTax));
  }
});

it("SR-5 배율 초과 부수토지는 토지분이다 — 토지가 요건을 채우면 초과분 소득도 감면대상이다", () => {
  const x = asset({
    propertyType: "housing", householdHousingCount: 2, transferPrice: 1e9, transferDate: d(T), acquisitionPrice: 4e8, acquisitionDate: d("2024-01-01"), landAcquisitionDate: d("2010-01-01"),
    isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: 6e8, buildingTransferPrice: 4e8, landStandardPriceAtTransfer: 6e8, buildingStandardPriceAtTransfer: 4e8,
    landAcquisitionPrice: 2.5e8, buildingAcquisitionPrice: 1.5e8, buildingFootprintArea: 55, acquisitionArea: 1100, appurtenantLandZone: "non_urban", reductions: [rl()(1e9, T)],
  });
  const r = single(x);
  // 토지 양도차익 3.5억 × 70% = 이내분 122,500,000 + 초과분 122,500,000 · 건물 250,000,000
  expect(r.replacementLandDetail!.partWise).toMatchObject({ eligibleIncome: 245_000_000, excludedIncome: 250_000_000 });
  expect(r.reductionAmount).toBe(aggregate([x]).reductionAmount);
});

it("SR-6 연간 한도(1억)에 걸리면 감면율이 높은 파트에 기본공제를 먼저 주는 쪽이 유리할 수 있다", () => {
  const s: Split = { t: "2023-03-20", land: [25, 0], bld: [21, 0], lp: 1e9, bp: 5e8, lc: 0.25, bc: 0.25, nbl: true };
  const r = single(split(s, gb));
  expect(r.reductionAmount).toBe(100_000_000);
  expect(r.gbDesignatedLandDetail!.partWise!.parcels!.tiers!.map((t) => [t.name, t.basicDeduction])).toEqual([["건물분", 0], ["토지분", 2_500_000]]);
});

it("SR-3b 두 감면의 대상이 엇갈리면 고른 감면의 순서로 기본공제를 배분한다", () => {
  // 건물은 상속(본인 2년 1개월 · 피상속인 30년) — §77의3은 건물만, §77의2는 토지만 성립한다
  const s = S([9, 0], [2, 1], { lp: 1e9, nbl: true }), p = s.lp + s.bp;
  const inh = { acquisitionCause: "inheritance", decedentAcquisitionDate: before(T, 30), landAcquisitionCause: "purchase" };
  const got = single(split(s, rl(), { ...inh, reductions: [gb(p, T), rl()(p, T)] })), only = single(split(s, rl(), inh));
  expect([got.reductionTypeApplied, got.calculatedTax, got.reductionAmount]).toEqual(["replacement_land_comp", only.calculatedTax, only.reductionAmount]);
});

describe("SR-4 격자 — 토지 자산 + 건물 자산으로 나눈 계산과 같다", () => {
  const HELD: [Ym, Ym][] = [[[25, 0], [21, 0]], [[21, 0], [25, 0]], [[25, 0], [5, 0]], [[5, 0], [21, 0]], [[25, 0], [1, 6]], [[0, 8], [21, 0]], [[5, 0], [1, 6]], [[1, 6], [5, 0]]];
  it.each(["2016-06-20", "2018-06-20", "2019-06-20", "2021-06-20", "2023-03-20", "2026-02-16"])("%s 양도", (t) => {
    const other = asset({ propertyType: "land", transferPrice: 4e8, acquisitionPrice: 3e8, acquisitionDate: before(t, 20), transferDate: d(t) });
    const loss = asset({ propertyType: "land", transferPrice: 1e8, acquisitionPrice: 1.5e8, acquisitionDate: before(t, 20), transferDate: d(t) });
    for (const [land, bld] of HELD) for (const lp of [2.5e8, 1e9]) for (const lc of [0.25, 0.75, 1.25]) for (const bc of [0.25, 0.75]) for (const nbl of [false, true]) for (const red of [rl(), gb]) {
      if (nbl && t.startsWith("2016")) continue; // 2016년 비사업용 장특 기산 단서 — 고치지 않기로 확정(G-6)
      const s: Split = { t, land, bld, lp, bp: 5e8, lc, bc, nbl };
      const x = split(s, red);
      // 토지·건물의 판정이 같으면 종전 자산 단위 계산이다(다건 기본공제를 파트로 펼치지 않는다 — Q-①b)
      const one = single(x);
      if (!(one.replacementLandDetail ?? one.gbDesignatedLandDetail)?.partWise) continue;
      const c = separated(s, red), id = JSON.stringify([s, red === gb ? "gb" : "rl"]);
      const pairs = [[one, aggregate(c)], [aggregate([x, other]), aggregate([...c, other])], [aggregate([loss, x]), aggregate([loss, ...c])]] as [ReturnType<typeof single>, ReturnType<typeof aggregate>][];
      pairs.forEach(([got, want], k) => {
        expect.soft(got.calculatedTax, `${id}#${k}`).toBe(want.calculatedTax);
        expect.soft(Math.abs(got.totalTax - want.totalTax), `${id}#${k} ${got.reductionAmount} ${want.reductionAmount}`).toBeLessThanOrEqual(5);
      });
    }
  }, 30_000);
});
