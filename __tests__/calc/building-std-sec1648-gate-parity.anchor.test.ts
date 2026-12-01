/**
 * 묶음 ① §164⑧ 게이트 정합 — 리뷰 2026-11-30 F-12 · F-14 · F-15.
 *
 * 화면과 같은 경로(폼 → ⑧ validate → ④ toEngineInput → 엔진)로 확인한다.
 * 세 건 모두 같은 술어(`isSameAdjustmentPeriodConversion` + 제외 모드)가 네 층에서 어긋난 건이다.
 *
 * 법령: 「소득세법 시행령」 제164조 제7항·제8항 · 「소득세법 시행규칙」 제80조 제1항 제1호 가·나목.
 */
import { describe, it, expect } from "vitest";
import { toEngineInput, initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm } from "@/lib/calc/building-std-price-validate";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { isSec1648Applied } from "@/lib/calc/building-std-price-sec1648";

function form(over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
  return {
    ...initialBuildingStdPriceForm,
    taxType: "transfer",
    floorArea: "100",
    builtYear: "2010",
    acquisitionYear: "2015",
    transferYear: "2016",
    acqStructureKey: "rc",
    acqUsageNo: "1",
    acqLandPrice: "1,000,000",
    ...over,
  } as BuildingStdPriceFormState;
}

const run = (f: BuildingStdPriceFormState) => calcBuildingStandardPrice(toEngineInput(f));

describe("F-14 나목 보유월수 > 조정월수는 요건 위반", () => {
  const newForm = (hm: string, am: string, over: Partial<BuildingStdPriceFormState> = {}) =>
    form({
      crossYearSameAdjust: true,
      sameYearFormula: "new",
      newNoticePrice: "700,000",
      holdingMonths: hm,
      adjustMonths: am,
      ...over,
    });

  it("★ ⑧ — 보유 21 > 조정 12 (연도교차) 는 차단된다", () => {
    const err = validateBuildingStdPriceForm(newForm("21", "12"));
    expect(err).toContain("조정월수");
    expect(err).toContain("나목");
  });

  it("★ ⑧ — 보유 10 > 조정 5 도 차단된다", () => {
    expect(validateBuildingStdPriceForm(newForm("10", "5"))).toContain("조정월수");
  });

  it("★ ⑧ — 동일연도에서도 같은 술어로 차단된다(보유 20 > 조정 12)", () => {
    expect(
      validateBuildingStdPriceForm(newForm("20", "12", { transferYear: "2015" })),
    ).toContain("조정월수");
  });

  it("★ 엔진 방어 — 요건 위반 입력을 직접 넘겨도 새 기준시가를 넘는 값을 내지 않는다", () => {
    expect(() => run(newForm("21", "12"))).toThrow(/나목|조정월수/);
  });

  it("역방향 — 보유 = 조정(12/12) 는 통과하고 새 기준시가와 같다", () => {
    const f = newForm("12", "12");
    expect(validateBuildingStdPriceForm(f)).toBeNull();
    expect(run(f).transfer?.standardPrice).toBe(70_000_000);
  });

  it("역방향 — 보유 < 조정 은 통과한다", () => {
    expect(validateBuildingStdPriceForm(newForm("5", "12"))).toBeNull();
  });

  it("역방향 — 가목(prev)은 보유 > 조정이어도 차단하지 않는다(100/100 한도로 처리)", () => {
    const f = form({
      crossYearSameAdjust: true,
      sameYearFormula: "prev",
      prevLandPrice: "900,000",
      holdingMonths: "21",
      adjustMonths: "12",
    });
    expect(validateBuildingStdPriceForm(f)).toBeNull();
    expect(run(f).transfer?.standardPrice).toBeGreaterThan(0);
  });
});

describe("F-15 양도 복합구조 × 연도교차 §164⑧ opt-in", () => {
  const compositeForm = (over: Partial<BuildingStdPriceFormState> = {}) =>
    form({
      acquisitionYear: "2020",
      transferYear: "2021",
      crossYearSameAdjust: true,
      holdingMonths: "6",
      adjustMonths: "12",
      sameYearFormula: "prev",
      prevLandPrice: "900,000",
      compositeMode: true,
      compositeParts: [
        {
          ...initialBuildingStdPriceForm.compositeParts[0],
          structureKey: "rc",
          usageNo: "2",
          acqUsageNo: "2",
          floorArea: "100",
        },
      ],
      ...over,
    });

  it("★ 양도 공시지가 빈칸이어도 화면에 없는 칸을 요구하며 막히지 않는다(§164⑧ 칸은 복합에서 숨는다)", () => {
    // 복합이면 §164⑧ 축이 아니라 일반 2시점 — 양도 공시지가 칸은 복합 화면에 있다.
    // 그래서 차단 메시지의 칸이 화면에 있어야 한다: ⑧ 복합 분기 요구 칸 = 양도 공시지가.
    const err = validateBuildingStdPriceForm(compositeForm({ transLandPrice: "" }));
    expect(err).toBe("양도당시 ㎡당 개별공시지가를 입력하세요.");
  });

  it("★ ④ — 복합이면 §164⑧ 입력을 싣지 않고, 값이 남아 있어도 계산에 쓰이지 않는다", () => {
    const f = compositeForm({ transLandPrice: "1,200,000" });
    expect(validateBuildingStdPriceForm(f)).toBeNull();
    const input = toEngineInput(f);
    expect(input.holdingMonths).toBeUndefined();
    expect(run(f).sameYearAdjusted).toBeUndefined();
  });

  it("★ 엔진 방어 — 복합 + holdingMonths(§164⑧ opt-in 신호) 직접 입력은 조용히 버리지 않고 거부한다", () => {
    const f = compositeForm({ transLandPrice: "1,200,000" });
    const input = { ...toEngineInput(f), holdingMonths: 6, adjustMonths: 12, sameYearFormula: "prev" as const, prevLandPricePerM2: 900_000 };
    expect(() => calcBuildingStandardPrice(input)).toThrow(/복합/);
  });
});

