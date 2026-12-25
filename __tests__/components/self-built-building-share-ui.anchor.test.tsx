/**
 * DOM anchor — 본인 신축 「건물(토지 제외)」 ⑤ (계획서 docs/00-pm/donor-built-114-2-penalty-land-base.plan.md §7.2 · Q-3 a)
 *
 * 부분 칸(취득·양도 당시 토지 공시지가·건물 기준시가)은 ③ `CompanionAcqStdPriceSection`이 그린다 — 건물분 가산세 카드가 같은 `data-field`를 다시 그리지 않는다(각 1개).
 * 카드에는 안내·양도가액 구분(환산)·건물 감정가액(감정)만 남는다. 실제 하네스는 `CompanionAcqPurchaseBlock`(첫 자산·함께 양도 자산 공용)이다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { CompanionAcqPurchaseBlock } from "@/components/calc/transfer/CompanionAcqPurchaseBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const TD = "2026-03-01";
const BASE: Partial<AssetForm> = {
  assetKind: "building",
  acquisitionCause: "purchase",
  acquisitionDate: "2022-01-10",
  addressJibun: "서울 테스트동 1",
  useEstimatedAcquisition: true,
  isSelfBuilt: true,
  buildingType: "new",
  constructionDate: "2022-01-10",
  acquisitionArea: "100",
  transferArea: "100",
  standardPricePerSqmAtAcq: "1000000",
  buildingStandardPriceAtAcq: "60000000",
  standardPricePerSqmAtTransfer: "2400000",
  buildingStandardPriceAtTransfer: "160000000",
  standardPriceAtAcq: "160000000",
  standardPriceAtTransfer: "400000000",
};
const APPRAISAL: Partial<AssetForm> = { useEstimatedAcquisition: false, isAppraisalAcquisition: true, fixedAcquisitionPrice: "300000000" };

function Harness({ init, nonPrimary = false }: { init: Partial<AssetForm>; nonPrimary?: boolean }) {
  const [asset, setAsset] = useState<AssetForm>({ ...makeDefaultAsset(1), ...BASE, ...init } as AssetForm);
  const patch = (p: Partial<AssetForm>) => setAsset((a) => ({ ...a, ...p }));
  return (
    <CompanionAcqPurchaseBlock
      acquisitionDate={asset.acquisitionDate}
      onAcquisitionDateChange={(v) => patch({ acquisitionDate: v })}
      useEstimatedAcquisition={!!asset.useEstimatedAcquisition}
      onUseEstimatedChange={(v) => patch({ useEstimatedAcquisition: v })}
      isAppraisalAcquisition={!!asset.isAppraisalAcquisition}
      isSalesCaseAcquisition={!!asset.isSalesCaseAcquisition}
      fixedAcquisitionPrice={asset.fixedAcquisitionPrice ?? ""}
      onFixedAcquisitionPriceChange={(v) => patch({ fixedAcquisitionPrice: v })}
      standardPriceAtAcq={asset.standardPriceAtAcq ?? ""}
      onStandardPriceAtAcqChange={(v) => patch({ standardPriceAtAcq: v })}
      standardPriceAtTransfer={asset.standardPriceAtTransfer ?? ""}
      onStandardPriceAtTransferChange={(v) => patch({ standardPriceAtTransfer: v })}
      assetKind={asset.assetKind}
      transferDate={TD}
      jibun={asset.addressJibun}
      acquisitionArea={asset.acquisitionArea}
      onAcquisitionAreaChange={(v) => patch({ acquisitionArea: v })}
      transferArea={asset.transferArea}
      onTransferAreaChange={(v) => patch({ transferArea: v })}
      hasSeperateLandAcquisitionDate={asset.hasSeperateLandAcquisitionDate}
      onHasSeperateLandAcquisitionDateChange={(v) => patch({ hasSeperateLandAcquisitionDate: v })}
      landAcquisitionDate={asset.landAcquisitionDate}
      onLandAcquisitionDateChange={(v) => patch({ landAcquisitionDate: v })}
      selfOwns={asset.selfOwns ?? "both"}
      onSelfOwnsChange={(v) => patch({ selfOwns: v })}
      isNonPrimaryAsset={nonPrimary}
      asset={asset}
      onAssetChange={patch}
      isSelfBuilt={asset.isSelfBuilt}
      onIsSelfBuiltChange={(v) => patch({ isSelfBuilt: v })}
      buildingType={asset.buildingType}
      onBuildingTypeChange={(v) => patch({ buildingType: v })}
      constructionDate={asset.constructionDate}
      onConstructionDateChange={(v) => patch({ constructionDate: v })}
      extensionFloorArea={asset.extensionFloorArea}
      onExtensionFloorAreaChange={(v) => patch({ extensionFloorArea: v })}
      extensionStdPriceAtAcquisition={asset.extensionStdPriceAtAcquisition}
      onExtensionStdPriceAtAcquisitionChange={(v) => patch({ extensionStdPriceAtAcquisition: v })}
    />
  );
}

const count = (field: string) => document.querySelectorAll(`[data-field="${field}"]`).length;
const PARTS = ["standardPricePerSqmAtAcq", "buildingStandardPriceAtAcq", "standardPricePerSqmAtTransfer", "buildingStandardPriceAtTransfer"];

describe("⑤ 본인 신축 건물(토지 제외) — 부분 칸 이중 렌더 없음", () => {
  it.each([false, true])("환산(isNonPrimary=%s): 카드가 뜨고 부분 칸 4개가 각 1개 · 양도가액 구분 라디오 있음 · 건물 감정가액 칸 없음", (nonPrimary) => {
    render(<Harness init={{}} nonPrimary={nonPrimary} />);
    expect(screen.getByTestId("self-built-housing-share")).toBeTruthy();
    for (const f of PARTS) expect(count(f), f).toBe(1);
    expect(screen.queryByTestId("self-built-housing-acq")).toBeNull();
    expect(screen.getByTestId("self-built-building-parts-note")).toBeTruthy();
    expect(screen.getByTestId("sale-split-mode")).toBeTruthy();
    expect(screen.queryByTestId("self-built-building-appraisal")).toBeNull();
  });

  it("감정 · 구분 표시 있음(기본): 건물 감정가액 칸 1개 · 「구분 표시 없음」 토글 있음", () => {
    render(<Harness init={APPRAISAL} />);
    expect(screen.getByTestId("self-built-housing-share")).toBeTruthy();
    expect(count("selfBuiltBuildingAppraisal")).toBe(1);
    expect(screen.getByTestId("self-built-appraisal-nosplit")).toBeTruthy();
    expect(screen.queryByTestId("sale-split-mode")).toBeNull();
  });

  it("감정 · 구분 표시 없음: ③에는 부분 칸이 없어(총액 한 칸) 카드가 (가) 취득 당시 토지 공시지가·건물 기준시가 칸을 그린다 — 각 1개(막다른 길 없음)", () => {
    render(<Harness init={{ ...APPRAISAL, selfBuiltAppraisalNoSplit: true }} />);
    expect(screen.getByTestId("self-built-housing-share")).toBeTruthy();
    expect(screen.getByTestId("self-built-housing-acq")).toBeTruthy();
    expect(screen.queryByTestId("self-built-building-parts-note")).toBeNull();
    expect(count("standardPricePerSqmAtAcq")).toBe(1);
    expect(count("buildingStandardPriceAtAcq")).toBe(1);
    expect(count("selfBuiltBuildingAppraisal")).toBe(0);
  });

  // 리뷰 후속(§14.7)
  it("환산 × 영 §164⑨2호 공매·경락: 카드가 뜨고 특례 안내는 「기준시가」로 쓴다(주택공시가격 아님) · 부분 칸 각 1개", () => {
    render(<Harness init={{ isAuctionTransfer: true, auctionPrice: "350000000" } as Partial<AssetForm>} />);
    expect(screen.getByTestId("self-built-housing-share")).toBeTruthy();
    const note = screen.getByTestId("self-built-housing-sec164-9-note").textContent ?? "";
    expect(note).toContain("양도 당시 기준시가는");
    expect(note).not.toContain("주택공시가격");
    expect(note).not.toContain("개별주택가격");
    for (const f of PARTS) expect(count(f), f).toBe(1);
    expect(screen.queryByTestId("self-built-building-sec164-9-1-excluded")).toBeNull();
  });

  it("환산 × 영 §164⑨1호 공익수용: 카드가 뜨고 «토지분만 낮춘다 · 건물분은 줄이지 않는다» 안내 · 부분 칸 각 1개 (V-16 Q-2 a · 종전 카드 없음 + 확인 필요 고지)", () => {
    render(<Harness init={{ transferCause: "public_expropriation" } as Partial<AssetForm>} />);
    expect(screen.getByTestId("self-built-housing-share")).toBeTruthy();
    const t = screen.getByTestId("self-built-housing-sec164-9-note").textContent ?? "";
    expect(t).toContain("§164⑨ 1호");
    expect(t).toContain("토지분만 낮춥니다");
    expect(t).not.toContain("공매");
    for (const f of PARTS) expect(count(f), f).toBe(1);
    expect(screen.queryByTestId("self-built-building-sec164-9-1-excluded")).toBeNull();
  });

  it("🔴 구별력 — 건물만 소유(소유자 분리)·증축이면 카드가 없다", () => {
    render(<Harness init={{ selfOwns: "building_only" }} />);
    expect(screen.queryByTestId("self-built-housing-share")).toBeNull();
    cleanup();
    render(<Harness init={{ buildingType: "extension" }} />);
    expect(screen.queryByTestId("self-built-housing-share")).toBeNull();
    expect(screen.queryByTestId("self-built-building-sec164-9-1-excluded")).toBeNull();
  });
});
