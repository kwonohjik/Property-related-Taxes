/**
 * anchor: 양도소득분 개인지방소득세 = 「지방세법」 §103의3 세율 직접 적용 (PR-3 — `transfer-2027-local-income-tax.engine.plan.md`)
 *
 * 지금은 국세와 지방의 중과 가산율이 같아(지방 = 국세의 1/10) 「소득세 × 10%」와 값이 같다. 그래서 **국세 가산율만** 바꿔 넣는다:
 *   · 다주택 — 소득세법(2026.12.22. 공포) §104⑨ 2027년 완화 +5/+10%p를 `resolveSurchargeAddonRate`에 주입
 *   · 비사업용 — 2028년 +20%p를 세율표에 주입
 * 지방세법은 그대로이므로 **과세표준이 같으면 지방소득세가 주입 전과 같아야** 한다. 경로 하나라도 「소득세 × 10%」로 남아 있으면 여기서 깨진다.
 * 절대값은 과세표준에서 손으로 계산했다(§55① 누진 + 가산).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const relief = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/tax-engine/data/multi-house-surcharge-rate-history", async (orig) => {
  const m = await orig<typeof import("@/lib/tax-engine/data/multi-house-surcharge-rate-history")>();
  return {
    ...m,
    resolveSurchargeAddonRate: (d: Date, t: "multi_house_2" | "multi_house_3plus") =>
      relief.on ? (t === "multi_house_2" ? 0.05 : 0.1) : m.resolveSurchargeAddonRate(d, t, undefined),
  };
});

import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { calcTaxWithLocal } from "@/lib/tax-engine/transfer-tax-rate-calc";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { buildTotalTax, type MixedUseRatePart } from "@/lib/tax-engine/transfer-tax-mixed-use-totals";
import { resolveLocalIncomeTax } from "@/lib/tax-engine/transfer-local-income-tax";
import { resolveLocalSurchargeAddonRate } from "@/lib/tax-engine/data/local-surcharge-rate-history";
import { MULTI_HOUSE_SURCHARGE_RATE_HISTORY } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { case44RedevelopmentInfo } from "@/__tests__/tax-engine/transfer-tax/redevelopment/_helpers";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
/** 비사업용 토지 국세 가산율만 바꾼 세율표 */
const nblRates = (additionalRate: number) => {
  const m = makeMockRates();
  const e = m.get("transfer:surcharge:_default")!;
  const t = e.rateTable as Record<string, unknown>;
  m.set("transfer:surcharge:_default", { ...e, rateTable: { ...t, non_business_land: { additionalRate } } } as typeof e);
  return m;
};
const nbl28 = nblRates(0.2);
afterEach(() => {
  relief.on = false;
});
const withRelief = <T,>(f: () => T): T => {
  relief.on = true;
  try {
    return f();
  } finally {
    relief.on = false;
  }
};

const house2 = (o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
    householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0, ...o,
  });
const land = (o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    propertyType: "land", transferDate: D("2028-06-01"), acquisitionDate: D("2026-12-01"), transferPrice: 202_500_000, acquisitionPrice: 0,
    householdHousingCount: 0, isOneHousehold: false, residencePeriodMonths: 0, isNonBusinessLand: true, ...o,
  });

