import { describe, it, expect } from "vitest";
import { evaluateConvertibleBond } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 집행기준 63-58의2-6 신주인수권부사채의 평가사례 — 2009·2010년판(적정할인율 6.5%, 2010.11.5.부터 8%).
 * 같은 사례의 2015·2016년판(8%)은 convertible-bond-58-2.test.ts cb-C0·cb-C.
 * 발행 2009.1.1. · 액면 10억(액면발행, 상환할증 없음) · 만기 3년 · 사채발행이율 3%
 * · 신주인수권 행사 가능 2010.2.1.부터 · 사채 10,000원당 신주 1주를 8,000원에 · 2010.4.1. 시가 12,000원 · 직전기 배당 없음.
 */

const item = (p: Partial<EstateItem>): EstateItem => ({
  id: "bw-2009",
  name: "신주인수권부사채 교재 2009",
  category: "convertible_bond",
  cbTradedOnExchange: false,
  cbPrincipal: 1_000_000_000,
  cbCouponRate: 3,
  cbMaturityYears: 3,
  cbHasRedemptionPremium: false,
  ...p,
});

const convertibleII = {
  cbConvertible: true,
  cbConvertibleShareValue: 1_200_000_000, // @12,000 × 100,000주
  cbSubscriptionPrice: 800_000_000, // @8,000 × 100,000주
  cbValuationDate: new Date("2010-04-01"),
} satisfies Partial<EstateItem>;

describe("집행기준 63-58의2-6 신주인수권부사채 평가사례 (2009·2010년판, 적정할인율 6.5%)", () => {
  it("(Ⅰ 2009.11.1.) 신주인수권부사채 = 10억 + 발생이자 304/365 = 1,024,986,301", () => {
    const r = evaluateConvertibleBond(
      item({
        cbSecurityType: "bond_with_warrant",
        cbConvertible: false,
        cbInterestBaseDate: new Date("2009-01-01"), // 발행일 = 이자기산일
        cbValuationDate: new Date("2009-11-01"),
      }),
    );
    expect(r.valuatedAmount).toBe(1_024_986_301);
  });

  it("(Ⅰ 2009.11.1.) 행사금지기간 신주인수권증권 = 10억 − 907,303,357(6.5%) = 92,696,643", () => {
    const r = evaluateConvertibleBond(
      item({
        cbSecurityType: "warrant_certificate",
        cbConvertible: false,
        cbValuationDate: new Date("2009-11-01"),
      }),
    );
    expect(r.breakdown.find((s) => s.label.startsWith("(−) PV at 적정할인율"))?.amount).toBe(-907_303_357);
    expect(r.valuatedAmount).toBe(92_696_643);
  });

  it("(Ⅱ 2010.4.1.) 행사가능기간 신주인수권증권 = Max(92,696,643, 12억 − 8억) = 400,000,000", () => {
    const r = evaluateConvertibleBond(item({ cbSecurityType: "warrant_certificate", ...convertibleII }));
    expect(r.breakdown[0].amount).toBe(92_696_643);
    expect(r.valuatedAmount).toBe(400_000_000);
  });

  it("(Ⅱ 2010.4.1.) 신주인수권부사채 = 1,007,479,452 − 92,696,643 + 400,000,000 = 1,314,782,809", () => {
    const r = evaluateConvertibleBond(
      item({
        cbSecurityType: "bond_with_warrant",
        ...convertibleII,
        cbInterestBaseDate: new Date("2009-12-31"), // 교재 91/365 — 직전 이자지급일 기준(cb-A2와 같은 입력)
      }),
    );
    const amounts = r.breakdown.map((s) => s.amount);
    expect(amounts.slice(0, 3)).toEqual([1_007_479_452, 92_696_643, 400_000_000]);
    expect(r.valuatedAmount).toBe(1_314_782_809);
  });
});
