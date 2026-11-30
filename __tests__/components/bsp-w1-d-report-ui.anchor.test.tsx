/**
 * 건물 기준시가 리뷰 2026-11 묶음 D(스냅샷 소속·PDF) Pre-Do anchor — 화면 경로.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md (G-7 · G-8 · F-27 · F-31 · G-10)
 *
 *  · G-7  D2-4 일괄(`-d24-*`) 계산서가 결과 탭에 나오지 않았다.
 *  · G-8  일반건물 3시점 일괄의 최초공시 장(`-gb-first`)이 「상속 건물 기준시가 계산」·상속세 칸 ○로 나왔다.
 *  · F-27 증여 부담부증여 §164⑥ 취득시 계산기(`bsp-estate-{id}-c164-acq`) 계산서가 결과 탭에 나오지 않았다.
 *  · F-31 같은 카드에서 계산기 적용 시 켠 §164⑤ 준용 확인을, 금액을 직접 고쳐도 해제하지 않았다
 *         (계획서 building-std-price-modal-multipoint.plan.md §7 Q-1 — 직접 수정 시 해제, 단일 patch).
 *  · G-10 PHD 계산 보조(assist) 모드의 시점별 계산기가 2시점으로 열려 반대 시점(양도) 입력·적용 버튼이 노출됐다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import {
  BuildingStdPriceReportSection,
  hasBuildingStdReport,
} from "@/components/calc/results/BuildingStdPriceReportSection";
import { useBuildingStdSnapshotStore } from "@/lib/stores/building-std-snapshot-store";
import { phdBatchToSnapshots } from "@/lib/calc/phd-batch-snapshots";
import { initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import { BurdenedGiftCommercial164Fields } from "@/components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields";
import { ThreePointStandardPriceInput } from "@/components/calc/transfer/ThreePointStandardPriceInput";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

afterEach(() => {
  cleanup();
  useBuildingStdSnapshotStore.setState({ snapshots: {} });
});

const tp = (usageNo: number) => ({ structureKey: "rc", usageNo });
const ASSET_INPUT = { assets: [{ assetId: "asset-x" }] };
const reportTitles = () =>
  screen.getAllByTestId("nts-bsp-report").map((el) => el.textContent ?? "");
const marked = (testId: string) =>
  screen.getAllByTestId(testId).map((el) => ((el.textContent ?? "").includes("○") ? "○" : ""));

describe("G-7 · D2-4 일괄(`-d24`) 계산서가 결과 탭에 나온다", () => {
  it("취득시·최초공시일 2장 — 양도 dummy·상속 맥락 없음", () => {
    useBuildingStdSnapshotStore.setState({
      snapshots: phdBatchToSnapshots(
        {
          building: {
            builtYear: 1985,
            parts: [{ floorArea: 100, category: "housing", acquisition: tp(2), firstDisclosure: tp(2), transfer: tp(2) }],
          },
          acquisition: { year: 1999, landPricePerM2: 1_000_000 },
          firstDisclosure: { year: 2005, landPricePerM2: 1_200_000 },
        },
        "bsp-asset-x-d24",
      ),
    });
    expect(hasBuildingStdReport(ASSET_INPUT)).toBe(true);
    render(<BuildingStdPriceReportSection inputData={ASSET_INPUT} />);
    expect(screen.getAllByTestId("nts-bsp-report")).toHaveLength(2);
    const titles = reportTitles();
    expect(titles[0]).toMatch(/취득시 · 주택분 \(1999년\)/);
    expect(titles[1]).toMatch(/최초공시일 · 주택분 \(2005년\)/);
    expect(marked("nts-bsp-1-inh")).toEqual(["", ""]);
    expect(marked("nts-bsp-1-transfer")).toEqual(["", ""]);
    expect(marked("nts-bsp-1-acq2000")).toEqual(["○", ""]);
    expect(marked("nts-bsp-1-acq2001")).toEqual(["", "○"]);
  });
});

describe("G-8 · 일반건물 3시점 일괄의 최초공시 장(`-gb-first`)", () => {
  it("상속 제목·상속세 ○ 없이 취득→최초공시→양도 순서로 나온다", () => {
    useBuildingStdSnapshotStore.setState({
      snapshots: phdBatchToSnapshots(
        {
          building: {
            builtYear: 2003,
            parts: [
              { floorArea: 100, category: "housing", acquisition: tp(1), firstDisclosure: tp(1), transfer: tp(1) },
            ],
          },
          acquisition: { year: 2004, landPricePerM2: 1_000_000 },
          firstDisclosure: { year: 2005, landPricePerM2: 1_200_000 },
          transfer: { year: 2025, landPricePerM2: 3_000_000 },
        },
        "bsp-asset-x-gb",
      ),
    });
    render(<BuildingStdPriceReportSection inputData={ASSET_INPUT} />);
    expect(screen.queryByText(/상속 건물 기준시가 계산/)).toBeNull();
    expect(marked("nts-bsp-1-inh")).toEqual(["", "", ""]);
    expect(marked("nts-bsp-1-acq2001")).toEqual(["○", "○", ""]);
    expect(marked("nts-bsp-1-transfer")).toEqual(["", "", "○"]);
    const titles = reportTitles();
    expect(titles[0]).toMatch(/취득시 \(2004년\)/);
    expect(titles[1]).toMatch(/최초공시일 \(2005년\)/);
    expect(titles[2]).toMatch(/양도시 \(2025년\)/);
    // 세 장 모두 같은 건물 구분 라벨(일반건물)로 묶인다
    titles.forEach((t) => expect(t).toMatch(/일반건물/));
  });
});

describe("F-27 · 증여 부담부증여 §164⑥ 취득시 계산서(`-c164-acq`)", () => {
  it("결과 탭에 취득당시(2000 이전) 1장이 나온다", () => {
    useBuildingStdSnapshotStore.setState({
      snapshots: {
        "bsp-estate-e1-c164-acq": {
          ...initialBuildingStdPriceForm,
          taxType: "transfer",
          singleTimePoint: "acquisition",
          builtYear: "1980",
          floorArea: "100",
          landAreaM2: "50",
          acquisitionYear: "1985",
          transferYear: "2024",
          acqStructureKey: "rc",
          acqUsageNo: "1",
          acqLandPrice: "1000000",
        },
      },
    });
    const inputData = { estateItems: [{ id: "e1" }] };
    expect(hasBuildingStdReport(inputData)).toBe(true);
    render(<BuildingStdPriceReportSection inputData={inputData} />);
    expect(screen.getAllByTestId("nts-bsp-report")).toHaveLength(1);
    expect(marked("nts-bsp-1-acq2000")).toEqual(["○"]);
  });
});

describe("F-31 · §164⑤ 준용 확인 — 금액 직접 수정 시 해제", () => {
  const bgt: BurdenedGiftTransferTaxInput = {
    acquisitionCause: "inheritance",
    acquisitionDate: "1980-03-01",
    isHousing: false,
    c164BuildingStdPriceAtAcq: "12000000",
    c164AcqBuildingStdBy164_5: true,
  } as unknown as BurdenedGiftTransferTaxInput;
  const item = {
    id: "e1",
    category: "real_estate_building",
    burdenedGiftTransferTax: bgt,
  } as unknown as EstateItem;

  it("확인이 켜진 상태에서 취득시 건물 기준시가를 고치면 같은 patch로 확인을 해제한다", () => {
    const set = vi.fn();
    render(<BurdenedGiftCommercial164Fields item={item} bgt={bgt} set={set} transferDate="2024-05-01" />);
    fireEvent.change(screen.getByTestId("bg-c164-bld-acq"), { target: { value: "13000000" } });
    const patch = set.mock.calls.at(-1)?.[0] as Partial<BurdenedGiftTransferTaxInput>;
    expect(patch.c164BuildingStdPriceAtAcq).toBeTruthy();
    expect("c164AcqBuildingStdBy164_5" in patch).toBe(true);
    expect(patch.c164AcqBuildingStdBy164_5).toBeUndefined();
  });

  it("확인이 꺼져 있으면 금액만 보낸다(종전 동작)", () => {
    const set = vi.fn();
    const off = { ...bgt, c164AcqBuildingStdBy164_5: undefined };
    render(<BurdenedGiftCommercial164Fields item={{ ...item, burdenedGiftTransferTax: off } as EstateItem} bgt={off} set={set} />);
    fireEvent.change(screen.getByTestId("bg-c164-bld-acq"), { target: { value: "13000000" } });
    const patch = set.mock.calls.at(-1)?.[0] as Partial<BurdenedGiftTransferTaxInput>;
    expect(Object.keys(patch)).toEqual(["c164BuildingStdPriceAtAcq"]);
  });
});

describe("G-10 · PHD assist 모드 시점별 계산기는 그 시점 하나로 열린다", () => {
  const noop = () => {};
  const renderAssist = () =>
    render(
      <ThreePointStandardPriceInput
        acquisitionDate="1999-03-01"
        landPriceYearAtAcq=""
        landPriceYearAtAcqIsManual={false}
        onLandPriceYearAtAcqChange={noop}
        landPricePerSqmAtAcq=""
        onLandPricePerSqmAtAcqChange={noop}
        buildingStdPriceAtAcq=""
        onBuildingStdPriceAtAcqChange={noop}
        firstDisclosureDate="2005-04-30"
        landPriceYearAtFirst=""
        landPriceYearAtFirstIsManual={false}
        onLandPriceYearAtFirstChange={noop}
        landPricePerSqmAtFirst=""
        onLandPricePerSqmAtFirstChange={noop}
        buildingStdPriceAtFirst=""
        onBuildingStdPriceAtFirstChange={noop}
        transferDate="2025-05-01"
        landPriceYearAtTransfer=""
        landPriceYearAtTransferIsManual={false}
        onLandPriceYearAtTransferChange={noop}
        landPricePerSqmAtTransfer=""
        onLandPricePerSqmAtTransferChange={noop}
        buildingStdPriceAtTransfer=""
        onBuildingStdPriceAtTransferChange={noop}
        stdPriceSnapshotPrefix="bsp-asset-x-phd"
        enableBatchCalc={false}
        hideTransferColumn
      />,
    );

  it.each([
    [0, "취득시 블록"],
    [1, "최초공시 블록"],
  ])("%s %s — 양도당시 입력이 없다", async (idx) => {
    renderAssist();
    const buttons = screen.getAllByRole("button", { name: "건물 기준시가 계산" });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[idx]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("취득당시 구조")).toBeTruthy();
    expect(within(dialog).queryByText("양도당시 구조")).toBeNull();
  });
});
