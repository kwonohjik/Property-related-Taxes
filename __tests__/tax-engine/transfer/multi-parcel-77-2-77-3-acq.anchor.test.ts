/**
 * anchor — 다필지 × 조특법 §77의2(대토보상)·§77의3(개발제한구역) 취득 시기 요건을 필지마다 판정한다(사용자 결정 2026-12-25 · mock 세율).
 *
 * 종전: 가장 이른 필지 취득일 하나로 자산 전체를 판정해 늦게 취득한 필지까지 감면했다. §77의3은 감면율(40%·25%)도 하나로 정했다.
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
type Red = (price: number) => O;
const LOT_PRICE = 250_000_000;
/** 고시일 2025-01-01 → 2023-01-01까지 취득한 필지만 감면대상. `cash` = 현금보상 비율 */
const rl = (cash = 0): Red => (price) =>
  ({ transferCause: "public_expropriation", reductions: [{ type: "replacement_land_comp", cashCompensation: price * cash, replacementLandComp: price * (1 - cash), businessApprovalDate: d("2025-01-01") }] }) as unknown as O;
/** 지정일 2000-01-01 · 협의매수일 2026-02-01 → 2000년 전 취득 40%, 2006-02-01까지 취득 25% */
const GB = { type: "gb_designated_land", branch: "in_zone", purchaseRoute: "negotiated", designationDate: d("2000-01-01"), triggerDate: d("2026-02-01"), residedFromAcqToTrigger: true };
const gb = (over: object = {}): Red => () => ({ reductions: [{ ...GB, ...over }] }) as unknown as O;
const nblOf = (ratio: number): O => (ratio === 0 ? { isNonBusinessLand: false } : ratio === 1 ? { isNonBusinessLand: true } : { isNonBusinessLand: true, nonBusinessLandAreaRatio: ratio });
const land = (o: O): TransferTaxInput =>
  baseTransferInput({ propertyType: "land", isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, transferDate: d("2026-02-16"), ...o } as O);
const parcels = (lots: readonly Lot[], red: Red, ratio = 0, o: O = {}) =>
  land({
    transferPrice: LOT_PRICE * lots.length, acquisitionPrice: 0, acquisitionDate: d(lots.map((l) => l[0]).sort()[0]), ...nblOf(ratio), ...red(LOT_PRICE * lots.length),
    parcels: lots.map(([q, c], i) => ({ id: `p${i}`, acquisitionDate: d(q), acquisitionMethod: "actual" as const, acquisitionPrice: c, acquisitionArea: 100, transferArea: 100, expenses: 0 })),
    ...o,
  });
const cards = (lots: readonly Lot[], red: Red, ratio = 0) =>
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

const OLD: Lot = ["2010-06-01", 90_000_000]; // 소득 1.6억 × 70% = 112,000,000
const SHORT: Lot = ["2024-06-01", 20_000_000]; // 소득 230,000,000 · 40%
const G40: Lot = ["1995-06-01", 90_000_000]; // 112,000,000 · 지정일 이전
const G25: Lot = ["2003-06-01", 50_000_000]; // 소득 2억 × 70% = 140,000,000 · 20년 이전
const G0: Lot = ["2015-06-01", 90_000_000]; // 소득 1.6억 × 80% = 128,000,000(보유 10년)

describe("MR-1 대토보상(§77의2)", () => {
  it("전액 대토 — 요건을 채운 필지 2의 호 산출세액 × 40%", () => {
    const r = single(parcels([SHORT, OLD], rl()));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([114_760_000, 9_504_000]); // 23,760,000 × 40%
    expect(r.replacementLandDetail!.partWise).toMatchObject({ eligibleIncome: 112_000_000, excludedIncome: 230_000_000, basicDeductionOnExcluded: 2_500_000 });
    expect(r.parcelDetails!.map((p) => p.reductionBasis)).toEqual([expect.stringContaining("대토보상 감면(조특법 §77의2): 감면 제외"), expect.stringContaining("감면대상")]);
    expect(r.warnings?.join()).toContain("제77조의2 제1항의 「사업인정고시일부터 소급하여 2년 이전에 취득한 토지등」 요건을 필지별로");
  });
  it("현금이 섞이면 감면 필지 소득 중 대토 비율만 감면한다", () => {
    const r = single(parcels([SHORT, OLD], rl(0.5)));
    expect([r.replacementLandDetail!.eligibleTransferIncome, r.reductionAmount]).toEqual([56_000_000, 4_752_000]);
  });
  it("요건은 자산 취득일이 아니라 필지 취득일로 본다(직접 API가 다른 날짜를 넣어도)", () => {
    expect(single(parcels([SHORT, OLD], rl(), 0, { acquisitionDate: d("2024-06-01") })).reductionAmount).toBe(9_504_000);
  });
  it("상속이어도 피상속인 취득일로 소급하지 않는다(§77⑨ 같은 의제 규정이 없다) · 일반 양도면 필지를 가르지 않는다", () => {
    const inh: O = { acquisitionCause: "inheritance", decedentAcquisitionDate: d("1995-01-01") };
    expect(single(parcels([SHORT, OLD], rl(), 0, inh)).replacementLandDetail!.partWise!.parcels!.eligibleName).toBe("필지 2");
    const general = single(parcels([["2023-06-01", 20_000_000], OLD], rl(), 0, { transferCause: "general" }));
    expect([general.parcelRateParts, general.reductionAmount]).toEqual([undefined, 0]);
  });
});

