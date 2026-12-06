/**
 * @vitest-environment jsdom
 *
 * 별지 제4호 부표3 제5쪽 ①②③ · 제6쪽 사-합병 행 — 합병 합산(상증통 63-56…12) 표시 anchor (표시만, 평가액 불변)
 *
 * 합병 후 3년 미경과면 엔진은 영업권 가.를 합산 순손익액(mergerResult.combined)으로, 아.를 합산 1주당
 * (mergerResult.perShare)으로 가중평균한다(상증령 §59③ 준용 §56①·② + 상증통 63-56…12 제2호).
 * 종전 제5쪽 ①②③은 회사 단독 finalNetIncome(30M·20M·10M → 23,333,333 ≠ 가. 27,333,333), 제6쪽 사 행은
 * 회사 단독 1주당(20,000·13,333·6,666 → 15,555 ≠ 아. 23,777)만 적어 표에서 가.·아.를 검산할 수 없었다.
 */
import { describe, it, expect } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { BesshiForm4Buppyo3PrintView } from "@/components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView";
import { resolveP5FiscalYearRows } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { BESSHI_P5_SECTION6 } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { BESSHI_P6_SECTION7 } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

function collectText(node: ReactNode): string {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") {
      try {
        return collectText((el.type as (p: unknown) => ReactNode)(el.props));
      } catch {
        return collectText(el.props.children);
      }
    }
    return collectText(el.props.children);
  }
  return "";
}

const pdfText = (input: UnlistedStockValuationInput) => collectText(UnlistedStockBesshiPdfDocument({ input }));

function screenDom(input: UnlistedStockValuationInput): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = renderToStaticMarkup(<BesshiForm4Buppyo3PrintView input={input} />);
  return root;
}

/** 제5쪽 행 금액 칸(col2 — 뒤에서 두 번째 td) */
function p5Amount(root: HTMLElement, testid: string): number {
  const cells = root.querySelector(`[data-testid="${testid}"]`)!.querySelectorAll("td");
  return parseInt((cells[cells.length - 2]?.textContent || "").replace(/[^0-9-]/g, ""), 10);
}

/** U-30 합병 시료 금액 ×10 · 발행주식총수 1,500 — 12개월 사업연도 · 2023.1.1. 합병 · 피합병 2022년 12M */
const NO_MERGER: UnlistedStockValuationInput = {
  corpName: "㈜합병",
  businessStartDate: new Date("2010-01-01"),
  evaluationDate: new Date("2024-03-31"),
  faceValuePerShare: 5_000,
  totalShares: 1_500,
  ownedShares: 500,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearStartDate: new Date("2023-01-01"), fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 30_000_000 },
    { fiscalYearLabel: "2022", fiscalYearStartDate: new Date("2022-01-01"), fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 20_000_000 },
    { fiscalYearLabel: "2021", fiscalYearStartDate: new Date("2021-01-01"), fiscalYearEndDate: new Date("2021-12-31"), taxableIncome: 10_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 100_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 40_000_000, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "small",
};

const MERGED: UnlistedStockValuationInput = {
  ...NO_MERGER,
  mergerContext: {
    mergerRegistrationDate: new Date("2023-01-01"),
    acquirer: [
      { shares: 1_000, netIncome: 30_000_000, startDate: new Date("2023-01-01"), endDate: new Date("2023-12-31") },
      { shares: 1_000, netIncome: 20_000_000, startDate: new Date("2022-01-01"), endDate: new Date("2022-12-31") },
      { shares: 1_000, netIncome: 10_000_000, startDate: new Date("2021-01-01"), endDate: new Date("2021-12-31") },
    ],
    targetFiscalYears: [{ netIncome: 12_000_000, startDate: new Date("2022-01-01"), endDate: new Date("2022-12-31") }],
    postMergerShares: 1_500,
  },
};

const ROW_NOTE = "합병 합산(상증통 63-56…12) · 합병법인 20,000,000 + 피합병법인 안분 12,000,000";
const weighted = ([a, b, c]: number[]) => Math.floor((a * 3 + b * 2 + c) / 6);

describe("합병 합산 — 제5쪽 ①②③ = 가.의 입력값(mergerResult.combined)", () => {
  const r = evaluateUnlistedStockV2(MERGED);

  it("(a) 공용 resolver 행 = [30M, 32M, 10M] · floor((①×3+②×2+③)/6) = 27,333,333 = 가.", () => {
    expect(r.mergerApplied).toBe(true);
    const rows = resolveP5FiscalYearRows(
      r.fiscalYearBreakdowns, r.annualizationApplied, r.annualizedCompanyNetIncome, r.mergerResult,
    );
    const amounts = rows.map((x) => x.amount);
    expect(amounts).toEqual([30_000_000, 32_000_000, 10_000_000]);
    expect(weighted(amounts)).toBe(27_333_333);
    expect(r.goodwillCalculation.weightedAvg3y).toBe(27_333_333);
    // 피합병 안분액이 있는 2년전만 부기
    expect(rows.map((x) => x.extraLines)).toEqual([[], [ROW_NOTE], []]);
  });

  it("(b) 화면 — ①②③ 30M·32M·10M · 가. 재현 · ②에만 합병 부기", () => {
    const root = screenDom(MERGED);
    const amounts = [p5Amount(root, "p5-가-①"), p5Amount(root, "p5-가-②"), p5Amount(root, "p5-가-③")];
    expect(amounts).toEqual([30_000_000, 32_000_000, 10_000_000]);
    expect(p5Amount(root, "p5-가")).toBe(weighted(amounts));
    expect(root.querySelector('[data-testid="p5-가-②"]')!.textContent).toContain(ROW_NOTE);
    expect(root.querySelector('[data-testid="p5-가-①"]')!.textContent).not.toContain("합병 합산");
  });

  it("(b) PDF — 제5쪽 합병 부기 · ② 32,000,000", () => {
    const text = pdfText(MERGED);
    expect(text).toContain(ROW_NOTE);
    expect(text).toContain("32,000,000");
  });
});

