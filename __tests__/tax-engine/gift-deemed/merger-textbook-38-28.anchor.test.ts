/**
 * 집행기준 38-28-1(합병비율에 따른 주식가치의 이전)·38-28-2(합병에 따른 이익의 증여) 교재 대조.
 *  - 38-28-2 각주: 의제배당소득(「소득세법」§17②4호)으로 소득세가 과세되면 증여이익에서 차감(「상증법」§4의2③).
 *    기준금액(30%·3억)은 차감 전 이익으로 판정한다(고가감자와 같은 방식).
 *  - 38-28-2 과세요건 ①: 특수관계 법인 간의 합병(「상증법」§38① · 「상증령」§28①).
 */
import { describe, it, expect } from "vitest";
import { calcMergerGift } from "@/lib/tax-engine/gift-deemed/merger";
import type { MergerInput, MergerShareholders } from "@/lib/tax-engine/gift-deemed/types";

/** 38-28-1 — A(존속) 20,000주 × 30,000 = 6억 / B(소멸) 20,000주 × 15,000 = 3억 */
const case38281 = (over: "A" | "B", exchanged: number, post: number): MergerInput => ({
  caseType: "stock",
  mergedPriceMode: "auto",
  overvaluedSharePrice: over === "A" ? 30_000 : 15_000,
  preMergerShares: 20_000,
  exchangedShares: exchanged,
  majorShares: exchanged,
  underSharePrice: over === "A" ? 15_000 : 30_000,
  underPreShares: 20_000,
  postMergerTotalShares: post,
});

describe("[38-28-1] 합병비율에 따른 주식가치의 이전", () => {
  it("사례Ⅰ 1:1 — B 과대평가, 1.5억 이전", () => {
    const r = calcMergerGift(case38281("B", 20_000, 40_000));
    expect(r.thresholdEcho).toMatchObject({ computedMergedPrice: 22_500, gain: 150_000_000 });
  });

  it("사례Ⅱ 1:0.5 — 이전 없음", () => {
    const r = calcMergerGift(case38281("B", 10_000, 30_000));
    expect(r.thresholdEcho?.gain).toBe(0);
    expect(r.deemedGiftValue).toBe(0);
  });

  it("사례Ⅲ 1:0.1 — A 과대평가, 218,180,000 이전(교재 「2.19억」은 계산 오류) · 기준금액 미만", () => {
    const r = calcMergerGift(case38281("A", 20_000, 22_000));
    expect(r.thresholdEcho).toMatchObject({ computedMergedPrice: 40_909, gain: 218_180_000, threshold: 245_454_000 });
    expect(r.deemedGiftValue).toBe(0);
  });
});

/** 주식 교부 — 1주당 이익 5,000 × 100,000주 = 5억 */
const stock: MergerInput = {
  caseType: "stock",
  mergedSharePrice: 20_000,
  overvaluedSharePrice: 15_000,
  preMergerShares: 100_000,
  exchangedShares: 100_000,
  majorShares: 100_000,
};
/** 주식 외 재산 교부 — (10,000 − 5,000) × 100,000주 = 5억 */
const nonStock: MergerInput = {
  caseType: "non_stock",
  overvaluedSharePrice: 5_000,
  faceValue: 10_000,
  majorShares: 100_000,
};

describe("[38-28-2 각주] 의제배당 과세분 차감 — 단일", () => {
  it.each([
    ["주식 교부", stock],
    ["주식 외 재산 교부", nonStock],
  ])("%s: 이익 5억 − 의제배당 1억 = 4억", (_label, base) => {
    const r = calcMergerGift({ ...base, deemedDividendAmount: 100_000_000 });
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(400_000_000);
    expect(r.breakdown.find((s) => s.label.startsWith("의제배당"))?.amount).toBe(100_000_000);
  });

  it("미입력·0 = 차감 없음(5억) · 차감 행 없음", () => {
    for (const v of [undefined, 0]) {
      const r = calcMergerGift({ ...stock, deemedDividendAmount: v });
      expect(r.deemedGiftValue).toBe(500_000_000);
      expect(r.breakdown.some((s) => s.label.startsWith("의제배당"))).toBe(false);
    }
  });

  it("기준금액은 차감 전 이익으로 판정 — 이익 5억(≥3억) − 의제배당 4억 = 1억 과세", () => {
    expect(calcMergerGift({ ...stock, deemedDividendAmount: 400_000_000 }).deemedGiftValue).toBe(100_000_000);
  });

  it("의제배당이 이익 이상이면 0 · 사유는 의제배당(기준금액 미달 아님)", () => {
    const r = calcMergerGift({ ...stock, deemedDividendAmount: 700_000_000 });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("의제배당");
    expect(r.breakdown.find((s) => s.label.startsWith("의제배당"))?.amount).toBe(500_000_000);
  });

  it("기준금액 미달이면 의제배당을 빼지 않고 기준금액 사유를 남긴다", () => {
    const r = calcMergerGift({ ...nonStock, majorShares: 10_000, deemedDividendAmount: 10_000_000 });
    expect(r.exclusionReason).toContain("기준금액");
    expect(r.breakdown.some((s) => s.label.startsWith("의제배당"))).toBe(false);
  });
});

