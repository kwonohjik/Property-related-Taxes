/**
 * Q-12 — 가산세 직접 입력 (신고불성실·납부지연 각각). 설계 `stock-review-high-E.engine.design.md` 2.3·5절.
 *
 * 규칙: 입력 금액은 10원 미만 절사(국고금 관리법 §47①) 후 자동 금액 대신 쓴다. 0도 값이다.
 * 직접 입력한 항목의 자동 계산 산식은 `manualPenalty` 안에만 둔다. 지방소득세는 불변.
 */
import { describe, it, expect } from "vitest";
import {
  calculateStockTransferTax,
  calculateStockTransferTaxAggregate,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateForeignStockTax } from "@/lib/tax-engine/stock-transfer/foreign-stock";
import { toStockTransferResult } from "@/lib/tax-engine/stock-transfer/foreign-stock-aggregate-adapter";
import { FILING_PENALTY_BASE_ERA_NOTICE } from "@/lib/tax-engine/data/filing-penalty-base-era";
import { dom, fx, UNPAID } from "./_helpers/filing-unit-inputs";

const under = { filingViolation: "under_report" as const };
const nonReport = { filingViolation: "non_report" as const };

describe("단건 국내", () => {
  it("D3 과소 + 직접 1,234,567 → 1,234,560 · 결정 40,734,560 · 자동 3,950,000은 echo에만", () => {
    const r = calculateStockTransferTax(dom({ ...under, manualFilingPenalty: 1_234_567 }));
    expect(r.underReportPenalty).toBe(1_234_560);
    expect(r.finalTax).toBe(40_734_560);
    expect(r.localIncomeTax).toBe(3_950_000);
    expect(r.manualPenalty?.filing).toMatchObject({ autoAmount: 3_950_000, penaltyBase: 39_500_000 });
    expect(r.manualPenalty?.filing?.ruleRef).toBeTruthy();
    expect(r.penaltyBase).toBeUndefined();
    expect(r.fraudSplit).toBeUndefined();
    expect(r.manualPenalty?.late).toBeUndefined();
  });

  it("D4 직접 0 — 0을 적용하고 표시는 남는다", () => {
    const r = calculateStockTransferTax(dom({ ...under, manualFilingPenalty: 0 }));
    expect(r.underReportPenalty).toBe(0);
    expect(r.finalTax).toBe(39_500_000);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(3_950_000);
  });

  it("D6 신고만 직접 — 납부지연은 자동 268,400", () => {
    const r = calculateStockTransferTax(dom({ ...under, ...UNPAID, manualFilingPenalty: 1_234_567 }));
    expect(r.latePaymentPenalty).toBe(268_400);
    expect(r.finalTax).toBe(41_002_960);
  });

  it("D7 납부지연만 직접 500,000 — 신고불성실은 자동", () => {
    const r = calculateStockTransferTax(dom({ ...under, ...UNPAID, manualLatePaymentPenalty: 500_000 }));
    expect(r.underReportPenalty).toBe(3_950_000);
    expect(r.latePaymentPenalty).toBe(500_000);
    expect(r.finalTax).toBe(43_950_000);
    expect(r.manualPenalty?.late?.autoAmount).toBe(268_400);
    expect(r.manualPenalty?.filing).toBeUndefined();
  });

  it("D8 미납세액·기한 없이 직접 500,000 — 자동 금액은 적지 않는다", () => {
    const r = calculateStockTransferTax(dom({ manualLatePaymentPenalty: 500_000 }));
    expect(r.latePaymentPenalty).toBe(500_000);
    expect(r.finalTax).toBe(40_000_000);
    expect(r.manualPenalty?.late).toEqual({});
  });

  it("D9 납부지연 직접 0", () => {
    const r = calculateStockTransferTax(dom({ ...UNPAID, manualLatePaymentPenalty: 0 }));
    expect(r.finalTax).toBe(39_500_000);
    expect(r.manualPenalty?.late?.autoAmount).toBe(268_400);
  });

  it("D11 무신고 + 직접 2,000,000 — 자동은 §48②3호라목 감면 후 3,950,000, 감면 echo는 안쪽", () => {
    const r = calculateStockTransferTax(dom({ ...nonReport, manualFilingPenalty: 2_000_000 }));
    expect(r.finalTax).toBe(41_500_000);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(3_950_000);
    expect(r.manualPenalty?.filing?.lateFiling).toMatchObject({
      grossFilingPenalty: 7_900_000,
      lateFilingReductionRate: 0.5,
    });
    expect(r.grossFilingPenalty).toBeUndefined();
    expect(r.lateFilingReductionRate).toBeUndefined();
    expect(r.lateFilingRuleRef).toBeUndefined();
  });

  it("D12 부정 과소 + 직접 1,000,000 — 자동 15,800,000", () => {
    const r = calculateStockTransferTax(dom({ ...under, isFraudulent: true, manualFilingPenalty: 1_000_000 }));
    expect(r.finalTax).toBe(40_500_000);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(15_800_000);
  });

  it("2015.7.1. 전 양도 + 직접 입력 — 시기 고지는 자동 금액 쪽에만", () => {
    const old = {
      ...under,
      priorYearEndDate: new Date("2013-12-31"),
      acquisitionDate: new Date("2010-01-04"),
      transferDate: new Date("2014-06-02"),
      filingDate: new Date("2015-05-29"),
    };
    const auto = calculateStockTransferTax(dom(old));
    const manual = calculateStockTransferTax(dom({ ...old, manualFilingPenalty: 10 }));
    // 단건 결과는 시기 고지를 warnings에 싣는다
    expect(auto.warnings).toContain(FILING_PENALTY_BASE_ERA_NOTICE);
    expect(manual.warnings).not.toContain(FILING_PENALTY_BASE_ERA_NOTICE);
    expect(manual.manualPenalty?.filing?.eraNotice).toBe(FILING_PENALTY_BASE_ERA_NOTICE);
    // 합산 결과는 최상위 echo — 직접 입력이면 비운다
    const agg = calculateStockTransferTaxAggregate([dom({ ...old, manualFilingPenalty: 10 })]);
    expect(agg.penaltyEraNotice).toBeUndefined();
    expect(agg.manualPenalty?.filing?.eraNotice).toBe(FILING_PENALTY_BASE_ERA_NOTICE);
  });

  it.each([
    ["상장 비대주주 장내", { isMajorShareholder: false, selfShareRatio: 0.0001 }],
    ["K-OTC 중소 소액주주", {
      marketType: "unlisted" as const, isMajorShareholder: false, selfShareRatio: 0.0001,
      isKOTCTrading: true, isSmallMediumEnterprise: true, isListedSmallShareholder: true,
    }],
  ])("D16 비과세(%s) — 적용하지 않고 알린다", (_label, over) => {
    const r = calculateStockTransferTax(dom({ ...over, manualLatePaymentPenalty: 500_000 }));
    expect(r.isExempt).toBe(true);
    expect(r.latePaymentPenalty).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.manualPenalty).toBeUndefined();
    expect(r.warnings).toContain("비과세로 계산돼 직접 입력한 가산세를 반영하지 않았습니다");
  });
});

