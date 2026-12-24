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

function mount(a: AssetForm, isNonPrimary?: boolean) {
  const onAssetChange = vi.fn();
  const onTotal = vi.fn();
  const { container } = render(
    <CompanionSaleModeBlock
      bundledSaleMode="apportioned" assetKind={a.assetKind === "land" ? "land" : "building"}
      actualSalePrice="" onActualSalePriceChange={() => {}}
      standardPriceAtTransfer={a.standardPriceAtTransfer} onStandardPriceAtTransferChange={onTotal}
      jibun={a.addressJibun} transferDate="2026-02-16" transferArea={a.transferArea} onTransferAreaChange={() => {}}
      standardPricePerSqmAtTransfer={a.standardPricePerSqmAtTransfer} onStandardPricePerSqmAtTransferChange={() => {}}
      asset={a} onAssetChange={onAssetChange} isNonPrimary={isNonPrimary}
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

  // V-5(계획서 building-std-remaining-fixes §4 Q-1 a) — 비매매 건물도 같은 두 칸. 수정 전: 종전 StandardPriceInput(data-field 2개).
  for (const [name, over] of [
    ["증여", { acquisitionCause: "gift" }],
    ["상속", { acquisitionCause: "inheritance", inheritanceStartDate: "2005-06-01", decedentAcquisitionDate: "1995-01-01" }],
    ["신축", { acquisitionCause: "newConstruction" }],
  ] as const) {
    it(`D5 ${name} — 토지 공시지가 + 건물 기준시가 칸 · 총액 직접 칸 없음 (V-5)`, () => {
      const { container } = mount(asset(over as Partial<AssetForm>));
      expect(screen.queryByTestId("sale-land-std-transfer-persqm")).not.toBeNull();
      expect(screen.queryByTestId("split-building-std-transfer")).not.toBeNull();
      expect(container.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
    });
  }

  it("D6 대조 — 의제취득일 전 상속 건물은 종전 위젯 그대로 (Q-2 a · ③ 분모 칸이 같은 필드)", () => {
    const { container } = mount(asset({ acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01" }));
    expect(screen.queryByTestId("sale-land-std-transfer-persqm")).toBeNull();
    expect(container.querySelector('[data-field="standardPriceAtTransfer"]')).not.toBeNull();
  });

  it("D7 두 번째 이후 자산의 이월과세 C 잔재 — 두 칸 (주 자산이면 C 카드가 받으므로 종전 위젯)", () => {
    const c = asset({ acquisitionCause: "carryover_gift", carryoverDonorSplit: true } as Partial<AssetForm>);
    mount(c, true);
    expect(screen.queryByTestId("sale-land-std-transfer-persqm")).not.toBeNull();
    cleanup();
    mount(c, false);
    expect(screen.queryByTestId("sale-land-std-transfer-persqm")).toBeNull();
  });

  // V-10(계획서 building-std-carryover-c-donor-built-key Q-1 a) — 이월과세 증여자 신축 건물(토지 제외)도 두 칸. 수정 전: 종전 위젯(0 · 0 · 2).
  // PR-2(계획서 donor-built-114-2-penalty-land-base · Q-1 a · Q-4 a): 증여자 신축(신축 · 토글 ON) 건물의 두 칸은 ③ 증여자 신축 카드 (나)가 그린다 —
  //   판매 블록은 읽기 전용 합계 + 안내만(종전 두 칸 1 · 1 → 0 · 0). 토글을 끄면(또는 증축이면) 두 칸이 다시 여기 있다.
  it("D8 이월과세 증여자 신축 건물 — 주·두 번째 자산 모두 읽기 전용 합계 + 안내 · 입력 칸 없음 · 총액 직접 칸 없음 (PR-2)", () => {
    const co = { ...makeDefaultAsset(1).carryover, useEstimatedAcquisition: true, estimationMode: "general", donorBuilt: true, donorBuiltType: "new", donorBuiltDate: "2022-01-10" };
    const built = asset({ acquisitionCause: "carryover_gift", carryover: co } as Partial<AssetForm>);
    for (const isNonPrimary of [false, true]) {
      const { container } = mount(built, isNonPrimary);
      expect(screen.queryAllByTestId("sale-land-std-transfer-persqm").length).toBe(0);
      expect(screen.queryAllByTestId("split-building-std-transfer").length).toBe(0);
      expect(screen.getByTestId("sale-std-parts-donor-built").textContent).toContain("증여자가 신축·증축한 건물");
      expect(container.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
      cleanup();
    }
    for (const off of [{ donorBuilt: false }, { donorBuiltType: "extension" }]) {
      mount(asset({ acquisitionCause: "carryover_gift", carryover: { ...co, ...off } } as Partial<AssetForm>));
      expect([screen.queryAllByTestId("sale-land-std-transfer-persqm").length, screen.queryAllByTestId("split-building-std-transfer").length]).toEqual([1, 1]);
      expect(screen.queryByTestId("sale-std-parts-donor-built")).toBeNull();
      cleanup();
    }
  });

  // 리뷰 후속 — 매매·환산에서 이월과세로 바꾼 뒤 남은 자산 단위 환산 플래그(끌 라디오 없음)가 있어도 두 칸. 수정 전: 종전 위젯(0 · 0 · 2).
  // PR-2: 증여자 신축 토글을 끈 이월과세 건물로 쟀다(종전 시료는 토글 ON · 신축 — 그 두 칸은 이제 ③ 증여자 신축 카드가 그린다 · D8)
  it("D9 이월과세 건물 + 자산 단위 환산 플래그 잔재 — 주·두 번째 자산 모두 두 칸", () => {
    const residue = asset({
      acquisitionCause: "carryover_gift", useEstimatedAcquisition: true,
      carryover: { ...makeDefaultAsset(1).carryover, useEstimatedAcquisition: true, estimationMode: "general", donorBuilt: false },
    } as Partial<AssetForm>);
    for (const isNonPrimary of [false, true]) {
      const { container } = mount(residue, isNonPrimary);
      expect(screen.queryAllByTestId("sale-land-std-transfer-persqm").length).toBe(1);
      expect(screen.queryAllByTestId("split-building-std-transfer").length).toBe(1);
      expect(container.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
      cleanup();
    }
  });
});
