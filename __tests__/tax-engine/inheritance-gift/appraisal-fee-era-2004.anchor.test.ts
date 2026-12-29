/**
 * 감정평가수수료 차감 시기 게이트 — 2004.1.1. 전 상속개시·증여분은 공제하지 않는다 (AF-ERA-1~5, 2026-12-19)
 *
 * 근거: 증여 §55①·상속 §25①2호의 감정평가수수료 차감은 법률 제7010호(2003.12.30.)로 신설됐고, 부칙 §1 「이 법은
 * 2004년 1월 1일부터 시행한다」·§2 「이 법은 이 법 시행후 상속이 개시되거나 증여하는 분부터 적용한다」
 * (MST 3242, KoreanLaw MCP 실독). 그 전 §55①(MST 51829)은 「제47조의 규정에 의한 증여세과세가액에서 제53조 및
 * 제54조의 규정에 의한 금액을 차감한 금액」, §25①은 「제18조 내지 제24조의 규정에 의한 금액을 차감한 금액」뿐이다.
 * 결함: 엔진에 시기 게이트가 없어 2003년 증여·상속에도 수수료를 뺐다(증여 1호 300만 → 결정세액 540,000원 과소).
 *
 * 기대값(손계산):
 *   증여 2003-12-31 · 직계존속 → 성년 · 감정가 토지 3억 · 1호 300만 · 기한 내 신고(2003년 신고세액공제 10%)
 *     과세가액 3억 − 증여재산공제 3천만 = 과세표준 270,000,000
 *     산출 1억 × 10% + 1.7억 × 20% = 44,000,000 − 10% 4,400,000 = 39,600,000
 *   2004-01-01 같은 입력: 과세표준 267,000,000 → 산출 43,400,000 − 4,340,000 = 39,060,000
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcAggregationExcludedStream } from "@/lib/tax-engine/gift-aggregation-excluded-stream";
import { DEFAULT_INHERITANCE_GIFT_BRACKETS } from "@/lib/tax-engine/inheritance-gift-common";
import { appraisalFeePreEraNotice } from "@/lib/tax-engine/deductions/appraisal-fee-deduction";
import { visibleCreditItems } from "@/lib/calc/gift-credit-checklist";
import type { GiftCreditFormSlice } from "@/lib/calc/gift-credit-checklist";
import { isAppraisalFeeChipVisible } from "@/lib/calc/inheritance-deduction-checklist";
import type { ChecklistFormSlice } from "@/lib/calc/inheritance-deduction-checklist";
import type {
  AppraisalFeeInput,
  EstateItem,
  GiftTaxInput,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const GIFT_PRE = appraisalFeePreEraNotice("gift");
const INH_PRE = appraisalFeePreEraNotice("inheritance");

const giftInput = (giftDate: string, items: unknown[], fee: AppraisalFeeInput): GiftTaxInput =>
  ({
    giftDate, donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
    appraisalFee: fee,
  }) as unknown as GiftTaxInput;
const LAND_APPR = {
  id: "l", category: "real_estate_land", name: "토지", marketValue: 300_000_000,
  valuationMethod: "appraisal", appraisalValue: 300_000_000,
};
const STOCK = { id: "s", category: "other", name: "비상장주식", marketValue: 300_000_000 };

describe("AF-ERA-1·2 증여 1호 — 2003-12-31 / 2004-01-01 경계 짝", () => {
  it("AF-ERA-1 2003-12-31: 수수료 0 · 과세표준 270,000,000 · 결정세액 39,600,000 · 시기 안내 1건", () => {
    const r = calcGiftTax(giftInput("2003-12-31", [LAND_APPR], { realEstateAppraisalFee: 3_000_000 }));
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(r.taxBase).toBe(270_000_000);
    expect(r.finalTax).toBe(39_600_000);
    expect(r.warnings.filter((w) => w === GIFT_PRE)).toHaveLength(1);
    // 공제하지 않았으므로 §20의3④ 입증서류 안내는 내지 않는다
    expect(r.warnings.some((w) => w.includes("입증서류"))).toBe(false);
  });

  it("AF-ERA-2 2004-01-01: 3,000,000 차감 · 과세표준 267,000,000 · 결정세액 39,060,000 · 시기 안내 없음", () => {
    const r = calcGiftTax(giftInput("2004-01-01", [LAND_APPR], { realEstateAppraisalFee: 3_000_000 }));
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    expect(r.taxBase).toBe(267_000_000);
    expect(r.finalTax).toBe(39_060_000);
    expect(r.warnings).not.toContain(GIFT_PRE);
  });
});

describe("AF-ERA-3 증여 2·3호도 2004.1.1. 전이면 0", () => {
  it("일반 스트림 2호 800만 · 2003-12-31 → 0 · 과세표준 270,000,000 / 2004-01-01 → 8,000,000", () => {
    const pre = calcGiftTax(giftInput("2003-12-31", [STOCK], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(pre.appraisalFeeDeduction ?? 0).toBe(0);
    expect(pre.taxBase).toBe(270_000_000);
    expect(pre.warnings).toContain(GIFT_PRE);
    const post = calcGiftTax(giftInput("2004-01-01", [STOCK], { unlistedStockAppraisalFees: [8_000_000] }));
    expect(post.appraisalFeeDeduction).toBe(8_000_000);
    expect(post.taxBase).toBe(262_000_000);
  });

  it("합산배제 스트림이 2·3호를 맡는 경로(fee23 \"all\") — 2003-12-31 → 0 / 2004-01-01 → 2호 800만 + 3호 300만", () => {
    const NOM = {
      id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000,
      isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust",
    } as unknown as EstateItem;
    const fee: AppraisalFeeInput = { unlistedStockAppraisalFees: [8_000_000], tangibleAppraisalFee: 3_000_000 };
    const run = (d: string) =>
      calcAggregationExcludedStream([NOM], giftInput(d, [NOM], fee), DEFAULT_INHERITANCE_GIFT_BRACKETS, false, "all");
    expect(run("2003-12-31").appraisalFee).toBe(0);
    expect(run("2004-01-01").appraisalFee).toBe(11_000_000);
  });
});

describe("AF-ERA-4 상속 §25①2호 — 1999·2003 / 2004 개시분", () => {
  const inhInput = (deathDate: string): InheritanceTaxInput => ({
    decedentType: "resident",
    deathDate,
    estateItems: [
      { id: "e1", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000, valuationMethod: "appraisal" },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: [{ id: "h1", relation: "child" }],
    deductionInput: { heirs: [{ id: "h1", relation: "child" }] },
    creditInput: { isFiledOnTime: false },
    appraisalFee: { realEstateAppraisalFee: 5_000_000 },
  });

  it("2003-12-31 · 1999-06-01: 수수료 0 · 시기 안내 / 2004-01-01: 5,000,000 차감 → 과세표준 차이 정확히 5,000,000", () => {
    const pre = calcInheritanceTax(inhInput("2003-12-31"));
    const old = calcInheritanceTax(inhInput("1999-06-01"));
    const post = calcInheritanceTax(inhInput("2004-01-01"));
    for (const r of [pre, old]) {
      expect(r.appraisalFeeDeduction ?? 0).toBe(0);
      expect(r.warnings.filter((w) => w === INH_PRE)).toHaveLength(1);
      expect(r.warnings.some((w) => w.includes("입증서류"))).toBe(false);
    }
    expect(post.appraisalFeeDeduction).toBe(5_000_000);
    expect(post.warnings).not.toContain(INH_PRE);
    // 2003-12-31과 2004-01-01은 그 밖의 공제·과세가액이 같다 — 과세표준 차이는 수수료만
    expect(pre.taxBase - post.taxBase).toBe(5_000_000);
    // 손계산(신고세액공제 없음): 1,495,000,000 → 1천만 + 8천만 + 1.5억 + 4.95억 × 40% = 438,000,000
    //                          1,490,000,000 → 1천만 + 8천만 + 1.5억 + 4.9억 × 40% = 436,000,000
    expect([pre.taxBase, pre.finalTax]).toEqual([1_495_000_000, 438_000_000]);
    expect([old.taxBase, old.finalTax]).toEqual([1_495_000_000, 438_000_000]);
    expect([post.taxBase, post.finalTax]).toEqual([1_490_000_000, 436_000_000]);
  });
});

describe("AF-ERA-5 화면 칩 — 2004.1.1. 전이면 숨김, 값이 남아 있으면 노출", () => {
  const GIFT_EMPTY: GiftCreditFormSlice = {
    donor: "father", giftDate: "", marriageExemption: "", birthExemption: "",
    priorUsedMarriageBirthDeduction: "", priorUsedDeduction: "",
    appraisalRealEstateFee: "", appraisalUnlistedFee: "", appraisalTangibleFee: "",
    foreignTaxPaid: "", specialTreatment: "", splitPaymentEnabled: false, installmentEnabled: false,
  };
  const hasGiftChip = (s: GiftCreditFormSlice) => visibleCreditItems(s).some((i) => i.key === "appraisalFee");

  it("증여: 2003-06-01 빈 값 → 숨김 · 값 있음 → 노출 · 2004-01-01 → 노출 · 증여일 미입력 → 노출", () => {
    expect(hasGiftChip({ ...GIFT_EMPTY, giftDate: "2003-06-01" })).toBe(false);
    expect(hasGiftChip({ ...GIFT_EMPTY, giftDate: "2003-06-01", appraisalTangibleFee: "3,000,000" })).toBe(true);
    expect(hasGiftChip({ ...GIFT_EMPTY, giftDate: "2004-01-01" })).toBe(true);
    expect(hasGiftChip(GIFT_EMPTY)).toBe(true);
  });

  it("상속: 2003-12-31 빈 값 → 숨김 · 값 있음 → 노출 · 2004-01-01 → 노출", () => {
    const form = {
      appraisalRealEstateFee: "", appraisalUnlistedFee: "", appraisalTangibleFee: "",
    } as ChecklistFormSlice;
    expect(isAppraisalFeeChipVisible(form, "2003-12-31")).toBe(false);
    expect(isAppraisalFeeChipVisible({ ...form, appraisalUnlistedFee: "8,000,000" }, "2003-12-31")).toBe(true);
    expect(isAppraisalFeeChipVisible(form, "2004-01-01")).toBe(true);
    expect(isAppraisalFeeChipVisible(form, "")).toBe(true);
  });
});
