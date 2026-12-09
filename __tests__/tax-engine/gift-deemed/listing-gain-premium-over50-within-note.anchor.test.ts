/**
 * SV-C1 (2026-12-08 주식 평가 후속 형제 리뷰) — §41의3 상장이익 할증 단계 고지.
 *
 * #4058은 공용 고지(maxShareholderPremiumEraNotices)에 「100분의 50 이하(입력)」 분기를 넣었지만, 상장이익은
 * 자체 `premiumStepNote`를 써서 「이하」 입력이면 20%가 어떤 입력으로 나왔는지 고지가 없었다.
 * 또 50% 판정 분모가 평가기준일 2017.1.1.부터 「의결권 있는 발행주식총수 또는 출자총액」(법률 제14388호 부칙 §2)인데
 * 상장이익 고지는 분모를 적지 않았다. 계산(가산율)은 바뀌지 않는다.
 */
import { describe, expect, it } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";

const base = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const dated = (eventDate: string, extra: Partial<ListingGainInput> = {}): ListingGainInput => ({
  ...base,
  acquisitionDate: "2016-06-01",
  eventDate,
  listedMarket: "kospi",
  isMajorShareholder: true,
  ...extra,
});
const premiumNote = (r: ReturnType<typeof calcListingGainGift>) =>
  r.breakdown.find((s) => s.label.startsWith("최대주주 할증"))?.note ?? "";

describe("SV-C1 상장이익 할증 고지 — 50% 이하 · 분모 문구", () => {
  it("정산기준일 2019-12-30 + 50% 이하(입력) → 20% 그대로, 「이하(입력)」 고지", () => {
    const r = calcListingGainGift(dated("2019-09-30", { isMajorShareholderOver50: false }));
    expect(r.deemedGiftValue).toBe(900_000_000);
    const note = premiumNote(r);
    expect(note).toContain("100분의 50 이하를 보유(입력)");
    expect(note).toContain("100분의 20 가산");
    expect(note).toContain("의결권 있는 발행주식총수 또는 출자총액");
  });
  it("정산기준일 2019-12-30 + 50% 초과(입력) → 30%, 분모 「의결권 있는」", () => {
    const r = calcListingGainGift(dated("2019-09-30", { isMajorShareholderOver50: true }));
    expect(r.deemedGiftValue).toBe(1_000_000_000);
    expect(premiumNote(r)).toMatch(/의결권 있는 발행주식총수 또는 출자총액\(상증법 법률 제14388호 부칙 §2\)의 100분의 50을 초과 보유\(입력\)/);
  });
  it("정산기준일 2016-12-01(2017.1.1. 전) → 분모 「발행주식총수등」", () => {
    const r = calcListingGainGift(dated("2016-09-01", { isMajorShareholderOver50: false }));
    const note = premiumNote(r);
    expect(note).toContain("발행주식총수등의 100분의 50 이하를 보유(입력)");
    expect(note).not.toContain("의결권 있는");
  });
  it("미입력(도달 불가 방어) 확인 필요 고지에도 분모", () => {
    const note = premiumNote(calcListingGainGift(dated("2019-09-30")));
    expect(note).toContain("확인 필요");
    expect(note).toMatch(/의결권 있는 발행주식총수 또는 출자총액\(상증법 법률 제14388호 부칙 §2\)의 100분의 50을 초과/);
  });
  it("정산기준일 2020.1.1. 이후는 50% 고지 없음(이하 입력이어도)", () => {
    const note = premiumNote(calcListingGainGift(dated("2019-10-01", { isMajorShareholderOver50: false })));
    expect(note).not.toContain("100분의 50");
  });
});
