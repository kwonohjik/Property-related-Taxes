/**
 * 부담부증여 × 사치성 재산(§13⑤) — 유상분·무상분에 각각 사치성 중과
 *
 * 종전 엔진은 부담부증여 분리 계산(`acquisition-tax-burdened.ts`)이 사치성 중과를 통째로 빠뜨려,
 * 고급주택·골프장을 부담부증여로 받아도 유상분은 매매 표준세율, 무상분은 증여 3.5%였다
 * (대도시 법인 고급주택 10억·채무 4억 = 4억×12% + 6억×3.5% = 69,000,000).
 *
 * - 유상분(채무 승계)은 유상거래: §13⑤(표준세율 + 8%p) · §13의2①이 해당하면 §13의2③(그 세율 + 8%p) ·
 *   대도시 법인이면 §13⑦ 단서(§11①8호 주택)와 §13의2③ 중 높은 세율(§16⑤).
 * - 무상분은 무상취득: §13⑤(3.5% + 8%p) · §13의2②가 해당하면 §13의2③ · 대도시 법인이면 §13⑦ 본문
 *   (증여 주택은 §11①8호가 아니다 — 3.5%×3 + 4%p = 14.5%).
 * - 부가세도 부분별: 지방교육세 사치성 단독은 §151①1 본문(중과분 미반영) · §13의2③은 나목 0.4% ·
 *   §13⑦ 본문은 가목(본문액 × 300%). 농특세는 §5①6호(표준세율 2% 치환 + 중과분).
 *
 * 공통: 시가표준액 10억 · 채무 4억(유상분 4억 · 무상분 6억) · 200㎡ · 2026.11.1.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const BASE: Partial<AcquisitionTaxInput> = {
  propertyType: "housing",
  acquisitionCause: "burdened_gift",
  acquiredBy: "individual",
  reportedPrice: 0,
  standardValue: 1_000_000_000,
  marketValue: 1_000_000_000,
  encumbrance: 400_000_000,
  houseCountAfter: 1,
  isRegulatedArea: false,
  isLuxuryProperty: true,
  luxuryType: "luxury_housing",
  giftRelation: "other",
  areaSqm: 200,
  contractDate: "2026-11-01",
  balancePaymentDate: "2026-11-01",
};
const calc = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({ ...BASE, ...x } as AcquisitionTaxInput);

describe("부담부증여 × 사치성 중과 — 부분별 적용", () => {
  it("개인 고급주택 비조정 1주택 → 유상분 3%+8%p=11% · 무상분 3.5%+8%p=11.5% = 113,000,000", () => {
    const r = calc({});
    const b = r.burdenedGiftBreakdown!;
    expect(b.onerousTaxBase).toBe(400_000_000);
    expect(b.onerousRate).toBeCloseTo(0.11, 10);
    expect(b.onerousTax).toBe(44_000_000);
    expect(b.onerousSurcharged).toBe(true);
    expect(b.gratuitousRate).toBeCloseTo(0.115, 10);
    expect(b.gratuitousTax).toBe(69_000_000);
    expect(b.gratuitousSurcharged).toBe(true);
    expect(r.acquisitionTax).toBe(113_000_000);
    // 교육세 §151①1 본문(사치성 중과분 미반영): 유상 4억×3%×50%×20% = 1,200,000 + 무상 6억×1.5%×20% = 1,800,000
    expect(r.localEducationTax).toBe(3_000_000);
    // 농특세 (2% + 8%p) × 10% = 1% × 10억
    expect(r.ruralSpecialTax).toBe(10_000_000);
    expect(r.surchargeReason).toContain("유상분 사치성 중과(§13⑤) 11%");
    expect(r.surchargeReason).toContain("무상분 사치성 중과(§13⑤) 11.5%");
    expect(r.legalBasis).toContain(ACQUISITION.LUXURY_SURCHARGE);
    // 분리 전 단일 판정 사유(전체 3% + 8%p)는 실제 세율과 달라 경고에서 뺀다
    expect(r.warnings.some((w) => w.startsWith("사치성 재산 단독 중과"))).toBe(false);
    expect(r.warnings.some((w) => w.startsWith("부담부증여 유상분 — 사치성 재산 단독 중과"))).toBe(true);
  });

  it("개인 고급주택 조정 3주택 → 유상 12%+8%p · 무상(§13의2② 12%)+8%p = 20% = 200,000,000", () => {
    const r = calc({ isRegulatedArea: true, houseCountAfter: 3 });
    expect(r.burdenedGiftBreakdown!.onerousRate).toBeCloseTo(0.2, 10);
    expect(r.burdenedGiftBreakdown!.gratuitousRate).toBeCloseTo(0.2, 10);
    expect(r.acquisitionTax).toBe(200_000_000);
    expect(r.localEducationTax).toBe(4_000_000); // 나목 0.4%
    expect(r.ruralSpecialTax).toBe(18_000_000); // (2% + 16%p) × 10%
    expect(r.legalBasis).toContain(ACQUISITION.LUXURY_AND_MULTI_HOUSE);
  });

  it("법인(비대도시) 고급주택 비조정 → 유상 법인 12%+8%p=20% · 무상 11.5% = 149,000,000", () => {
    const r = calc({ acquiredBy: "corporation" });
    expect(r.burdenedGiftBreakdown!.onerousTax).toBe(80_000_000);
    expect(r.burdenedGiftBreakdown!.gratuitousTax).toBe(69_000_000);
    expect(r.acquisitionTax).toBe(149_000_000);
    expect(r.localEducationTax).toBe(3_400_000); // 4억×0.4% + 6억×0.3%
    expect(r.ruralSpecialTax).toBe(13_200_000); // 4억×1.8% + 6억×1%
  });

  it("대도시 법인 고급주택 비조정 → 유상 20%(§13의2③ > §13⑦ 단서 15%) · 무상 §13⑦ 본문 14.5% = 167,000,000 (종전 69,000,000)", () => {
    const r = calc({ acquiredBy: "corporation", isCorpMetroSurcharge: true });
    const b = r.burdenedGiftBreakdown!;
    expect(b.onerousRate).toBeCloseTo(0.2, 10);
    expect(b.onerousTax).toBe(80_000_000);
    expect(b.gratuitousRate).toBeCloseTo(0.145, 10);
    expect(b.gratuitousTax).toBe(87_000_000);
    expect(r.acquisitionTax).toBe(167_000_000);
    // 유상 나목 4억×0.4% = 1,600,000 + 무상 가목 6억×1.5%×20%×300% = 5,400,000
    expect(r.localEducationTax).toBe(7_000_000);
    // 유상 4억×(2%+16%p)×10% = 7,200,000 + 무상 6억×(2%+11%p)×10% = 7,800,000
    expect(r.ruralSpecialTax).toBe(15_000_000);
    expect(r.surchargeReason).toContain("무상분 사치성 + 대도시 법인 중과(§13⑦) 14.5%");
    expect(r.legalBasis).toContain(ACQUISITION.LUXURY_AND_CORP_METRO);
    expect(r.legalBasis).toContain(ACQUISITION.RATE_APPLICATION_HIGHEST);
  });

  it("골프장(토지) 개인 → 유상 4%+8%p=12% · 무상 11.5% = 117,000,000", () => {
    const r = calc({ propertyType: "land", luxuryType: "golf_course" });
    expect(r.burdenedGiftBreakdown!.onerousTax).toBe(48_000_000);
    expect(r.burdenedGiftBreakdown!.gratuitousTax).toBe(69_000_000);
    expect(r.acquisitionTax).toBe(117_000_000);
    expect(r.localEducationTax).toBe(3_400_000); // 4억×0.4% + 6억×0.3%
    expect(r.ruralSpecialTax).toBe(10_000_000);
  });

  it("2020.8.12. 전 대도시 법인 → 유상 max(종전 §13② 7%, §13⑦ 단서 15%) · 무상 max(6.5%, §13⑦ 본문 14.5%) = 147,000,000", () => {
    const r = calc({
      acquiredBy: "corporation",
      isCorpMetroSurcharge: true,
      contractDate: "2020-06-01",
      balancePaymentDate: "2020-06-01",
    });
    const b = r.burdenedGiftBreakdown!;
    expect(b.onerousRate).toBeCloseTo(0.15, 10);
    expect(b.onerousTax).toBe(60_000_000);
    expect(b.gratuitousRate).toBeCloseTo(0.145, 10);
    expect(b.gratuitousTax).toBe(87_000_000);
    expect(r.acquisitionTax).toBe(147_000_000);
    // 교육세: §151①1가 단서(법인 §11①8호 주택 → 나목)는 2020.8.12. 이후 납세의무 성립분부터(법률 제17473호
    //   부칙 제2조) → 유상 가목 4억 × 3% × 50% × 20% × 300% = 3,600,000 + 무상 가목 5,400,000
    expect(r.localEducationTax).toBe(9_000_000);
  });

  it("별장 2023.3.14. 이후 취득 → 중과 폐지 · 표준세율 그대로(건축물 4% · 3.5%) = 37,000,000", () => {
    const r = calc({ propertyType: "building", luxuryType: "villa" });
    expect(r.burdenedGiftBreakdown!.onerousSurcharged).toBe(false);
    expect(r.burdenedGiftBreakdown!.gratuitousSurcharged).toBe(false);
    expect(r.acquisitionTax).toBe(37_000_000);
  });

  it("형제 안전망 — 사치성 아닌 주택 부담부증여는 그대로 3% · 3.5% = 33,000,000", () => {
    const r = calc({ isLuxuryProperty: false, luxuryType: undefined });
    expect(r.burdenedGiftBreakdown!.onerousRate).toBeCloseTo(0.03, 10);
    expect(r.burdenedGiftBreakdown!.gratuitousRate).toBeCloseTo(0.035, 10);
    expect(r.acquisitionTax).toBe(33_000_000);
    expect(r.localEducationTax).toBe(3_000_000);
    expect(r.ruralSpecialTax).toBe(2_000_000);
  });
});
