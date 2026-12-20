/**
 * 세액공제 카드 — 신고세액공제 0원 사유 (2026-12-20).
 *
 * 수정 전: 조특법 특례 공제(specialTreatmentCredit > 0) + 신고세액공제 0원이면 상속세에서도
 *   「조특법 §30의5⑪ — 창업자금 증여세 과세특례 선택 시 신고세액공제 배제」를 보였다. 이 배제는 증여세 신고에만 있고,
 *   상속세 0원은 기한 후 신고·신고분 세액 없음 때문이다.
 * 수정 후: 엔진 breakdown의 사유 단계(calcFilingCredit 라벨 · 증여 특례 배제 단계)로 사유를 밝힌다.
 */
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TaxCreditBreakdownCard, filingCreditZeroReason } from "@/components/calc/TaxCreditBreakdownCard";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { TaxCreditResult } from "@/lib/tax-engine/types/inheritance-tax-credit.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const heirs = [SP, CH];
const STARTUP: PriorGift = {
  giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 501_000_000, giftTaxBase: 1_000_000,
  priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 100_000, specialTreatmentType: "startup",
} as PriorGift;

function inherit(isFiledOnTime: boolean) {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: [
      { id: "c", category: "cash", name: "현금", marketValue: 3_000_000_000, heirAllocations: [{ heirId: "sp", amount: 3_000_000_000 }] },
    ] as EstateItem[],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [STARTUP],
    heirs,
    deductionInput: { heirs },
    creditInput: { priorGifts: [STARTUP], isFiledOnTime },
  } as InheritanceTaxInput);
}

const giftCredit = (breakdown: TaxCreditResult["breakdown"], extra: Partial<TaxCreditResult> = {}): TaxCreditResult => ({
  giftTaxCredit: 0, foreignTaxCredit: 0, shortTermReinheritCredit: 0, filingCredit: 0, specialTreatmentCredit: 5_000_000,
  totalCredit: 5_000_000, breakdown, appliedLaws: [], filingCreditBase: 10_000_000, filingCreditRate: 0.03,
  totalComputedTaxWithSurcharge: 15_000_000, ...extra,
});

describe("신고세액공제 0원 사유", () => {
  it("FZ-1: 상속세 · 특례 공제 + 기한 후 신고 → 「법정신고기한 내에 신고하지 않음」 · §30의5⑪ 문구 없음", () => {
    const r = inherit(false);
    expect(r.creditDetail.specialTreatmentCredit).toBe(100_000);
    expect(r.creditDetail.filingCredit).toBe(0);
    const reason = filingCreditZeroReason(r.creditDetail, true)!;
    expect(reason).toContain("법정신고기한 내에 신고하지 않음");
    expect(reason).not.toContain("§30의5");

    render(
      <TaxCreditBreakdownCard
        credit={r.creditDetail}
        taxBeforeCredit={r.creditDetail.totalComputedTaxWithSurcharge ?? r.computedTax}
        computedTax={r.computedTax}
        isInheritance
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /신고세액공제/ }));
    expect(screen.getByText(/법정신고기한 내에 신고하지 않음/)).toBeTruthy();
    expect(screen.queryByText(/§30의5⑪/)).toBeNull();
  });

  it("FZ-2: 상속세 · 특례 공제 + 기한 내 신고 → 신고세액공제 > 0 · 사유 없음(일반 산식)", () => {
    const r = inherit(true);
    expect(r.creditDetail.filingCredit).toBeGreaterThan(0);
    expect(filingCreditZeroReason(r.creditDetail, true)).toBeNull();
  });

  it("FZ-3: 상속세에서는 증여 특례 배제 단계가 있어도 그 사유를 쓰지 않는다", () => {
    const c = giftCredit([
      { label: `${TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT} 적용 — 신고세액공제 배제`, amount: 0, lawRef: TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT },
      { label: "신고세액공제 — 공제 기준세액 없음", amount: 0, lawRef: TAX_CREDIT.FILING_CREDIT },
    ]);
    expect(filingCreditZeroReason(c, true)).toBe("신고세액공제 = 0 (공제할 신고분 세액이 없음)");
  });

  it("FZ-4: 증여세 · 특례 배제 단계(엔진 라벨) → 배제 항 인용 사유", () => {
    const c = giftCredit([
      { label: "신고세액공제 — 법정기한 내 미신고", amount: 0, lawRef: TAX_CREDIT.FILING_CREDIT },
      { label: `${TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT} 적용 — 신고세액공제 배제`, amount: 0, lawRef: TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT },
    ]);
    const reason = filingCreditZeroReason(c, false)!;
    expect(reason).toContain(`${TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT} — 창업자금·가업승계 증여세 과세특례`);
  });

  it("FZ-5: 증여세 · 특례인데 기한 후 신고(배제 단계 없음) → 미신고 사유", () => {
    const c = giftCredit([{ label: "신고세액공제 — 법정기한 내 미신고", amount: 0, lawRef: TAX_CREDIT.FILING_CREDIT }]);
    expect(filingCreditZeroReason(c, false)).toContain("법정신고기한 내에 신고하지 않음");
  });

  it("FZ-6: 같은 lawRef(§30의5⑩)의 특례 공제 단계는 배제 사유로 오인하지 않는다", () => {
    const c = giftCredit([
      { label: "조특법 §30의5⑩ 특례 증여세액 직접 공제", amount: 5_000_000, lawRef: TAX_CREDIT.STARTUP_FUND_NO_FILING_CREDIT_PRE_2023 },
      { label: "신고세액공제 — 법정기한 내 미신고", amount: 0, lawRef: TAX_CREDIT.FILING_CREDIT },
    ]);
    expect(filingCreditZeroReason(c, false)).toContain("법정신고기한 내에 신고하지 않음");
  });
});
