/**
 * 공익법인 추징 증여세 §55② 과세최저한 — 사유 발생일별 (2004.1.1. 전 20만원)
 *
 * · 상증법 §48② 본문 — 「그 사유가 발생한 날에 … 증여받은 것으로 보아 즉시 증여세를 부과」
 *   → 증여일 = 과세사유 발생일(서울고법 2017누66802 — 증여 의제 시점).
 * · §55② — 2003.12.31.까지 시행본 20만원, 법률 제7010호(2004.1.1. 시행) 50만원.
 *   부칙 §2 「이 법 시행후 … 증여하는 분부터 적용」.
 * · 날짜 칸이 있는 계산기(1호·2호·4호)는 판정 기준일로, 없는 계산기(운용소득·운영 위반)는 현행 50만원.
 *
 * 과세표준 300,000원: 20만원 기준이면 10% = 30,000원, 50만원 기준이면 0원.
 */

import { describe, it, expect } from "vitest";
import {
  calcPublicInterestPostMgmt,
  calcPublicInterestSaleProceeds,
} from "@/lib/tax-engine/deductions/public-interest-post-mgmt";
import { calcPublicInterestStockAcquisition } from "@/lib/tax-engine/deductions/public-interest-stock-acquisition";
import { applyMinimumTaxBase } from "@/lib/tax-engine/deductions/public-interest-gift-tax-base";

describe("PTM-1 — §48②1호 출연재산: 판정 기준일 기준", () => {
  const mk = (assessmentDate: string) =>
    calcPublicInterestPostMgmt({
      donatedValue: 100_000_000,
      donationDate: "2000-03-01",
      assessmentDate,
      violation: "used_outside_purpose",
      violatedValue: 300_000,
    });

  it("2003-12-31 사유 → 20만원 기준이라 과세 (30,000원)", () => {
    const r = mk("2003-12-31");
    expect(r.belowMinimumTaxBase).toBe(false);
    expect(r.taxBase).toBe(300_000);
    expect(r.giftTax).toBe(30_000);
  });

  it("2004-01-01 사유 → 50만원 기준이라 0원 · 안내 500,000원", () => {
    const r = mk("2004-01-01");
    expect(r.belowMinimumTaxBase).toBe(true);
    expect(r.giftTax).toBe(0);
    expect(r.warnings.join(" ")).toContain("500,000원 미만");
  });

  it("2003년 사유라도 20만원 미만이면 0원 · 안내 200,000원", () => {
    const r = calcPublicInterestPostMgmt({
      donatedValue: 100_000_000,
      donationDate: "2000-03-01",
      assessmentDate: "2003-06-30",
      violation: "used_outside_purpose",
      violatedValue: 199_999,
    });
    expect(r.giftTax).toBe(0);
    expect(r.warnings.join(" ")).toContain("200,000원 미만");
  });
});

describe("PTM-2 — §48②4호 매각대금: 판정 기준일 기준 + 화면용 echo", () => {
  // 매각대금 1,000만 × 90% = 900만 기준, 직접 사용 870만 → 미달 30만
  const mk = (assessmentDate: string) =>
    calcPublicInterestSaleProceeds({
      saleProceeds: 10_000_000,
      saleDate: "1999-05-20",
      fiscalYearEndDate: "1999-12-31",
      assessmentDate,
      directUseAmount: 8_700_000,
      outsideUseAmount: 0,
      paidPenaltyAmount: 0,
    });

  it("2003-12-31 → 과세 30,000원 · taxBaseMinimum 200,000", () => {
    const r = mk("2003-12-31");
    expect(r.taxBase).toBe(300_000);
    expect(r.giftTax).toBe(30_000);
    expect(r.taxBaseMinimum).toBe(200_000);
  });

  it("2004-01-01 → 0원 · taxBaseMinimum 500,000", () => {
    const r = mk("2004-01-01");
    expect(r.belowMinimumTaxBase).toBe(true);
    expect(r.giftTax).toBe(0);
    expect(r.taxBaseMinimum).toBe(500_000);
  });
});

describe("PTM-3 — §48②2호 주식 취득: 판정 기준일 기준", () => {
  // 취득가액 50만 × 초과 3만주 / 취득 5만주 = 30만
  const mk = (assessmentDate: string) =>
    calcPublicInterestStockAcquisition({
      acquisitionForm: "purchase_or_donation",
      assessmentDate,
      totalShares: 1_000_000,
      acquiredShares: 50_000,
      heldSharesAtAcquisition: 80_000,
      otherCorpDonatedShares: 0,
      otherCorpHeldShares: 0,
      holdingRatio: {
        isMutualInvestmentRestrictedGroup: false,
        failsClause11Requirements: false,
        noVotingRights: false,
        isCharityPurpose: false,
      },
      acquisitionCost: 500_000,
    });

  it("2003-12-31 → 과세 30,000원", () => {
    const r = mk("2003-12-31");
    expect(r.taxBase).toBe(300_000);
    expect(r.giftTax).toBe(30_000);
  });

  it("2004-01-01 → 0원", () => {
    const r = mk("2004-01-01");
    expect(r.belowMinimumTaxBase).toBe(true);
    expect(r.giftTax).toBe(0);
  });
});

describe("PTM-4 — 날짜 칸 없는 계산기는 현행 50만원", () => {
  it("eventDate null → 최저한 500,000", () => {
    const r = applyMinimumTaxBase(300_000, null);
    expect(r.minimum).toBe(500_000);
    expect(r.belowMinimumTaxBase).toBe(true);
    expect(r.giftTax).toBe(0);
  });
});
