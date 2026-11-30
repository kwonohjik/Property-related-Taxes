/**
 * anchor — 건물 기준시가 리뷰(2026-11-30) 묶음 E 후속: G-9 뒤 토지 카드 안내 문구 모순.
 *
 * G-9로 별개취득 건물 계산기는 토지·건물 취득일의 **공시지가 기준연도가 다르면** 토지 카드의
 * 취득시 공시지가(`standardPricePerSqmAtAcq`)를 위치지수 칸에 채우지 않는다(`sharesAcqLandPriceYear`).
 * 그런데 토지 실거래가 + 건물 환산일 때 토지 카드 안내(`split-land-std-calc-unused-note`)는
 * 여전히 「위치지수·부속토지 산정에만 사용」이라고 말했다 — 기준연도가 다르면 위치지수에는 쓰이지 않는다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { LandBuildingSplitSection } from "@/components/calc/transfer/LandBuildingSplitSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

vi.mock("@/components/calc/building-std-price/BuildingStdPriceModalButton", () => ({
  BuildingStdPriceModalButton: () => <span />,
}));

afterEach(cleanup);

const noop = () => {};

function renderSection(init: Partial<AssetForm>) {
  const asset: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "building",
    acquisitionCause: "purchase",
    acquisitionDate: "2025-08-29",
    hasSeperateLandAcquisitionDate: true,
    addressJibun: "서울특별시 강남구 삼성동 100",
    landAcqMode: "actual",
    buildingAcqMode: "estimated",
    standardPricePerSqmAtAcq: "1000000",
    acquisitionArea: "200",
    ...init,
  } as AssetForm;
  render(
    <LandBuildingSplitSection
      selfOwns="both"
      landAcqMode="actual"
      onLandAcqModeChange={noop}
      buildingAcqMode="estimated"
      onBuildingAcqModeChange={noop}
      landAcquisitionPrice="300000000"
      onLandAcquisitionPriceChange={noop}
      buildingAcquisitionPrice=""
      onBuildingAcquisitionPriceChange={noop}
      landSalesCaseValue=""
      onLandSalesCaseValueChange={noop}
      buildingSalesCaseValue=""
      onBuildingSalesCaseValueChange={noop}
      landDirectExpenses=""
      onLandDirectExpensesChange={noop}
      buildingDirectExpenses=""
      onBuildingDirectExpensesChange={noop}
      isSeparateAcq
      acqStdPriceRequired
      acqStdRequiredLand={false}
      acqStdRequiredBuilding
      isPhdBothEstimated={false}
      saleStdInLandPart={false}
      saleStdInBuildingPart={false}
      asset={asset}
      onAssetChange={noop}
      transferDate="2026-03-06"
    />,
  );
  return screen.getByTestId("split-land-std-calc-unused-note").textContent ?? "";
}

describe("G-9 후속 — 토지 실가 + 건물 환산 토지 카드 안내", () => {
  it("기준연도가 다르면(토지 2015-01-08 → 2014년, 건물 2025-08-29 → 2025년) 위치지수에 쓰인다고 말하지 않는다", () => {
    const note = renderSection({ landAcquisitionDate: "2015-01-08" });
    expect(note).not.toContain("위치지수·부속토지");
    expect(note).toContain("부속토지 산정에만");
    expect(note).toContain("기준연도가 달라");
  });

  it("기준연도가 같으면(2025-06-10 · 2025-08-29 → 둘 다 2025년) 종전 문구 유지", () => {
    const note = renderSection({ landAcquisitionDate: "2025-06-10" });
    expect(note).toContain("「건물 기준시가 계산」의 위치지수·부속토지 산정에만 사용됩니다.");
    expect(note).not.toContain("기준연도가 달라");
  });
});
