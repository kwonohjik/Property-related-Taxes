/**
 * SR1225-28 — 재개발 완공 아파트 첫 자산에 함께 양도 주택부수토지 카드가 있으면 ① 기본정보에 건물 정착면적 · 부수토지 소재지 구분 칸이 열린다.
 * SR1225-05가 그 묶음에서 정착면적을 ⑧ 필수로 받으므로 칸이 없으면 막다른 길이 된다. 카드가 없으면 칸을 그리지 않는다(종전).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { AssetSectionBasic } from "@/components/calc/transfer/asset-sections/AssetSectionBasic";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => cleanup());

const redev = (over: Partial<AssetForm> = {}): AssetForm => ({
  ...makeDefaultAsset(1), assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionCause: "purchase", acquisitionDate: "2005-03-01", ...over,
} as AssetForm);

describe("SR1225-28 재개발 완공 아파트 정착면적 칸", () => {
  it("부수토지 카드가 있으면 정착면적 칸 · 정착면적을 넣으면 소재지 구분", () => {
    render(<AssetSectionBasic asset={redev({ buildingFootprintArea: "150" })} onChange={vi.fn()} isMultiBundled isFirst hasAppurtenantCard />);
    expect(screen.getByTestId("basic-building-footprint-area")).toBeInTheDocument();
    expect(screen.getByText("부수토지 소재지 구분")).toBeInTheDocument();
    expect(screen.getByText(/주택부수토지 카드가 있으면 필수입니다/)).toBeInTheDocument();
  });

  it("부수토지 카드가 없으면 그리지 않는다", () => {
    render(<AssetSectionBasic asset={redev({ buildingFootprintArea: "150" })} onChange={vi.fn()} isMultiBundled isFirst />);
    expect(screen.queryByTestId("basic-building-footprint-area")).not.toBeInTheDocument();
  });
});
