/**
 * @vitest-environment jsdom
 *
 * RO2612 X-stock — 주식 엔진·표시 묶음 anchor (계산 결과 화면·인쇄 출력 리뷰 2026-12, Wave 2b)
 *
 *   X-01  대주주 시총 기준이 없는 시기(코스피 2014.1.1. 전 등) — 엔진 echo가 Infinity가 아니라 null이라
 *         route `finiteJson` 가드를 통과하고, JSON 왕복 뒤에도 판정 카드가 「시총 기준 없음」으로 그려진다
 *   X-10  2018년 출국 국외전출세 — 결과 카드·신고서 23·24행이 100분의 20 단일세율로 표시된다
 *   X-08  2027.1.1. 이후 출국 국외주식 단일 구분(2호) — 신고서 01·23·24행이 §118의11 2호·§94①3 다목을 인용한다
 *   X-04  상장 1개월 종가평균·비상장 보충평가 환산 — 신고서 12-1·12-2(환산 분자·분모)가 엔진 echo로 채워져
 *         floor(07 × 12-1 ÷ 12-2) = 11 항등식이 선다
 *   X-22  다종목 합산 요약이 `aggregate-summary` PrintSection 안에 있어 출력 항목 선택을 따른다 · 「다시 계산」 버튼은 print:hidden
 *   X-SB  다종목 사이드바에 전자신고 세액공제 줄(있을 때만)
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type {
  StockTransferInput,
  StockTransferResult,
} from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { findNonFiniteNumbers } from "@/lib/api/non-finite-guard";
import { MajorShareholderResultCard } from "@/components/calc/results/StockMajorShareholderResultCard";
import { calculateExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax";
import type { ExitTaxInput, ExitTaxHolding } from "@/lib/tax-engine/stock-transfer/types/exit-tax.types";
import { toStockTransferResultFromExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax-filing-adapter";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { ExitTaxResultCard } from "@/components/calc/results/ExitTaxResultCard";
import { validateStep1ExitTax } from "@/lib/calc/stock-transfer-tax-validate-exit";
import { Step4 } from "@/app/calc/stock-transfer-tax/steps/Step4";

/* jsdom에는 IndexedDB가 없다 — 결과뷰 머리말 훅의 Dexie 접근을 끊는다 */
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

const D = (s: string) => new Date(s);

function input(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.03, selfMarketCap: 0, isLargestShareholderGroup: false,
    combinedShareRatio: 0.03, combinedMarketCap: 0, priorYearEndDate: D("2023-12-31"), isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
    isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: D("2022-01-01"),
    transferDate: D("2024-06-01"), shareCount: 100, totalIssuedShares: 1_000_000, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 500_000, acquisitionMode: "actual", perShareAcquisitionPrice: 100_000,
    acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0,
    filingType: "preliminary", filingDate: D("2024-08-31"), isElectronicFiling: false, filingViolation: "none", isFraudulent: false,
    isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
    ...o,
  } as StockTransferInput;
}

/** route 응답과 같은 경로 — JSON 직렬화 후 역직렬화(Date는 문자열이 되지만 카드는 쓰지 않는다) */
const roundTrip = (r: StockTransferResult): StockTransferResult => JSON.parse(JSON.stringify(r));

describe("X-01 시총 기준 없는 시기 — echo null · JSON 왕복 · 카드", () => {
  // 코스피 1999-06-01 양도 · 지분율 6% 대주주 — 임계표 1999.1.1.~1999.12.31. 행(시총 기준 없음 · 2000년부터 100억)
  const major2010 = input({
    transferDate: D("1999-06-01"), acquisitionDate: D("1998-01-01"), priorYearEndDate: D("1998-12-31"),
    filingDate: D("1999-08-31"), selfShareRatio: 0.06, combinedShareRatio: 0.06,
  });
  // 같은 시기 장내 소액주주 — 비과세 분기도 같은 카드를 그린다
  const nonMajor2010 = input({
    transferDate: D("1999-06-01"), acquisitionDate: D("1998-01-01"), priorYearEndDate: D("1998-12-31"),
    filingDate: D("1999-08-31"), isMajorShareholder: false, selfShareRatio: 0.0001, combinedShareRatio: 0.0001,
  });

  it("엔진 결과에 NaN·Infinity가 없다(route finiteJson 500 차단 해소) — 시총 기준은 null", () => {
    for (const inp of [major2010, nonMajor2010]) {
      const r = calculateStockTransferTax(inp);
      expect(findNonFiniteNumbers(r)).toEqual([]);
      expect(r.appliedThreshold?.marketCap).toBeNull();
      expect(r.appliedThreshold?.shareRatio).toBe(0.05);
    }
  });

  it("JSON 왕복 결과로 카드가 깨지지 않고 「시총 기준: 없음」을 그린다", () => {
    for (const inp of [major2010, nonMajor2010]) {
      const r = roundTrip(calculateStockTransferTax(inp));
      const { container } = render(<MajorShareholderResultCard result={r} />);
      expect(container.textContent).toContain("시총 기준: 없음");
      cleanup();
    }
  });

  it("시총 기준이 있는 시기(2024)는 종전대로 금액을 그린다", () => {
    const r = roundTrip(calculateStockTransferTax(input()));
    expect(r.appliedThreshold?.marketCap).toBe(5_000_000_000);
    const { container } = render(<MajorShareholderResultCard result={r} />);
    expect(container.textContent).toContain("시총 기준: 5,000,000,000");
  });
});

