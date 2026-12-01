/**
 * F-17 렌더 anchor — 다필지 계산서 Ⅱ(③④⑤·평균지가)·Ⅵ(총합계)가 화면·서버 PDF 에서 같은 어댑터 출력을 쓴다.
 * 어댑터 값 자체는 `__tests__/calc/nts-report-multiparcel.anchor.test.ts` 가 고정한다.
 * 단일 필지 모드의 Ⅱ 렌더는 종전 그대로(③④ 한 칸 한 값 · 행 testid 없음).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import {
  initialBuildingStdPriceForm,
  buildNtsReportContext,
  toEngineInput,
  type BuildingStdPriceFormState,
} from "@/lib/calc/building-std-price-form";
import { ReportSection2Overview } from "@/components/calc/building-std-price/nts-report/ReportSection2Overview";
import { ReportSection6Total } from "@/components/calc/building-std-price/nts-report/ReportSection6Total";
import { BuildingStdReportPdfPages } from "@/lib/pdf/BuildingStdReportPdfPages";
import type { ReactNode } from "react";

afterEach(cleanup);

function formOf(over: Partial<BuildingStdPriceFormState>): BuildingStdPriceFormState {
  return {
    ...initialBuildingStdPriceForm,
    taxType: "inheritance_gift",
    builtYear: "2010",
    floorArea: "200",
    valuationYear: "2024",
    valStructureKey: "rc",
    valUsageNo: "1",
    ...over,
  };
}

function modelOf(f: BuildingStdPriceFormState) {
  return buildNtsReportModel(buildNtsReportContext(f), calcBuildingStandardPrice(toEngineInput(f)));
}

const MULTI = formOf({
  landParcelMode: true,
  landParcels: [
    { areaM2: "100", pricePerM2: "1,000,000" },
    { areaM2: "200", pricePerM2: "3,000,000" },
  ],
  // 화면에서 숨은 stale 값 — 계산서에 나오면 안 된다
  landAreaM2: "300",
  valLandPrice: "800,000",
});

/** react-pdf 요소 트리의 문자열 노드를 모은다 */
function collectText(node: ReactNode, out: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((n) => collectText(n, out));
    return out;
  }
  const el = node as { type?: unknown; props?: { children?: ReactNode } };
  if (typeof el.type === "function") {
    return collectText((el.type as (p: unknown) => ReactNode)(el.props), out);
  }
  return collectText(el.props?.children, out);
}

describe("F-17 화면 Ⅱ·Ⅵ — 다필지", () => {
  it("③④ 는 필지마다 한 줄, ⑤·평균지가·총합계는 전 필지 합 기준", () => {
    const inst = modelOf(MULTI).instances[0];
    render(<ReportSection2Overview inst={inst} />);
    expect(screen.getByTestId("nts-bsp-2-no3-0").textContent).toBe("100㎡");
    expect(screen.getByTestId("nts-bsp-2-no3-1").textContent).toBe("200㎡");
    expect(screen.getByTestId("nts-bsp-2-no4-0").textContent).toBe("1,000,000");
    expect(screen.getByTestId("nts-bsp-2-no4-1").textContent).toBe("3,000,000");
    expect(screen.getByTestId("nts-bsp-2-no5").textContent).toBe("700,000,000");
    expect(screen.getByText("2,333,333")).toBeTruthy();
    // 숨은 stale 값(800,000 · 300㎡ · 240,000,000)은 어디에도 없다
    expect(screen.queryByText("800,000")).toBeNull();
    expect(screen.queryByText("240,000,000")).toBeNull();
    cleanup();

    render(<ReportSection6Total inst={inst} />);
    expect(screen.getByTestId("nts-bsp-6-total").textContent).toBe(
      (inst.buildingTotal + 700_000_000).toLocaleString("ko-KR"),
    );
  });

  it("4필지 — 4줄 모두 표기(자르지 않음)", () => {
    const f = formOf({
      landParcelMode: true,
      landParcels: [
        { areaM2: "100", pricePerM2: "1,000,000" },
        { areaM2: "200", pricePerM2: "3,000,000" },
        { areaM2: "50", pricePerM2: "2,000,000" },
        { areaM2: "10.5", pricePerM2: "4,000,000" },
      ],
    });
    const inst = modelOf(f).instances[0];
    render(<ReportSection2Overview inst={inst} />);
    expect(screen.getByTestId("nts-bsp-2-no3-3").textContent).toBe("10.5㎡");
    expect(screen.getByTestId("nts-bsp-2-no5").textContent).toBe(inst.landValue.toLocaleString("ko-KR"));
  });

  it("단일 필지 — 종전 렌더(한 칸 한 값, 행 testid 없음)", () => {
    const f = formOf({ landAreaM2: "300", valLandPrice: "2,500,000" });
    const inst = modelOf(f).instances[0];
    render(<ReportSection2Overview inst={inst} />);
    expect(screen.getByText("300㎡")).toBeTruthy();
    expect(screen.getAllByText("2,500,000")).toHaveLength(2); // ④ · 평균지가(단일이면 같은 값)
    expect(screen.queryByTestId("nts-bsp-2-no3-0")).toBeNull();
    expect(screen.getByTestId("nts-bsp-2-no5").textContent).toBe("750,000,000");
  });
});

describe("F-17 서버 PDF — 화면과 같은 어댑터 출력", () => {
  it("다필지: ③④ 필지별 줄 · 토지가액·총합계 = 전 필지 합, 숨은 값 없음", () => {
    const model = modelOf(MULTI);
    const text = collectText(
      BuildingStdReportPdfPages({ models: [model], selectedSectionIds: ["building-std-report"] }),
    );
    const joined = text.join("|");
    expect(text).toContain("100\n200");
    expect(text).toContain("1,000,000\n3,000,000");
    expect(text).toContain("700,000,000");
    expect(text).toContain((model.instances[0].buildingTotal + 700_000_000).toLocaleString("ko-KR"));
    expect(joined).not.toContain("240,000,000");
    expect(joined).not.toContain("800,000");
  });

  it("단일 필지: 종전 출력(③ 300 · ④ 2,500,000)", () => {
    const model = modelOf(formOf({ landAreaM2: "300", valLandPrice: "2,500,000" }));
    const text = collectText(
      BuildingStdReportPdfPages({ models: [model], selectedSectionIds: ["building-std-report"] }),
    );
    expect(text).toContain("300");
    expect(text).toContain("2,500,000");
    expect(text).toContain("750,000,000");
  });
});
