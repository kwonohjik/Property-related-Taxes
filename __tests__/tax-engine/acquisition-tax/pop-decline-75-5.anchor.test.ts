/**
 * 인구감소지역 주택 감면(지특법 §75의5④~⑥) anchor — 계획 acquisition-pop-decline-unsold-rural-vacant.plan.md §8 P-1~P-14
 * 취득세 25% 경감(75만원 한도) · 조례 추가(합산 150만원) · 교육세는 Q-3 (a) 법정 감면율 25%(조례 포함 시 합산율)
 */
import { describe, it, expect } from "vitest";
import { house, pop, SGG } from "./regional-housing-fixtures";

describe("§75의5④ — 한도·조례·지방교육세 (P-1~P-5)", () => {
  it("P-1 2억 → 취득세 500,000 · 교육세 50,000 감면 · 합계 1,650,000", () => {
    const r = house(200_000_000, "2026-06-01", pop());
    expect(r.totalTax).toBe(2_200_000);
    expect(r.reductionType).toBe("population_decline");
    expect(r.reductionAmount).toBe(500_000);
    expect(r.localEducationTaxReduction).toBe(50_000);
    expect(r.totalTaxAfterReduction).toBe(1_650_000);
  });
  it("P-2 3억(한도와 같음) → 750,000 · 75,000 → 2,475,000", () => {
    const r = house(300_000_000, "2026-06-01", pop());
    expect(r.reductionAmount).toBe(750_000);
    expect(r.localEducationTaxReduction).toBe(75_000);
    expect(r.totalTaxAfterReduction).toBe(2_475_000);
  });
  it("P-3 5억 → 한도 750,000 · 교육세 (a) 125,000 → 4,625,000", () => {
    const r = house(500_000_000, "2026-06-01", pop());
    expect(r.reductionAmount).toBe(750_000);
    expect(r.localEducationTaxReduction).toBe(125_000);
    expect(r.totalTaxAfterReduction).toBe(4_625_000);
    expect(r.popDeclineDetail?.capApplied).toBe(true);
    expect(r.popDeclineDetail?.baseUncapped).toBe(1_250_000);
  });
  it("P-4 12억(3%) 정확히 → 750,000 한도 / 12억+1천원 → 불성립(수도권 밖 인구감소지역 12억)", () => {
    const ok = house(1_200_000_000, "2026-06-01", pop());
    expect(ok.reductionAmount).toBe(750_000);
    const over = house(1_200_001_000, "2026-06-01", pop());
    expect(over.reductionAmount).toBe(0);
    expect(over.popDeclineDetail?.isEligible).toBe(false);
    expect(over.popDeclineDetail?.ineligibleReasons.join(" ")).toContain("1,200,000,000");
  });
  it("P-5 5억 + 조례 25% → 750,000 + 1,250,000 = 2,000,000 → 합산 한도 1,500,000 · 교육세 (a) 250,000", () => {
    const r = house(500_000_000, "2026-06-01", pop({ popDeclineOrdinanceRate: 0.25 }));
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.localEducationTaxReduction).toBe(250_000);
    expect(r.totalTaxAfterReduction).toBe(3_750_000);
    expect(r.popDeclineDetail?.ordinanceExtra).toBe(1_250_000);
  });
  it("조례율 미입력은 법률분만 + 확인 필요 고지 · 범위 밖(0.3)은 불성립", () => {
    const r = house(200_000_000, "2026-06-01", pop());
    expect(r.warnings.join(" ")).toContain("조례 추가 경감 미반영");
    const bad = house(200_000_000, "2026-06-01", pop({ popDeclineOrdinanceRate: 0.3 }));
    expect(bad.popDeclineDetail?.isEligible).toBe(false);
  });
});

