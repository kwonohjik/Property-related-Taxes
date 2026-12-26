/**
 * Anchor — RO2612 X-deadline 리뷰 반영: 2009.1.1. 전 상속개시 신고기한(§67①)을 §23 재해손실공제·가업상속
 * 신고기한도 쓰고, §70② 분납 신설(2001.1.1.) 전 신고기한분은 엔진·별지 ㊹·⑧이 분납을 내지 않는다.
 *
 * KoreanLaw MCP 원문:
 * - MST 84177(2008.2.29. 시행본) §23① 「제67조의 규정에 의한 신고기한 이내에 … 재난으로 인하여 상속재산이
 *   멸실ㆍ훼손된 경우」 · §67① 「상속개시일부터 6월이내」.
 * - 법률 제9269호(2009.1.1. 시행) 부칙 제2조 「이 법 시행 후 최초로 상속이 개시되거나 증여받는 분부터 적용」.
 * - 법률 제6301호(2001.1.1. 시행) 부칙 제6조 「제70조제2항 … 의 개정규정은 이 법 시행후 최초로 분납 및
 *   연부연납을 신청하는 분부터 적용한다」 — 신청 시점 기준이라 국세기본법 §5①로 늘어난 신고기한과 비교한다.
 */
import { describe, it, expect } from "vitest";
import { calcCasualtyLossDeduction } from "@/lib/tax-engine/deductions/casualty-loss-deduction";
import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business-autoderive";
import {
  filingDeadlineIsoFrom,
  isSplitPaymentBeforeEnactment,
} from "@/lib/tax-engine/inheritance-gift-filing-era";
import {
  calcInstallmentSplit,
  isInstallmentSplitEligible,
} from "@/lib/tax-engine/credits/installment-split";
import { getGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceSplitPaymentFilingAmount } from "@/lib/calc/inheritance-split-payment";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { casualtyLossIssues } from "@/lib/calc/casualty-loss-input-issues";
import { giftInstallmentError } from "@/lib/calc/gift-installment";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const LOSS = { items: [{ estateItemId: "m", lossValue: 100_000_000 }], disasterType: "fire" as const, disasterDate: "2008-12-20" };

