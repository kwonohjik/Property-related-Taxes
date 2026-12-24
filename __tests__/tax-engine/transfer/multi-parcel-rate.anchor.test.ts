/**
 * anchor — 다필지 필지별 세율(엔진 · mock 세율 · 사용자 결정 2026-12-24)
 *
 * 종전: 한 자산의 세율을 가장 이른 필지 취득일 하나로 정했다 — 6개월 보유 필지에도 기본세율이 붙었다(113,860,000 → 142,510,000).
 * 독립 검산: 필지(× 비사업용분 / 그 밖의 부분)를 별 자산 카드로 나눠 다건 엔진에 넣은 값.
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
const land = (o: O): TransferTaxInput =>
  baseTransferInput({ propertyType: "land", isOneHousehold: false, householdHousingCount: 0, residencePeriodMonths: 0, ...o } as O);
interface Lot { acq: string; cost: number; area?: number }
const areaOf = (l: Lot) => l.area ?? 100;
const nblOf = (ratio: number): O => (ratio === 0 ? { isNonBusinessLand: false } : ratio === 1 ? { isNonBusinessLand: true } : { isNonBusinessLand: true, nonBusinessLandAreaRatio: ratio });

const parcels = (price: number, tr: string, ratio: number, lots: Lot[], o: O = {}) =>
  land({
    transferPrice: price, acquisitionPrice: 0, acquisitionDate: d(lots.map((l) => l.acq).sort()[0]), transferDate: d(tr), ...nblOf(ratio),
    parcels: lots.map((l, i) => ({ id: `p${i}`, acquisitionDate: d(l.acq), acquisitionMethod: "actual" as const, acquisitionPrice: l.cost, acquisitionArea: areaOf(l), transferArea: areaOf(l), expenses: 0 })),
    ...o,
  });
const cards = (price: number, tr: string, ratio: number, lots: Lot[], o: O = {}) => {
  const total = lots.reduce((s, l) => s + areaOf(l), 0);
  return lots.flatMap((l) => {
    const t = (price * areaOf(l)) / total;
    const nT = Math.floor(t * ratio), nA = Math.floor(l.cost * ratio);
    return ([[true, nT, nA], [false, t - nT, l.cost - nA]] as const)
      .filter(([, tp]) => tp > 0)
      .map(([nbl, tp, ap]) => land({ isNonBusinessLand: nbl, transferPrice: tp, acquisitionPrice: ap, acquisitionDate: d(l.acq), transferDate: d(tr), ...o }));
  });
};
const single = (x: TransferTaxInput) => calculateTransferTax(x, rates);
const aggregate = (items: TransferTaxInput[], tr: string) =>
  calculateTransferTaxAggregate(
    { properties: items.map((x, i) => ({ ...x, propertyId: `c${i}`, propertyLabel: `c${i}` })) as unknown as TransferTaxItemInput[], taxYear: Number(tr.slice(0, 4)), annualBasicDeductionUsed: 0 },
    rates,
  );
const TR = "2026-02-16";
const P5 = 500_000_000;
const SHORT: Lot = { acq: "2025-08-01", cost: 60_000_000, area: 60 };
const LONG: Lot = { acq: "2010-01-01", cost: 40_000_000, area: 40 };
const step = (r: ReturnType<typeof single>, label: string) => r.steps.find((s) => s.label === label)!.formula;

describe("MR-1 단기 필지 + 장기 필지", () => {
  const r = single(parcels(P5, TR, 0, [SHORT, LONG]));
  it("필지마다 자기 취득일로 세율 — 손계산 237,500,000 × 50% + (112,000,000 × 35% − 15,440,000)", () => {
    expect(r.determinedTax).toBe(118_750_000 + 23_760_000);
    expect(r.localIncomeTax).toBe(14_251_000);
    expect(r.longTermHoldingDeduction).toBe(48_000_000); // 장특은 종전에도 필지별 — 1.6억 × 30%
  });
  it("필지 순서를 바꿔도 같다", () => {
    expect(single(parcels(P5, TR, 0, [LONG, SHORT])).determinedTax).toBe(142_510_000);
  });
  it("산식과 필지 카드에 필지별 세율을 적는다", () => {
    expect(step(r, "산출세액")).toContain("필지별 세율(소득세법 §104⑤2호): 필지 1 50% 118,750,000 + 필지 2 35% 23,760,000");
    expect(r.parcelDetails!.map((p) => p.rateBasis)).toEqual(["보유 1년 미만 — 50%", "보유 2년 이상 — 기본세율"]);
    expect(r.splitPartRateClauses!.map((c) => c.rateClause)).toEqual(["104-1-3", "104-1-1"]);
  });
});

describe("MR-2 세율 판정이 같은 필지는 종전 자산 단위 계산 그대로다", () => {
  it.each([
    ["취득일이 달라도 모두 2년 이상", 0, [{ acq: "2015-01-01", cost: 60_000_000 }, LONG]],
    ["비사업용 · 모두 중과 배제 구간", 1, [{ acq: "2011-01-01", cost: 60_000_000 }, LONG]],
    ["모두 1년 미만", 0, [SHORT, { ...LONG, acq: "2025-06-01" }]],
  ] as [string, number, Lot[]][])("%s", (_n, ratio, lots) => {
    const r = single(parcels(P5, TR, ratio, lots));
    expect([r.parcelRateParts, r.splitPartRateClauses, r.parcelDetails![0].rateBasis]).toEqual([undefined, undefined, undefined]);
    expect(r.determinedTax).toBe(aggregate(cards(P5, TR, ratio, lots), TR).determinedTax);
  });
  it("세율이 필지 취득일로 정해지지 않는 자산 — 미등기 70% · 수동 지정", () => {
    const un = single(parcels(P5, TR, 0, [SHORT, LONG], { isUnregistered: true }));
    expect([un.determinedTax, un.parcelRateParts]).toEqual([280_000_000, undefined]);
    const manual = single(parcels(P5, TR, 0, [SHORT, LONG], { manualHoldingPeriodOverride: "progressive" }));
    expect([manual.determinedTax, manual.parcelRateParts]).toEqual([113_860_000, undefined]);
  });
  it("상속 토지는 피상속인 취득일(§104②1호)이 기산일이라 상속개시일이 늦어도 갈리지 않는다", () => {
    const inh: O = { acquisitionCause: "inheritance", decedentAcquisitionDate: d("1990-01-01") };
    const r = single(parcels(P5, TR, 0, [SHORT, { ...LONG, acq: "2025-08-01" }], inh));
    expect(r.parcelRateParts).toBeUndefined();
    expect(r.rateClause).toBe("104-1-1");
  });
});

describe("MR-3 비사업용 중과 배제(2009.3.16.~2012.12.31. 취득)도 필지별로 본다", () => {
  const lots: Lot[] = [{ acq: "2015-01-01", cost: 60_000_000, area: 60 }, LONG];
  it("2015년 필지에는 중과가 붙는다(종전 255,834,000 — 2010년 필지 때문에 전부 빠졌다)", () => {
    const big: Lot[] = [{ ...lots[0], area: 90 }, { ...LONG, area: 10 }];
    const r = single(parcels(1_000_000_000, TR, 1, big));
    // (8.4억 × 78% − 250만) × 52% − 35,940,000 + (6천만 × 70% × 15% − 1,260,000)
    expect(r.determinedTax).toBe(303_464_000 + 5_040_000);
    expect(r.determinedTax).toBe(aggregate(cards(1_000_000_000, TR, 1, big), TR).determinedTax);
    expect([r.surchargeType, r.surchargeRate]).toEqual(["non_business_land", 0.1]);
    expect(r.parcelDetails!.map((p) => p.rateBasis)).toEqual(["보유 2년 이상 — 비사업용 토지 세율", "보유 2년 이상 — 기본세율(2009.3.16.~2012.12.31. 취득 — 비사업용 토지 중과 배제)"]);
  });
  it("일부만 비사업용이면 필지 × 부분으로 나눈다", () => {
    const r = single(parcels(P5, TR, 0.8, lots));
    expect(r.parcelRateParts!.map((p) => p.label)).toEqual(["필지 1 비사업용분", "필지 1·2 그 밖의 부분", "필지 2 비사업용분"]);
    expect(r.determinedTax).toBe(aggregate(cards(P5, TR, 0.8, lots), TR).determinedTax);
  });
});

describe("MR-4 격자 — 필지를 별 자산 카드로 나눈 계산과 같다(단건 · 함께 양도 양 순서 · 지방소득세)", () => {
  const ACQ: Record<string, string[]> = {
    [TR]: ["2025-08-01", "2024-06-01", "2010-06-01", "2015-01-01"],
    "2018-06-01": ["2018-01-01", "2017-01-01", "2010-06-01", "2014-01-01"],
    "2015-06-01": ["2015-01-01", "2014-01-01", "2011-01-01", "2003-01-01"],
  };
  for (const [tr, dates] of Object.entries(ACQ))
    it.each([0, 0.4, 1])(`${tr} 양도 · 비사업용 %s`, (ratio) => {
      const other = land({ transferPrice: 400_000_000, acquisitionPrice: 300_000_000, acquisitionDate: d("2004-01-01"), transferDate: d(tr) });
      let parted = 0;
      for (const a of dates) for (const b of dates) {
        if (a >= b) continue;
        for (const [ca, cb] of [[20e6, 90e6], [340e6, 20e6], [90e6, 340e6]]) {
          const lots = [{ acq: a, cost: ca }, { acq: b, cost: cb }];
          const x = parcels(P5, tr, ratio, lots), c = cards(P5, tr, ratio, lots);
          const one = single(x), oracle = aggregate(c, tr), id = JSON.stringify(lots);
          expect([one.determinedTax, one.localIncomeTax], id).toEqual([oracle.determinedTax, oracle.localIncomeTax]);
          const bundled = aggregate([...c, other], tr);
          for (const items of [[x, other], [other, x]]) {
            const r = aggregate(items, tr);
            expect([r.determinedTax, r.localIncomeTax], id).toEqual([bundled.determinedTax, bundled.localIncomeTax]);
            // 세율군 표시 — 군별 과세표준 합 = 전체 과세표준, 0원 군이 서지 않는다
            expect(r.groupTaxes.reduce((s, g) => s + g.groupIncomeAmount - g.groupBasicDeduction, 0), id).toBe(r.taxBase);
          }
          if (one.parcelRateParts) parted++;
        }
      }
      expect(parted).toBeGreaterThan(0);
    });
});

describe("MR-5 필지 차손 · 감면", () => {
  it("차손 필지는 다른 필지에서 공제하고 산식에 필지 이름을 적는다", () => {
    const lots = [{ ...SHORT, cost: 400_000_000 }, LONG];
    const r = single(parcels(P5, TR, 0, lots));
    expect(r.determinedTax).toBe(aggregate(cards(P5, TR, 0, lots), TR).determinedTax);
    expect(step(r, "산출세액")).toContain("필지 1 양도차손 100,000,000을 필지 2 양도소득금액에서 공제");
  });
  it("함께 양도 통산 표도 필지 이름으로 적는다", () => {
    const other = land({ transferPrice: 400_000_000, acquisitionPrice: 300_000_000, acquisitionDate: d("2004-01-01"), transferDate: d(TR) });
    const r = aggregate([parcels(P5, TR, 0, [{ ...SHORT, cost: 400_000_000 }, LONG]), other], TR);
    expect([...new Set(r.lossOffsetTable.map((x) => x.fromPart))]).toEqual(["필지 1"]);
  });
  it("§69 자경감면(전부 감면대상) — 함께 양도에서 호가 다른 필지로 나뉘어도 카드로 나눈 계산과 같다", () => {
    const farm: O = { reductions: [{ type: "self_farming", farmingYears: 10 }] as unknown as TransferTaxInput["reductions"] };
    const lots = [{ ...SHORT, acq: "2025-03-01" }, LONG];
    const other = land({ transferPrice: 400_000_000, acquisitionPrice: 300_000_000, acquisitionDate: d("2004-01-01"), transferDate: d(TR) });
    const r = aggregate([parcels(P5, TR, 0, lots, farm), other], TR);
    const oracle = aggregate([...cards(P5, TR, 0, lots, farm), other], TR);
    expect(oracle.reductionAmount).toBeGreaterThan(0);
    expect([r.calculatedTax, r.reductionAmount, r.determinedTax]).toEqual([oracle.calculatedTax, oracle.reductionAmount, oracle.determinedTax]);
  });
});

describe("MR-6 환지 의제 취득일(확정일 다음날)로 1년을 센다", () => {
  // 보유기간은 양끝 날을 모두 센다 — 취득 의제일 2025-02-17 ~ 양도일 2026-02-16이 만 1년이다.
  it.each([["2025-02-16", "보유 1년 이상 2년 미만 — 40%"], ["2025-02-17", "보유 1년 미만 — 50%"]])("확정일 %s", (confirm, text) => {
    const x = parcels(P5, TR, 0, [SHORT, LONG]);
    x.parcels = [{ ...x.parcels![0], useDayAfterReplotting: true, replottingConfirmDate: d(confirm) }, x.parcels![1]];
    expect(single(x).parcelDetails![0].rateBasis).toBe(text);
  });
  it("필지가 하나여도 다음날 기준이다 — 자산 취득일 칸에는 확정일이 온다", () => {
    const x = parcels(P5, TR, 0, [{ acq: "2025-02-17", cost: 100_000_000 }]);
    x.parcels = [{ ...x.parcels![0], useDayAfterReplotting: true, replottingConfirmDate: d("2025-02-17") }];
    expect(single(x).determinedTax).toBe(198_750_000); // 397,500,000 × 50%
  });
});

describe("MR-7 함께 양도 집계 — 기본공제·세율군·감면을 필지 파트 단위로 나눈다", () => {
  const LOTS_250 = (a: string, ca: number, b: string, cb: number): Lot[] => [{ acq: a, cost: ca }, { acq: b, cost: cb }];
  const short24 = land({ transferPrice: 400_000_000, acquisitionPrice: 300_000_000, acquisitionDate: d("2024-09-01"), transferDate: d(TR) }); // 1년 이상 2년 미만 40%
  it("기본공제 250만원 — 50% 필지 소득 200만원 먼저, 나머지 50만원은 40% 자산에서(기본세율 필지가 아니다)", () => {
    const lots = LOTS_250("2025-08-01", 248_000_000, "2010-06-01", 90_000_000);
    const r = aggregate([parcels(P5, TR, 0, lots), short24], TR);
    // 112,000,000 × 35% − 15,440,000 + (100,000,000 − 500,000) × 40%
    expect(r.determinedTax).toBe(23_760_000 + 39_800_000);
    expect(r.determinedTax).toBe(aggregate([...cards(P5, TR, 0, lots), short24], TR).determinedTax);
  });
  it("세율군 표 — 단기 필지는 단기, 장기 필지는 기본세율 줄에 선다", () => {
    const lots = LOTS_250("2025-08-01", 248_000_000, "2010-06-01", 90_000_000);
    const r = aggregate([parcels(P5, TR, 0, lots), short24], TR);
    expect(Object.fromEntries(r.groupTaxes.map((g) => [g.group, g.groupIncomeAmount]))).toEqual({ progressive: 112_000_000, short_term: 102_000_000 });
  });
  it("§77 수용 감면 — 세율이 다른 두 필지의 감면세액을 필지마다 자기 호에서 구한다", () => {
    const lots = LOTS_250("2015-01-01", 248_000_000, "2010-06-01", 90_000_000);
    const red = (cash: number): O => ({ reductions: [{ type: "public_expropriation", cashCompensation: cash, bondCompensation: 0, businessApprovalDate: d("2023-01-01") }] }) as unknown as O;
    const r = aggregate([parcels(P5, TR, 1, lots, red(P5)), short24], TR);
    const oracle = aggregate([...cards(P5, TR, 1, lots, red(P5 / 2)), short24], TR);
    expect([r.determinedTax, r.reductionAmount]).toEqual([59_408_160, 3_601_440]); // (23,760,000 + 249,600) × 15%
    expect([oracle.determinedTax, oracle.reductionAmount]).toEqual([59_408_160, 3_601_440]);
  });
});
