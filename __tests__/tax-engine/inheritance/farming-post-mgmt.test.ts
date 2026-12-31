/**
 * 영농상속공제 사후관리 추징 (F-7) — anchor 테스트
 *
 * 법령: 상증법 §18의3④⑥⑦ + 시행령 §16⑥⑦⑧ (KoreanLaw MCP 검증 2026-05-21 / 재검증 2026-07-17)
 * 계획서: docs/00-pm/inheritance-farming-followup.plan.md §2-5 (FP-1~10)
 *
 * ⚠️ 추징세액 = 상속세(baseTaxableAmount + 산입액) − 상속세(baseTaxableAmount) = §26 누진 marginal.
 *    §16⑦ "100%"는 과세가액 산입율(공제 전액). base=50억(최고구간) → 추징 = 산입액 × 50%.
 */

import { describe, expect, it } from "vitest";

import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";

/** §24 한도에 걸리지 않는 당초 신고 — 산입액이 과세표준에 그대로 더해진다(`base` = 당초 과세표준) */
const uncapped = (base: number) => ({ taxableEstateValue: base, rawTotalDeduction: 0, deductionLimit: base, appraisalFee: 0 });

const BASE: FarmingPostMgmtInput = {
  violation: "asset_disposed",
  disposedFarmingAssetValue: 3_000_000_000, totalFarmingAssetValue: 3_000_000_000, // 전부 처분 — 산입액 = 공제액
  violationDate: "2027-03-15",
  inheritanceStartDate: "2025-03-31",  // 5년 만료 2030-03-31 — violationDate 2027-03-15은 기간 내
  filingDeadline: "2025-09-30",  // 상속개시 2025-03-31 + 6개월
  originalReturn: uncapped(5_000_000_000),  // 50억 — §26 최고구간(50%)
  interestRate: 0.029,  // 연 2.9%
};

