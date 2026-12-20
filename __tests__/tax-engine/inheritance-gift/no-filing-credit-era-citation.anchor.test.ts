/**
 * 조특법 §30의5 신고세액공제(§69②) 배제 항 — 증여일 시행본 번호 anchor
 *
 * 항 번호(2026-12-20 KoreanLaw MCP 실독): 2006.1.1. 신설본(efYd 20070101 MST 76552)부터 2022.12.31.까지 ⑩,
 * 2023.1.1.(법률 제19199호)부터 ⑪. 가업승계 준용 항: 2019.12.31.까지 §30의6③ · 2020.1.1.~2023.12.31. ④ · 2024.1.1.부터 ⑤.
 * 2026-12-20 전에는 엔진 배제 단계(calcGiftTaxCredits)가 증여일과 관계없이 ⑪을 인용했다.
 */

import { describe, it, expect } from "vitest";
import { calcGiftTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { startupNoFilingCreditCitation } from "@/lib/tax-engine/special-treatment-citation";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";

function exclusionStep(type: "startup" | "family_business", giftDate: string) {
  const result = calcGiftTaxCredits({
    creditInput: {
      specialTreatment: type,
      startupInvestmentCompleted: true,
      isFiledOnTime: true,
    },
    computedTax: 340_000_000,
    generationSkipSurcharge: 0,
    giftDate,
    giftAmount: 2_000_000_000,
  });
  expect(result.specialTreatmentCredit).toBeGreaterThan(0);
  expect(result.filingCredit).toBe(0);
  const step = result.breakdown.find((s) => s.label.endsWith("신고세액공제 배제"));
  expect(step).toBeDefined();
  return step!;
}

describe("startupNoFilingCreditCitation — 증여일 경계", () => {
  it("2022-12-31 → ⑩ · 2023-01-01 → ⑪ · 날짜 없음 → 현행 ⑪", () => {
    expect(startupNoFilingCreditCitation("2022-12-31")).toBe(TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT_PRE_2023);
    expect(startupNoFilingCreditCitation("2023-01-01")).toBe(TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT);
    expect(startupNoFilingCreditCitation(undefined)).toBe(TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT);
    expect(TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT_PRE_2023).toBe("조특법 §30의5⑩");
    expect(TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT).toBe("조특법 §30의5⑪");
  });
});

describe("calcGiftTaxCredits 신고세액공제 배제 단계 — 증여일 시행본 항", () => {
  it("창업자금 2022-12-31 증여 → 라벨·lawRef·note 모두 ⑩ (⑪ 없음)", () => {
    const step = exclusionStep("startup", "2022-12-31");
    expect(step.lawRef).toBe("조특법 §30의5⑩");
    expect(step.label).toBe("조특법 §30의5⑩ 적용 — 신고세액공제 배제");
    expect(step.note).toContain("조특법 §30의5⑩");
    expect(step.note).not.toContain("§30의5⑪");
    expect(step.note).not.toContain("가업승계");
  });

  it("창업자금 2023-01-01 증여 → ⑪", () => {
    const step = exclusionStep("startup", "2023-01-01");
    expect(step.lawRef).toBe("조특법 §30의5⑪");
    expect(step.note).toContain("조특법 §30의5⑪");
  });

  it("가업승계 2021-06-01 증여 → ⑩ + §30의6④ 준용", () => {
    const step = exclusionStep("family_business", "2021-06-01");
    expect(step.lawRef).toBe("조특법 §30의5⑩");
    expect(step.note).toContain("가업승계는 조특법 §30의6④ 준용");
  });

  it("가업승계 2019-06-01 증여 → ⑩ + §30의6③ 준용", () => {
    const step = exclusionStep("family_business", "2019-06-01");
    expect(step.lawRef).toBe("조특법 §30의5⑩");
    expect(step.note).toContain("가업승계는 조특법 §30의6③ 준용");
  });

  it("가업승계 2023-06-01 증여 → ⑪ + §30의6④ 준용(2023 시행본 ④ ⑧~⑬)", () => {
    const step = exclusionStep("family_business", "2023-06-01");
    expect(step.lawRef).toBe("조특법 §30의5⑪");
    expect(step.note).toContain("가업승계는 조특법 §30의6④ 준용");
  });

  it("가업승계 2024-06-01 증여 → ⑪ + §30의6⑤ 준용", () => {
    const step = exclusionStep("family_business", "2024-06-01");
    expect(step.lawRef).toBe("조특법 §30의5⑪");
    expect(step.note).toContain("가업승계는 조특법 §30의6⑤ 준용");
  });
});