describe("leaf — 과세표준 4억 9,750만원 (계획서 §3.4 표 5건)", () => {
  const parsed = parseRatesFromMap(rates);
  const base = 497_500_000;
  const local = (r: ReturnType<typeof calcTaxWithLocal>) =>
    resolveLocalIncomeTax({ localBasisTax: r.local.calculatedTax, determinedTax: r.calculatedTax, reductionAmount: 0, localReducible: 0 }).localIncomeTax;
  // 누진 = 497,500,000 × 40% − 25,940,000 = 173,060,000
  it.each([
    [2, "2주택 +5", 197_935_000, 27_256_000],
    [3, "3주택 +10", 222_810_000, 32_231_000],
  ] as const)("2027년 완화 %i주택(%s): 국세 %i · 지방 %i", (count, _l, national, expected) => {
    const r = withRelief(() => calcTaxWithLocal(base, parsed, house2({ householdHousingCount: count })));
    expect(r.calculatedTax).toBe(national);
    expect(local(r)).toBe(expected);
  });
  it("2028년 비사업용 +20%p: 국세 272,560,000 · 지방 22,281,000 (10%면 27,256,000 — 과대)", () => {
    const r = calcTaxWithLocal(base, parseRatesFromMap(nbl28), land({ acquisitionDate: D("2015-01-01") }));
    expect(r.calculatedTax).toBe(272_560_000);
    expect(local(r)).toBe(22_281_000);
  });
  it("지방 가산율 표 = 개정 전 국세 표 (전 시행일)", () => {
    for (const d of ["2018-03-31", "2018-04-01", "2021-05-31", "2021-06-01", "2027-06-01"]) {
      const tier = MULTI_HOUSE_SURCHARGE_RATE_HISTORY.find((t) => D(d) >= D(t.from));
      expect(resolveLocalSurchargeAddonRate(D(d), "multi_house_2", undefined)).toBe(tier?.multi_house_2 ?? null);
      expect(resolveLocalSurchargeAddonRate(D(d), "multi_house_3plus", undefined)).toBe(tier?.multi_house_3plus ?? null);
    }
  });
});

