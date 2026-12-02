import { describe, it, expect } from "vitest";
import { calcCapitalDecreaseGift } from "@/lib/tax-engine/gift-deemed/capital-decrease";
import { DECREASE_DIVIDEND_ALL_TAXED_REASON } from "@/lib/tax-engine/gift-deemed/capital-decrease-multi";
import type { CapitalDecreaseInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-types";

/**
 * 고가소각(「상증법」§39의2①2호 · 「상증령」§29의2①2호)의 의제배당 과세분 차감 — 「상증법」§4의2③.
 * 국세청 상속증여세과-270(2014.7.22., 서면4팀-499 인용): 「증여재산의 가액은 당해 주식의 소각에 따른
 * 의제배당으로 소득세가 과세되는 금액을 차감하여 계산」. 의제배당 = 소각 대가 − 취득가액(「소득세법」§17②1호).
 *
 * 교재 계산사례(감자 1주당 평가액 ≤ 액면가액, 2004.1.1. 이후 증여분):
 *  ① 평가 2,000 · 대가 7,000 · 취득 10,000 → (7,000 − 2,000) 과세 · 의제배당 없음
 *  ② 평가 2,000 · 대가 12,000 · 취득 10,000 · 액면 10,000 → (10,000 − 2,000) 과세 · (12,000 − 10,000) 의제배당
 */
const single = (redemptionPrice: number, acquisitionPricePerShare?: number, extra: Partial<CapitalDecreaseInput> = {}): CapitalDecreaseInput => ({
  caseType: "high",
  sharePrice: 2_000,
  redemptionPrice,
  ownRedeemedShares: 1_000,
  faceValue: 10_000,
  giftDate: new Date("2025-07-01"),
  ...(acquisitionPricePerShare != null && { acquisitionPricePerShare }),
  ...extra,
});

describe("[CD-HIGH-DIV] 고가소각 의제배당 과세분 차감 — 단건", () => {
  it("교재 ① 대가 7,000 ≤ 취득 10,000 → 의제배당 없음 · 5,000 × 1,000주 = 5,000,000", () => {
    const r = calcCapitalDecreaseGift(single(7_000, 10_000));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(5_000_000);
    expect(r.breakdown.some((b) => b.label.startsWith("1주당 의제배당"))).toBe(false);
  });

  it("교재 ② 대가 12,000 · 취득 10,000 → 의제배당 2,000 차감 · 8,000 × 1,000주 = 8,000,000", () => {
    const r = calcCapitalDecreaseGift(single(12_000, 10_000));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(8_000_000);
    expect(r.breakdown.find((b) => b.label.startsWith("1주당 의제배당"))?.amount).toBe(2_000);
  });

  it("취득가액 미입력 → 차감 없이 10,000,000 + 확인 필요 고지", () => {
    const r = calcCapitalDecreaseGift(single(12_000));
    expect(r.deemedGiftValue).toBe(10_000_000);
    expect(r.breakdown.find((b) => b.label === "1주당 취득가액")?.note).toContain("확인 필요");
  });

  it("취득가액 ≤ 평가액(1,500) → 차액 전부가 의제배당 · 증여재산 0 · 사유 고지", () => {
    const r = calcCapitalDecreaseGift(single(12_000, 1_500));
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("의제배당");
  });

  it("3억 판정은 차감 전 — 차액 20%(<30%) · 차감 전 400,000,000 ≥ 3억 → 차감 후 200,000,000 과세", () => {
    const r = calcCapitalDecreaseGift(
      single(12_000, 11_000, { sharePrice: 10_000, faceValue: 20_000, ownRedeemedShares: 200_000 }),
    );
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(200_000_000);
  });

  it("3억 판정 경계 짝 — 차감 전 280,000,000 < 3억 → 미과세", () => {
    const r = calcCapitalDecreaseGift(
      single(12_000, 11_000, { sharePrice: 10_000, faceValue: 20_000, ownRedeemedShares: 140_000 }),
    );
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toContain("기준금액");
  });
});

describe("[CD-HIGH-DIV-MULTI] 고가소각 의제배당 과세분 차감 — 주주표(1주당 차감 후 안분)", () => {
  // 갑 1,000주 전부 소각(대가 12,000 · 취득 10,000) · 을(갑의 특수관계) 3,000주 · 병(무관) 1,000주 잔존
  // 감자 후 4,000주 · 차감 전 10,000 × 1,000 × 3,000/4,000 = 7,500,000 → 차감 후 8,000 × 1,000 × 3/4 = 6,000,000
  const multi = (acq?: number): CapitalDecreaseInput => ({
    sharePrice: 2_000,
    faceValue: 10_000,
    preTotalShares: 5_000,
    giftDate: new Date("2025-07-01"),
    shareholders: [
      { id: "a", name: "갑", preShares: 1_000, redeemedShares: 1_000, redemptionPricePerShare: 12_000, relationGroup: "G", ...(acq != null && { acquisitionPricePerShare: acq }) },
      { id: "b", name: "을", preShares: 3_000, redeemedShares: 0, relationGroup: "G" },
      { id: "c", name: "병", preShares: 1_000, redeemedShares: 0 },
    ],
  });
  const donee = (r: ReturnType<typeof calcCapitalDecreaseGift>) => r.capitalDecreaseMulti!.donees.find((d) => d.name === "갑")!;

  it("취득가액 10,000 → 갑 6,000,000 · 차감액 1,500,000 · 을에게서 전액", () => {
    const r = calcCapitalDecreaseGift(multi(10_000));
    expect(r.capitalDecreaseMulti!.caseType).toBe("high");
    expect(donee(r).total).toBe(6_000_000);
    expect(donee(r).deemedDividendExcluded).toBe(1_500_000);
    expect(donee(r).fromDonors).toEqual([{ donorName: "을", amount: 6_000_000 }]);
    expect(r.deemedGiftValue).toBe(6_000_000);
  });

  it("취득가액 미입력 → 종전 7,500,000 · 미입력 표지", () => {
    const r = calcCapitalDecreaseGift(multi());
    expect(donee(r).total).toBe(7_500_000);
    expect(donee(r).deemedDividendExcluded).toBeUndefined();
    expect(donee(r).acquisitionPriceMissing).toBe(true);
  });

  it("취득가액 ≤ 평가액 → 차액 전부 의제배당 · 과세 0 · 사유", () => {
    const r = calcCapitalDecreaseGift(multi(1_500));
    expect(donee(r).isTaxable).toBe(false);
    expect(donee(r).nonTaxableReason).toBe(DECREASE_DIVIDEND_ALL_TAXED_REASON);
    expect(r.deemedGiftValue).toBe(0);
  });
});
