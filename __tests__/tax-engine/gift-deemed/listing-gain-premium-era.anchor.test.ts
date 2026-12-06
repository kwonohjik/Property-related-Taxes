/**
 * §41의3 상장이익 — 정산기준일 1주당 평가가액의 §63③ 최대주주 할증 평가기준일별 가산율 (2026-12-06).
 *
 * 평가기준일 = 정산기준일(령 §31의3① 1호 「정산기준일 현재 1주당 평가가액(법 제63조에 따라 평가한 가액)」).
 * 정산기준일 2019.12.31. 이전 + 최대주주 + 배제 대상 아님이면 50% 초과 여부로 100분의 20 ↔ 30.
 * 시료: 정산가 50,000 · 취득 10,000 · 기업가치 5,000 · 20,000주 (할증 없음 700,000,000).
 */
import { describe, expect, it } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import {
  isListingGainOver50Required,
  listingGainSettlementDate,
  resolveListingGainPremium,
} from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import { listingGainSchema } from "@/lib/validators/gift-deemed-input-phase3";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";

const base = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const dated = (eventDate: string, extra: Partial<ListingGainInput> = {}): ListingGainInput => ({
  ...base,
  acquisitionDate: "2016-06-01",
  eventDate,
  listedMarket: "kospi",
  ...extra,
});

describe("정산기준일 도출 · 술어", () => {
  it("상장일 + 3개월 = 정산기준일, 보유자 사유가 있으면 그날, 날짜 없음/오류 = undefined", () => {
    expect(listingGainSettlementDate({ eventDate: "2019-10-15" })).toBe("2020-01-15");
    expect(listingGainSettlementDate({ eventDate: "2019-10-15", settlementEvent: { kind: "transfer", date: "2019-11-20" } })).toBe("2019-11-20");
    expect(listingGainSettlementDate({})).toBeUndefined();
    expect(listingGainSettlementDate({ eventDate: "2019-02-30" })).toBeUndefined();
  });
  it("isListingGainOver50Required — 정산기준일 2019.12.31. 이전·최대주주·배제 아님만", () => {
    const m = { isMajorShareholder: true } as const;
    expect(isListingGainOver50Required({ ...m, eventDate: "2019-09-30" })).toBe(true); // 정산 2019-12-30
    expect(isListingGainOver50Required({ ...m, eventDate: "2019-10-01" })).toBe(false); // 정산 2020-01-01
    expect(isListingGainOver50Required({ ...m, eventDate: "2019-10-01", settlementEvent: { kind: "gift", date: "2019-12-31" } })).toBe(true);
    expect(isListingGainOver50Required({ ...m, isSurchargeExemptEntity: true, eventDate: "2018-01-01" })).toBe(false);
    expect(isListingGainOver50Required({ isMajorShareholder: false, eventDate: "2018-01-01" })).toBe(false);
    expect(isListingGainOver50Required({ ...m })).toBe(false);
  });
});

describe("calcListingGainGift 할증률", () => {
  it("[LP-1] 날짜 없음(종전 경로) → 20% 고정 · 900,000,000 (MS-1 회귀)", () => {
    expect(calcListingGainGift({ ...base, isMajorShareholder: true }).deemedGiftValue).toBe(900_000_000);
  });
  it("[LP-2] 정산기준일 2020.1.1. 이후 + 50% 초과 입력 → 20% (30% 단계 폐지) 900,000,000", () => {
    const r = calcListingGainGift(dated("2019-10-01", { isMajorShareholder: true, isMajorShareholderOver50: true }));
    expect(r.deemedGiftValue).toBe(900_000_000);
  });
  it("[LP-3] 정산기준일 2019-12-30 + 50% 초과 → 30%: (65,000−10,000−5,000)×20,000 = 1,000,000,000", () => {
    const r = calcListingGainGift(dated("2019-09-30", { isMajorShareholder: true, isMajorShareholderOver50: true }));
    expect(r.deemedGiftValue).toBe(1_000_000_000);
    expect(r.breakdown.find((s) => s.label === "최대주주 할증 (30% 가산)")?.amount).toBe(15_000);
  });
  it("[LP-4] 정산기준일 2019-12-30 + 50% 이하 → 20% 900,000,000", () => {
    const r = calcListingGainGift(dated("2019-09-30", { isMajorShareholder: true, isMajorShareholderOver50: false }));
    expect(r.deemedGiftValue).toBe(900_000_000);
  });
  it("[LP-5] 정산기준일 2019 이전 + 50% 미입력(도달 불가 방어) → 20% + 확인 필요 고지", () => {
    const r = calcListingGainGift(dated("2019-09-30", { isMajorShareholder: true }));
    expect(r.deemedGiftValue).toBe(900_000_000);
    expect(r.breakdown.find((s) => s.label === "최대주주 할증 (20% 가산)")?.note).toContain("확인 필요");
  });
  it("[LP-6] 배제 대상이면 50% 초과여도 할증 없음 700,000,000", () => {
    const r = calcListingGainGift(dated("2019-09-30", { isMajorShareholder: true, isSurchargeExemptEntity: true, isMajorShareholderOver50: true }));
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
  it("resolveListingGainPremium — 정수 가산(소수 곱 아님)", () => {
    expect(resolveListingGainPremium({ isMajorShareholder: true, eventDate: "2019-09-30", isMajorShareholderOver50: true }).apply(100)).toBe(130);
    expect(resolveListingGainPremium({}).percent).toBe(0);
  });
});

describe("⑫ — 50% 초과 필수 (listing_gain 스키마·required-refines)", () => {
  const wire = (extra: Record<string, unknown>) => ({
    type: "listing_gain",
    ...base,
    acquisitionDate: "2016-06-01",
    eventDate: "2019-09-30",
    listedMarket: "kospi",
    acquisitionRoute: "gift_from_major",
    relatedToMajor: "yes",
    sourceIsMajor: "yes",
    isMajorShareholder: true,
    ...extra,
  });
  const issues = (extra: Record<string, unknown>) => {
    const r = deemedGiftInputSchema.safeParse(wire(extra));
    return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
  };
  it("스키마가 isMajorShareholderOver50을 strip하지 않는다", () => {
    const r = listingGainSchema.safeParse(wire({ isMajorShareholderOver50: true }));
    expect(r.success).toBe(true);
    expect(r.success && r.data.isMajorShareholderOver50).toBe(true);
  });
  it("정산기준일 2019 이전 + 50% 미입력 → isMajorShareholderOver50 400", () => {
    expect(issues({})).toContain("isMajorShareholderOver50");
    expect(issues({ isMajorShareholderOver50: false })).not.toContain("isMajorShareholderOver50");
  });
  it("정산기준일 2020 이후·배제 대상·최대주주 아님 → 요구 없음", () => {
    expect(issues({ eventDate: "2019-10-01" })).not.toContain("isMajorShareholderOver50");
    expect(issues({ isSurchargeExemptEntity: true })).not.toContain("isMajorShareholderOver50");
    expect(issues({ isMajorShareholder: false })).not.toContain("isMajorShareholderOver50");
  });
});