describe("단건 — 국세 가산율만 바뀌면 지방소득세는 그대로다", () => {
  /** 주입 전후 과세표준이 같고, 국세는 바뀌고, 지방소득세는 같다. */
  const check = (before: ReturnType<typeof calculateTransferTax>, after: ReturnType<typeof calculateTransferTax>) => {
    expect(after.taxBase).toBe(before.taxBase);
    expect(after.determinedTax).not.toBe(before.determinedTax);
    expect(before.localIncomeTaxDetail).toBeUndefined();
    expect(before.localIncomeTax).toBe(Math.floor(before.determinedTax / 10));
    expect(after.localIncomeTax).toBe(before.localIncomeTax);
    expect(after.localIncomeTaxDetail?.tenPercentReference).toBe(Math.floor(after.determinedTax / 10));
    expect(after.localIncomeTaxDetail?.determinedTax).toBe(before.localIncomeTax);
  };
  it("일반 2주택", () => {
    const run = () => calculateTransferTax(house2(), rates);
    const a = withRelief(run);
    check(run(), a);
    expect(a.localIncomeTax).toBe(27_256_000);
    expect(a.totalTax).toBe(a.determinedTax + 27_256_000);
    expect(a.steps.find((s) => s.label === "지방소득세")?.formula).toContain("지방세법 세율을 과세표준에 직접 적용한 산출세액 27,256,000");
  });
  it("토지·건물 취득일이 다른 주택(파트별 세율)", () => {
    const i = house2({
      isSeparateAcquisition: true, landAcquisitionDate: D("2025-12-01"), landAcqMode: "actual", buildingAcqMode: "actual",
      landTransferPrice: 400_000_000, buildingTransferPrice: 300_000_000, landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000,
      landStandardPriceAtTransfer: 400_000_000, buildingStandardPriceAtTransfer: 300_000_000,
    } as Partial<TransferTaxInput>);
    check(calculateTransferTax(i, rates), withRelief(() => calculateTransferTax(i, rates)));
  });
  it("한 필지 중 일부만 비사업용", () => {
    // 2028.1.1. 이후 국세 가산율은 코드의 양도일 표가 정한다 — 세율표 주입으로 갈리는 2027년 양도로 잰다
    const i = land({ transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 900_000_000, nonBusinessLandAreaRatio: 0.7 });
    check(calculateTransferTax(i, rates), calculateTransferTax(i, nbl28));
  });
  it("보유 1~2년 비사업용 2억 — 국세는 8호(+20%p), 지방은 단기세율이 이긴다: 96,060,000 / 8,000,000", () => {
    const r = calculateTransferTax(land(), nbl28);
    expect(r.taxBase).toBe(200_000_000);
    expect(r.determinedTax).toBe(96_060_000); // 56,060,000 + 40,000,000 > 2억 × 40%
    expect(r.localIncomeTax).toBe(8_000_000); // 지방: 56,060,000 + 20,000,000 < 80,000,000
  });
  it("재개발 신축주택", () => {
    const i = baseTransferInput({
      propertyType: "redevelopment_apt", transferPrice: 525_000_000, transferDate: D("2027-02-16"), acquisitionDate: D("2005-04-09"),
      acquisitionPrice: 0, useEstimatedAcquisition: true, isOneHousehold: false, residencePeriodMonths: 0, householdHousingCount: 2,
      isRegulatedArea: true, standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 400_000_000, redevelopment: case44RedevelopmentInfo(),
    });
    check(calculateTransferTax(i, rates), withRelief(() => calculateTransferTax(i, rates)));
  });
  it("다필지", () => {
    const parcel = (id: string, price: number) => ({
      id, acquisitionDate: D("2015-01-01"), acquisitionMethod: "actual" as const, acquisitionPrice: price, acquisitionArea: 100, transferArea: 100, isUnregistered: false,
    });
    const i = land({ transferDate: D("2027-06-01"), transferPrice: 500_000_000, acquisitionDate: D("2015-01-01"), parcels: [parcel("a", 50_000_000), parcel("b", 60_000_000)] } as Partial<TransferTaxInput>);
    check(calculateTransferTax(i, rates), calculateTransferTax(i, nbl28));
  });
  it("§155⑳ 거주주택 특례 + 배율 초과 부수토지", () => {
    const i = baseTransferInput({
      transferPrice: 2_000_000_000, acquisitionPrice: 300_000_000, landTransferPrice: 1_600_000_000, buildingTransferPrice: 400_000_000,
      landStandardPriceAtTransfer: 1_600_000_000, buildingStandardPriceAtTransfer: 400_000_000, landAcquisitionPrice: 200_000_000, buildingAcquisitionPrice: 100_000_000,
      acquisitionDate: D("2014-04-01"), landAcquisitionDate: D("2014-04-01"), transferDate: D("2026-06-01"), isSeparateAcquisition: true,
      landAcqMode: "actual", buildingAcqMode: "actual", buildingFootprintArea: 60, acquisitionArea: 900, appurtenantLandZone: "non_urban", residencePeriodMonths: 120,
      rentalHousingException: {
        applyException: true, scenario: "A",
        rentalUnits: [{
          businessRegistrationDate: D("2018-06-01"), rentalRegistrationDate: D("2018-06-01"), rentalCategory: "long_general", rentalAcquisitionType: "purchase",
          isApartment: false, region: "non-metro", isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 96,
          rentalAutoTermination: false, requirementsConfirmed: true,
        }],
      },
    } as Partial<TransferTaxInput>);
    const before = calculateTransferTax(i, rates);
    expect(before.rentalHousingExceptionDetail?.applied).toBe(true);
    check(before, calculateTransferTax(i, nbl28));
  });
  it("감면이 있으면 국세 감면세액의 10%를 뺀다", () => {
    // SR1225-60 — 전액 §77이면 5호로 중과가 빠진다. 중과가 남는 대토보상 혼합으로 잰다.
    const i = house2({ reductions: [{ type: "public_expropriation", cashCompensation: 400_000_000, bondCompensation: 0, businessApprovalDate: D("2020-01-01") }, { type: "replacement_land_comp", transferCause: "public_expropriation", cashCompensation: 0, replacementLandComp: 300_000_000, businessApprovalDate: D("2020-01-01") }] as TransferTaxInput["reductions"] });
    const r = withRelief(() => calculateTransferTax(i, rates));
    expect(r.reductionAmount).toBeGreaterThan(0);
    expect(r.localIncomeTax).toBe(Math.floor((272_560_000 - r.reductionAmount) / 10));
    expect(r.localIncomeTaxDetail).toMatchObject({ calculatedTax: 27_256_000, determinedTax: r.localIncomeTax });
  });
});

