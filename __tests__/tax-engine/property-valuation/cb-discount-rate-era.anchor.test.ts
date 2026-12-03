import { describe, it, expect } from "vitest";
import { evaluateConvertibleBond } from "@/lib/tax-engine/property-valuation-convertible-bond";
import {
  resolveConvertibleBondDiscountRate,
  resolveReceivableDiscountRate,
} from "@/lib/tax-engine/data/gift-deemed-rates";

/**
 * 전환사채등 적정할인율(「상증령」§58의2②1호가목 · 「상증칙」§18의3) 시점별 — 8%는 **2010.11.5.**부터.
 * 교재 전환사채 계산사례 이자율표: 6.5%(2002.11.8.~2010.11.4.) · 8%(2010.11.5.~).
 * 장기채권(「상증칙」§18의2) 표는 8%가 2011.7.26.부터라 그대로 둔다(사용자 결정 2026-12-03: 전용 표 분리).
 */
describe("[CB-RATE-ERA] 전환사채등 적정할인율 — 2010.11.5. 경계", () => {
  it("전환사채등: 2010-11-04 6.5% · 2010-11-05 8% · 2022-06-30 8%", () => {
    expect(resolveConvertibleBondDiscountRate("2010-11-04")).toEqual({ numer: 65, denom: 1000 });
    expect(resolveConvertibleBondDiscountRate("2010-11-05")).toEqual({ numer: 80, denom: 1000 });
    expect(resolveConvertibleBondDiscountRate("2022-06-30")).toEqual({ numer: 80, denom: 1000 });
  });

  it("2010.11.4. 이전 구간은 장기채권 표와 같다(7.5% · 7.0% · 6.5%)", () => {
    for (const d of ["2001-06-01", "2002-08-01", "2005-01-01"]) {
      expect(resolveConvertibleBondDiscountRate(d)).toEqual(resolveReceivableDiscountRate(d));
    }
  });

  it("장기채권 표는 불변 — 2011-01-01 6.5% · 2011-07-26 8%", () => {
    expect(resolveReceivableDiscountRate("2011-01-01")).toEqual({ numer: 65, denom: 1000 });
    expect(resolveReceivableDiscountRate("2011-07-26")).toEqual({ numer: 80, denom: 1000 });
  });

  // 교재 신주인수권증권 사례(35억 · 발행이율 3% · 5년)의 1호가목 값 — 율만 바꿔 평가기준일 효과를 본다
  const warrant1a = (valuationDate: string) =>
    evaluateConvertibleBond({
      id: "bw",
      category: "convertible_bond",
      cbSecurityType: "warrant_certificate",
      cbValuationDate: valuationDate,
      cbPrincipal: 3_500_000_000,
      cbCouponRate: 3,
      cbMaturityYears: 5,
      cbConvertible: false, // 1호 가목 단독 값
    } as Parameters<typeof evaluateConvertibleBond>[0]).valuatedAmount;

  it("평가 — 2011-01-01은 8%로 698,724,256 (종전 6.5% 509,070,730) · 2010-11-04는 6.5% 509,070,730", () => {
    expect(warrant1a("2011-01-01")).toBe(698_724_256);
    expect(warrant1a("2022-06-30")).toBe(698_724_256);
    expect(warrant1a("2010-11-04")).toBe(509_070_730);
  });
});
