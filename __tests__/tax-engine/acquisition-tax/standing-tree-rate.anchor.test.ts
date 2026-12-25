/**
 * 입목 취득세 표준세율 — 「지방세법」 §12①5호 1천분의 20 (취득원인 구분 없음).
 * 종전: 매매 4% · 상속 4% · 증여 3.5% · 원시취득 2.8%(부동산 세율 §11①을 적용).
 * 지방교육세 §151①1호 (2% − 2%) × 20% = 0 · 농어촌특별세 §5①6호 2% × 10% = 0.2%.
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { getBasicRate } from "@/lib/tax-engine/acquisition-tax-rate";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const run = (p: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "standing_tree", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 500_000_000, standardValue: 500_000_000, marketValue: 500_000_000, constructionCost: 500_000_000,
    balancePaymentDate: "2026-06-10", ...p,
  } as AcquisitionTaxInput);
const taxes = (r: ReturnType<typeof run>) => [r.acquisitionTax, r.localEducationTax, r.ruralSpecialTax, r.totalTax];

describe("입목 5억원 — 원인과 무관하게 본세 10,000,000 · 교육세 0 · 농특세 1,000,000", () => {
  it.each(["purchase", "exchange", "auction", "in_kind_investment", "inheritance", "gift", "donation"] as const)("%s", (acquisitionCause) => {
    const r = run({ acquisitionCause });
    expect(taxes(r)).toEqual([10_000_000, 0, 1_000_000, 11_000_000]);
    expect(r.legalBasis).toContain(ACQUISITION.RATE_STANDING_TREE);
    expect(r.steps.find((s) => s.label === "취득세 본세")?.legalBasis).toBe(ACQUISITION.RATE_STANDING_TREE);
  });
  it("원시취득도 2%", () => {
    expect(getBasicRate("standing_tree", "new_construction", 1).rate).toBe(0.02);
  });
  it("비영리사업자 2.8%(§11①2호 단서)는 부동산 세율이라 입목에 쓰지 않는다", () => {
    const r = run({ acquisitionCause: "donation", acquiredBy: "nonprofit", isNonprofitBusinessOperator: true });
    expect(r.acquisitionTax).toBe(10_000_000);
    expect(r.legalBasis).not.toContain(ACQUISITION.NONPROFIT_GRATUITOUS_RATE);
  });
  it("부담부증여는 채무 부분·나머지 모두 2%", () => {
    const r = run({ acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftorRelation: "other" });
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTax: 4_000_000, gratuitousTax: 6_000_000 });
    expect(taxes(r)).toEqual([10_000_000, 0, 1_000_000, 11_000_000]);
  });
});

describe("다른 규정과 겹칠 때", () => {
  it.each(["timber", "co_ownership_split", "divorce_division"] as const)("세율특례 %s — 2% − 2% = 0%(§15① 본문)", (specialRateType) => {
    const r = run({ specialRateType });
    expect([r.appliedRate, r.acquisitionTax, r.localEducationTax]).toEqual([0, 0, 0]);
  });
  it("회원제 골프장 입목 — 2% + 8%p = 10%(§13⑤)", () => {
    const r = run({ isLuxuryProperty: true, luxuryType: "golf_course" });
    expect(r.appliedRate).toBeCloseTo(0.1, 10);
    expect(taxes(r)).toEqual([50_000_000, 0, 5_000_000, 55_000_000]);
  });
  it("토지·건물 매매 4%는 그대로", () => {
    expect(getBasicRate("land", "purchase", 1).rate).toBe(0.04);
    expect(getBasicRate("building", "purchase", 1).rate).toBe(0.04);
  });
});
