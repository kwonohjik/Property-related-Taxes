/**
 * anchor — 건물 기준시가 리뷰(2026-11-30) 묶음 E: 모달 적용 경로 (F-25 · G-9 · F-47).
 *
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * - F-25: 겸용주택 용도변경(legacy) 경로의 상가건물 시점별 런처 두 개가 `applyTimePoint`를
 *         넘기지 않아, 취득 칸 런처에 「양도시 적용」이(양도 칸 런처에 「취득시 적용」이) 함께 떠서
 *         반대 시점 값이 그 칸에 들어갔다. 형제 `MixedUseHousingBuildingStdField`는 지정한다.
 * - G-9:  토지·건물 별개취득 카드의 건물 계산기가, **토지 취득일** 기준으로 조회한
 *         `standardPricePerSqmAtAcq`를 **건물 취득일** 위치지수 칸에 그대로 채웠다.
 *         형제(일반건물 배치)는 `sharesAcqLandPriceYear`로 막는다.
 * - F-47: 상속·증여 주택 3시점 일괄 계산기의 취득 시점 라벨이 증여에도 「취득시(상속)」이었다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MixedUseLegacyStdPrice } from "@/components/calc/transfer/mixed-use/MixedUseLegacyStdPrice";
import { PartAcqStdPrice } from "@/components/calc/transfer/LandBuildingSplitSection";
import { HouseValuationSection } from "@/components/calc/transfer/inheritance/HouseValuationSection";
import { planApplyButtons } from "@/lib/calc/building-std-apply-buttons";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

interface CapturedProps {
  snapshotKey?: string;
  applyTimePoint?: "acquisition" | "transfer";
  onApplyBoth?: unknown;
  prefill?: { acqLandPricePerSqm?: string; transferLandPricePerSqm?: string };
}
const captured: CapturedProps[] = [];

// 런처 props만 캡처한다 — 버튼 가시성은 실물 leaf(`planApplyButtons`)로 판정한다.
vi.mock("@/components/calc/building-std-price/BuildingStdPriceModalButton", () => ({
  BuildingStdPriceModalButton: (props: CapturedProps) => {
    captured.push(props);
    return <span data-testid={`launcher-${props.snapshotKey ?? ""}`} />;
  },
}));

afterEach(() => {
  cleanup();
  captured.length = 0;
});

function launcher(suffix: string): CapturedProps {
  const hit = captured.filter((p) => p.snapshotKey?.endsWith(suffix));
  expect(hit.length).toBeGreaterThan(0);
  return hit[hit.length - 1];
}

/** 런처 props → 실제 모달이 띄울 적용 버튼(BuildingStdPriceModalButton.tsx 와 같은 인자 구성). */
function visibleButtons(p: CapturedProps) {
  const plan = planApplyButtons({
    acquisition: 53_400_000,
    transfer: 61_400_000,
    bothMode: !!p.onApplyBoth,
    applyTimePoint: p.applyTimePoint,
  });
  return { acq: plan.showAcquisitionOnly, transfer: plan.showTransferOnly };
}

describe("F-25 겸용 legacy 상가건물 시점별 런처 — 반대 시점 적용 버튼 차단", () => {
  function renderLegacy() {
    const asset: AssetForm = {
      ...makeDefaultAsset(1),
      isMixedUseHouse: true,
      hasPartialUsageChange: true,
      partialChangeDirection: "house_to_commercial",
      usePreHousingDisclosure: false,
      residentialFloorArea: "100",
      nonResidentialFloorArea: "100",
      mixedUseTotalLandArea: "200",
      buildingFootprintArea: "100",
      acquisitionDate: "2015-03-02",
    };
    render(
      <MixedUseLegacyStdPrice
        asset={asset}
        onChange={() => {}}
        transferDate="2026-02-16"
        useEstimatedAcquisition
        transferSectionNum={3}
        acqSectionNum={2}
      />,
    );
  }

  it("취득시 상가 런처는 「취득시 적용」만 띄운다", () => {
    renderLegacy();
    const p = launcher("-phd-acq-commercial");
    expect(p.applyTimePoint).toBe("acquisition");
    expect(visibleButtons(p)).toEqual({ acq: true, transfer: false });
  });

  it("양도시 상가 런처는 「양도시 적용」만 띄운다", () => {
    renderLegacy();
    const p = launcher("-phd-transfer-commercial");
    expect(p.applyTimePoint).toBe("transfer");
    expect(visibleButtons(p)).toEqual({ acq: false, transfer: true });
  });
});

