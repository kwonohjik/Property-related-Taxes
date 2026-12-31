/**
 * 별지 제9호 리뷰 N-67 — 비과세·불산입 설명을 법문대로 · §12 5호·7호 선택지.
 * KoreanLaw 상증법 §12(현행·2016.1.1. 시행본) · 상증령 §8①④⑤(2015.6.4.·2019.2.12.·현행 시행본) 실독.
 */
import { describe, it, expect } from "vitest";
import { findExemptionRuleById, getExemptionRulesByCategory, getExemptionTreatment } from "@/lib/tax-engine/exemption-rules";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { resolveExemptField } from "@/lib/calc/besshi-buppyo-2-data";
import { exemptFinancialNotice } from "@/lib/tax-engine/deductions/financial-deduction-notices";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const textOf = (id: string) => {
  const r = findExemptionRuleById(id)!;
  return [r.description, ...r.requirements, ...r.exclusions].join(" / ");
};

describe("N-67 설명 — 법문 표현", () => {
  it("1호 — 공공단체(상증령 §8①), 「법정기부금 단체」 아님", () => {
    const t = textOf("inh_state_bequest");
    expect(t).not.toContain("법정기부금");
    expect(t).not.toContain("공공기관");
    expect(t).toContain("지방자치단체조합");
    expect(t).toContain("공공도서관·공공박물관");
  });

  it("6호 — 「장애인이 직접 사용」 아님, 불우한 자를 돕기 위한 유증(상증령 §8⑤)", () => {
    const t = textOf("inh_disaster_relief");
    expect(t).not.toContain("장애인");
    expect(t).toContain("사회통념상 인정되는 이재구호금품");
    expect(t).toContain("불우한 자를 돕기 위하여 유증한 재산");
  });

  it("4호 — 「정당법」", () => {
    const t = textOf("inh_political_party");
    expect(t).not.toContain("정치자금법");
    expect(t).toContain("「정당법」에 따른 정당");
  });

  it("§16① — 신고기한까지 출연 요건", () => {
    const t = textOf("inh_public_interest");
    expect(t).toContain("신고기한");
    expect(t).not.toContain("열거");
    expect(t).not.toContain("성실공익");
  });
});

describe("§12 5호·7호 선택지", () => {
  const HEIRS = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true }] as Heir[];
  const land = { id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000 } as EstateItem;
  const run = (ruleId?: string) =>
    calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-01", estateItems: [land], funeralExpense: 0, funeralIncludesBongan: false,
      debts: 0, preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, deathDate: "2026-06-01" },
      creditInput: { isFiledOnTime: true },
      ...(ruleId ? { exemptions: [{ ruleId, claimedAmount: 1_000_000_000 }] } : {}),
    } as InheritanceTaxInput);

  it.each(["inh_welfare_fund_bequest", "inh_state_donation"])("%s — 전액 비과세(§12), 부표 ⑯·㉑ 기타", (id) => {
    const rule = findExemptionRuleById(id)!;
    expect(rule.lawRef).toBe("상증법 §12");
    expect(rule.limitType).toBe("unlimited");
    expect(getExemptionTreatment(rule)).toBe("non_taxable");
    expect(getExemptionRulesByCategory("inheritance")).toContain(rule);
    expect(resolveExemptField(id)).toBe("nonTaxableOther");
    expect(run(id).exemptAmount).toBe(1_000_000_000);
    expect(exemptFinancialNotice([{ ruleId: id, amount: 100 }])).toContain("금융재산");
  });

  it("5호 — 공동근로복지기금은 2019.2.12. 이후, 7호 — 상속인이 신고기한까지", () => {
    expect(textOf("inh_welfare_fund_bequest")).toContain("사내근로복지기금");
    expect(textOf("inh_welfare_fund_bequest")).toContain("2019.2.12.");
    expect(textOf("inh_state_donation")).toContain("상속인이 상속재산 중");
    expect(textOf("inh_state_donation")).toContain("신고기한까지");
  });

  it("실측 — 30억 · 자녀 1 · 10억 적용 전/후", () => {
    const none = run();
    const donated = run("inh_state_donation");
    console.log("none", none.taxableEstateValue, none.computedTax, none.finalTax, "donated", donated.taxableEstateValue, donated.computedTax, donated.finalTax);
    expect(donated.finalTax).toBeLessThan(none.finalTax);
  });
});
