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
    donorParts: count('[data-testid="donor-built-housing"] [data-field="buildingStandardPriceAtTransfer"]'),
    saleNote: count('[data-testid="sale-std-parts-donor-built"]'),
    acqSplit: ["carryover.donorBuiltLandPricePerSqm", "carryover.donorBuiltLandArea", "carryover.donorBuiltBuildingStdAtAcq"].map((f) => count(`[data-field="${f}"]`)),
    perSqmInputsWith3M: [...container.querySelectorAll("input")].filter((i) => i.value.replace(/,/g, "") === "3000000").length,
  };
}

describe("V-10 자산 카드 전체 — 증여자 신축 건물(토지 제외) · 안분", () => {
  for (const second of [false, true]) {
    // PR-2(계획서 donor-built-114-2-penalty-land-base · Q-1 a · Q-4 a): 두 칸은 판매 블록이 아니라 ③ 증여자 신축 카드 (나)(축 A 카드 `split-sale-std-card`)가 그린다 —
    //   축 A 카드 0 → 1 · ㎡당·건물분은 여전히 각 1(이중 렌더 없음) · 판매 블록은 읽기 전용 합계 + 안내.
    it(`${second ? "두 번째" : "주"} 자산 — ㎡당 1 · 건물분 1 · 총액 직접 칸 0 · 축 A 카드 1(증여자 신축 카드) · 증여자 신축 토글 보임 (V-10 수정 전 0 · 0 · 2)`, () => {
      const c = card(carryoverBuilding(second ? 2 : 1), second);
      expect([c.perSqm, c.building, c.total, c.splitCard, c.donorToggle, c.donorParts, c.saleNote]).toEqual([1, 1, 0, 1, 1, 1, 1]);
    });
  }
});

describe("PR-2 증여자 취득 당시 구분 칸 · 증축 대조 (계획서 donor-built-114-2-penalty-land-base §7.2)", () => {
  for (const second of [false, true]) {
    it(`${second ? "두 번째" : "주"} 자산 — 증여자 취득 당시 토지 ㎡당·면적·건물 기준시가 칸 각 1`, () => {
      expect(card(carryoverBuilding(second ? 2 : 1), second).acqSplit).toEqual([1, 1, 1]);
    });
  }
  it("단건 — 판매 블록은 양도가액만 · 두 칸은 증여자 신축 카드 (나)가 유일한 입력 경로(각 1 · V-3)", () => {
    const { container } = render(
      <CompanionAssetCard index={0} asset={carryoverBuilding(1)} primaryAsset={carryoverBuilding(1)} bundledSaleMode="apportioned" singleMode onChange={() => {}}
        transferDate="2026-02-16" contractTotalPrice="531250000" splitMode="none" onFractionalToggle={() => {}} hasSiblings={false} />,
    );
    const count = (sel: string) => container.querySelectorAll(sel).length;
    expect([
      count('[data-testid="donor-built-housing"] [data-field="standardPricePerSqmAtTransfer"]'),
      count('[data-field="standardPricePerSqmAtTransfer"]'),
      count('[data-field="buildingStandardPriceAtTransfer"]'),
      count('[data-testid="sale-std-parts-donor-built"]'),
      count('[data-field="carryover.donorBuiltBuildingStdAtAcq"]'),
    ]).toEqual([1, 1, 1, 0, 1]);
  });
  it("증축 — 구분 칸 0 · 두 칸은 판매 블록 그대로(Q-6 a)", () => {
    const c = card(carryoverBuilding(1, {}, { donorBuiltType: "extension" }), false);
    expect([c.perSqm, c.building, c.splitCard, c.saleNote, ...c.acqSplit]).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });
  // 리뷰 반영(계획서 §15.7): 이월과세 화면 경로는 자산 수준 환산 플래그가 꺼져 수용 블록의 보상 칸이 없고 1호가 엔진에 닿지 않는다 —
  //   양도 원인만으로 고지하던 것(수정 전: 구분 칸 0 · 고지 1)을 건물분 경로(구분 칸 1 · 고지 0)로 바꿨다.
  const exprCard = (over: Partial<AssetForm>) => {
    const { container } = render(
      <CompanionAssetCard index={0} asset={carryoverBuilding(1, { transferCause: "public_expropriation", ...over })} primaryAsset={carryoverBuilding(1)} bundledSaleMode="apportioned" onChange={() => {}}
        transferDate="2026-02-16" contractTotalPrice="1000000000" splitMode="none" onFractionalToggle={() => {}} hasSiblings />,
    );
    const count = (sel: string) => container.querySelectorAll(sel).length;
    return {
      acq: count('[data-field="carryover.donorBuiltLandPricePerSqm"]'),
      notice: count('[data-testid="donor-built-building-sec164-9-1-excluded"]'),
      comp: count('[data-field="compensationPerSqm"]'),
      building: count('[data-field="buildingStandardPriceAtTransfer"]'),
      text: container.querySelector('[data-testid="donor-built-building-sec164-9-1-excluded"]')?.textContent ?? "",
    };
  };
  it("영 §164⑨1호 공익수용 · 자산 수준 환산 꺼짐(이월과세 화면 경로) — 보상 칸 0 · 고지 0 · 구분 칸 1 · 두 칸 각 1 (수정 전 고지 1 · 구분 칸 0)", () => {
    const c = exprCard({});
    expect([c.comp, c.notice, c.acq, c.building]).toEqual([0, 0, 1, 1]);
  });
  it("대조 — 자산 수준 환산 잔재로 1호가 실제로 닿으면 보상 칸 1 · 고지 1 · 구분 칸 0 · 두 칸은 판매 블록", () => {
    const c = exprCard({ useEstimatedAcquisition: true });
    expect([c.comp, c.notice, c.acq, c.building]).toEqual([1, 1, 0, 1]);
    expect(c.text).toContain("확인 필요");
  });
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
