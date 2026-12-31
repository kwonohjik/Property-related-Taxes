/**
 * anchor — 미분양주택 기본세율 특칙(조특법 §98의2·§98의3·§98의5·§98의6) × 주택 부수토지 **배율 초과분**: 초과분은 자기 세율(소득세법 §104①8호 +10%p) (사용자 결정 2026-12-25).
 * 계획서: docs/00-pm/unsold-98-excess-land-rate.plan.md
 *
 * 종전: 특칙을 고르면 파트별 세율을 통째로 꺼서 배율 초과 비사업용 토지의 +10%p가 사라졌다(겸용주택은 종전부터 붙였다).
 *
 * | # | 주장 |
 * |---|---|
 * | EL-1 | 1세대1주택 비과세(초과분만 과세): 네 조문 모두 산출세액 = 누진 + 과세표준 × 10% |
 * | EL-2 | 2주택: §104⑤ 큰 쪽 — 자산별 합 독립 산식 · 주택분에는 +10%p·단기세율이 붙지 않는다 |
 * | EL-3 | +10%p가 없는 토지(부칙 §14① 취득)와 초과분이 없는 주택·§98(20%)·특례 미선택은 불변 |
 * | EL-4 | 초과분 단기 보유는 토지 단기세율과 비교한다(특칙은 초과분에 미치지 않는다) |
 * |  | 고지는 초과분 세율이 산출세액에 쓰였을 때만 · 그 조문 이름으로(EL-1·EL-2) |
 * | EL-5 | 5년 이내 세액감면·다건 합산(짝 비사업용 토지와 8호 합산) |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const rates = makeMockRates();

const STD = { from: 200_000_000, y5: 300_000_000, to: 500_000_000 };
const R982 = { type: "unsold_98_2", contractDate982: D("2010-06-01"), isResident982: true, isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
const R983 = {
  type: "unsold_98_3", residencyType983: "resident", houseType983: "purchased", contractDate983: D("2009-06-01"), downPaymentCompletedDate983: D("2009-06-01"), isOutsideSeoulNotDesignated983: true,
  isOverconcentration983: true, landAreaSqm983: 600, floorAreaSqm983: 84, isUnsoldConfirmed983: true, isFirstContract983: true, isNotOccupiedAtContract983: true, isNotRecontract983: true, isNotExcluded983: true,
  standardPriceAtAcquisition983: STD.from, standardPriceAt5Years983: STD.y5, standardPriceAtTransfer983: STD.to,
};
const R985 = {
  type: "unsold_98_5", contractDate985: D("2010-06-15"), priceReductionRatePct985: 5, isNonCapitalUnsoldAtCutoff985: true, isFirstContract985: true, isNotOccupiedAtContract985: true, isNotRecontract985: true,
  standardPriceAtAcquisition985: STD.from, standardPriceAt5Years985: STD.y5, standardPriceAtTransfer985: STD.to,
};
const R986 = {
  type: "unsold_98_6", hoType986: "seller_rented", isEligibleSubject986: true, stdPriceSumAtBase986: 500_000_000, floorAreaSqm986: 84, isUnsoldAfterCompletion986: true, isFirstContract986: true,
  isNotOccupiedAfterCompletion986: true, isNotRecontract986: true, sellerRented2Years986: true, standardPriceAtAcquisition986: STD.from, standardPriceAt5Years986: STD.y5, standardPriceAtTransfer986: STD.to,
};
const FOUR: [string, Any][] = [["§98의2", R982], ["§98의3", R983], ["§98의5", R985], ["§98의6", R986]];
const RATE_NOTICE = "기본세율 특칙은 주택과 배율 이내의 부수토지에만 적용";

const EXCESS = { buildingFootprintArea: 55, acquisitionArea: 1000, appurtenantLandZone: "non_urban" }; // 한도 550㎡ · 초과 450㎡(45%)
interface C { one?: boolean; price?: number; land?: string; bld?: string; t?: string; over?: Any }
const input = (c: C, red?: Any): Any => {
  const P = c.price ?? 1_000_000_000;
  return baseTransferInput({
    propertyType: "housing", transferPrice: P, transferDate: D(c.t ?? "2026-06-01"), acquisitionPrice: 0, isOneHousehold: c.one === true, householdHousingCount: c.one ? 1 : 2, residencePeriodMonths: c.one ? 36 : 0,
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000,
    landStandardPriceAtTransfer: 800_000_000, buildingStandardPriceAtTransfer: 200_000_000, acquisitionDate: D(c.bld ?? c.land ?? "2013-02-01"), landAcquisitionDate: D(c.land ?? "2013-02-01"),
    ...EXCESS, reductions: red ? [red] : [], ...c.over,
  } as never);
};
const run = (c: C, red?: Any): Any => calculateTransferTax(input(c, red), rates);

/** 소득세법 §55① 누진세율(모의 세율표 8구간) */
function prog(b: number): number {
  const t: [number, number, number][] = [
    [14_000_000, 6, 0], [50_000_000, 15, 1_260_000], [88_000_000, 24, 5_760_000], [150_000_000, 35, 15_440_000],
    [300_000_000, 38, 19_940_000], [500_000_000, 40, 25_940_000], [1_000_000_000, 42, 35_940_000], [Infinity, 45, 65_940_000],
  ];
  const [, r, d] = t.find(([u]) => b <= u)!;
  return Number((BigInt(b) * BigInt(r)) / 100n) - d;
}
const BASIC = 2_500_000;
/** 주택분(배율 이내 토지 + 건물)·배율 초과분의 장특 차감 후 소득 */
const net = (r: Any) => {
  const of = (p: Any) => (p.taxableGainAfterProration ?? p.gain) - p.longTermDeduction;
  return { house: of(r.splitDetail.land) + of(r.splitDetail.building), ex: of(r.splitDetail.nonBusinessLandPart) };
};
const nbl = (b: number) => prog(b) + Math.floor(b / 10);