describe("G-9 별개취득 건물 계산기 — 토지 취득일 기준 공시지가를 건물 위치지수 칸에 채우지 않는다", () => {
  const separateAsset = (over: Partial<AssetForm> = {}): AssetForm => ({
    ...makeDefaultAsset(1),
    assetKind: "building",
    acquisitionDate: "2015-08-01", // 건물 취득일
    landAcquisitionDate: "2005-08-01", // 토지 취득일 — 공시지가 기준연도 2005 ≠ 2015
    standardPricePerSqmAtAcq: "800000", // 토지 카드가 토지 취득일 기준으로 조회한 값
    standardPricePerSqmAtTransfer: "2000000",
    buildingFloorArea: "200",
    ...over,
  });

  it.each([
    ["2시점 통합(showTransfer)", true, "-split-both"],
    ["취득시 단독(AcqBuildingStdField separate)", false, "-split-acq"],
  ])("%s: 기준연도가 다르면 acqLandPricePerSqm 을 넘기지 않는다", (_l, showTransfer, key) => {
    render(
      <PartAcqStdPrice
        part="building"
        asset={separateAsset()}
        onChange={() => {}}
        transferDate="2025-09-01"
        showTransfer={showTransfer}
      />,
    );
    expect(launcher(key).prefill?.acqLandPricePerSqm).toBeUndefined();
  });

  it.each([
    ["2시점 통합(showTransfer)", true, "-split-both"],
    ["취득시 단독(AcqBuildingStdField separate)", false, "-split-acq"],
  ])("%s: 기준연도가 같으면 종전대로 채운다(회귀)", (_l, showTransfer, key) => {
    render(
      <PartAcqStdPrice
        part="building"
        // 2015-08-01 · 2015-07-01 → 둘 다 2015년 기준 공시지가(5/31 공시)
        asset={separateAsset({ landAcquisitionDate: "2015-07-01" })}
        onChange={() => {}}
        transferDate="2025-09-01"
        showTransfer={showTransfer}
      />,
    );
    expect(launcher(key).prefill?.acqLandPricePerSqm).toBe("800000");
  });
});

describe("F-47 상속·증여 주택 3시점 일괄 계산기 — 취득 시점 라벨이 취득원인을 따른다", () => {
  function openBatch(over: Partial<AssetForm>) {
    render(
      <HouseValuationSection
        asset={{ ...makeDefaultAsset(1), inheritanceAssetKind: "house_individual", ...over }}
        transferDate="2025-09-01"
        onChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /3시점 건물기준시가 일괄 계산/ }));
    return screen.getByRole("dialog");
  }

  it("증여 → 「취득시(증여)」", () => {
    const dialog = openBatch({ acquisitionCause: "gift", acquisitionDate: "2003-05-01" });
    expect(dialog.textContent).toContain("취득시(증여)");
    expect(dialog.textContent).not.toContain("취득시(상속)");
  });

  it("상속 → 「취득시(상속)」 유지(회귀)", () => {
    const dialog = openBatch({ acquisitionCause: "inheritance", inheritanceStartDate: "2003-05-01" });
    expect(dialog.textContent).toContain("취득시(상속)");
  });

  // 1984.12.31. 이전 상속은 취득시기가 1985.1.1.로 의제된다(「소득세법」 부칙 법률 제4803호 §8) —
  // 창 밖 ③ 칸이 「의제취득일(1985.1.1.)」 값을 요구하므로 창 안 시점 이름도 같아야 한다(2026-12-21 방배동 사례).
  it("1985.1.1. 전 상속 → 「의제취득일(1985.1.1.)」", () => {
    const dialog = openBatch({ acquisitionCause: "inheritance", inheritanceStartDate: "1983-07-26" });
    expect(dialog.textContent).toContain("의제취득일(1985.1.1.) (2001년 기준) 공시지가");
    expect(dialog.textContent).not.toContain("취득시(상속)");
  });
});
