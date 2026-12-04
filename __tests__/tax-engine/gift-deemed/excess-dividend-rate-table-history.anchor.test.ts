/**
 * §41의2 소득세 상당액 — 시기별 율표(「상속세 및 증여세법 시행규칙」 §10의3)와 종합과세 세율(「소득세법」 §55①)
 * - 2016년: 기획재정부령 제557호(2016.3.21.) 4구간
 * - 2017년: 제605호(2017.3.10.) 5구간 — 부칙 §3: 2017.1.1. 이후 증여받는 경우에도 적용
 * - 2018년~: 제658호(2018.3.19.) 6구간 — 부칙 §2: 2018.1.1. 이후 증여받는 경우에도 적용
 * - 2021.3.16.~: 제832호 7구간(10억 초과 45%) — 부칙에 소급 적용례 없음(공포일 시행)
 * - 2024.3.22.~: 제1049호 7구간(5,760만) — 부칙에 소급 적용례 없음
 *
 * 종전에는 2016·2017년 배당에 2018년 6구간 율표를, 2021.3.16.~2024.3.21. 배당에도 6구간 율표를 적용했고,
 * 종합과세 세율은 2016·2017년과 2023년 이후가 법령과 달랐다.
 */
import { describe, it, expect } from "vitest";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import {
  applyExcessDividendRateTable,
  resolveExcessDividendRateTable,
  COMPREHENSIVE_INCOME_TAX_BRACKETS_HISTORY,
} from "@/lib/tax-engine/data/gift-deemed-rates";

/** 최대주주 50%(배당 0) · 특수관계인 50%(실수령) → 초과배당금액 = 실수령 ÷ 2 */
const run = (date: string, excess: number) =>
  calcExcessDividendGift({
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: excess * 2 },
    ],
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext: { donorRelationship: "lineal_ascendant_adult" },
  });

const equivalent = (date: string, amount: number) =>
  applyExcessDividendRateTable(amount, resolveExcessDividendRateTable(new Date(date)));

describe("§41의2 소득세 상당액 — 시기별 율표", () => {
  it.each([
    ["2016-12-31", 52_200_000, 7_308_000],
    ["2016-12-31", 88_000_000, 15_902_000],
    ["2016-12-31", 400_000_000, 132_600_000],
    ["2016-12-31", 1_000_000_000, 360_600_000],
    ["2017-01-01", 400_000_000, 132_600_000],
    ["2017-01-01", 500_000_000, 170_600_000],
    ["2017-12-31", 1_000_000_000, 370_600_000],
    ["2018-01-01", 400_000_000, 134_600_000],
    ["2018-01-01", 1_000_000_000, 384_600_000],
    ["2021-03-15", 2_000_000_000, 804_600_000],
    ["2021-03-16", 1_000_000_000, 384_600_000],
    ["2021-03-16", 2_000_000_000, 834_600_000],
    ["2024-03-21", 2_000_000_000, 834_600_000],
    ["2024-03-22", 2_000_000_000, 834_060_000],
  ])("%s 배당 %i → %i", (date, amount, expected) => {
    expect(equivalent(date, amount)).toBe(expected);
  });

  // 초과배당 100억: 증여세 99.5억×50%−4.6억 = 4,515,000,000
  it.each([
    ["2016-06-01", "4bracket_2016", 3_780_600_000, 734_400_000],
    ["2017-06-01", "5bracket_2017", 3_970_600_000, 544_400_000],
    ["2018-06-01", "6bracket_2018", 4_164_600_000, 350_400_000],
  ])("%s 배당 100억 → %s · 소득세 상당액 %i · 공제 후 %i", (date, set, incomeTax, finalTax) => {
    const d = run(date, 10_000_000_000).excessDividendDetail;
    expect(d?.appliedRateTableSet).toBe(set);
    expect(d?.incomeTaxEquivalent).toBe(incomeTax);
    expect(d?.legacyCredit?.finalTax).toBe(finalTax);
  });

  it.each([
    ["2021-03-15", "6bracket_2018"],
    ["2021-03-16", "7bracket_2021"],
    ["2024-03-21", "7bracket_2021"],
    ["2024-03-22", "7bracket_2024"],
  ])("%s 배당 → %s", (date, set) => {
    expect(run(date, 2_000_000_000).excessDividendDetail?.appliedRateTableSet).toBe(set);
  });

  // 제557호 부칙 §2는 「이 규칙 시행(2016.3.21.) 이후 증여받는 경우부터」 — 그 전 2016년분은 확인 필요 고지
  it.each([
    ["2016-01-01", true],
    ["2016-03-20", true],
    ["2016-03-21", undefined],
    ["2017-01-01", undefined],
  ])("%s → 시행규칙 시행 전 고지 %s", (date, flag) => {
    expect(run(date, 10_000_000_000).excessDividendDetail?.rateTableBeforeRuleEffective).toBe(flag);
  });
});

describe("§41의2 종합과세 확정 — 초과배당 발생 연도의 「소득세법」 §55① 세율", () => {
  const comprehensive = (date: string, base: number, excess: number) =>
    calcExcessDividendGift({
      shareholders: [
        { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
        { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: excess * 2 },
      ],
      // 2020.12.31. 이전 배당은 종합과세 확정 모드가 없다 — 그 연도 세율표는 귀속연도 입력으로 닿는다
      dividendDate: new Date(date < "2021-01-01" ? "2021-06-30" : date),
      incomeTaxYear: Number(date.slice(0, 4)),
      incomeTaxMode: "comprehensive",
      comprehensiveTaxBase: base,
      giftTaxContext: { donorRelationship: "lineal_ascendant_adult" },
    }).excessDividendDetail?.incomeTaxEquivalent;

  it.each([
    // 과세표준 10억 · 초과배당 8억 (ⓐ(10억) − ⓑ(2억))
    ["2016-06-30", 1_000_000_000, 800_000_000, 304_000_000], // 1.5억 초과 38%
    ["2017-06-30", 1_000_000_000, 800_000_000, 314_000_000], // 5억 초과 40%
    ["2018-06-30", 1_000_000_000, 800_000_000, 328_000_000], // 3억 초과 40% · 5억 초과 42%
    ["2020-06-30", 2_000_000_000, 1_800_000_000, 748_000_000], // 10억 구간 없음
    ["2021-06-30", 2_000_000_000, 1_800_000_000, 778_000_000], // 10억 초과 45%
    // 과세표준 2억 · 초과배당 1.7억 (ⓐ(2억) − ⓑ(3천만))
    ["2022-12-31", 200_000_000, 170_000_000, 53_180_000], // 1,200만·4,600만 구간
    ["2023-01-01", 200_000_000, 170_000_000, 52_820_000], // 1,400만·5,000만 구간
    ["2025-06-30", 200_000_000, 170_000_000, 52_820_000],
  ])("%s · 과세표준 %i · 초과배당 %i → %i", (date, base, excess, expected) => {
    expect(comprehensive(date, base, excess)).toBe(expected);
  });

  // 각 연도 표의 누진공제가 조문의 누계세액과 이어지는지 — 구간 경계에서 값이 튀면 표 오타다
  it("연도별 세율표는 구간 경계에서 연속", () => {
    for (const { brackets } of COMPREHENSIVE_INCOME_TAX_BRACKETS_HISTORY) {
      for (let i = 0; i < brackets.length - 1; i++) {
        const max = brackets[i].max!;
        const left = Math.round(max * brackets[i].rate) - brackets[i].deduction;
        const right = Math.round(max * brackets[i + 1].rate) - brackets[i + 1].deduction;
        expect(right).toBe(left);
      }
    }
  });
});
