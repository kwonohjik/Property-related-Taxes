/**
 * 금융재산 카드 — 집합투자증권(상증령 §58③) 입력.
 *
 * - 종류 「집합투자증권」이면 §63④ 정밀평가(원천징수 차감) 칸이 사라지고 기준가격·단위·좌수 칸이 열린다
 * - 기준가격 단위는 기본 선택 없음 (잘못된 기본값은 평가액을 1,000배 바꾼다)
 * - 미리보기 = 엔진 헬퍼 값
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import { EstateBodyFinancial } from "@/components/calc/inheritance/estate-card/variants/EstateBodyFinancial";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

function renderBody(patch: Partial<EstateItem> = {}) {
  const onUpdate = vi.fn();
  const item = { id: "f1", category: "financial", name: "펀드", ...patch } as EstateItem;
  render(
    <EstateBodyFinancial
      item={item}
      onUpdate={onUpdate}
      valuationDate="2026-01-01"
      mode="inheritance"
      showCollateralDeductToggle={false}
    />,
  );
  return onUpdate;
}

describe("금융재산 종류 — 집합투자증권", () => {
  it("종류 미입력(예금) → §63④ 평가 방법 칸이 있고, 집합투자증권을 고르면 financialKind 저장", () => {
    const onUpdate = renderBody();
    expect(screen.getByTestId("savings-valuation-mode-f1")).toBeTruthy();
    expect(screen.queryByTestId("fund-base-price-f1")).toBeNull();
    fireEvent.click(screen.getByText("집합투자증권 (펀드·ETF 등)"));
    expect(onUpdate.mock.calls.at(-1)?.[0].financialKind).toBe("collective_investment");
  });

  it("집합투자증권 → §63④ 칸 없음 · 기준가격·단위·좌수 칸 있음 · 단위 기본 선택 없음", () => {
    renderBody({ financialKind: "collective_investment" });
    expect(screen.queryByTestId("savings-valuation-mode-f1")).toBeNull();
    expect(screen.queryByTestId("savings-withholding-tax-f1")).toBeNull();
    expect(screen.getByTestId("fund-base-price-f1")).toBeTruthy();
    expect(screen.getByTestId("fund-units-f1")).toBeTruthy();
    const unitRadios = screen
      .getByTestId("fund-price-unit-f1")
      .querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(unitRadios.length).toBe(2);
    expect([...unitRadios].some((r) => r.checked)).toBe(false);
  });

  it("기준가격 소수 입력 저장 · 단위 1,000좌 선택 저장", () => {
    const onUpdate = renderBody({ financialKind: "collective_investment" });
    fireEvent.change(screen.getByTestId("fund-base-price-f1"), { target: { value: "1234.56" } });
    expect(onUpdate.mock.calls.at(-1)?.[0].fundBasePrice).toBe(1234.56);
    fireEvent.click(screen.getByText("1,000좌당"));
    expect(onUpdate.mock.calls.at(-1)?.[0].fundPriceUnitShares).toBe(1000);
  });

  it("미리보기 = 엔진 값 (1,000좌당 1,234.56원 × 1천만 좌 = 12,345,600원)", () => {
    renderBody({
      financialKind: "collective_investment",
      fundBasePrice: 1234.56,
      fundPriceUnitShares: 1000,
      fundUnits: 10_000_000,
    });
    expect(screen.getByTestId("fund-value-preview-f1").textContent).toContain("12,345,600원");
  });

  it("환매금지형 투자회사 상장 주식 안내 — §63①1호가목 2개월 평균 · 상장주식으로 입력 (재산세과-68)", () => {
    renderBody({ financialKind: "collective_investment" });
    const t = screen.getByTestId("fund-closed-end-notice-f1").textContent ?? "";
    expect(t).toContain("환매금지형 투자회사");
    expect(t).toContain("§63①1호가목");
    expect(t).toContain("재산세과-68");
    expect(t).toContain("상장주식으로 입력");
  });
});
