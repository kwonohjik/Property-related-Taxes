/**
 * DOM anchor — 일괄양도 안분 판매 블록: 일반건물·상가의 안분 키(V-2 · 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §5 Q-1·Q-2 a).
 * 짝: __tests__/calc/bundled-apportion-key-gb-cb.anchor.test.ts
 *
 * 수정 전: GB·CB 모두 판매 블록이 `StandardPriceInput`(토지 조회 · ㎡당·면적·총액 입력)을 그렸다 — `data-field="standardPriceAtTransfer"` 2개.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { CompanionSaleModeBlock } from "@/components/calc/transfer/CompanionSaleModeBlock";
import { CompanionAssetCard } from "@/components/calc/transfer/CompanionAssetCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const GB = {
  assetKind: "general_building", gbLandArea: "100", gbTransferLandPricePerSqm: "3000000", gbTransferBuildingValue: "200000000", standardPriceAtTransfer: "500000000",
} as Partial<AssetForm>;
const CB = { assetKind: "commercial_building", cbExclusiveArea: "100", cbSharedArea: "50", cbUnitPriceAtTransfer: "3000000", standardPriceAtTransfer: "450000000" } as Partial<AssetForm>;

const asset = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-1", acquisitionCause: "purchase", transferType: "regular",
  acquisitionDate: "2005-06-01", useEstimatedAcquisition: false, ...over,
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

describe("판매 블록 — 일반건물·상가 안분 키", () => {
  for (const est of [false, true]) {
    it(`D1 일반건물 ${est ? "환산" : "실지"} — 읽기 전용 합계 500,000,000 · 입력 칸·조회 버튼·총액 칸 없음`, () => {
      const { container } = mount(asset({ ...GB, useEstimatedAcquisition: est }));
      expect(container.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
      expect(container.querySelectorAll("input").length).toBe(0);
      expect(container.querySelectorAll("button").length).toBe(0);
      expect(screen.getByTestId("sale-derived-std-total-value").textContent).toBe("500,000,000원");
      expect(screen.getByTestId("sale-derived-std-elsewhere").textContent).toContain("일반건물 카드");
      // 영 §166⑥에는 단서가 없다(현행 2026.12.3. 시행 본문) — 근거는 §166⑥ 본문이 끌어오는 부가령 §64①1호.
      expect(screen.getByTestId("sale-derived-std-elsewhere").textContent).not.toContain("단서");
      expect(screen.getByTestId("sale-derived-std-elsewhere").textContent).toContain("소득세법 시행령 §166⑥ → 부가가치세법 시행령 §64①1호");
    });
  }

  it("D2 상가 실지취득 — 양도시 ㎡당 호별고시가 칸(같은 필드) + 면적 + 합계 450,000,000", () => {
    const { container, onAssetChange, onTotal } = mount(asset(CB));
    expect(container.querySelectorAll('[data-field="cbUnitPriceAtTransfer"]').length).toBe(1);
    expect(container.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
    expect(container.querySelectorAll("input").length).toBe(1);
    expect(screen.getByTestId("sale-cb-area").textContent).toContain("150㎡");
    expect(screen.getByTestId("sale-derived-std-total-value").textContent).toBe("450,000,000원");
    fireEvent.change(screen.getByTestId("sale-cb-unit-transfer"), { target: { value: "3500000" } });
    expect(onAssetChange).toHaveBeenCalledWith({ cbUnitPriceAtTransfer: "3500000" });
    expect(onTotal).not.toHaveBeenCalled();
  });

  it("D2′ 상가 상속(③에 양도시 호별 칸 없음) — 판매 블록이 그 칸을 받는다", () => {
    const { container } = mount(asset({ ...CB, acquisitionCause: "inheritance", inheritanceStartDate: "2005-06-01", useEstimatedAcquisition: true }));
    expect(container.querySelectorAll('[data-field="cbUnitPriceAtTransfer"]').length).toBe(1);
  });

  it("D3 상가 환산(③ 상가 카드에 양도시 호별 칸이 있음) — 읽기 전용 합계만 · 입력 0", () => {
    const { container } = mount(asset({ ...CB, useEstimatedAcquisition: true }));
    expect(container.querySelectorAll("input").length).toBe(0);
    expect(screen.getByTestId("sale-derived-std-elsewhere").textContent).toContain("③ 상가 카드");
    expect(screen.getByTestId("sale-derived-std-total-value").textContent).toBe("450,000,000원");
  });

  it("D4 옛 키(토지분 300M) — 합계는 gb 칸 값 · 「계산에 쓰지 않습니다」 안내", () => {
    mount(asset({ ...GB, standardPriceAtTransfer: "300000000" }));
    expect(screen.getByTestId("sale-derived-std-total-value").textContent).toBe("500,000,000원");
    expect(screen.getByTestId("sale-derived-std-legacy").textContent).toContain("300,000,000원");
  });

  it("D5 대조 — 건물(토지 제외)은 두 칸 블록 · 토지는 종전 StandardPriceInput · 의제취득일 전 상속 상가는 읽기 전용 합계(V-9 PR-B)", () => {
    mount(asset({ assetKind: "building", acquisitionArea: "100", transferArea: "100" }));
    expect(screen.queryByTestId("sale-std-total-transfer")).not.toBeNull();
    cleanup();
    const land = mount(asset({ assetKind: "land" }));
    expect(land.container.querySelector('[data-field="standardPriceAtTransfer"]')).not.toBeNull();
    cleanup();
    // 종전 기대값: 종전 StandardPriceInput(standardPriceAtTransfer 칸 있음 · 합계 없음). V-9 PR-B 뒤: 호별고시가 칸은 ③ 의제취득일 전 환산 칸에 있고
    // 판매 블록은 같은 필드를 다시 그리지 않는다(같은 사실은 한 칸 · building-std-pre-deemed-key Q-1 a).
    const pd = mount(asset({ ...CB, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01" }));
    expect(pd.container.querySelector('[data-field="standardPriceAtTransfer"]')).toBeNull();
    expect(pd.container.querySelectorAll("input").length).toBe(0);
    expect(screen.getByTestId("sale-derived-std-total-value").textContent).toBe("450,000,000원");
    expect(screen.getByTestId("sale-derived-std-elsewhere").textContent).toContain("③ 의제취득일 전 환산 칸");
  });
});

describe("D6 자산 카드 전체 — 같은 사실 칸은 하나 (수정 전: 판매 블록 총액 칸 data-field 2개)", () => {
  function card(over: Partial<AssetForm>) {
    const a = asset(over);
    const { container } = render(
      <CompanionAssetCard index={0} asset={a} primaryAsset={a} bundledSaleMode="apportioned" onChange={() => {}} transferDate="2026-02-16"
        singleMode={false} splitMode="none" onFractionalToggle={() => {}} hasSiblings contractTotalPrice="1000000000" />,
    );
    const n = (s: string) => container.querySelectorAll(s).length;
    return { std: n('[data-field="standardPriceAtTransfer"]'), cbUnit: n('[data-field="cbUnitPriceAtTransfer"]'), gbBld: n('[data-field="gbTransferBuildingValue"]') };
  }
  it.each([
    ["일반건물 실지", { ...GB }, { std: 0, cbUnit: 0, gbBld: 1 }],
    ["일반건물 증여 2005", { ...GB, acquisitionCause: "gift" }, { std: 0, cbUnit: 0, gbBld: 1 }],
    ["상가 실지", { ...CB }, { std: 0, cbUnit: 1, gbBld: 0 }],
    ["상가 환산", { ...CB, useEstimatedAcquisition: true }, { std: 0, cbUnit: 1, gbBld: 0 }],
    ["상가 환산 · 취득일 없음(③ 칸 숨김)", { ...CB, useEstimatedAcquisition: true, acquisitionDate: "" }, { std: 0, cbUnit: 1, gbBld: 0 }],
    ["상가 상속", { ...CB, acquisitionCause: "inheritance", inheritanceStartDate: "2005-06-01" }, { std: 0, cbUnit: 1, gbBld: 0 }],
  ] as [string, Partial<AssetForm>, Record<string, number>][])("%s", (_n, over, want) => {
    expect(card(over)).toEqual(want);
  }, 20_000);
});
