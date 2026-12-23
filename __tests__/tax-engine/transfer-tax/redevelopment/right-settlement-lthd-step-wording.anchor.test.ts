/**
 * 토지 출자 조합원입주권 양도 — 「청산금 분 장기보유공제」 계산 과정 문구(교재 재개발2 · 2026-12-23 사용자 지시).
 *
 * 입주권은 관리처분계획 인가 전 토지·건물분 양도차익만 장기보유특별공제 대상이다(「소득세법」 §95② 본문 괄호).
 * 종전 문구 「양도차익 120,000,000 × 0% (보유 0년 0개월, 소득세법 시행령 §166 ⑤)」는 인가일부터 11년 넘게 보유했는데도
 * 보유기간이 짧아 0%인 것처럼 읽혔다. 세액은 바뀌지 않는다.
 *
 * 시료: 종전 토지 2007-04-09 취득 · 인가 2014-10-23 · 권리가액 3억 · 청산금 납부 1억 · 양도 5.2억(2026-03-02) ·
 * 환산(토지 기준시가 1억 → 1.5억).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "../../_helpers/mock-rates";
import type { RedevelopmentInfo } from "@/lib/tax-engine/types/transfer-redevelopment.types";

const D = (s: string) => new Date(s);

const input = baseTransferInput({
  propertyType: "right_to_move_in",
  transferPrice: 520_000_000,
  transferDate: D("2026-03-02"),
  acquisitionDate: D("2007-04-09"),
  acquisitionPrice: 0,
  expenses: 0,
  useEstimatedAcquisition: true,
  householdHousingCount: 0,
  householdRightCount: 1,
  isRegulatedArea: false,
  redevelopment: {
    subject: "right",
    approvalLawBasis: "urban_renovation_art_74",
    approvalDate: D("2014-10-23"),
    rightsValue: 300_000_000,
    settlementDirection: "pay",
    settlementAmount: 100_000_000,
    preApprovalExpenses: 0,
    originalAssetType: "land",
    landArea: 100,
    landPricePerSqmAtAcq: 1_000_000,
    exemptionEligibleAtApproval: false,
    landHouseholdOwnedBuilding: false,
    landStdPriceAtAcq: 100_000_000,
    landStdPriceAtApproval: 150_000_000,
  } as RedevelopmentInfo,
} as Partial<TransferTaxInput>);

describe("입주권 청산금 분 장기보유공제 step — §95② 본문 괄호로 표시", () => {
  const r = calculateTransferTax(input, makeMockRates());
  const step = r.steps.find((s) => s.label === "청산금 분 장기보유공제");

  it("세액·장특은 그대로 (인가전 분 14% = 13,580,000 · 결정 56,409,600)", () => {
    expect(r.longTermHoldingDeduction).toBe(13_580_000);
    expect(r.taxBase).toBe(200_920_000);
    expect(r.determinedTax).toBe(56_409_600);
  });

  it("청산금 분 줄은 「보유 0년 0개월」이 아니라 공제 대상 아님 + §95② 본문 괄호", () => {
    expect(step?.amount).toBe(0);
    expect(step?.formula).toBe(
      "양도차익 120,000,000 — 장기보유특별공제 대상 아님 (조합원입주권은 관리처분계획 인가 전 토지·건물분 양도차익만 공제)",
    );
    expect(step?.formula).not.toContain("보유 0년");
    expect(step?.legalBasis).toBe("소득세법 §95 ② 본문 괄호");
  });

  it("인가전 분 줄은 종전 형식 유지 (7년 6개월 14%)", () => {
    expect(r.steps.find((s) => s.label === "인가전 분 장기보유공제")?.formula).toBe(
      "양도차익 97,000,000 × 14% (보유 7년 6개월, 소득세법 시행령 §166 ⑤)",
    );
  });
});
