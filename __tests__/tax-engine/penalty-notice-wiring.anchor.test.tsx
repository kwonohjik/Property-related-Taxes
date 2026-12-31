/**
 * anchor: 가산세 확인 필요 고지가 **모든 결과 경로의 경고(`warnings`)**에 실린다 (별지 제9호 리뷰 N-04 · Q-11, 2026-12-25)
 *
 * 고지를 산식 문자열에 붙이면 산식을 그리지 않는 화면(겸용·다필지·다건 자산별)에서 사라진다. 결과 `warnings`는 어느 화면이나 그린다.
 * 기한 2026.6.30. 이전 + 납부 2026.7.1. 이후 = 고지 1번 · 그 밖 = 고지 없음을 경로마다 짝으로 고정한다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LATE_PAYMENT_PERIOD_UNCERTAIN_NOTICE as NOTICE } from "@/lib/tax-engine/late-payment-period";
import { LATE_FILING_PAYMENT_REQUIRED_NOTICE } from "@/lib/tax-engine/late-filing-reduction";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { computeAmendment } from "@/lib/tax-engine/transfer-tax-amendment";
import { calculateStockTransferTax, calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateForeignStockTax } from "@/lib/tax-engine/stock-transfer/foreign-stock";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { assessGiftPenaltyAndSplit } from "@/lib/tax-engine/gift-penalty-streams";
import { StockAggregateSummaryCard } from "@/components/calc/results/StockAggregateSummaryCard";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { AmendmentInput } from "@/lib/tax-engine/types/transfer-amendment.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { ForeignStockInput } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import { baseTransferInput, makeMockRates } from "./_helpers/mock-rates";
import { calcMixedUseTransferTaxIdN } from "./_helpers/mixed-use-identity-std";

afterEach(cleanup);

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const rates = makeMockRates();
const count = (w: readonly string[] | undefined) => (w ?? []).filter((x) => x.includes(NOTICE)).length;

const delayed = (paymentDeadline: string, actualPaymentDate: string, unpaidTax = 10_000_000) => ({
  delayedPaymentDetails: { unpaidTax, paymentDeadline: D(paymentDeadline), actualPaymentDate: D(actualPaymentDate) },
});
/** 고지 대상 / 대상 아님(기한 2026.7.31.) */
const CASES = [
  ["고지 대상", delayed("2026-05-31", "2026-08-31"), 1],
  ["대상 아님", delayed("2026-07-31", "2026-08-31"), 0],
] as const;

const land = (over: object = {}) =>
  baseTransferInput({
    propertyType: "land", isOneHousehold: false, transferPrice: 500_000_000, acquisitionPrice: 200_000_000,
    transferDate: D("2026-03-10"), acquisitionDate: D("2015-03-10"), ...over,
  } as never);