/** 교재 사례2 — 갑 순이익 4억 · 병 6억 */
const sh = (patch: Partial<MergerShareholders["overvalued"][number]>): MergerShareholders => ({
  overvalued: [
    { id: "갑", name: "갑", shares: 140_000, ...patch },
    { id: "병", name: "병", shares: 60_000 },
  ],
  undervalued: [
    { id: "갑", name: "갑", shares: 100_000 },
    { id: "을", name: "을", shares: 60_000 },
    { id: "소액", name: "소액", shares: 40_000 },
  ],
  exchangeRatio: { numer: 1, denom: 2 },
});
const matrix = (s: MergerShareholders): MergerInput => ({
  caseType: "stock",
  mergedPriceMode: "auto",
  overvaluedSharePrice: 10_000,
  underSharePrice: 50_000,
  preMergerShares: 200_000,
  underPreShares: 200_000,
  postMergerTotalShares: 300_000,
  majorShares: 0,
  shareholders: s,
});
const row = (r: ReturnType<typeof calcMergerGift>, id: string) => r.mergerMatrix!.recipients.find((x) => x.id === id)!;

describe("[38-28-2 각주] 의제배당 과세분 차감 — 주주 매트릭스(수증자 행)", () => {
  it("갑 4억(자기증여 차감 후) − 의제배당 1억 = 3억 · 합계 9억 · 증여자 안분도 3억", () => {
    const r = calcMergerGift(matrix(sh({ deemedDividendAmount: 100_000_000 })));
    expect(row(r, "갑")).toMatchObject({ grossGain: 1_400_000_000, selfGift: 1_000_000_000, deemedDividend: 100_000_000, netGain: 300_000_000, applied: true });
    expect(row(r, "병")).toMatchObject({ netGain: 600_000_000 });
    expect(r.deemedGiftValue).toBe(900_000_000);
    expect(Object.values(r.mergerMatrix!.allocation["갑"]).reduce((a, b) => a + b, 0)).toBe(300_000_000);
  });

  it("전액 의제배당 → 갑 제외(사유 의제배당) · 합계 6억", () => {
    const r = calcMergerGift(matrix(sh({ deemedDividendAmount: 500_000_000 })));
    expect(row(r, "갑")).toMatchObject({ deemedDividend: 400_000_000, netGain: 0, applied: false });
    expect(row(r, "갑").excludedReason).toContain("의제배당");
    expect(r.deemedGiftValue).toBe(600_000_000);
  });

  it("다른 사유(영리법인)로 빠진 행은 의제배당을 빼지 않고 산출 이익을 남긴다", () => {
    const r = calcMergerGift(matrix(sh({ deemedDividendAmount: 100_000_000, isForProfitCorp: true })));
    expect(row(r, "갑").netGain).toBe(400_000_000);
    expect(row(r, "갑").deemedDividend).toBeUndefined();
  });
});

describe("[38-28-2 과세요건 ①] 특수관계 법인 간 합병이 아니면 과세대상 아님", () => {
  it.each([
    ["주식 교부", stock],
    ["주식 외 재산 교부", nonStock],
    ["주주 매트릭스", matrix(sh({}))],
  ])("%s: isRelatedCompany=false → 0 · 사유 §28①", (_label, base) => {
    const r = calcMergerGift({ ...base, isRelatedCompany: false });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("§28①");
    expect(r.mergerMatrix).toBeUndefined();
  });

  it("true·미지정은 종전대로 과세", () => {
    expect(calcMergerGift({ ...stock, isRelatedCompany: true }).deemedGiftValue).toBe(500_000_000);
    expect(calcMergerGift(stock).deemedGiftValue).toBe(500_000_000);
  });
});