describe("F-12 최초고시 시점 모드 — 취득연도 = 최초고시연도여도 §164⑧ 환산을 강제하지 않는다", () => {
  const phdForm = (over: Partial<BuildingStdPriceFormState> = {}) =>
    form({
      acquisitionYear: "2010",
      transferYear: "2010",
      acquisitionEventDate: "2010-02-01",
      eventDate: "2010-04-30",
      builtYear: "2005",
      transStructureKey: "rc",
      transUsageNo: "1",
      transLandPrice: "4,500,000",
      acqLandPrice: "4,500,000",
      secondPointFirstNotice: true,
      ...over,
    });

  it("★ ⑧ — 보유월수 없이도 통과한다(최초고시 칸은 그 시점의 구조·용도·공시지가)", () => {
    expect(validateBuildingStdPriceForm(phdForm())).toBeNull();
  });

  it("★ ④ — §164⑧ 입력 대신 최초고시 칸을 싣는다", () => {
    const input = toEngineInput(phdForm());
    expect(input.holdingMonths).toBeUndefined();
    expect(input.transfer).toEqual({ structureKey: "rc", usageNo: 1, landPricePerM2: 4_500_000 });
  });

  it("★ 엔진 — 최초고시 시점 값은 환산하지 않은 그 시점 고시분이다(동일 입력의 취득값과 같다)", () => {
    const r = run(phdForm());
    expect(r.sameYearAdjusted).toBeUndefined();
    expect(r.transfer?.standardPrice).toBe(r.acquisition?.standardPrice);
  });

  it("★ 단일시점(transfer) 모드도 같다 — 취득 칸 없이 최초고시 시점만 산정", () => {
    const f = phdForm({ singleTimePoint: "transfer", acqStructureKey: "", acqUsageNo: "", acqLandPrice: "" });
    expect(validateBuildingStdPriceForm(f)).toBeNull();
    const r = run(f);
    expect(r.transfer?.standardPrice).toBeGreaterThan(0);
    expect(r.sameYearAdjusted).toBeUndefined();
  });

  it("역방향 — 모드가 아니면(양도) 같은 연도는 종전대로 §164⑧ 보유월수를 요구한다", () => {
    const err = validateBuildingStdPriceForm(phdForm({ secondPointFirstNotice: false }));
    expect(err).toContain("보유월수");
  });

  it("역방향 — 모드여도 opt-in 이 stale 로 켜져 있으면 무시한다(§164⑧ 비적용)", () => {
    // 최초고시일도 연도에 맞춘다 — 일자↔연도 불일치는 ⑧이 막는다(F-30), 이 테스트의 축이 아니다.
    const f = phdForm({ transferYear: "2011", eventDate: "2011-04-30", crossYearSameAdjust: true });
    expect(validateBuildingStdPriceForm(f)).toBeNull();
    expect(toEngineInput(f).holdingMonths).toBeUndefined();
  });
});

describe("술어 단위 — 제외 모드(복합구조·최초고시)는 opt-in·동일연도 모두 끈다", () => {
  const base = { taxType: "transfer", isMechanicalParking: false, apartmentConversionMode: false } as const;

  it("★ 복합구조 + opt-in + 연도교차 → 적용 아님(복합 제외가 술어 안에 있다)", () => {
    expect(
      isSec1648Applied({
        ...base,
        compositeMode: true,
        secondPointFirstNotice: false,
        crossYearSameAdjust: true,
        acquisitionYear: "2020",
        transferYear: "2021",
      }),
    ).toBe(false);
  });

  it("★ 복합구조 + 동일연도 → 적용 아님", () => {
    expect(
      isSec1648Applied({
        ...base,
        compositeMode: true,
        secondPointFirstNotice: false,
        crossYearSameAdjust: false,
        acquisitionYear: "2020",
        transferYear: "2020",
      }),
    ).toBe(false);
  });

  it("역방향 — 복합 아님·최초고시 아님이면 opt-in 연도교차는 적용", () => {
    expect(
      isSec1648Applied({
        ...base,
        compositeMode: false,
        secondPointFirstNotice: false,
        crossYearSameAdjust: true,
        acquisitionYear: "2020",
        transferYear: "2021",
      }),
    ).toBe(true);
  });
});
