/**
 * 국외전출세 2호·혼합 지방소득세의 경정 공제 10% (ST-67) anchor
 *
 * 설계: docs/02-design/features/stock-review-high-D.engine.design.md §2.2·§2.5 — 수치는 설계 표의 손계산이다(엔진 실행값 복사 아님).
 * 법령: 지방세특례제한법 §167의2① 「공제ㆍ감면되는 금액 … 의 100분의 10」 · 지방세법 §103의3⑧(단일표) · §103의4(0 하한)
 *
 *   H1 코스닥 10,000주 · 취득 10,000/주 · 출국일 시가 50,000/주        → 차익 400,000,000 (1호)
 *   F1 국외주식 1,000주 · 취득 480,000/주 · 출국일 시가 1,400,000/주   → 차익 920,000,000 (2호)
 *   혼합 배분 1호 2,500,000 / 2호 0 · 출국 2027-01-01
 */
import { describe, it, expect } from "vitest";
import { calculateExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax";
import { STOCK_EXIT_TAX_2027 } from "@/lib/tax-engine/legal-codes/stock-exit-tax-2027";
import type {
  ExitTaxHolding,
  ExitTaxHoldingActualTransfer,
  ExitTaxInput,
  ExitTaxResult,
} from "@/lib/tax-engine/stock-transfer/types/exit-tax.types";

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

function h1(over: Partial<ExitTaxHolding> = {}): ExitTaxHolding {
  return {
    id: "h1",
    stockName: "H1 코스닥",
    marketType: "kosdaq",
    shareCount: 10_000,
    acquisitionDate: utc(2015, 1, 1),
    perShareAcquisitionPrice: 10_000,
    departureDayValuationMode: "market_price",
    departureDayMarketPrice: 50_000,
    ...over,
  };
}

function f1(over: Partial<ExitTaxHolding> = {}): ExitTaxHolding {
  return {
    id: "f1",
    stockName: "F1 국외주식",
    marketType: "foreign_stock",
    isListedForeignCorp: true,
    shareCount: 1_000,
    acquisitionDate: utc(2018, 1, 1),
    perShareAcquisitionPrice: 480_000,
    departureDayValuationMode: "market_price",
    departureDayMarketPrice: 1_400_000,
    ...over,
  };
}

function input(holdings: ExitTaxHolding[], over: Partial<ExitTaxInput> = {}): ExitTaxInput {
  return {
    marketType: "exit_tax",
    yearsResidentLast10: 10,
    departureDate: utc(2027, 1, 1),
    isMajorShareholder: true,
    holdings,
    deferralRequested: false,
    deferralReason: "none",
    foreignTaxExclusionReason: "none",
    hasFiledHoldingsReport: true,
    reenteredWithin5Years: false,
    ...over,
  } as ExitTaxInput;
}

const MIXED = { basicDeductionAllocation: { clause1: 2_500_000, clause2b: 0 } };

const h1Sold = (shareCount: number, pricePerShare = 30_000): ExitTaxHoldingActualTransfer => ({
  shareCount,
  pricePerShare,
});
const f1Sold = (
  shareCount: number,
  priceForeign = 1_000,
  exchangeRate = 1_200,
  extra: Partial<ExitTaxHoldingActualTransfer> = {},
): ExitTaxHoldingActualTransfer => ({ shareCount, priceForeign, exchangeRate, ...extra });

type Expected = {
  incomeTax: number;
  finalTax: number;
  local: number;
  alternative?: number;
  totalTax: number;
  /** [지방 산출세액, 공제액] — 없으면 두 echo가 모두 없어야 한다 */
  echo?: [number, number];
};

function check(r: ExitTaxResult, e: Expected) {
  expect(r.incomeTax).toBe(e.incomeTax);
  expect(r.finalTax).toBe(e.finalTax);
  expect(r.localIncomeTax).toBe(e.local);
  expect(r.localIncomeTaxAlternative).toBe(e.alternative);
  expect(r.totalTax).toBe(e.totalTax);
  expect(r.localIncomeTaxBeforeCredit).toBe(e.echo?.[0]);
  expect(r.localIncomeTaxCredit).toBe(e.echo?.[1]);
}

const has167 = (r: ExitTaxResult) => r.appliedRules.includes(STOCK_EXIT_TAX_2027.LOCAL_CREDIT_167_2);
const leftoverNotice = (r: ExitTaxResult) => r.warnings.filter((w) => w.includes("경정 후 세액이 0이어도 지방소득세가 남습니다"));

describe("ST-67 2호·혼합 지방소득세 — 경정 공제 10%", () => {
  it("B0 1호 단일 전량 30,000 (대조) — 종전과 같고 echo·§167의2 표시 없음", () => {
    const r = calculateExitTax(input([h1()], { actualTransferPricePerShare: 30_000 }));
    check(r, { incomeTax: 84_375_000, finalTax: 39_500_000, local: 3_950_000, totalTax: 43_450_000 });
    expect(has167(r)).toBe(false);
    expect(leftoverNotice(r)).toHaveLength(0);
  });

  it("B1 2호나 전량 1,000 USD × 1,200 — 21,437,500 − 4,000,000", () => {
    const r = calculateExitTax(input([f1({ actualTransfer: f1Sold(1_000) })]));
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 143_500_000,
      local: 17_437_500,
      alternative: 14_350_000,
      totalTax: 160_937_500,
      echo: [21_437_500, 4_000_000],
    });
    expect(has167(r)).toBe(true);
    expect(r.warnings.some((w) => w.includes("§167의2①") && w.includes("17,437,500원"))).toBe(true);
    expect(leftoverNotice(r)).toHaveLength(0);
  });

  it("B2 2호가(내국법인 중소기업) 같은 양도", () => {
    const r = calculateExitTax(
      input([f1({ isListedForeignCorp: false, isSmallMediumEnterprise: true, actualTransfer: f1Sold(1_000) })]),
    );
    check(r, {
      incomeTax: 91_750_000,
      finalTax: 71_750_000,
      local: 19_437_500,
      alternative: 7_175_000,
      totalTax: 91_187_500,
      echo: [21_437_500, 2_000_000],
    });
  });

  it("B3 1 USD에 양도 — 결정세액 0, 표 산출과 10%의 차액 3,087,500이 남는다(고지)", () => {
    const r = calculateExitTax(input([f1({ actualTransfer: f1Sold(1_000, 1) })]));
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 0,
      local: 3_087_500,
      alternative: 0,
      totalTax: 3_087_500,
      echo: [21_437_500, 18_350_000],
    });
    expect(leftoverNotice(r)).toHaveLength(1);
  });

  it("B4 2호나 400주만", () => {
    const r = calculateExitTax(input([f1({ actualTransfer: f1Sold(400) })]));
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 167_500_000,
      local: 19_837_500,
      alternative: 16_750_000,
      totalTax: 187_337_500,
      echo: [21_437_500, 1_600_000],
    });
  });

  it("B5 혼합 H1 4,000주 30,000 + F1 500주 800 USD × 1,350 + 외국납부세액 20,000,000", () => {
    const r = calculateExitTax(
      input(
        [
          h1({ actualTransfer: h1Sold(4_000) }),
          f1({ actualTransfer: f1Sold(500, 800, 1_350, { foreignTaxPaid: 20_000_000 }) }),
        ],
        MIXED,
      ),
    );
    check(r, {
      incomeTax: 268_375_000,
      finalTax: 196_375_000,
      local: 22_737_500,
      alternative: 19_637_500,
      totalTax: 219_112_500,
      echo: [29_937_500, 7_200_000],
    });
    expect(has167(r)).toBe(true);
    // 합산 과세표준 직독 비교값도 같은 공제: 31,437,500 − 7,200,000
    expect(r.warnings.some((w) => w.includes("24,237,500원"))).toBe(true);
  });

  it("B6 혼합 전량 (H1 40,000 · F1 1,000 USD × 1,200)", () => {
    const r = calculateExitTax(
      input(
        [h1({ actualTransfer: h1Sold(10_000, 40_000) }), f1({ actualTransfer: f1Sold(1_000) })],
        MIXED,
      ),
    );
    check(r, {
      incomeTax: 268_375_000,
      finalTax: 203_500_000,
      local: 23_450_000,
      alternative: 20_350_000,
      totalTax: 226_950_000,
      echo: [29_937_500, 6_487_500],
    });
    expect(r.warnings.some((w) => w.includes("24,950,000원"))).toBe(true);
  });

  it("B7 내국법인 2호 + 원천징수 5,000,000 — 비거주자 공제도 10% 반영", () => {
    const r = calculateExitTax(
      input([
        f1({
          isListedForeignCorp: false,
          actualTransfer: f1Sold(1_000, 1_000, 1_200, { domesticSourceTaxWithheld: 5_000_000 }),
        }),
      ]),
    );
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 138_500_000,
      local: 16_937_500,
      alternative: 13_850_000,
      totalTax: 155_437_500,
      echo: [21_437_500, 4_500_000],
    });
  });

  it("B8 2호, 실제 1,200 USD(상승) + 외국납부세액 30,000,000", () => {
    const r = calculateExitTax(
      input([f1({ actualTransfer: f1Sold(1_000, 1_200, 1_200, { foreignTaxPaid: 30_000_000 }) })]),
    );
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 154_750_000,
      local: 18_562_500,
      alternative: 15_475_000,
      totalTax: 173_312_500,
      echo: [21_437_500, 2_875_000],
    });
  });

  it("B8-2 공제액에 원 단위 끝수가 있어도 참고값은 (산출세액 − 경정 공제) × 10%다 — 113,499,999 × 10% → 11,349,990", () => {
    const r = calculateExitTax(input([f1({ actualTransfer: f1Sold(1_000, 1_000, 1_200, { foreignTaxPaid: 30_000_001 }) })]));
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 113_499_999,
      local: 14_437_500,
      alternative: 11_349_990,
      totalTax: 127_937_499,
      echo: [21_437_500, 7_000_000],
    });
  });

  it("B9 2호 매도 전 — 공제 0이면 echo 없음", () => {
    const r = calculateExitTax(input([f1()]));
    check(r, {
      incomeTax: 183_500_000,
      finalTax: 183_500_000,
      local: 21_437_500,
      alternative: 18_350_000,
      totalTax: 204_937_500,
    });
    expect(has167(r)).toBe(false);
  });

  it("B10 혼합 매도 전 — 공제 0이면 echo 없음", () => {
    const r = calculateExitTax(input([h1(), f1()], MIXED));
    check(r, {
      incomeTax: 268_375_000,
      finalTax: 268_375_000,
      local: 29_937_500,
      alternative: 26_837_500,
      totalTax: 298_312_500,
    });
    expect(has167(r)).toBe(false);
  });

  it("B11 B1 + 5년 이내 재입국 — 환급 예정액에 공제 후 지방소득세", () => {
    const r = calculateExitTax(input([f1({ actualTransfer: f1Sold(1_000) })], { reenteredWithin5Years: true }));
    expect(r.reentryRefund?.amount).toBe(160_937_500);
  });

  it("B12 혼합 끝수 — 산출 단계의 구분별 10원 절사는 바꾸지 않는다", () => {
    const r = calculateExitTax(
      input(
        [
          h1({ shareCount: 1, perShareAcquisitionPrice: 0, departureDayMarketPrice: 400_000_200 }),
          f1({ shareCount: 1, perShareAcquisitionPrice: 0, departureDayMarketPrice: 920_000_200 }),
        ],
        MIXED,
      ),
    );
    check(r, {
      incomeTax: 268_375_090,
      finalTax: 268_375_090,
      local: 29_937_500,
      alternative: 26_837_500,
      totalTax: 298_312_590,
    });
  });
});