describe("단건 국외", () => {
  it("F3 과소 + 직접 1,000,000 → 결정 20,500,000 · 총액 22,450,000", () => {
    const r = calculateForeignStockTax(fx(100_000_000, { ...under, manualFilingPenalty: 1_000_000 }));
    expect([r.finalTax, r.totalTax]).toEqual([20_500_000, 22_450_000]);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(1_950_000);
    expect(r.penaltyBase).toBeUndefined();
  });

  it("F5 납부지연 직접 500,000만 → 20,000,000", () => {
    const r = calculateForeignStockTax(fx(100_000_000, { manualLatePaymentPenalty: 500_007 }));
    expect(r.latePaymentPenalty).toBe(500_000);
    expect([r.finalTax, r.totalTax]).toEqual([20_000_000, 21_950_000]);
    expect(r.manualPenalty?.late).toEqual({});
  });

  it("F7 둘 다 0", () => {
    const r = calculateForeignStockTax(
      fx(100_000_000, { ...under, manualFilingPenalty: 0, manualLatePaymentPenalty: 0 }),
    );
    expect([r.finalTax, r.totalTax]).toEqual([19_500_000, 21_450_000]);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(1_950_000);
  });

  it("납세의무 미충족 — 적용하지 않고 알린다", () => {
    const r = calculateForeignStockTax(
      fx(100_000_000, { yearsResidentInKorea: 3, manualLatePaymentPenalty: 500_000 }),
    );
    expect(r.finalTax).toBe(0);
    expect(r.warnings).toContain("납세의무 대상이 아니어서 직접 입력한 가산세를 반영하지 않았습니다");
  });

  it("어댑터 — 신고 1건일 때만 manualPenalty를 옮긴다", () => {
    const input = fx(100_000_000, { ...under, manualFilingPenalty: 1_000_000 });
    const r = calculateForeignStockTax(input);
    expect(toStockTransferResult(input, r, { filingUnitIsThisItem: true }).manualPenalty).toEqual(r.manualPenalty);
    expect(toStockTransferResult(input, r).manualPenalty).toBeUndefined();
  });
});

