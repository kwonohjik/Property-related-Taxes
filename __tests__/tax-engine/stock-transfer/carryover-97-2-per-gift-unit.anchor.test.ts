/**
 * §97의2②3호 — 증여 건별 판정 (ST-28 · 결정 Q-9) · 승계 여부 문구(ST-35) · 비교표 값(ST-37)
 *
 * 종전에는 한 종목의 이월과세 매수 건이 한꺼번에 켜지고 꺼져, 같은 증여를 두 종목으로 나눠 넣은 결과와 세액이 달랐다.
 * 비상장 비대주주·중소기업 아님(20%), 증여 2025-08-04 · 양도 2026-04-20. 손계산은 설계서 §3.5.
 */
import { describe, it, expect } from "vitest";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { countCarryoverUnits } from "@/lib/tax-engine/stock-transfer/stock-carryover-units";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import type { AcquisitionLot, StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { FOREIGN_CARRYOVER } from "./foreign-carryover-97-2-fixtures";
import { D, carryover, stock } from "./carryover-97-2-fixtures";

const gift = (shareCount: number, donor: number | undefined, valuation: number, o: Partial<AcquisitionLot> = {}): AcquisitionLot => ({
  acquisitionDate: D("2025-08-04"),
  shareCount,
  perShareAcquisitionPrice: valuation,
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: D("2015-03-02"),
  donorAcquisitionPrice: donor,
  donorRelation: "spouse",
  donorDeceased: false,
  ...o,
});

const item = (lots: AcquisitionLot[], sale: number, o: Partial<StockTransferInput> = {}): StockTransferInput => {
  const shareCount = o.shareCount ?? lots.reduce((s, l) => s + l.shareCount, 0);
  return stock({
    marketType: "unlisted",
    isMajorShareholder: false,
    selfShareRatio: 0.001,
    selfMarketCap: 1_000_000,
    priorYearEndDate: D("2025-12-31"),
    acquisitionDate: D("2025-08-04"),
    transferDate: D("2026-04-20"),
    perShareTransferPrice: sale,
    acquisitionLots: lots,
    transferLots: [{ transferDate: D("2026-04-20"), shareCount, perShareTransferPrice: sale }],
    costAllocationMethod: "fifo",
    ...o,
    shareCount,
  });
};

const S1 = { lots: [gift(500, 10_000, 40_000), gift(500, 65_000, 40_000)], sale: 100_000, tax: 14_500_000 };
const S2 = { lots: [gift(1_000, 20_000, 60_000), gift(1_000, 85_000, 60_000)], sale: 90_000, tax: 19_500_000 };

describe("한 종목의 증여 건마다 적용 여부를 정한다", () => {
  for (const [name, s] of [["S1", S1], ["S2", S2]] as const) {
    for (const method of ["fifo", "moving_avg"] as const) {
      it(`${name} ${method} — 한 종목 = 두 종목 = ${s.tax.toLocaleString("ko-KR")} (종전 12,000,000 / 14,500,000)`, () => {
        const one = calculateStockTransferTax(item(s.lots, s.sale, { costAllocationMethod: method }));
        const two = calculateStockTransferTaxAggregate(s.lots.map((l) => item([l], s.sale, { costAllocationMethod: method })));
        const reversed = calculateStockTransferTax(item([...s.lots].reverse(), s.sale, { costAllocationMethod: method }));
        expect(one.finalTax).toBe(s.tax);
        expect(two.totalFinalTax).toBe(s.tax);
        expect(reversed.finalTax).toBe(s.tax);
        expect(one.carryoverDetail?.outcome).toBe("applied");
        expect(one.carryoverDetail?.units?.map((u) => u.outcome)).toEqual(["applied", "excluded"]);
        expect(reversed.carryoverDetail?.units?.map((u) => u.outcome)).toEqual(["excluded", "applied"]);
      });
    }
  }

  it("S1 건별 비교값 — 그 건만 켜고 끈 전체 결정세액 · 매수 건 정보 · 안내 문구", () => {
    const r = calculateStockTransferTax(item(S1.lots, S1.sale));
    const d = r.carryoverDetail!;
    expect(d.filingUnitCount).toBe(2);
    expect(d.figures).toBeUndefined();
    expect(d.units![0]).toMatchObject({ lotIndex: 0, shareCount: 500, soldShares: 500, appliedTotalTax: 14_500_000, excludedTotalTax: 11_500_000, priceInherited: true });
    expect(d.units![1]).toMatchObject({ lotIndex: 1, appliedTotalTax: 12_000_000, excludedTotalTax: 14_500_000, donorAcquisitionPricePerShare: 65_000, giftDateValuationPerShare: 40_000 });
    expect(d.units![1].figures).toEqual({ applied: { donorCapex: 0, giftTax: 0, rates: [0.2] }, excluded: { rates: [0.2] } });
    expect(r.warnings.join()).toContain("증여 건 2건 중 1건에 적용했습니다");
  });

  it("건별 자본적지출·증여세 상당액은 그 건을 켜서 늘어난 금액이다", () => {
    const r = calculateStockTransferTax(
      item([gift(500, 10_000, 40_000, { donorCapitalExpenditure: 1_000_000 }), gift(500, 65_000, 40_000, { donorGiftTaxAmount: 2_000_000, donorGiftTaxableValue: 20_000_000 })], 100_000),
    );
    const [a, b] = r.carryoverDetail!.units!;
    expect(a.figures.applied).toMatchObject({ donorCapex: 1_000_000, giftTax: 0 });
    expect(b.outcome).toBe("excluded");
    expect(b.figures.applied).toMatchObject({ donorCapex: 0, giftTax: 2_000_000 });
    expect(r.carryoverDetail).toMatchObject({ donorCapexIncluded: 1_000_000, giftTaxIncluded: 0 });
  });

  it("증여 건이 하나면 종전과 같다 — 단건 입력과 같은 세액·판정", () => {
    const lot = gift(1_000, 20_000, 60_000);
    const r = calculateStockTransferTax(item([lot], 90_000));
    const single = calculateStockTransferTax(
      item([], 90_000, { ...carryover({ donorAcquisitionPrice: 20_000, donorAcquisitionDate: lot.donorAcquisitionDate }), marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1_000_000, shareCount: 1_000, acquisitionDate: D("2025-08-04"), transferDate: D("2026-04-20"), perShareTransferPrice: 90_000, perShareAcquisitionPrice: 60_000, acquisitionLots: undefined, transferLots: undefined, costAllocationMethod: undefined }),
    );
    expect(r.finalTax).toBe(13_500_000); // (70,000,000 − 2,500,000) × 20%
    expect(single.finalTax).toBe(13_500_000);
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", appliedTotalTax: 13_500_000, excludedTotalTax: 5_500_000, filingUnitCount: 1 });
    expect(r.carryoverDetail?.figures).toEqual(single.carryoverDetail?.figures);
  });

  it("증여 후 1년이 지난 건만 있으면 비교하지 않고 「요건 미충족」이다", () => {
    const old = gift(1_000, 20_000, 60_000, { acquisitionDate: D("2025-01-10") });
    const r = calculateStockTransferTax(item([old], 90_000));
    expect(countCarryoverUnits([item([old], 90_000)])).toBe(0);
    expect(r.finalTax).toBe(5_500_000);
    expect(r.carryoverDetail).toMatchObject({ outcome: "excluded", appliedTotalTax: 0, excludedTotalTax: 0 });
    expect(r.warnings.join()).not.toContain("승계");
  });

  it("팔지 않은 증여 건은 비교표에 없고, 판 증여 건이 배제되면 종목도 배제다", () => {
    const lots = [gift(500, 65_000, 40_000), gift(500, 10_000, 40_000, { acquisitionDate: D("2025-09-01") })];
    const r = calculateStockTransferTax(item(lots, 100_000, { shareCount: 500 }));
    expect(r.carryoverDetail?.outcome).toBe("excluded");
    expect(r.carryoverDetail?.units?.map((u) => u.lotIndex)).toEqual([0]);
    expect(r.carryoverDetail?.filingUnitCount).toBe(1);
    const buyFirst = [{ ...gift(500, undefined, 40_000), acquisitionCause: "purchase" as const, donorAcquisitionDate: undefined }, lots[1]];
    expect(calculateStockTransferTax(item(buyFirst, 100_000, { shareCount: 500 })).carryoverDetail).toBeUndefined();
  });

  it("11건이면 계산하지 않는다 — TaxCalculationError(route 422)", () => {
    const eleven = item(Array.from({ length: 11 }, () => gift(100, 10_000, 40_000)), 100_000);
    expect(() => calculateStockTransferTax(eleven)).toThrow(TaxCalculationError);
    expect(() => calculateStockTransferTax(eleven)).toThrow("이월과세를 비교할 증여 건이 11건입니다. 10건까지만 계산할 수 있습니다.");
    expect(calculateStockTransferTax(item(Array.from({ length: 10 }, () => gift(100, 10_000, 40_000)), 100_000)).finalTax).toBe(17_500_000);
  });

  it("국내 매수 건 + 국외 종목 — 신고 전체에서 함께 센다", () => {
    const foreign = { ...FOREIGN_CARRYOVER, transferDate: D("2026-12-02") };
    const inputs = [item(S1.lots, S1.sale, { filingType: "final" }), foreign];
    expect(countCarryoverUnits(inputs)).toBe(3);
    const agg = calculateStockTransferTaxAggregate(inputs);
    expect(agg.items[0].carryoverDetail?.units?.map((u) => u.outcome)).toEqual(["applied", "excluded"]);
    expect(agg.items.map((i) => i.carryoverDetail?.filingUnitCount)).toEqual([3, 3]);
    // (45,000,000 + 30,000,000 + 250,000,000 − 2,500,000) × 20%
    expect(agg.totalFinalTax).toBe(64_500_000);
  });

  it("증여세 상당액 한도도 증여 건마다다(영 §163의2② 후단 · 결정 Q-23) — 한 종목 = 두 종목 = 5,500,000", () => {
    const g = gift(1_000, 45_000, 60_000, { donorGiftTaxAmount: 8_000_000, donorGiftTaxableValue: 60_000_000 });
    const buy: AcquisitionLot = { acquisitionDate: D("2024-01-02"), shareCount: 1_000, perShareAcquisitionPrice: 20_000, acquisitionCause: "purchase" };
    // 종전 4,900,000(종목 한도 35,000,000) → 건별 한도 5,000,000만 산입: (0 + 30,000,000 − 2,500,000) × 20%
    expect(calculateStockTransferTax(item([g, buy], 50_000)).finalTax).toBe(5_500_000);
    expect(calculateStockTransferTaxAggregate([item([g], 50_000), item([buy], 50_000, { acquisitionDate: D("2024-01-02") })]).totalFinalTax).toBe(5_500_000);
  });
});

describe("ST-35 — 증여자 취득가액을 쓰지 않았으면 「승계」라고 쓰지 않는다", () => {
  const sme = (o: Partial<StockTransferInput>) => calculateStockTransferTax(carryover({ isSmallMediumEnterprise: true, ...o }));
  const NOTICE = "증여자 취득가액이 입력되지 않아 취득가액은 증여받은 날의 평가액으로 계산했고, 세율 보유기간은 증여자 취득일부터 계산합니다(§104②2호).";
  it.each([
    ["증여자 단가 빈칸", { donorAcquisitionPrice: undefined }],
    ["매매사례인데 사례가 빈칸", { donorAcquisitionPrice: undefined, donorAcquisitionMethod: "sale_case" as const }],
    ["매수 건 단가 빈칸", { ...{ acquisitionCause: "purchase" as const }, acquisitionLots: [gift(10_000, undefined, 80_000, { acquisitionDate: D("2025-06-01") })], transferLots: [{ transferDate: D("2025-12-01"), shareCount: 10_000, perShareTransferPrice: 100_000 }], costAllocationMethod: "fifo" as const }],
  ])("%s → 평가액 800,000,000 · 39,500,000 · 새 문구", (_, o) => {
    const r = sme(o);
    expect(r.acquisitionPrice).toBe(800_000_000);
    expect(r.finalTax).toBe(39_500_000);
    expect(r.carryoverDetail).toMatchObject({ outcome: "applied", priceInherited: false, appliedTotalTax: 39_500_000, excludedTotalTax: 39_500_000 });
    expect(r.warnings.join()).toContain(NOTICE);
    expect(r.warnings.join()).not.toContain("승계");
  });
  it("증여자 단가가 있으면 종전 문구다", () => {
    const r = sme({});
    expect(r.acquisitionPrice).toBe(300_000_000);
    expect(r.carryoverDetail?.priceInherited).toBe(true);
    expect(r.warnings.join()).toContain("취득가액을 증여자 취득 당시 금액으로 승계하고");
  });
});

describe("ST-37 — 배제돼도 비교표의 「적용」 열이 그 세액을 설명한다", () => {
  const input = carryover({
    marketType: "kospi",
    perShareTransferPrice: 50_000,
    perShareAcquisitionPrice: 20_000,
    donorAcquisitionPrice: 15_000,
    donorCapitalExpenditure: 30_000_000,
    giftTaxAmount: 40_000_000,
    transferredAssetValue: 200_000_000,
    giftTaxableValue: 200_000_000,
  });
  it("적용 30,000,000 · 40,000,000 · 20% · 55,500,000 / 미적용(채택) 30% · 89,250,000", () => {
    const r = calculateStockTransferTax(input);
    expect(r.finalTax).toBe(89_250_000);
    expect(r.carryoverDetail).toMatchObject({
      outcome: "excluded",
      appliedTotalTax: 55_500_000,
      excludedTotalTax: 89_250_000,
      donorCapexIncluded: 0, // 채택한 계산에 들어간 금액이라는 뜻은 그대로다
      giftTaxIncluded: 0,
      figures: { applied: { donorCapex: 30_000_000, giftTax: 40_000_000, rates: [0.2] }, excluded: { rates: [0.3] } },
    });
  });
  it("같은 값을 매수 건으로 넣어도 같다", () => {
    const r = calculateStockTransferTax(
      stock({
        marketType: "kospi",
        perShareTransferPrice: 50_000,
        acquisitionLots: [gift(10_000, 15_000, 20_000, { acquisitionDate: D("2025-06-01"), donorCapitalExpenditure: 30_000_000, donorGiftTaxAmount: 40_000_000, donorGiftTaxableValue: 200_000_000 })],
        transferLots: [{ transferDate: D("2025-12-01"), shareCount: 10_000, perShareTransferPrice: 50_000 }],
        costAllocationMethod: "fifo",
      }),
    );
    expect(r.finalTax).toBe(89_250_000);
    const figures = { applied: { donorCapex: 30_000_000, giftTax: 40_000_000, rates: [0.2] }, excluded: { rates: [0.3] } };
    expect(r.carryoverDetail?.figures).toEqual(figures);
    expect(r.carryoverDetail?.units?.[0].figures).toEqual(figures);
  });
  it("국외 배제 — 단건 결과와 합산 카드가 같은 값을 싣는다", () => {
    const f = { ...FOREIGN_CARRYOVER, donorPerShareAcquisitionPriceForeign: 700, donorCapitalExpenditureForeign: 100_000, donorCapitalExpenditureExchangeRate: 1_250 };
    const r = calculateStockTransferTax(f);
    expect(r.carryoverOutcome).toBe("excluded");
    expect(r.carryoverDonorCapexKrw).toBe(0);
    expect(r.carryoverComparisonFigures).toEqual({ applied: { donorCapex: 125_000_000, giftTax: 0, rates: [0.2] }, excluded: { rates: [0.2] } });
    expect(calculateStockTransferTaxAggregate([f]).items[0].carryoverDetail?.figures).toEqual(r.carryoverComparisonFigures);
  });
});