describe("다건 — 비교과세(§104⑤ · 지방세법 §103의3⑥)를 국세와 지방이 각자 한다", () => {
  const item = (id: string, o: Partial<TransferTaxInput>) => ({ ...house2(o), propertyId: id, propertyLabel: id }) as unknown as TransferTaxItemInput;
  const agg = (year: number, properties: TransferTaxItemInput[], r = rates) =>
    calculateTransferTaxAggregate({ taxYear: year, properties, annualBasicDeductionUsed: 2_500_000 }, r);
  const plainLand = (id: string, gain: number, date: string) =>
    item(id, { propertyType: "land", transferDate: D(date), transferPrice: gain, acquisitionPrice: 0, acquisitionDate: D(`${Number(date.slice(0, 4)) - 2}-01-01`), householdHousingCount: 0, isRegulatedArea: false });

  it("완화 2주택 2억 + 일반 2억 — 국세는 합산 누진, 지방은 호별 합: 134,060,000 / 15,212,000", () => {
    const items = [item("H", { transferPrice: 200_000_000, acquisitionPrice: 0 }), plainLand("L", 200_000_000, "2027-06-01")];
    const r = withRelief(() => agg(2027, items));
    expect(r.calculatedTax).toBe(134_060_000);
    expect(r.localIncomeTax).toBe(15_212_000);
    expect(r.localIncomeTaxDetail?.tenPercentReference).toBe(13_406_000);
    expect(withRelief(() => agg(2027, [...items].reverse())).localIncomeTax).toBe(15_212_000);
    expect(agg(2027, items).localIncomeTax).toBe(15_212_000);
  });
  it("비사업용(+20%p) 1억 + 일반 1억 — 국세는 호별 합, 지방은 합산 누진: 59,120,000 / 5,606,000", () => {
    const items = [
      item("N", { propertyType: "land", isNonBusinessLand: true, transferDate: D("2028-06-01"), transferPrice: 100_000_000, acquisitionPrice: 0, acquisitionDate: D("2026-01-01"), householdHousingCount: 0, isRegulatedArea: false }),
      plainLand("L", 100_000_000, "2028-06-01"),
    ];
    const r = agg(2028, items, nbl28);
    expect(r.calculatedTax).toBe(59_120_000);
    expect(r.localIncomeTax).toBe(5_606_000);
  });
  it("같은 호 두 건은 과세표준을 합산한다 — 완화 2주택 1억 + 3억", () => {
    const items = [item("A", { transferPrice: 100_000_000, acquisitionPrice: 0 }), item("B", { transferPrice: 300_000_000, acquisitionPrice: 0 })];
    const r = withRelief(() => agg(2027, items));
    // 지방: 4억 × 40% − 25,940,000 + 4억 × 20% = 214,060,000 → 21,406,000
    expect(r.localIncomeTax).toBe(21_406_000);
    expect(r.calculatedTax).toBe(154_060_000);
  });
  it("감면이 있으면 지방 세액으로 경로를 다시 고르고 확인 필요를 알린다", () => {
    // SR1225-60 — 전액 §77이면 5호로 중과가 빠진다. 중과가 남는 대토보상 혼합으로 잰다.
    const red = [{ type: "public_expropriation", cashCompensation: 100_000_000, bondCompensation: 0, businessApprovalDate: D("2020-01-01") }, { type: "replacement_land_comp", transferCause: "public_expropriation", cashCompensation: 0, replacementLandComp: 100_000_000, businessApprovalDate: D("2020-01-01") }] as TransferTaxInput["reductions"];
    const items = [item("H", { transferPrice: 200_000_000, acquisitionPrice: 0, reductions: red }), plainLand("L", 200_000_000, "2027-06-01")];
    const r = withRelief(() => agg(2027, items));
    expect(r.reductionAmount).toBeGreaterThan(0);
    expect(r.localIncomeTax).toBe(Math.floor((152_120_000 - r.reductionAmount) / 10));
    expect(r.warnings.some((w) => w.includes("지방소득세는 소득세 감면세액의 10%를 뺀 것으로"))).toBe(true);
    expect(agg(2027, items).warnings.some((w) => w.includes("지방소득세는 소득세 감면세액의 10%"))).toBe(false);
  });
});

