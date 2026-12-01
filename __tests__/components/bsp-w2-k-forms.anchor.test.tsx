/**
 * 묶음 K — UI 층 anchor (리뷰 2026-11-30 F-29 · F-30 · F-35 · F-39).
 * 로직 층은 `__tests__/calc/bsp-w2-k-forms.anchor.test.ts`.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { BuildingStdPriceForm } from "@/components/calc/building-std-price/BuildingStdPriceForm";
import { NtsBuildingStdPriceReport } from "@/components/calc/building-std-price/nts-report/NtsBuildingStdPriceReport";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import { acquisitionEventDateVisible, initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";

afterEach(cleanup);

const SEC1648 = "동일조정기간 환산 적용 (§164⑧)";

function renderTransfer(over: Partial<BuildingStdPriceFormState>) {
  render(
    <BuildingStdPriceForm
      lockedTaxType="transfer"
      initialForm={{
        builtYear: "1995",
        floorArea: "100",
        acqStructureKey: "rc",
        acqUsageNo: "1",
        acqLandPrice: "1000000",
        ...over,
      }}
      onResult={() => {}}
    />,
  );
}

describe("F-29 연도교차 §164⑧ 토글은 취득 ≥2001 에서만 열린다", () => {
  it("★ 취득 2000 · 양도 2001 — 토글이 없다", () => {
    renderTransfer({ acquisitionYear: "2000", transferYear: "2001" });
    expect(screen.queryByRole("switch", { name: SEC1648 })).toBeNull();
  });
  it("취득 2001 · 양도 2002 — 토글이 있다(종전 동작)", () => {
    renderTransfer({ acquisitionYear: "2001", transferYear: "2002" });
    expect(screen.getByRole("switch", { name: SEC1648 })).toBeTruthy();
  });
});

describe("F-35 상증 다필지 ON 후 양도로 바꿔도 토지 면적 칸이 남는다", () => {
  it("★ 세목 라디오 전환", () => {
    render(
      <BuildingStdPriceForm
        initialForm={{ taxType: "inheritance_gift", landParcelMode: true, builtYear: "2010", floorArea: "100" }}
        onResult={() => {}}
      />,
    );
    // 상증 + 다필지 — 단일 토지 면적 칸 없음(필지 행이 대신)
    expect(screen.queryByText("토지 면적")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /^양도/ }));
    expect(screen.getByText("토지 면적")).toBeTruthy();
  });
});

describe("F-30 취득일 칸 가시성 leaf 와 UI 가 같다", () => {
  const grid: Partial<BuildingStdPriceFormState>[] = [
    {},
    { singleTimePoint: "transfer" },
    { singleTimePoint: "acquisition" },
    { singleTimePoint: "transfer", isMechanicalParking: true },
    { singleTimePoint: "transfer", compositeMode: true },
    { singleTimePoint: "transfer", apartmentConversionMode: true },
  ];
  it.each(grid.map((g, i) => [i, g] as const))("격자 %i", (_i, g) => {
    const f = { ...initialBuildingStdPriceForm, taxType: "transfer" as const, builtYear: "1995", ...g } as BuildingStdPriceFormState;
    renderTransfer({ ...g, acquisitionYear: "2010", transferYear: "2020" });
    const shown = screen.queryAllByText("취득일").length > 0;
    expect(shown).toBe(acquisitionEventDateVisible(f));
    cleanup();
  });
});

describe("F-39 양도 복합 계산서 — Ⅴ 가 시점(instance)마다 나온다", () => {
  it("★ 두 instance 각각 Ⅴ 행 지수가 자기 시점의 Ⅲ 지수와 같다", () => {
    const r = calcBuildingStandardPrice({
      taxType: "transfer",
      floorArea: 0,
      builtYear: 2000,
      acquisitionYear: 2005,
      transferYear: 2024,
      acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: 1_000_000 },
      transfer: { structureKey: "rc", usageNo: 1, landPricePerM2: 1_000_000 },
      compositeParts: [{ label: "1층", structureKey: "rc", usageNo: 41, acqUsageNo: 27, floorArea: 100 }],
      ancillaryFacilities: [{ kind: "parking", areaM2: 40 }],
    } as never);
    const model = buildNtsReportModel(
      {
        taxType: "transfer",
        builtYear: 2000,
        landAreaM2: 100,
        transfer: { dateLabel: "2024년", landPricePerM2: 1_000_000, year: 2024 },
        acquisition: { dateLabel: "2005년", landPricePerM2: 1_000_000, year: 2005 },
      },
      r,
    );
    expect(model.instances.length).toBe(2);
    render(<NtsBuildingStdPriceReport model={model} />);
    const rows = screen.getAllByTestId("nts-bsp-5-row0");
    expect(rows.length).toBe(2);
    const idx = (el: HTMLElement) => el.querySelectorAll("td")[1].textContent;
    expect(idx(rows[0])).toBe((model.instances[0].apportionment!.rows[0].usageIndex / 100).toFixed(2));
    expect(idx(rows[1])).toBe((model.instances[1].apportionment!.rows[0].usageIndex / 100).toFixed(2));
    expect(idx(rows[0])).not.toBe(idx(rows[1]));
  });
});
