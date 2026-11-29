/**
 * @vitest-environment jsdom
 *
 * U-42 — ⑥ 사이드바(결과 도착 전)는 환산·매매사례 모드에서 실가 칸에 남은 값을 「취득가액」으로 보이지 않는다.
 *
 * 실가 모드에서 넣은 단가는 store에 남는다(read-side-ignore — 지우지 않는다). 환산·매매사례로 바꾸면 엔진은
 * 그 값을 쓰지 않으므로(환산 = 양도가 × 취득기준시가 ÷ 양도기준시가) 결과 도착 전에는 줄을 생략한다.
 * 같은 블록의 lots 잔존값 규약과 같다.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { useStockTransferStore, createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

afterEach(cleanup);

function setForm(o: Partial<StockTransferFormData>) {
  useStockTransferStore.setState({
    formData: {
      ...createInitialStockFormData(),
      securityName: "가나",
      marketType: "unlisted",
      transferPriceMode: "actual",
      transferActualInputMode: "per_share",
      perShareTransferPrice: "100000",
      shareCount: "100",
      acquisitionActualInputMode: "per_share",
      perShareAcquisitionPrice: "50000",
      ...o,
    },
    savedItems: [],
    result: null,
    aggregateResult: null,
  });
}

describe("U-42: 결과 전 사이드바 — 취득 모드가 실가일 때만 실가 칸 취득가액", () => {
  it("actual → 취득가액 5,000,000", () => {
    setForm({ acquisitionMode: "actual" });
    render(<StockSidebar currentStep={1} onStepClick={() => {}} />);
    expect(screen.getByText("양도가액")).toBeTruthy();
    expect(screen.getByText("취득가액")).toBeTruthy();
    expect(screen.getByText("5,000,000")).toBeTruthy();
  });

  it.each(["estimated", "sale_case"] as const)("%s → 취득가액 줄 없음 (양도가액은 그대로)", (mode) => {
    setForm({ acquisitionMode: mode });
    render(<StockSidebar currentStep={1} onStepClick={() => {}} />);
    expect(screen.getByText("양도가액")).toBeTruthy();
    expect(screen.queryByText("취득가액")).toBeNull();
    expect(screen.queryByText("5,000,000")).toBeNull();
  });

  it("total 모드도 같다 — estimated면 합계 입력 잔존값을 보이지 않는다", () => {
    setForm({ acquisitionMode: "estimated", acquisitionActualInputMode: "total", acquisitionTotalPrice: "7000000" });
    render(<StockSidebar currentStep={1} onStepClick={() => {}} />);
    expect(screen.queryByText("취득가액")).toBeNull();
    expect(screen.queryByText("7,000,000")).toBeNull();
  });
});