describe("EL-1 1세대1주택 비과세 — 배율 초과분만 과세", () => {
  it.each(FOUR)("%s — 누진 + 과세표준 × 10%", (name, red) => {
    const r = run({ one: true }, red);
    expect(r.taxableGain).toBe(315_000_000); // 토지 차익 7억 × 45%
    expect(r.longTermHoldingDeduction).toBe(81_900_000); // 표1 26%(13년)
    expect(r.calculatedTax).toBe(nbl(r.taxBase));
    expect([r.surchargeType, r.surchargeRate]).toEqual(["non_business_land", 0.1]);
    expect(r.warnings.filter((w: string) => w.includes(`조특법 ${name}의 ${RATE_NOTICE}`))).toHaveLength(1);
  });
  it("총세액 — §98의2 74,456,800 → 99,822,800(특례 미선택과 같다) · §98의3·5 54,969,640 → 75,207,440 · §98의6 61,170,100 → 83,039,600", () => {
    expect(run({ one: true }).totalTax).toBe(99_822_800);
    expect(FOUR.map(([, red]) => run({ one: true }, red).totalTax)).toEqual([99_822_800, 75_207_440, 75_207_440, 83_039_600]);
  });
});

describe("EL-2 2주택 — §104⑤ 큰 쪽", () => {
  it("20억: 자산별 합(주택분 누진 + 초과분 누진·10%p)이 합산 누진보다 크다", () => {
    expect(FOUR.map(([, red]) => run({ price: 2_000_000_000 }, red).totalTax)).toEqual([517_132_000, 458_029_000, 458_029_000, 499_987_000]);
    const r = run({ price: 2_000_000_000 }, R982);
    const { house, ex } = net(r);
    expect(house + ex - BASIC).toBe(r.taxBase);
    expect(r.calculatedTax).toBe(prog(house) + nbl(ex - BASIC)); // 기본공제는 세율이 높은 초과분(50%)에서 먼저
    for (const [name, red] of FOUR) {
      const x = run({ price: 2_000_000_000 }, red);
      expect(x.calculatedTax, name).toBeGreaterThan(prog(x.taxBase));
      expect(x.warnings.filter((w: string) => w.includes(`조특법 ${name}의 ${RATE_NOTICE}`)), name).toHaveLength(1);
    }
  });
  it("10억: 합산 누진이 더 커 세액이 그대로이고 고지도 없다", () => {
    for (const [name, red] of FOUR) {
      const r = run({}, red);
      expect(r.calculatedTax, name).toBe(prog(r.taxBase));
      expect((r.warnings ?? []).some((w: string) => w.includes(RATE_NOTICE)), name).toBe(false);
    }
  });
});

describe("EL-3 불변", () => {
  it("부칙(제9270호 §14①) 구간 2009.3.16.~2012.12.31. 취득 토지 — +10%p 없음", () => {
    for (const land of ["2009-03-16", "2012-12-31"]) {
      const r = run({ one: true, land }, R982);
      expect(r.calculatedTax, land).toBe(prog(r.taxBase));
      expect(r.surchargeRate, land).toBeUndefined();
    }
    const after = run({ one: true, land: "2013-01-01" }, R982);
    expect(after.calculatedTax).toBe(nbl(after.taxBase));
  });
  it("초과분이 없는 주택 — 파트를 나누지 않는다(보유 1년 미만 건물도 기본세율)", () => {
    for (const [name, red] of FOUR) {
      const r = run({ bld: "2025-09-01", over: { acquisitionArea: 500 } }, red);
      expect(r.splitPartRateClauses, name).toBeUndefined();
      expect(r.reductionAmount > 0 || r.calculatedTax === prog(r.taxBase), name).toBe(true);
    }
  });
  it("§98(세율 20%)은 §104① 전체를 배제한다 — 초과분도 20%", () => {
    const R98 = { type: "unsold_98", contractDate98: D("1996-06-01"), isResident98: true, isNationalScale98: true, isOutsideSeoul98: true, isUnsoldConfirmed98: true, isNotRentalHousing98: true, isFirstBuyerNoOccupancy98: true, rentedFor5Years98: true };
    const r = run({ one: true, land: "1996-06-15" }, R98);
    expect(r.taxableGain).toBe(315_000_000);
    expect(r.calculatedTax).toBe(Math.floor(r.taxBase / 5));
  });
});