describe("MR-2 개발제한구역(§77의3) — 감면율까지 필지마다", () => {
  it("40% · 25% · 감면 없음 — 기본공제는 감면 없는 필지에서", () => {
    const r = single(parcels([G40, G25, G0], gb()));
    const t = r.gbDesignatedLandDetail!.partWise!;
    expect(t.parcels!.tiers!.map((x) => [x.rate, x.name, x.income, x.basicDeduction, x.reducibleIncome])).toEqual([
      [0.25, "필지 2", 140_000_000, 0, 35_000_000],
      [0.4, "필지 1", 112_000_000, 0, 44_800_000],
    ]);
    expect([t.excludedIncome, t.basicDeductionOnExcluded, t.parcels!.excludedName]).toEqual([128_000_000, 2_500_000, "필지 3"]);
    expect(r.reductionAmount).toBe(Math.floor((r.calculatedTax * 79_800_000) / r.taxBase));
    expect(r.parcelDetails!.map((p) => p.reductionBasis!.split(": ")[1])).toEqual([
      "감면율 40% — 개발제한구역 지정일 이전 취득",
      "감면율 25% — 매수청구·협의매수일부터 20년 이전 취득",
      "감면 제외 — 개발제한구역 지정일 이전 취득도, 매수청구·협의매수일부터 20년 이전 취득도 아님",
    ]);
    expect(r.warnings?.join()).toContain("필지 2은(는) 25%, 필지 1은(는) 40%, 필지 3은(는) 감면하지 않았습니다");
  });
  it("모든 필지가 감면이면 기본공제는 감면율이 낮은 필지에서", () => {
    const r = single(parcels([G40, G25], gb()));
    expect(r.gbDesignatedLandDetail!.partWise!.parcels!.tiers!.map((x) => x.basicDeduction)).toEqual([2_500_000, 0]);
    // 과세표준 249,500,000 × 38% − 19,940,000 = 74,870,000 · 감면소득 137,500,000 × 25% + 112,000,000 × 40% = 79,175,000
    expect([r.calculatedTax, r.reductionAmount]).toEqual([74_870_000, 23_758_846]);
  });
  it("판정이 같으면 종전 계산 · 상속은 피상속인 취득일 하나 · 거주 요건 미충족이면 가르지 않는다", () => {
    expect(single(parcels([G40, ["1990-01-01", 5e7]], gb())).gbDesignatedLandDetail!.partWise).toBeUndefined();
    expect(single(parcels([G40, G0], gb(), 0, { acquisitionCause: "inheritance", decedentAcquisitionDate: d("1985-01-01") })).gbDesignatedLandDetail).toMatchObject({ reductionRate: 0.4, reducibleIncome: 95_000_000 }); // (240,000,000 − 2,500,000) × 40%
    const no = single(parcels([G40, G0], gb({ residedFromAcqToTrigger: false })));
    expect([no.parcelRateParts, no.reductionAmount]).toEqual([undefined, 0]);
  });
  it("해제 후(②항) — 사업인정고시일부터 20년", () => {
    const r = single(parcels([G25, G0], gb({ branch: "released", releasedDate: d("2025-06-01") })));
    expect(r.parcelDetails![0].reductionBasis).toContain("감면율 25% — 사업인정고시일부터 20년 이전 취득");
    expect(r.gbDesignatedLandDetail!.partWise!.eligibleIncome).toBe(140_000_000);
  });
});

describe("MR-5 §104⑤ — 감면세액을 뺀 세액이 더 큰 쪽", () => {
  it("2호(143,785,000)가 1호보다 커도 감면 후에는 1호가 더 크면 1호를 쓴다", () => {
    const r = single(parcels([["1995-06-01", 20e6], ["2003-06-01", 90e6], ["2010-06-01", 50e6]], gb(), 1));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([138_260_000, 31_121_130]); // 107,138,870 > 143,785,000 − 37,603,076
    expect(r.shortTermNote).toContain("보다 작지만 감면세액을 차감한 세액이 더 커서");
  });
});

it("MR-6 차손 통산 — 감면율마다 그 필지들의 통산 뒤 소득을 쓴다(비율로 나누면 1원 차이로 호별 산정이 풀려 14,795원이 어긋났다)", () => {
  const lots: Lot[] = [["1995-06-01", 54_956_760], ["2003-06-01", 217_628_888]];
  const loss = land({ transferPrice: 1e8, acquisitionPrice: 164_335_054, acquisitionDate: d("2004-01-01") });
  const got = aggregate([parcels(lots, gb(), 0.4), loss]), want = aggregate([...cards(lots, gb(), 0.4), loss]);
  expect(Math.abs(got.reductionAmount - want.reductionAmount)).toBeLessThanOrEqual(2);
});