describe("국세가 파트를 합치거나 버려도 지방은 지방 가산율로 다시 판정한다 (독립 검토 H-1 · H-2)", () => {
  const split = (o: Partial<TransferTaxInput>, lp: number, bp: number, la: number, ba: number) =>
    house2({
      isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", transferPrice: lp + bp, landTransferPrice: lp, buildingTransferPrice: bp,
      landStandardPriceAtTransfer: lp, buildingStandardPriceAtTransfer: bp, acquisitionPrice: la + ba, landAcquisitionPrice: la, buildingAcquisitionPrice: ba, ...o,
    } as Partial<TransferTaxInput>);
  const excess = (o: Partial<TransferTaxInput>) =>
    split({ acquisitionDate: D("2014-04-01"), landAcquisitionDate: D("2014-04-01"), buildingFootprintArea: 60, acquisitionArea: 1200, appurtenantLandZone: "non_urban", ...o } as Partial<TransferTaxInput>, 480_000_000, 320_000_000, 70_000_000, 30_000_000);

  // SR1225-27(Q-13) — 중과 주택의 배율 초과 토지분에 장기보유특별공제 표1(14년 28% · 205,000,000 × 28% = 57,400,000)을 준다.
  //   종전(초과분 공제 0) 34,802,000 · 39,727,000 → 32,054,000 · 37,168,600. 두 계산이 같은 값이라는 이 묶음의 단언은 그대로다.
  // 2028.1.1. 이후는 초과분 공제 배제(§95④3호) — 지방: 주택 4억9,250만 × 60% − 25,940,000 = 269,560,000 + 초과 2억500만 × 38% − 19,940,000 + 2억500만 × 10% = 78,460,000 → 합의 10%
  it("2028년 비사업용 +20%p = 2주택 +20%p로 국세 세율이 같아져도 지방은 34,802,000", () => {
    const i = excess({ transferDate: D("2028-06-01") });
    expect(calculateTransferTax(i, rates).localIncomeTax).toBe(34_802_000);
    expect(calculateTransferTax(i, nbl28).localIncomeTax).toBe(34_802_000);
  });
  it("2027년 3주택 완화 +10%p = 비사업용 +10%p로 국세 세율이 같아져도 지방은 37,168,600", () => {
    const i = excess({ householdHousingCount: 3 });
    expect(calculateTransferTax(i, rates).localIncomeTax).toBe(37_168_600);
    expect(withRelief(() => calculateTransferTax(i, rates)).localIncomeTax).toBe(37_168_600);
  });
  // 지방(+30%p)은 토지 · 건물 세율이 68%로 같지만 해당 호가 달라 따로 계산한다(Q-6) — 토지 184,060,000 + 건물 116,060,000의 10%
  it("지방 가산율에서 파트 세율이 같아져도 따로 계산해 30,012,000", () => {
    const i = split({ householdHousingCount: 3, landAcquisitionDate: D("2025-09-01"), acquisitionDate: D("2015-01-01"), annualBasicDeductionUsed: 2_500_000 }, 400_000_000, 300_000_000, 100_000_000, 100_000_000);
    expect(calculateTransferTax(i, rates).localIncomeTax).toBe(30_012_000);
    expect(withRelief(() => calculateTransferTax(i, rates)).localIncomeTax).toBe(30_012_000);
  });
  it("다건 — 국세 1호가 이겨 주택 파트가 버려져도 지방 합산 단위는 남는다: 28,812,000", () => {
    const items = [
      { ...split({ acquisitionDate: D("2010-01-01"), landAcquisitionDate: D("2014-04-01") }, 400_000_000, 300_000_000, 100_000_000, 100_000_000), propertyId: "H", propertyLabel: "H" },
      { ...house2({ propertyType: "land", acquisitionDate: D("2025-01-01"), transferPrice: 200_000_000, acquisitionPrice: 0, householdHousingCount: 0, isRegulatedArea: false }), propertyId: "L", propertyLabel: "L" },
    ] as unknown as TransferTaxItemInput[];
    const run = () => calculateTransferTaxAggregate({ taxYear: 2027, properties: items, annualBasicDeductionUsed: 2_500_000 }, rates);
    expect(run().localIncomeTax).toBe(28_812_000);
    expect(withRelief(run).localIncomeTax).toBe(28_812_000);
  });
});

