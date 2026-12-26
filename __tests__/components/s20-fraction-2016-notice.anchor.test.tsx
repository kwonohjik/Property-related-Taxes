/**
 * @vitest-environment jsdom
 *
 * 2016년 상속의 §20 연수 끝수 — ⑦ 결과 화면 산식·각주·확인 필요 (사용자 결정 5번=a).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const kid = (id: string, birthDate: string): Heir => ({ id, relation: "child", name: id, birthDate });
const THREE = [kid("장남", "2010-03-01"), kid("차남", "2012-09-01"), kid("삼남", "2014-10-01")];
const NOTICE = "result-s20-fraction-2016-notice";

function show(heirs: Heir[], deathDate: string) {
  const result = calcInheritanceTax({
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
  const view = render(<DeductionBreakdownSection result={result} heirs={heirs} deathDate={deathDate} />);
  return { result, text: () => view.container.textContent ?? "" };
}

describe("2016년 상속 — 결과 화면", () => {
  it("버림 산식·각주·확인 필요", () => {
    const { text } = show(THREE, "2016-06-01");
    expect(text()).toContain("장남 (만 6세): 12년 (19세까지, 1년 미만 버림) × 1,000만원");
    expect(text()).toContain("1년 미만의 끝수를 버리고, 남은 기간이 1년 미만이면 1년");
    expect(text()).not.toContain("1년 미만을 1년으로 올림");
    expect(screen.getByTestId(NOTICE).textContent).toContain("서면-2016-상속증여-3828");
    expect(screen.getByTestId(NOTICE).textContent).toContain("확인 필요");
  });

  it("2017년 상속은 기존 각주이고 확인 필요가 없다", () => {
    const { text } = show(THREE, "2017-06-01");
    expect(text()).toContain("1년 미만을 1년으로 올림");
    expect(text()).not.toContain("1년 미만 버림");
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });

  it("일괄공제를 고른 때도 확인 필요가 보인다", () => {
    const { result } = show([kid("차남", "2012-09-01")], "2016-06-01");
    expect(result.deductionDetail.chosenMethod).toBe("lump_sum");
    expect(screen.getByTestId(NOTICE)).toBeTruthy();
  });

  it("미성년·장애인이 없으면 확인 필요가 없다", () => {
    show([kid("성년", "1980-01-01")], "2016-06-01");
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });
});
