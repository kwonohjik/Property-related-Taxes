import { describe, it, expect } from "vitest";
import { evaluateConvertibleBond } from "@/lib/tax-engine/property-valuation";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 상증령 §58의2② 단서 → §58①2호나목 단서 → 상증칙 §18의2① — 거래소 거래 전환사채등(①)이 아닌
 * 전환사채등·신주인수권증서는 둘 이상의 자가 평가한 금액의 평균액으로 할 수 있다(집행기준 63-58의2-1 (2)).
 * 평균액은 원 미만 절사. 켜면 산식 입력(원금 등)은 요구하지 않는다.
 */

const base = (p: Partial<EstateItem>): EstateItem => ({
  id: "cb-ea",
  name: "전환사채",
  category: "convertible_bond",
  cbSecurityType: "convertible_bond",
  cbTradedOnExchange: false,
  cbValuationDate: new Date("2026-06-01"),
  ...p,
});

const zodPaths = (it: EstateItem) => {
  const r = estateItemSchema.safeParse(JSON.parse(JSON.stringify(it)));
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("전환사채등 §58의2② 단서 — 둘 이상의 자 평가 평균액", () => {
  it("[EA-1] 비거래소 전환사채 — 2곳 평균 원 미만 절사 (1,000,000,001 + 1,000,000,000 → 1,000,000,000)", () => {
    const r = evaluateConvertibleBond(
      base({ cbExpertAppraisalUsed: true, cbExpertAppraisals: [1_000_000_001, 1_000_000_000] }),
    );
    expect(r.valuatedAmount).toBe(1_000_000_000);
    expect(r.breakdown.at(-1)?.label).toBe("둘 이상의 자가 평가한 금액의 평균액 (2곳)");
  });

  it("[EA-2] 3곳 평균 — (510,000,000 + 512,000,000 + 515,000,000) / 3 = 512,333,333", () => {
    const r = evaluateConvertibleBond(
      base({
        cbSecurityType: "bond_with_warrant",
        cbExpertAppraisalUsed: true,
        cbExpertAppraisals: [510_000_000, 512_000_000, 515_000_000],
      }),
    );
    expect(r.valuatedAmount).toBe(512_333_333);
  });

  it("[EA-3] 거래소 거래 신주인수권증서도 ② 대상 — 평균액 적용", () => {
    const r = evaluateConvertibleBond(
      base({
        cbSecurityType: "preemptive_right",
        cbTradedOnExchange: true,
        cbExchange2mAvg: 300_000_000,
        cbExpertAppraisalUsed: true,
        cbExpertAppraisals: [400_000_000, 400_000_000],
      }),
    );
    expect(r.valuatedAmount).toBe(400_000_000);
  });

  it("[EA-4] 거래소 거래 전환사채(①)는 단서 대상 아님 — 켜져 있어도 거래소 평가", () => {
    const r = evaluateConvertibleBond(
      base({
        cbTradedOnExchange: true,
        cbHasTradeRecord: true,
        cbExchange2mAvg: 510_000_000,
        cbExchangeLatestPrice: 512_000_000,
        cbExpertAppraisalUsed: true,
        cbExpertAppraisals: [1, 1],
      }),
    );
    expect(r.valuatedAmount).toBe(512_000_000);
  });

  it("[EA-5] 끄면 종전 산식 (교재 63-58의2-2 Ⅰ 512,493,150 불변)", () => {
    const r = evaluateConvertibleBond(
      base({
        cbExpertAppraisalUsed: false,
        cbExpertAppraisals: [1, 1],
        cbConvertible: false,
        cbPrincipal: 500_000_000,
        cbCouponRate: 3,
        cbMaturityYears: 3,
        cbHasRedemptionPremium: false,
        cbInterestBaseDate: new Date("2009-01-01"),
        cbValuationDate: new Date("2009-11-01"),
      }),
    );
    expect(r.valuatedAmount).toBe(512_493_150);
  });

  it("[EA-6] 평가액 1곳뿐·빈 칸 → 엔진 거부", () => {
    expect(() =>
      evaluateConvertibleBond(base({ cbExpertAppraisalUsed: true, cbExpertAppraisals: [500_000_000] })),
    ).toThrow(/둘 이상/);
    expect(() =>
      evaluateConvertibleBond(base({ cbExpertAppraisalUsed: true, cbExpertAppraisals: [500_000_000, 0] })),
    ).toThrow(/둘 이상/);
  });

  it("[EA-Z1] ⑫ — 켜면 원금·만기 없이 통과하고 두 필드를 strip하지 않는다", () => {
    const it = base({ cbExpertAppraisalUsed: true, cbExpertAppraisals: [500_000_000, 510_000_000] });
    expect(zodPaths(it)).toEqual([]);
    const r = estateItemSchema.safeParse(JSON.parse(JSON.stringify(it)));
    const parsed = r.success ? (r.data as unknown as EstateItem) : undefined;
    expect(parsed?.cbExpertAppraisalUsed).toBe(true);
    expect(parsed?.cbExpertAppraisals).toEqual([500_000_000, 510_000_000]);
  });

  it("[EA-Z2] ⑫ — 1곳뿐·미입력·빈 칸은 차단", () => {
    expect(zodPaths(base({ cbExpertAppraisalUsed: true, cbExpertAppraisals: [500_000_000] }))).toEqual([
      "cbExpertAppraisals",
    ]);
    expect(zodPaths(base({ cbExpertAppraisalUsed: true }))).toEqual(["cbExpertAppraisals"]);
    expect(zodPaths(base({ cbExpertAppraisalUsed: true, cbExpertAppraisals: [1, 0] }))).toEqual([
      "cbExpertAppraisals",
    ]);
  });

  it("[EA-Z3] ⑫ — 거래소 거래 전환사채는 켜져 있어도 거래소 칸을 요구", () => {
    const paths = zodPaths(
      base({ cbTradedOnExchange: true, cbHasTradeRecord: true, cbExpertAppraisalUsed: true, cbExpertAppraisals: [1, 1] }),
    );
    expect(paths).toEqual(["cbExchange2mAvg", "cbExchangeLatestPrice"]);
  });
});
