/**
 * 조특법 특례(창업자금 §30의5·가업승계 §30의6) 과세표준의 감정평가수수료 (2026-12-18).
 *
 * 근거: 특례 조문이 「…에도 불구하고」로 배제하는 상증법 조문은 §53·§53의2·§56뿐이고, §30의5⑬(§30의6⑤ 준용)은
 * 「이 조에서 달리 정하지 아니한 것은 상증법에 따른다」 → §55① 「…감정평가 수수료를 뺀 금액」이 특례에도 걸린다.
 * 별지 제10호의2서식(특례세율 적용 신고용) ㉕ 과세표준 = ㉑ − ㉒ − ㉓ − ㉔(감정평가수수료). 해석례는 찾지 못했다(0건).
 * 배분(폼 전역 수수료 1건): 사용자 결정 A — 수수료를 쓸 수 있는 쪽이 특례분뿐일 때만 특례에서 뺀다.
 *
 * | # | 주장 |
 * |---|---|
 * | SF-1 | 창업자금(특례)만 감정가 토지 · 1호 300만 → 특례 과세표준에서 뺀다: (10억 − 5억 − 300만) × 10% = 49,700,000 (종전 50,000,000) |
 * | SF-2 | 특례분만 있는 증여 · 2호 800만 → 특례에서 뺀다: (15억 − 5억 − 800만) × 10% = 99,200,000 · 일반분 ㉝ 0 (종전 「공제 800만」 표시만 · 세액 그대로) |
 * | SF-3 | 일반 현금 + 특례 · 2호 800만 → 종전대로 일반분이 뺀다(세액 불변 137,248,000) + 배분 확인 필요 안내 |
 * | SF-4 | 특례·일반 모두 감정가 · 1호 → 일반분이 뺀다 + 배분 확인 필요 안내 |
 * | SF-5 | 가업승계(특례)만 비상장주식 · 2호 1,000만 → (20억 − 10억 − 1,000만) × 10% = 99,000,000 (종전 100,000,000) |
 * | SF-6 | 특례분이 감정가가 아니고 1호만 → 공제 없음 · ② 안내(감정가 신고 자산 없음) |
 * | SF-7 | 가업승계 주식의 사업무관자산 비율분이 일반으로 넘어감 · 2호 → 섞인 경우: 일반분이 뺀다(17,460,000 — 특례가 맡으면 과세표준 0이라 수수료가 사라져 19,400,000) + 안내 |
 * | SF-8 | 창업자금 60억(한도 50억 초과 10억 일반) · 2호 → 일반분이 뺀다(665,340,000) + 안내 |
 * | SF-9 | 감정가 특례 자산이 한도 초과로 일반에 걸침 · 1호 → 일반분이 감정가 요건으로 뺀다 + 안내 · ② 없음 |
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import {
  appraisalFeeNotAppraisedNotice,
  appraisalFeeProofNotice,
  SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE,
} from "@/lib/tax-engine/deductions/appraisal-fee-deduction";
import type { AppraisalFeeInput, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const gift = (items: unknown[], fee: AppraisalFeeInput | undefined, creditInput: unknown, giftDate = "2025-01-01") =>
  calcGiftTax({
    giftDate, donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput,
    ...(fee ? { appraisalFee: fee } : {}),
  } as unknown as GiftTaxInput);

const STARTUP = { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 };
const FB = { isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 20 };
const LAND_APPR_SP = { id: "land", category: "real_estate_land", name: "토지", valuationMethod: "appraisal", appraisedValue: 1_000_000_000, isSpecialTreatmentAsset: true };
const FUND = { id: "fund", category: "cash", name: "창업자금", marketValue: 1_500_000_000, isSpecialTreatmentAsset: true };
const CASH = { id: "cash", category: "cash", name: "현금", marketValue: 300_000_000, isSpecialTreatmentAsset: false };
const LAND_APPR_ORD = { id: "land2", category: "real_estate_land", name: "일반 토지", valuationMethod: "appraisal", appraisedValue: 300_000_000, isSpecialTreatmentAsset: false };
const FB_STOCK = { id: "s", category: "unlisted_stock", name: "가업주식", marketValue: 2_000_000_000, corporateTotalAssets: 2_000_000_000, isSpecialTreatmentAsset: true };

const NOT = appraisalFeeNotAppraisedNotice("gift");
const PROOF = appraisalFeeProofNotice("gift");
const count = (ws: string[], w: string) => ws.filter((x) => x === w).length;

describe("SF 특례 과세표준 감정평가수수료", () => {
  it("SF-1 창업자금만 감정가 토지 · 1호 300만 → 특례에서 뺀다", () => {
    const base = gift([LAND_APPR_SP], undefined, STARTUP);
    expect(base.finalTax).toBe(50_000_000);
    const r = gift([LAND_APPR_SP], { realEstateAppraisalFee: 3_000_000 }, STARTUP);
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.specialStreamAppraisalFee).toBe(3_000_000);
    expect(r.appraisalFeeDeduction).toBe(0);
    // (10억 − 5억 − 300만) × 10%
    expect(r.finalTax).toBe(49_700_000);
    expect(r.breakdown.some((b) => b.label === "특례분 부동산 등 감정평가 수수료 (1호)" && b.amount === -3_000_000)).toBe(true);
    expect(r.warnings).not.toContain(NOT);
    expect(r.warnings).not.toContain(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
    expect(count(r.warnings, PROOF)).toBe(1);
  });

  it("SF-2 특례분만 · 2호 800만 → 특례에서 뺀다 · 일반분 ㉝ 0", () => {
    expect(gift([FUND], undefined, STARTUP).finalTax).toBe(100_000_000);
    const r = gift([FUND], { unlistedStockAppraisalFees: [8_000_000] }, STARTUP);
    expect(r.specialStreamAppraisalFee).toBe(8_000_000);
    expect(r.appraisalFeeDeduction).toBe(0);
    // (15억 − 5억 − 800만) × 10%
    expect(r.finalTax).toBe(99_200_000);
    expect(count(r.warnings, PROOF)).toBe(1);
    expect(r.warnings).not.toContain(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
  });

  it("SF-3 일반 현금 + 특례 · 2호 800만 → 일반분이 뺀다(세액 불변) + 배분 확인 필요", () => {
    const r = gift([CASH, FUND], { unlistedStockAppraisalFees: [8_000_000] }, STARTUP);
    expect(r.specialStreamAppraisalFee).toBeUndefined();
    expect(r.appraisalFeeDeduction).toBe(8_000_000);
    expect(r.finalTax).toBe(137_248_000);
    expect(count(r.warnings, SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE)).toBe(1);
    expect(count(r.warnings, PROOF)).toBe(1);
  });

  it("SF-4 특례·일반 모두 감정가 · 1호 → 일반분이 뺀다 + 배분 확인 필요", () => {
    const r = gift([LAND_APPR_ORD, LAND_APPR_SP], { realEstateAppraisalFee: 3_000_000 }, STARTUP);
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.specialStreamAppraisalFee).toBeUndefined();
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    expect(r.warnings).toContain(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
    expect(r.warnings).not.toContain(NOT);
  });

  it("SF-5 가업승계만 · 2호 1,000만 → 특례에서 뺀다", () => {
    const base = gift([FB_STOCK], undefined, FB);
    expect(base.specialTreatmentEligible).toBe(true);
    // (20억 − 10억) × 10%
    expect(base.finalTax).toBe(100_000_000);
    const r = gift([FB_STOCK], { unlistedStockAppraisalFees: [10_000_000] }, FB);
    expect(r.specialStreamAppraisalFee).toBe(10_000_000);
    expect(r.appraisalFeeDeduction).toBe(0);
    // (20억 − 10억 − 1,000만) × 10%
    expect(r.finalTax).toBe(99_000_000);
  });

  it("SF-7 가업승계 사업무관자산 비율분이 일반으로 · 2호 → 일반분이 뺀다", () => {
    const stock = { ...FB_STOCK, marketValue: 800_000_000, corporateTotalAssets: 1_000_000_000, corporateNonBusinessAssets: { nonBusinessLand: 250_000_000 } };
    expect(gift([stock], undefined, FB).finalTax).toBe(19_400_000);
    const r = gift([stock], { unlistedStockAppraisalFees: [10_000_000] }, FB);
    expect(r.specialStreamAppraisalFee).toBeUndefined();
    expect(r.appraisalFeeDeduction).toBe(10_000_000);
    expect(r.finalTax).toBe(17_460_000);
    expect(count(r.warnings, SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE)).toBe(1);
  });

  it("SF-8 창업자금 한도 초과분이 일반으로 · 2호 → 일반분이 뺀다", () => {
    const fund = { ...FUND, marketValue: 6_000_000_000 };
    const r = gift([fund], { unlistedStockAppraisalFees: [10_000_000] }, STARTUP);
    expect(r.specialStreamAppraisalFee).toBeUndefined();
    expect(r.appraisalFeeDeduction).toBe(10_000_000);
    expect(r.finalTax).toBe(665_340_000);
    expect(count(r.warnings, SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE)).toBe(1);
  });

  it("SF-9 감정가 특례 자산이 한도 초과로 일반에 걸침 · 1호 → 일반분이 뺀다", () => {
    const land = { ...LAND_APPR_SP, appraisedValue: 6_000_000_000 };
    const base = gift([land], undefined, STARTUP);
    const r = gift([land], { realEstateAppraisalFee: 3_000_000 }, STARTUP);
    expect(r.specialStreamAppraisalFee).toBeUndefined();
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    expect(r.finalTax).toBeLessThan(base.finalTax);
    expect(r.warnings).toContain(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
    expect(r.warnings).not.toContain(NOT);
  });

  it("SF-6 특례분 감정가 아님 · 1호만 → 공제 없음 · ② 안내", () => {
    const r = gift([FUND], { realEstateAppraisalFee: 3_000_000 }, STARTUP);
    expect(r.specialStreamAppraisalFee).toBeUndefined();
    expect(r.appraisalFeeDeduction).toBe(0);
    expect(r.finalTax).toBe(100_000_000);
    expect(count(r.warnings, NOT)).toBe(1);
    expect(r.warnings).not.toContain(PROOF);
    expect(r.warnings).not.toContain(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
  });
});
