/**
 * §41의3·§41의5 요건 판정 S2 — 관계·취득 경로(§41의3②1·2호, §41의5①1~3호)·3년 소급·합병 상대·경로별 환급·「모름」 고지
 *
 * 계획서 docs/02-design/features/gift-listing-gain-requirement-judgement.plan.md §6 매트릭스 J-30~J-40.
 * 시료: T = LG-1(과세 700,000,000) · R = LG-R1(환급 refundBase 500,000,000) · F = LG-FAIL(기준 미달).
 */
import { describe, expect, it } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import { fundGiftDeadline, listingGainDateError } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";

const T = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const R = { settlementPerSharePrice: 5_000, perShareAcqValue: 10_000, perShareCorpGrowth: 0, shares: 100_000 };
const F = { settlementPerSharePrice: 16_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };

/** S2 공통 사실 — kospi, 사유 없음, 관계 yes, 경로 gift_from_major(증여자 최대주주등 yes) */
const s2 = (extra: Partial<ListingGainInput> = {}): Partial<ListingGainInput> => ({
  acquisitionDate: "2022-01-10",
  eventDate: "2024-06-03",
  listedMarket: "kospi",
  acquisitionRoute: "gift_from_major",
  relatedToMajor: "yes",
  sourceIsMajor: "yes",
  ...extra,
});

const fund = (extra: Partial<ListingGainInput> = {}) =>
  s2({ acquisitionDate: "2022-03-10", acquisitionRoute: "fund_gift", fundGiftDate: "2019-03-10", sellerIsMajor: "no", ...extra });

describe("S2 기본 — 모두 충족이면 established, 결론 불변", () => {
  it("J-S2-0 과세 700,000,000 · established · 환급 규칙 allowed", () => {
    const r = calcListingGainGift({ ...T, ...s2() });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.verdict).toBe("established");
    expect(r.listingGainJudgment?.refundRule).toBe("allowed");
    expect(r.listingGainJudgment?.confirmation).toBeUndefined();
  });
  it("J-S2-0R 증여(1호) 환급 500,000,000 그대로", () => {
    const r = calcListingGainGift({ ...R, ...s2() });
    expect(r.direction).toBe("refund");
    expect(r.refundBase).toBe(500_000_000);
  });
});

describe("J-30~J-33 관계", () => {
  it("J-30 관계 no → not_established · 0", () => {
    const r = calcListingGainGift({ ...T, ...s2({ relatedToMajor: "no" }) });
    expect(r.listingGainJudgment?.verdict).toBe("not_established");
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("특수관계인이 아닙니다");
  });
  it("J-31 관계 unknown — 과세 유지 + 고지 / 환급 보류 + 고지", () => {
    const t = calcListingGainGift({ ...T, ...s2({ relatedToMajor: "unknown" }) });
    expect(t.deemedGiftValue).toBe(700_000_000);
    expect(t.listingGainJudgment?.verdict).toBe("undetermined");
    expect(t.listingGainJudgment?.confirmation).toBe("taxation_kept");
    const r = calcListingGainGift({ ...R, ...s2({ relatedToMajor: "unknown" }) });
    expect(r.direction).toBe("none");
    expect(r.refundBase).toBe(0);
    expect(r.listingGainJudgment?.confirmation).toBe("refund_held");
    expect(r.exclusionReason).toContain("환급 보류 — 확인 필요");
    expect(r.exclusionReason).toContain("특수관계인인지");
  });
  it("J-32 관계 unknown + 기준 미달 → none · 고지 없음", () => {
    const r = calcListingGainGift({ ...F, ...s2({ relatedToMajor: "unknown" }) });
    expect(r.direction).toBe("none");
    expect(r.listingGainJudgment?.confirmation).toBeUndefined();
    expect(r.exclusionReason).toContain("기준금액");
  });
  it("J-33 5년 초과 + 관계 unknown → 0 · 5년 불충족만", () => {
    const r = calcListingGainGift({ ...T, ...s2({ acquisitionDate: "2020-03-15", eventDate: "2025-03-16", relatedToMajor: "unknown" }) });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.listingGainJudgment?.verdict).toBe("not_established");
    expect(r.listingGainJudgment?.confirmation).toBeUndefined();
    expect(r.exclusionReason).toContain("5년 이내");
    expect(r.exclusionReason).not.toContain("특수관계인인지");
  });
  it("J-30b 1호 증여자 최대주주등 no → 0 · unknown → 고지", () => {
    expect(calcListingGainGift({ ...T, ...s2({ sourceIsMajor: "no" }) }).exclusionReason).toContain("증여한 사람이 최대주주등이 아닙니다");
    expect(calcListingGainGift({ ...T, ...s2({ sourceIsMajor: "unknown" }) }).listingGainJudgment?.confirmation).toBe("taxation_kept");
  });
});

