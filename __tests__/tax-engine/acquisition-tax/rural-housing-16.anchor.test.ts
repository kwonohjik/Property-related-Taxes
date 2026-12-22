/**
 * 농어촌 주택개량 감면(지특법 §16) anchor — 계획 §8 R-1~R-6
 * 취득세액 280만원 이하 전액 면제(교육세 전액 감면 · 최소납부 85% 제외) · 초과 280만원 공제(교육세 감면 0) · 감면분 농특세 비과세 · 6호 재산정
 */
import { describe, it, expect } from "vitest";
import { built, rural } from "./regional-housing-fixtures";

describe("§16① — 280만원 면제·공제 (R-1·R-2)", () => {
  it("R-1 신축 120㎡ 공사비 1억(2.8% = 2,800,000) → 면제 · 교육세 160,000 · 6호 200,000 감면 → 0", () => {
    const base = built(100_000_000, "2026-04-01");
    expect(base.totalTax).toBe(3_160_000);
    const r = built(100_000_000, "2026-04-01", rural());
    expect(r.reductionType).toBe("rural_housing");
    expect(r.reductionAmount).toBe(2_800_000);
    expect(r.localEducationTaxReduction).toBe(160_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
  it("R-2 신축 3억 → 280만원 공제 · 교육세 감면 0 · 6호 280,000 감면 → 6,400,000", () => {
    const r = built(300_000_000, "2026-04-01", rural());
    expect(r.acquisitionTax).toBe(8_400_000);
    expect(r.reductionAmount).toBe(2_800_000);
    expect(r.localEducationTaxReduction ?? 0).toBe(0);
    expect(r.ruralSpecialTaxReduction).toBe(280_000);
    expect(r.ruralHousingDetail?.reductionRate).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(6_400_000);
  });
  it("AF-19 공제 구간 산식 — 「취득세 − 280만원 공제 = 공제 후 세액(감면액)」 등식이 맞다 · 면제 구간 문구는 그대로", () => {
    const r = built(300_000_000, "2026-04-01", rural());
    expect(r.ruralHousingDetail?.formula).toBe("취득세 8,400,000원 − 280만원 공제 = 5,600,000원 (감면액 2,800,000원)");
    expect(built(100_000_000, "2026-04-01", rural()).ruralHousingDetail?.formula).toBe("취득세 2,800,000원 — 280만원 이하라 전액 면제(최소납부 적용 제외)");
  });
  it("감면분 농특세 비과세 근거(영 §4⑦5호) · 최소납부 제외 근거를 싣는다", () => {
    const r = built(100_000_000, "2026-04-01", rural());
    expect(r.legalBasis).toContain("농어촌특별세법 시행령 §4⑦5호");
    expect(r.legalBasis).toContain("지방세특례제한법 §177의2①2호");
  });
});

describe("§16① — 요건 (R-3~R-6)", () => {
  it("R-3 연면적 150㎡ 성립 / 150.01㎡ 불성립", () => {
    expect(built(100_000_000, "2026-04-01", rural({ areaSqm: 150 })).ruralHousingDetail?.isEligible).toBe(true);
    expect(built(100_000_000, "2026-04-01", rural({ areaSqm: 150.01 })).ruralHousingDetail?.isEligible).toBe(false);
  });
  it("R-3 증축 — 기존 100 + 신규 50 = 150 성립 / 기존 100 + 신규 60 = 160 불성립 / 기존 연면적 미입력은 입력 필요", () => {
    const ext = { acquisitionCause: "extension" as const };
    expect(built(100_000_000, "2026-04-01", { ...ext, ...rural({ ruralHousingExistingArea: 100, areaSqm: 50 }) }).ruralHousingDetail?.isEligible).toBe(true);
    expect(built(100_000_000, "2026-04-01", { ...ext, ...rural({ ruralHousingExistingArea: 100, areaSqm: 60 }) }).ruralHousingDetail?.isEligible).toBe(false);
    expect(built(100_000_000, "2026-04-01", { ...ext, ...rural({ areaSqm: 50 }) }).ruralHousingDetail?.ineligibleReasons.join(" ")).toContain("기존");
  });
  it("R-4 과밀억제권역 ON · 1년 거주 아니오 → 불성립 / 예 → 성립 / 미응답 → 입력 필요", () => {
    expect(built(100_000_000, "2026-04-01", rural({ ruralHousingOvercrowded: true, ruralHousingResided1Year: false })).ruralHousingDetail?.isEligible).toBe(false);
    expect(built(100_000_000, "2026-04-01", rural({ ruralHousingOvercrowded: true, ruralHousingResided1Year: true })).ruralHousingDetail?.isEligible).toBe(true);
    expect(built(100_000_000, "2026-04-01", rural({ ruralHousingOvercrowded: true })).ruralHousingDetail?.ineligibleReasons.join(" ")).toContain("확인 필요");
  });
  it("R-5 2027-12-31 성립 / 2028-01-01 불성립(일몰) / 2018-12-31 범위 밖 + 고지", () => {
    expect(built(100_000_000, "2027-12-31", rural()).ruralHousingDetail?.isEligible).toBe(true);
    expect(built(100_000_000, "2028-01-01", rural()).ruralHousingDetail?.isEligible).toBe(false);
    const old = built(100_000_000, "2018-12-31", rural());
    expect(old.ruralHousingDetail?.isEligible).toBe(false);
    expect(old.ruralHousingDetail?.ineligibleReasons.join(" ")).toContain("2019.1.1.");
  });
  it("2019~2021 취득은 취득일 현재 해당 시·군·구 거주 요건 — 미응답 입력 필요 / 예 성립 / 2022 취득은 불필요", () => {
    expect(built(100_000_000, "2020-06-01", rural()).ruralHousingDetail?.isEligible).toBe(false);
    expect(built(100_000_000, "2020-06-01", rural({ ruralHousingResidentAtAcq: true })).ruralHousingDetail?.isEligible).toBe(true);
    expect(built(100_000_000, "2022-01-01", rural()).ruralHousingDetail?.isEligible).toBe(true);
  });
  it("R-6 대상자 미선정 → 불성립 · 상시 거주 목적 아니오 → 불성립 · 매매는 대상 아님", () => {
    expect(built(100_000_000, "2026-04-01", rural({ ruralHousingSelected: false })).ruralHousingDetail?.isEligible).toBe(false);
    expect(built(100_000_000, "2026-04-01", rural({ ruralHousingResideIntent: false })).ruralHousingDetail?.isEligible).toBe(false);
    expect(built(100_000_000, "2026-04-01", rural({ acquisitionCause: "purchase", balancePaymentDate: "2026-04-01", reportedPrice: 100_000_000 })).ruralHousingDetail?.isEligible).toBe(false);
  });
});