describe("PNW-1 부동산 양도세 — 결과 warnings", () => {
  it.each(CASES)("단건 · %s", (_l, d, n) => {
    const r = calculateTransferTax(land(d), rates);
    expect(r.penaltyDetail?.delayedPaymentPenalty?.elapsedDays).toBeGreaterThan(0);
    expect(count(r.warnings)).toBe(n);
    // 산식에는 붙이지 않는다 — 식 한가운데 문장이 끼지 않게
    expect(r.steps.some((s) => s.formula.includes("확인 필요") && s.label.includes("납부지연"))).toBe(false);
  });

  it("가산세가 0원이어도 알린다 — 기한 6/30 · 납부 7/1은 끝일이 가산세 유무를 가른다", () => {
    const r = calculateTransferTax(land(delayed("2026-06-30", "2026-07-01")), rates);
    expect(r.penaltyDetail?.delayedPaymentPenalty?.delayedPaymentPenalty).toBe(0);
    expect(count(r.warnings)).toBe(1);
  });

  it.each(CASES)("다필지 · %s", (_l, d, n) => {
    const parcel = (id: string) => ({
      id, acquisitionDate: D("2015-03-10"), acquisitionMethod: "actual", acquisitionArea: 100, transferArea: 100,
      acquisitionPrice: 100_000_000, expenses: 0,
    });
    const r = calculateTransferTax(land({ ...d, parcels: [parcel("p1"), parcel("p2")] }), rates);
    expect(r.parcelDetails?.length).toBe(2);
    expect(count(r.warnings)).toBe(n);
  });

  it.each(CASES)("다건 신고서 단위 · 자산별 · %s", (_l, d, n) => {
    const item = (id: string, over: object = {}) => ({ ...land(over), propertyId: id, propertyLabel: id });
    const base = { taxYear: 2026, annualBasicDeductionUsed: 0 };
    const unit = calculateTransferTaxAggregate({ ...base, properties: [item("a"), item("b")], ...d } as never, rates);
    expect(count(unit.warnings)).toBe(n);
    const perAsset = calculateTransferTaxAggregate({ ...base, properties: [item("a", d), item("b")] } as never, rates);
    expect(count(perAsset.warnings)).toBe(n);
  });

  it.each(CASES)("겸용 · %s", (_l, d, n) => {
    const asset = {
      isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 200,
      landAcquisitionDate: D("2015-06-01"), buildingAcquisitionDate: D("2015-06-01"),
      transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
      acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
      residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: false, ...d,
    } as unknown as MixedUseAssetInput;
    const r = calcMixedUseTransferTaxIdN(1_000_000_000, D("2026-03-10"), asset, rates);
    expect(r.splitMode).toBe("post-2022");
    expect(r.total.penaltyTax).toBeGreaterThan(0);
    expect(count(r.warnings)).toBe(n);
  });

  it.each([
    ["고지 대상", "2025-05-31", "2026-08-10", 1],
    ["대상 아님", "2026-07-31", "2026-08-10", 0],
  ] as const)("수정신고 — 단건·겸용·합산 결과가 echo를 싣는다 · %s", (_l, deadline, paid, n) => {
    const amendment: AmendmentInput = {
      originalDeterminedTax: 1_000_000, applyUnderReportingPenalty: false, underReportingReason: "normal", underReductionMode: "exempt",
      applyLatePaymentPenalty: true, statutoryFilingDeadline: D(deadline), amendedPaymentDate: D(paid),
    };
    expect(computeAmendment(amendment, 50_000_000).latePaymentNotice).toBe(n ? NOTICE : undefined);
    // 소득세 추가분이 없고 농어촌특별세만 추가 납부해도 싣는다
    expect(computeAmendment({ ...amendment, originalDeterminedTax: 50_000_000 }, 50_000_000, 3_000_000).latePaymentNotice).toBe(n ? NOTICE : undefined);
    expect(count(calculateTransferTax(land({ amendment }), rates).warnings)).toBe(n);
    const agg = calculateTransferTaxAggregate(
      { taxYear: 2026, annualBasicDeductionUsed: 0, properties: [{ ...land(), propertyId: "a", propertyLabel: "a" }], amendment } as never, rates,
    );
    expect(count(agg.warnings)).toBe(n);
    const mixed = calcMixedUseTransferTaxIdN(1_000_000_000, D("2026-03-10"), {
      isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 200,
      landAcquisitionDate: D("2015-06-01"), buildingAcquisitionDate: D("2015-06-01"),
      transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
      acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
      residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: false,
    } as unknown as MixedUseAssetInput, rates, amendment);
    expect(count(mixed.warnings)).toBe(n);
  });
});

const dom = (o: Partial<StockTransferInput> = {}): StockTransferInput =>
  ({
    marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.03, selfMarketCap: 0, isLargestShareholderGroup: false,
    combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: D("2024-12-31"), isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
    isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: D("2022-01-01"),
    transferDate: D("2025-06-01"), shareCount: 1_000, totalIssuedShares: 10_000_000, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 110_000, acquisitionMode: "actual", perShareAcquisitionPrice: 10_000,
    acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0,
    filingType: "preliminary", filingDate: D("2025-08-31"), isElectronicFiling: false, isFraudulent: false,
    isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0, ...o,
  }) as StockTransferInput;
const fx = (o: Partial<ForeignStockInput> = {}): ForeignStockInput =>
  ({
    marketType: "foreign_stock", yearsResidentInKorea: 10, isListedForeignCorp: true, stockName: "Corp", countryCode: "US", shareCount: 1,
    transferDate: D("2025-03-01"), transferPriceMode: "total", totalTransferPriceForeign: 101_000_000, transferCurrencyCode: "USD",
    transferExchangeRate: 1, acquisitionDate: D("2021-01-02"), acquisitionMode: "actual", perShareAcquisitionPriceForeign: 1_000_000,
    acquisitionCurrencyCode: "USD", acquisitionExchangeRate: 1, capitalExpenditureForeign: 0, transferCostForeign: 0,
    hasForeignTax: false, foreignTaxMethod: "credit", isElectronicFiling: false, ...o,
  }) as ForeignStockInput;