describe("EL-4 단기 보유", () => {
  it("보유 1년 6개월 1세대1주택 아님 — 주택분은 60%가 아니라 기본세율, 초과분은 토지 40%와 8호 중 큰 쪽", () => {
    const c = { price: 2_000_000_000, land: "2024-12-01", bld: "2024-12-01" };
    const r = run(c, R982);
    const { house, ex } = net(r);
    // 초과분: 40%와 8호(누진+10%p) 중 큰 쪽 · 주택분은 기본세율
    const b = ex - BASIC;
    expect(r.calculatedTax).toBe(prog(house) + Math.max(nbl(b), Math.floor((b * 4) / 10)));
    expect(r.calculatedTax).toBeLessThan(run(c).calculatedTax);
  });
  it("초과분 과세표준이 작아 8호 세액이 40%보다 작으면 토지 단기세율이 쓰인다", () => {
    const c = { one: false, price: 300_000_000, land: "2024-12-01", bld: "2024-12-01" };
    const r = run(c, R982);
    const { house, ex } = net(r);
    const b = ex - BASIC;
    expect(Math.floor((b * 4) / 10)).toBeGreaterThan(nbl(b));
    expect(r.calculatedTax).toBe(Math.max(prog(house) + Math.floor((b * 4) / 10), prog(r.taxBase)));
  });
});

describe("EL-5 감면·합산", () => {
  it("5년 이내 세액감면 — 감면세액은 +10%p를 반영한 산출세액에 감면율", () => {
    const c = { price: 2_000_000_000, land: "2013-02-01", t: "2017-03-01" };
    for (const [red, pct] of [[R985, 60], [R986, 50]] as [Any, number][]) {
      const r = run(c, red);
      expect(r.calculatedTax).toBeGreaterThan(prog(r.taxBase));
      expect(r.reductionAmount).toBe(Math.floor((r.calculatedTax * pct) / 100));
      expect(r.determinedTax).toBe(r.calculatedTax - r.reductionAmount);
    }
  });
  it("다건 1건 = 단건 — 네 조문 × 가액 × 취득일 × 양도일", () => {
    for (const [name, red] of FOUR) for (const one of [true, false]) for (const price of [500_000_000, 1_000_000_000, 2_000_000_000]) for (const land of ["2011-02-01", "2013-02-01"]) for (const t of ["2017-03-01", "2026-06-01"]) {
      const c = { one, price, land, t };
      const s = run(c, red);
      const a = calculateTransferTaxAggregate({ taxYear: Number(t.slice(0, 4)), annualBasicDeductionUsed: 0, properties: [{ ...input(c, red), propertyId: "H", propertyLabel: "H" }] } as never, rates) as Any;
      expect([a.calculatedTax, a.reductionAmount], `${name} ${JSON.stringify(c)}`).toEqual([s.calculatedTax, s.reductionAmount]);
    }
  });
  it("다건 — 비과세 1주택의 초과분은 짝 비사업용 토지와 8호로 합산한다 · 자산 순서와 무관", () => {
    const item = (i: Any, id: string) => ({ ...i, propertyId: id, propertyLabel: id, annualBasicDeductionUsed: 0 });
    const H = item(input({ one: true }, R982), "H");
    const L = item(baseTransferInput({
      propertyType: "land", transferPrice: 400_000_000, acquisitionPrice: 200_000_000, acquisitionDate: D("2013-02-01"), transferDate: D("2026-06-01"), isOneHousehold: false, householdHousingCount: 0, isNonBusinessLand: true, expenses: 0,
    } as never), "L");
    const agg = (ps: Any[]) => calculateTransferTaxAggregate({ taxYear: 2026, properties: ps, annualBasicDeductionUsed: 0 } as never, rates) as Any;
    const [a, b] = [agg([H, L]), agg([L, H])];
    const base = 315_000_000 - 81_900_000 + 200_000_000 - 52_000_000 - 2_500_000;
    expect(a.calculatedTax).toBe(nbl(base));
    expect(b.calculatedTax).toBe(a.calculatedTax);
  });
});