describe("calcFarmingPostMgmt — 영농상속공제 사후관리 §18의3④⑥", () => {
  it("FP-1: 5년 내 자산 처분 — 산입 20억 → 추징 marginal(10억) + 이자", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, BASE);
    expect(r.recaptureRequired).toBe(true);
    // 산입액 20억. 추징 = f(70억)−f(50억) = 30.4억−20.4억 = 10억 (20억×50%)
    expect(r.taxableAmountAddback).toBe(2_000_000_000);
    expect(r.recaptureAmount).toBe(1_000_000_000);
    expect(r.interestAmount).toBeGreaterThan(0);
    expect(r.totalRecapture).toBe(r.recaptureAmount + r.interestAmount);
  });

  it("FP-2: 5년 내 영농 중단 — 산입 15억 → 추징 marginal(7.5억)", () => {
    const r = calcFarmingPostMgmt(1_500_000_000, {
      ...BASE,
      violation: "farming_ceased",
    });
    expect(r.recaptureRequired).toBe(true);
    expect(r.recaptureAmount).toBe(750_000_000); // f(65억)−f(50억)
  });

  it("FP-3: 정당사유 heir_death → 면제", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      justifiedReason: "heir_death",
    });
    expect(r.recaptureRequired).toBe(false);
    expect(r.exemptedBy).toBe("heir_death");
    expect(r.recaptureAmount).toBe(0);
    expect(r.interestAmount).toBe(0);
    expect(r.totalRecapture).toBe(0);
  });

  it("FP-4: 정당사유 expropriation (수용) → 면제", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      justifiedReason: "expropriation",
    });
    expect(r.recaptureRequired).toBe(false);
    expect(r.exemptedBy).toBe("expropriation");
  });

  it("FP-5: 정당사유 land_exchange (농지 교환·분합) → 면제", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      justifiedReason: "land_exchange",
    });
    expect(r.recaptureRequired).toBe(false);
    expect(r.exemptedBy).toBe("land_exchange");
  });

  it("FP-6: 법인주식 처분 + maintainsMajorShareholder=true → 면제", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      justifiedReason: "corporate_stock_disposal",
      maintainsMajorShareholder: true,
      corporateStockDisposalGround: "payment_in_kind", // §16⑥6호 가목
    });
    expect(r.recaptureRequired).toBe(false);
    expect(r.exemptedBy).toBe("corporate_stock_disposal");
  });

  it("FP-7: 법인주식 처분 + maintainsMajorShareholder=false → 추징", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      justifiedReason: "corporate_stock_disposal",
      maintainsMajorShareholder: false,
    });
    expect(r.recaptureRequired).toBe(true);
    expect(r.exemptedBy).toBeUndefined();
    expect(r.recaptureAmount).toBe(1_000_000_000);
  });

  it("FP-8: filingDeadline 이전 violation → interestDays=0 (이상 입력)", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      violationDate: "2025-09-29",  // 신고기한 전
    });
    expect(r.interestDays).toBe(0);
    expect(r.interestAmount).toBe(0);
    expect(r.recaptureAmount).toBe(1_000_000_000);  // 추징은 적용(marginal)
  });

  it("FP-9: tax_fraud_conviction (§18의3⑥2호) + justifiedReason 무시 → 추징", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      violation: "tax_fraud_conviction",
      actDate: "2025-06-01",
      justifiedReason: "heir_death",  // 정당사유 입력했지만 §18의3⑥ 트랙이라 무시
    });
    expect(r.recaptureRequired).toBe(true);
    expect(r.exemptedBy).toBeUndefined();
    expect(r.recaptureAmount).toBe(1_000_000_000);
  });

  it("FP-10: 이자상당액 정확성 — 추징세액(marginal 10억) × 365일 × 2.9% / 365 = 29,000,000", () => {
    // 일수 = 신고기한 다음날(2025-10-01)부터 위반일까지 포함 (M-9 정정 후 가업 §18의2와 동일 관행).
    // 정확히 365일: differenceInDays(위반일, 신고기한) = 365 → 위반일 = 2026-09-30.
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      filingDeadline: "2025-09-30",
      violationDate: "2026-09-30",  // differenceInDays(2026-09-30, 2025-09-30) = 365
    });
    expect(r.interestDays).toBe(365);
    // 추징세액 = f(70억)−f(50억) = 10억. 이자 = 1,000,000,000 × 365 × 0.029 / 365 = 29,000,000
    expect(r.recaptureAmount).toBe(1_000_000_000);
    expect(r.interestAmount).toBe(29_000_000);
  });
});

describe("calcFarmingPostMgmt — 신고기한 §18의3⑦", () => {
  it("위반일이 속하는 달 말일 + 6개월 = 신고기한", () => {
    const r = calcFarmingPostMgmt(1_000_000_000, {
      ...BASE,
      violationDate: "2027-03-15",
    });
    // 2027-03-15 속하는 달 말일 = 2027-03-31 + 6개월 = 2027-09-30
    expect(r.reportDeadline).toBe("2027-09-30");
  });

  it("위반일이 윤년 2월 — 말일 정확 처리", () => {
    const r = calcFarmingPostMgmt(1_000_000_000, {
      ...BASE,
      violationDate: "2028-02-10",
    });
    // 2028은 윤년 → 2/29 말일부터 6개월 = 2028-08-31 (민법 §157·§160① — 말일 다음날부터 역으로 세어 만료 월의 말일)
    expect(r.reportDeadline).toBe("2028-08-31");
  });
});

