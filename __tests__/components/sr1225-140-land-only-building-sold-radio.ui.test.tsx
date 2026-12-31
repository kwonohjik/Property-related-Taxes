/**
 * SR1225-140 ⑤ — 「본인 양도분은 토지뿐」 주택에 「건물도 이번 계약으로 함께 양도됩니까」를 세대 질문보다 먼저 묻고, 「아니오」면 양도가액 구분(§100③) 칸을 숨긴다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { AssetOwnershipSplitSection } from "@/components/calc/transfer/AssetOwnershipSplitSection";
import { LandBuildingSaleSplitSection } from "@/components/calc/transfer/LandBuildingSaleSplitSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => cleanup());

const landOnly = (over: Partial<AssetForm> = {}): AssetForm =>
  ({ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", selfOwns: "land_only", ...over }) as AssetForm;

describe("SR1225-140 건물 함께 양도 질문", () => {
  it("토지만 양도 주택에만 묻고, 세대 질문보다 앞에 있으며 라벨이 계약 범위를 구분한다", () => {
    const onChange = vi.fn();
    render(<AssetOwnershipSplitSection asset={landOnly()} onChange={onChange} />);
    const sold = screen.getByTestId("land-only-building-sold-together");
    const household = screen.getByTestId("building-owner-same-household");
    expect(sold.compareDocumentPosition(household) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("본인 양도분은 토지뿐 (건물은 타인 소유이거나 이번에 팔지 않음)")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("land-only-building-sold-together-no"));
    expect(onChange).toHaveBeenCalledWith({ landOnlyBuildingSoldTogether: false });
  });

  it("건물만 본인 · 소유자 같음에는 묻지 않는다", () => {
    render(<AssetOwnershipSplitSection asset={landOnly({ selfOwns: "building_only" })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("land-only-building-sold-together")).not.toBeInTheDocument();
  });

  it("「아니오」면 양도가액 구분 칸(구분양도 라디오 · 토지·건물 양도가액)을 숨기고 안내만 남긴다 · 「예」는 종전", () => {
    const props = { saleSplitMode: "actual" as const, onSaleSplitModeChange: vi.fn(), landTransferPrice: "1000000000", onLandTransferPriceChange: vi.fn(), buildingTransferPrice: "", onBuildingTransferPriceChange: vi.fn(), showStdCard: false, onAssetChange: vi.fn() };
    render(<LandBuildingSaleSplitSection {...props} asset={landOnly({ landOnlyBuildingSoldTogether: false })} />);
    expect(screen.getByTestId("sale-split-building-not-sold-note")).toBeInTheDocument();
    expect(screen.queryByTestId("sale-split-mode")).not.toBeInTheDocument();
    expect(screen.queryByTestId("split-building-transfer-price")).not.toBeInTheDocument();
    cleanup();
    render(<LandBuildingSaleSplitSection {...props} asset={landOnly({ landOnlyBuildingSoldTogether: true })} />);
    expect(screen.queryByTestId("sale-split-building-not-sold-note")).not.toBeInTheDocument();
    expect(screen.getByTestId("split-building-transfer-price")).toBeInTheDocument();
  });
});