describe("§75의5④ — 지역·세대·조정대상지역 (P-6~P-9)", () => {
  it("P-6 관심지역(비수도권) 5억 → 불성립(3억 초과) · 3억 정확히는 성립", () => {
    const r = house(500_000_000, "2026-06-01", pop({ regionCode: SGG.interest }));
    expect(r.popDeclineDetail?.isEligible).toBe(false);
    expect(r.reductionAmount).toBe(0);
    expect(house(300_000_000, "2026-06-01", pop({ regionCode: SGG.interest })).reductionAmount).toBe(750_000);
  });
  it("P-7 수도권 접경 인구감소지역(연천) 5억 → 불성립(수도권이라 3억) · 3억은 성립", () => {
    expect(house(500_000_000, "2026-06-01", pop({ regionCode: SGG.capitalBorder })).popDeclineDetail?.isEligible).toBe(false);
    expect(house(300_000_000, "2026-06-01", pop({ regionCode: SGG.capitalBorder })).reductionAmount).toBe(750_000);
  });
  it("수도권(수원)·인구감소지역 아님 → 불성립 · 소재지 미입력은 입력 필요", () => {
    expect(house(200_000_000, "2026-06-01", pop({ regionCode: SGG.capital })).popDeclineDetail?.isEligible).toBe(false);
    const none = house(200_000_000, "2026-06-01", pop({ regionCode: undefined }));
    expect(none.popDeclineDetail?.isEligible).toBe(false);
    expect(none.popDeclineDetail?.ineligibleReasons.join(" ")).toContain("소재지");
  });
  it("P-8 1주택 · 기존 주택이 같은 시·군·구 → 불성립 / 다른 시·군·구 → 성립 / 미응답 → 입력 필요", () => {
    const base = pop({ popDeclineHousehold: "one_house" });
    expect(house(200_000_000, "2026-06-01", { ...base, popDeclineExistingSameSigungu: true }).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2026-06-01", { ...base, popDeclineExistingSameSigungu: false }).reductionAmount).toBe(500_000);
    expect(house(200_000_000, "2026-06-01", base).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2026-06-01", pop({ popDeclineHousehold: "other" })).popDeclineDetail?.isEligible).toBe(false);
  });
  it("P-9 조정대상지역 ON — 2026 취득은 불성립 / 2025 취득은 성립(2025 체제엔 요건 없음)", () => {
    expect(house(200_000_000, "2026-06-01", pop({ isRegulatedArea: true })).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2025-06-01", pop({ isRegulatedArea: true })).reductionAmount).toBe(500_000);
  });
});

describe("§75의5 — 시점 (P-10~P-12)", () => {
  it("P-10 2025-06-01 3억 → 750,000 · 75,000 → 2,475,000 / 5억 → 불성립(2025 영 §35의6④1호 3억뿐)", () => {
    const r = house(300_000_000, "2025-06-01", pop());
    expect(r.reductionAmount).toBe(750_000);
    expect(r.localEducationTaxReduction).toBe(75_000);
    expect(r.totalTaxAfterReduction).toBe(2_475_000);
    const big = house(500_000_000, "2025-06-01", pop());
    expect(big.popDeclineDetail?.isEligible).toBe(false);
    expect(big.reductionAmount).toBe(0);
  });
  it("P-11 2025 신축·관심지역 → 불성립 / 2026 신축 → 성립", () => {
    const cons = { acquisitionCause: "new_construction" as const, constructionCost: 200_000_000, usageApprovalDate: "2025-06-01", reportedPrice: 0, areaSqm: 84 };
    expect(house(0, "2025-06-01", { ...pop(), ...cons }).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2025-06-01", pop({ regionCode: SGG.interest })).popDeclineDetail?.isEligible).toBe(false);
    expect(house(0, "2026-06-01", { ...pop(), ...cons, usageApprovalDate: "2026-06-01" }).popDeclineDetail?.isEligible).toBe(true);
  });
  it("P-12 2024-12-31 / 2028-12-31 / 2029-01-01 경계", () => {
    expect(house(200_000_000, "2024-12-31", pop()).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2028-12-31", pop()).popDeclineDetail?.isEligible).toBe(true);
    expect(house(200_000_000, "2029-01-01", pop()).popDeclineDetail?.isEligible).toBe(false);
  });
  it("대상 아님 — 법인·증여·부담부증여·증축", () => {
    expect(house(200_000_000, "2026-06-01", pop({ acquiredBy: "corporation" })).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2026-06-01", pop({ acquisitionCause: "gift" })).popDeclineDetail?.isEligible).toBe(false);
    expect(house(200_000_000, "2026-06-01", pop({ acquisitionCause: "extension", constructionCost: 200_000_000 })).popDeclineDetail?.isEligible).toBe(false);
  });
});

describe("§180 경쟁 · 공동명의 (P-13·P-14)", () => {
  it("P-13 P-2 + 생애최초 → 생애최초 2,000,000이 이긴다 · 인구감소 상세는 중복 감면 배제", () => {
    const r = house(300_000_000, "2026-06-01", { ...pop(), isFirstHome: true, isMetropolitanRegion: false });
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(1_300_000);
    expect(r.popDeclineDetail?.isEligible).toBe(false);
    expect(r.popDeclineDetail?.ineligibleReasons.join(" ")).toContain("§180");
  });
  it("P-14 공동명의 1/2 · 지분 3억(전체 6억) → 가액은 전체 6억으로 판정 · 한도 75만원 × 1/2 = 375,000", () => {
    const r = house(300_000_000, "2026-06-01", pop({ acquisitionOwnershipShare: 0.5 }));
    expect(r.popDeclineDetail?.isEligible).toBe(true);
    expect(r.reductionAmount).toBe(375_000);
  });
});

describe("부가세 6호 재산정·§73 순차 적용", () => {
  it("5억 100㎡ + 조례 25% — 6호 R=10,000,000에 같은 한도 규칙 → 감면 150,000 · 감면분 농특세 1,500,000 × 20% = 300,000", () => {
    // 취득세 5,000,000 → 법률분 min(1,250,000, 750,000) + 조례 1,250,000 = 2,000,000 → 합산 한도 1,500,000
    // 6호: 전 R×10% = 1,000,000 · 후 (10,000,000 − 1,500,000(R에 같은 규칙: 750,000 + 2,500,000 → 한도 1,500,000)) × 10% = 850,000 → 감면 150,000
    const r = house(500_000_000, "2026-06-01", pop({ popDeclineOrdinanceRate: 0.25, areaSqm: 100 }));
    expect(r.ruralSpecialTax).toBe(1_000_000);
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.ruralSpecialTaxReduction).toBe(150_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(300_000);
    expect(r.localEducationTaxReduction).toBe(250_000);
    // 5,500,000 + 1,000,000 = 6,500,000 − 1,500,000 − 250,000 − 150,000 + 300,000
    expect(r.totalTaxAfterReduction).toBe(4_900_000);
  });
});
