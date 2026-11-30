/**
 * Pre-Do anchor(리뷰 2026-11-30 F-20·F-37) — 건물 기준시가 결과 카드 표시 공백.
 *
 * F-20: 양도 복합구조 결과는 transferComposite·acquisitionComposite·(취득 2000 이전) acqBaseConversion만 돌아오는데
 *   결과 카드는 valuation·acquisition·transfer·compositeBreakdowns만 읽어 금액이 하나도 표시되지 않았다.
 * F-37: 상증에서 다필지만 켠 단일 건물은 compositeBreakdowns 1행으로 돌아와 「복합구조 부분 1」 표로 표시되고
 *   신축가격기준액 × 구조지수 × … 풀이 산식이 사라졌다.
 * 금액은 엔진 값 그대로(세액 영향 0) — 표시만 본다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { BuildingStdPriceResultCard } from "@/components/calc/building-std-price/BuildingStdPriceResultCard";
import {
  initialBuildingStdPriceForm,
  emptyCompositePart,
  toEngineInput,
  type BuildingStdPriceFormState,
  type CompositePartForm,
} from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm } from "@/lib/calc/building-std-price-validate";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";

afterEach(cleanup);

const form = (o: Partial<BuildingStdPriceFormState>): BuildingStdPriceFormState => ({
  ...initialBuildingStdPriceForm,
  ...o,
});
const cp = (o: Partial<CompositePartForm>): CompositePartForm => ({
  ...emptyCompositePart(),
  adjustmentMode: "manual",
  ...o,
});

/** __tests__/calc/building-std-price-form.test.ts 「양도 복합 폼 — 계산서 작성례(1)(2)」와 같은 입력 */
function transferComposite(acquisitionYear: string, acqUsage: [string, string]) {
  const f = form({
    taxType: "transfer",
    builtYear: "2000",
    transferYear: "2023",
    acquisitionYear,
    acqLandPrice: "2,240,000",
    transLandPrice: "2,500,000",
    compositeMode: true,
    sharedFacilityArea: "90",
    compositeParts: [
      cp({ label: "지상1", structureKey: "rc", usageNo: "41", acqUsageNo: acqUsage[0], floorArea: "100" }),
      cp({ label: "지상2", structureKey: "rc", usageNo: "2", acqUsageNo: acqUsage[1], floorArea: "100" }),
      cp({ label: "지상3", structureKey: "rc", usageNo: "2", acqUsageNo: acqUsage[1], floorArea: "100" }),
    ],
  });
  expect(validateBuildingStdPriceForm(f)).toBeNull();
  return calcBuildingStandardPrice(toEngineInput(f));
}

describe("F-20 — 양도 복합구조 결과 표시", () => {
  it("취득 2000(산정기준율 환산): 양도·취득(2001) 부분별 합계와 환산 후 취득당시 금액이 보인다", () => {
    const r = transferComposite("2000", ["27", "1"]);
    expect(r.transferComposite?.total).toBe(217_230_000);
    render(<BuildingStdPriceResultCard result={r} floorArea={300} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("217,230,000");
    expect(text).toContain("154,960,000");
    expect(text).toContain("157,439,360");
    expect(screen.getByText(/양도당시 부분별 기준시가/)).toBeTruthy();
    expect(screen.getByText("취득당시 건물 기준시가 (산정기준율 환산)")).toBeTruthy();
  });

  it("취득 2015: 양도·취득 부분별 합계가 보인다", () => {
    const r = transferComposite("2015", ["41", "2"]);
    render(<BuildingStdPriceResultCard result={r} floorArea={300} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain((r.transferComposite!.total).toLocaleString("ko-KR"));
    expect(text).toContain((r.acquisitionComposite!.total).toLocaleString("ko-KR"));
    expect(screen.getByText(/취득당시 부분별 기준시가/)).toBeTruthy();
  });
});

describe("F-37 — 다필지만 켠 단일 건물", () => {
  it("복합구조 표 대신 풀이 산식 카드로 표시하고 가중평균 공시지가를 함께 보인다", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 115.16,
      builtYear: 1991,
      valuationYear: 2023,
      valuation: { structureKey: "cement_brick", usageNo: 2, landPricePerM2: 2_430_000 },
      landParcels: [
        { areaM2: 100, pricePerM2: 2_000_000 },
        { areaM2: 200, pricePerM2: 3_000_000 },
      ],
    });
    expect(r.valuation).toBeUndefined();
    expect(r.compositeBreakdowns).toHaveLength(1);
    render(<BuildingStdPriceResultCard result={r} floorArea={115.16} />);
    expect(screen.queryByText("복합구조 부분별 기준시가")).toBeNull();
    expect(screen.queryByText("부분 1")).toBeNull();
    expect(screen.getByText(/신축가격기준액/)).toBeTruthy();
    expect(screen.getByText(/면적가중평균/)).toBeTruthy();
    expect(document.body.textContent).toContain(r.compositeTotal!.toLocaleString("ko-KR"));
  });

  // 독립 리뷰 보정: 복합구조 토글 ON + 부분 1개 + 다필지도 결과 모양이 같다(valuation 없음·가중평균·1행).
  //   다필지 fallback(resolveCompositeParts)은 label을 비우고 부속시설을 싣지 않으므로(toEngineInput 비복합 분기),
  //   부분 명칭이나 부속시설 안분이 있으면 사용자가 켠 복합 입력이다 → 복합 표를 유지한다.
  const compositeOnePart = (label: string | undefined, sharedFacilityArea?: number) =>
    calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 115.16,
      builtYear: 1991,
      valuationYear: 2023,
      landParcels: [
        { areaM2: 100, pricePerM2: 2_000_000 },
        { areaM2: 200, pricePerM2: 3_000_000 },
      ],
      compositeParts: [{ label, structureKey: "cement_brick", usageNo: 2, floorArea: 115.16 }],
      ...(sharedFacilityArea !== undefined && { sharedFacilityArea }),
    });

  it("복합 ON + 부분 1개에 부분 명칭이 있으면 복합구조 표를 유지한다", () => {
    const r = compositeOnePart("지상1");
    expect(r.compositeBreakdowns).toHaveLength(1);
    render(<BuildingStdPriceResultCard result={r} floorArea={115.16} />);
    expect(screen.getByText("복합구조 부분별 기준시가")).toBeTruthy();
    expect(screen.getByText("지상1")).toBeTruthy();
  });

  it("복합 ON + 부분 1개에 부속시설 안분이 있으면(공용 조정률 미지정 → 1행) 복합구조 표를 유지한다", () => {
    const r = compositeOnePart(undefined, 20);
    expect(r.compositeBreakdowns).toHaveLength(1);
    expect(r.ancillaryApportionment).toBeDefined();
    render(<BuildingStdPriceResultCard result={r} floorArea={115.16} />);
    expect(screen.getByText("복합구조 부분별 기준시가")).toBeTruthy();
  });
});
