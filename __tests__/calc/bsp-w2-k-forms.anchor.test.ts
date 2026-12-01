/**
 * 묶음 K (리뷰 2026-11-30 · F-16 · F-28 · F-29 · F-30 · F-39 · F-44) — Pre-Do anchor.
 * 입력 경로는 화면과 같다: 폼 → ⑧ validate → ④ toEngineInput → 엔진 → 계산서 어댑터.
 *
 * 법령: 「소득세법 시행규칙」 제80조 제1항 제1호·제3항 제2호 · 「소득세법 시행령」 제164조 제5항·제8항 ·
 *   고시 「건물 기준시가 산정방법」 제6조 제6항(다필지 면적가중평균).
 */
import { describe, it, expect } from "vitest";
import {
  initialBuildingStdPriceForm,
  toEngineInput,
  buildNtsReportContext,
  type BuildingStdPriceFormState,
} from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm } from "@/lib/calc/building-std-price-validate";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { calcApartmentConversion } from "@/lib/tax-engine/building-standard-price-helpers";
import { resolveAcqBaseGroup, resolveAcqBaseRate } from "@/lib/tax-engine/data/building-standard-price";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import { isSameAdjustmentPeriodConversion } from "@/lib/tax-engine/same-adjustment-period-std-price";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";

function giftForm(over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
  return {
    ...initialBuildingStdPriceForm,
    taxType: "inheritance_gift",
    builtYear: "2020",
    floorArea: "200",
    valuationYear: "2025",
    valStructureKey: "rc",
    valUsageNo: "1",
    landParcelMode: true,
    ...over,
  };
}

describe("F-16 다필지 행 — 면적·공시지가 한쪽만 입력한 행은 ⑧이 막는다", () => {
  const ok = { areaM2: "100", pricePerM2: "1,000,000" };
  it("★ 공시지가 미입력 행 — 차단", () => {
    const err = validateBuildingStdPriceForm(giftForm({ landParcels: [ok, { areaM2: "400", pricePerM2: "" }] }));
    expect(err).toContain("필지 2");
  });
  it("★ 면적 미입력 행 — 차단", () => {
    const err = validateBuildingStdPriceForm(giftForm({ landParcels: [ok, { areaM2: "", pricePerM2: "3,000,000" }] }));
    expect(err).toContain("필지 2");
  });
  it("두 칸 모두 비운 행은 입력 없음으로 보아 통과(종전 동작 유지)", () => {
    expect(validateBuildingStdPriceForm(giftForm({ landParcels: [ok, { areaM2: "", pricePerM2: "" }] }))).toBeNull();
  });
  it("완전한 행만 있으면 통과", () => {
    expect(
      validateBuildingStdPriceForm(giftForm({ landParcels: [ok, { areaM2: "400", pricePerM2: "3,000,000" }] })),
    ).toBeNull();
  });
  it("행이 하나뿐이고 한쪽만 입력해도 차단(종전: 유효 행 0개 문구)", () => {
    expect(validateBuildingStdPriceForm(giftForm({ landParcels: [{ areaM2: "100", pricePerM2: "" }] }))).not.toBeNull();
  });
});

