/**
 * 창업중소기업·창업벤처중소기업 감면(지특법 §58의3) anchor — 계획 §8 A · D · N1 · N2 · N5
 * 75% 경감 · 창업일 2021.1.1.~2029.12.31.(2027 이후 취득의 지역·면제는 startup-58-3-2027.anchor.test.ts) · 창업일(벤처 확인일)부터 4년(청년 5년) 이내 취득 · 감면분 농특세 비과세
 */
import { describe, it, expect } from "vitest";
import { built, bought, su, kc, SGG } from "./business-fixtures";

describe("§58의3 금액 (A · D)", () => {
  it("A 법인 신축 10억 · 창업 2022-03-01 청년 → 21,000,000 · 교육세 1,200,000 · 6호 1,500,000 → 7,900,000", () => {
    expect(built(1_000_000_000).totalTax).toBe(31_600_000);
    const r = built(1_000_000_000, su());
    expect(r.reductionType).toBe("startup");
    expect(r.reductionAmount).toBe(21_000_000);
    expect(r.localEducationTaxReduction).toBe(1_200_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_500_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(7_900_000);
  });
  it("D 과밀억제권역 본점 신축 중과 6.8% + §58의3 → 중과 반영 세액 68,000,000 × 75% = 51,000,000 · 교육세 1,200,000 · 6호 4,500,000(R 6천만) → 18,900,000", () => {
    const x = { isMetropolitanCongestion: true, isHeadquarterNewBuild: true } as const;
    const base = built(1_000_000_000, x);
    expect(base.appliedRate).toBe(0.068);
    expect(base.totalTax).toBe(75_600_000);
    expect(base.ruralSpecialTax).toBe(6_000_000);
    const r = built(1_000_000_000, { ...x, ...su() });
    expect(r.reductionAmount).toBe(51_000_000);
    expect(r.localEducationTaxReduction).toBe(1_200_000);
    // R = 2% 치환(중과 포함) 세액 6천만 → 6호 600만 중 floor((R − 75%R) × 10%) = 150만이 남아 감면 450만
    expect(r.ruralSpecialTaxReduction).toBe(4_500_000);
    expect(r.totalTaxAfterReduction).toBe(18_900_000);
    expect(r.startupDetail?.warnings.join(" ")).toContain("확인 필요");
  });
});

describe("§58의3 창업일·기간 (N1·N2)", () => {
  it("N1 창업일 2020-12-31 → 불성립(종전 규정) · 2021-01-01 성립", () => {
    const old = built(1_000_000_000, su({ startupDate: "2020-12-31" }));
    expect(old.startupDetail?.isEligible).toBe(false);
    expect(old.startupDetail?.ineligibleReasons.join(" ")).toContain("종전 규정");
    expect(old.reductionAmount).toBe(0);
    expect(built(1_000_000_000, { ...su({ startupDate: "2021-01-01" }), usageApprovalDate: "2025-12-15" }).startupDetail?.isEligible).toBe(true);
  });
  it("창업일 2029-12-31 성립(취득 2030-01-15) · 2030-01-01 일몰 불성립", () => {
    const at = (d: string) => built(1_000_000_000, { ...su({ startupDate: d }), usageApprovalDate: "2030-01-15" }).startupDetail?.isEligible;
    expect(at("2029-12-31")).toBe(true);
    expect(at("2030-01-01")).toBe(false);
  });
  it("N2 창업 2022-03-01 · 청년 아님 · 취득 2026-12-15 → 4년(2026-03-01) 초과 불성립", () => {
    const r = built(1_000_000_000, su({ startupYouth: false }));
    expect(r.startupDetail?.isEligible).toBe(false);
    expect(r.startupDetail?.periodEnd).toBe("2026-03-01");
    expect(built(1_000_000_000, { ...su({ startupYouth: false }), usageApprovalDate: "2026-03-01" }).startupDetail?.isEligible).toBe(true);
  });
  it("창업일 전 취득 불성립(조심 2016지0998)", () => {
    expect(built(1_000_000_000, { ...su({ startupDate: "2026-12-20" }) }).startupDetail?.isEligible).toBe(false);
  });
});

describe("§58의3 창업벤처 (Q-4)", () => {
  const venture = { startupKind: "startup_venture", ventureConfirmDate: "2023-06-01", startupVentureQualified: true, startupYouth: false } as const;
  it("확인일 2023-06-01 · 4년 2027-06-01 · 취득 2026-12-15 성립 75% (농특세 비과세)", () => {
    const r = built(1_000_000_000, su(venture));
    expect(r.startupDetail?.isEligible).toBe(true);
    expect(r.startupDetail?.periodEnd).toBe("2027-06-01");
    expect(r.reductionAmount).toBe(21_000_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.startupDetail?.legalBasis.join(" ")).toContain("§4 4의2호");
  });
  it("취득 2023-12-31 → 범위 밖(비과세 근거 확인 필요) · 확인일이 창업일부터 3년 초과 · 창업일 전이면 불성립", () => {
    const early = built(1_000_000_000, { ...su({ ...venture, startupDate: "2022-03-01", ventureConfirmDate: "2022-06-01" }), usageApprovalDate: "2023-12-31" });
    expect(early.startupDetail?.isEligible).toBe(false);
    expect(early.startupDetail?.ineligibleReasons.join(" ")).toContain("범위 밖");
    expect(built(1_000_000_000, su({ ...venture, ventureConfirmDate: "2025-03-01" })).startupDetail?.isEligible).toBe(true);
    expect(built(1_000_000_000, su({ ...venture, ventureConfirmDate: "2025-03-02" })).startupDetail?.isEligible).toBe(false);
    expect(built(1_000_000_000, su({ ...venture, ventureConfirmDate: "2022-02-28" })).startupDetail?.isEligible).toBe(false);
  });
  it("AF-01 창업벤처(§58의3②)는 지역 요건 없음 — 과밀억제권역 창업(「아니오」)·미응답이어도 성립 21,000,000 · 납부 7,900,000", () => {
    for (const where of ["no", "", undefined] as const) {
      const r = built(1_000_000_000, su({ ...venture, startupYouth: true, startupOutsideCongestion: where }));
      expect(r.startupDetail?.isEligible).toBe(true);
      expect(r.reductionAmount).toBe(21_000_000);
      expect(r.localEducationTaxReduction).toBe(1_200_000);
      expect(r.ruralSpecialTaxReduction).toBe(1_500_000);
      expect(r.totalTaxAfterReduction).toBe(7_900_000);
      expect(r.startupDetail?.ineligibleReasons.join(" ")).not.toContain("과밀억제권역");
    }
    // 창업중소기업(①)은 그대로 「과밀억제권역 외의 지역에서 창업」 요건
    expect(built(1_000_000_000, su({ startupOutsideCongestion: "no" })).startupDetail?.isEligible).toBe(false);
  });
  it("AF-01 2021.1.1. 전 창업 벤처의 범위 밖 사유는 수도권과밀억제권역을 들지 않는다(종전 ①2호에도 지역 요건 없음)", () => {
    const r = built(1_000_000_000, su({ ...venture, startupDate: "2020-06-01", ventureConfirmDate: "2021-06-01" }));
    expect(r.startupDetail?.isEligible).toBe(false);
    expect(r.startupDetail?.ineligibleReasons.join(" ")).toContain("종전 규정");
    expect(r.startupDetail?.ineligibleReasons.join(" ")).not.toContain("수도권과밀억제권역");
    expect(built(1_000_000_000, su({ startupDate: "2020-06-01" })).startupDetail?.ineligibleReasons.join(" ")).toContain("수도권과밀억제권역");
    // 일몰 사유도 ②를 인용한다
    const late = built(1_000_000_000, { ...su({ ...venture, startupDate: "2030-01-01", ventureConfirmDate: "2030-02-01" }), usageApprovalDate: "2030-03-01" });
    expect(late.startupDetail?.ineligibleReasons.join(" ")).toContain("§58의3②는 2029년 12월 31일까지");
  });
  it("영 §29의2④ 대상 기업 미확인 · 확인일 미입력 → 불성립 입력 필요", () => {
    expect(built(1_000_000_000, su({ ...venture, startupVentureQualified: undefined })).startupDetail?.isEligible).toBe(false);
    expect(built(1_000_000_000, su({ ...venture, ventureConfirmDate: undefined })).startupDetail?.ineligibleReasons.join(" ")).toContain("입력 필요");
  });
});

describe("§58의3 확인 칸·대상 (D-8·D-10)", () => {
  it("미응답·아니오는 모두 불성립 — 과밀억제권역 · 업종 · 제외 항목 · 창업 제외 사유 · 업종 계속 · 중소기업 · 전부 직접 사용(Q-6)", () => {
    const bad = (x: object) => built(1_000_000_000, su(x)).startupDetail;
    expect(bad({ startupOutsideCongestion: "" })?.ineligibleReasons.join(" ")).toContain("입력 필요");
    expect(bad({ startupOutsideCongestion: "no" })?.isEligible).toBe(false);
    expect(bad({ startupIndustry: undefined })?.isEligible).toBe(false);
    expect(bad({ startupIndustryExcluded: undefined })?.isEligible).toBe(false);
    expect(bad({ startupIndustryExcluded: true })?.isEligible).toBe(false);
    expect(bad({ startupNotExcludedCase: false })?.isEligible).toBe(false);
    expect(bad({ startupSameBusiness: undefined })?.isEligible).toBe(false);
    expect(bad({ startupSme: false })?.isEligible).toBe(false);
    expect(bad({ startupDirectUseWhole: false })?.ineligibleReasons.join(" ")).toContain("범위 밖");
    expect(bad({ startupYouth: undefined })?.isEligible).toBe(false);
    expect(bad({ startupDate: undefined })?.isEligible).toBe(false);
  });
  it("상속·증여 · 주택 · 사치성은 불성립 · 토지 매매는 성립", () => {
    expect(bought("building", 300_000_000, su({ acquisitionCause: "gift" })).startupDetail?.isEligible).toBe(false);
    expect(bought("building", 300_000_000, su({ isLuxuryProperty: true })).startupDetail?.isEligible).toBe(false);
    expect(bought("land", 300_000_000, su()).startupDetail?.isEligible).toBe(true);
  });
});

describe("§180 경쟁 (N5)", () => {
  it("N5 §58의2와 §58의3 둘 다 켜면 큰 1건(75%) 선택 · 진 쪽은 중복 감면 배제", () => {
    const r = built(1_000_000_000, { ...su(), ...kc({ knowledgeCenterRegionCode: SGG.nonCapital }) });
    expect(r.reductionType).toBe("startup");
    expect(r.reductionAmount).toBe(21_000_000);
    expect(r.totalTaxAfterReduction).toBe(7_900_000);
    expect(r.knowledgeCenterDetail?.isEligible).toBe(false);
    expect(r.knowledgeCenterDetail?.ineligibleReasons.join(" ")).toContain("요건은 충족하지만");
  });
});
