/**
 * @vitest-environment jsdom
 *
 * 비상장주식 별지 제4호 부표3 PDF·화면 — 리뷰 U-30·U-31·U-33 anchor (표시만, 평가액 불변)
 *
 *   U-30: PDF 제5쪽 §55③ 영업권 배제 배지 = 화면 단일 출처(GOODWILL_EXCLUSION_LABELS).
 *         부동산 80%는 §55③1호(§54④3호), 사업개시 3년 미만은 §55③2호 본문(단서 아님).
 *   U-31: PDF 제6쪽에 상증규 §17의3② 연환산 행(사-환산)·안내가 나온다 — 아(가중평균)가 환산값으로 검산된다.
 *   U-33: JSON 왕복(날짜가 ISO 문자열) 입력도 화면 별지·PDF가 Date 입력과 같은 쪽·같은 값을 낸다.
 *
 * Review: docs/review/unlisted-stock-valuation-review-2026-11-28.md U-30·U-31·U-33
 */

import { describe, it, expect } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { BesshiForm4Buppyo3PrintView } from "@/components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { GOODWILL_EXCLUSION_LABELS } from "@/lib/tax-engine/data/goodwill-exclusion-labels";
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

// 1년전 사업연도 2023.7.1.~12.31.(6개월) — §17의3② 연환산 대상
const shortYearInput: UnlistedStockValuationInput = {
  corpName: "㈜단기",
  businessStartDate: new Date("2010-01-01"),
  evaluationDate: new Date("2024-03-31"),
  faceValuePerShare: 5_000,
  totalShares: 1_000,
  ownedShares: 500,
  isRealEstateHeavy: false,
  fiscalYears: [
    {
      fiscalYearLabel: "2023",
      fiscalYearStartDate: new Date("2023-07-01"),
      fiscalYearEndDate: new Date("2023-12-31"),
      taxableIncome: 3_000_000,
    },
    { fiscalYearLabel: "2022", fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 2_000_000 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: new Date("2021-12-31"), taxableIncome: 1_000_000 },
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

describe("[U-31] PDF 제6쪽 §17의3② 연환산 행·안내", () => {
  const result = evaluateUnlistedStockV2(shortYearInput);
  const text = pdfText(shortYearInput);

  it("엔진 전제 — 사 [3,000·2,000·1,000] · 환산 [6,000·2,000·1,000] · 아 3,833", () => {
    expect(result.fiscalYearBreakdowns.map((fy) => fy.perShareNetIncome)).toEqual([3_000, 2_000, 1_000]);
    expect(result.annualizedPerShareNetIncome).toEqual([6_000, 2_000, 1_000]);
    expect(result.annualizationApplied).toEqual([true, false, false]);
    expect(result.weightedNetIncomePerShare).toBe(3_833);
  });

  it("사-환산 행: 1년전 「3,000 → 6,000」 · 나머지 「12개월(미환산)」 · ※ 안내", () => {
    expect(text).toContain("사-환산. 연환산 후 1주당 순손익액 (§17의3②)");
    expect(text).toContain("3,000 → 6,000");
    expect(text.match(/12개월\(미환산\)/g)?.length).toBe(2);
    expect(text).toContain("※ §17의3② 1년 미만 사업연도 연환산 반영");
  });

  it("12개월 사업연도만이면 환산 행·안내 없음", () => {
    const full = pdfText({
      ...shortYearInput,
      fiscalYears: [
        { ...shortYearInput.fiscalYears[0], fiscalYearStartDate: undefined },
        shortYearInput.fiscalYears[1],
        shortYearInput.fiscalYears[2],
      ],
    });
    expect(full).not.toContain("사-환산");
    expect(full).not.toContain("§17의3② 1년 미만");
  });
});

describe("[U-30] PDF 제5쪽 §55③ 배제 배지 = 화면 단일 출처", () => {
  it("부동산 80% → §55③ 1호(§54④3호)", () => {
    const input = { ...shortYearInput, netAssetOnlyReason: "real_estate_80" } as UnlistedStockValuationInput;
    expect(evaluateUnlistedStockV2(input).goodwillCalculation.excludedByLaw).toBe("real_estate_80");
    const text = pdfText(input);
    expect(text).toContain(GOODWILL_EXCLUSION_LABELS.real_estate_80);
    expect(text).toContain("§55③ 1호 — 부동산 80%(§54④3호)");
    expect(text).not.toContain("§55③ 2호 본문");
  });

  it("사업개시 3년 미만 → §55③ 2호 본문(«단서» 아님)", () => {
    const input: UnlistedStockValuationInput = { ...shortYearInput, businessStartDate: new Date("2022-06-01") };
    expect(evaluateUnlistedStockV2(input).goodwillCalculation.excludedByLaw).toBe("lt3y");
    const text = pdfText(input);
    expect(text).toContain(GOODWILL_EXCLUSION_LABELS.lt3y);
    expect(text).not.toContain("§55③ 2호 단서");
  });
});

describe("[U-33] JSON 왕복 입력 — 화면 별지·PDF가 Date 입력과 같다", () => {
  const jsonInput = JSON.parse(JSON.stringify(shortYearInput)) as UnlistedStockValuationInput;

  it("전제 — 왕복 뒤 개시일은 문자열", () => {
    expect(typeof jsonInput.fiscalYears[0].fiscalYearStartDate).toBe("string");
  });

  it("PDF: 제6쪽(아 3,833 · 사-환산)이 사라지지 않는다 · 텍스트가 Date 입력과 같다", () => {
    const text = pdfText(jsonInput);
    expect(text).toContain("(제6쪽)");
    expect(text).toMatch(/=\s+3,833/);
    expect(text).toContain("3,000 → 6,000");
    expect(text).toBe(pdfText(shortYearInput));
  });

  it("화면: p6-사 행이 있고 마크업이 Date 입력과 같다", () => {
    const jsonHtml = renderToStaticMarkup(<BesshiForm4Buppyo3PrintView input={jsonInput} />);
    const dateHtml = renderToStaticMarkup(<BesshiForm4Buppyo3PrintView input={shortYearInput} />);
    expect(jsonHtml).toContain('data-testid="p6-사"');
    expect(jsonHtml).toContain("3,000 → 6,000");
    expect(jsonHtml).toBe(dateHtml);
  });

  it("합병 날짜(mergerContext)도 함께 복원된다 — 화면·PDF가 Date 입력과 같다", () => {
    const merged: UnlistedStockValuationInput = {
      ...shortYearInput,
      mergerContext: {
        mergerRegistrationDate: new Date("2023-01-01"),
        acquirer: [
          { shares: 1_000, netIncome: 3_000_000, startDate: new Date("2023-01-01"), endDate: new Date("2023-12-31") },
          { shares: 1_000, netIncome: 2_000_000, startDate: new Date("2022-01-01"), endDate: new Date("2022-12-31") },
          { shares: 1_000, netIncome: 1_000_000, startDate: new Date("2021-01-01"), endDate: new Date("2021-12-31") },
        ],
        targetFiscalYears: [
          { netIncome: 1_200_000, startDate: new Date("2022-01-01"), endDate: new Date("2022-12-31") },
        ],
        postMergerShares: 1_500,
      },
    };
    // 전제 — 합병 경로가 실제로 돌고(throw 없음) 왕복 뒤 날짜가 문자열
    expect(evaluateUnlistedStockV2(merged).mergerApplied).toBe(true);
    const mergedJson = JSON.parse(JSON.stringify(merged)) as UnlistedStockValuationInput;
    expect(typeof mergedJson.mergerContext?.targetFiscalYears[0].startDate).toBe("string");
    expect(pdfText(mergedJson)).toBe(pdfText(merged));
    expect(renderToStaticMarkup(<BesshiForm4Buppyo3PrintView input={mergedJson} />)).toBe(
      renderToStaticMarkup(<BesshiForm4Buppyo3PrintView input={merged} />),
    );
  });
});
