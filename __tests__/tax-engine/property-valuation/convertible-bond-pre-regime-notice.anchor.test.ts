import { describe, it, expect } from "vitest";
import { evaluateConvertibleBond } from "@/lib/tax-engine/property-valuation";
import { convertibleBondPreRegimeNotice } from "@/lib/tax-engine/property-valuation-convertible-bond";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 현행 상증령 §58의2(2000.12.29. 전문개정)는 2001.1.1. 시행.
 * 1997.11.10.~2000.12.31. = 구 §58의2(「신종사채」·신주인수권증서 2항 체계, 부칙<제15509호> ②: 시행 후 최초 상속개시·증여분부터).
 * 1997.11.10. 전 = §58의2 없음. 계산은 막지 않고 안내만 한다(엔진 경고 + 카드 안내 공용 헬퍼).
 */

const item = (date: string, p: Partial<EstateItem> = {}): EstateItem => ({
  id: "cb-pre",
  name: "전환사채",
  category: "convertible_bond",
  cbSecurityType: "convertible_bond",
  cbTradedOnExchange: false,
  cbValuationDate: new Date(date),
  cbExpertAppraisalUsed: true,
  cbExpertAppraisals: [100_000_000, 100_000_000],
  ...p,
});

describe("전환사채등 — 2001.1.1. 전 평가기준일 구 §58의2 안내", () => {
  it("[PR-1] 경계: 2000-12-31 → 구 §58의2 안내 / 2001-01-01 → 안내 없음", () => {
    expect(convertibleBondPreRegimeNotice("2000-12-31")).toContain("구 상증령 §58의2(1997.11.10. 신설)");
    expect(convertibleBondPreRegimeNotice("2001-01-01")).toBeUndefined();
    expect(convertibleBondPreRegimeNotice(undefined)).toBeUndefined();
  });

  it("[PR-2] 경계: 1997-11-10 → 구 §58의2 안내 / 1997-11-09 → 조문 신설 전 안내", () => {
    expect(convertibleBondPreRegimeNotice("1997-11-10")).toContain("신종사채");
    expect(convertibleBondPreRegimeNotice("1997-11-09")).toContain("신설되기 전");
  });

  it("[PR-3] 엔진 경고 — 비거래소 평균액 경로에도 실리고 계산은 그대로", () => {
    const r = evaluateConvertibleBond(item("2000-06-30"));
    expect(r.valuatedAmount).toBe(100_000_000);
    expect(r.warnings).toContain(convertibleBondPreRegimeNotice("2000-06-30"));
  });

  it("[PR-4] 엔진 경고 — 거래소 거래 경로에도 실린다", () => {
    const r = evaluateConvertibleBond(
      item("2000-06-30", {
        cbTradedOnExchange: true,
        cbHasTradeRecord: true,
        cbExchange2mAvg: 90_000_000,
        cbExchangeLatestPrice: 95_000_000,
      }),
    );
    expect(r.valuatedAmount).toBe(95_000_000);
    expect(r.warnings).toContain(convertibleBondPreRegimeNotice("2000-06-30"));
  });

  it("[PR-5] 2001-01-01 이후 평가기준일은 경고 없음", () => {
    const r = evaluateConvertibleBond(item("2001-01-01"));
    expect(r.warnings).toEqual([]);
  });
});