// ── 국외전출세 ───────────────────────────────────────────────────
function exitInput(departure: string, holding: Partial<ExitTaxHolding> = {}): ExitTaxInput {
  return {
    marketType: "exit_tax", yearsResidentLast10: 10, departureDate: D(departure), isMajorShareholder: true,
    holdings: [{
      id: "h1", stockName: "H1", marketType: "kospi", shareCount: 100_000, acquisitionDate: D("2010-01-01"),
      perShareAcquisitionPrice: 20_000, departureDayValuationMode: "market_price", departureDayMarketPrice: 50_000,
      ...holding,
    } as ExitTaxHolding],
    deferralRequested: false, deferralReason: "none", foreignTaxExclusionReason: "none",
    hasFiledHoldingsReport: true, reenteredWithin5Years: false,
  };
}

function filingRows(departure: string, holding: Partial<ExitTaxHolding> = {}) {
  const r = calculateExitTax(exitInput(departure, holding));
  const a = toStockTransferResultFromExitTax(r, { departureDate: D(departure), totalShareCount: 1 });
  const { columns } = deriveColumns(a);
  const rows = buildRows(a, columns);
  const row = (no: string) => rows.find((x) => x.label.trim().startsWith(`${no}.`));
  return { r, row };
}

describe("X-10 2018년 출국 국외전출세 — 100분의 20 단일세율 표시", () => {
  it("결과 카드가 누진 문구 대신 단일세율 문구·「과세표준 × 20%」를 그린다", () => {
    const r = calculateExitTax(exitInput("2018-06-01"));
    const { container } = render(<ExitTaxResultCard result={r} />);
    const t = container.textContent ?? "";
    expect(t).toContain("과세표준의 100분의 20 단일세율");
    expect(t).toContain("산출세액 = 과세표준 × 20%");
    expect(t).not.toContain("초과분 25%");
    expect(t).not.toContain("§104①11가목2)준용"); // 2018 시행본은 단일세율 — 준용 인용 없음
    expect(t).toContain("599,500,000");
  });

  it("신고서 23행 세율 = 20% 단일세율, 24행 누진공제 라벨에 §104①11 준용을 쓰지 않는다", () => {
    const { row } = filingRows("2018-06-01");
    expect(row("23")?.values.total).toBe("20%"); // 칸에는 율만 — 근거는 주석(2026-12-18 Q-2)
    expect(row("23")?.labelNote).toContain("20% (§118의11 단일세율 — 2019.1.1. 전 출국분)");
    expect(row("24")?.labelNote).toContain("단일세율 — 누진공제 없음"); // 근거는 labelNote(2026-12-18 Q-2)
    expect(row("25")?.values.total).toBe(599_500_000);
  });

  it("⑧ — 2018.1.1. 전 출국은 엔진과 같은 술어로 차단(2017-12-31 차단 · 2018-01-01 통과)", () => {
    const err = (d: string) =>
      validateStep1ExitTax({ ...createInitialStockFormData(), marketType: "exit_tax", etDepartureDate: d })
        .filter((e) => e.field === "etDepartureDate" && e.severity === "error");
    expect(err("2017-12-31").some((e) => e.message.includes("2018.1.1. 이후 출국"))).toBe(true);
    expect(err("2018-01-01")).toEqual([]);
  });

  it("2019-01-01 출국은 종전 라벨(누진)", () => {
    const { row } = filingRows("2019-01-01");
    expect(row("23")?.values.total).toBe("25%"); // 칸에는 율만 — 근거는 주석(2026-12-18 Q-2)
    expect(row("23")?.labelNote).toContain("25% (§118의11 → §104①11 가목2) 준용)");
  });
});