describe("MR-3 겹친 감면(§127⑦) — 고른 감면의 판정으로 필지를 가른다", () => {
  const both = (red2: Red): Red => (price) => ({ transferCause: "public_expropriation", reductions: [...gb()(price).reductions!, ...red2(price).reductions!] }) as O;
  it("하나씩만 신청한 계산 중 세액 합계가 작은 쪽과 같다", () => {
    for (const lots of [[G40, G0], [G25, G0], [G40, SHORT], [G0, SHORT], [G25, G0, SHORT]]) {
      const got = single(parcels(lots, both(rl())));
      const each = [gb(), rl()].map((r) => single(parcels(lots, r, 0, { transferCause: "public_expropriation" })));
      expect(got.totalTax, JSON.stringify(lots)).toBe(Math.min(...each.map((e) => e.totalTax)));
    }
  });
  it("고른 감면이 아닌 쪽의 순서로 기본공제를 배분하지 않는다", () => {
    const lots: Lot[] = [["1995-06-01", 200e6], ["2015-01-01", 20e6], ["2010-06-01", 90e6], ["2023-06-01", 240e6]];
    const got = single(parcels(lots, both(rl()), 1)), only = single(parcels(lots, rl(), 1));
    expect([got.reductionTypeApplied, got.reductionAmount]).toEqual(["replacement_land_comp", only.reductionAmount]);
  });
  it("고르지 않은 감면의 카드 값도 요건을 채운 필지만 센다", () => {
    const r = single(parcels([G40, SHORT], both(rl(0.5))));
    expect(r.reductionTypeApplied).toBe("gb_designated_land");
    expect(r.replacementLandDetail!.eligibleTransferIncome).toBe(56_000_000);
  });
});

describe("MR-4 격자 — 필지를 별 자산 카드로 나눈 계산과 같다", () => {
  const COSTS = [[20e6, 90e6, 50e6], [340e6, 20e6, 90e6], [90e6, 340e6, 20e6], [248e6, 90e6, 340e6]];
  const others = [["2004-01-01", 4e8, 3e8], ["2024-09-01", 4e8, 3e8], ["2004-01-01", 1e8, 1.5e8]] as const;
  const RL_SETS = [["2025-08-01", "2010-06-01"], ["2010-06-01", "2023-06-01"], ["2010-06-01", "2023-06-01", "2025-08-01"], ["2010-06-01", "2015-01-01", "2023-06-01"]];
  const GB_SETS = [["1995-06-01", "2015-06-01"], ["2003-06-01", "2024-06-01"], ["1995-06-01", "2003-06-01"], ["1995-06-01", "2003-06-01", "2010-06-01"], ["2003-06-01", "2010-06-01", "2025-08-01"], ["1995-06-01", "2003-06-01", "2025-08-01"]];
  const cases = [
    ...([["§77의2 전액 대토", rl(), RL_SETS], ["§77의3", gb(), GB_SETS]] as const).flatMap(([name, red, sets]) => [0, 0.4, 1].map((ratio) => [name, ratio, red, sets] as const)),
    ["§77의2 현금 50%", 0, rl(0.5), RL_SETS] as const, // 감면 필지가 한 호 — 둘 이상이면 필지별 보상 구성을 알 수 없어 신고 전체 산식
  ];
  it.each(cases)("%s · 비사업용 %s", (_n, ratio, red, sets) => {
    for (const set of sets) for (const cost of COSTS) {
      const lots = set.map((q, i) => [q, cost[i]] as Lot);
      const x = parcels(lots, red, ratio), c = cards(lots, red, ratio), id = JSON.stringify(lots);
      const pairs = [[single(x), aggregate(c)], [aggregate([x]), aggregate(c)]] as [ReturnType<typeof single>, ReturnType<typeof aggregate>][];
      for (const [q, tp, ap] of others) {
        const o = land({ transferPrice: tp, acquisitionPrice: ap, acquisitionDate: d(q) });
        const z = aggregate([...c, o]);
        for (const items of [[x, o], [o, x]]) pairs.push([aggregate(items) as unknown as ReturnType<typeof single>, z]);
      }
      pairs.forEach(([got, want], k) => {
        expect.soft(got.calculatedTax, `${id}#${k}`).toBe(want.calculatedTax);
        expect.soft(Math.abs(got.localIncomeTax - want.localIncomeTax), `${id}#${k} 지방 ${got.localIncomeTax} ${want.localIncomeTax}`).toBeLessThanOrEqual(1);
        expect.soft(Math.abs(got.reductionAmount - want.reductionAmount), `${id}#${k} ${got.reductionAmount} ${want.reductionAmount}`).toBeLessThanOrEqual(2);
      });
    }
  }, 30_000);
});
