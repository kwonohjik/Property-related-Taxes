/**
 * F-02 후속 한계 ① — 표시명이 같아 이름 매칭을 통과하지만 고시 문구상 대응 범위가 바뀐 동명 행.
 *
 * 전 연도 쌍(2001→2002 … 2025→2026) 25개를 연구자·독립 검증자가 고시 원문으로 대조한 결과(1,198행 점검),
 * 올해 행의 대상건물이 전년 여러 행(지수 상이)에 걸치는 11행을 대응표에 등재했다
 * (docs/00-pm/building-std-usage-crosswalk-2026-12.md 「동명 행 점검」).
 *
 * 이 행들은 전년 용도가 하나로 정해지지 않는다 — 엔진은 자동으로 고르지 않는다. 화면은 사용자가 고르게 하고
 * (`prevUsageNo`), 고르지 않은 직접 호출·옛 이력은 같은 이름의 전년 행으로 임시 연결하되 후보를 경고한다.
 *
 * 양도당시 기준시가(철근콘크리트 100㎡ · 신축 1999 · 공시지가 1,000,000원/㎡ · 보유 6개월/조정 12개월)를 후보별로 고정한다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import {
  getPriorUsageChoice,
  getPriorUsageLink,
  findUsageNoByLabel,
  resolveUsageLabel,
} from "@/lib/tax-engine/data/building-standard-price";
import type { BuildingStandardPriceInput } from "@/lib/tax-engine/types/building-standard-price.types";
import { toEngineInput, initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm } from "@/lib/calc/building-std-price-validate";
import { priorUsageChoiceOf } from "@/lib/calc/building-std-prior-usage";

function calc(year: number, usageNo: number, prevUsageNo?: number) {
  const r = calcBuildingStandardPrice({
    taxType: "transfer",
    floorArea: 100,
    builtYear: 1999,
    acquisitionYear: year,
    transferYear: year,
    holdingMonths: 6,
    adjustMonths: 12,
    sameYearFormula: "prev",
    acquisition: { structureKey: "rc", usageNo, landPricePerM2: 1_000_000 },
    transfer: { structureKey: "rc", usageNo, landPricePerM2: 1_000_000 },
    prevLandPricePerM2: 1_000_000,
    ...(prevUsageNo !== undefined && { prevUsageNo }),
  } as BuildingStandardPriceInput);
  return { transfer: r.transfer?.standardPrice, warnings: r.warnings };
}

// [연도, 올해 번호, 이름 매칭 전년 번호, { 후보 전년 번호: 양도당시 기준시가 }]
const CASES: Array<[number, number, number, Record<number, number>]> = [
  [2002, 15, 15, { 15: 41_950_000, 27: 44_000_000 }],
  [2006, 11, 11, { 11: 42_400_000, 9: 40_400_000 }],
  [2006, 33, 33, { 33: 36_300_000, 34: 42_350_000 }],
  [2012, 7, 7, { 7: 45_650_000, 35: 47_850_000 }],
  [2015, 11, 11, { 11: 46_550_000, 12: 47_700_000 }],
  [2015, 15, 16, { 16: 60_500_000, 17: 62_800_000 }],
  [2015, 41, 41, { 41: 50_000_000, 21: 48_700_000 }],
  [2015, 42, 42, { 42: 47_700_000, 24: 46_550_000, 21: 46_400_000 }],
  [2015, 53, 55, { 55: 32_450_000, 34: 32_400_000 }],
  [2016, 10, 10, { 10: 61_150_000, 11: 66_950_000 }],
  [2016, 12, 12, { 12: 42_650_000, 11: 40_800_000 }],
];

describe("동명 행 점검 — 후보별 값은 다르고 선택이 값을 정한다", () => {
  it.each(CASES)("%i #%i — 이름 매칭 #%i · 후보 %o", (year, no, nameMatch, byPrev) => {
    // 이름 매칭이 실제로 이 행을 같은 이름으로 연결한다(= 106행 무매칭 가드 밖이었던 행)
    const label = resolveUsageLabel(year, no)!;
    expect(findUsageNoByLabel(year - 1, label)).toBe(nameMatch);
    // 대응표에 등재되어 하나로 정해지지 않는다 → 사용자가 고른다
    const choice = getPriorUsageChoice(year, no);
    expect(choice?.kind).toBe("merge");
    expect([...choice!.nos].sort((a, b) => a - b)).toEqual(Object.keys(byPrev).map(Number).sort((a, b) => a - b));
    expect(choice!.nos).toContain(nameMatch);
    // 후보마다 직접 지정한 값이 고정돼 있고 서로 다르다
    const values = Object.entries(byPrev).map(([p, v]) => {
      const got = calc(year, no, Number(p));
      expect(got.transfer, `${year}#${no} prev #${p}`).toBe(v);
      expect(got.warnings, `${year}#${no} prev #${p} 선택 시 경고 없음`).toEqual([]);
      return v;
    });
    expect(new Set(values).size).toBe(values.length);
  });

  it.each(CASES)("%i #%i — 선택 없이 계산하면 이름 매칭 값 + 후보 경고(자동 선택 아님)", (year, no, nameMatch, byPrev) => {
    const got = calc(year, no);
    expect(got.transfer).toBe(byPrev[nameMatch]);
    expect(got.warnings).toHaveLength(1);
    expect(got.warnings[0]).toContain("하나로 정해지지 않습니다");
    for (const p of Object.keys(byPrev)) expect(got.warnings[0]).toContain(`#${p}(`);
  });
});

describe("점검에서 제외한 행 — 대응표에 넣지 않았다(원문으로 정할 수 없거나 지수가 같다)", () => {
  // 사유는 문서 「동명 행 점검」 — 여기서는 의도적 제외가 우연히 등재되지 않게 고정한다.
  it.each([
    [2003, 16], // 전년 #15·#17 합쳤지만 지수가 같다(100/100)
    [2004, 5], // 펜션 신설 — 전년 소속 행을 원문으로 특정 못함
    [2007, 31], // 전년 #31도 근린생활시설 전체를 걸고 있어 겹침 — 단정 불가
    [2016, 51], // 기계식 세차설비 포함 문구 — 명확화로 판정
    [2025, 41], [2026, 41], // 별표1 개정 시점에 따라 소속 갈림 — 확정 불가
  ])("%i #%i", (year, no) => {
    expect(getPriorUsageLink(year, no)).toBeUndefined();
  });
});

describe("화면 3층(표시·⑧ 검증·④ 변환) — 동명 행도 같은 술어를 따른다", () => {
  function form(year: number, usageNo: number, over: Partial<BuildingStdPriceFormState> = {}): BuildingStdPriceFormState {
    return {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      floorArea: "100",
      builtYear: "1999",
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

  it("2015 #11(일반상점·기타 판매 흡수): 후보 #11·#12 → 고르지 않으면 차단 · 고르면 통과 · 엔진에 보낸다", () => {
    expect(priorUsageChoiceOf(form(2015, 11))?.nos).toEqual([11, 12]);
    expect(validateBuildingStdPriceForm(form(2015, 11))).toContain("취득전기");
    expect(validateBuildingStdPriceForm(form(2015, 11, { prevUsageNo: "12" }))).toBeNull();
    expect(toEngineInput(form(2015, 11, { prevUsageNo: "12" })).prevUsageNo).toBe(12);
    // 후보 밖 번호(낡은 선택)는 무시한다
    expect(toEngineInput(form(2015, 11, { prevUsageNo: "30" })).prevUsageNo).toBeUndefined();
  });

  it("점검에서 제외한 동명 행(2015 #12)은 선택지가 없다", () => {
    expect(priorUsageChoiceOf(form(2015, 12))).toBeUndefined();
    expect(validateBuildingStdPriceForm(form(2015, 12))).toBeNull();
  });
});