describe("겸용주택", () => {
  const { brackets } = parseRatesFromMap(rates);
  const parts = (housingAddon: number, nblAddon: number): MixedUseRatePart[] => [
    { kind: "housing", income: 300_000_000, holdingYears: 10, surchargeAddon: housingAddon, localSurchargeAddon: 0.2 },
    { kind: "commercial_land", income: 100_000_000, holdingYears: 10 },
    { kind: "commercial_building", income: 50_000_000, holdingYears: 10 },
    { kind: "non_business_land", income: 80_000_000, holdingYears: 10, surchargeAddon: nblAddon, localSurchargeAddon: 0.1 },
  ];
  it("다주택 완화 · 비사업용 +20%p를 함께 바꿔도 지방소득세는 그대로다", () => {
    const run = (h: number, n: number) => buildTotalTax(300_000_000, 150_000_000, 80_000_000, brackets, 0, parts(h, n));
    const before = run(0.2, 0.1);
    const after = run(0.05, 0.2);
    expect(after.transferTax).not.toBe(before.transferTax);
    expect(before.localIncomeTaxDetail).toBeUndefined();
    expect(after.localTax).toBe(before.localTax);
    expect(after.localIncomeTaxDetail?.determinedTax).toBe(before.localTax);
    expect(after.totalPayable).toBe(after.determinedTax + before.localTax);
  });
});

