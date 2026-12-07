/**
 * 물납 유가증권 수납가액 (상증령 §75①3호) — anchor
 *
 * 교재 「평가액이 50% 이상 하락한 경우 수납가액 계산사례」(서일 46014-10196 편집):
 *   협회등록주식 102,000주 × 15,000원 = 1,530,000,000원, 물납신청세액 396,000,000원,
 *   2003.1.31. 물납 신청. 발송일 전일 주가 10,000 / 5,000 / 3,000원 세 경우와
 *   2002.12.31. 이전 신청(하락 규정 없음) 한 경우.
 * 교재는 증여세 사례지만 §75①3호 산식은 상속·증여 공통 문언(2020.2.10. 이전 「상속재산 또는 증여재산」)이라
 * 수납가액·물납 주식 수 산식 검증에 그대로 쓴다.
 */
import { describe, it, expect } from "vitest";
import { calcSecuritiesAcceptance } from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import { acceptanceStockShares } from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { SecuritiesAcceptanceInput } from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";

const TEXTBOOK: SecuritiesAcceptanceInput = {
  applicationDate: "2003-01-31",
  requestedTax: 396_000_000,
  shares: 102_000,
  baseTotalValue: 1_530_000_000,
  noticeUnitValue: 15_000,
  declineReasonApplies: true,
  otherEstateValue: 0,
};

describe("교재 사례 — 2003.1.1. 이후 신청 (100분의 50)", () => {
  it("㉮ 10,000원 — 하락 5,000원 < 7,500원 → 평가기준일 가액으로 26,400주", () => {
    const r = calcSecuritiesAcceptance({ ...TEXTBOOK, noticeUnitValue: 10_000 });
    expect(r.era).toBe("rate50");
    expect(r.meetsDeclineRate).toBe(false);
    expect(r.revalued).toBe(false);
    expect(r.acceptanceTotalValue).toBe(1_530_000_000);
    expect(r.sharesToPay).toBe(26_400);
    expect(r.paidValue).toBe(396_000_000);
    expect(r.remainingTax).toBe(0);
  });

  it("㉯ 5,000원 — 50% 이상 하락 → 510,000,000원 평가, 79,200주", () => {
    const r = calcSecuritiesAcceptance({ ...TEXTBOOK, noticeUnitValue: 5_000 });
    expect(r.meetsDeclineRate).toBe(true);
    expect(r.revalued).toBe(true);
    expect(r.noticeTotalValue).toBe(510_000_000);
    expect(r.shortfallAddition).toBe(0);
    expect(r.acceptanceTotalValue).toBe(510_000_000);
    expect(r.sharesToPay).toBe(79_200);
    expect(r.paidValue).toBe(396_000_000);
    expect(r.remainingTax).toBe(0);
  });

  it("㉰ 3,000원 — 전체 306,000,000원 < 396,000,000원 → 미달 90,000,000원 가산, 102,000주 전부", () => {
    const r = calcSecuritiesAcceptance({ ...TEXTBOOK, noticeUnitValue: 3_000 });
    expect(r.revalued).toBe(true);
    expect(r.noticeTotalValue).toBe(306_000_000);
    expect(r.shortfallAddition).toBe(90_000_000);
    expect(r.acceptanceTotalValue).toBe(396_000_000);
    expect(r.sharesToPay).toBe(102_000);
    expect(r.paidValue).toBe(396_000_000);
    expect(r.remainingTax).toBe(0);
  });
});

describe("교재 ② — 2002.12.31. 이전 신청: 하락 규정 없음", () => {
  it("5,000원으로 하락해도 15,000원으로 26,400주", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      applicationDate: "2002-12-31",
      noticeUnitValue: 5_000,
    });
    expect(r.era).toBe("pre2003");
    expect(r.thresholdPercent).toBeNull();
    expect(r.revalued).toBe(false);
    expect(r.sharesToPay).toBe(26_400);
  });
});

