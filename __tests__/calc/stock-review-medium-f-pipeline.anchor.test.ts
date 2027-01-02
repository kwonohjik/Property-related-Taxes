/**
 * 주식 리뷰 묶음 F — 폼 → ④ → ⑫ → ⑭ → 엔진 · ⑧ 배선
 *
 * 손계산(ST-05): KOSDAQ 비대주주 장외 · 중소 외 · 10,000주 × (50,000 − 10,000) = 400,000,000
 *   − 기본공제 2,500,000 → 과세표준 397,500,000 × 20% = 79,500,000. 포괄적 교환이면 0.
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps, validateStep1 } from "@/lib/calc/stock-transfer-tax-validate";
import { judgeSplitSalePeriods, splitSalePeriodMessage } from "@/lib/calc/stock-split-sale-period-gate";
import { judgePrelimMultiPeriod } from "@/lib/calc/stock-prelim-multi-period";
import { stockTransferInputSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-stock-transfer-api";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제코스닥",
    marketType: "kosdaq",
    selfShareRatio: "0.1",
    selfMarketCap: "100000000",
    totalIssuedShares: "10000000",
    priorYearEndDate: "2025-12-31",
    isOnMarketTransaction: false,
    acquisitionDate: "2020-01-02",
    transferDate: "2026-05-20",
    shareCount: "10000",
    transferActualInputMode: "per_share",
    perShareTransferPrice: "50000",
    acquisitionActualInputMode: "per_share",
    perShareAcquisitionPrice: "10000",
    expenseMode: "actual",
    actualExpenses: "0",
    filingDate: "2026-08-31",
    ...o,
  };
}

function run(f: StockTransferFormData) {
  const body = buildStockTransferApiBody(f);
  const parsed = addStockRefines(stockTransferInputSchema).parse(body);
  const input = buildEngineInput(coerceDates(parsed as Record<string, unknown>, [...STOCK_DATE_FIELDS]));
  return { body, result: calculateStockTransferTax(input) };
}

describe("ST-05 ④→⑫→⑭ — isComprehensiveShareExchange", () => {
  it("꺼져 있으면 과세 79,500,000 · 켜면 과세 제외 0", () => {
    expect(validateAllSteps(form())).toEqual([]);
    expect(run(form()).result.calculatedTax).toBe(79_500_000);

    const on = run(form({ isComprehensiveShareExchange: true }));
    expect(on.body.isComprehensiveShareExchange).toBe(true);
    expect(on.result.exemptReason).toBe("share_exchange");
    expect(on.result.finalTax).toBe(0);
  });

  it("비상장에는 값이 남아 있어도 싣지 않는다", () => {
    const body = buildStockTransferApiBody(
      form({ marketType: "unlisted", isComprehensiveShareExchange: true, combinedShareRatio: "0", combinedMarketCap: "0" }),
    );
    expect("isComprehensiveShareExchange" in body).toBe(false);
  });

  it("③ 칸이 없는 옛 저장 자료는 false 로 읽는다", () => {
    expect(normalizeStockFormData({ marketType: "kosdaq" }).isComprehensiveShareExchange).toBe(false);
  });
});

describe("ST-03 ⑧ — 토글 OFF·합산 빈칸", () => {
  const fields = (o: Partial<StockTransferFormData>) =>
    validateStep1(form({ combinedShareRatio: "", combinedMarketCap: "", ...o }))
      .map((e) => e.field)
      .filter((x) => x.startsWith("combined"));

  it.each([
    ["비상장 2026", { marketType: "unlisted" as const }],
    ["코스닥 2022-12-30", { transferDate: "2022-12-30", priorYearEndDate: "2021-12-31" }],
  ])("%s — 두 칸을 요구하고, 0 은 입력으로 받는다", (_, o) => {
    expect(fields(o)).toEqual(["combinedShareRatio", "combinedMarketCap"]);
    expect(fields({ ...o, combinedShareRatio: "0", combinedMarketCap: "0" })).toEqual([]);
  });

  it.each([
    ["코스닥 2023-01-02", { transferDate: "2023-01-02", priorYearEndDate: "2022-12-31" }],
    ["비상장 라목(기타자산)", { marketType: "unlisted" as const, isHeavyRealEstateForRate: true }],
  ])("%s — 요구하지 않는다", (_, o) => {
    expect(fields(o)).toEqual([]);
  });
});

describe("ST-13 — 2017.12.31. 이전 예정신고 기간은 분기", () => {
  const split = (saleDates: string[]) => judgeSplitSalePeriods({ saleDates, clause: "105-1-2", marketType: "unlisted", filingType: "preliminary" });

  it("분할 매도 게이트 — 2017년 2월·5월은 다른 분기, 2019년은 같은 상반기", () => {
    const v = split(["2017-02-10", "2017-05-10"]);
    expect(v).toEqual([{ code: "preliminary_period", clause: "105-1-2", periods: ["2017년 1분기", "2017년 2분기"] }]);
    expect(splitSalePeriodMessage(v[0])).toContain("서로 다른 분기(2017년 1분기·2017년 2분기)");
    expect(split(["2019-02-10", "2019-05-10"])).toEqual([]);
  });

  it("다종목 다중 기간 안내도 같은 축", () => {
    const items = (a: string, b: string) => [
      { clause: "105-1-2" as const, transferDate: a },
      { clause: "105-1-2" as const, transferDate: b },
    ];
    expect(judgePrelimMultiPeriod("preliminary", items("2017-02-10", "2017-05-10"))).toEqual({
      periods: ["2017년 1분기", "2017년 2분기"],
      mixedClauses: false,
    });
    expect(judgePrelimMultiPeriod("preliminary", items("2019-02-10", "2019-05-10"))).toBeUndefined();
  });
});

describe("ST-03 ⑧ — 증여 부담부 비상장: 합산 두 칸", () => {
  const gift = (bgt: Record<string, unknown>) =>
    validateStep(1, {
      ...INITIAL_FORM,
      giftDate: "2025-06-02",
      stockItems: [
        {
          id: "u1",
          name: "비상장",
          category: "unlisted_stock",
          marketValue: 5_000_000_000,
          assumedDebtForGift: 1_000_000_000,
          unlistedStockData: { totalShares: 100_000, ownedShares: 10_000 },
          burdenedGiftStockTransferTax: {
            marketType: "unlisted",
            acquisitionDate: "2015-03-02",
            acquisitionMode: "actual",
            actualAcquisitionPrice: 500_000_000,
            ...bgt,
          },
        },
      ],
    } as unknown as FormState);

  it("빈칸이면 지분율 → 시가총액 순으로 막고, 0 은 입력으로 받는다", () => {
    expect(gift({})).toContain("합산 지분율(본인 포함)");
    expect(gift({ combinedShareRatioPercent: 0 })).toContain("합산 시가총액(본인 포함)");
    expect(gift({ combinedShareRatioPercent: 0, combinedMarketCap: 0 })).toBeNull();
  });
});

describe("ST-03 ④ — 숨은 합산 칸에 남은 값은 보내지 않는다", () => {
  // 장내 코스닥 · 본인 미보유 · 예전에 적은 합산 5%·200억이 남은 폼
  const stale = (o: Partial<StockTransferFormData>) =>
    form({
      isOnMarketTransaction: true,
      selfShareRatio: "0",
      selfMarketCap: "0",
      combinedShareRatio: "5",
      combinedMarketCap: "20000000000",
      ...o,
    });

  it("2023년 이후 상장 · 토글 OFF → 비대주주 0, 토글 ON → 대주주", () => {
    const off = run(stale({}));
    expect(off.body).toMatchObject({ combinedShareRatio: 0, combinedMarketCap: 0 });
    expect(off.result.finalTax).toBe(0);
    const on = run(stale({ isLargestShareholderGroup: true }));
    expect(on.body).toMatchObject({ combinedShareRatio: 0.05, combinedMarketCap: 20_000_000_000 });
    // 397,500,000 × 25% − 15,000,000
    expect(on.result.calculatedTax).toBe(84_375_000);
  });

  it("2022.12.31. 이전 상장은 토글 없이 보낸다", () => {
    const r = run(stale({ transferDate: "2022-12-30", priorYearEndDate: "2021-12-31", filingDate: "2023-02-28" }));
    expect(r.body.combinedShareRatio).toBe(0.05);
    expect(r.result.calculatedTax).toBe(84_375_000);
  });

  it("부담부증여 상장 — 같은 규칙", () => {
    const body = (giftDate: string, bgt: Record<string, unknown> = {}) =>
      buildGiftStockBurdenedTransferBody(
        {
          id: "s1",
          name: "예제",
          category: "listed_stock",
          marketValue: 1_500_000_000,
          listedStockShares: 1000,
          assumedDebtForGift: 500_000_000,
          burdenedGiftStockTransferTax: {
            marketType: "kosdaq",
            acquisitionDate: "2015-03-02",
            acquisitionMode: "actual",
            actualAcquisitionPrice: 300_000_000,
            combinedShareRatioPercent: 5,
            combinedMarketCap: 20_000_000_000,
            ...bgt,
          },
        } as unknown as EstateItem,
        { giftDate } as unknown as FormState,
      );
    expect(body("2025-06-02")).toMatchObject({ combinedShareRatio: 0, combinedMarketCap: 0 });
    expect(body("2025-06-02", { isLargestShareholderGroup: true })).toMatchObject({ combinedShareRatio: 0.05 });
    expect(body("2022-06-02")).toMatchObject({ combinedShareRatio: 0.05, combinedMarketCap: 20_000_000_000 });
  });
});