describe("calcFarmingPostMgmt — 경계 케이스", () => {
  it("originalDeduction 음수 → 0 clamp", () => {
    const r = calcFarmingPostMgmt(-100_000, BASE);
    expect(r.recaptureAmount).toBe(0);
  });

  it("구간 넘나듦 — base 20억(40%) + 산입 20억 → 추징 < 산입액×50%", () => {
    // f(40억)−f(20억) = 15.4억 − 6.4억 = 9억. 산입액 20억×50%=10억보다 작다(10억이 40% 구간).
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      originalReturn: uncapped(2_000_000_000),
    });
    expect(r.taxableAmountAddback).toBe(2_000_000_000);
    expect(r.recaptureAmount).toBe(900_000_000);
  });

  it("interestRate=0 → interestAmount=0", () => {
    const r = calcFarmingPostMgmt(1_000_000_000, {
      ...BASE,
      interestRate: 0,
    });
    expect(r.interestAmount).toBe(0);
  });

  it("breakdown — 추징 적용 시 단계 명시", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, BASE);
    const labels = r.breakdown.map((s) => s.label);
    expect(labels.some((l) => l.includes("위반 사유"))).toBe(true);
    expect(labels.some((l) => l.includes("추징세액"))).toBe(true);
    expect(labels.some((l) => l.includes("이자상당액"))).toBe(true);
    expect(labels.some((l) => l.includes("신고기한"))).toBe(true);
  });

  it("breakdown — 면제 시 면제 사유 명시 + 추징 0", () => {
    const r = calcFarmingPostMgmt(2_000_000_000, {
      ...BASE,
      justifiedReason: "heir_death",
    });
    const labels = r.breakdown.map((s) => s.label);
    expect(labels.some((l) => l.includes("면제 적용"))).toBe(true);
    expect(labels.some((l) => l.includes("§16⑥1호"))).toBe(true);
  });

  // ============================================================
  // H-44 — §18의3④ 5년 사후관리기간 (상속개시일부터 5년 이내)
  //   상속개시 2025-03-31 → 5년 만료 addYears(,5)=2030-03-31 (민법 §157·§160②).
  // ============================================================
  describe("H-44 §18의3④ 5년 사후관리기간 게이트", () => {
    it("FP-H44a: 5년 경과 후(2030-04-01) 자산 처분 → 무추징 (종전 전액 추징 버그)", () => {
      const r = calcFarmingPostMgmt(2_000_000_000, {
        ...BASE,
        violationDate: "2030-04-01", // 2030-03-31 + 1일 = 기간 외
      });
      expect(r.recaptureRequired).toBe(false);
      expect(r.outsideManagementPeriod).toBe(true);
      expect(r.recaptureAmount).toBe(0);
      expect(r.interestAmount).toBe(0);
      expect(r.totalRecapture).toBe(0);
    });

    it("FP-H44b: 5년 경과 후 영농 중단 → 무추징", () => {
      const r = calcFarmingPostMgmt(1_500_000_000, {
        ...BASE,
        violation: "farming_ceased",
        violationDate: "2031-01-10",
      });
      expect(r.recaptureRequired).toBe(false);
      expect(r.outsideManagementPeriod).toBe(true);
    });

    it("FP-H44c: 경계 — 5년 만료일(2030-03-31) 당일 처분 → 기간 내(추징)", () => {
      const r = calcFarmingPostMgmt(2_000_000_000, {
        ...BASE,
        violationDate: "2030-03-31", // = addYears(start,5) → 이내
      });
      expect(r.recaptureRequired).toBe(true);
      expect(r.outsideManagementPeriod).toBeUndefined();
      expect(r.recaptureAmount).toBe(1_000_000_000);
    });

    it("FP-H44d: §18의3⑥ 조세포탈은 형 확정일이 5년 후여도 행위일이 대상 기간 안이면 추징", () => {
      const r = calcFarmingPostMgmt(2_000_000_000, {
        ...BASE,
        violation: "tax_fraud_conviction",
        violationDate: "2032-06-01", // 형 확정일 — ④의 5년 게이트는 ⑥ 트랙에 걸지 않는다
        actDate: "2029-06-01",
      });
      expect(r.recaptureRequired).toBe(true);
      expect(r.outsideManagementPeriod).toBeUndefined();
      expect(r.recaptureAmount).toBe(1_000_000_000);
    });
  });
});
