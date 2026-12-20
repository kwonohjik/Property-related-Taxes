/**
 * anchor: 상속세 경로의 조특법 특례(창업자금 §30의5·가업승계 §30의6) 조문 인용 — 상속개시일 시행본 항 번호.
 *
 * 연혁(2026-12-20 KoreanLaw MCP 실독):
 *   - §30의5 기간 무관 가산·§24 3호 제외: 2006.1.1.(MST 72568)·2007.1.1.(MST 76552)·2008~2022.12.31. ⑧ → 2023.1.1. ⑨
 *   - §30의5 §28② 배제 공제·비환급: 같은 기간 ⑨ → 2023.1.1. ⑩
 *   - §30의6 준용 항: 2019.12.31.까지 ③ · 2020.1.1.~2023.12.31. ④ · 2024.1.1. ⑤
 * 종전: 엔진 breakdown·결과 카드·입력 화면이 상속개시일과 관계없이 현행 ⑨·⑩·⑤를 표시했다.
 */
import { describe, it, expect } from "vitest";
import {
  startupAggregationCitation,
  startupTaxCreditCitation,
  familyBusinessAppliesStartupCitation,
  specialCreditCitation,
  specialAggregationCitation,
} from "@/lib/tax-engine/special-treatment-citation";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

describe("헬퍼 — 경계일별 항 번호", () => {
  it.each([
    // deathDate, §30의5 가산, §30의5 공제, §30의6 준용
    ["2007-06-01", "조특법 §30의5⑧", "조특법 §30의5⑨", "조특법 §30의6③"],
    ["2019-12-31", "조특법 §30의5⑧", "조특법 §30의5⑨", "조특법 §30의6③"],
    ["2020-01-01", "조특법 §30의5⑧", "조특법 §30의5⑨", "조특법 §30의6④"],
    ["2022-12-31", "조특법 §30의5⑧", "조특법 §30의5⑨", "조특법 §30의6④"],
    ["2023-01-01", "조특법 §30의5⑨", "조특법 §30의5⑩", "조특법 §30의6④"],
    ["2023-12-31", "조특법 §30의5⑨", "조특법 §30의5⑩", "조특법 §30의6④"],
    ["2024-01-01", "조특법 §30의5⑨", "조특법 §30의5⑩", "조특법 §30의6⑤"],
  ])("상속개시 %s → 가산 %s · 공제 %s · 준용 %s", (d, agg, credit, fb) => {
    expect(startupAggregationCitation(d)).toBe(agg);
    expect(startupTaxCreditCitation(d)).toBe(credit);
    expect(familyBusinessAppliesStartupCitation(d)).toBe(fb);
  });

  it("상속개시일 미입력(undefined·빈 문자열) → 현행 번호", () => {
    for (const d of [undefined, ""]) {
      expect(startupAggregationCitation(d)).toBe("조특법 §30의5⑨");
      expect(startupTaxCreditCitation(d)).toBe("조특법 §30의5⑩");
      expect(familyBusinessAppliesStartupCitation(d)).toBe("조특법 §30의6⑤");
    }
  });

  it("조합 문구 — 공제(후단)·가산", () => {
    expect(specialCreditCitation("2022-12-31", "후단")).toBe("조특법 §30의5⑨ 후단, 가업승계는 조특법 §30의6④ 준용");
    expect(specialCreditCitation("2026-06-01")).toBe("조특법 §30의5⑩, 가업승계는 조특법 §30의6⑤ 준용");
    expect(specialAggregationCitation("2019-12-31")).toBe("조특법 §30의5⑧, 가업승계는 조특법 §30의6③ 준용");
    expect(specialAggregationCitation("2026-06-01")).toBe("조특법 §30의5⑨, 가업승계는 조특법 §30의6⑤ 준용");
  });
});

describe("엔진 — 특례 증여세액 직접 공제 breakdown 라벨·lawRef·appliedLaws", () => {
  const prior: PriorGift = {
    giftDate: "2015-01-01",
    isHeir: true,
    giftAmount: 300_000_000,
    giftTaxPaid: 10_000_000,
    specialTreatmentType: "startup",
  };
  const run = (deathDate: string) =>
    calcInheritanceTaxCredits({
      creditInput: { isFiledOnTime: false, priorGifts: [prior] },
      computedTax: 200_000_000,
      generationSkipSurcharge: 0,
      taxableEstateValue: 1_300_000_000,
      taxBase: 800_000_000,
      deathDate,
    });

  it.each([
    ["2022-12-31", "조특법 §30의5⑨"],
    ["2023-01-01", "조특법 §30의5⑩"],
    ["2026-06-01", "조특법 §30의5⑩"],
  ])("상속개시 %s → %s 특례 증여세액 직접 공제", (deathDate, cite) => {
    const r = run(deathDate);
    expect(r.specialTreatmentCredit).toBe(10_000_000);
    const step = r.breakdown.find((s) => s.label.includes("특례 증여세액 직접 공제"));
    expect(step?.label).toBe(`${cite} 특례 증여세액 직접 공제`);
    expect(step?.lawRef).toBe(cite);
    expect(r.appliedLaws).toContain(cite);
  });

  it("2022 상속개시 — 현행 번호(⑩)가 어디에도 남지 않는다", () => {
    const r = run("2022-06-01");
    expect(JSON.stringify(r.breakdown)).not.toContain("§30의5⑩");
    expect(r.appliedLaws).not.toContain("조특법 §30의5⑩");
  });

  it("공제 제외(과세가액 5억 이하) 라벨도 상속개시일 번호", () => {
    const r = calcInheritanceTaxCredits({
      creditInput: { isFiledOnTime: false, priorGifts: [prior] },
      computedTax: 20_000_000,
      generationSkipSurcharge: 0,
      taxableEstateValue: 400_000_000,
      taxBase: 100_000_000,
      deathDate: "2021-06-01",
    });
    const step = r.breakdown.find((s) => s.label.includes("특례 증여세액 공제 제외"));
    expect(step?.label.startsWith("조특법 §30의5⑨ 특례 증여세액 공제 제외")).toBe(true);
  });
});
