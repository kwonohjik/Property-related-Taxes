/**
 * 회원권 취득 당시 기준시가 산식(소칙 §81③ · 영 부칙 제21301호 §22) — 엔진 anchor.
 * 계획서: docs/00-pm/facility-std-price-substitute.plan.md §5. S1은 교재 사례, 나머지는 산식 확인용 가정이며 기대값은 전부 손계산이다.
 */
import { describe, expect, it } from "vitest";
import { ppiMonthlyX100 } from "@/lib/tax-engine/producer-price-ratio";
import { PPI_MONTHLY_LAST_MONTH } from "@/lib/tax-engine/data/producer-price-index";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { facilityStdPriceMethod } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const d = (s: string) => new Date(s);

/** 교재: 이택스 골프회원권 — 2009.6.1. 취득, 시가표준액 최초 고시 2009.9.1. */
function etax(over: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "other_asset",
    otherAssetKind: "facility_right",
    facilityStdPriceAtTransfer: 250_000_000,
    facilityStdPriceSource: { method: "first_notice", baseAmount: 180_000_000, baseDate: d("2009-09-01") },
    isMajorShareholder: false,
    selfShareRatio: 0,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: d("2026-02-16"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: d("2009-06-01"),
    transferDate: d("2026-02-16"),
    shareCount: 1,
    totalIssuedShares: 1,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: 300_000_000,
    acquisitionMode: "estimated",
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    acqFaceValueOnly: false,
    expenseMode: "estimated",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: d("2026-04-30"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput;
}

const S2: Partial<StockTransferInput> = {
  acquisitionDate: d("2015-03-10"),
  transferTotalPrice: 200_000_000,
  facilityStdPriceAtTransfer: undefined,
  facilityStdPriceSource: { method: "sale_price", baseAmount: 100_000_000, baseDate: d("2010-06-15") },
};
const S3: Partial<StockTransferInput> = {
  acquisitionDate: d("2005-03-02"),
  facilityStdPriceSource: { method: "nts_ratio", baseAmount: 200_000_000, ntsAtAcquisition: 120_000_000, ntsAt2009: 160_000_000 },
};
const S4: Partial<StockTransferInput> = {
  acquisitionDate: d("2000-06-20"),
  transferTotalPrice: 200_000_000,
  facilityStdPriceAtTransfer: 150_000_000,
  facilityStdPriceSource: { method: "non_golf_2009", baseAmount: 100_000_000, baseDate: d("2009-01-01") },
};
const S5: Partial<StockTransferInput> = {
  acquisitionDate: d("1990-03-05"),
  facilityStdPriceSource: { method: "nts_first_notice", baseAmount: 100_000_000, baseDate: d("1998-06-01") },
};
/** 이월과세 — 증여자가 교재의 취득일에 취득 */
const DONOR: Partial<StockTransferInput> = {
  acquisitionCause: "carryover_gift",
  acquisitionDate: d("2024-05-01"),
  donorRelation: "lineal",
  donorAcquisitionDate: d("2009-06-01"),
  donorAcquisitionMethod: "estimated",
  acquisitionMode: "actual",
  expenseMode: "actual",
  acquisitionActualInputMode: "total",
};

describe("생산자물가지수 표", () => {
  it.each([
    [1965, 1, 488],
    [1984, 12, 5029],
    [1985, 12, 5057],
    [2009, 6, 9175],
    [2009, 9, 9342],
    [2026, 10, 12976],
  ])("%i.%i", (y, m, x100) => expect(ppiMonthlyX100(y, m)).toBe(x100));
  it("마지막 달 다음은 값이 없다", () => {
    expect(PPI_MONTHLY_LAST_MONTH).toBe("2026-10");
    expect(ppiMonthlyX100(2026, 11)).toBeUndefined();
    expect(ppiMonthlyX100(1964, 12)).toBeUndefined();
  });
});

describe("산식별 계산", () => {
  it("S1 소칙 §81③1호 — 교재 합계 15,732,660원", () => {
    const r = calculateStockTransferTax(etax());
    expect(r.facilityStdPriceDetail).toMatchObject({
      method: "first_notice",
      subject: "self",
      baseMonth: "2009-09",
      acquisitionMonth: "2009-06",
      indexSource: "table",
      indexBase: 93.42,
      indexAcquisition: 91.75,
      atAcquisition: 176_782_273,
    });
    expect(r.facilityStdPriceDetail?.atTransfer).toBeUndefined();
    expect(r.acquisitionPrice).toBe(212_138_727);
    expect(r.estimatedDeduction).toBe(1_767_822);
    expect(r.taxBase).toBe(83_593_451);
    expect(r.finalTax).toBe(14_302_420);
    expect(r.localIncomeTax).toBe(1_430_240);
  });

  it.each([
    ["S2 소칙 §81③2호", S2, 101_873_633, 128_323_097, 158_776_767, 4_395_670, 439_560],
    ["S3 부칙 §22①", S3, 150_000_000, undefined, 180_000_000, 25_160_000, 2_516_000],
    ["S4 부칙 §22②", S4, 82_849_027, undefined, 110_465_369, 14_929_470, 1_492_940],
    ["S5 부칙 §22③", S5, 69_634_673, undefined, 83_561_607, 61_091_970, 6_109_190],
  ])("%s", (_n, over, atAcq, atTransfer, acq, tax, local) => {
    const r = calculateStockTransferTax(etax(over as Partial<StockTransferInput>));
    expect(r.facilityStdPriceDetail?.atAcquisition).toBe(atAcq);
    expect(r.facilityStdPriceDetail?.atTransfer).toBe(atTransfer);
    expect(r.acquisitionPrice).toBe(acq);
    expect(r.finalTax).toBe(tax);
    expect(r.localIncomeTax).toBe(local);
  });

  it.each(["sale_case", "appraisal"] as const)("S6 %s — 산정값은 개산공제에만 쓴다", (basis) => {
    const r = calculateStockTransferTax(
      etax({ acquisitionMode: "sale_case", facilityEstimateBasis: basis, acquisitionMarketSamplePrice: 210_000_000 }),
    );
    expect(r.acquisitionPrice).toBe(210_000_000);
    expect(r.expenses).toBe(1_767_822);
  });
  it("S6 분양가 산식 + 매매사례 — 양도 당시 지수를 요구하지 않는다", () => {
    const r = calculateStockTransferTax(etax({ ...S2, acquisitionMode: "sale_case", acquisitionMarketSamplePrice: 150_000_000 }));
    expect(r.expenses).toBe(1_018_736);
    expect(r.facilityStdPriceDetail?.atTransfer).toBeUndefined();
  });

  it("S8 취득월과 최초 고시월이 같으면 비율은 1", () => {
    const r = calculateStockTransferTax(
      etax({ acquisitionDate: d("2009-09-01"), facilityStdPriceSource: { method: "first_notice", baseAmount: 180_000_000, baseDate: d("2009-09-15") } }),
    );
    expect(r.facilityStdPriceDetail?.atAcquisition).toBe(180_000_000);
  });

  it("S10 표에 없는 달 — 필요한 달의 지수를 모두 직접 입력값으로 쓰고, 하나라도 없으면 오류", () => {
    const source = { method: "sale_price", baseAmount: 100_000_000, baseDate: d("2010-06-15") } as const;
    const over = { ...S2, transferDate: d("2026-12-10"), filingDate: d("2027-02-28") };
    const r = calculateStockTransferTax(
      etax({ ...over, facilityStdPriceSource: { ...source, manualIndexBase: 100, manualIndexAcquisition: 110.5, manualIndexTransfer: 130.25 } }),
    );
    expect(r.facilityStdPriceDetail).toMatchObject({ indexSource: "manual", atAcquisition: 110_500_000, atTransfer: 130_250_000 });
    expect(() =>
      calculateStockTransferTax(etax({ ...over, facilityStdPriceSource: { ...source, manualIndexTransfer: 130.25 } })),
    ).toThrow(/기준시가를 산식으로/);
  });
});

describe("S9 취득일에 따른 산식", () => {
  it("2009.2.4. 전이면 부칙, 이후면 시행규칙", () => {
    const all = { hasTransferStd: true, isGolf: true, hasNtsAtAcquisition: true };
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-03"), ...all })).toBe("nts_ratio");
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-04"), ...all })).toBe("first_notice");
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-03"), isGolf: false })).toBe("non_golf_2009");
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-03"), isGolf: true, hasNtsAtAcquisition: false })).toBe("nts_first_notice");
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-04"), hasTransferStd: false })).toBe("sale_price");
  });
  it("답이 모자라면 정하지 않는다", () => {
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-04") })).toBeUndefined();
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-03") })).toBeUndefined();
    expect(facilityStdPriceMethod({ acquisitionDate: d("2009-02-03"), isGolf: true })).toBeUndefined();
  });
});

describe("이월과세 — 증여자 취득일 기준", () => {
  it("S7 증여자 취득월 지수로 구하고 비교에 쓴다", () => {
    const r = calculateStockTransferTax(etax({ ...DONOR, acquisitionTotalPrice: 290_000_000 }));
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(r.facilityStdPriceDetail).toMatchObject({ subject: "donor", acquisitionMonth: "2009-06", atAcquisition: 176_782_273 });
    expect(r.acquisitionPrice).toBe(212_138_727);
  });
  it("S14 분양가 산식 + 이월과세", () => {
    const r = calculateStockTransferTax(
      etax({ ...DONOR, ...S2, acquisitionDate: d("2024-05-01"), donorAcquisitionDate: d("2015-03-10"), acquisitionTotalPrice: 190_000_000 }),
    );
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(r.acquisitionPrice).toBe(158_776_767);
  });
  it("S14 이월과세를 적용하지 않게 돼도 비교에 쓴 산정 내역이 남는다", () => {
    const r = calculateStockTransferTax(etax({ ...DONOR, acquisitionTotalPrice: 150_000_000 }));
    expect(r.carryoverDetail?.outcome).not.toBe("applied");
    expect(r.acquisitionPrice).toBe(150_000_000);
    expect(r.facilityStdPriceDetail).toMatchObject({ subject: "donor", atAcquisition: 176_782_273 });
  });
});

describe("S12 합산", () => {
  it("종목마다 산정하고 내역을 남긴다", () => {
    const r = calculateStockTransferTaxAggregate([etax(), etax(S4)]);
    expect(r.items.map((i) => i.acquisitionPrice)).toEqual([212_138_727, 110_465_369]);
    expect(r.items.map((i) => i.facilityStdPriceDetail?.method)).toEqual(["first_notice", "non_golf_2009"]);
  });
  it("이월과세 종목도 합산 입구에서 먼저 산정한다", () => {
    const r = calculateStockTransferTaxAggregate([etax({ ...DONOR, acquisitionTotalPrice: 290_000_000 }), etax(S4)]);
    expect(r.items[0].acquisitionPrice).toBe(212_138_727);
    expect(r.items[0].facilityStdPriceDetail?.subject).toBe("donor");
  });
});

it("산식 입력이 없으면 내역도 없다 — 직접 입력은 그대로", () => {
  const r = calculateStockTransferTax(etax({ facilityStdPriceSource: undefined, facilityStdPriceAtAcquisition: 176_782_273 }));
  expect(r.facilityStdPriceDetail).toBeUndefined();
  expect(r.finalTax).toBe(14_302_420);
});
