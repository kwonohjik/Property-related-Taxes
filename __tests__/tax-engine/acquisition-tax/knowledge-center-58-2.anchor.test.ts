/**
 * 지식산업센터 감면(지특법 §58의2) anchor — 계획 acquisition-business-58-2-58-3-80.plan.md §8 B1~B4
 * ① 설립자 35%(수도권 인구감소지역 제외 15% — 2026.1.1. 이후 취득 + 설립승인일 ≥ 2026.1.1.) · ② 최초 분양 입주자 35%
 * 손계산: 취득세 감면 = floor(세액 × 율) · 교육세 감면 = floor(교육세 × 율) · 6호 감면 = 6호 − floor((R − floor(R × 율)) × 10%) · 감면분 농특세 비과세
 */
import { describe, it, expect } from "vitest";
import { bought, built, kc, SGG } from "./business-fixtures";

const buyer = { acquiredBy: "individual", isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true, knowledgeCenterSme: true, knowledgeCenterBusinessFacility: true } as const;

describe("§58의2 금액·부가세 (B1~B4)", () => {
  it("B1 법인 신축 10억 · 비수도권 35% → 9,800,000 · 교육세 560,000 · 6호 700,000 → 20,540,000", () => {
    expect(built(1_000_000_000).totalTax).toBe(31_600_000);
    const r = built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.nonCapital }));
    expect(r.reductionType).toBe("knowledge_center");
    expect(r.reductionAmount).toBe(9_800_000);
    expect(r.localEducationTaxReduction).toBe(560_000);
    expect(r.ruralSpecialTaxReduction).toBe(700_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(20_540_000);
  });
  it("B2 수도권(인구감소 아님) · 설립승인 2026-03-01 → 15% 4,200,000 · 240,000 · 300,000 → 26,860,000", () => {
    const r = built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01" }));
    expect(r.knowledgeCenterDetail?.reductionRate).toBe(0.15);
    expect(r.reductionAmount).toBe(4_200_000);
    expect(r.localEducationTaxReduction).toBe(240_000);
    expect(r.ruralSpecialTaxReduction).toBe(300_000);
    expect(r.totalTaxAfterReduction).toBe(26_860_000);
  });
  it("B3 수도권 + 설립승인 2025-12-31 → 종전 35%(부칙 제21309호 제10조②) · 승인 2026-01-01은 15%", () => {
    const r = built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2025-12-31" }));
    expect(r.reductionAmount).toBe(9_800_000);
    expect(r.totalTaxAfterReduction).toBe(20_540_000);
    expect(built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-01-01" })).reductionAmount).toBe(4_200_000);
  });
  it("B4 ② 입주자 분양 2억 35% → 2,800,000 · 280,000 · 140,000 → 5,980,000 (수도권 차등 없음)", () => {
    const r = bought("building", 200_000_000, { ...buyer });
    expect(r.knowledgeCenterDetail?.path).toBe("first_buyer");
    expect(r.reductionAmount).toBe(2_800_000);
    expect(r.localEducationTaxReduction).toBe(280_000);
    expect(r.ruralSpecialTaxReduction).toBe(140_000);
    expect(r.totalTaxAfterReduction).toBe(5_980_000);
  });
});

