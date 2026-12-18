/**
 * §73 대체취득 × §92 천재지변 — §180 단서 「§73·§92 간 중복이면 감면세액이 큰 것 하나만」 (계획 D-5 · C-10)
 * 주택 5억(1%) 6,500,000 기준 — replBuy(§73 대체취득 · 100㎡ · 취득 2025-06-10).
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { cal } from "../_helpers/veteran-calamity";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";

const D = "2025-06-10";
const c = (x: object) => ({ ...cal({ calamityLossDate: "2024-08-01" }), ...x });

describe("C-10a §73 3,000,000(보상금 3억) > §92 1,000,000(토지분 4억 과세) → §73", () => {
  const r = replBuy(500_000_000, 300_000_000, D, c({ calamityBuildingValue: 100_000_000 }));
  it("§73 1차 · §92 불성립 + 사유", () => {
    expect(r.reductionType).toBe("replacement");
    expect(r.replacementDetail?.amount).toBe(3_000_000);
    expect(r.calamityDetail?.isEligible).toBe(false);
    expect(r.calamityDetail?.ineligibleReasons.join()).toContain("큰 것 하나만 적용");
    expect(r.reductionAmount).toBe(3_000_000);
  });
});

describe("C-10b §73 1,000,000(보상금 1억) < §92 5,000,000(전액) → §92", () => {
  const r = replBuy(500_000_000, 100_000_000, D, c({ calamityBuildingValue: 500_000_000 }));
  it("§92 1차 · §73 불성립", () => {
    expect(r.reductionType).toBe("calamity");
    expect(r.calamityDetail?.amount).toBe(5_000_000);
    expect(r.replacementDetail?.isEligible).toBe(false);
    expect(r.replacementDetail?.ineligibleReasons.join()).toContain("천재지변 피해 감면");
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("C-10c 동액(환매권 §73③ 전액 = §92 전액) → §73", () => {
  const r = replBuy(500_000_000, 0, D, c({ replacementPath: "repurchase", calamityBuildingValue: 500_000_000 }));
  it("§73 유지 · §92 불성립", () => {
    expect(r.replacementDetail?.isEligible).toBe(true);
    expect(r.calamityDetail?.isEligible).toBe(false);
    expect(r.reductionType).toBe("replacement");
  });
});

describe("§73 불성립이면 §92 단독 — 기존 §73 경로 불변", () => {
  it("§73 토글 OFF + §92만", () => {
    const r = replBuy(500_000_000, 300_000_000, D, c({ isReplacementReduction: false, calamityBuildingValue: 500_000_000 }));
    expect(r.reductionType).toBe("calamity");
    expect(r.replacementDetail).toBeUndefined();
  });
});

describe("Zod ⑫ — §29①", () => {
  const body = {
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 300_000_000, balancePaymentDate: "2026-06-01", areaSqm: 59,
    isVeteranLoanReduction: true, veteranLoanAmount: 100_000_000, veteranLoanReceiptDate: "2026-05-20",
  };
  it("통과 · 거부", () => {
    expect(acquisitionTaxInputSchema.parse(body)).toMatchObject({ isVeteranLoanReduction: true, veteranLoanAmount: 100_000_000, veteranLoanReceiptDate: "2026-05-20" });
    expect(acquisitionTaxInputSchema.safeParse({ ...body, veteranLoanAmount: -1 }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, veteranLoanReceiptDate: "20260520" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, isVeteranLoanReduction: "true" }).success).toBe(false);
  });
});