describe("F-28 산정기준율(소수 3자리)은 정수 분수로 곱한다 — 1원 과소 제거", () => {
  const base = {
    taxType: "transfer" as const,
    floorArea: 50,
    builtYear: 1985,
    acquisitionYear: 1998,
    transferYear: 2024,
    acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: 100_000 },
    transfer: { structureKey: "rc", usageNo: 1, landPricePerM2: 100_000 },
  };
  it("★ 단독 경로와 복합(부분 1개) 경로의 환산액이 같다 — 12,200,000 × 1.033 = 12,602,600", () => {
    const single = calcBuildingStandardPrice(base);
    const comp = calcBuildingStandardPrice({
      ...base,
      compositeParts: [{ structureKey: "rc", usageNo: 1, acqUsageNo: 1, floorArea: 50 }],
    });
    expect(single.acqBaseConversion?.convertedTotal).toBe(12_602_600);
    expect(comp.acqBaseConversion?.convertedTotal).toBe(12_602_600);
  });
  it("★ 격자 — 복합(부분 1개) 환산액이 BigInt 정확값(정수 분수)과 모든 칸에서 일치", () => {
    let mismatches = 0;
    for (let lp = 100_000; lp <= 400_000; lp += 1_000) {
      const comp = calcBuildingStandardPrice({
        ...base,
        acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: lp },
        compositeParts: [{ structureKey: "rc", usageNo: 1, acqUsageNo: 1, floorArea: 50 }],
      });
      const c = comp.acqBaseConversion!;
      const exact = Number((BigInt(c.total2001) * BigInt(Math.round(c.acqBaseRate! * 1000))) / 1000n);
      if (c.convertedTotal !== exact) mismatches++;
    }
    expect(mismatches).toBe(0);
  });
  it("★ 부분별 그룹 상이 경로 — Σ floor(부분 × 부분율)이 정수 분수 값과 일치(격자)", () => {
    let mismatches = 0;
    for (let lp = 100_000; lp <= 400_000; lp += 1_000) {
      const comp = calcBuildingStandardPrice({
        ...base,
        acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: lp },
        compositeParts: [
          { structureKey: "rc", usageNo: 1, acqUsageNo: 1, floorArea: 30 },
          { structureKey: "brick", usageNo: 1, acqUsageNo: 1, floorArea: 20 },
        ],
      });
      const g = [resolveAcqBaseGroup("rc")!, resolveAcqBaseGroup("brick")!];
      if (g[0] === g[1]) continue;
      const exact = comp.acquisitionComposite!.breakdowns.reduce((s, bd, i) => {
        const rate = resolveAcqBaseRate(g[i], 1985, 1998)!;
        return s + Number((BigInt(bd.standardPrice) * BigInt(Math.round(rate * 1000))) / 1000n);
      }, 0);
      if (comp.acqBaseConversion!.convertedTotal !== exact) mismatches++;
    }
    expect(mismatches).toBe(0);
  });
  it("★ 공동주택 환산 — 최초고시 시점 건물가액 24,400,000 × 1.033 = 25,205,200", () => {
    const r = calcApartmentConversion(1985, 1998, {
      structureKey: "rc",
      usageNo: 1,
      totalFloorArea: 100,
      landAreaM2: 30,
      firstNoticeYear: 1998,
      firstNoticeApartmentPrice: 100_000_000,
      firstNoticeLandPrice: 500_000,
      acquisitionLandPrice: 500_000,
      building2001LandPrice: 100_000,
    } as never);
    expect(r.base2001BuildingPrice).toBe(24_400_000);
    expect(r.firstNoticeBuildingValue).toBe(25_205_200);
    expect(r.acqBuildingValue).toBe(25_205_200);
  });
});

describe("F-29 취득 ≤2000 × 양도 2001 — 연도교차 §164⑧ 은 열리지 않는다", () => {
  function transferForm(over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
    return {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      floorArea: "200",
      builtYear: "1995",
      acquisitionYear: "2000",
      transferYear: "2001",
      acqStructureKey: "rc",
      acqUsageNo: "1",
      acqLandPrice: "3,000,000",
      transStructureKey: "rc",
      transUsageNo: "1",
      transLandPrice: "3,000,000",
      crossYearSameAdjust: true,
      holdingMonths: "6",
      adjustMonths: "12",
      ...over,
    };
  }
  it("★ 술어 — 취득 2000 · 양도 2001 · opt-in 은 §164⑧ 이 아니다(취득 2001 은 그대로 성립)", () => {
    expect(isSameAdjustmentPeriodConversion(2000, 2001, true)).toBe(false);
    expect(isSameAdjustmentPeriodConversion(2001, 2002, true)).toBe(true);
    expect(isSameAdjustmentPeriodConversion(2001, 2002, false)).toBe(false);
  });
  it("★ ④·엔진 — 양도값이 취득값에서 파생되지 않고 2시점 일반 산정(양도 2001 고시분)이다", () => {
    const f = transferForm();
    expect(toEngineInput(f).holdingMonths).toBeUndefined();
    const r = calcBuildingStandardPrice(toEngineInput(f));
    expect(r.transfer?.sameAdjustmentPeriodDerived).toBeFalsy();
    expect(r.transfer?.standardPrice).not.toBe(r.acquisition?.standardPrice);
  });
  it("★ 엔진 직접 호출(holdingMonths 포함)도 대체산정 이중 기준율 경로로 가지 않는다", () => {
    const f = transferForm();
    const input = { ...toEngineInput(f), holdingMonths: 6, adjustMonths: 12 };
    const r = calcBuildingStandardPrice(input);
    expect(r.warnings.some((w) => w.includes("최초고시 기준시가 × 기준율"))).toBe(false);
  });
  it("⑧ — 양도당시 칸을 요구한다(화면에 그 칸이 열려 있다)", () => {
    expect(validateBuildingStdPriceForm(transferForm({ transLandPrice: "" }))).toContain("양도당시");
  });
});

