/**
 * U-27 · U-52 (비상장주식 리뷰 2026-11-28) — 간편평가 계산 내역 표시.
 *
 * U-27: §54④ 사유(1·2·6호 무조건, 3·5호 단서)가 있으면 엔진은 §54① 단서 80% 하한을 쓰지 않는다
 *   (상증령 §54④ 「제1항에도 불구하고 제2항에 따른 순자산가치에 따른다」). 종전 화면은 1·2호에서
 *   순손익 칸이 숨겨져 가중평균 0 → 「적자법인 — 최소값(순자산 80%) 기준」 경고와 「최소값(×80%)」 행을 띄웠다.
 * U-52: 첫 행이 「3년 가중평균 순손익 ÷ (발행주식수 × 환원율)」 분수 라벨 옆에 분자(회사 전체 금액)만 찍었다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { UnlistedStockSimpleFields } from "@/components/calc/UnlistedStockSimpleFields";
import type { EstateItem, UnlistedStockData } from "@/lib/tax-engine/types/inheritance-gift.types";

function renderWith(data: Partial<UnlistedStockData>, valuationDate?: string) {
  const item: EstateItem = {
    id: "u-1",
    category: "unlisted_stock",
    name: "테스트법인",
    unlistedStockData: {
      totalShares: 10_000,
      ownedShares: 5_000,
      weightedNetIncome: 0,
      netAssetValue: 1_000_000_000,
      capitalizationRate: 0.1,
      ...data,
    },
  };
  return render(
    <UnlistedStockSimpleFields item={item} onUpdate={() => {}} mode="inheritance" valuationDate={valuationDate} />,
  );
}

describe("U-27 — §54④ 사유가 있으면 적자·80% 하한 표시 대신 §54④ 평가 줄", () => {
  afterEach(() => cleanup());

  it("2호(3년 미만) · 순자산 10억 → 최종 100,000 · 적자 경고·80% 행 없음 · 「§54④ 2호 — 1주당 순자산가치로 평가」", () => {
    renderWith({ assetValueOnlyReason: "lt3y" });
    expect(screen.queryByText(/적자법인/)).toBeNull();
    expect(screen.queryByText("최소값 (순자산가치 × 80%)")).toBeNull();
    expect(screen.queryByText(/최소값 적용/)).toBeNull();
    expect(screen.getByTestId("simple-preview-section-54-4-basis").textContent).toContain("§54④ 2호 — 1주당 순자산가치로 평가");
    expect(screen.getByText("1주당 최종 평가액").closest("div")!.textContent).toContain("100,000");
    // §55③ 2호 영업권 배제 안내는 그대로 보인다(종전엔 적자 경고에 가려졌다)
    expect(screen.getByText(/영업권 미가산 — 사업개시 3년 미만/)).toBeInTheDocument();
  });

  it("3호(부동산 80%) · 단서 시행 뒤 · 가중평균 ≥ 순자산 → 「가중평균으로 평가 (단서)」 · 80% 행 없음", () => {
    renderWith(
      { assetValueOnlyReason: "real_estate_80", netIncomeY1: 200_000_000, netIncomeY2: 200_000_000, netIncomeY3: 200_000_000 },
      "2026-06-01",
    );
    expect(screen.getByTestId("simple-preview-section-54-4-basis").textContent).toContain("§54④ 3호 — 가중평균 ≥ 1주당 순자산가치 — 가중평균으로 평가 (단서)");
    expect(screen.queryByText("최소값 (순자산가치 × 80%)")).toBeNull();
    expect(screen.queryByText(/적자법인/)).toBeNull();
  });

  // 리뷰 후속: 순손익 칸 안(가중평균 미리보기)의 인라인 적자 경고도 같은 게이트 — 3·5·6호는 그 칸이 보인다
  it("6호(잔여 3년) · 순손익 3년 0 → 인라인 적자·80% 경고 없음 · 「→ 0 적용」 주석은 유지 · 최종 100,000", () => {
    renderWith({ assetValueOnlyReason: "remaining_3y", netIncomeY1: 0, netIncomeY2: 0, netIncomeY3: 0 });
    expect(screen.queryByText(/적자법인/)).toBeNull();
    expect(screen.getByText(/→ 0 적용 \(음수 시 0, §56① 단서\)/)).toBeInTheDocument();
    expect(screen.getByTestId("simple-preview-section-54-4-basis").textContent).toContain("§54④ 6호 — 1주당 순자산가치로 평가");
    expect(screen.getByText("1주당 최종 평가액").closest("div")!.textContent).toContain("100,000");
  });

  it.each([
    ["real_estate_80", "3호"],
    ["stock_80", "5호"],
  ] as const)("%s(%s) · 단서 시행 뒤 · 순손익 −1억/0/0 → 인라인 적자 경고 없음 · 순자산가치로 평가 · 최종 100,000", (reason, ho) => {
    renderWith({ assetValueOnlyReason: reason, netIncomeY1: -100_000_000, netIncomeY2: 0, netIncomeY3: 0 }, "2026-06-01");
    expect(screen.queryByText(/적자법인/)).toBeNull();
    expect(screen.getByTestId("simple-preview-section-54-4-basis").textContent).toContain(`§54④ ${ho} — 1주당 순자산가치로 평가`);
    expect(screen.getByText("1주당 최종 평가액").closest("div")!.textContent).toContain("100,000");
  });

  it("대조군 — 사유 없음 · 순손익 0 → 종전대로 적자 경고·80% 행 표시, §54④ 줄 없음", () => {
    renderWith({ netIncomeY1: 0, netIncomeY2: 0, netIncomeY3: 0 });
    // 인라인(순손익 칸) + 미리보기 두 곳
    expect(screen.getAllByText(/적자법인 — 순손익가치 0 적용, 최소값\(순자산 80%\) 기준/)).toHaveLength(2);
    expect(screen.getByText("최소값 (순자산가치 × 80%)")).toBeInTheDocument();
    expect(screen.queryByTestId("simple-preview-section-54-4-basis")).toBeNull();
  });
});

describe("U-52 — 첫 행은 분자(회사 전체 가중평균 순손익)만 라벨·값으로", () => {
  afterEach(() => cleanup());

  it("10,000주 · 3년 각 3억 → 「3년 가중평균 순손익 (회사 전체, §56①)」 300,000,000 · 분모 라벨 없음", () => {
    renderWith({ netIncomeY1: 300_000_000, netIncomeY2: 300_000_000, netIncomeY3: 300_000_000 });
    const label = screen.getByText("3년 가중평균 순손익 (회사 전체, §56①)");
    const row = label.closest("div")!;
    expect(row.textContent).toContain("300,000,000");
    expect(row.textContent).not.toContain("발행주식수 × 환원율");
  });
});