describe("X-08 2027.1.1. 이후 출국 국외주식 단일 구분 — 신고서 조문", () => {
  // 국외상장주식 1종목(출국일 가액 14억 — 5억 초과라 제외되지 않음) → 2호나목 20%
  const foreign = {
    marketType: "foreign_stock", isListedForeignCorp: true, shareCount: 1000, acquisitionDate: D("2018-01-01"),
    perShareAcquisitionPrice: 480_000, departureDayMarketPrice: 1_400_000,
  } as Partial<ExitTaxHolding>;

  it("01·23·24행이 §118의11 2호나목·§94①3 다목을 인용한다", () => {
    const { r, row } = filingRows("2027-03-02", foreign);
    expect(r.bucketDetails?.map((b) => b.bucket)).toEqual(["clause2b"]);
    expect(row("01")?.values.total).toBe("§118의9 — 국외전출 간주양도 (§94①3 다목 국외주식)");
    expect(row("23")?.values.total).toBe("20%"); // 칸에는 율만 — 근거는 주석(2026-12-18 Q-2)
    expect(row("23")?.labelNote).toContain("20% (§118의11 2호나목 — 그 밖의 주식등)");
    expect(row("24")?.labelNote).toContain("§118의11 2호 — 단일세율");
    expect(row("24")?.labelNote).not.toContain("§104①11");
  });

  it("2호가목(중소기업 10%)도 같은 축", () => {
    const { row } = filingRows("2027-03-02", { ...foreign, isListedForeignCorp: false, isSmallMediumEnterprise: true });
    expect(row("23")?.values.total).toBe("10%"); // 칸에는 율만 — 근거는 주석(2026-12-18 Q-2)
    expect(row("23")?.labelNote).toContain("10% (§118의11 2호가목 — 중소기업의 주식등)");
  });

  it("2027 이후라도 국내 1호 단독이면 종전 라벨(§94①3 가·나목 및 §94①4 다·라목)", () => {
    const { row } = filingRows("2027-03-02");
    expect(row("01")?.values.total).toBe("§118의9 — 국외전출 간주양도 (§94①3 가·나목 및 §94①4 다·라목 주식)");
  });
});

describe("X-04 환산취득가 신고서 12-1·12-2 — 상장 종가평균·비상장 보충평가", () => {
  function rowsOf(r: StockTransferResult) {
    const { columns } = deriveColumns(r);
    const rows = buildRows(r, columns);
    const row = (no: string) => rows.find((x) => x.label.trim().startsWith(`${no}.`))?.values.total;
    return { r07: row("07"), r11: row("11"), r121: row("12-1"), r122: row("12-2") };
  }

  it("상장(코스피) 1개월 종가평균 환산 — 12-1 = 100,000 · 12-2 = 480,000 · 11 = 10,416,666", () => {
    const r = calculateStockTransferTax(
      input({
        perShareTransferPrice: 500_000, acquisitionMode: "estimated", perShareAcquisitionPrice: undefined,
        acquisitionDatePriceAvg1Month: 100_000, transferDatePriceAvg1Month: 480_000,
      }),
    );
    expect(r.valuationDetail?.method).toBe("monthly_avg_listed");
    const { r07, r11, r121, r122 } = rowsOf(r);
    expect(r121).toBe(100_000);
    expect(r122).toBe(480_000);
    expect(r11).toBe(10_416_666);
    expect(Math.floor(((r07 as number) * (r121 as number)) / (r122 as number))).toBe(r11);
  });

  it("비상장 보충평가 환산 — 12-1·12-2가 채워지고 floor(07 × 12-1 ÷ 12-2) = 11", () => {
    const r = calculateStockTransferTax(
      input({
        marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, combinedShareRatio: 0,
        isSmallMediumEnterprise: true, acquisitionDate: D("2015-01-02"), transferDate: D("2024-06-03"),
        shareCount: 2000, perShareTransferPrice: 50_000, acquisitionMode: "estimated", perShareAcquisitionPrice: undefined,
        transferYearNetIncomePerShare: 3000, transferYearNetAssetPerShare: 40_000,
        acquisitionYearNetIncomePerShare: 1000, acquisitionYearNetAssetPerShare: 10_000, expenseMode: "estimated",
      }),
    );
    expect(r.valuationDetail?.method).toBe("weighted_avg");
    const { r07, r11, r121, r122 } = rowsOf(r);
    expect(typeof r121).toBe("number");
    expect(typeof r122).toBe("number");
    expect(r121).toBe(r.valuationDetail?.finalPerShareValue);
    expect(Math.floor(((r07 as number) * (r121 as number)) / (r122 as number))).toBe(r11);
  });
});