describe("가산세 · 수정신고", () => {
  const filing = {
    determinedTax: 0, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0, interestSurcharge: 0,
    filingType: "none" as const, penaltyReason: "normal" as const,
  };
  it("무신고 · 전액 미납 — 지방 가산세의 기준은 지방 결정세액이다", () => {
    const run = (national: number) =>
      calculateTransferTax(
        house2({
          filingPenaltyDetails: { ...filing, determinedTax: national },
          delayedPaymentDetails: { unpaidTax: national, unpaidTaxMode: "auto", paymentDeadline: D("2027-08-31"), actualPaymentDate: D("2028-01-31") },
        }),
        rates,
      ).localIncomePenalty!;
    const before = run(272_560_000);
    const after = withRelief(() => run(197_935_000));
    expect(after.filing?.base).toBe(27_256_000);
    expect(after.delayed?.unpaidLocalTax).toBe(27_256_000);
    expect(after.total).toBe(before.total);
  });
  it("당초 신고세액이 있으면 지방 당초분을 알 수 없다 — 전부 신고했으면 지방 가산세도 0, 일부면 국세 기준금액의 10% + 확인 필요", () => {
    const run = (originalFiledTax: number, o: object = {}) =>
      withRelief(() =>
        calculateTransferTax(house2({ filingPenaltyDetails: { ...filing, filingType: "under", determinedTax: 197_935_000, originalFiledTax, ...o } }), rates),
      ).localIncomePenalty;
    expect(run(197_935_000)).toBeUndefined();
    expect(run(197_935_000, { penaltyReason: "fraudulent", fraudulentPortion: 10_000_000 })).toBeUndefined();
    const part = run(100_000_000)!;
    expect(part.filing?.base).toBe(9_793_500);
    expect(part.assumptions.some((a) => a.includes("소득세의 10%와 다릅니다"))).toBe(true);
  });
  const amendment = (o: object) => ({
    originalDeterminedTax: 100_000_000, applyUnderReportingPenalty: false, underReportingReason: "normal" as const, underReductionMode: "auto_48_2" as const,
    applyLatePaymentPenalty: false, ...o,
  });
  it("수정신고 — 당초 지방소득세를 알면 지방세액끼리, 모르면 10% 참고값과 확인 필요", () => {
    const run = (o: object) => withRelief(() => calculateTransferTax(house2({ amendment: amendment(o) }), rates)).amendmentDetail!;
    expect(run({ originalLocalDeterminedTax: 15_000_000 }).additionalLocalIncomeTax).toBe(27_256_000 - 15_000_000);
    const unknown = run({});
    expect(unknown.additionalLocalIncomeTax).toBe(9_793_500); // (197,935,000 − 100,000,000) × 10%
    expect(unknown.steps.some((s) => s.formula?.includes("확정할 수 없다"))).toBe(true);
  });
  it("경정청구 — 지방세액끼리 뺀다", () => {
    const r = withRelief(() =>
      calculateTransferTax(house2({ amendment: amendment({ originalDeterminedTax: 300_000_000, originalLocalDeterminedTax: 30_000_000, correctionKind: "refund_claim" }) }), rates),
    );
    expect(r.amendmentDetail!.refundTax).toBe(102_065_000);
    expect(r.amendmentDetail!.refundLocalIncomeTax).toBe(30_000_000 - 27_256_000);
  });
  it("갈리지 않는 수정신고는 국세 차액의 10%다 — 완화 기간의 주택에서 당초 지방소득세를 모르면 같은 금액이 참고값이 된다", () => {
    const run = (o: object, d = "2027-06-01") => calculateTransferTax(house2({ transferDate: D(d), amendment: amendment(o) }), rates).amendmentDetail!;
    const localStep = (r: ReturnType<typeof run>) => r.steps.find((s) => s.label.includes("추가 지방소득세"));
    const known = run({ originalLocalDeterminedTax: 10_000_000 });
    expect([known.additionalLocalIncomeTax, localStep(known)]).toEqual([17_256_000, undefined]);
    const after = run({}, "2029-06-01");
    expect([after.additionalLocalIncomeTax, localStep(after)]).toEqual([17_256_000, undefined]);
    // 2027년 양도는 국세 · 지방이 함께 완화라 확정값이다. 2026.10.15. 양도는 지방만 2027년에 신고했을 수 있어 참고값이다
    expect(localStep(run({}))).toBeUndefined();
    const blank = run({}, "2026-10-15");
    expect(blank.additionalLocalIncomeTax).toBe(17_256_000);
    expect(localStep(blank)?.formula).toContain("확정할 수 없다");
  });
});

describe("끝수 — 가산율이 같으면 「결정세액 × 10%」와 1원도 다르지 않다", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])("과세표준 끝자리 %i원", (tail) => {
    for (const i of [house2({ transferDate: D("2026-06-01"), transferPrice: 700_000_000 + tail }), land({ transferDate: D("2026-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 300_000_000 + tail })]) {
      const r = calculateTransferTax(i, rates);
      expect(r.localIncomeTax).toBe(Math.floor(r.determinedTax / 10));
      expect(r.localIncomeTaxDetail).toBeUndefined();
    }
  });
});

describe("클라이언트 번들", () => {
  it("결과 화면이 쓰는 파일은 DB 조회 코드를 불러오는 transfer-tax-helpers에서 타입만 가져온다", () => {
    // 값을 가져오면 `lib/db/tax-rates` → `lib/supabase/server`가 브라우저 번들에 들어가 양도세 화면이 빌드되지 않는다(2026-12-24 CI E2E 전체 실패).
    for (const f of ["transfer-tax-rate-calc.ts", "transfer-local-income-tax.ts", "transfer-tax-mixed-use-totals.ts"]) {
      const src = readFileSync(join(process.cwd(), "lib/tax-engine", f), "utf8");
      const imports = src.match(/^import [^;]*from "\.\/transfer-tax-helpers";/gm) ?? [];
      expect(imports.filter((l) => !l.startsWith("import type "))).toEqual([]);
    }
  });
});
