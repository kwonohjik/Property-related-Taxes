/**
 * 상증법 §37 — 집행기준 37-0-1·37-27-1 대조 후속 anchor.
 *
 * 1) §37② 적정이자율 = 담보 이용 개시일 기준 시기별 율(영 §27⑤ → 영 §31의4① 본문). 4.6% 고정 금지.
 * 2) 2016.1.1. 전 개시분(법률 제13557호 부칙 §1·§2): §37② 무상담보 규정 없음(범위 밖 차단) ·
 *    §37①은 특수관계인 부동산만 대상(구 §37①).
 * 3) §37① 괄호(「이하 이 조에서 같다」 — ②에도 미침): 소유자와 함께 거주하는 주택·딸린 토지 제외.
 * 4) 영 §27②(2019.2.12. 이후 증여분 — 영 제29533호 부칙 §2): 여러 명이 함께 쓰면 이 사람 몫만큼만.
 */
import { describe, it, expect } from "vitest";
import { calcFreeRealEstateGift } from "@/lib/tax-engine/gift-deemed/free-realestate-use";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import type { FreeRealEstateInput } from "@/lib/tax-engine/gift-deemed/types";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const collateral = (giftDate: string, extra: Partial<FreeRealEstateInput> = {}) =>
  calcFreeRealEstateGift({ subType: "collateral", loanAmount: 1_000_000_000, actualInterestPaid: 0, isRelatedParty: true, giftDate: d(giftDate), ...extra });
const freeUse = (extra: Partial<FreeRealEstateInput> = {}) =>
  calcFreeRealEstateGift({ subType: "free_use", propertyValue: 5_000_000_000, isRelatedParty: true, ...extra });

describe("§37② 적정이자율 — 담보 이용 개시일 기준", () => {
  it("2016-02-01 개시 → 8.5% · 10억 × 8.5% = 85,000,000", () => {
    const r = collateral("2016-02-01");
    expect(r.deemedGiftValue).toBe(85_000_000);
    expect(r.breakdown.some((s) => s.label.includes("8.5%"))).toBe(true);
  });
  it("2016-03-20 개시 → 8.5% · 2016-03-21 개시 → 4.6% (상증칙 §10의5 제557호 부칙 §2)", () => {
    expect(collateral("2016-03-20").deemedGiftValue).toBe(85_000_000);
    expect(collateral("2016-03-21").deemedGiftValue).toBe(46_000_000);
  });
  it("2026-01-01 개시 → 4.6% · 46,000,000 (현행 회귀 0)", () => {
    const r = collateral("2026-01-01");
    expect(r.deemedGiftValue).toBe(46_000_000);
    expect(r.breakdown.some((s) => s.label.includes("4.6%"))).toBe(true);
  });
  it("다기간 — 기간마다 그 개시일 율", () => {
    const r = calcFreeRealEstateGift({
      subType: "collateral",
      isRelatedParty: true,
      periods: [
        { startDate: "2016-02-01", loanAmount: 1_000_000_000, actualInterestPaid: 0 },
        { startDate: "2017-02-02", loanAmount: 1_000_000_000, actualInterestPaid: 0 },
      ],
    });
    expect(r.deemedGiftValue).toBe(85_000_000);
    expect(r.periodBreakdown?.map((p) => p.benefit)).toEqual([85_000_000, 46_000_000]);
  });
});

describe("2016.1.1. 전 개시분 — 구 §37", () => {
  it("무상담보 2015-12-31 → §37② 시행 전이라 차단(TaxCalculationError)", () => {
    expect(() => collateral("2015-12-31")).toThrow(TaxCalculationError);
  });
  it("무상담보 다기간 첫 기간 2015-06-01 → 차단", () => {
    expect(() =>
      calcFreeRealEstateGift({
        subType: "collateral",
        isRelatedParty: true,
        periods: [{ startDate: "2015-06-01", loanAmount: 1_000_000_000, actualInterestPaid: 0 }],
      }),
    ).toThrow(TaxCalculationError);
  });
  it("무상사용 · 특수관계 없음 · 2015-12-31 → 과세 제외(구 §37①은 특수관계인 부동산만)", () => {
    const r = freeUse({ isRelatedParty: false, hasJustifiableReason: false, giftDate: d("2015-12-31") });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("특수관계인");
  });
  it("무상사용 · 특수관계 없음 · 2016-01-01 → 정당한 사유 없으면 과세", () => {
    const r = freeUse({ isRelatedParty: false, hasJustifiableReason: false, giftDate: d("2016-01-01") });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(379_078_675);
  });
  it("무상사용 · 특수관계인 · 2015-12-31 → 과세(구법도 대상)", () => {
    expect(freeUse({ giftDate: d("2015-12-31") }).deemedGiftValue).toBe(379_078_675);
  });
});

describe("§37① 괄호 — 소유자와 함께 거주하는 주택 제외", () => {
  it("무상사용 → 과세 제외", () => {
    const r = freeUse({ cohabitsWithOwner: true });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("함께 거주");
  });
  it("무상담보도 제외(「이하 이 조에서 같다」)", () => {
    const r = collateral("2026-01-01", { cohabitsWithOwner: true });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
});

describe("영 §27② — 여러 명이 함께 무상사용", () => {
  it("면적 불분명 · 2명 중 1명 몫 → 부동산가액 25억 기준 189,539,337", () => {
    const r = freeUse({ giftDate: d("2020-03-15"), jointUse: { basis: "equal", ownCount: 1, userCount: 2 } });
    expect(r.deemedGiftValue).toBe(189_539_337);
    expect(r.breakdown.some((s) => s.amount === 2_500_000_000)).toBe(true);
  });
  it("면적 분명 · 84.95㎡ / 169.9㎡ → 같은 값", () => {
    const r = freeUse({ giftDate: d("2020-03-15"), jointUse: { basis: "area", ownArea: 84.95, totalArea: 169.9 } });
    expect(r.deemedGiftValue).toBe(189_539_337);
  });
  it("대표사용자 — 4명 중 친족 3명 몫 → 37.5억 기준", () => {
    const r = freeUse({ giftDate: d("2020-03-15"), jointUse: { basis: "equal", ownCount: 3, userCount: 4 } });
    expect(r.breakdown.some((s) => s.amount === 3_750_000_000)).toBe(true);
  });
  it("다기간 — 기간마다 같은 몫", () => {
    const r = calcFreeRealEstateGift({
      subType: "free_use",
      isRelatedParty: true,
      jointUse: { basis: "equal", ownCount: 1, userCount: 2 },
      periods: [
        { startDate: "2020-03-15", propertyValue: 5_000_000_000 },
        { startDate: "2025-03-16", propertyValue: 2_500_000_000 },
      ],
    });
    expect(r.periodBreakdown?.map((p) => p.benefit)).toEqual([189_539_337, 94_769_668]);
  });
  it("2019-02-11 개시 → 구 영 §27①(실지사용자 1명) 시기라 차단", () => {
    expect(() => freeUse({ giftDate: d("2019-02-11"), jointUse: { basis: "equal", ownCount: 1, userCount: 2 } })).toThrow(
      TaxCalculationError,
    );
  });
});
