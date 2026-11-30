/**
 * 묶음 C 독립 리뷰 후속 Pre-Do anchor (2026-11-30).
 *
 * ── R-1 F-40 정규화 정밀도 — `round2` 로 합계 면적을 2자리로 깎으면 소수 3자리 이상 입력
 *    (DecimalInput·validate 에 자릿수 제한 없음)에서 단독 건물의 행 ⑨(100.125)와
 *    Ⅲ 합계·Ⅱ 연면적(100.13)이 한 서식 안에서 어긋난다. 엔진은 면적을 micro-㎡(6자리)로
 *    곱한다(building-standard-price-helpers.ts `floorAreaProduct`) — float 잡음만 지우고
 *    입력 정밀도는 그 자릿수까지 유지해야 한다.
 *
 * ── R-2 F-23 후속 — 양도시점 전용 키(`-gb-transfer`) 스냅샷이 §164⑧ 이면 어댑터가 양도당시 벌을
 *    만들지 않고 키 필터가 취득당시 벌을 지워 0벌이 된다. 결과탭 섹션·PDF(building-std-pdf-data)는
 *    0벌을 생략하는데 `hasBuildingStdReport` 는 스냅샷 존재·적용성만 봐서 인쇄 목록에
 *    빈 「건물 기준시가 계산서」 섹션이 남는다. 섹션 유무 술어 = 렌더·PDF 와 같은 「벌 수 > 0」.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import {
  BuildingStdPriceReportSection,
  hasBuildingStdReport,
} from "@/components/calc/results/BuildingStdPriceReportSection";
import { useBuildingStdSnapshotStore } from "@/lib/stores/building-std-snapshot-store";
import { initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import { toEngineInput } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";

afterEach(() => {
  cleanup();
  useBuildingStdSnapshotStore.setState({ snapshots: {} });
});

function singleValuation(floorArea: number) {
  const r = calcBuildingStandardPrice({
    taxType: "inheritance_gift",
    floorArea,
    builtYear: 2000,
    valuationYear: 2023,
    valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
  });
  return buildNtsReportModel(
    {
      taxType: "inheritance_gift",
      builtYear: 2000,
      landAreaM2: 50,
      valuation: { dateLabel: "2023년", landPricePerM2: 2_500_000, year: 2023 },
    },
    r,
  ).instances[0];
}

describe("R-1 면적 합 정규화 — 입력 정밀도 유지 (행 ⑨ = Ⅲ 합계 = Ⅱ 연면적)", () => {
  it.each([100.125, 100.115, 327.555])("단독 %s㎡ — 세 칸이 입력값 그대로", (area) => {
    const inst = singleValuation(area);
    expect(inst.mainRows[0].floorArea).toBe(area);
    expect(inst.mainTotalArea).toBe(area);
    expect(inst.totalFloorArea).toBe(area);
  });

  it("복합 10.1 + 20.2 = 30.3 (F-40 가드)", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 30.3,
      builtYear: 2000,
      valuationYear: 2023,
      valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
      compositeParts: [
        { label: "지상1", structureKey: "rc", usageNo: 2, floorArea: 10.1 },
        { label: "지상2", structureKey: "rc", usageNo: 2, floorArea: 20.2 },
      ],
    });
    const inst = buildNtsReportModel(
      {
        taxType: "inheritance_gift",
        builtYear: 2000,
        landAreaM2: 50,
        valuation: { dateLabel: "2023년", landPricePerM2: 2_500_000, year: 2023 },
      },
      r,
    ).instances[0];
    expect(inst.mainTotalArea).toBe(30.3);
    expect(inst.totalFloorArea).toBe(30.3);
  });
});

/** 양도시 기준시가 모달(단일시점 transfer) 스냅샷 — 취득·양도 2015 · 보유 6개월 → §164⑧ 파생 */
function sec164_8TransferSnap(): BuildingStdPriceFormState {
  return {
    ...initialBuildingStdPriceForm,
    taxType: "transfer",
    singleTimePoint: "transfer",
    floorArea: "200",
    landAreaM2: "100",
    builtYear: "2005",
    acquisitionYear: "2015",
    transferYear: "2015",
    acqStructureKey: "rc",
    acqUsageNo: "1",
    acqLandPrice: "3,000,000",
    holdingMonths: "6",
    sameYearFormula: "prev",
    prevLandPrice: "2,500,000",
  } as BuildingStdPriceFormState;
}

describe("R-2 양도시점 전용 키 × §164⑧ — 0벌이면 섹션 유무도 false", () => {
  const KEY = "bsp-asset-x-gb-transfer";
  const inputData = { assets: [{ assetId: "asset-x" }] };

  it("전제 — 엔진은 정상 계산하고 양도값을 파생으로 낸다", () => {
    const r = calcBuildingStandardPrice(toEngineInput(sec164_8TransferSnap()));
    expect(r.transfer?.sameAdjustmentPeriodDerived).toBe(true);
  });

  it("렌더 0벌 ↔ hasBuildingStdReport false", () => {
    useBuildingStdSnapshotStore.setState({ snapshots: { [KEY]: sec164_8TransferSnap() } });
    const { container } = render(<BuildingStdPriceReportSection inputData={inputData} />);
    expect(container.querySelectorAll('[data-testid="nts-bsp-report"]').length).toBe(0);
    expect(hasBuildingStdReport(inputData)).toBe(false);
  });

  it("취득시점 키(-gb-acq)는 같은 스냅샷으로 1벌 · true (가드)", () => {
    useBuildingStdSnapshotStore.setState({
      snapshots: { "bsp-asset-x-gb-acq": { ...sec164_8TransferSnap(), singleTimePoint: undefined } },
    });
    const { container } = render(<BuildingStdPriceReportSection inputData={inputData} />);
    expect(container.querySelectorAll('[data-testid="nts-bsp-report"]').length).toBe(1);
    expect(hasBuildingStdReport(inputData)).toBe(true);
  });
});
