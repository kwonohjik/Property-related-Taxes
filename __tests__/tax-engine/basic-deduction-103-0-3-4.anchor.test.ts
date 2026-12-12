/**
 * 집행기준 103-0-3 · 103-0-4 사례 anchor — 양도소득기본공제 적용 순서.
 *
 * 103-0-3 【감면소득이 있는 경우】 과세소득에서 먼저 공제하고, 미공제분은 감면소득에서 공제한다.
 *   사례: 양도소득금액 10,000천(과세 2,000천 + 감면 8,000천) → 과세 2,000천 / 감면 500천 공제.
 *
 * 103-0-4 【감면소득이 없는 경우】 그룹별(부동산등 · 주식등 · 파생상품 · 신탁수익권)로 각각 연 250만원,
 *   같은 그룹을 연중 2회 이상 양도하면 먼저 양도한 자산의 양도소득금액에서부터 공제한다.
 *   사례: 3월 상장주식 2,000천 · 7월 토지·건물 50,000천 · 11월 비상장주식 10,000천
 *         → 주식 과세표준 9,500천(3월분부터 공제), 주식 외 47,500천.
 *
 * 규칙은 `basic-deduction-103-2-order.predo.anchor.test.ts`(B-1~B-5)가 이미 고정한다. 이 파일은 집행기준
 * 사례의 숫자 자체를 원 단위로 고정한다. 주식 사례는 합계 과세표준이 공제 순서와 무관하게 같아서(9,500천)
 * 종목별 배분(3월 2,000천 / 11월 500천)까지 단언해야 순서를 가린다.
 *
 * 파생상품(3호)·신탁수익권(4호) 그룹은 엔진에 자산 유형이 없어 범위 밖이다
 * (`docs/00-pm/stock-multi-asset-filing-loss-offset.plan.md` — 「이 엔진의 범위 밖」).
 */
import { describe, it, expect } from "vitest";
import { allocateBasicDeduction } from "@/lib/tax-engine/transfer-tax-aggregate-helpers";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const BASIC = 2_500_000;

describe("집행기준 103-0-3 — 감면소득이 있는 경우 (과세소득 먼저)", () => {
  it("C3-1 과세 2,000천 · 감면 8,000천 → 기본공제 2,000천 / 500천 (감면 자산이 먼저 양도돼도)", () => {
    const r = allocateBasicDeduction(
      [
        { idx: 0, income: 8_000_000, transferDate: D("2009-03-01"), reducibleIncome: 8_000_000 },
        { idx: 1, income: 2_000_000, transferDate: D("2009-09-01"), reducibleIncome: 0 },
      ],
      BASIC,
      "EARLIEST_TRANSFER",
    );
    expect(r).toEqual([
      { idx: 1, amount: 2_000_000 },
      { idx: 0, amount: 500_000 },
    ]);
  });

  it("C3-2 사례의 과세표준 — 과세소득 0원 · 감면소득 7,500천원", () => {
    const r = allocateBasicDeduction(
      [
        { idx: 0, income: 8_000_000, transferDate: D("2009-03-01"), reducibleIncome: 8_000_000 },
        { idx: 1, income: 2_000_000, transferDate: D("2009-09-01"), reducibleIncome: 0 },
      ],
      BASIC,
      "EARLIEST_TRANSFER",
    );
    const byIdx = new Map(r.map((a) => [a.idx, a.amount]));
    expect(2_000_000 - (byIdx.get(1) ?? 0)).toBe(0);
    expect(8_000_000 - (byIdx.get(0) ?? 0)).toBe(7_500_000);
  });
});

function stock(over: Partial<StockTransferInput>): StockTransferInput {
  return {
    marketType: "kospi",
    isMajorShareholder: true,
    selfShareRatio: 0.03,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: D("2023-12-31"),
    isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: D("2020-01-01"),
    transferDate: D("2024-03-15"),
    shareCount: 100,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: 60_000, // 양도가 6,000,000
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 40_000, // 취득가 4,000,000 → 소득 2,000,000
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: D("2024-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput;
}

describe("집행기준 103-0-4 — 감면소득이 없는 경우 (그룹별 · 먼저 양도한 자산부터)", () => {
  // 3월 2,000천(양도가 6,000,000 − 취득가 4,000,000) · 11월 10,000천(14,000,000 − 4,000,000)
  const mar = stock({ transferDate: D("2024-03-15"), perShareTransferPrice: 60_000 });
  const nov = stock({ transferDate: D("2024-11-15"), perShareTransferPrice: 140_000 });

  it("C4-1 주식 그룹 — 3월 2,000천 · 11월 500천 공제, 과세표준 합 9,500천", () => {
    const r = calculateStockTransferTaxAggregate([mar, nov], "aggregate");
    expect(r.items[0].basicDeduction).toBe(2_000_000);
    expect(r.items[0].taxBase).toBe(0);
    expect(r.items[1].basicDeduction).toBe(500_000);
    expect(r.items[1].taxBase).toBe(9_500_000);
    expect(r.basicDeductionByGroup.stock).toBe(BASIC);
    expect(r.totalTaxBase).toBe(9_500_000);
  });

  it("C4-2 🔒 입력 순서가 달라도 양도일 순으로 공제한다 (11월분을 앞에 입력)", () => {
    const r = calculateStockTransferTaxAggregate([nov, mar], "aggregate");
    expect(r.items[0].basicDeduction).toBe(500_000); // 11월분
    expect(r.items[0].taxBase).toBe(9_500_000);
    expect(r.items[1].basicDeduction).toBe(2_000_000); // 3월분
    expect(r.items[1].taxBase).toBe(0);
    expect(r.totalTaxBase).toBe(9_500_000);
  });

  it("C4-3 그룹 분리 — 주식 그룹이 250만원을 다 써도 부동산 등 그룹 공제는 따로 250만원이다 (50,000천 → 47,500천)", () => {
    // 부동산 등 그룹(자산 1건 50,000천)의 공제는 주식 그룹 사용량과 무관하다 — 엔진이 그룹별로 따로 돈다.
    const re = allocateBasicDeduction(
      [{ idx: 0, income: 50_000_000, transferDate: D("2009-07-01"), reducibleIncome: 0 }],
      BASIC,
      "EARLIEST_TRANSFER",
    );
    expect(re).toEqual([{ idx: 0, amount: BASIC }]);
    expect(50_000_000 - re[0].amount).toBe(47_500_000);

    const st = calculateStockTransferTaxAggregate([mar, nov], "aggregate");
    expect(st.basicDeductionByGroup.stock).toBe(BASIC);
    expect(st.basicDeductionByGroup.real_estate_and_other_asset).toBe(0);
  });
});
