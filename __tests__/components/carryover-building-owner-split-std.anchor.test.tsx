/**
 * DOM anchor — 이월과세(carryover_gift) 소유자 분리: 건물 기준시가 계산기의 취득 기준일 = 증여자 취득일(V-7) · 증여자 환산 건물은 건물분·합계 칸 없음(V-8).
 * 계획서 docs/00-pm/building-std-remaining-fixes.plan.md §3 (PR-1 · Q-1 a · Q-2 a). 짝 route: __tests__/api/transfer.route.carryover-building-owner-split-std.anchor.test.ts
 *
 * 수정 전: 계산기 prefill `acquisitionDate`가 `asset.acquisitionDate` — 이월과세 자산에서는 화면에 없는 잔재(기본 빈 값)다. 토지 칸만 증여자 취득일을 받았다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

type Launcher = { applyTimePoint?: string; buttonLabel?: string; prefill?: { acquisitionDate?: string } };
const all: Launcher[] = [];
/** 취득시 계산기만 — 같은 블록에 양도시 계산기(③ 양도시 파트 칸)도 있다. */
const calls = { map: <T,>(f: (c: Launcher) => T) => all.filter((c) => c.applyTimePoint === "acquisition").map(f), get length() { return all.filter((c) => c.applyTimePoint === "acquisition").length; } };
vi.mock("@/components/calc/building-std-price/BuildingStdPriceModalButton", () => ({
  BuildingStdPriceModalButton: (p: Launcher) => {
    all.push(p);
    return <button type="button">기준시가 계산</button>;
  },
}));

import { NonPurchaseSplitInputsBlock } from "@/components/calc/transfer/NonPurchaseSplitInputsBlock";
import { CarryoverEstimationSection } from "@/components/calc/transfer/CarryoverEstimationSection";
import { cAsset } from "../calc/_helpers/split-carryover-c-form";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => {
  cleanup();
  all.length = 0;
});

const STD = {
  acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtTransfer: "5600000", buildingStandardPriceAtTransfer: "840000000",
  standardPricePerSqmAtAcq: "2400000", buildingStandardPriceAtAcq: "", standardPriceAtAcq: "", standardPriceAtTransfer: "1400000000",
};
const base = cAsset() as unknown as Record<string, unknown> & { carryover: Record<string, unknown> };
/** 증여자 2015-06-01 취득 · 증여 등기 2023-03-01. `acquisitionDate`는 이월과세 화면에 없다 — 기본 빈 값 또는 다른 원인에서 남은 잔재. */
const asset = (over: Record<string, unknown> = {}, carry: Record<string, unknown> = {}) =>
  ({
    ...base, ...STD, carryoverDonorSplit: false, acquisitionDate: "", selfOwns: "building_only", saleSplitMode: "apportioned",
    landAcquisitionPrice: "", buildingAcquisitionPrice: "", landTransferPrice: "", buildingTransferPrice: "", landStandardPriceAtTransfer: "",
    carryover: { ...base.carryover, donorAcquisitionPrice: "300,000,000", useEstimatedAcquisition: false, estimationMode: null, ...carry },
    ...over,
  }) as unknown as AssetForm;
const ESTIMATED = { donorAcquisitionPrice: "", useEstimatedAcquisition: true, estimationMode: "general", donorStandardPriceAtAcquisition: "300,000,000" };

const mount = (a: AssetForm) => render(<NonPurchaseSplitInputsBlock asset={a} onChange={() => {}} transferDate="2025-06-30" />);

describe("이월과세 소유자 분리 — 건물 기준시가 계산기 기준일 · 칸", () => {
  it("D1 건물 · 증여자 실가 — 계산기 취득 기준일 = 증여자 취득일 2015-06-01 (빈 값이든 잔재 날짜든)", () => {
    for (const acq of ["", "2019-01-01"]) {
      mount(asset({ assetKind: "building", acquisitionDate: acq }));
      expect(calls.map((c) => c.prefill?.acquisitionDate)).toEqual(["2015-06-01"]);
      cleanup();
      all.length = 0;
    }
  });

  it("D2 주택(비례 안분) · 실가·환산 — 같은 기준일", () => {
    for (const carry of [{}, ESTIMATED]) {
      mount(asset({ assetKind: "housing", acquisitionDate: "2019-01-01" }, carry));
      expect(calls.map((c) => c.prefill?.acquisitionDate)).toEqual(["2015-06-01"]);
      cleanup();
      all.length = 0;
    }
  });

  it("D3 건물 · 증여자 환산 — 건물분·합계 칸 없음 · 토지 ㎡당 칸과 안내는 있다", () => {
    mount(asset({ assetKind: "building" }, ESTIMATED));
    expect(screen.queryByTestId("bundled-building-std-acq")).toBeNull();
    expect(screen.queryByTestId("np-std-total-acq-value")).toBeNull();
    expect(screen.queryByTestId("np-land-std-acq-persqm")).not.toBeNull();
    expect(screen.queryByTestId("owner-split-donor-total-note-building")).not.toBeNull();
    expect(calls.length).toBe(0);
  });

  it("D4 대조 — 증여(이월과세 아님) 소유자 분리 건물은 자기 취득일", () => {
    mount(asset({ assetKind: "building", acquisitionCause: "gift", acquisitionDate: "2019-01-01", carryover: undefined }));
    expect(calls.map((c) => c.prefill?.acquisitionDate)).toEqual(["2019-01-01"]);
  });

  it("D5 라벨 — 「증여자 취득 당시 건물 기준시가」 · 이월과세 블록 hint는 건물이면 토지분 + 건물분 합계", () => {
    mount(asset({ assetKind: "building" }));
    expect(screen.getByText("증여자 취득 당시 건물 기준시가")).not.toBeNull();
    cleanup();
    const a = asset({ assetKind: "building" }, ESTIMATED);
    const { container } = render(
      <CarryoverEstimationSection asset={a} carryover={a.carryover!} transferDate="2025-06-30" onCarryoverChange={() => {}} onAssetChange={() => {}} />,
    );
    expect(container.textContent).toContain("증여자 취득일 기준 토지분(㎡당 개별공시지가 × 토지 면적");
    expect(container.textContent).not.toContain("공동주택가격 또는 개별주택가격");
  });
});
