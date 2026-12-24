/**
 * anchor — 다필지 × 비사업용 토지 (엔진 · mock 세율)
 *
 * 종전 결함 두 가지(필지 1개여도 같았다 · 5억/1억):
 *   A. 부분 비사업용의 산출세액이 «전체 누진 + 비사업용분 × 10%p»였다 — 2026-02-16 양도 80%: 122,620,000(비다필지 107,884,000)
 *   B. 필지별 장기보유특별공제에 비사업용 연혁이 없었다 — 2015-06-01 양도 전량: 113,800,000(비다필지 171,400,000 · 그해 누진구간을 쓰는 API 경로 값)
 *
 * 독립 검산: 필지마다 비사업용 파트 / 그 밖의 파트를 별 자산(카드)으로 쪼개 다건 엔진에 넣은 값(§104⑤ 후단 「각각을 별개의 자산」).
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const rates = makeMockRates();
const d = (s: string) => new Date(s);
const land = (o: Partial<TransferTaxInput>): TransferTaxInput =>
  baseTransferInput({ propertyType: "land", isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, ...o } as Partial<TransferTaxInput>);

/** 필지 — 면적은 모두 100㎡라 양도가액이 필지 수로 똑같이 나뉜다. */
interface Lot { acq: string; cost: number }
const nblOf = (ratio: number): Partial<TransferTaxInput> =>
  ratio === 0 ? { isNonBusinessLand: false } : ratio === 1 ? { isNonBusinessLand: true } : { isNonBusinessLand: true, nonBusinessLandAreaRatio: ratio };
const earliest = (lots: Lot[]) => lots.map((l) => l.acq).sort()[0];

const parcelInput = (price: number, tr: string, ratio: number, lots: Lot[], o: Partial<TransferTaxInput> = {}) =>
  land({
    transferPrice: price, acquisitionPrice: 0, acquisitionDate: d(earliest(lots)), transferDate: d(tr), ...nblOf(ratio),
    parcels: lots.map((l, i) => ({ id: `p${i}`, acquisitionDate: d(l.acq), acquisitionMethod: "actual" as const, acquisitionPrice: l.cost, acquisitionArea: 100, transferArea: 100, expenses: 0 })),
    ...o,
  });
const parcel = (price: number, tr: string, ratio: number, lots: Lot[], o: Partial<TransferTaxInput> = {}) => calculateTransferTax(parcelInput(price, tr, ratio, lots, o), rates);
const plain = (price: number, tr: string, ratio: number, lot: Lot, o: Partial<TransferTaxInput> = {}) =>
  calculateTransferTax(land({ transferPrice: price, acquisitionPrice: lot.cost, acquisitionDate: d(lot.acq), transferDate: d(tr), ...nblOf(ratio), ...o }), rates);

const aggregate = (items: TransferTaxInput[], tr: string) =>
  calculateTransferTaxAggregate(
    { properties: items.map((x, i) => ({ ...x, propertyId: `c${i}`, propertyLabel: `c${i}` })) as unknown as TransferTaxItemInput[], taxYear: Number(tr.slice(0, 4)), annualBasicDeductionUsed: 0 },
    rates,
  );
/** 필지 × 파트를 모두 별 카드로 */
const cards = (price: number, tr: string, ratio: number, lots: Lot[]) =>
  lots.flatMap((l) => {
    const t = price / lots.length;
    const nT = Math.floor(t * ratio), nA = Math.floor(l.cost * ratio);
    return [[true, nT, nA], [false, t - nT, l.cost - nA]].map(([nbl, tp, ap]) =>
      land({ isNonBusinessLand: nbl as boolean, transferPrice: tp as number, acquisitionPrice: ap as number, acquisitionDate: d(l.acq), transferDate: d(tr) }));
  });

const P5 = 500_000_000;
const ERAS = [["2015-06-01", "2003-01-01"], ["2016-06-01", "2003-01-01"], ["2017-06-01", "2003-01-01"], ["2026-02-16", "2015-01-01"]] as const;

