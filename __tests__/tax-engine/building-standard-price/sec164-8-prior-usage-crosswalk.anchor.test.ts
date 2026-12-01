/**
 * F-02 후속(리뷰 2026-11-30) — §164⑧ 취득전기 용도를 고시 대조 대응표로 해석한다.
 *
 * 종전에는 전년 표에 표시명이 같은 행이 없으면 같은 번호를 그대로 읽었다(106행). 용도번호가 밀려 있어
 * 엉뚱한 용도의 지수가 적용되거나(2011 #46 → 주차장 60, 2012 #42 → 주유소의 캐노피 70) 전년 표에 그 번호가 없어
 * 계산이 막혔다(2012 #49·#50). 고시 원문 대조로 정한 대응(docs/00-pm/building-std-usage-crosswalk-2026-12.md)을 쓴다.
 *
 * 수정 전 → 후 양도당시 기준시가(같은 입력: 철근콘크리트 100㎡ · 신축 2000 · 공시지가 1,000,000원/㎡ · 보유 6개월/조정 12개월):
 *   2011 #46  18,000,000 → 18,400,000     2012 #42  32,800,000 → 35,050,000     2012 #43  28,150,000 → 28,150,000(경고만 제거)
 *   2012 #49  계산 오류 → 25,650,000        2012 #50  계산 오류 → 18,750,000
 *   2005 #28  57,450,000 → 57,450,000       2005 #29  49,250,000 → 45,500,000      2005 #30  43,100,000 → 41,400,000
 *   2014 #47  195,100,000 → 192,850,000(해석 안내 추가)
 * 하나로 정해지지 않는 행(전년이 여러 행인데 지수가 다름·신설)은 자동으로 고르지 않고 종전 경로 + 후보 안내 경고다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import type { BuildingStandardPriceInput } from "@/lib/tax-engine/types/building-standard-price.types";

function input(year: number, usageNo: number, prevUsageNo?: number): BuildingStandardPriceInput {
  return {
    taxType: "transfer",
    floorArea: 100,
    builtYear: 2000,
    acquisitionYear: year,
    transferYear: year,
    holdingMonths: 6,
    adjustMonths: 12,
    sameYearFormula: "prev",
    acquisition: { structureKey: "rc", usageNo, landPricePerM2: 1_000_000 },
    transfer: { structureKey: "rc", usageNo, landPricePerM2: 1_000_000 },
    prevLandPricePerM2: 1_000_000,
    ...(prevUsageNo !== undefined && { prevUsageNo }),
  } as BuildingStandardPriceInput;
}

function calc(year: number, usageNo: number, prevUsageNo?: number) {
  const r = calcBuildingStandardPrice(input(year, usageNo, prevUsageNo));
  return { acq: r.acquisition?.standardPrice, transfer: r.transfer?.standardPrice, warnings: r.warnings };
}

describe("확정 대응 — 올바른 전년 용도를 직접 지정한 값과 같고 경고가 없다", () => {
  // [연도, 올해 번호, 고시상 전년 번호, 취득당시, 양도당시]
  const CASES: Array<[number, number, number, number, number]> = [
    [2011, 46, 47, 18_000_000, 18_400_000], // 동·식물관련시설(40) ← 2010 #47 (고시 문구 동일)
    [2012, 42, 40, 32_400_000, 35_050_000], // 창고(70) ← 2011 #40 「창고·하역장…」(60) 분할
    [2012, 43, 40, 27_800_000, 28_150_000], // 하역장·물류터미널(60) ← 2011 #40 분할
    [2012, 49, 46, 23_100_000, 25_650_000], // 축사 등(50) ← 2011 #46 분할 (종전: 2011 표에 #49 없음 → 계산 오류)
    [2012, 50, 46, 18_500_000, 18_750_000], // 화초·온실 등(40) ← 2011 #46 분할 (종전: 계산 오류)
    [2005, 28, 28, 53_800_000, 57_450_000], // 일반목욕장 3,000㎡↑(130) ← 2004 #28 분할
    [2005, 29, 28, 45_500_000, 45_500_000], // 일반목욕장 1,000~3,000㎡(110) ← 2004 #28 분할
    [2005, 30, 28, 41_400_000, 41_400_000], // 일반목욕장 1,000㎡↓(100) ← 2004 #28 분할
  ];

  it.each(CASES)("%i #%i → 전년 #%i", (year, no, prev, acq, transfer) => {
    const got = calc(year, no);
    expect(got.acq).toBe(acq);
    expect(got.transfer).toBe(transfer);
    expect(got.warnings).toEqual([]); // 확정 대응 — 「같은 번호」 경고가 없다
    const explicit = calc(year, no, prev); // 올바른 전년 용도를 직접 지정한 값과 같다
    expect(got.transfer).toBe(explicit.transfer);
    expect(got.acq).toBe(explicit.acq);
  });
});

describe("해석에 의존하는 대응 — 쓰되 확인 안내를 남긴다", () => {
  it("2014 #47 원자력 발전시설 → 2013 #41 발전소(고시가 원자력을 명시하지 않음)", () => {
    const got = calc(2014, 47);
    expect(got.transfer).toBe(192_850_000);
    expect(got.transfer).toBe(calc(2014, 47, 41).transfer);
    expect(got.warnings.join("\n")).toContain("문구 대조로 #41");
  });

  it("2005 #36 냉장창고 → 2004 #34 냉동창고 외 창고(2004 표에 냉장창고 독립 행 없음)", () => {
    const got = calc(2005, 36);
    expect(got.transfer).toBe(calc(2005, 36, 34).transfer);
    expect(got.warnings.join("\n")).toContain("문구 대조로 #34");
  });
});

describe("하나로 정해지지 않는 행 — 자동으로 고르지 않고 후보를 알린다", () => {
  it("2011 #11 (전년 #11 도매시장 100 · #12 일반상점 90이 통합): 후보를 경고에 싣고 종전 경로(같은 번호)를 유지한다", () => {
    const got = calc(2011, 11);
    const msg = got.warnings.join("\n");
    expect(msg).toContain("하나로 정해지지 않습니다");
    expect(msg).toContain("#11");
    expect(msg).toContain("#12");
    expect(got.transfer).toBe(calc(2011, 11, 11).transfer); // 같은 번호 #11 의 지수 — 자동 선택 아님, 종전 동작
  });

  it("2018 #43 동물화장시설(신설): 전년 대응 없음을 알리고 종전 경로를 유지한다", () => {
    const got = calc(2018, 43);
    expect(got.warnings.join("\n")).toContain("신설");
    expect(got.transfer).toBe(calc(2018, 43, 43).transfer);
  });

  it("2010 #7 고시원(신설): 같은 번호 #7(여인숙)이 대응이 아님을 경고한다", () => {
    expect(calc(2010, 7).warnings.join("\n")).toContain("하나로 정해지지 않습니다");
  });
});

describe("대조군 — 표시명이 같은 행은 종전 그대로", () => {
  it("2011 #5 (라벨 동일): 경고 없음, 같은 번호", () => {
    const got = calc(2011, 5);
    expect(got.warnings).toEqual([]);
    expect(got.transfer).toBe(calc(2011, 5, 5).transfer);
  });
});