describe("§58의2 소재지·입력 (D-6 · Q-2)", () => {
  it("2026.1.1. 이후 취득 · 소재지 미입력 → 불성립 + 입력 필요 (15%/35%를 고르지 않는다)", () => {
    const d = built(1_000_000_000, kc()).knowledgeCenterDetail;
    expect(d?.isEligible).toBe(false);
    expect(d?.ineligibleReasons.join(" ")).toContain("소재지");
    expect(built(1_000_000_000, kc()).reductionAmount).toBe(0);
  });
  it("수도권 + 설립승인일 미입력 → 불성립 입력 필요 · 달력에 없는 날짜 불성립", () => {
    expect(built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.capital })).knowledgeCenterDetail?.ineligibleReasons.join(" ")).toContain("설립승인일");
    expect(built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-02-30" })).knowledgeCenterDetail?.isEligible).toBe(false);
  });
  it("수도권이어도 인구감소지역(접경)이면 35% · 설립승인일 불필요", () => {
    const r = built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.capitalDecline }));
    expect(r.knowledgeCenterDetail?.reductionRate).toBe(0.35);
  });
  it("2026.1.1. 전 취득은 소재지·설립승인일을 요구하지 않는다", () => {
    const r = built(1_000_000_000, kc(), );
    const old = built(1_000_000_000, { ...kc(), usageApprovalDate: "2025-12-31" });
    expect(r.knowledgeCenterDetail?.isEligible).toBe(false);
    expect(old.knowledgeCenterDetail?.isEligible).toBe(true);
    expect(old.knowledgeCenterDetail?.reductionRate).toBe(0.35);
  });
  it("분양·임대 용도는 중소기업 대상 확인 필요 · 사업시설용 미입력/아니오는 불성립", () => {
    const base = { knowledgeCenterRegionCode: SGG.nonCapital };
    expect(built(1_000_000_000, kc({ ...base, knowledgeCenterPurpose: "lease_sale_to_sme" })).knowledgeCenterDetail?.isEligible).toBe(false);
    expect(built(1_000_000_000, kc({ ...base, knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterSme: true })).knowledgeCenterDetail?.isEligible).toBe(true);
    expect(built(1_000_000_000, kc({ ...base, knowledgeCenterBusinessFacility: undefined })).knowledgeCenterDetail?.isEligible).toBe(false);
    expect(built(1_000_000_000, kc({ ...base, knowledgeCenterBusinessFacility: false })).knowledgeCenterDetail?.isEligible).toBe(false);
  });
  it("② 최초 분양 미확인(N3) · 중소기업 미확인 → 불성립", () => {
    expect(bought("building", 200_000_000, { ...buyer, knowledgeCenterFirstSale: undefined }).knowledgeCenterDetail?.isEligible).toBe(false);
    expect(bought("building", 200_000_000, { ...buyer, knowledgeCenterFirstSale: false }).reductionAmount).toBe(0);
    expect(bought("building", 200_000_000, { ...buyer, knowledgeCenterSme: false }).knowledgeCenterDetail?.isEligible).toBe(false);
  });
  it("대상 아님 — 주택·상속·국가 취득자 · 사치성", () => {
    expect(bought("land", 200_000_000, { ...buyer, propertyType: "housing" } as never).knowledgeCenterDetail?.isEligible).toBe(false);
    expect(bought("building", 200_000_000, { ...buyer, acquiredBy: "nonprofit" }).knowledgeCenterDetail?.isEligible).toBe(false);
    expect(bought("building", 200_000_000, { ...buyer, acquisitionCause: "gift" }).knowledgeCenterDetail?.isEligible).toBe(false);
    expect(bought("building", 200_000_000, { ...buyer, isLuxuryProperty: true }).knowledgeCenterDetail?.isEligible).toBe(false);
  });
  it("Q-8 설립자 토지 매입 → 성립 + 확인 필요 고지", () => {
    const r = bought("land", 500_000_000, kc({ knowledgeCenterRegionCode: SGG.nonCapital }));
    expect(r.knowledgeCenterDetail?.path).toBe("founder");
    expect(r.knowledgeCenterDetail?.isEligible).toBe(true);
    expect(r.knowledgeCenterDetail?.warnings.join(" ")).toContain("신축 예정 부속토지");
  });
});

