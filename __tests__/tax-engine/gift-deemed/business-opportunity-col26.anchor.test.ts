/**
 * 별지 제10호의4 부표1 ㉖ 「중소기업 또는 수혜법인이 50% 이상 출자한 법인여부」 — 서식이 나오는 건 과세(applied)일 때뿐이고,
 * 엔진은 제공법인이 중소기업(영 §34의4⑦)이거나 수혜법인이 50% 이상 보유(⑧)하면 과세 제외하므로 서식의 ㉖은 항상 「해당 없음」이다.
 * 이 불변식이 깨지면(제외 입력이 켜졌는데 과세되는 경로가 생기면) ㉖ 상수(`BO_PROVIDER_EXCLUSION_NONE`)가 틀린 값을 적게 된다.
 */
import { describe, expect, it } from "vitest";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { BO_PROVIDER_EXCLUSION_NONE } from "@/lib/calc/gift-deemed-bo-besshi";
import type { BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

const pct = (p: number) => ({ numer: p * 100, denom: 10_000 });
const input = (end: string, providerIsSme: boolean, providerOwnedByBeneficiary50: boolean): BusinessOpportunityInput => ({
  fiscalYearEndDate: end,
  fiscalYearMonths: 12,
  profitMode: "division",
  divisionProfit: 1_000_000_000,
  corpTaxComputed: 200_000_000,
  corpTaxCredits: 0,
  corpIncome: 2_000_000_000,
  doneeRatio: pct(40),
  groupRatio: pct(40),
  providerRelated: true,
  providerIsSme,
  providerOwnedByBeneficiary50,
  provisionMethodMet: true,
});

describe("부표1 ㉖ — 과세되는 서식은 항상 「해당 없음」", () => {
  it("C26-1 상수는 「해당 없음」(서식 원문에 적는 표기가 정해져 있지 않아 뜻이 분명한 문구)", () => {
    expect(BO_PROVIDER_EXCLUSION_NONE).toBe("해당 없음");
  });

  // 현행(2024) · 2016 시행본 시기 — 2017.2.7. 전에는 ⑧ 제외를 판정하지 않아 확인 필요로 막는다
  it.each(["2024-12-31", "2016-12-31"])("C26-2 %s 종료 — 제공법인 중소기업·수혜법인 50% 보유 입력 4조합 중 둘 다 꺼진 경우만 과세", (end) => {
    const applied = ([false, true] as const).flatMap((sme) =>
      ([false, true] as const).map((o50) => ({ sme, o50, applied: calcBusinessOpportunityGift(input(end, sme, o50)).applied })),
    );
    expect(applied).toEqual([
      { sme: false, o50: false, applied: true },
      { sme: false, o50: true, applied: false },
      { sme: true, o50: false, applied: false },
      { sme: true, o50: true, applied: false },
    ]);
  });

  it("C26-3 과세되면 서식 echo(form)가 나온다 — ㉖ 상수가 쓰이는 유일한 경로", () => {
    const r = calcBusinessOpportunityGift(input("2024-12-31", false, false));
    expect(r.applied).toBe(true);
    expect(r.businessOpportunityDetail?.form).toBeTruthy();
  });
});
