/**
 * 대도시 법인 주택 무상·원시취득 §13② 본문 · §13⑦ 단서 시행일 (2026-12-15)
 *
 * 1. 지방세법 §13② 괄호는 「제11조제1항제8호에 해당하는 주택」(유상거래 주택)만 §13의2①1호 세율로 보낸다.
 *    증여·원시취득 주택은 §13② 본문(표준세율 × 300% − 중과기준세율 × 200%)이다. 엔진은 2020.8.12. 전 증여에는
 *    본문 6.5%를 쓰면서 그 뒤 취득분은 주택 전부를 법인 중과에서 빼 3.5%·2.8%였다.
 * 2. §13⑦ 단서(§11①8호 주택 + 중과기준세율 × 600%)는 법률 제13636호 부칙 제4조로 2016.1.1. 이후 취득분부터다
 *    (2015.7.24. 시행본 §13⑦은 본문뿐). 엔진은 그 전 취득에도 단서 15%였다 — 본문 3% × 3 + 4%p = 13%.
 * 3. 법인 중과보다 다른 중과가 높아 최종 세율이면 사유·법인 카드가 적용된 세율을 따른다(종전에는 「종전 §13②
 *    괄호 7%」 사유로 15%를 매겼다).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { calcLuxurySurchargeRate } from "../../../lib/tax-engine/acquisition-surcharge/luxury";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

// 대도시(과밀억제권역) 법인 설립 5년 이내 · 비조정 · 1주택
const CORP: Partial<AcquisitionTaxInput> = {
  propertyType: "housing",
  acquiredBy: "corporation",
  houseCountAfter: 1,
  isRegulatedArea: false,
  areaSqm: 100,
  giftRelation: "other",
  isMetropolitanCongestion: true,
  isWithin5YearsOfEstablishment: true,
};
const calc = (x: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...CORP, ...x } as AcquisitionTaxInput);
const gift = (date: string, value = 500_000_000): Partial<AcquisitionTaxInput> => ({
  acquisitionCause: "gift",
  reportedPrice: 0,
  standardValue: value,
  marketValue: value,
  wholeHouseStandardValue: value,
  contractDate: date,
});
const purchase = (date: string, value = 1_000_000_000): Partial<AcquisitionTaxInput> => ({
  acquisitionCause: "purchase",
  reportedPrice: value,
  standardValue: value,
  contractDate: date,
  balancePaymentDate: date,
});
const LUXURY: Partial<AcquisitionTaxInput> = { isLuxuryProperty: true, luxuryType: "luxury_housing" };

describe("1. 대도시 법인 주택 무상·원시취득 → §13② 본문", () => {
  it("증여 5억(2026) → 3.5% × 3 − 4%p = 6.5% · 32,500,000 (종전 3.5% 17,500,000)", () => {
    const r = calc(gift("2026-11-01"));
    expect(r.appliedRate).toBeCloseTo(0.065, 10);
    expect(r.acquisitionTax).toBe(32_500_000);
    // §151①1가(§13②) 본문액 × 300%: 5억 × (3.5% − 2%) × 20% × 3 = 4,500,000 (종전 1,500,000)
    expect(r.localEducationTax).toBe(4_500_000);
    // 농특세 §5①6호: 5억 × (6.5% − 1.5%) × 10% = 2,500,000
    expect(r.ruralSpecialTax).toBe(2_500_000);
    expect(r.corpSurchargeDetail?.surchargeType).toBe("metro_corp_5yr");
    expect(r.surchargeReason).toContain("§13② 중과");
  });

  it("2020.8.12. 전 증여(2019)는 종전대로 종전 §13② 본문 6.5% — 앞뒤 시기 같은 세율", () => {
    const r = calc(gift("2019-06-01"));
    expect(r.acquisitionTax).toBe(32_500_000);
    expect(r.localEducationTax).toBe(4_500_000);
    expect(r.corpSurchargeDetail?.surchargeType).toBe("pre17473_metro_corp_gratuitous");
  });

  it("신축 5억 → 2.8% × 3 − 4%p = 4.4% · 22,000,000 (종전 2.8% 14,000,000)", () => {
    const r = calc({ acquisitionCause: "new_construction", reportedPrice: 500_000_000, standardValue: 500_000_000, contractDate: "2026-11-01" });
    expect(r.acquisitionTax).toBe(22_000_000);
    // 5억 × (2.8% − 2%) × 20% × 3 = 2,400,000 · 농특세 5억 × (4.4% − 0.8%) × 10% = 1,800,000
    expect(r.localEducationTax).toBe(2_400_000);
    expect(r.ruralSpecialTax).toBe(1_800_000);
  });

  it("형제: 주택건설사업(대도시 중과 제외 업종) 신축 → 2.8% 그대로", () => {
    const r = calc({
      acquisitionCause: "new_construction", reportedPrice: 500_000_000, standardValue: 500_000_000, contractDate: "2026-11-01",
      excludedBusinessType: "housing_construction",
    });
    expect(r.acquisitionTax).toBe(14_000_000);
    expect(r.corpSurchargeDetail).toBeUndefined();
  });

  it("형제: 유상취득(§11①8호 주택)은 §13② 괄호 → §13의2①1호 12% 그대로", () => {
    const r = calc(purchase("2026-11-01", 500_000_000));
    expect(r.acquisitionTax).toBe(60_000_000);
    expect(r.corpSurchargeDetail).toBeUndefined();
    expect(r.surchargeReason).toContain("§13의2① 1호");
  });

  it("형제: 조정대상지역 증여 5억(3억 이상) → §13의2② 12%가 높아 그 세율 · 사유·교육세도 §13의2②", () => {
    const r = calc({ ...gift("2026-11-01"), isRegulatedArea: true });
    expect(r.acquisitionTax).toBe(60_000_000);
    expect(r.localEducationTax).toBe(2_000_000);
    expect(r.surchargeReason).toContain("§13의2②");
    // 법인 중과(6.5%)는 적용된 세율이 아니어서 카드에 싣지 않는다
    expect(r.corpSurchargeDetail).toBeUndefined();
  });

  it("조정대상지역 증여 2억(3억 미만) → §13의2② 아님 → §13② 6.5% · 13,000,000", () => {
    const r = calc({ ...gift("2026-11-01", 200_000_000), isRegulatedArea: true });
    expect(r.acquisitionTax).toBe(13_000_000);
    expect(r.localEducationTax).toBe(1_800_000);
    expect(r.corpSurchargeDetail?.surchargeType).toBe("metro_corp_5yr");
  });
});

describe("1-2. 부담부증여 무상분 주택도 §13② 본문", () => {
  const BURDENED: Partial<AcquisitionTaxInput> = {
    ...gift("2026-11-01", 1_000_000_000),
    acquisitionCause: "burdened_gift",
    encumbrance: 400_000_000,
  };

  it("10억 · 채무 4억 → 유상분 §13의2① 12% · 무상분 §13② 6.5% = 87,000,000 (종전 69,000,000)", () => {
    const r = calc(BURDENED);
    const b = r.burdenedGiftBreakdown!;
    expect(b.onerousTax).toBe(48_000_000);
    expect(b.gratuitousRate).toBeCloseTo(0.065, 10);
    expect(b.gratuitousTax).toBe(39_000_000);
    expect(b.gratuitousSurcharged).toBe(true);
    expect(r.acquisitionTax).toBe(87_000_000);
    // 교육세 유상분 4억 × 0.4%(§151①1가 단서 → 나목) + 무상분 6억 × 1.5% × 20% × 3 = 1,600,000 + 5,400,000
    expect(r.localEducationTax).toBe(7_000_000);
    expect(r.surchargeReason).toContain("무상분 법인 중과");
  });

  it("형제: 조정대상지역이면 무상분 §13의2② 12%가 높다 — 사유에 전체 기준 §13② 문구가 끼지 않는다", () => {
    const r = calc({ ...BURDENED, isRegulatedArea: true });
    expect(r.acquisitionTax).toBe(120_000_000);
    expect(r.surchargeReason).toContain("무상분 증여 중과 12%");
    expect(r.surchargeReason).not.toContain("§13② 중과:");
  });
});

describe("2. §13⑦ 단서는 2016.1.1. 이후 취득분부터 (법률 제13636호 부칙 제4조)", () => {
  it("2015-12-31 대도시 법인 고급주택 10억 매매 → §13⑦ 본문 3% × 3 + 4%p = 13% · 130,000,000 (종전 15%)", () => {
    const r = calc({ ...purchase("2015-12-31"), ...LUXURY });
    expect(r.appliedRate).toBeCloseTo(0.13, 10);
    expect(r.acquisitionTax).toBe(130_000_000);
    // 농특세 10억 × (13% − 1%) × 10% · 교육세는 2020.8.12. 전이라 가목(표준세율 본세 × 50% × 20% × 300%)
    expect(r.ruralSpecialTax).toBe(12_000_000);
    expect(r.localEducationTax).toBe(9_000_000);
    expect(r.surchargeReason).toContain("§13⑦ 본문");
    expect(r.surchargeReason).toContain(ACQUISITION.LUXURY_CORP_PROVISO_ADDENDA);
    expect(r.legalBasis).toContain(ACQUISITION.LUXURY_CORP_PROVISO_ADDENDA);
  });

  it("경계 2016-01-01 → §13⑦ 단서 3% + 12%p = 15%", () => {
    const r = calc({ ...purchase("2016-01-01"), ...LUXURY });
    expect(r.acquisitionTax).toBe(150_000_000);
    expect(r.surchargeReason).toContain("§13⑦ 단서");
  });

  it("사유가 적용 세율을 따른다 — 2019 매매 15%에 「종전 §13② 괄호 7%」 사유·법인 카드가 붙지 않는다", () => {
    const r = calc({ ...purchase("2019-06-01"), ...LUXURY });
    expect(r.acquisitionTax).toBe(150_000_000);
    expect(r.localEducationTax).toBe(9_000_000);
    expect(r.surchargeReason).toContain("§13⑦ 단서");
    expect(r.surchargeReason).not.toContain("종전 §13② 괄호");
    expect(r.corpSurchargeDetail).toBeUndefined();
  });

  it("직접 호출에 취득일이 없으면 현행(단서)", () => {
    const r = calcLuxurySurchargeRate({
      basicRate: 0.03, isCorpMetroSurcharge: true, isHousing: true, isOnerousHousing: true, luxuryType: "luxury_housing",
    });
    expect(r.surchargeRate).toBeCloseTo(0.15, 10);
  });
});

describe("3. 「중과 배제 적용 항목」 — 종전 §13② 세율이 사치성 중과에 밀리면 적용 세율을 붙인다", () => {
  it("2019 대도시 법인 고급주택 매매 → 「종전 §13② 괄호 … 7%」 뒤에 「사치성 중과 세율(15%)이 더 높아」", () => {
    const r = calc({ ...purchase("2019-06-01"), ...LUXURY });
    const ex = r.surchargeDetail?.surchargeExceptions ?? [];
    const corpLine = ex.find((e) => e.includes("종전 §13② 괄호"));
    expect(corpLine).toContain("= 7%");
    expect(corpLine).toContain(`사치성 중과 세율(15%)이 더 높아 그 세율 적용(${ACQUISITION.RATE_APPLICATION_HIGHEST})`);
  });

  it("형제: 사치성이 아니면(종전 §13② 7%가 적용 세율) 문구 그대로", () => {
    const r = calc(purchase("2019-06-01"));
    expect(r.acquisitionTax).toBe(70_000_000);
    const corpLine = (r.surchargeDetail?.surchargeExceptions ?? []).find((e) => e.includes("종전 §13② 괄호"));
    expect(corpLine).toContain("= 7%");
    expect(corpLine).not.toContain("더 높아");
  });
});
