/**
 * F-17 Pre-Do anchor — 다필지 모드(상속·증여) 계산서 Ⅱ 토지 칸(③④⑤·평균지가)·Ⅵ 총합계.
 *
 * 결함: `buildNtsReportContext` 가 `landParcels` 를 싣지 않아 어댑터 `buildLandFields` 가
 *   **화면에서 숨은 단일 필드**(`f.landAreaM2`·`f.valLandPrice`)로 ⑤·평균지가·총합계를 만든다.
 *   세액 경로(`computeValuationLandTotal` = Σ multiplyByArea)는 정상이라 표시·인쇄·서버 PDF 한정 결함.
 *
 * 규칙(계획서 building-std-price-nts-report.plan.md:143·165-168·244 · 설계서 ui.design.md:68·83):
 *   ③④ = `landParcels` 가 단일 원천 · ⑤ = Σ floor(③×④) · 평균지가 = ⑤ ÷ Σ③ · 총합계 = ⑪ + Σ⑤.
 *   양도 모드 다필지는 범위 밖(:150) · 단일 필지 모드는 종전 출력 그대로.
 *
 * 입력 경로는 화면과 같다: form → validate → toEngineInput → 엔진 → buildNtsReportContext → buildNtsReportModel.
 *
 * ⚠️ §1~§3 은 **수정 전에 실패한다** — 의도된 Pre-Do anchor다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import {
  initialBuildingStdPriceForm,
  buildNtsReportContext,
  toEngineInput,
  type BuildingStdPriceFormState,
} from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm, computeValuationLandTotal } from "@/lib/calc/building-std-price-validate";

const PARCELS = [
  { areaM2: "100", pricePerM2: "1,000,000" },
  { areaM2: "200", pricePerM2: "3,000,000" },
];

function multiForm(over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
  return {
    ...initialBuildingStdPriceForm,
    taxType: "inheritance_gift",
    builtYear: "2010",
    floorArea: "200",
    valuationYear: "2024",
    valStructureKey: "rc",
    valUsageNo: "1",
    landParcelMode: true,
    landParcels: PARCELS,
    ...over,
  };
}

/** 화면 경로 그대로 — validate 통과를 먼저 확인하고 계산서 1벌을 돌려준다 */
function reportOf(f: BuildingStdPriceFormState) {
  expect(validateBuildingStdPriceForm(f)).toBeNull();
  const result = calcBuildingStandardPrice(toEngineInput(f));
  const model = buildNtsReportModel(buildNtsReportContext(f), result);
  return { inst: model.instances[0], result };
}

const SUM5 = multiplyByArea(1_000_000, 100) + multiplyByArea(3_000_000, 200); // 700,000,000

describe("F-17 §1 — 숨은 단일 필드 값은 다필지 계산서에 쓰이지 않는다 (수정 전 실패)", () => {
  it.each([
    ["단일 칸 모두 빈칸", { landAreaM2: "", valLandPrice: "" }],
    ["숨은 면적 300 · 공시지가 빈칸", { landAreaM2: "300", valLandPrice: "" }],
    ["숨은 stale 면적 300 · 공시지가 800,000", { landAreaM2: "300", valLandPrice: "800,000" }],
    ["숨은 면적 빈칸 · stale 공시지가 3,000,000", { landAreaM2: "", valLandPrice: "3,000,000" }],
  ])("%s → ⑤ = Σ 필지 = 700,000,000, ③ = 300㎡", (_label, hidden) => {
    const { inst, result } = reportOf(multiForm(hidden));
    expect(SUM5).toBe(700_000_000);
    expect(inst.landValue).toBe(SUM5);
    expect(inst.landAreaM2).toBe(300);
    // 총합계 = ⑪ + Σ⑤ (Ⅵ 화면·PDF 가 쓰는 식)
    // 다필지는 엔진이 복합 경로로 계산한다(compositeTotal = ⑪)
    expect(inst.buildingTotal).toBe(result.compositeTotal);
    expect(inst.buildingTotal + inst.landValue).toBe(result.compositeTotal! + SUM5);
  });
});