describe("시기 경계 — 2020.2.11. 이후 신청은 100분의 30", () => {
  // 하락률 40% (15,000 → 9,000): 50% 기준이면 미달, 30% 기준이면 충족
  it("2020-02-10 신청 → 50% 기준이라 재평가 안 함", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      applicationDate: "2020-02-10",
      noticeUnitValue: 9_000,
    });
    expect(r.era).toBe("rate50");
    expect(r.revalued).toBe(false);
    expect(r.sharesToPay).toBe(26_400);
  });

  it("2020-02-11 신청 → 30% 기준이라 9,000원으로 44,000주", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      applicationDate: "2020-02-11",
      noticeUnitValue: 9_000,
    });
    expect(r.era).toBe("rate30");
    expect(r.thresholdPercent).toBe(30);
    expect(r.revalued).toBe(true);
    expect(r.acceptanceTotalValue).toBe(918_000_000);
    expect(r.sharesToPay).toBe(44_000);
    expect(r.paidValue).toBe(396_000_000);
  });

  it("정확히 30% 하락(10,500원)은 「이상」이라 충족", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      applicationDate: "2026-01-01",
      noticeUnitValue: 10_500,
    });
    expect(r.declineAmount).toBe(459_000_000);
    expect(r.meetsDeclineRate).toBe(true);
  });
});

describe("하락 사유 미해당 — 평가기준일 가액", () => {
  it("50% 이상 하락했어도 사유가 없으면 15,000원으로 26,400주 · 가산 없음", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      noticeUnitValue: 3_000,
      declineReasonApplies: false,
    });
    expect(r.meetsDeclineRate).toBe(true);
    expect(r.revalued).toBe(false);
    expect(r.shortfallAddition).toBe(0);
    expect(r.sharesToPay).toBe(26_400);
  });
});

describe("3호 후단 — 다른 상속재산 합산", () => {
  it("다른 재산을 더하면 신청세액 이상 → 가산 없음, 전량 물납 후 90,000,000원 남음", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      noticeUnitValue: 3_000,
      otherEstateValue: 100_000_000,
    });
    expect(r.shortfallAddition).toBe(0);
    expect(r.acceptanceTotalValue).toBe(306_000_000);
    expect(r.sharesToPay).toBe(102_000);
    expect(r.remainingTax).toBe(90_000_000);
  });

  it("다른 재산을 더해도 모자라면 남은 미달분만 가산 + 근거 안내(확인 필요 아님)", () => {
    const r = calcSecuritiesAcceptance({
      ...TEXTBOOK,
      noticeUnitValue: 3_000,
      otherEstateValue: 50_000_000,
    });
    expect(r.shortfallAddition).toBe(40_000_000);
    expect(r.acceptanceTotalValue).toBe(346_000_000);
    expect(r.sharesToPay).toBe(102_000);
    expect(r.remainingTax).toBe(50_000_000);
    expect(r.warnings.some((w) => w.includes("확인 필요"))).toBe(false);
    expect(r.warnings.some((w) => w.includes("합산하고도 모자란 금액만 가산"))).toBe(true);
  });
});

describe("1주 미만", () => {
  it("나누어떨어지지 않으면 1주 미만 버림 · 남는 세액 표시", () => {
    // 수납가액 1주 15,000원, 신청세액 100,000,000원 → 6,666.66…주
    const r = calcSecuritiesAcceptance({ ...TEXTBOOK, requestedTax: 100_000_000 });
    expect(r.sharesToPay).toBe(6_666);
    expect(r.paidValue).toBe(99_990_000);
    expect(r.remainingTax).toBe(10_000);
    // 올림 시 초과분은 포기·국가 증여 조건 — 근거 해석 안내(확인 필요 아님)
    expect(r.warnings.some((w) => w.includes("재재산46014-151"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("확인이 필요"))).toBe(false);
  });
});

describe("acceptanceStockShares — 현행 §74① 충당 가능 주식만", () => {
  const base = { id: "s1", name: "A사", category: "listed_stock" } as unknown as EstateItem;
  it("처분 제한 없는 상장주식 → 0 (§74①2호가목 본문 제외)", () => {
    expect(acceptanceStockShares({ ...base, listedStockShares: 102_000 })).toBe(0);
  });
  it("최초 상장 + 처분 제한 상장주식 → listedStockShares", () => {
    expect(
      acceptanceStockShares({ ...base, listedStockShares: 102_000, isNewlyListedDisposalRestricted: true }),
    ).toBe(102_000);
  });
  it("비상장주식 → 소유 주식 수", () => {
    expect(
      acceptanceStockShares({
        ...base,
        category: "unlisted_stock",
        unlistedStockData: { totalShares: 500_000, ownedShares: 102_000 },
      } as unknown as EstateItem),
    ).toBe(102_000);
  });
  it("국채·공채 → 0", () => {
    expect(
      acceptanceStockShares({ ...base, listedStockShares: 10, isGovernmentBond: true }),
    ).toBe(0);
  });
});
