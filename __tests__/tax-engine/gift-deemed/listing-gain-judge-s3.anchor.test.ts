/**
 * §41의3·§41의5 요건 판정 S3 — ⑨ 거짓·부정 방법(§41의3⑨, §41의5② 준용)
 *
 * 계획서 docs/02-design/features/gift-listing-gain-requirement-judgement.plan.md §6 J-50~J-60.
 * 사용자 결정(2026-12-05): V-11 ① 기간 면제는 특수관계인이 아닌 자 간의 증여에만 · 유상취득에는 ⑨ 미적용(문언 「증여」)
 * → 둘 다 과세 안 함 + 확인 필요. ② ⑨로 ①②가 적용되면 ④ 정산·환급도 적용(경로별 환급 규칙은 S2와 같음).
 * 시료: T = LG-1(과세 700,000,000) · R = LG-R1(환급 refundBase 500,000,000).
 */
import { describe, expect, it } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import { listingRequiredFacts } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";

const T = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const R = { settlementPerSharePrice: 5_000, perShareAcqValue: 10_000, perShareCorpGrowth: 0, shares: 100_000 };

/** 8년 경과(J-50 원안) — 2017-01-10 취득, 2025-06-02 상장, kospi, 1호 증여(증여자 최대주주등) */
const late = (extra: Partial<ListingGainInput> = {}): Partial<ListingGainInput> => ({
  acquisitionDate: "2017-01-10",
  eventDate: "2025-06-02",
  listedMarket: "kospi",
  acquisitionRoute: "gift_from_major",
  relatedToMajor: "no",
  sourceIsMajor: "yes",
  unfairMethodRecognized: "recognized",
  ...extra,
});
/** 5년 이내 */
const early = (extra: Partial<ListingGainInput> = {}) => late({ acquisitionDate: "2022-01-10", eventDate: "2024-06-03", ...extra });