describe("F-17 §2 — 행별 ③④와 평균지가 (수정 전 실패)", () => {
  it("③④ 는 필지 행별, 평균지가 = ⑤ ÷ Σ③ = floor(2,333,333.33) = 2,333,333", () => {
    const { inst } = reportOf(multiForm({ landAreaM2: "300", valLandPrice: "800,000" }));
    expect(inst.landParcels).toEqual([
      { areaM2: 100, pricePerM2: 1_000_000, landValue: 100_000_000 },
      { areaM2: 200, pricePerM2: 3_000_000, landValue: 600_000_000 },
    ]);
    expect(inst.avgLandPrice).toBe(2_333_333);
  });

  it("엔진 weightedLandPricePerM2(2,333,333.33…)와 계산서 평균지가는 표시 반올림만 다르다(floor)", () => {
    const { inst, result } = reportOf(multiForm());
    expect(result.weightedLandPricePerM2).toBeCloseTo(2_333_333.333, 2);
    expect(inst.avgLandPrice).toBe(Math.floor(result.weightedLandPricePerM2!));
  });

  it("세액 경로(computeValuationLandTotal)와 계산서 ⑤ 가 같은 값", () => {
    const f = multiForm({ landAreaM2: "300", valLandPrice: "800,000" });
    const { inst } = reportOf(f);
    expect(inst.landValue).toBe(computeValuationLandTotal(f));
  });

  it("필지 4개 이상도 합계는 전 필지 합 — 잘라내지 않는다", () => {
    const parcels = [
      { areaM2: "100", pricePerM2: "1,000,000" },
      { areaM2: "200", pricePerM2: "3,000,000" },
      { areaM2: "50", pricePerM2: "2,000,000" },
      { areaM2: "10.5", pricePerM2: "4,000,000" },
    ];
    const f = multiForm({ landParcels: parcels });
    const { inst } = reportOf(f);
    expect(inst.landParcels).toHaveLength(4);
    expect(inst.landValue).toBe(computeValuationLandTotal(f));
    expect(inst.landAreaM2).toBe(360.5);
  });

  it("엔진과 같은 필지 필터(면적·단가 둘 다 > 0) — 미완성 행은 ③④⑤ 어디에도 없다", () => {
    const f = multiForm({
      landParcels: [...PARCELS, { areaM2: "50", pricePerM2: "" }, { areaM2: "", pricePerM2: "9,000,000" }],
    });
    // 화면 경로에서는 한쪽만 입력한 행을 ⑧이 먼저 막는다(리뷰 2026-11 F-16). 여기서는 ⑧ 을 우회한 직접 입력으로
    // 엔진·계산서가 같은 필지 필터를 쓰는지(방어 일치)만 본다.
    expect(validateBuildingStdPriceForm(f)).toContain("필지 3");
    const result = calcBuildingStandardPrice(toEngineInput(f));
    const inst = buildNtsReportModel(buildNtsReportContext(f), result).instances[0];
    expect(inst.landParcels).toHaveLength(2);
    expect(inst.landValue).toBe(SUM5);
  });
});

describe("F-17 §3 — 위치지수 ⑥ 와 평균지가가 같은 근거", () => {
  it("⑥ 114 는 엔진 가중평균(2,333,333)에서 나오고 계산서 평균지가도 그 값이다 (모순 없음)", () => {
    const { inst, result } = reportOf(multiForm({ landAreaM2: "", valLandPrice: "" }));
    expect(inst.locationIndex).toBe(114);
    expect(result.weightedLandPricePerM2).toBeDefined();
    expect(inst.avgLandPrice).toBe(Math.floor(result.weightedLandPricePerM2!));
  });
});

describe("F-17 §4 — 회귀 가드: 단일 필지·양도는 종전 출력 그대로", () => {
  it("상속·증여 단일 필지 모드 — 단일 칸이 ③④⑤ 의 원천(landParcels 없음)", () => {
    const f = multiForm({
      landParcelMode: false,
      landAreaM2: "300",
      valLandPrice: "2,500,000",
      // 단일 모드에선 필지 배열의 잔여값이 있어도 쓰지 않는다
      landParcels: PARCELS,
    });
    const { inst } = reportOf(f);
    expect(inst.landParcels).toBeUndefined();
    expect(inst.landAreaM2).toBe(300);
    expect(inst.landPricePerM2).toBe(2_500_000);
    expect(inst.landValue).toBe(750_000_000);
    expect(inst.avgLandPrice).toBe(2_500_000);
  });

  it("양도 모드 — landParcelMode 가 켜진 채 남아 있어도 다필지 표기를 만들지 않는다(범위 밖 :150)", () => {
    const f: BuildingStdPriceFormState = {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      builtYear: "2010",
      floorArea: "200",
      acquisitionYear: "2015",
      transferYear: "2024",
      acqStructureKey: "rc",
      acqUsageNo: "1",
      transStructureKey: "rc",
      transUsageNo: "1",
      acqLandPrice: "1,000,000",
      transLandPrice: "1,500,000",
      landAreaM2: "100",
      landParcelMode: true,
      landParcels: PARCELS,
    };
    const result = calcBuildingStandardPrice(toEngineInput(f));
    const model = buildNtsReportModel(buildNtsReportContext(f), result);
    expect(model.instances.length).toBeGreaterThan(0);
    for (const inst of model.instances) {
      expect(inst.landParcels).toBeUndefined();
      expect(inst.landAreaM2).toBe(100);
    }
    const transferInst = model.instances.find((i) => i.markCell === "transfer")!;
    expect(transferInst.landValue).toBe(150_000_000);
  });
});
