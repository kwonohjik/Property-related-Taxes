/**
 * §13① 사전증여 가산 기간 — 1998.12.31. 이전 증여분은 종전 합산기간(상속인 5년·비상속인 3년).
 *
 * 근거(KoreanLaw 본문 확인 2026-12-14):
 *   - 상증법(법률 제5193호, 1997.1.1. 시행) §13①: 1호 상속개시일전 5년이내 상속인 / 2호 3년이내 상속인이 아닌 자
 *   - 상증법(법률 제5582호, 1999.1.1. 시행) §13①: 10년 / 5년
 *   - 같은 법 부칙 ④(합산기간연장에 따른 경과조치): 시행 후 성립하는 상속세에서 종전 합산기간이 경과되지 아니한
 *     증여분은 종전 합산기간을 적용해 시행 전 증여분을 합산하고, 경과된 증여분은 합산하지 아니한다.
 * 결함(2026-12-14 사전증여 리뷰 확정 3번): 엔진이 증여일과 관계없이 10년/5년을 적용해 아래 A~D를 모두 가산했다.
 */
import { describe, it, expect } from "vitest";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const heirGift = (giftDate: string): PriorGift => ({ giftDate, giftAmount: 100_000_000, giftTaxPaid: 0, isHeir: true });
const nonHeirGift = (giftDate: string): PriorGift => ({
  giftDate,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  isHeir: false,
  beneficiaryType: "legatee",
});

describe("isWithin13Cutoff — 1999.1.1. 전 증여분", () => {
  it.each([
    // [설명, 증여, 상속개시일, 기대]
    ["A: 2003 상속 · 상속인 1998-05-31 (종전 5년 경계 전날)", heirGift("1998-05-31"), "2003-06-01", false],
    ["A': 2003 상속 · 상속인 1998-06-01 (종전 5년 경계 당일)", heirGift("1998-06-01"), "2003-06-01", true],
    ["B: 2001 상속 · 비상속인 1997-05-31 (종전 3년 경계 전날)", nonHeirGift("1997-05-31"), "2001-06-01", false],
    ["B': 2001 상속 · 비상속인 1998-06-01 (종전 3년 안)", nonHeirGift("1998-06-01"), "2001-06-01", true],
    ["C: 1998 상속 · 상속인 1992-06-01 (1997 시행본 5년 밖)", heirGift("1992-06-01"), "1998-06-01", false],
    ["C': 1998 상속 · 상속인 1993-06-01 (5년 경계 당일)", heirGift("1993-06-01"), "1998-06-01", true],
    ["D: 1998 상속 · 비상속인 1994-06-01 (1997 시행본 3년 밖)", nonHeirGift("1994-06-01"), "1998-06-01", false],
  ])("%s", (_, gift, deathDate, expected) => {
    expect(isWithin13Cutoff(gift, deathDate)).toBe(expected);
  });

  it("1999.1.1. 이후 증여분은 현행 10년/5년 그대로", () => {
    expect(isWithin13Cutoff(heirGift("1999-01-01"), "2008-12-31")).toBe(true); // 10년 안 (종전 5년이면 밖)
    expect(isWithin13Cutoff(heirGift("2016-06-01"), "2026-06-01")).toBe(true);
    expect(isWithin13Cutoff(heirGift("2016-05-31"), "2026-06-01")).toBe(false);
    expect(isWithin13Cutoff(nonHeirGift("2021-06-01"), "2026-06-01")).toBe(true);
    expect(isWithin13Cutoff(nonHeirGift("2021-05-31"), "2026-06-01")).toBe(false);
  });

  it("특례(조특법 §30의5⑨·§30의6⑤)는 기간과 관계없이 가산 — 변화 없음", () => {
    expect(isWithin13Cutoff({ ...heirGift("1998-01-01"), specialTreatmentType: "startup" } as PriorGift, "2026-06-01")).toBe(true);
  });
});

describe("엔진 — 리뷰 재현 사례 A (2003 상속개시 · 1998-05-31 상속인 1억)", () => {
  const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1960-01-01" };
  function run(gifts: PriorGift[]) {
    const deathDate = "2003-06-01";
    const g = gifts.map((x) => ({ ...x, doneeId: "c1" }));
    const input = {
      decedentType: "resident",
      deathDate,
      estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
      heirs: [CHILD],
      preGiftsWithin10Years: g,
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      deductionInput: { heirs: [CHILD], deathDate },
      creditInput: { priorGifts: g, isFiledOnTime: true },
    } as unknown as InheritanceTaxInput;
    return calcInheritanceTax(input);
  }

  it("가산 0 — 기간 밖 증여가 없는 경우와 과세표준·산출세액이 같다", () => {
    const outside = run([heirGift("1998-05-31")]);
    const none = run([]);
    expect(outside.priorGiftAggregated).toBe(0);
    expect(outside.taxBase).toBe(none.taxBase);
    expect(outside.computedTax).toBe(none.computedTax);
  });

  it("경계 당일 1998-06-01은 가산 1억", () => {
    expect(run([heirGift("1998-06-01")]).priorGiftAggregated).toBe(100_000_000);
  });
});