describe("다종목", () => {
  const under2 = (o = {}) => dom({ ...under, originalFiledTax: 60_000_000, ...UNPAID, ...o });

  it("M4 신고 직접 2,000,000 + 납부지연 자동 → 86,643,400", () => {
    const item = under2({ manualFilingPenalty: 2_000_000 });
    const r = calculateStockTransferTaxAggregate([item, item]);
    expect(r.totalUnderReportPenalty).toBe(2_000_000);
    expect(r.totalLatePaymentPenalty).toBe(268_400);
    expect(r.totalFinalTax).toBe(86_643_400);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(2_437_500);
    expect(r.manualPenalty?.late).toBeUndefined();
    expect(r.penaltyBase).toBeUndefined();
    expect(r.penaltyRuleRef).toBeUndefined();
    expect(r.items.map((i) => i.manualPenalty)).toEqual([undefined, undefined]);
  });

  it.each(["aggregate", "each_item"] as const)("M6 납부지연 직접 300,000 (%s)", (mode) => {
    const item = dom({ manualLatePaymentPenalty: 300_000 });
    const r = calculateStockTransferTaxAggregate([item, item], mode);
    expect(r.totalFinalTax).toBe(mode === "aggregate" ? 84_675_000 : 79_300_000);
    expect(r.manualPenalty?.late).toEqual({});
  });

  it("비과세 종목 행에는 비적용 고지를 남기지 않는다 — 신고 단위에는 적용한다", () => {
    const m = { manualLatePaymentPenalty: 300_000 };
    const r = calculateStockTransferTaxAggregate([
      dom(m),
      dom({ ...m, isMajorShareholder: false, selfShareRatio: 0.0001 }),
    ]);
    expect(r.items[1].isExempt).toBe(true);
    expect(r.items[1].manualPenalty).toBeUndefined();
    expect(r.items[1].warnings.join()).not.toContain("직접 입력한 가산세");
    expect(r.totalLatePaymentPenalty).toBe(300_000);
  });

  it("모든 세액 종목이 기한 이내인 무신고 — 직접 입력이 우선, 자동 0과 고지는 안쪽", () => {
    const item = dom({ ...nonReport, filingDate: new Date("2026-03-31"), manualFilingPenalty: 700_000 });
    const r = calculateStockTransferTaxAggregate([item]);
    expect(r.totalUnderReportPenalty).toBe(700_000);
    expect(r.manualPenalty?.filing?.autoAmount).toBe(0);
    expect(r.manualPenalty?.filing?.lateFiling?.lateFilingNotice).toContain("법정신고기한 이내");
    expect(r.lateFilingNotice).toBeUndefined();
  });
});
