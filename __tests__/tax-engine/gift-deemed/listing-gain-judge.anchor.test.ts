/**
 * §41의3·§41의5 요건 판정 S1 — 기간(5년)·시장(코넥스 제외)·연혁(취득 2016.2.5. 전 차단)·정산기준일(민법)
 *
 * 계획서 docs/02-design/features/gift-listing-gain-requirement-judgement.plan.md §6 매트릭스 J-01~J-25.
 * 시료: T = LG-1(과세 700,000,000) · R = LG-R1(환급 refundBase 500,000,000) · F = LG-FAIL(기준 미달).
 */
import { describe, expect, it } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import {
  deriveSettlementDate,
  listingGainDateError,
} from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";

const T = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const R = { settlementPerSharePrice: 5_000, perShareAcqValue: 10_000, perShareCorpGrowth: 0, shares: 100_000 };
const F = { settlementPerSharePrice: 16_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };

const facts = (acquisitionDate: string, eventDate: string, extra: Partial<ListingGainInput> = {}) => ({
  acquisitionDate,
  eventDate,
  listedMarket: "kospi" as const,
  ...extra,
});

describe("J-01 판정 입력 없음 — 종전대로", () => {
  it("700,000,000 · judgment 없음", () => {
    const r = calcListingGainGift(T);
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment).toBeUndefined();
  });
});

describe("J-02~J-04 5년 이내 kospi — 결론 불변, 관계·경로는 판정 전(D-8)", () => {
  it("J-02 과세 700,000,000 · partially_established · 정산기준일 2023-09-01", () => {
    const r = calcListingGainGift({ ...T, ...facts("2020-03-15", "2023-06-01") });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.applied).toBe(true);
    expect(r.listingGainJudgment?.verdict).toBe("partially_established");
    expect(r.listingGainJudgment?.relation.fact).toBe("not_judged");
    expect(r.listingGainJudgment?.settlement).toEqual({ date: "2023-09-01", basis: "event_plus_3m" });
  });
  it("J-03 환급 500,000,000 그대로", () => {
    const r = calcListingGainGift({ ...R, ...facts("2020-03-15", "2023-06-01") });
    expect(r.direction).toBe("refund");
    expect(r.refundBase).toBe(500_000_000);
  });
  it("J-04 기준 미달은 none · 기존 사유", () => {
    const r = calcListingGainGift({ ...F, ...facts("2020-03-15", "2023-06-01") });
    expect(r.direction).toBe("none");
    expect(r.exclusionReason).toContain("기준금액");
  });
});

