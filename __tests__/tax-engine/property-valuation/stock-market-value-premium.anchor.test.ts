/**
 * §63③ 최대주주 할증 — 주식 §60② 시가(시가·감정가액·매매사례가액)에도 가산 (평가기준일 2009.1.1. 이후).
 *
 * 근거(KoreanLaw MCP 2026-12-06 실독): 2008.2.29. 시행본(MST 84177) §63③ = 「제1항제1호 및 제2항의 규정에 의하여 평가한 가액에」만 가산.
 * 법률 제9269호(2009.1.1. 시행, MST 90469)가 「제60조제2항에 따라 인정되는 가액」을 넣었고 부칙 §3은 시행 후 최초로 상속이
 * 개시되거나 증여받는 유가증권 등을 평가하는 분부터 적용한다.
 *
 * 수정 전 실측: 상장 최대주주(대기업·50% 이하) 시가 1,000,000 → 2008·2015·2025 모두 1,000,000(할증 없음),
 * 보충평가 경로(평균가 10,000 × 100주)는 1,200,000. 기댓값 = 시가 × (100+가산율) ÷ 100.
 */
import { describe, it, expect } from "vitest";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { resolveStockMarketValuePremium } from "@/lib/tax-engine/property-valuation/stock-market-value-premium";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const listed = (p: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "mv1",
    name: "상장A",
    category: "listed_stock",
    listedStockShares: 100,
    listedStockAvgPrice: 10_000,
    isMaxShareholder: true,
    companySize: "large",
    isMaxShareholderOver50: false,
    marketValue: 1_000_000,
    ...p,
  }) as unknown as EstateItem;

const value = (it: EstateItem, date?: string) => resolveEstateItemValue(it, date);
const result = (it: EstateItem, date?: string) => evaluateAllEstateItems([it], date)[0];

describe("시가 할증 — 평가기준일 경계 2009.1.1. (법률 제9269호 부칙 §3)", () => {
  it("2008-12-31 → 할증 없음 1,000,000 + 「2008.12.31. 이전」 고지", () => {
    expect(value(listed(), "2008-12-31")).toBe(1_000_000);
    const r = result(listed(), "2008-12-31");
    expect(r.valuatedAmount).toBe(1_000_000);
    expect(r.warnings.join("\n")).toContain("평가기준일 2008.12.31. 이전 — 시가에는 최대주주 할증을 가산하지 않았습니다");
    expect(r.warnings.join("\n")).toContain("상증법 법률 제9269호 부칙 §3");
  });

  it("2009-01-01 → 100분의 20 가산 1,200,000", () => {
    expect(value(listed(), "2009-01-01")).toBe(1_200_000);
  });

  it("2015-06-01 · 50% 초과 → 100분의 30 가산 1,300,000", () => {
    expect(value(listed({ isMaxShareholderOver50: true }), "2015-06-01")).toBe(1_300_000);
  });

  it("2025-06-01 → 1,200,000 · 결과 라벨·고지에 시가 할증", () => {
    const r = result(listed(), "2025-06-01");
    expect(r.valuatedAmount).toBe(1_200_000);
    expect(r.method).toBe("market_value");
    expect(r.breakdown[0].label).toBe("상장주식 시가 (명시) (최대주주 할증 20% 포함)");
    expect(r.warnings.join("\n")).toContain("최대주주 등 할증 20% — 시가(제60조제2항에 따라 인정되는 가액)에도 가산했습니다");
  });

  it("평가기준일 모름 → 현행으로 보고 가산 1,200,000", () => {
    expect(value(listed())).toBe(1_200_000);
  });
});

describe("시가 종류 — 감정가액·매매사례가액도 §60② 시가", () => {
  it("감정가액 1,000,000 (2025) → 1,200,000 · method appraisal", () => {
    const it = listed({ marketValue: undefined, appraisedValue: 1_000_000 });
    expect(value(it, "2025-06-01")).toBe(1_200_000);
    expect(result(it, "2025-06-01").method).toBe("appraisal");
  });

  it("매매사례가액 1,000,000 (2025) → 1,200,000 · method similar_sales", () => {
    const it = listed({ marketValue: undefined, similarSalesValue: 1_000_000 });
    expect(value(it, "2025-06-01")).toBe(1_200_000);
    const r = result(it, "2025-06-01");
    expect(r.method).toBe("similar_sales");
    expect(r.breakdown[0].label).toBe("상장주식 매매사례가액 (최대주주 할증 20% 포함)");
  });
});

describe("할증 대상이 아니면 시가 그대로", () => {
  it("최대주주 아님 → 1,000,000 · 고지 없음", () => {
    const it = listed({ isMaxShareholder: false });
    expect(value(it, "2025-06-01")).toBe(1_000_000);
    expect(resolveStockMarketValuePremium(it, "2025-06-01")?.notices).toEqual([]);
  });

  it("중소기업 2015 (구 조특법 §100의2·§101) → 1,000,000", () => {
    expect(value(listed({ companySize: "small" }), "2015-06-01")).toBe(1_000_000);
  });

  it("중소기업 2025 (상증령 §53⑧9호) → 1,000,000", () => {
    expect(value(listed({ companySize: "small" }), "2025-06-01")).toBe(1_000_000);
  });

  it("배제 사유 §53⑧1호(3년 계속 결손) 2025 → 1,000,000", () => {
    expect(value(listed({ premiumExclusionReason: "continuous_loss_3y" }), "2025-06-01")).toBe(1_000_000);
  });
});

describe("간편평가(V1) 비상장 · 화면 합계 정합", () => {
  it("V1 비상장 최대주주 시가 1,000,000 (2025) → 1,200,000", () => {
    const it = {
      id: "mv-v1",
      name: "비상장",
      category: "unlisted_stock",
      unlistedValuationMode: "simple",
      unlistedStockData: {
        totalShares: 10_000,
        ownedShares: 5_000,
        weightedNetIncome: 0,
        netIncomeY1: 80_000_000,
        netIncomeY2: 80_000_000,
        netIncomeY3: 80_000_000,
        capitalizationRate: 0.1,
        netAssetValue: 800_000_000,
      },
      isMaxShareholder: true,
      companySize: "large",
      marketValue: 1_000_000,
    } as unknown as EstateItem;
    expect(value(it, "2025-06-01")).toBe(1_200_000);
    expect(result(it, "2025-06-01").valuatedAmount).toBe(1_200_000);
  });

  it("엔진 · 결과 · 화면 합계(computeEffectiveValuation)가 같은 값", () => {
    for (const date of ["2008-06-01", "2015-06-01", "2025-06-01"]) {
      const it = listed();
      expect(computeEffectiveValuation(it, date)).toBe(value(it, date));
      expect(result(it, date).valuatedAmount).toBe(value(it, date));
    }
  });

  it("시가 없으면 종전 보충평가 그대로 — 평균가 10,000 × 100주 × 120% = 1,200,000", () => {
    expect(value(listed({ marketValue: undefined }), "2025-06-01")).toBe(1_200_000);
    expect(value(listed({ marketValue: undefined }), "2008-06-01")).toBe(1_200_000);
  });
});