// ── 다종목 ──────────────────────────────────────────────────────
const multiInputs = [
  input(),
  input({ marketType: "kosdaq", shareCount: 500, perShareTransferPrice: 200_000, perShareAcquisitionPrice: 50_000 }),
];

describe("X-22 다종목 합산 요약 — 출력 항목 선택을 따른다", () => {
  it("요약 블록이 `aggregate-summary` PrintSection 안에 있고, 미선택이면 print:hidden", () => {
    const agg = calculateStockTransferTaxAggregate(multiInputs as never);
    const last = agg.items[agg.items.length - 1];
    const { container } = render(
      <StockTransferTaxResultView
        result={last}
        shareCount={500}
        aggregate={{ items: agg.items, aggregated: agg }}
        aggregateSummary={<div data-testid="x22-summary">합산 요약</div>}
      />,
    );
    const summary = container.querySelector('[data-testid="x22-summary"]');
    expect(summary).not.toBeNull();
    const section = summary!.closest('[data-print-id="aggregate-summary"]');
    expect(section).not.toBeNull();
    expect(section!.className).toContain("print:hidden");
  });
});

describe("X-22 Step4 배선 — Calculator가 넘긴 요약이 결과뷰 PrintSection에 닿고, 「다시 계산」은 인쇄되지 않는다", () => {
  const form = { ...createInitialStockFormData(), marketType: "kosdaq" as const };

  it("다종목 결과 — 요약이 `aggregate-summary` 안에 있고 「다시 계산」 버튼의 조상이 print:hidden", () => {
    const agg = calculateStockTransferTaxAggregate(multiInputs as never);
    const last = agg.items[agg.items.length - 1];
    const { container, getByRole } = render(
      <Step4
        result={last}
        form={form}
        error={null}
        isLoading={false}
        onCalculate={vi.fn()}
        aggregate={{ items: agg.items, aggregated: agg }}
        aggregateSummary={<div data-testid="x22-step4-summary">합산 요약</div>}
      />,
    );
    const summary = container.querySelector('[data-testid="x22-step4-summary"]');
    expect(summary).not.toBeNull();
    expect(summary!.closest('[data-print-id="aggregate-summary"]')).not.toBeNull();

    const recalc = getByRole("button", { name: "다시 계산" });
    expect(recalc.closest(".print\\:hidden")).not.toBeNull();
  });

  it("계산 오류 — 「다시 계산」 버튼이 print:hidden", () => {
    const { getByRole } = render(
      <Step4 result={null} form={form} error="계산 실패" isLoading={false} onCalculate={vi.fn()} />,
    );
    const recalc = getByRole("button", { name: "다시 계산" });
    expect(recalc.closest(".print\\:hidden")).not.toBeNull();
  });
});

describe("X-SB 다종목 사이드바 — 전자신고 세액공제 줄", () => {
  function sidebarText(efiling: boolean) {
    const inputs = multiInputs.map((i) => ({ ...i, isElectronicFiling: efiling }));
    const agg = calculateStockTransferTaxAggregate(inputs as never);
    useStockTransferStore.setState({
      formData: { ...createInitialStockFormData(), marketType: "kosdaq" },
      savedItems: [{ ...createInitialStockFormData(), marketType: "kospi" }],
      result: agg.items[agg.items.length - 1],
      aggregateResult: agg,
    });
    const { container } = render(<StockSidebar currentStep={3} onStepClick={() => {}} />);
    return { text: container.textContent ?? "", agg };
  }

  it("공제가 있으면 「△ 전자신고 세액공제」 줄", () => {
    const { text, agg } = sidebarText(true);
    expect(agg.electronicFilingCredit).toBeGreaterThan(0); // 전제
    expect(text).toContain(`△ 전자신고 세액공제-${agg.electronicFilingCredit.toLocaleString()}`);
    cleanup();
  });

  it("공제가 없으면 줄이 없다(0원 제외)", () => {
    const { text } = sidebarText(false);
    expect(text).not.toContain("전자신고 세액공제");
  });
});