describe("§23 재해손실공제 — 2009.1.1. 전 개시는 「상속개시일부터 6월」 신고기한", () => {
  it("[C-2008] 2008-06-10 개시 · 2008-12-20 재난 → 신고기한(2008-12-10) 밖 → 공제 0", () => {
    const r = calcCasualtyLossDeduction({ ...LOSS }, "2008-06-10");
    expect(r.deduction).toBe(0);
    expect(r.detail?.isWithinFilingDeadline).toBe(false);
  });

  it("[C-2008-IN] 2008-06-10 개시 · 2008-12-10 재난(기한 당일) → 공제 1억", () => {
    expect(calcCasualtyLossDeduction({ ...LOSS, disasterDate: "2008-12-10" }, "2008-06-10").deduction).toBe(100_000_000);
  });

  it("[C-2008-NR] 비거주자(§67④ 9월) 2008-06-10 개시 · 2009-03-10 재난 → 공제 · 2009-03-11 → 0", () => {
    expect(calcCasualtyLossDeduction({ ...LOSS, disasterDate: "2009-03-10" }, "2008-06-10", 9).deduction).toBe(100_000_000);
    expect(calcCasualtyLossDeduction({ ...LOSS, disasterDate: "2009-03-11" }, "2008-06-10", 9).deduction).toBe(0);
  });

  it("[C-2024] 2009 이후 개시는 그대로 — 2024-03-15 개시 · 2024-09-30 재난 → 공제 · 2024-10-01 → 0", () => {
    expect(calcCasualtyLossDeduction({ ...LOSS, disasterDate: "2024-09-30" }, "2024-03-15").deduction).toBe(100_000_000);
    expect(calcCasualtyLossDeduction({ ...LOSS, disasterDate: "2024-10-01" }, "2024-03-15").deduction).toBe(0);
  });

  const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
  const inhInput = (deathDate: string, disasterDate: string) =>
    ({
      decedentType: "resident",
      deathDate,
      estateItems: [{ id: "m", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
      debts: 0,
      preGiftsWithin10Years: [],
      heirs: [H],
      deductionInput: { heirs: [H], casualtyLoss: { ...LOSS, disasterDate } },
      creditInput: { isFiledOnTime: true },
    }) as unknown as InheritanceTaxInput;

  // ⑧은 2016.1.1. 전 상속을 먼저 막는다 — 2008 기한은 ⑧·⑫ 공용 술어 직접 호출로 고정한다
  it("[C-FE8] ⑧·⑫ 술어도 같은 기한 — 2008-06-10 개시 · 2008-12-20 재난 차단(신고기한 2008-12-10)", () => {
    const issues = (deathDate: string, disasterDate: string) => {
      const i = inhInput(deathDate, disasterDate);
      return casualtyLossIssues(i.deductionInput.casualtyLoss, i).map((x) => x.message);
    };
    expect(issues("2008-06-10", "2008-12-20")).toEqual(["§23 요건: 신고기한(2008-12-10) 이내 발생한 재난이어야 합니다."]);
    expect(issues("2008-06-10", "2008-12-10")).toEqual([]);
    expect(validateInheritanceTaxInput(inhInput("2024-03-15", "2024-09-30"))).toBeNull();
  });
});

describe("가업상속 신고기한(calcInheritanceFilingDeadline) — 같은 시기 구분", () => {
  it("[FB-2008] 2008-06-10 개시 → 2008-12-10 · [FB-2024] 2024-03-15 → 2024-09-30(불변)", () => {
    expect(calcInheritanceFilingDeadline("2008-06-10")).toBe("2008-12-10");
    expect(calcInheritanceFilingDeadline("2024-03-15")).toBe("2024-09-30");
    expect(filingDeadlineIsoFrom("2008-06-10", 6)).toBe("2008-12-10");
  });
});

describe("§70② 분납 신설 전 — 술어 isSplitPaymentBeforeEnactment (§5① 연장된 신고기한 기준)", () => {
  it("[S-EDGE] 2000-12-31(일) 기한 → §5① 연장으로 2001년 → 분납 신청 가능", () => {
    expect(isSplitPaymentBeforeEnactment("2000-12-31")).toBe(false);
    expect(getGiftFilingDueDates("2000-09-30")).toEqual({ filing: "2000-12-31", installment: "2001-02-14" });
  });

  it("[S-SAT] 2000-12-30(토) 기한 → 2006.4.28. 전이라 토요일 연장 없음 → 분납 없음", () => {
    expect(isSplitPaymentBeforeEnactment("2000-12-30")).toBe(true);
  });

  it("[S-NONE] 2000-09-10 기한 → 분납 없음 · 2001-01-01 → 가능 · 빈 값 → 판정 안 함", () => {
    expect(isSplitPaymentBeforeEnactment("2000-09-10")).toBe(true);
    expect(isSplitPaymentBeforeEnactment("2001-01-01")).toBe(false);
    expect(isSplitPaymentBeforeEnactment("")).toBe(false);
    expect(isSplitPaymentBeforeEnactment(undefined)).toBe(false);
  });

  it("[S-ELIG] 화면 술어 isInstallmentSplitEligible(세액, 신고기한) — 신설 전이면 false", () => {
    expect(isInstallmentSplitEligible(50_000_000, "2000-09-10")).toBe(false);
    expect(isInstallmentSplitEligible(50_000_000, "2001-01-01")).toBe(true);
    expect(isInstallmentSplitEligible(50_000_000)).toBe(true);
  });

  it("[S-ENGINE] calcInstallmentSplit — 신설 전 신고기한이면 분납 미적용", () => {
    const r = calcInstallmentSplit({ payableTax: 50_000_000, applyInstallmentSplit: true, filingDeadline: "2000-09-10" });
    expect(r.applied).toBe(false);
    expect(r.eligible).toBe(false);
    expect(r.secondPayment).toBe(0);
    const ok = calcInstallmentSplit({ payableTax: 50_000_000, applyInstallmentSplit: true, filingDeadline: "2001-01-01" });
    expect(ok.secondPayment).toBe(25_000_000);
  });
});

describe("§70② 분납 신설 전 — 상속 별지9호 ㊹·⑧", () => {
  const slice = (deathDate: string) => ({
    installmentEnabled: false,
    splitPaymentEnabled: true,
    splitPaymentAmount: "",
    deathDate,
    decedentType: "resident" as const, foreignAddressHeir: undefined,
  });

  it("[S-INH-44] 1999-03-15 개시(신고기한 1999-09-15) → ㊹ 없음 · 2024 개시 → 50%", () => {
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, slice("1999-03-15"))).toBeUndefined();
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, slice("2024-03-15"))).toBe(25_000_000);
  });

  it("[S-INH-FE8] 4단계 분납 토글 ON + 1999-03-15 개시 → 차단 · 2024 개시 → 통과", () => {
    const pre = collectStepErrors(4, { ...INH_INITIAL_FORM, deathDate: "1999-03-15", splitPaymentEnabled: true });
    expect(pre.some((e) => e.includes("2001. 1. 1. 전"))).toBe(true);
    const post = collectStepErrors(4, { ...INH_INITIAL_FORM, deathDate: "2024-03-15", splitPaymentEnabled: true });
    expect(post.some((e) => e.includes("2001. 1. 1. 전"))).toBe(false);
  });
});

describe("§70② 분납 신설 전 — 증여 엔진 cashDeferred(별지10호 (52))·⑧", () => {
  const gift = (giftDate: string): GiftTaxInput => ({
    giftDate,
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
    applyInstallmentSplit: true,
  });

  it("[S-GIFT-ENGINE] 2000-06-10 증여(신고기한 2000-09-10) → cashDeferred 0 · 2024-06-10 → 분납액 > 0", () => {
    expect(calcGiftTax(gift("2000-06-10")).cashDeferred ?? 0).toBe(0);
    expect(calcGiftTax(gift("2024-06-10")).cashDeferred ?? 0).toBeGreaterThan(0);
  });

  it("[S-GIFT-FE8] 분납 토글 ON + 2000-06-10 증여 → 차단 · 2024 → 통과", () => {
    const base = {
      statutoryDeadline: undefined,
      specialTreatment: "",
      donor: "father" as const,
      installmentEnabled: false,
      installmentYears: "5",
      installmentPermitDate: "",
      installmentFutureRate: "3.5",
      splitPaymentEnabled: true,
    };
    expect(giftInstallmentError({ ...base, giftDate: "2000-06-10" }, [])).toContain("2001. 1. 1. 전");
    expect(giftInstallmentError({ ...base, giftDate: "2024-06-10" }, [])).toBeNull();
  });
});
