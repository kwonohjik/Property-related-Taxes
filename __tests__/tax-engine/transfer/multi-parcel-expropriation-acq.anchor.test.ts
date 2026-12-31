/**
 * anchor — 다필지 × 조특법 §77 수용 감면: 「사업인정고시일부터 소급하여 2년 이전에 취득한 토지등」을 필지마다 판정한다(사용자 결정 2026-12-25 · mock 세율).
 *
 * 종전: 가장 이른 필지 취득일 하나로 자산 전체를 판정해 늦게 취득한 필지까지 감면했다(ME-1 17,214,000 → 3,564,000).
 * 독립 검산: 필지(× 비사업용분 / 그 밖의 부분)를 별 자산 카드로 나누고 보상액도 양도가액대로 나눠 다건 엔진에 넣은 값.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const d = (s: string) => new Date(s);
type O = Partial<TransferTaxInput>;
type Lot = readonly [acquired: string, cost: number];
const TR = "2026-02-16";
const LOT_PRICE = 250_000_000;
/** 고시일 2025-01-01 → 2023-01-01까지 취득한 필지만 감면대상 */
const red = (cash: number, bond = 0): O =>
  ({ reductions: [{ type: "public_expropriation", cashCompensation: cash, bondCompensation: bond, businessApprovalDate: d("2025-01-01") }] }) as unknown as O;
const nblOf = (ratio: number): O => (ratio === 0 ? { isNonBusinessLand: false } : ratio === 1 ? { isNonBusinessLand: true } : { isNonBusinessLand: true, nonBusinessLandAreaRatio: ratio });
const land = (o: O): TransferTaxInput =>
  baseTransferInput({ propertyType: "land", isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, transferDate: d(TR), ...o } as O);
const parcels = (lots: readonly Lot[], ratio = 0, o: O = {}) =>
  land({
    transferPrice: LOT_PRICE * lots.length, acquisitionPrice: 0, acquisitionDate: d(lots.map((l) => l[0]).sort()[0]), ...nblOf(ratio), ...red(LOT_PRICE * lots.length),
    parcels: lots.map(([q, c], i) => ({ id: `p${i}`, acquisitionDate: d(q), acquisitionMethod: "actual" as const, acquisitionPrice: c, acquisitionArea: 100, transferArea: 100, expenses: 0 })),
    ...o,
  });
const cards = (lots: readonly Lot[], ratio = 0) =>
  lots.flatMap(([q, c]) => {
    const nT = Math.floor(LOT_PRICE * ratio), nA = Math.floor(c * ratio);
    return ([[true, nT, nA], [false, LOT_PRICE - nT, c - nA]] as const)
      .filter(([, tp]) => tp > 0)
      .map(([nbl, tp, ap]) => land({ isNonBusinessLand: nbl, transferPrice: tp, acquisitionPrice: ap, acquisitionDate: d(q), ...red(tp) }));
  });
const single = (x: TransferTaxInput) => calculateTransferTax(x, rates);
const aggregate = (items: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { properties: items.map((x, i) => ({ ...x, propertyId: `c${i}`, propertyLabel: `c${i}` })) as unknown as TransferTaxItemInput[], taxYear: 2026, annualBasicDeductionUsed: 0 },
    rates,
  );
const pw = (r: { publicExpropriationDetail?: ReturnType<typeof single>["publicExpropriationDetail"] }) => r.publicExpropriationDetail?.partWise;

const OLD: Lot = ["2010-06-01", 90_000_000]; // 소득 1.6억 × 70% = 112,000,000
const SHORT: Lot = ["2024-06-01", 20_000_000]; // 소득 230,000,000 · 40%
const MID: Lot = ["2023-06-01", 20_000_000]; // 소득 230,000,000 · 보유 2년 이상(기본세율)이지만 2023-01-01 뒤 취득

describe("ME-1 단기 필지는 감면에서 빠지고 장기 필지만 감면한다", () => {
  const r = single(parcels([SHORT, OLD]));
  it("손계산 — 장기 필지 호의 산출세액 23,760,000 × 15%, 기본공제는 감면 없는 필지에서", () => {
    expect(r.calculatedTax).toBe(91_000_000 + 23_760_000);
    expect(r.reductionAmount).toBe(3_564_000);
    expect(pw(r)).toMatchObject({ eligiblePart: "parcels", eligibleIncome: 112_000_000, excludedIncome: 230_000_000, basicDeductionOnExcluded: 2_500_000 });
  });
  it("필지 순서와 무관하고, 필지 카드·고지에 판정을 적는다", () => {
    expect(single(parcels([OLD, SHORT])).reductionAmount).toBe(3_564_000);
    expect(r.parcelDetails!.map((p) => p.reductionBasis)).toEqual([
      "수용 감면(조특법 §77): 감면 제외 — 사업인정고시일부터 소급 2년 이전 취득이 아님",
      "수용 감면(조특법 §77): 감면대상 — 사업인정고시일부터 소급 2년 이전 취득",
    ]);
    expect(r.warnings?.join()).toContain("요건을 충족한 필지 2의 양도소득금액만 감면대상으로 하고, 필지 1은(는) 감면하지 않았습니다");
  });
});

describe("ME-2 세율이 같고 감면 요건만 갈리는 필지", () => {
  const r = single(parcels([OLD, MID]));
  it("산출세액은 감면을 신청하지 않은 계산과 같고, 요건을 채운 필지의 소득만 감면한다", () => {
    expect(r.calculatedTax).toBe(109_860_000); // 339,500,000 × 40% − 25,940,000
    expect(r.reductionAmount).toBe(5_436_371); // 109,860,000 × (112,000,000 × 15%) ÷ 339,500,000
  });
  it("세율이 갈리지 않았으므로 필지별 세율 문구를 싣지 않는다", () => {
    expect(r.parcelDetails!.map((p) => p.rateBasis)).toEqual([undefined, undefined]);
    expect(r.steps.find((s) => s.label === "산출세액")!.formula).not.toContain("필지별");
  });
});