describe("J-34~J-36 2호 자금 증여 — 3년 소급·판 사람 재분류", () => {
  it("J-34 자금 증여 2019-03-10(3년 만료일 당일) met / 03-09 unmet", () => {
    expect(fundGiftDeadline("2019-03-10")).toBe("2022-03-10");
    const met = calcListingGainGift({ ...T, ...fund() });
    expect(met.deemedGiftValue).toBe(700_000_000);
    expect(met.listingGainJudgment?.route.fundWithin3y).toEqual({ fact: "met", deadline: "2022-03-10" });
    const unmet = calcListingGainGift({ ...T, ...fund({ fundGiftDate: "2019-03-09" }) });
    expect(unmet.deemedGiftValue).toBe(0);
    expect(unmet.exclusionReason).toContain("소급하여 3년 이내");
  });
  it("J-35 자금 증여일 > 취득일 → 날짜 오류(⑧·⑫·엔진 같은 술어)", () => {
    expect(listingGainDateError("2022-03-10", "2024-06-03", "listing", undefined, "2022-03-11")).toContain("이전이어야");
    expect(listingGainDateError("2022-03-10", "2024-06-03", "listing", undefined, "2022-03-10")).toBeUndefined();
    expect(() => calcListingGainGift({ ...T, ...fund({ fundGiftDate: "2022-03-11" }) })).toThrow();
  });
  it("J-36 2호 + 판 사람 최대주주등 yes → 1호 유상취득으로 판정 · 700,000,000 (3년 밖이어도)", () => {
    const r = calcListingGainGift({ ...T, ...fund({ sellerIsMajor: "yes", fundGiftDate: "2018-01-01" }) });
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.route).toMatchObject({ fact: "met", selected: "fund_gift", resolved: "purchase_from_major" });
  });
  it("J-36b 판 사람 unknown + 2호 사실 모두 충족 → 어느 쪽이든 충족 · 고지 없음", () => {
    const r = calcListingGainGift({ ...T, ...fund({ sellerIsMajor: "unknown" }) });
    expect(r.listingGainJudgment?.verdict).toBe("established");
    expect(r.listingGainJudgment?.confirmation).toBeUndefined();
  });
  it("J-36c 판 사람 unknown + 3년 밖 → 모름 · 과세 유지 + 고지", () => {
    const r = calcListingGainGift({ ...T, ...fund({ sellerIsMajor: "unknown", fundGiftDate: "2018-01-01" }) });
    expect(r.listingGainJudgment?.verdict).toBe("undetermined");
    expect(r.listingGainJudgment?.unknown).toContain("주식을 판 사람이 최대주주등인지(그렇다면 1호 유상취득)");
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
  it("J-34b 자금 증여자 최대주주등 no → 0", () => {
    expect(calcListingGainGift({ ...T, ...fund({ sourceIsMajor: "no" }) }).exclusionReason).toContain("자금을 증여한 사람이 최대주주등이 아닙니다");
  });
});

describe("J-37~J-38 경로별 환급 규칙", () => {
  it("J-37 유상취득(1호) A<B → none · 당초 증여세 없음", () => {
    const r = calcListingGainGift({ ...R, originalGiftTaxPaid: 100_000_000, ...s2({ acquisitionRoute: "purchase_from_major" }) });
    expect(r.direction).toBe("none");
    expect(r.refundBase).toBe(0);
    expect(r.refundTaxEstimate).toBeUndefined();
    expect(r.exclusionReason).toContain("유상으로 취득한 주식 — 환급 대상 아님");
    expect(r.listingGainJudgment?.refundRule).toBe("no_original_tax");
  });
  it("J-37b 유상취득 과세는 그대로 700,000,000", () => {
    expect(calcListingGainGift({ ...T, ...s2({ acquisitionRoute: "purchase_from_major" }) }).deemedGiftValue).toBe(700_000_000);
  });
  it("J-38 자금 증여(2호) A<B → 환급 보류 + 확인 필요", () => {
    const r = calcListingGainGift({ ...R, ...fund() });
    expect(r.direction).toBe("none");
    expect(r.refundBase).toBe(0);
    expect(r.exclusionReason).toContain("그 증여받은 재산에 대한 증여세 과세가액");
    expect(r.listingGainJudgment?.refundRule).toBe("needs_fund_gift_value");
  });
  it("J-38b 2호 → 판 사람 yes로 1호 재분류 → 환급 규칙 no_original_tax", () => {
    const r = calcListingGainGift({ ...R, ...fund({ sellerIsMajor: "yes" }) });
    expect(r.listingGainJudgment?.refundRule).toBe("no_original_tax");
    expect(r.direction).toBe("none");
  });
});

describe("J-39~J-40 합병", () => {
  const m = (extra: Partial<ListingGainInput> = {}): Partial<ListingGainInput> => ({
    eventType: "merger",
    acquisitionDate: "2020-03-15",
    eventDate: "2023-06-01",
    acquisitionRoute: "gift_from_major",
    relatedToMajor: "yes",
    sourceIsMajor: "yes",
    mergerCounterpartRelated: "yes",
    ...extra,
  });
  it("J-39 상대방 yes / no / unknown", () => {
    expect(calcListingGainGift({ ...T, ...m() }).deemedGiftValue).toBe(700_000_000);
    const no = calcListingGainGift({ ...T, ...m({ mergerCounterpartRelated: "no" }) });
    expect(no.deemedGiftValue).toBe(0);
    expect(no.exclusionReason).toContain("상증령 §31의5③");
    const un = calcListingGainGift({ ...T, ...m({ mergerCounterpartRelated: "unknown" }) });
    expect(un.deemedGiftValue).toBe(700_000_000);
    expect(un.listingGainJudgment?.confirmation).toBe("taxation_kept");
  });
  it("J-39R 환급 — yes 환급 / no none / unknown 보류", () => {
    expect(calcListingGainGift({ ...R, ...m() }).direction).toBe("refund");
    expect(calcListingGainGift({ ...R, ...m({ mergerCounterpartRelated: "no" }) }).direction).toBe("none");
    expect(calcListingGainGift({ ...R, ...m({ mergerCounterpartRelated: "unknown" }) }).listingGainJudgment?.confirmation).toBe(
      "refund_held",
    );
  });
  const m3 = (extra: Partial<ListingGainInput> = {}) =>
    m({
      acquisitionRoute: "fund_gift_other_corp",
      fundGiftDate: "2019-01-02",
      sellerIsMajor: "no",
      otherCorpHeldByMajor: "yes",
      becomesMajorOfOtherCorp: "yes",
      ...extra,
    });
  it("J-40 3호 두 사실 yes / 하나 no / 하나 unknown", () => {
    expect(calcListingGainGift({ ...T, ...m3() }).deemedGiftValue).toBe(700_000_000);
    const no = calcListingGainGift({ ...T, ...m3({ becomesMajorOfOtherCorp: "no" }) });
    expect(no.deemedGiftValue).toBe(0);
    expect(no.exclusionReason).toContain("그 다른 법인의 최대주주등이 되지 않았습니다");
    const un = calcListingGainGift({ ...T, ...m3({ otherCorpHeldByMajor: "unknown" }) });
    expect(un.deemedGiftValue).toBe(700_000_000);
    expect(un.listingGainJudgment?.unknown).toContain("최대주주등이 그 다른 법인의 주식등을 보유하고 있었는지");
  });
  it("J-40b 3호는 listing에 없음 → 오류", () => {
    expect(() =>
      calcListingGainGift({ ...T, ...s2({ acquisitionRoute: "fund_gift_other_corp", fundGiftDate: "2021-01-01", sellerIsMajor: "no" }) }),
    ).toThrow();
  });
});

describe("하위호환 — 경로 입력이 없으면 S1과 같음", () => {
  it("관계·경로 not_judged · partially_established · 환급 규칙 없음", () => {
    const r = calcListingGainGift({ ...R, acquisitionDate: "2020-03-15", eventDate: "2023-06-01", listedMarket: "kospi" });
    expect(r.listingGainJudgment?.verdict).toBe("partially_established");
    expect(r.listingGainJudgment?.refundRule).toBeUndefined();
    expect(r.direction).toBe("refund");
  });
});
