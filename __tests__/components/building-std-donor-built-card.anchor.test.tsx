/**
 * DOM anchor — 자산 카드 전체(`CompanionAssetCard`)에서 이월과세 증여자 신축 건물(토지 제외)의 일괄양도 안분 키 칸 (V-10 Q-1 a).
 * 계획서 `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md` §6.2. 짝: `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts`.
 *
 * 수정 전: ③ 증여자 신축 카드는 일체 주택에서만 양도시 부분 칸을 그려 건물(토지 제외)은 부분 칸이 어디에도 없었다 —
 * 판매 블록이 종전 위젯(data-field `standardPriceAtTransfer` 2 · ㎡당 0 · 건물분 0)이었다.
 * 대조: 주 자산 이월과세 C 카드(안분)는 종전 위젯 + 축 A 카드로 ㎡당 칸이 두 번 보인다 — Q-2 (a) 고치지 않음(⑧·⑫가 막는 상태에서만 보인다).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { CompanionAssetCard } from "@/components/calc/transfer/CompanionAssetCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const LAND = {
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2020-06-01",
  acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
} as AssetForm;

const carryoverBuilding = (id: number, over: Partial<AssetForm> = {}, co: Partial<AssetForm["carryover"]> = {}) =>
  ({
    ...makeDefaultAsset(id), addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "carryover_gift", transferType: "regular",
    useEstimatedAcquisition: false, acquisitionDate: "2024-05-01", acquisitionArea: "100", transferArea: "100",
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-05-01", donorAcquisitionDate: "2022-01-10", useEstimatedAcquisition: true, estimationMode: "general",
      donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "340000000", giftDateValuation: "800000000", giftTaxAmount: "0",
      donorRelation: "lineal", donorSameHousehold: "no", donorBuilt: true, donorBuiltType: "new", donorBuiltDate: "2022-01-10", ...co,
    },
    ...over,
  }) as AssetForm;

function card(a: AssetForm, second: boolean) {
  const { container } = render(
    <CompanionAssetCard index={second ? 1 : 0} asset={a} primaryAsset={second ? LAND : a} bundledSaleMode="apportioned" onChange={() => {}}
      transferDate="2026-02-16" contractTotalPrice="1000000000" splitMode="none" onFractionalToggle={() => {}} hasSiblings />,
  );
  const count = (sel: string) => container.querySelectorAll(sel).length;
  return {
    total: count('[data-field="standardPriceAtTransfer"]'),
    perSqm: count('[data-field="standardPricePerSqmAtTransfer"]'),
    building: count('[data-field="buildingStandardPriceAtTransfer"]'),
    splitCard: count('[data-testid="split-sale-std-card"]'),
    donorToggle: count('[data-testid="donor-built-toggle"]'),
    perSqmInputsWith3M: [...container.querySelectorAll("input")].filter((i) => i.value.replace(/,/g, "") === "3000000").length,
  };
}

describe("V-10 자산 카드 전체 — 증여자 신축 건물(토지 제외) · 안분", () => {
  for (const second of [false, true]) {
    it(`${second ? "두 번째" : "주"} 자산 — ㎡당 1 · 건물분 1 · 총액 직접 칸 0 · 축 A 카드 0 · 증여자 신축 토글 보임 (수정 전 0 · 0 · 2)`, () => {
      const c = card(carryoverBuilding(second ? 2 : 1), second);
      expect([c.perSqm, c.building, c.total, c.splitCard, c.donorToggle]).toEqual([1, 1, 0, 0, 1]);
    });
  }
});

describe("대조 — 바뀌지 않는 화면", () => {
  it("주 자산 이월과세 C 카드(안분) — 종전 위젯(data-field 2) + 축 A 카드 · 값 3,000,000인 ㎡당 input 2 (Q-2 a 고정 — (b)를 고르면 이 행이 바뀐다)", () => {
    const c = card(
      carryoverBuilding(1, { carryoverDonorSplit: true, acquisitionDate: "2018-06-01", standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000", standardPriceAtTransfer: "340000000" } as Partial<AssetForm>,
        { giftRegistryDate: "2018-06-01", donorAcquisitionDate: "2005-06-01", donorAcquisitionPrice: "200000000", useEstimatedAcquisition: false, estimationMode: null, donorBuilt: false, donorBuiltType: "", donorBuiltDate: "" }),
      false,
    );
    expect([c.total, c.splitCard, c.perSqmInputsWith3M]).toEqual([2, 1, 2]);
  });
  it("증여자 신축 토글을 끈 일반 환산 이월과세 — 같은 두 칸(V-5 · 수정 뒤 증여자 신축과 같은 화면)", () => {
    const c = card(carryoverBuilding(1, {}, { donorBuilt: false, donorBuiltType: "", donorBuiltDate: "" }), false);
    expect([c.perSqm, c.building, c.total, c.splitCard]).toEqual([1, 1, 0, 0]);
  });
});
