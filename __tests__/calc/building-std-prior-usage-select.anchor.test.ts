/**
 * F-02 후속 — §164⑧ 제1산식의 「취득전기 용도」 선택(하나로 정해지지 않는 16행).
 *
 * 연도 간 대응표(`PRIOR_USAGE_LINKS`)에서 전년이 여러 행인데 지수가 다르거나(건물의 실제 용도에 따라 갈림) 전년에 대응 행이 없는
 * (신설) 용도는 취득전기 용도를 자동으로 정할 수 없다. 사용자가 고르게 하고(필수), 고른 값만 엔진 `prevUsageNo` 로 보낸다.
 *
 * 폼 → ⑧ validate → ④ toEngineInput → 엔진 — 화면과 같은 경로로 확인한다.
 * 같은 술어(`priorUsageChoiceOf`·`effectivePrevUsageNo`)를 세 층이 공유한다 — 한 층만 어긋나면
 * 「없는 칸을 요구하는 차단」 또는 「낡은 선택이 정해진 대응을 덮어씀」이 된다.
 */
import { describe, it, expect } from "vitest";
import { toEngineInput, initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm } from "@/lib/calc/building-std-price-validate";
import { priorUsageChoiceOf, effectivePrevUsageNo } from "@/lib/calc/building-std-prior-usage";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";

/** 같은 연도 §164⑧ 제1산식 폼(철근콘크리트·100㎡). 용도·연도만 바꿔 쓴다. */
function form(year: number, usageNo: number, over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
  return {
    ...initialBuildingStdPriceForm,
    taxType: "transfer",
    floorArea: "100",
    builtYear: "2000",
    acquisitionYear: String(year),
    transferYear: String(year),
    acqStructureKey: "rc",
    acqUsageNo: String(usageNo),
    acqLandPrice: "1,000,000",
    prevLandPrice: "1,000,000",
    holdingMonths: "6",
    adjustMonths: "12",
    sameYearFormula: "prev",
    ...over,
  } as BuildingStdPriceFormState;
}

describe("선택지 — 정해지지 않는 행에서만 나온다", () => {
  it("통합 행(2011 #11 = 전년 #11 도매시장 100 · #12 일반상점 90): 고시상 후보 둘", () => {
    const c = priorUsageChoiceOf(form(2011, 11));
    expect(c?.kind).toBe("merge");
    expect(c?.nos).toEqual([11, 12]);
  });

  it("신설 용도(2018 #43 동물화장시설): 전년 표 전체에서 고른다", () => {
    const c = priorUsageChoiceOf(form(2018, 43));
    expect(c?.kind).toBe("new");
    expect(c?.nos.length).toBeGreaterThan(40);
    expect(c?.nos).toContain(43);
  });

  it("정해진 대응(2012 #42)·동명 행(2011 #5)·미등재 행은 선택지가 없다", () => {
    expect(priorUsageChoiceOf(form(2012, 42))).toBeUndefined();
    expect(priorUsageChoiceOf(form(2011, 5))).toBeUndefined();
  });

  it("제2산식(new)이거나 §164⑧ 이 아니면(연도 교차 토글 OFF) 선택지가 없다", () => {
    expect(priorUsageChoiceOf(form(2011, 11, { sameYearFormula: "new" }))).toBeUndefined();
    expect(priorUsageChoiceOf(form(2011, 11, { transferYear: "2012" }))).toBeUndefined(); // 연도 교차 opt-in 없음
  });

  it("취득전기가 고시 이전(§80③2호 대체산정, 취득 ≤2001)이면 선택지가 없다", () => {
    expect(priorUsageChoiceOf(form(2001, 11))).toBeUndefined();
  });
});

describe("⑧ validate — 선택을 필수로 한다", () => {
  it("선택지가 있는데 고르지 않으면 차단한다", () => {
    const err = validateBuildingStdPriceForm(form(2011, 11));
    expect(err).toContain("취득전기");
    expect(err).toContain("용도");
  });

  it("후보를 고르면 통과한다", () => {
    expect(validateBuildingStdPriceForm(form(2011, 11, { prevUsageNo: "12" }))).toBeNull();
    expect(validateBuildingStdPriceForm(form(2018, 43, { prevUsageNo: "30" }))).toBeNull();
  });

  it("고른 값이 현재 후보에 없으면(용도를 바꾼 뒤 남은 낡은 선택) 미선택으로 본다", () => {
    expect(validateBuildingStdPriceForm(form(2011, 11, { prevUsageNo: "30" }))).toContain("취득전기");
  });

  it("선택지가 없는 행은 낡은 선택값이 남아 있어도 요구하지 않는다", () => {
    expect(validateBuildingStdPriceForm(form(2012, 42, { prevUsageNo: "12" }))).toBeNull();
  });
});

describe("④ toEngineInput — 유효한 선택만 prevUsageNo 로 보낸다", () => {
  it("선택지가 있고 후보를 골랐으면 싣는다", () => {
    expect(toEngineInput(form(2011, 11, { prevUsageNo: "12" })).prevUsageNo).toBe(12);
  });

  it("낡은 선택(후보 밖)은 싣지 않는다", () => {
    expect(toEngineInput(form(2011, 11, { prevUsageNo: "30" })).prevUsageNo).toBeUndefined();
  });

  it("★ 정해진 대응 행에 남은 낡은 선택이 대응표 결과를 덮어쓰지 않는다", () => {
    const f = form(2012, 42, { prevUsageNo: "12" });
    expect(toEngineInput(f).prevUsageNo).toBeUndefined();
    expect(effectivePrevUsageNo(f)).toBeUndefined();
    // 2012 #42 → 2011 #40 으로 정해지므로 결과는 낡은 선택(#12)이 아니라 대응표를 따른다
    const withStale = calcBuildingStandardPrice(toEngineInput(f)).transfer?.standardPrice;
    const clean = calcBuildingStandardPrice(toEngineInput(form(2012, 42))).transfer?.standardPrice;
    expect(withStale).toBe(clean);
  });
});

describe("엔진 — 고른 전년 용도로 계산한다", () => {
  it("2011 #11: #11(지수 100)과 #12(지수 90)를 고르면 결과가 갈린다 — 자동 선택이 아님", () => {
    const a = calcBuildingStandardPrice(toEngineInput(form(2011, 11, { prevUsageNo: "11" }))).transfer?.standardPrice;
    const b = calcBuildingStandardPrice(toEngineInput(form(2011, 11, { prevUsageNo: "12" }))).transfer?.standardPrice;
    expect(a).not.toBeUndefined();
    expect(b).not.toBeUndefined();
    expect(a).not.toBe(b);
  });

  it("고른 경우에는 「하나로 정해지지 않습니다」 경고가 없다", () => {
    const r = calcBuildingStandardPrice(toEngineInput(form(2011, 11, { prevUsageNo: "12" })));
    expect(r.warnings.join("\n")).not.toContain("하나로 정해지지 않습니다");
  });
});
