/**
 * 부담부증여 후속 3건 (2026-12-15)
 *
 * 1. 부담부증여 × 법인·공장 중과(§13①②⑥) — 종전 분리 계산(`acquisition-tax-burdened.ts`)이 법인 중과를 통째로
 *    빠뜨려, 대도시 법인이 토지를 부담부증여로 받아도 4%·3.5%였다(최상위 사유만 「§13② 8%」).
 *    → 부분별 표준세율로 각각 판정: 유상분 4% × 3 − 4%p = 8% · 무상분 3.5% × 3 − 4%p = 6.5%.
 * 2. 계산 과정 — 부담부증여 본세·부가세 산식이 「과세표준 × 단일 세율」이라 금액과 맞지 않았다 → 부분별로 적는다.
 * 3. 법인 §11①8호 주택의 §13②·§13⑦ 지방교육세 — §151①1가 단서(나목)는 법률 제17473호 부칙 제2조로
 *    2020.8.12. 이후 납세의무 성립분부터. 그 뒤 §13⑦ 단서도 나목, 그 전은 가목(본문액 × 300%).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { calcLocalEducationTax, corpOnerousHousingEduType } from "../../../lib/tax-engine/acquisition-tax-rate";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

// 대도시 법인 토지 부담부증여 — 시가표준액 10억 · 채무 4억(유상분 4억 · 무상분 6억) · 2026.11.1.
const LAND: Partial<AcquisitionTaxInput> = {
  propertyType: "land",
  acquisitionCause: "burdened_gift",
  acquiredBy: "corporation",
  reportedPrice: 0,
  standardValue: 1_000_000_000,
  marketValue: 1_000_000_000,
  encumbrance: 400_000_000,
  giftRelation: "other",
  contractDate: "2026-11-01",
  balancePaymentDate: "2026-11-01",
  isCorpMetroSurcharge: true,
  isMetropolitanCongestion: true,
  isWithin5YearsOfEstablishment: true,
};
const calc = (x: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...LAND, ...x } as AcquisitionTaxInput);

describe("1. 부담부증여 × 대도시 법인 중과(§13②) — 부분별", () => {
  it("토지 → 유상 4%×3−4%p=8% · 무상 3.5%×3−4%p=6.5% = 71,000,000 (종전 37,000,000)", () => {
    const r = calc({});
    const b = r.burdenedGiftBreakdown!;
    expect(b.onerousRate).toBeCloseTo(0.08, 10);
    expect(b.onerousTax).toBe(32_000_000);
    expect(b.onerousSurcharged).toBe(true);
    expect(b.gratuitousRate).toBeCloseTo(0.065, 10);
    expect(b.gratuitousTax).toBe(39_000_000);
    expect(b.gratuitousSurcharged).toBe(true);
    expect(r.acquisitionTax).toBe(71_000_000);
    // 교육세 §151①1가(§13② 비주택) — 본문액 × 300%: 유상 4억 × 2% × 20% × 3 = 4,800,000 · 무상 6억 × 1.5% × 20% × 3 = 5,400,000
    expect(r.localEducationTax).toBe(10_200_000);
    // 농특세 §5①6호 (2% + 중과분) × 10%: 유상 4억 × 6% × 10% = 2,400,000 · 무상 6억 × 5% × 10% = 3,000,000
    expect(r.ruralSpecialTax).toBe(5_400_000);
    // 같은 물건 매매(8% · 교육세 12,000,000)·증여(6.5% · 9,000,000)를 부분 비율로 나눈 값과 맞는다
    expect(r.surchargeReason).toContain("유상분 법인 중과(대도시 법인 설립·전입 5년 이내 취득");
    expect(r.surchargeReason).toContain("8%");
    expect(r.surchargeReason).toContain("무상분 법인 중과(대도시 법인 설립·전입 5년 이내 취득");
    expect(r.surchargeReason).toContain("6.5%");
    expect(r.surchargeReason).not.toContain("7.999");
    expect(r.warnings.some((w) => w.startsWith("부담부증여 유상분 — 대도시 내 법인 설립·전입 5년 이내 취득"))).toBe(true);
    expect(r.legalBasis).toContain(ACQUISITION.METRO_CORP_SURCHARGE);
    // 단일 세율 카드(「기본세율 4% → 중과세율 8%」)는 부분별 세율과 맞지 않아 싣지 않는다
    expect(r.corpSurchargeDetail).toBeUndefined();
  });

  it("형제 안전망 — 5년 경과 법인은 중과 없이 4% · 3.5% = 37,000,000", () => {
    const r = calc({ isWithin5YearsOfEstablishment: false, isCorpMetroSurcharge: false });
    expect(r.burdenedGiftBreakdown!.onerousSurcharged).toBe(false);
    expect(r.burdenedGiftBreakdown!.gratuitousSurcharged).toBe(false);
    expect(r.acquisitionTax).toBe(37_000_000);
  });

  it("형제 안전망 — §13② 단서 중과 제외 업종은 4% · 3.5% = 37,000,000", () => {
    const r = calc({ excludedBusinessType: "bank" });
    expect(r.acquisitionTax).toBe(37_000_000);
  });

  it("사치성(골프장) + 대도시 법인 → §13⑦ 본문(16% · 14.5%)이 §13②보다 높아 그 세율 = 151,000,000", () => {
    const r = calc({ isLuxuryProperty: true, luxuryType: "golf_course" });
    expect(r.burdenedGiftBreakdown!.onerousRate).toBeCloseTo(0.16, 10);
    expect(r.burdenedGiftBreakdown!.gratuitousRate).toBeCloseTo(0.145, 10);
    expect(r.acquisitionTax).toBe(151_000_000);
    expect(r.localEducationTax).toBe(10_200_000); // §13⑦ 본문 → 가목(같은 본문액 × 300%)
    expect(r.surchargeReason).toContain("사치성 + 대도시 법인 중과(§13⑦)");
  });
});

describe("2. 계산 과정 — 부담부증여는 부분별 산식", () => {
  it("대도시 법인 토지: 본세·농특세·교육세 모두 유상분 + 무상분 = 합계", () => {
    const r = calc({});
    const step = (label: string) => r.steps.find((s) => s.label === label)!;
    expect(step("취득세 본세").formula).toBe(
      "유상분 과세표준 400,000,000 × 8% = 32,000,000 + 무상분 과세표준 600,000,000 × 6.5% = 39,000,000 = 71,000,000"
    );
    expect(step("취득세 본세").legalBasis).toBe(ACQUISITION.BURDENED_GIFT);
    expect(step("농어촌특별세").formula).toContain("= 2,400,000 + 무상분");
    expect(step("농어촌특별세").formula).toContain("= 3,000,000 = 5,400,000");
    expect(step("지방교육세").formula).toContain("유상분(과세표준 400,000,000): 본문 지방교육세액 × 300%");
    expect(step("지방교육세").formula).toContain("= 4,800,000 + 무상분");
    expect(step("지방교육세").formula).toContain("= 5,400,000 = 10,200,000");
  });

  it("개인 주택(중과 없음): 유상 3% · 무상 3.5% — 교육세 문구도 부분별 본문(주택 유상 50% · 무상)", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing",
      acquisitionCause: "burdened_gift",
      acquiredBy: "individual",
      reportedPrice: 0,
      standardValue: 1_000_000_000,
      marketValue: 1_000_000_000,
      encumbrance: 400_000_000,
      giftRelation: "other",
      houseCountAfter: 1,
      isRegulatedArea: false,
      areaSqm: 100,
      contractDate: "2026-11-01",
      balancePaymentDate: "2026-11-01",
    } as AcquisitionTaxInput);
    const step = (label: string) => r.steps.find((s) => s.label === label)!;
    expect(step("취득세 본세").formula).toBe(
      "유상분 과세표준 400,000,000 × 3% = 12,000,000 + 무상분 과세표준 600,000,000 × 3.5% = 21,000,000 = 33,000,000"
    );
    expect(step("지방교육세").formula).toContain("유상분(과세표준 400,000,000): 취득세 본세(표준세율) × 50% × 20%");
    expect(step("지방교육세").formula).toContain("무상분(과세표준 600,000,000): 과세표준 × (표준세율 − 2%) × 20%");
    expect(step("지방교육세").formula).toContain("= 1,200,000 + 무상분");
    expect(r.localEducationTax).toBe(3_000_000);
  });

  it("형제 안전망 — 부담부증여가 아니면 「과세표준 × 단일 세율」 그대로", () => {
    const r = calc({ acquisitionCause: "purchase", reportedPrice: 1_000_000_000, encumbrance: 0 });
    expect(r.steps.find((s) => s.label === "취득세 본세")!.formula).toBe(
      "과세표준 1,000,000,000 × 중과세율 8.0% (대도시 법인 설립·전입 5년 이내 취득) = 80,000,000"
    );
    expect(r.corpSurchargeDetail?.surchargeType).toBe("metro_corp_5yr");
  });
});

describe("3. 법인 §11①8호 주택 §13②·§13⑦ 지방교육세 — §151①1가 단서 시행일", () => {
  it("경계: 2020-08-11 → 가목 · 2020-08-12 → 나목", () => {
    expect(corpOnerousHousingEduType("2020-08-11")).toBe("section13_gamok");
    expect(corpOnerousHousingEduType("2020-08-12")).toBe("corp_onerous_housing_namok");
  });

  it("가목(주택 유상) = 표준세율 본세 × 50% × 20% × 300% · 나목 = 과세표준 × 0.4%", () => {
    const base = { taxBase: 1_000_000_000, appliedRate: 0.15, acquisitionTax: 150_000_000, propertyType: "housing" as const,
      acquisitionCause: "purchase", isSurcharged: true, basicRate: 0.03 };
    expect(calcLocalEducationTax({ ...base, surchargeType: "section13_gamok" })).toBe(9_000_000);
    expect(calcLocalEducationTax({ ...base, surchargeType: "corp_onerous_housing_namok" })).toBe(4_000_000);
  });

  const LUX_HOUSE: Partial<AcquisitionTaxInput> = {
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "corporation",
    reportedPrice: 1_000_000_000,
    standardValue: 1_000_000_000,
    isCorpMetroSurcharge: true,
    isLuxuryProperty: true,
    luxuryType: "luxury_housing",
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 200,
  };

  it("2020-08-11 대도시 법인 고급주택 매매 → §13⑦ 단서 15% · 교육세 가목 9,000,000 (종전 나목 4,000,000)", () => {
    const r = calcAcquisitionTax({ ...LUX_HOUSE, contractDate: "2020-08-11", balancePaymentDate: "2020-08-11" } as AcquisitionTaxInput);
    expect(r.appliedRate).toBeCloseTo(0.15, 10);
    expect(r.acquisitionTax).toBe(150_000_000);
    expect(r.localEducationTax).toBe(9_000_000);
  });

  it("형제 안전망 — 2020.7.10. 이전 계약·2020-09-01 취득(부칙 제6조) → 단서 시행 중이라 나목 4,000,000", () => {
    const r = calcAcquisitionTax({
      ...LUX_HOUSE,
      saleContractDate: "2020-07-01",
      hasContractDepositProof: true,
      contractDate: "2020-07-01",
      balancePaymentDate: "2020-09-01",
    } as AcquisitionTaxInput);
    expect(r.pre17473Regime).toBe("addenda_6");
    expect(r.acquisitionTax).toBe(150_000_000);
    expect(r.localEducationTax).toBe(4_000_000);
  });
});
