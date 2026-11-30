/**
 * Pre-Do anchor(리뷰 2026-11-30 F-36) — 공동주택 고시 전 취득 환산 결과는 인쇄하면 빈 페이지가 나온다.
 *
 * 독립 페이지는 결과 섹션을 `print:hidden`으로 두고 인쇄를 국세청 계산서에 맡긴다. 그런데 환산 결과는
 * 계산서 instance가 0건이라 `NtsBuildingStdPriceReport`가 null을 그린다 → 인쇄물에 아무것도 없다.
 * 처방: 계산서 instance가 없으면 결과 섹션을 인쇄에 남긴다(인쇄 버튼만 숨김).
 * 폼·계산서·홈 버튼(app router 필요)은 mock으로 바꾼다(계산 경로·서식 렌더는 이 anchor의 관심 밖 — 계산서 mock은 실물과 같이 0건이면 null).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import type { BuildingStandardPriceResult } from "@/lib/tax-engine/building-standard-price";
import type { NtsReportModel } from "@/lib/calc/nts-report-adapter";

const state: { result: BuildingStandardPriceResult | null; report: NtsReportModel | null } = {
  result: null,
  report: null,
};

vi.mock("@/components/calc/building-std-price/BuildingStdPriceForm", () => ({
  BuildingStdPriceForm: ({
    onResult,
  }: {
    onResult: (r: BuildingStandardPriceResult | null, fa: number, err: string | null, rep: NtsReportModel | null) => void;
  }) => (
    <button type="button" onClick={() => onResult(state.result, 100, null, state.report)}>
      mock-calc
    </button>
  ),
}));

vi.mock("@/components/calc/building-std-price/nts-report/NtsBuildingStdPriceReport", () => ({
  NtsBuildingStdPriceReport: ({ model }: { model: NtsReportModel }) =>
    model.instances.length === 0 ? null : <div data-testid="mock-report" />,
}));

vi.mock("@/components/calc/shared/HomeButton", () => ({ HomeButton: () => null }));

import BuildingStandardPricePage from "@/app/tools/building-standard-price/page";

afterEach(cleanup);

const conversionResult: BuildingStandardPriceResult = {
  apartmentConversion: {
    convertedAcquisitionPrice: 128_660_408,
    base2001BuildingPrice: 50_000_000,
    firstNoticeLandValue: 100_000_000,
    firstNoticeBuildingValue: 40_000_000,
    acqLandValue: 90_000_000,
    acqBuildingValue: 35_000_000,
    firstNoticeAcqBaseRate: 0.8,
    acquisitionAcqBaseRate: 0.7,
  },
  warnings: [],
  legalBasis: "근거",
};

describe("F-36 — 계산서 instance 0건이면 결과 섹션을 인쇄에 남긴다", () => {
  it("환산 결과(instances 0) → 결과 섹션 print:hidden 아님, 인쇄 버튼 줄은 print:hidden", () => {
    state.result = conversionResult;
    state.report = { instances: [] };
    render(<BuildingStandardPricePage />);
    fireEvent.click(screen.getByText("mock-calc"));
    const section = screen.getByTestId("bsp-result");
    expect(section.className).not.toMatch(/(^|\s)print:hidden(\s|$)/);
    expect(screen.getByTestId("bsp-print").parentElement!.className).toMatch(/(^|\s)print:hidden(\s|$)/);
    expect(section.textContent).toContain("128,660,408");
  });

  it("계산서가 있으면 종전대로 결과 섹션은 인쇄에서 빠진다", () => {
    state.result = conversionResult;
    state.report = { instances: [{} as NtsReportModel["instances"][number]] };
    render(<BuildingStandardPricePage />);
    fireEvent.click(screen.getByText("mock-calc"));
    expect(screen.getByTestId("bsp-result").className).toMatch(/(^|\s)print:hidden(\s|$)/);
  });
});