describe("J-05~J-09 5년 경계 (민법 초일 불산입 · 말일)", () => {
  it("J-05 만료일 당일(2025-03-15) 상장 → met", () => {
    const r = calcListingGainGift({ ...T, ...facts("2020-03-15", "2025-03-15") });
    expect(r.listingGainJudgment?.period).toEqual({ fact: "met", deadline: "2025-03-15" });
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
  it("J-06 다음날(2025-03-16) → not_established · 0 · 「5년 이내」", () => {
    const r = calcListingGainGift({ ...T, ...facts("2020-03-15", "2025-03-16") });
    expect(r.listingGainJudgment?.verdict).toBe("not_established");
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.direction).toBe("none");
    expect(r.exclusionReason).toContain("5년 이내(2025-03-15까지)");
  });
  it("J-07 5년 초과 환급 시료 → none · refundBase 0 · 환급세액 추정 없음", () => {
    const r = calcListingGainGift({ ...R, originalGiftTaxPaid: 100_000_000, ...facts("2020-03-15", "2025-03-16") });
    expect(r.direction).toBe("none");
    expect(r.refundBase).toBe(0);
    expect(r.refundTaxEstimate).toBeUndefined();
  });
  it("J-08 윤일 취득 2020-02-29 → 만료 2025-02-28 met / 03-01 unmet", () => {
    expect(calcListingGainGift({ ...T, ...facts("2020-02-29", "2025-02-28") }).deemedGiftValue).toBe(700_000_000);
    expect(calcListingGainGift({ ...T, ...facts("2020-02-29", "2025-03-01") }).deemedGiftValue).toBe(0);
  });
  it("J-09 말일 취득 2019-02-28 → 민법 만료 2024-02-29 (addYears면 02-28)", () => {
    const r = calcListingGainGift({ ...T, ...facts("2019-02-28", "2024-02-29") });
    expect(r.listingGainJudgment?.period.deadline).toBe("2024-02-29");
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
});

describe("J-10~J-14 시장 — 코넥스는 전 구간 제외", () => {
  it("J-10 konex 과세 시료 → 0 · 이전상장 안내", () => {
    const r = calcListingGainGift({ ...T, ...facts("2020-03-15", "2023-06-01", { listedMarket: "konex" }) });
    expect(r.listingGainJudgment?.market).toEqual({ fact: "unmet", market: "konex" });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("이전상장");
  });
  it("J-11 konex 환급 시료 → none", () => {
    const r = calcListingGainGift({ ...R, ...facts("2020-03-15", "2023-06-01", { listedMarket: "konex" }) });
    expect(r.direction).toBe("none");
    expect(r.refundBase).toBe(0);
  });
  it("J-12 상장일 2017.1.1. 전 konex도 unmet (조심2019중0344)", () => {
    const r = calcListingGainGift({ ...T, ...facts("2016-03-01", "2016-12-30", { listedMarket: "konex" }) });
    expect(r.listingGainJudgment?.market?.fact).toBe("unmet");
    expect(r.exclusionReason).toContain("조심2019중0344");
  });
  it("J-13 2017.1.1.~2.6. konex도 unmet", () => {
    expect(calcListingGainGift({ ...T, ...facts("2017-01-05", "2017-02-06", { listedMarket: "konex" }) }).deemedGiftValue).toBe(0);
  });
  it("J-14 코넥스 → 코스닥 이전상장일 입력 → met", () => {
    const r = calcListingGainGift({ ...T, ...facts("2020-03-15", "2023-06-01", { listedMarket: "kosdaq" }) });
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
});

describe("J-15~J-16 연혁 — 취득 2016.2.5. 전은 계산하지 않음(eraBlocked)", () => {
  it("J-15 2016-02-04 → eraBlocked · 과세·환급 모두 계산 안 함", () => {
    for (const base of [T, R]) {
      const r = calcListingGainGift({ ...base, ...facts("2016-02-04", "2018-01-02") });
      expect(r.eraBlocked).toBe(true);
      expect(r.applied).toBe(false);
      expect(r.deemedGiftValue).toBe(0);
      expect(r.refundBase).toBe(0);
      expect(r.exclusionReason).toContain("직접 검토 필요");
    }
  });
  it("J-16 2016-02-05 → 통과 700,000,000", () => {
    const r = calcListingGainGift({ ...T, ...facts("2016-02-05", "2018-01-02") });
    expect(r.eraBlocked).toBeUndefined();
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
});

describe("J-17~J-22 정산기준일·날짜 검증", () => {
  it("J-17 보유자 증여 2025-05-20 → 정산기준일 그날", () => {
    const r = calcListingGainGift({
      ...T,
      ...facts("2023-01-10", "2025-03-10", { settlementEvent: { kind: "gift", date: "2025-05-20" } }),
    });
    expect(r.listingGainJudgment?.settlement).toEqual({ date: "2025-05-20", basis: "holder_event", kind: "gift" });
  });
  it("J-18 양도 2025-06-11은 3개월(06-10) 초과 → 날짜 오류", () => {
    expect(listingGainDateError("2023-01-10", "2025-03-10", "listing", { kind: "transfer", date: "2025-06-11" })).toContain(
      "2025-06-10까지",
    );
    expect(listingGainDateError("2023-01-10", "2025-03-10", "listing", { kind: "transfer", date: "2025-06-10" })).toBeUndefined();
    expect(() =>
      calcListingGainGift({ ...T, ...facts("2023-01-10", "2025-03-10", { settlementEvent: { kind: "transfer", date: "2025-06-11" } }) }),
    ).toThrow();
  });
  it("J-19 말일 상장 2025-11-30 → 2026-02-28", () => {
    expect(deriveSettlementDate("2025-11-30")).toBe("2026-02-28");
  });
  it("J-20 말일 상장 2025-02-28 → 민법 2025-05-31 (addMonths면 05-28)", () => {
    const r = calcListingGainGift({ ...T, ...facts("2021-01-10", "2025-02-28") });
    expect(r.listingGainJudgment?.settlement.date).toBe("2025-05-31");
  });
  it("J-21 달력상 없는 날짜 → 오류", () => {
    expect(listingGainDateError("2025-02-30", "2026-01-02", "listing")).toContain("존재하지 않는");
  });
  it("J-22 상장일이 취득일보다 앞 → 오류", () => {
    expect(listingGainDateError("2024-06-01", "2023-06-01", "listing")).toContain("뒤여야");
  });
});

describe("J-23~J-25", () => {
  it("J-23 5년 초과 + 기준 미달 → 사유는 요건 불충족부터", () => {
    const r = calcListingGainGift({ ...F, ...facts("2020-03-15", "2025-03-16") });
    expect(r.exclusionReason).toMatch(/^요건 불충족 — /);
  });
  it("J-24 A ≥ B (LG-RF-2) → 기존 「환급 요건 불충족」 문구 유지", () => {
    const r = calcListingGainGift({
      settlementPerSharePrice: 6_000,
      perShareAcqValue: 5_000,
      perShareCorpGrowth: 20_000,
      shares: 300_000,
      ...facts("2020-03-15", "2023-06-01"),
    });
    expect(r.direction).toBe("none");
    expect(r.exclusionReason).toContain("당초 증여세 과세가액 이상");
  });
  it("J-25 merger — 시장 없이 5년·연혁만 판정 → 700,000,000", () => {
    const r = calcListingGainGift({ ...T, eventType: "merger", acquisitionDate: "2020-03-15", eventDate: "2023-06-01" });
    expect(r.listingGainJudgment?.verdict).toBe("partially_established");
    expect(r.listingGainJudgment?.market).toBeUndefined();
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
  it("J-25b merger 5년 초과 → 0 · §41의5①", () => {
    const r = calcListingGainGift({ ...T, eventType: "merger", acquisitionDate: "2020-03-15", eventDate: "2025-03-16" });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("§41의5①");
  });
});