describe("AF-11 설립승인일 — 신축·증축 사용승인일 뒤 · 일몰(2028.12.31.) 뒤 승인일은 확인 필요 고지 (율은 부칙 제21309호 제10조② 그대로)", () => {
  const cap = (approval: string, x: object = {}) => kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: approval, ...x });
  it("신축 사용승인 2026-12-15 · 승인 2026-12-20(뒤) → 15% 유지 + 확인 필요 고지 · 같은 날·앞이면 고지 없음", () => {
    const after = built(1_000_000_000, cap("2026-12-20")).knowledgeCenterDetail;
    expect(after?.isEligible).toBe(true);
    expect(after?.reductionRate).toBe(0.15);
    expect(after?.warnings.join(" ")).toMatch(/설립승인일\(2026-12-20\)이 사용승인일\(취득일 2026-12-15\) 뒤입니다.*확인 필요/);
    for (const d of ["2026-12-15", "2026-03-01"]) {
      expect(built(1_000_000_000, cap(d)).knowledgeCenterDetail?.warnings.join(" "), d).not.toContain("설립승인일(");
    }
    // 증축도 같은 경로
    expect(built(1_000_000_000, { ...cap("2026-12-20"), acquisitionCause: "extension" }).knowledgeCenterDetail?.warnings.join(" ")).toContain("사용승인일(취득일 2026-12-15) 뒤입니다");
  });
  it("토지 매입 설립자 · 승인 2027-03-01(매입 뒤) → 고지 없음(매입 뒤 승인 가능) · 승인 2030-01-01(일몰 뒤) → 고지", () => {
    expect(bought("land", 500_000_000, cap("2027-03-01")).knowledgeCenterDetail?.warnings.join(" ")).not.toMatch(/설립승인일\(2027-03-01\)/);
    const late = bought("land", 500_000_000, cap("2030-01-01")).knowledgeCenterDetail;
    expect(late?.reductionRate).toBe(0.15);
    expect(late?.warnings.join(" ")).toMatch(/설립승인일\(2030-01-01\)이 감면 기한\(2028\.12\.31\.\) 뒤입니다.*확인 필요/);
  });
});

describe("AF-14 추징 사유 고지 — 2023.1.1. 전 취득은 종전 규정(법률 제19232호 부칙 제10조)", () => {
  const OLD_FOUNDER = "취득일부터 5년 이내 매각·증여하거나 다른 용도로 분양·임대";
  const OLD_BUYER = "취득일부터 5년 이내 매각·증여하거나 다른 용도로 사용";
  const founderAt = (d: string) => built(1_000_000_000, { ...kc(), usageApprovalDate: d }).knowledgeCenterDetail;
  const buyerAt = (d: string) => bought("building", 200_000_000, { ...buyer, balancePaymentDate: d, registrationDate: d }).knowledgeCenterDetail;
  it("① 설립자 2017-01-01 · 2022-12-31 → 종전 문구(1년 내 미착공 · 5년 이내 매각·증여·다른 용도 분양·임대) · 4년 문구 없음", () => {
    for (const d of ["2017-01-01", "2022-12-31"]) {
      const w = founderAt(d)?.warnings.join(" ") ?? "";
      expect(founderAt(d)?.isEligible, d).toBe(true);
      expect(w, d).toContain(OLD_FOUNDER);
      expect(w, d).toContain("1년 내 미착공");
      expect(w, d).toContain("법률 제19232호 부칙 제10조");
      expect(w, d).not.toContain("4년 미만");
    }
  });
  it("② 입주자 2022-12-31 → 종전 문구(1년 내 미사용 · 5년 이내 매각·증여·다른 용도 사용)", () => {
    const w = buyerAt("2022-12-31")?.warnings.join(" ") ?? "";
    expect(w).toContain(OLD_BUYER);
    expect(w).toContain("법률 제19232호 부칙 제10조");
    expect(w).not.toContain("4년 미만");
  });
  it("2023-01-01 이후 취득은 현행 문구(직접 사용 4년 미만) 유지", () => {
    expect(founderAt("2023-01-01")?.warnings.join(" ")).toContain("직접 사용 4년 미만 매각·증여·다른 용도 사용");
    expect(buyerAt("2023-01-01")?.warnings.join(" ")).toContain("직접 사용 4년 미만 매각·증여·다른 용도 사용");
    expect(founderAt("2023-01-01")?.warnings.join(" ")).not.toContain(OLD_FOUNDER);
  });
});