describe("PNW-2 주식", () => {
  const owed = (deadline: string, paid: string) => ({ unpaidTax: 10_000_000, paymentDeadline: D(deadline), actualPaymentDate: D(paid) });
  const YES = owed("2025-08-31", "2026-08-10");
  const NO = owed("2025-08-31", "2025-10-10");

  it("국내·국외 단건 — 대상이면 1번, 아니면 0번", () => {
    expect([count(calculateStockTransferTax(dom(YES)).warnings), count(calculateStockTransferTax(dom(NO)).warnings)]).toEqual([1, 0]);
    expect([count(calculateForeignStockTax(fx(YES)).warnings), count(calculateForeignStockTax(fx(NO)).warnings)]).toEqual([1, 0]);
  });

  it("비과세 종목에는 싣지 않는다 — 가산세가 0이다", () => {
    const r = calculateStockTransferTax(dom({ ...YES, isMajorShareholder: false, selfShareRatio: 0, isListedSmallShareholder: true }));
    expect(r.isExempt).toBe(true);
    expect(count(r.warnings)).toBe(0);
  });

  it("다종목 — 신고 단위 echo 1번 · 종목 행에서는 걷는다 · 요약 카드가 그린다", () => {
    const agg = calculateStockTransferTaxAggregate([dom(YES), dom()]);
    expect(agg.latePaymentPeriodNotice).toBe(NOTICE);
    expect(agg.items.map((i) => count(i.warnings))).toEqual([0, 0]);
    render(<StockAggregateSummaryCard aggregate={agg} names={["가", "나"]} />);
    expect(screen.getByTestId("stock-late-payment-period-notice").textContent).toContain("확인 필요");
    expect(calculateStockTransferTaxAggregate([dom(NO), dom()]).latePaymentPeriodNotice).toBeUndefined();
  });

  it("다종목 — 가산세 0원(기한 6/30 · 납부 7/1)이어도 카드가 고지를 그린다", () => {
    const agg = calculateStockTransferTaxAggregate([dom(owed("2026-06-30", "2026-07-01")), dom()]);
    expect(agg.totalLatePaymentPenalty).toBe(0);
    render(<StockAggregateSummaryCard aggregate={agg} names={["가", "나"]} />);
    expect(screen.getByTestId("stock-late-payment-period-notice")).toBeTruthy();
  });
});

describe("PNW-3 증여 — 창업자금 특례(2-스트림)·서식별 병존", () => {
  it("창업자금 특례 결과의 주의 사항에 1번 실린다", () => {
    const r = calcGiftTax({
      giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "mother",
      giftItems: [{ id: "g1", category: "cash", name: "창업자금", marketValue: 1_000_000_000, isSpecialTreatmentAsset: true }],
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" },
      creditInput: { isFiledOnTime: true, specialTreatment: "startup", startupInvestmentCompleted: true, specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
      filingPenalty: { filingStatus: "on_time", unpaidTax: 10_000_000, paymentDeadline: "2025-04-30", actualPaymentDate: "2026-08-10" },
    } as unknown as GiftTaxInput);
    expect(r.latePaymentPenaltyDetail?.endRule).toBe("day_before_payment");
    expect(count(r.warnings)).toBe(1);
  });

  it("서식별 병존 — 2013년 기한 후 신고의 납부 요건 고지는 서식 수와 무관하게 1번", () => {
    const a = assessGiftPenaltyAndSplit({
      taxes: { ordinary: 50_000_000, nominee_trust: 30_000_000 } as never,
      combinedFinalTax: 80_000_000,
      input: { giftDate: "2013-06-10", giftItems: [], filingPenalty: { filingStatus: "late", statutoryDeadline: "2013-09-30", actualFilingDate: "2013-10-20" } } as never,
    });
    expect(a.coexisting).toBe(true);
    // 2013년 증여분이라 산출세액 기준 확인 필요 고지가 함께 실린다 — 그 고지도 서식 수와 무관하게 1번
    expect(a.notices).toHaveLength(2);
    expect(a.notices.filter((n) => n.includes(LATE_FILING_PAYMENT_REQUIRED_NOTICE))).toHaveLength(1);
    expect(a.notices.filter((n) => n.includes("산출세액"))).toHaveLength(1);
  });
});