describe("F-30 양도 모드 — 일자와 연도 Select 불일치는 ⑧이 막는다", () => {
  function tf(over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
    return {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      floorArea: "100",
      builtYear: "2000",
      acquisitionYear: "2010",
      transferYear: "2025",
      acqStructureKey: "rc",
      acqUsageNo: "1",
      acqLandPrice: "1,000,000",
      transStructureKey: "rc",
      transUsageNo: "1",
      transLandPrice: "1,200,000",
      ...over,
    };
  }
  it("기준: 일자 없거나 연도와 일치하면 통과", () => {
    expect(validateBuildingStdPriceForm(tf())).toBeNull();
    expect(validateBuildingStdPriceForm(tf({ eventDate: "2025-03-05", acquisitionEventDate: "2010-01-02" }))).toBeNull();
  });
  it("★ 양도일 연도 ≠ 양도연도 — 차단", () => {
    const err = validateBuildingStdPriceForm(tf({ eventDate: "2024-03-05" }));
    expect(err).toContain("양도일");
    expect(err).toContain("2025");
  });
  it("★ 취득일 연도 ≠ 취득연도 — 차단", () => {
    const err = validateBuildingStdPriceForm(tf({ acquisitionEventDate: "2009-12-31" }));
    expect(err).toContain("취득일");
  });
  it("미완성 일자는 판정하지 않는다(입력 중)", () => {
    expect(validateBuildingStdPriceForm(tf({ eventDate: "2024-03" }))).toBeNull();
  });
  it("취득 칸이 숨는 단일시점(양도) 모드의 stale 취득일은 막지 않는다 — 화면에 없는 칸 dead-end 금지", () => {
    expect(
      validateBuildingStdPriceForm(tf({ singleTimePoint: "transfer", acquisitionEventDate: "2009-12-31" })),
    ).toBeNull();
  });
  it("양도 칸이 숨는 취득 전용 모드의 stale 양도일은 막지 않는다", () => {
    expect(
      validateBuildingStdPriceForm(tf({ singleTimePoint: "acquisition", eventDate: "2024-03-05" })),
    ).toBeNull();
  });
});

describe("F-39 양도 복합 계산서 Ⅴ — 주용도지수는 인스턴스(시점) 지수", () => {
  const input = {
    taxType: "transfer" as const,
    floorArea: 0,
    builtYear: 2000,
    acquisitionYear: 2005,
    transferYear: 2024,
    acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: 1_000_000 },
    transfer: { structureKey: "rc", usageNo: 1, landPricePerM2: 1_000_000 },
    compositeParts: [
      { label: "1층", structureKey: "rc", usageNo: 41, acqUsageNo: 27, floorArea: 100 },
      { label: "2층", structureKey: "rc", usageNo: 41, acqUsageNo: 27, floorArea: 100 },
    ],
    ancillaryFacilities: [{ kind: "parking" as const, areaM2: 40 }],
  };
  it("★ 취득당시 인스턴스의 Ⅴ 지수 = 취득당시 Ⅲ 지수, 양도당시 인스턴스는 양도당시 지수", () => {
    const r = calcBuildingStandardPrice(input as never);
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
    const [t, a] = model.instances;
    const mainIdx = (i: typeof t) => i.mainRows.map((m) => m.usageIndex);
    expect(t.apportionment).toBeDefined();
    expect(a.apportionment).toBeDefined();
    expect(a.apportionment!.rows.map((x) => x.usageIndex)).toEqual(
      a.mainRows.map((m) => (m as unknown as { usageIndex: number }).usageIndex ?? 0),
    );
    expect(mainIdx(t)).toBeDefined();
    expect(a.apportionment!.rows[0].usageIndex).not.toBe(t.apportionment!.rows[0].usageIndex);
  });
});

describe("F-44 §80③2호 인용은 상수로", () => {
  it("★ 경고·오류 문구가 legal-codes 상수 표기를 쓴다", () => {
    const f: BuildingStdPriceFormState = {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      floorArea: "200",
      builtYear: "1995",
      acquisitionYear: "2001",
      transferYear: "2001",
      acqStructureKey: "rc",
      acqUsageNo: "1",
      acqLandPrice: "3,000,000",
      holdingMonths: "6",
      adjustMonths: "12",
    };
    const r = calcBuildingStandardPrice(toEngineInput(f));
    expect(r.warnings.some((w) => w.includes(TRANSFER.SAME_ADJ_PERIOD_PRIOR_SUBSTITUTE_2))).toBe(true);
  });
});

// 계산서 컨텍스트가 폼 일자를 그대로 싣는지(F-30 보조) — 불일치 입력은 ⑧이 막으므로 정상 입력만 확인
describe("F-30 보조 — 일치 입력의 계산서 Ⅰ 일자", () => {
  it("양도일 2025-03-05 / 양도연도 2025 → 「2025.3.5」", () => {
    const ctx = buildNtsReportContext({
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      transferYear: "2025",
      eventDate: "2025-03-05",
    });
    expect(ctx.transfer?.dateLabel).toBe("2025.3.5");
  });
});
