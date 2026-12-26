/**
 * 2016년 상속의 §20 연수 끝수 — 사용자 결정 5번=a (미성년·장애인 모두 버림 + 확인 필요).
 *
 * 2016.1.1. 시행본 §20①2호 「연수(年數, 소수점 이하는 버린다. 이하 이 항에서 같다)」 · ③ 「1년 미만의 기간은 1년」.
 * 괄호는 2017.1.1. 시행본(법률 제14388호, 상속개시분부터)에서 삭제 → 버림 구간 = 2016-01-01 ~ 2016-12-31.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcDisabledDeduction, calcMinorDeduction } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const kid = (id: string, birthDate: string): Heir => ({ id, relation: "child", name: id, birthDate });
const KIDS = [kid("a", "2010-03-01"), kid("b", "2012-09-01"), kid("c", "2014-10-01")];

function run(heirs: Heir[], deathDate: string) {
  return calcInheritanceTax({
    decedentType: "resident",
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deathDate,
    heirs,
    estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
    preGiftsWithin10Years: [],
    deductionInput: { heirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  } as unknown as InheritanceTaxInput);
}
const personal = (heirs: Heir[], deathDate: string) => run(heirs, deathDate).deductionDetail.personalDeductionDetail!;

describe("2016년 상속 — 미성년 연수 끝수 버림", () => {
  it("2016-06-01: 12 + 15 + 17 = 44년 → 결정세액까지", () => {
    const r = run(KIDS, "2016-06-01");
    const d = r.deductionDetail.personalDeductionDetail!;
    expect(d.minorPerHeir.map((m) => m.remainingYears)).toEqual([12, 15, 17]);
    expect(d.minorDeduction).toBe(440_000_000);
    expect([r.taxBase, r.computedTax, r.finalTax]).toEqual([2_205_000_000, 722_000_000, 649_800_000]);
  });

  it("구간 경계 — 2016-01-01·2016-12-31은 버림, 2017-06-01은 올림 그대로", () => {
    expect(personal(KIDS, "2016-01-01").minorDeduction).toBe(450_000_000);
    expect(personal(KIDS, "2016-12-31").minorDeduction).toBe(420_000_000);
    const later = [kid("a", "2011-03-01"), kid("b", "2013-09-01"), kid("c", "2015-10-01")];
    const r = run(later, "2017-06-01");
    expect(r.deductionDetail.personalDeductionDetail!.minorDeduction).toBe(470_000_000);
    expect(r.finalTax).toBe(660_300_000);
  });

  it("생일 당일은 19 − 만 나이, 하루 모자라면 버림 값은 같다", () => {
    expect(personal([kid("a", "2010-06-01")], "2016-06-01").minorPerHeir[0].remainingYears).toBe(13);
    expect(personal([kid("a", "2010-06-02")], "2016-06-01").minorPerHeir[0].remainingYears).toBe(13);
    expect(personal([kid("a", "2000-02-29")], "2016-02-29").minorPerHeir[0].remainingYears).toBe(3);
  });

  // 한계(확인 필요) — 2월 29일생의 평년 생일을 언제로 보는지에 대한 세법 해석례를 확인하지 못했다. 지금은 월·일이 같은 날만
  // 생일 당일로 본다. 민법 §160③(해당일이 없으면 그 달 말일에 만료)대로면 2016-03-01부터 19세까지 7년일 수 있다.
  it("2004-02-29생 · 2016-03-01 상속은 현재 6년 (2004-03-01생은 7년)", () => {
    expect(personal([kid("a", "2004-02-29")], "2016-03-01").minorPerHeir[0].remainingYears).toBe(6);
    expect(personal([kid("a", "2004-03-01")], "2016-03-01").minorPerHeir[0].remainingYears).toBe(7);
  });

  it("남은 기간이 1년 미만이면 1년 (§20③)", () => {
    const d = personal([...KIDS, kid("d", "1997-12-01")], "2016-06-01");
    expect(d.childDeduction).toBe(200_000_000);
    expect(d.minorDeduction).toBe(450_000_000);
    expect(d.minorPerHeir[3].remainingYears).toBe(1);
  });

  it("태아는 19년, 장애인 산식은 그대로", () => {
    const fetus: Heir = { id: "f", relation: "child", isFetus: true };
    expect(calcMinorDeduction([fetus], "2016-06-01").perHeir[0].remainingYears).toBe(19);
    const disabled: Heir = {
      id: "d", relation: "child", birthDate: "1980-01-01", gender: "male", isDisabled: true, lifeExpectancyOverride: 13.05,
    };
    expect(calcDisabledDeduction([disabled], "2016-01-18").perHeir[0].lifeExpectancy).toBe(13);
  });

  it("산출근거 라벨 — 19 − 만 나이와 다를 때만 버림 표기", () => {
    const labels = (deathDate: string, birthDate: string) =>
      calcMinorDeduction([kid("a", birthDate)], deathDate).breakdown[0].label;
    expect(labels("2016-06-01", "2010-03-01")).toBe("미성년자공제 (만6세): 12년 (19세까지, 1년 미만 버림) × 1,000만원");
    expect(labels("2016-06-01", "2010-06-01")).toBe("미성년자공제 (만6세): (19-6)년 × 1,000만원");
    expect(labels("2017-06-01", "2011-03-01")).toBe("미성년자공제 (만6세): (19-6)년 × 1,000만원");
  });
});
