/**
 * DOM anchor — 의제취득일(1985.1.1.) 전 상속·증여 상가 · 의제취득일 전 상속 일반건물: 같은 사실(양도시 기준시가)은 한 칸 (V-9 PR-B).
 * 계획서 docs/00-pm/building-std-pre-deemed-key.plan.md §7.2 · 사용자 결정 2026-12-24 Q-1·Q-4 a. 짝: __tests__/api/transfer.route.pre-deemed-key-cb-gb.anchor.test.ts
 *
 * 수정 전(계획서 §1.1 실측): 안분 모드에서 `[data-field="standardPriceAtTransfer"]`가 3개(판매 블록 ㎡당·총액 · ③ 분모)였고,
 * 판매 블록 ㎡당 입력이 ③ 분모를 토지분으로 덮어썼다(§1.2). 상가는 `cbUnitPriceAtTransfer` 칸이 화면에 없었다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, within } from "@testing-library/react";
import { CompanionAssetCard } from "@/components/calc/transfer/CompanionAssetCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const CB_INH = {
  addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", acquisitionCause: "inheritance", acquisitionDate: "1980-01-01",
  inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01", transferType: "regular", publishedValueAtInheritance: "50000000",
  standardPriceAtAcq: "30000000", cbExclusiveArea: "100", cbSharedArea: "50", cbUnitPriceAtTransfer: "3000000", standardPriceAtTransfer: "450000000",
} as Partial<AssetForm>;
const CB_GIFT = { ...CB_INH, acquisitionCause: "gift", inheritanceStartDate: "", publishedValueAtInheritance: "", donorAcquisitionDate: "1975-01-01", fixedAcquisitionPrice: "50000000" } as Partial<AssetForm>;
const GB_INH = {
  addressJibun: "서울 강남구 역삼동 1", assetKind: "general_building", acquisitionCause: "inheritance", gbBuildingAcquisitionCause: "inheritance",
  acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", landAcquisitionDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01",
  publishedValueAtInheritance: "50000000", gbLandArea: "100", gbTransferLandPricePerSqm: "3000000", gbTransferBuildingValue: "200000000",
  standardPriceAtTransfer: "500000000", standardPriceAtAcq: "30000000",
} as Partial<AssetForm>;

function card(over: Partial<AssetForm>, opts: { mode?: "apportioned" | "actual"; single?: boolean } = {}) {
  const a = { ...makeDefaultAsset(1), ...over } as AssetForm;
  const onChange = vi.fn();
  const { container } = render(
    <CompanionAssetCard index={0} asset={a} primaryAsset={a} bundledSaleMode={opts.mode ?? "apportioned"} onChange={onChange} transferDate="2026-02-16"
      singleMode={opts.single === true} splitMode="none" onFractionalToggle={() => {}} hasSiblings={opts.single !== true} contractTotalPrice="1000000000" />,
  );
  const n = (s: string) => container.querySelectorAll(s).length;
  return {
    container, onChange,
    counts: {
      std: n('[data-field="standardPriceAtTransfer"]'), cbUnit: n('[data-field="cbUnitPriceAtTransfer"]'), cbArea: n('[data-field="cbExclusiveArea"]'),
      acqStd: n('[data-field="standardPriceAtAcq"]'), gbBld: n('[data-field="gbTransferBuildingValue"]'),
    },
  };
}

describe("의제취득일 전 상가 — 양도시 ㎡당 호별고시가 칸은 ③에 하나 · 판매 블록은 읽기 전용 합계", () => {
  it.each([
    ["상속 1980 · 안분", CB_INH, {}],
    ["증여 1980 · 안분", CB_GIFT, {}],
  ] as [string, Partial<AssetForm>, Record<string, unknown>][])("%s — 총액 입력 칸 0 · 호별고시가 칸 1 · ① 면적 칸 있음(V-10)", (_n, over) => {
    const { container, counts } = card(over);
    expect(counts).toMatchObject({ std: 0, cbUnit: 1, cbArea: 1 });
    // 판매 블록: 읽기 전용 합계 + 「③에서 입력」 안내 · ③: 합계 표시
    expect(within(container).getByTestId("sale-derived-std-total-value").textContent).toBe("450,000,000원");
    expect(within(container).getByTestId("sale-derived-std-elsewhere").textContent).toContain("③ 의제취득일 전 환산 칸");
    expect(within(container).getByTestId("pre-deemed-cb-transfer-total").textContent).toBe("450,000,000원");
    expect(within(container).getByTestId("pre-deemed-cb-transfer-std").querySelector('[data-field="cbUnitPriceAtTransfer"]')).not.toBeNull();
  }, 20_000);

  it("단건 · 구분 기재에서도 ③ 분모는 호별고시가 칸 + 합계(Q-1 a — 모드 게이트 없음)", () => {
    expect(card(CB_INH, { single: true }).counts).toMatchObject({ std: 0, cbUnit: 1 });
    cleanup();
    expect(card(CB_INH, { mode: "actual" }).counts).toMatchObject({ std: 0, cbUnit: 1 });
  }, 20_000);

  it("③ 호별고시가 입력 → 패치는 그 칸 하나(합계는 withBuildingStdTotals가 쓴다 · 덮어쓰기 없음 §1.2)", () => {
    const { container, onChange } = card(CB_INH);
    fireEvent.change(within(container).getByTestId("pre-deemed-cb-unit-transfer"), { target: { value: "3500000" } });
    expect(onChange).toHaveBeenCalledWith({ cbUnitPriceAtTransfer: "3500000" });
    expect(onChange.mock.calls.some(([p]) => "standardPriceAtTransfer" in p)).toBe(false);
  }, 20_000);

  it("옛 총액(합계와 다름) — ③에 「다릅니다」 안내", () => {
    const { container } = card({ ...CB_INH, standardPriceAtTransfer: "300000000" });
    expect(within(container).getByTestId("pre-deemed-cb-transfer-legacy").textContent).toContain("300,000,000원");
  }, 20_000);

  it("대조 — 시가 평가 부담부증여 상가는 범위 밖(③ 분모 칸 그대로)", () => {
    const bg = { ...CB_INH, transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMortgageDebtAmount: "300000000", bgMarketValueAtTransfer: "1000000000" } as Partial<AssetForm>;
    const { counts } = card(bg);
    expect(counts.cbUnit).toBe(0);
    expect(counts.std).toBeGreaterThan(0);
  }, 20_000);
});

describe("의제취득일 전 상속 일반건물 — ③ 분자·분모 칸 숨김(Q-4 a) · 판매 블록은 gb 칸 합계", () => {
  it.each([["안분", "apportioned"], ["구분 기재", "actual"]] as const)("%s — standardPriceAtTransfer·standardPriceAtAcq 칸 0 · gb 칸 1", (_n, mode) => {
    const { container, counts } = card(GB_INH, { mode });
    expect(counts).toMatchObject({ std: 0, acqStd: 0, gbBld: 1 });
    expect(within(container).getByTestId("pre-deemed-gb-parts-note").textContent).toContain("파트");
    if (mode === "apportioned") expect(within(container).getByTestId("sale-derived-std-total-value").textContent).toBe("500,000,000원");
  }, 20_000);

  it("단건 — 같은 숨김", () => {
    expect(card(GB_INH, { single: true }).counts).toMatchObject({ std: 0, acqStd: 0 });
  }, 20_000);
});