describe("합병 합산 — 제6쪽 사-합병 행 = 아.의 입력값(mergerResult.perShare)", () => {
  const r = evaluateUnlistedStockV2(MERGED);

  it("(c) 엔진 전제 — 사 [20,000·13,333·6,666] · 합산 1주당 [30,000·21,333·10,000] · 아 23,777", () => {
    expect(r.fiscalYearBreakdowns.map((fy) => fy.perShareNetIncome)).toEqual([20_000, 13_333, 6_666]);
    expect(r.mergerResult?.perShare).toEqual([30_000, 21_333, 10_000]);
    expect(weighted(r.mergerResult!.perShare)).toBe(23_777);
    expect(r.weightedNetIncomePerShare).toBe(23_777);
  });

  it("(c) 화면 — 사 → 합산 1주당 3칸 · 부기 · floor((×3+×2+)/6) = 아.", () => {
    const row = screenDom(MERGED).querySelector('[data-testid="p6-사-합병"]')!;
    expect(row).not.toBeNull();
    const text = row.textContent ?? "";
    expect(text).toContain("사-합병. 합병 합산 1주당 순손익액 (상증통 63-56…12)");
    expect(text).toContain("20,000 → 30,000");
    expect(text).toContain("13,333 → 21,333");
    expect(text).toContain("6,666 → 10,000");
    expect(text).toContain("상증통 63-56…12 · 합산 순손익액 32,000,000 · 적용 주식수 1,500주");
    expect(text).toContain("상증통 63-56…12 · 합산 순손익액 30,000,000 · 적용 주식수 1,000주");
    const perShare = [...text.matchAll(/→ ([\d,]+)/g)].map((m) => parseInt(m[1].replace(/,/g, ""), 10));
    expect(perShare).toEqual([30_000, 21_333, 10_000]);
    expect(weighted(perShare)).toBe(23_777);
    expect(screenDom(MERGED).textContent).toContain("※ 상증통 63-56…12 합병법인·피합병법인 순손익액 합산 1주당 순손익액 반영");
  });

  it("(c) PDF — 같은 행·부기·안내", () => {
    const text = pdfText(MERGED);
    expect(text).toContain("사-합병. 합병 합산 1주당 순손익액 (상증통 63-56…12)");
    expect(text).toContain("20,000 → 30,000");
    expect(text).toContain("13,333 → 21,333");
    expect(text).toContain("6,666 → 10,000");
    expect(text).toContain("상증통 63-56…12 · 합산 순손익액 32,000,000 · 적용 주식수 1,500주");
    expect(text).toContain("※ 상증통 63-56…12 합병법인·피합병법인 순손익액 합산 1주당 순손익액 반영");
    expect(text).toMatch(/=\s+23,777/);
  });
});

describe("(d) 대조군 — 합병 없음은 종전 그대로", () => {
  it("resolver·화면 ①②③ 30M·20M·10M · 가. 23,333,333 · 사-합병 행·부기 없음", () => {
    const r = evaluateUnlistedStockV2(NO_MERGER);
    expect(r.mergerResult).toBeUndefined();
    const rows = resolveP5FiscalYearRows(r.fiscalYearBreakdowns, r.annualizationApplied, r.annualizedCompanyNetIncome, r.mergerResult);
    expect(rows).toEqual([
      { amount: 30_000_000, extraLines: [] },
      { amount: 20_000_000, extraLines: [] },
      { amount: 10_000_000, extraLines: [] },
    ]);
    expect(r.goodwillCalculation.weightedAvg3y).toBe(23_333_333);
    const root = screenDom(NO_MERGER);
    expect([p5Amount(root, "p5-가-①"), p5Amount(root, "p5-가-②"), p5Amount(root, "p5-가-③")]).toEqual([
      30_000_000, 20_000_000, 10_000_000,
    ]);
    expect(root.querySelector('[data-testid="p6-사-합병"]')).toBeNull();
    expect(root.textContent).not.toContain("상증통 63-56…12");
  });

  it("PDF — 합병 행·부기 없음", () => {
    const text = pdfText(NO_MERGER);
    expect(text).not.toContain("사-합병");
    expect(text).not.toContain("상증통 63-56…12");
  });
});

describe("리뷰 nit — 결손 통산 시 부호 표기는 옆 칸과 같은 △", () => {
  it("제5쪽 부기·제6쪽 부기 음수 = △N (종전 -N)", () => {
    expect(BESSHI_P5_SECTION6.mergerRowNote(-5_000_000, -3_500_001)).toBe(
      "합병 합산(상증통 63-56…12) · 합병법인 △5,000,000 − 피합병법인 안분 3,500,001",
    );
    expect(
      BESSHI_P6_SECTION7.mergerSubNote({ acquirerNetIncome: -8_500_001, targetApportioned: 0, combinedNetIncome: -8_500_001, sharesUsed: 1_500, perShare: -5_668 }),
    ).toContain("합산 순손익액 △8,500,001");
  });
});
