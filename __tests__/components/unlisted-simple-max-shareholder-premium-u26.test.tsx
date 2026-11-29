/**
 * U-26 ⑤ — 간편평가 화면에 §63③ 최대주주 할증 칸(상장주식과 같은 공용 칸)이 있고,
 * 미리보기 총 평가액이 세액 경로(computeStockValuation)와 같은 값이다.
 * U-51 ⑤ — 자본환원율 입력 칸 대신 법정 고정 안내.
 *
 * 시료: 순자산 8억 · 10,000주 · 3년 순손익 각 8천만 · 보유 5,000주 → 1주당 80,000, 최대주주+대기업 96,000 · 480,000,000.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { UnlistedStockSimpleFields } from "@/components/calc/UnlistedStockSimpleFields";
import { computeStockValuation } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = "2026-06-01";
const item = (p: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "u26-ui",
    category: "unlisted_stock",
    name: "테스트법인",
    unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000,
      ownedShares: 5_000,
      weightedNetIncome: 0,
      netIncomeY1: 80_000_000,
      netIncomeY2: 80_000_000,
      netIncomeY3: 80_000_000,
      capitalizationRate: 0.08,
      netAssetValue: 800_000_000,
    },
    ...p,
  }) as unknown as EstateItem;

const renderWith = (it: EstateItem) =>
  render(<UnlistedStockSimpleFields item={it} onUpdate={() => {}} mode="inheritance" valuationDate={D} />);

describe("U-26·U-51 — 간편평가 화면", () => {
  afterEach(() => cleanup());

  it("§63③ 최대주주 할증 토글이 있다 · 환원율 입력 칸 대신 법정 고정 안내", () => {
    renderWith(item());
    expect(screen.getByText("§63③ 최대주주 등 할증평가 (×120%)")).toBeTruthy();
    expect(screen.getByTestId("simple-cap-rate-fixed").textContent).toContain("상증규 §17 (10%)");
    expect(screen.queryByText("자본환원율", { selector: "label" })).toBeNull();
  });

  it("최대주주 + 대기업: 미리보기 할증 줄 96,000 · 총 평가액 = 세액 경로 값(480,000,000)", () => {
    const it = item({ isMaxShareholder: true, companySize: "large" });
    renderWith(it);
    expect(screen.getByTestId("simple-preview-premium").textContent).toContain("96,000");
    expect(computeStockValuation(it, D)).toBe(480_000_000);
    expect(document.body.textContent).toContain("총 평가액480,000,000");
  });

  it("최대주주 + 중소기업: 배제 줄 표시 · 할증 줄 없음", () => {
    renderWith(item({ isMaxShareholder: true, companySize: "small" }));
    expect(screen.queryByTestId("simple-preview-premium")).toBeNull();
    expect(screen.getByTestId("simple-preview-premium-excluded")).toBeTruthy();
  });
});