describe("ME-3 판정이 갈리지 않으면 종전 자산 단위 계산이다", () => {
  it("모든 필지가 요건을 채움 — 고시일 2년 전 당일 취득 포함", () => {
    const r = single(parcels([OLD, ["2023-01-01", 20_000_000]]));
    expect([pw(r), r.reductionAmount > 0, r.parcelDetails![0].reductionBasis]).toEqual([undefined, true, undefined]);
  });
  it("하루 늦으면 갈린다", () => {
    expect(pw(single(parcels([OLD, ["2023-01-02", 20_000_000]])))!.parcels!.excludedName).toBe("필지 2");
  });
  it("모든 필지가 요건을 못 채우면 감면이 없다", () => {
    const r = single(parcels([SHORT, MID]));
    expect([r.reductionAmount, r.publicExpropriationDetail?.isEligible]).toEqual([0, false]);
  });
  it("상속 토지는 피상속인 취득일(§77⑨) 하나로 모든 필지가 같다 · 수유자는 필지 취득일이다", () => {
    const inh: O = { acquisitionCause: "inheritance", decedentAcquisitionDate: d("1995-01-01") };
    expect(pw(single(parcels([OLD, MID], 0, inh)))).toBeUndefined();
    expect(pw(single(parcels([OLD, MID], 0, { ...inh, nonHeirBequest: true })))!.parcels!.eligibleName).toBe("필지 1");
  });
  it("미등기 · 감면 미신청이면 필지를 나누지 않는다", () => {
    expect(single(parcels([OLD, MID], 0, { isUnregistered: true })).parcelRateParts).toBeUndefined();
    expect(single(parcels([OLD, MID], 0, { reductions: [] })).parcelRateParts).toBeUndefined();
  });
});

describe("ME-4 호가 여럿인 감면 필지", () => {
  it("§104⑤ — 감면세액을 뺀 세액이 더 큰 2호를 고른다(1호 산출세액 114,980,000이 더 크다)", () => {
    const r = single(parcels([SHORT, ["2015-01-01", 90_000_000]], 0.4));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([114_431_200, 3_514_680]); // (11,220,000 + 12,211,200) × 15%
    expect(r.shortTermNote).toContain("감면세액을 차감한 세액이 더 커서 채택");
  });
  it("감면 제외 필지가 감면 필지와 같은 호에 있으면 호마다 나눠 감면한다", () => {
    const lots: Lot[] = [["2010-06-01", 20_000_000], ["2015-01-01", 90_000_000], ["2023-06-01", 50_000_000]];
    const r = single(parcels(lots, 1));
    expect(pw(r)!.clauseReductions).toHaveLength(2);
    expect(pw(r)!.clauseReductions!.reduce((s, c) => s + c.amount, 0)).toBe(r.reductionAmount);
    expect(Math.abs(r.reductionAmount - aggregate(cards(lots, 1)).reductionAmount)).toBeLessThanOrEqual(1);
  });
});

describe("ME-5 격자 — 필지를 별 자산 카드로 나눈 계산과 같다(현금보상)", () => {
  const SETS = [
    ["2025-08-01", "2010-06-01"], ["2024-06-01", "2015-01-01"], ["2010-06-01", "2023-06-01"], ["2023-06-01", "2015-01-01"],
    ["2010-06-01", "2023-06-01", "2025-08-01"], ["2010-06-01", "2015-01-01", "2023-06-01"], ["2015-01-01", "2023-06-01", "2023-08-01"],
  ];
  const COSTS = [[20e6, 90e6, 50e6], [340e6, 20e6, 90e6], [90e6, 340e6, 20e6], [248e6, 90e6, 340e6]];
  const others = [["2004-01-01", 4e8, 3e8], ["2024-09-01", 4e8, 3e8], ["2004-01-01", 1e8, 1.5e8]] as const;
  it.each([0, 0.4, 1])("비사업용 %s", (ratio) => {
    for (const set of SETS) for (const cost of COSTS) {
      const lots = set.map((q, i) => [q, cost[i]] as Lot);
      const x = parcels(lots, ratio), c = cards(lots, ratio), id = JSON.stringify(lots);
      const pairs = [[single(x), aggregate(c)], [aggregate([x]), aggregate(c)]] as [ReturnType<typeof single>, ReturnType<typeof aggregate>][];
      for (const [q, tp, ap] of others) {
        const o = land({ transferPrice: tp, acquisitionPrice: ap, acquisitionDate: d(q) });
        const z = aggregate([...c, o]);
        for (const items of [[x, o], [o, x]]) pairs.push([aggregate(items) as unknown as ReturnType<typeof single>, z]);
      }
      for (const [got, want] of pairs) {
        expect(got.calculatedTax, id).toBe(want.calculatedTax);
        // 카드로 나누면 원 미만 절사가 카드마다 한 번씩 든다
        expect(Math.abs(got.reductionAmount - want.reductionAmount), id).toBeLessThanOrEqual(2);
      }
    }
  }, 30_000);
});

describe("ME-6 현금 · 채권 혼합", () => {
  it("요건을 채운 필지의 소득을 보상 비율로 나눠 감면율을 곱한다", () => {
    const r = single(parcels([SHORT, OLD], 0, red(250_000_000, 250_000_000)));
    expect(r.reductionAmount).toBe(4_158_000); // 23,760,000 × (56,000,000 × 15% + 56,000,000 × 20%) ÷ 112,000,000
  });
});