describe("MN-1 같은 날 필지 2개 = 필지 1개 = 비다필지", () => {
  const TAX: Record<string, [number, number, number]> = { // 사업용 · 80% · 전량 (누진구간은 모의 세율의 현행 구간)
    "2015-06-01": [85_510_000, 140_490_000, 172_810_000], "2016-06-01": [85_510_000, 140_490_000, 172_810_000],
    "2017-06-01": [85_510_000, 94_060_000, 113_260_000], "2026-02-16": [97_860_000, 107_884_000, 128_810_000],
  };
  for (const [tr, acq] of ERAS)
    it.each([[0, 0], [0.8, 1], [1, 2]])(`${tr} 양도 · 비사업용 %s`, (ratio, i) => {
      const base = plain(P5, tr, ratio, { acq, cost: 100_000_000 });
      const one = parcel(P5, tr, ratio, [{ acq, cost: 100_000_000 }]);
      const two = parcel(P5, tr, ratio, [{ acq, cost: 50_000_000 }, { acq, cost: 50_000_000 }]);
      expect(base.determinedTax).toBe(TAX[tr][i]);
      for (const r of [one, two]) {
        expect(r.determinedTax).toBe(base.determinedTax);
        expect(r.longTermHoldingDeduction).toBe(base.longTermHoldingDeduction);
        expect(r.localIncomeTax).toBe(base.localIncomeTax);
        // 신고서 ③ 파트 호 · 장특 배제 사유 · 중과 표지도 같은 값이어야 한다
        expect(r.splitPartRateClauses).toEqual(base.splitPartRateClauses);
        expect([r.rateClause, r.surchargeType, r.surchargeRate, r.lthdExclusionReason]).toEqual([base.rateClause, base.surchargeType, base.surchargeRate, base.lthdExclusionReason]);
        expect(r.nblPartLthd?.netShare).toEqual(base.nblPartLthd?.netShare);
      }
    });

  it.each([[0.2, 97_860_000], [0.5, 97_860_000], [0.96, 123_378_400]])("2026 양도 · 비율 %s — 종전 과대 104,050,000 / 113,335,000 / 127,572,000", (ratio, tax) => {
    const lot = { acq: "2015-01-01", cost: 100_000_000 };
    expect([parcel(P5, "2026-02-16", ratio, [lot]).determinedTax, plain(P5, "2026-02-16", ratio, lot).determinedTax]).toEqual([tax, tax]);
  });

  it("미등기는 비사업용 연혁과 무관하게 전부 공제 0 · 70%", () => {
    const lot = { acq: "2003-01-01", cost: 100_000_000 };
    for (const tr of ["2015-06-01", "2016-06-01"])
      for (const ratio of [0.8, 1]) {
        const r = parcel(P5, tr, ratio, [lot], { isUnregistered: true });
        expect([r.determinedTax, r.longTermHoldingDeduction]).toEqual([280_000_000, 0]);
        expect(r.nblPartLthd).toBeUndefined();
        expect(plain(P5, tr, ratio, lot, { isUnregistered: true }).determinedTax).toBe(280_000_000);
      }
  });
});

describe("MN-2 필지마다 취득일·차익이 다른 경우 = 필지 × 파트를 별 자산으로 쪼갠 계산", () => {
  const cases: [string, string, number, Lot[]][] = [
    ["보유연수가 다른 필지(30%·10%)", "2015-06-01", 0.8, [{ acq: "2003-01-01", cost: 50_000_000 }, { acq: "2008-01-01", cost: 100_000_000 }]],
    ["2016년 양도(기산 단서) — 보유연수가 다른 필지", "2016-06-01", 0.4, [{ acq: "2003-01-01", cost: 50_000_000 }, { acq: "2008-01-01", cost: 100_000_000 }]],
    ["한 필지 차손", "2015-06-01", 0.8, [{ acq: "2003-01-01", cost: 50_000_000 }, { acq: "2003-01-01", cost: 300_000_000 }]],
    ["차손이 그 밖의 파트 소득을 모두 없앤다", "2015-06-01", 0.8, [{ acq: "2003-01-01", cost: 50_000_000 }, { acq: "2003-01-01", cost: 420_000_000 }]],
  ];
  it.each(cases)("%s", (_n, tr, ratio, lots) => {
    const r = parcel(P5, tr, ratio, lots);
    const oracle = aggregate(cards(P5, tr, ratio, lots), tr);
    expect(oracle.determinedTax).toBeGreaterThan(0);
    expect(r.determinedTax).toBe(oracle.determinedTax);
    const share = r.nblPartLthd!.netShare!;
    expect(share.numerator).toBeLessThanOrEqual(share.denominator);
    // 함께 양도 집계도 같은 몫을 쓴다
    const other = land({ transferPrice: 400_000_000, acquisitionPrice: 300_000_000, acquisitionDate: d("2004-01-01"), transferDate: d(tr) });
    const bundled = aggregate([parcelInput(P5, tr, ratio, lots), other], tr);
    expect(bundled.determinedTax).toBe(aggregate([...cards(P5, tr, ratio, lots), other], tr).determinedTax);
  });
});

describe("MN-3 산식 표시", () => {
  const lots = [{ acq: "2003-01-01", cost: 50_000_000 }, { acq: "2003-01-01", cost: 50_000_000 }];
  const step = (r: ReturnType<typeof parcel>, label: string) => r.steps.find((s) => s.label === label)!.formula;
  it("부분 비사업용 — 필지 공제 근거와 산출세액 파트 분리를 적는다", () => {
    const r = parcel(P5, "2015-06-01", 0.8, lots);
    expect(step(r, "[필지 1] 장특공제")).toContain("비사업용 파트 양도차익 160,000,000 × 0%");
    expect(step(r, "[필지 1] 장특공제")).toContain("그 밖의 파트 양도차익 40,000,000 × 30%");
    expect(step(r, "장기보유특별공제 합계")).toBe("필지별 합산 — 비사업용 파트 0 + 그 밖의 파트 24,000,000 = 24,000,000");
    expect(step(r, "산출세액")).toContain("비사업용 132,810,000 + 그 외 7,680,000");
  });
  it("2016년 양도 전량 비사업용 — 2016.1.1. 기산을 적는다", () => {
    expect(step(parcel(P5, "2016-06-01", 1, lots), "[필지 1] 장특공제")).toContain("2016-01-01 기산");
  });
  it("비사업용이 아니면 문구가 종전 그대로다", () => {
    const r = parcel(P5, "2015-06-01", 0, lots);
    expect([step(r, "[필지 1] 장특공제"), step(r, "장기보유특별공제 합계")]).toEqual(["30%", "필지별 합산"]);
    expect(r.parcelDetails!.every((p) => p.lthdBasis === undefined)).toBe(true);
  });
});