describe("J-50 비특수관계 + ⑨ 인정 — 관계·기간 완화", () => {
  it("J-50 8년 경과 → 700,000,000 · established · 기간 waived", () => {
    const r = calcListingGainGift({ ...T, ...late() });
    expect(r.deemedGiftValue).toBe(700_000_000);
    const j = r.listingGainJudgment!;
    expect(j.verdict).toBe("established");
    expect(j.period).toMatchObject({ fact: "met", waived: true });
    expect(j.relation.fact).toBe("met");
    expect(j.unfairMethod).toEqual({ relief: "met" });
    expect(j.confirmation).toBeUndefined();
  });
  it("J-50b 5년 이내 → 700,000,000 · waived 없음", () => {
    const r = calcListingGainGift({ ...T, ...early() });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.period.waived).toBeUndefined();
    expect(r.listingGainJudgment?.unfairMethod?.relief).toBe("met");
  });
  it("J-50c ⑨ 해당 없음 → 0 · 기간·관계 모두 불충족(S2와 같음)", () => {
    const r = calcListingGainGift({ ...T, ...late({ unfairMethodRecognized: "none" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("5년 이내");
    expect(r.exclusionReason).toContain("특수관계인이 아닙니다");
    expect(r.listingGainJudgment?.unfairMethod).toBeUndefined();
  });
  it("J-50d ⑨ 미입력(엔진 직접 호출) = 해당 없음", () => {
    const { unfairMethodRecognized: _omit, ...rest } = late();
    void _omit;
    expect(calcListingGainGift({ ...T, ...rest }).deemedGiftValue).toBe(0);
  });
  it("J-50e ⑨도 ② 경로는 요구 — 증여자 최대주주등 no → 0", () => {
    const r = calcListingGainGift({ ...T, ...late({ sourceIsMajor: "no" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("증여한 사람이 최대주주등이 아닙니다");
    expect(r.exclusionReason).not.toContain("5년 이내");
  });
  it("J-50f 환급 — ⑨로 ①이 적용되면 ④ 환급도(1호 증여) refundBase 500,000,000", () => {
    const r = calcListingGainGift({ ...R, ...late() });
    expect(r.direction).toBe("refund");
    expect(r.refundBase).toBe(500_000_000);
  });
});

describe("J-51 특수관계인 + ⑨ — 기간 면제 없음(V-11)", () => {
  it("J-51 특수관계인 + 8년 + ⑨ → 0 · not_established · 확인 필요", () => {
    const r = calcListingGainGift({ ...T, ...late({ relatedToMajor: "yes" }) });
    expect(r.deemedGiftValue).toBe(0);
    const j = r.listingGainJudgment!;
    expect(j.verdict).toBe("not_established");
    expect(j.period.fact).toBe("unmet");
    expect(j.unfairMethod).toEqual({ relief: "unmet", note: "related_period_not_waived" });
    expect(r.exclusionReason).toContain("5년 이내");
    expect(r.exclusionReason).toContain("확인 필요");
  });
  it("J-51b 특수관계인 + 5년 이내 + ⑨ → 700,000,000 · 완화 불필요", () => {
    const r = calcListingGainGift({ ...T, ...early({ relatedToMajor: "yes" }) });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.unfairMethod).toEqual({ relief: "not_needed" });
  });
  it("J-51c 특수관계인 + 8년 + ⑨ 해당 없음 → 0 · 확인 필요 문구 없음", () => {
    const r = calcListingGainGift({ ...T, ...late({ relatedToMajor: "yes", unfairMethodRecognized: "none" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).not.toContain("확인 필요");
  });
});

describe("J-52 유상취득 + ⑨ — 문언 「증여」 밖", () => {
  it("J-52 비특수관계 + 1호 유상취득 + ⑨ → 0 · 확인 필요", () => {
    const r = calcListingGainGift({ ...T, ...early({ acquisitionRoute: "purchase_from_major" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.listingGainJudgment?.unfairMethod).toEqual({ relief: "unmet", note: "purchase_not_covered" });
    expect(r.exclusionReason).toContain("유상으로 취득한 주식에는 적용하지 않았습니다");
  });
  it("J-52b 비특수관계 + 2호인데 판 사람 최대주주등(→ 1호 유상) + ⑨ → 0", () => {
    const r = calcListingGainGift({
      ...T,
      ...early({ acquisitionDate: "2022-03-10", acquisitionRoute: "fund_gift", fundGiftDate: "2020-01-01", sellerIsMajor: "yes" }),
    });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.listingGainJudgment?.route.resolved).toBe("purchase_from_major");
    expect(r.listingGainJudgment?.unfairMethod?.note).toBe("purchase_not_covered");
  });
  it("J-52c 특수관계인 + 유상취득 + ⑨ → 700,000,000(⑨ 무관)", () => {
    const r = calcListingGainGift({ ...T, ...early({ acquisitionRoute: "purchase_from_major", relatedToMajor: "yes" }) });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.unfairMethod).toEqual({ relief: "not_needed" });
  });
});

describe("J-53~J-55 「모름」 조합", () => {
  it("J-53 관계 모름 + 5년 이내 + ⑨ → 어느 쪽이든 충족 · 고지 없음", () => {
    const r = calcListingGainGift({ ...T, ...early({ relatedToMajor: "unknown" }) });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.verdict).toBe("established");
    expect(r.listingGainJudgment?.confirmation).toBeUndefined();
  });
  it("J-54 관계 모름 + 8년 + ⑨ → 과세 유지 + 확인 필요 / 환급 보류", () => {
    const t = calcListingGainGift({ ...T, ...late({ relatedToMajor: "unknown" }) });
    expect(t.deemedGiftValue).toBe(700_000_000);
    expect(t.listingGainJudgment?.verdict).toBe("undetermined");
    expect(t.listingGainJudgment?.period.fact).toBe("unknown");
    expect(t.listingGainJudgment?.confirmation).toBe("taxation_kept");
    expect(t.listingGainJudgment?.unknown.join()).toContain("5년 기간 제한 없음");
    const r = calcListingGainGift({ ...R, ...late({ relatedToMajor: "unknown" }) });
    expect(r.direction).toBe("none");
    expect(r.listingGainJudgment?.confirmation).toBe("refund_held");
  });
  it("J-54b 관계 모름 + 8년 + ⑨ 해당 없음 → 0(S2 J-33과 같음)", () => {
    const r = calcListingGainGift({ ...T, ...late({ relatedToMajor: "unknown", unfairMethodRecognized: "none" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.listingGainJudgment?.verdict).toBe("not_established");
  });
  it("J-55 비특수관계 + 2호 판 사람 모름 + 8년 + ⑨ → 유상취득인지 모름 · 과세 유지 + 확인 필요", () => {
    const r = calcListingGainGift({
      ...T,
      ...late({ acquisitionDate: "2017-03-10", acquisitionRoute: "fund_gift", fundGiftDate: "2016-03-10", sellerIsMajor: "unknown" }),
    });
    expect(r.deemedGiftValue).toBe(700_000_000);
    const j = r.listingGainJudgment!;
    expect(j.verdict).toBe("undetermined");
    expect(j.relation.fact).toBe("unknown");
    expect(j.unknown.join()).toContain("유상취득");
    expect(j.confirmation).toBe("taxation_kept");
  });
  it("J-56 비특수관계 + 2호 판 사람 아님 + 8년 + ⑨ → 700,000,000 · 환급은 S2대로 보류", () => {
    const base = late({ acquisitionDate: "2017-03-10", acquisitionRoute: "fund_gift", fundGiftDate: "2016-03-10", sellerIsMajor: "no" });
    expect(calcListingGainGift({ ...T, ...base }).deemedGiftValue).toBe(700_000_000);
    const r = calcListingGainGift({ ...R, ...base });
    expect(r.direction).toBe("none");
    expect(r.exclusionReason).toContain("환급 보류");
  });
});

describe("J-57~J-59 합병·시장", () => {
  it("J-57 합병 비특수관계 + 8년 + ⑨ + 상대 특수관계 → 700,000,000", () => {
    const r = calcListingGainGift({ ...T, ...late({ eventType: "merger", listedMarket: undefined, mergerCounterpartRelated: "yes" }) });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.period.waived).toBe(true);
  });
  it("J-57b 합병 상대 no는 ⑨로도 풀리지 않음 → 0", () => {
    const r = calcListingGainGift({ ...T, ...late({ eventType: "merger", listedMarket: undefined, mergerCounterpartRelated: "no" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("합병 상대");
  });
  it("J-58 코넥스는 ⑨로도 불충족", () => {
    const r = calcListingGainGift({ ...T, ...late({ listedMarket: "konex" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("코넥스");
  });
  it("J-59 2016.2.5. 전 취득은 ⑨여도 eraBlocked", () => {
    const r = calcListingGainGift({ ...T, ...late({ acquisitionDate: "2016-02-04" }) });
    expect(r.listingGainJudgment?.eraBlocked).toBe(true);
  });
});

describe("J-60 ⑨ 질문은 모든 경로에서 묻는다(④⑤⑧⑫ 단일 소스)", () => {
  it.each([
    ["listing", "gift_from_major"],
    ["listing", "purchase_from_major"],
    ["listing", "fund_gift"],
    ["merger", "fund_gift_other_corp"],
  ] as const)("%s · %s", (ev, route) => {
    expect(listingRequiredFacts(ev, route)).toContain("unfairMethodRecognized");
  });
});
