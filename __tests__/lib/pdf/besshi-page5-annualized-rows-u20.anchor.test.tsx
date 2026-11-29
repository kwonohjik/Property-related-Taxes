/**
 * @vitest-environment jsdom
 *
 * U-20 후속 (비상장주식 리뷰 2026-11-28) — 별지 제5쪽 가.①②③ 행도 1년 환산값으로.
 *
 * U-20이 영업권 가.(회사 전체 가중평균 순손익액)에 상증규 §17의3② 1년 환산을 적용하자, ①②③ 행은 환산 전
 * finalNetIncome을 그대로 찍어 col3 산식 「(① × 3 + ② × 2 + ③) / 6」이 가.를 재현하지 못했다
 * (시료: ① 2억 ② 2억 ③ 1억 → 183,333,333 ≠ 가. 200,000,000). 엔진 echo(annualizedCompanyNetIncome)로
 * 행을 환산값으로 적고, 환산한 행은 환산 전 금액을 부기한다(화면·PDF 공용 resolveP5FiscalYearRows).
 */
import { describe, it, expect, afterEach } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { BesshiForm4Buppyo3PrintView } from "@/components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(cleanup);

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

/** U-20 anchor 시료 — 3년전 2022-07-01~12-31(6개월) 1억 · 1·2년전 각 2억 · 자산 3억 · 10,000주 */
const SHORT_YEAR: UnlistedStockValuationInput = {
  corpName: "㈜단기사업연도",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2025-06-01"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2024", fiscalYearStartDate: new Date("2024-01-01"), fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: 200_000_000 },
    { fiscalYearLabel: "2023", fiscalYearStartDate: new Date("2023-01-01"), fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 200_000_000 },
    { fiscalYearLabel: "2022(6개월)", fiscalYearStartDate: new Date("2022-07-01"), fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 100_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 300_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: false,
  companySize: "large",
};

function amountOf(testid: string): number {
  const cells = screen.getByTestId(testid).querySelectorAll("td");
  return parseInt((cells[cells.length - 2]?.textContent || "").replace(/[^0-9-]/g, ""), 10);
}

describe("U-20 후속 — 제5쪽 ①②③ = 가.의 1년 환산 입력값", () => {
  it("엔진 echo annualizedCompanyNetIncome = [2억, 2억, 2억] (3년전 6개월 1억 → 2억)", () => {
    const r = evaluateUnlistedStockV2(SHORT_YEAR);
    expect(r.annualizedCompanyNetIncome).toEqual([200_000_000, 200_000_000, 200_000_000]);
    expect(r.goodwillCalculation.weightedAvg3y).toBe(200_000_000);
  });

  it("12개월 사업연도만이면 echo 없음 — 종전대로 finalNetIncome", () => {
    const full = evaluateUnlistedStockV2({
      ...SHORT_YEAR,
      fiscalYears: [
        SHORT_YEAR.fiscalYears[0],
        SHORT_YEAR.fiscalYears[1],
        { fiscalYearLabel: "2022", fiscalYearStartDate: new Date("2022-01-01"), fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 100_000_000 },
      ],
    });
    expect(full.annualizedCompanyNetIncome).toBeUndefined();
  });

  it("화면 — ① 2억 ② 2억 ③ 2억 · 가. = floor((①×3+②×2+③)/6) = 200,000,000 · ③에 환산 전 1억 부기", () => {
    render(<BesshiForm4Buppyo3PrintView input={SHORT_YEAR} />);
    const [a1, a2, a3] = [amountOf("p5-가-①"), amountOf("p5-가-②"), amountOf("p5-가-③")];
    expect([a1, a2, a3]).toEqual([200_000_000, 200_000_000, 200_000_000]);
    expect(amountOf("p5-가")).toBe(Math.floor((a1 * 3 + a2 * 2 + a3) / 6));
    expect(screen.getByTestId("p5-가-③")).toHaveTextContent("1년 환산(상증규 §17의3②) · 환산 전 100,000,000");
    expect(screen.getByTestId("p5-가-①")).not.toHaveTextContent("1년 환산");
  });

  it("PDF — 같은 부기 문구 · 환산 전 금액은 부기에만 남는다", () => {
    const text = collectText(UnlistedStockBesshiPdfDocument({ input: SHORT_YEAR }));
    expect(text).toContain("1년 환산(상증규 §17의3②) · 환산 전 100,000,000");
  });
});
