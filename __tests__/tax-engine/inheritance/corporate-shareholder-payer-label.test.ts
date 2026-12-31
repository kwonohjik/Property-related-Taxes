/**
 * 영리법인 면제분 납부세액의 납부의무자 문구 — 2026.1.1. 이후 상속개시분은 배우자 2종이 더해진다(§3의2②,
 * 법률 제21219호 부칙 §2). 화면 요약·PDF 계산 내역이 같은 시기표를 따른다.
 */
import { describe, it, expect } from "vitest";
import { corporateShareholderPayersPhrase } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

describe("corporateShareholderPayersPhrase", () => {
  it.each([
    ["2025-12-31", "상속인·직계비속"],
    ["2026-01-01", "상속인·직계비속과 그 배우자"],
    [undefined, "상속인·직계비속과 그 배우자"],
  ])("%s → %s", (d, phrase) => {
    expect(corporateShareholderPayersPhrase(d)).toBe(phrase);
  });
});

describe("PDF 계산 내역 ㊱ 행", () => {
  const rowLabel = (appliedLawDate: string) =>
    buildInheritanceSummaryRows({
      appliedLawDate,
      finalTax: 0,
      totalDeduction: 0,
      totalTaxCredit: 0,
      generationSkipSurcharge: 0,
      heirAllocationResult: { perHeir: { c: { corporateBequestExemption: 89_000_000 } } },
      corporateExemption: {
        amount: 89_000_000,
        breakdown: [],
        perCorporateBreakdown: [
          {
            corporateId: "c",
            inheritedAmount: 500_000_000,
            exemptionAmount: 89_000_000,
            tenPercentBaseline: 50_000_000,
            shareholderPayments: [{ shareholderId: "s", shareRatio: 0.4, paymentAmount: 15_600_000 }],
          },
        ],
      },
    } as unknown as InheritanceTaxResult).find((r) => r.label.includes("별지9호 ㊱"))?.label;

  it("2025 개시분은 배우자를 적지 않고, 2026 개시분은 적는다", () => {
    expect(rowLabel("2025-06-01")).toBe("면제분 납부세액 — 영리법인 주주인 상속인·직계비속 별도 납부 (별지9호 ㊱)");
    expect(rowLabel("2026-06-01")).toBe(
      "면제분 납부세액 — 영리법인 주주인 상속인·직계비속과 그 배우자 별도 납부 (별지9호 ㊱)",
    );
  });
});
