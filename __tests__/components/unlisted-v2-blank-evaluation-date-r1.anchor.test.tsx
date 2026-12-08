/**
 * R-1 anchor (주식 평가 후속 형제 리뷰 2026-12-08 · SV-A1·A2·A3) — 정식평가(V2) 평가기준일 칸을 비우면
 * 화면은 상속개시일·증여일을 「자동 적용」으로 보여 주고 ④(injectUnlistedV2EvaluationDate)·computeStockValuation도
 * 그 날로 평가한다(U-06). 그런데 아래 세 경로는 날짜 없이(=현행 규정으로) 평가해 연혁 게이트가 걸리는 날짜에서 값이 갈렸다.
 *   A1 상속 협의분할 기준액(StockItemEditor effectiveValuation) — 화면 ✓인데 최종 ⑧이 막음
 *   A2 증여 ⑧ 채무인수액 > 평가액 검사(evaluateAllEstateItems V2 경로)
 *   A3 상속 결과 「상속개시자료 요약」 평가금액(resolveEngineValuatedAmount)
 *
 * 시료: 발행 10,000주 중 5,000주 · 순자산 10억 · 순손익 연 1천만 · 대기업 · 평가기준일 칸 비움 · 기준일 2016-06-30.
 *   1주당 순자산 100,000 · 순손익 10,000 → 가중 (3×10,000 + 2×100,000)/5 = 46,000 × 5,000주 = 230,000,000원.
 *   상증령 §54① 단서 80% 하한(2017.4.1. 이후 평가분)은 이 날짜에 없다 — 날짜 없이 평가하면 하한 80,000 × 5,000 = 400,000,000원.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { useState } from "react";

import { StockValuationForm } from "@/components/calc/StockValuationForm";
import { validateStep } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { resolveValuation } from "@/components/calc/results/source-summary/source-summary-helpers";
import { computeStockValuation } from "@/lib/calc/stock-valuation";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(cleanup);

const d = (s: string) => toDate(s, "anchor");
const BASE = "2016-06-30";
const EXPECTED = 230_000_000;

const V2 = {
  corpName: "㈜비상장",
  businessStartDate: d("2000-01-01"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 5_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2015", fiscalYearEndDate: d("2015-12-31"), taxableIncome: 10_000_000 },
    { fiscalYearLabel: "2014", fiscalYearEndDate: d("2014-12-31"), taxableIncome: 10_000_000 },
    { fiscalYearLabel: "2013", fiscalYearEndDate: d("2013-12-31"), taxableIncome: 10_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 1_000_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "large",
} as unknown as UnlistedStockValuationInput; // evaluationDate 칸 비움

const formal = (extra: Partial<EstateItem> = {}, evaluationDate?: string): EstateItem =>
  ({
    id: "u",
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: evaluationDate ? { ...V2, evaluationDate: d(evaluationDate) } : V2,
    ...extra,
  }) as unknown as EstateItem;

describe("R-1 — V2 평가기준일 칸 비움 = 상속개시일·증여일로 평가 (세 경로 일치)", () => {
  it("기준값 — computeStockValuation(④와 같은 fallback)은 230,000,000원 · 날짜를 직접 넣어도 같다", () => {
    expect(computeStockValuation(formal(), BASE)).toBe(EXPECTED);
    expect(computeStockValuation(formal({}, BASE), BASE)).toBe(EXPECTED);
  });

  it("엔진 evaluateAllEstateItems V2 경로도 기준일을 채워 230,000,000원 (A2·A3의 원인)", () => {
    expect(evaluateAllEstateItems([formal()], BASE)[0].valuatedAmount).toBe(EXPECTED);
  });

  it("V2 칸에 입력한 날짜가 있으면 그 날짜가 우선 — 기준일로 덮어쓰지 않는다", () => {
    // 2025-06-30 입력 → 80% 하한 적용 400,000,000원 (computeStockValuation과 같은 우선순위)
    expect(evaluateAllEstateItems([formal({}, "2025-06-30")], BASE)[0].valuatedAmount).toBe(400_000_000);
    expect(computeStockValuation(formal({}, "2025-06-30"), BASE)).toBe(400_000_000);
  });

  it("A3 — 상속 결과 「상속개시자료 요약」 평가금액 230,000,000원", () => {
    expect(resolveValuation(formal(), BASE)).toBe(EXPECTED);
  });

  it("A2 — 증여 ⑧ 채무인수액 3억 > 평가액 230,000,000원이면 막는다", () => {
    const form: FormState = {
      ...INITIAL_FORM,
      giftDate: BASE,
      giftItems: [],
      stockItems: [formal({ assumedDebtForGift: 300_000_000 })],
    };
    expect(validateStep(1, form)).toContain("평가액(230,000,000원)");
  });

  it("A1 — 상속 협의분할 기준액도 230,000,000원 (화면 배지가 ⑧과 같은 값)", () => {
    const heirs = [{ id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" }] as unknown as Heir[];
    const initial = formal({ heirAllocations: [{ heirId: "h1", amount: 1 }] } as Partial<EstateItem>);
    function H() {
      const [v, setV] = useState<EstateItem[]>([initial]);
      return <StockValuationForm items={v} onChange={setV} mode="inheritance" valuationDate={BASE} heirs={heirs} />;
    }
    render(<H />);
    fireEvent.click(screen.getByTestId("stock-card"));
    // 협의분할 합계 배지(HeirAllocationInput) — ⑧ validateEstateItemAllocations와 같은 기준액
    expect(screen.getByText(/합계 1 \(평가액 230,000,000\)/)).toBeTruthy();
    // 편집 창 머리 「평가액」 칩(EstateStockChipsHeader → resolveChips) — 같은 원인(상속개시일 미전달)
    expect(screen.getByTestId("estate-chip-estimated-value-u").textContent).toContain("평가액 230,000,000");
    expect(screen.queryByText(/400,000,000/)).toBeNull();
  });
});
