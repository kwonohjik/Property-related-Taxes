/**
 * 묶음 C — 계산서 Ⅱ 기본현황 화면 렌더(F-40 · F-41).
 *
 * F-41: 구조가 다른 복합(철근콘크리트조 + 연와조)에서 Ⅱ 의 구조·구조지수①·내용연수·잔가율⑦ 이
 *   첫 부분 하나만 나오던 결함. 「기준시가 서식.pdf」 작성요령(p.83) Ⅱ-3·Ⅱ-7 「각각을 기재」.
 * F-40: 건물 연면적이 float 합(30.299999999999997㎡)으로 찍히던 결함.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import { ReportSection2Overview } from "@/components/calc/building-std-price/nts-report/ReportSection2Overview";

afterEach(cleanup);

function instanceOf(parts: { structureKey: string; floorArea: number }[]) {
  const floorArea = parts.reduce((s, p) => s + p.floorArea, 0);
  const r = calcBuildingStandardPrice({
    taxType: "inheritance_gift",
    floorArea,
    builtYear: 2000,
    valuationYear: 2023,
    valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
    compositeParts: parts.map((p, i) => ({ label: `지상${i + 1}`, usageNo: 2, ...p })),
  });
  return buildNtsReportModel(
    {
      taxType: "inheritance_gift",
      builtYear: 2000,
      landAreaM2: 100,
      valuation: { dateLabel: "2023년", landPricePerM2: 2_500_000, year: 2023 },
    },
    r,
  ).instances[0];
}

describe("계산서 Ⅱ 기본현황 — 구조별 각각 기재 (F-41)", () => {
  it("철근콘크리트조 + 연와조 → 구조·내용연수 칸에 둘 다", () => {
    render(
      <ReportSection2Overview
        inst={instanceOf([
          { structureKey: "rc", floorArea: 100 },
          { structureKey: "brick", floorArea: 100 },
        ])}
      />,
    );
    expect(screen.getByText(/철근콘크리트조 · 연와조/)).toBeTruthy();
    expect(screen.getByText("50년 (I그룹) · 40년 (II그룹)")).toBeTruthy();
  });

  it("단일 구조 → 종전과 같은 한 값", () => {
    render(
      <ReportSection2Overview
        inst={instanceOf([
          { structureKey: "rc", floorArea: 100 },
          { structureKey: "rc", floorArea: 100 },
        ])}
      />,
    );
    expect(screen.getByText("50년 (I그룹)")).toBeTruthy();
  });
});

describe("계산서 Ⅱ 건물 연면적 — float 잡음 없음 (F-40)", () => {
  it("10.1㎡ + 20.2㎡ → 30.3㎡", () => {
    const { container } = render(
      <ReportSection2Overview
        inst={instanceOf([
          { structureKey: "rc", floorArea: 10.1 },
          { structureKey: "rc", floorArea: 20.2 },
        ])}
      />,
    );
    expect(container.textContent).toContain("30.3㎡");
    expect(container.textContent).not.toContain("30.299999");
  });
});
