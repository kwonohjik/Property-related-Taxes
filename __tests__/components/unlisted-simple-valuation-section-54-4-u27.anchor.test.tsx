/**
 * U-27 형제 (비상장주식 리뷰 2026-11-28 후속) — 결과뷰 「비상장주식 평가조서 (간편)」.
 *
 * §54④ 사유가 있으면 엔진은 §54① 단서 80% 하한을 쓰지 않는다(상증령 §54④ 「제1항에도 불구하고
 * 제2항에 따른 순자산가치에 따른다」). 종전 평가조서는 「순자산가치 80% 하한 (§54①)」 행을 늘 찍어
 * 2호 시료에서 max(가중평균 40,000, 하한 80,000) = 80,000 ≠ 1주당 평가액 100,000으로 자기 수치와 모순됐다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { UnlistedStockSimpleValuationSection } from "@/components/calc/results/UnlistedStockSimpleValuationSection";
import type { EstateItem, UnlistedStockData } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

function renderWith(data: Partial<UnlistedStockData>, valuationDate?: string) {
  const item: EstateItem = {
    id: "u-1",
    category: "unlisted_stock",
    name: "테스트법인",
    unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000,
      ownedShares: 5_000,
      weightedNetIncome: 0,
      netAssetValue: 1_000_000_000,
      capitalizationRate: 0.1,
      ...data,
    },
  };
  return render(<UnlistedStockSimpleValuationSection estateItems={[item]} valuationDate={valuationDate} />);
}

function rowValue(label: string): string {
  return screen.getByText(label).closest("tr")!.querySelector("td")!.textContent ?? "";
}

describe("U-27 형제 — 결과뷰 간편 평가조서 §54④ 줄", () => {
  it("2호(3년 미만) · 순자산 10억 → 80% 하한 행 없음 · 「§54④ 2호 — 1주당 순자산가치로 평가」 · 1주당 100,000", () => {
    renderWith({ assetValueOnlyReason: "lt3y" });
    expect(screen.queryByText("순자산가치 80% 하한 (§54①)")).toBeNull();
    expect(screen.getByTestId("unlisted-simple-item-0-section-54-4").textContent).toBe("§54④ 2호 — 1주당 순자산가치로 평가");
    expect(rowValue("1주당 순자산가치 (§55)")).toContain("100,000");
    expect(rowValue("1주당 평가액")).toContain("100,000");
  });

  it("3호 · 단서 시행 뒤 · 3년 각 2억 → 「가중평균 ≥ 1주당 순자산가치 — 가중평균으로 평가 (단서)」 · 80% 행 없음", () => {
    renderWith(
      { assetValueOnlyReason: "real_estate_80", netIncomeY1: 200_000_000, netIncomeY2: 200_000_000, netIncomeY3: 200_000_000 },
      "2026-06-01",
    );
    expect(screen.queryByText("순자산가치 80% 하한 (§54①)")).toBeNull();
    expect(screen.getByTestId("unlisted-simple-item-0-section-54-4").textContent).toBe(
      "§54④ 3호 — 가중평균 ≥ 1주당 순자산가치 — 가중평균으로 평가 (단서)",
    );
  });

  it("대조군 — 사유 없음 · 순손익 0 → 80% 하한 행 80,000 · 1주당 평가액 80,000 · §54④ 줄 없음", () => {
    renderWith({ netIncomeY1: 0, netIncomeY2: 0, netIncomeY3: 0 });
    expect(rowValue("순자산가치 80% 하한 (§54①)")).toContain("80,000");
    expect(rowValue("1주당 평가액")).toContain("80,000");
    expect(screen.queryByTestId("unlisted-simple-item-0-section-54-4")).toBeNull();
  });
});
