/**
 * DOM anchor — 일괄양도 안분 판매 블록: 「건물(토지 제외)」 두 칸 경로의 안분 키 칸.
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-1 (Q-2 a). 짝: __tests__/calc/building-std-apportioned-two-parts.anchor.test.ts
 *
 * 수정 전: 판매 블록이 `StandardPriceInput`(토지 조회 → 총액 칸에 토지분)을 그렸다. 두 칸 경로(환산)에서는 ③과 같은 폼 필드를 두 번 그렸다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { CompanionSaleModeBlock } from "@/components/calc/transfer/CompanionSaleModeBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const asset = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2005-06-01", acquisitionArea: "100", transferArea: "100", useEstimatedAcquisition: false, ...over,
}) as AssetForm;

function mount(a: AssetForm) {
  const onAssetChange = vi.fn();
  const onTotal = vi.fn();
  const { container } = render(
    <CompanionSaleModeBlock
      bundledSaleMode="apportioned" assetKind={a.assetKind === "land" ? "land" : "building"}
      actualSalePrice="" onActualSalePriceChange={() => {}}
      standardPriceAtTransfer={a.standardPriceAtTransfer} onStandardPriceAtTransferChange={onTotal}
      jibun={a.addressJibun} transferDate="2026-02-16" transferArea={a.transferArea} onTransferAreaChange={() => {}}
      standardPricePerSqmAtTransfer={a.standardPricePerSqmAtTransfer} onStandardPricePerSqmAtTransferChange={() => {}}
      asset={a} onAssetChange={onAssetChange}
    />,
  );
  return { container, onAssetChange, onTotal };
}

describe("판매 블록 — 건물(토지 제외) 안분 키", () => {
  it("D1 실지취득 — 토지 공시지가 + 건물 기준시가 + 합계 · 총액 직접 칸(StandardPriceInput) 없음", () => {
    const { container, onAssetChange, onTotal } = mount(asset({ standardPriceAtTransfer: "340000000", standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000" }));
    expect(screen.queryByTestId("sale-land-std-transfer-persqm")).not.toBeNull();
    expect(screen.queryByTestId("split-building-std-transfer")).not.toBeNull();
    expect(screen.getByTestId("sale-std-total-transfer-value").textContent).toBe("340,000,000원");
    expect(container.querySelector('[data-field="standardPriceAtTransfer"]')).toBeNull();
    fireEvent.change(screen.getByTestId("split-building-std-transfer"), { target: { value: "50000000" } });
    expect(onAssetChange).toHaveBeenCalledWith({ buildingStandardPriceAtTransfer: "50000000" });
    expect(onTotal).not.toHaveBeenCalled(); // 총액은 판매 블록이 쓰지 않는다 — 자산 패치(`withBuildingStdTotals`)가 쓴다
  });

  it("D2 환산(③에 두 칸이 있음) — 읽기 전용 합계 + 안내만 · 입력 칸 없음 (P1 · Q-2 a)", () => {
    const { container } = mount(asset({ useEstimatedAcquisition: true, standardPriceAtTransfer: "340000000", standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000" }));
    expect(screen.queryByTestId("sale-std-parts-elsewhere")).not.toBeNull();
    expect(screen.queryByTestId("sale-land-std-transfer-persqm")).toBeNull();
    expect(screen.queryByTestId("split-building-std-transfer")).toBeNull();
    expect(container.querySelector("input")).toBeNull();
    expect(screen.getByTestId("sale-std-total-transfer-value").textContent).toBe("340,000,000원");
  });

  it("D3 옛 총액만(건물분 빈칸) — 합계 「—」 · 계산에 쓰지 않는다는 안내", () => {
    mount(asset({ standardPriceAtTransfer: "300000000", standardPricePerSqmAtTransfer: "3000000" }));
    expect(screen.getByTestId("sale-std-total-transfer-value").textContent).toBe("—");
    expect(screen.getByTestId("sale-std-total-transfer-legacy").textContent).toContain("300,000,000원");
  });

  it("D4 대조 — 토지 자산은 종전 StandardPriceInput 그대로", () => {
    const { container } = mount(asset({ assetKind: "land" }));
    expect(container.querySelector('[data-field="standardPriceAtTransfer"]')).not.toBeNull();
    expect(screen.queryByTestId("sale-std-total-transfer")).toBeNull();
  });
});
