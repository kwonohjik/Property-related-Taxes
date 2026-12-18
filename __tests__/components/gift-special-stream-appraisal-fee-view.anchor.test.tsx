/**
 * @vitest-environment jsdom
 *
 * 특례 스트림 상세 카드 — 특례가 맡은 감정평가수수료 행과 세액 산식(2026-12-18).
 * SFV-1 수수료를 맡으면 「특례분 감정평가수수료」 행(− 3,000,000)과 산식 「− 감정평가수수료」 · SFV-2 안 맡으면 둘 다 없다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { GiftTwoStreamDetailSection } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const LAND = { id: "land", category: "real_estate_land", name: "토지", valuationMethod: "appraisal", appraisedValue: 1_000_000_000, isSpecialTreatmentAsset: true };
const run = (fee?: number) =>
  calcGiftTax({
    giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "father",
    giftItems: [LAND], priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
    ...(fee ? { appraisalFee: { realEstateAppraisalFee: fee } } : {}),
  } as unknown as GiftTaxInput);

describe("SFV 특례 스트림 상세 — 감정평가수수료", () => {
  it("SFV-1 수수료 행과 산식", () => {
    const r = run(3_000_000);
    const { container } = render(<GiftTwoStreamDetailSection result={r} giftDate="2025-01-01" />);
    const text = container.textContent ?? "";
    expect(text).toContain("특례분 감정평가수수료 (상증법 §55① · 별지 제10호의2서식 ㉔)");
    expect(text).toContain("- 3,000,000");
    expect(text).toContain("(창업자금 한도 안 과세가액 − 공제 5억원 − 감정평가수수료) × 10%");
    expect(text).toContain("49,700,000");
  });

  it("SFV-2 수수료가 없으면 행·산식 항이 없다", () => {
    const { container } = render(<GiftTwoStreamDetailSection result={run()} giftDate="2025-01-01" />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("특례분 감정평가수수료");
    expect(text).toContain("(창업자금 한도 안 과세가액 − 공제 5억원) × 10%");
  });
});
