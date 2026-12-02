import { describe, it, expect } from "vitest";
import { calcMergerGift } from "@/lib/tax-engine/gift-deemed/merger";
import type { MergerInput } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 교재 «합병에 따른 증여이익의 계산» 사례1 — 「상증법」§38① · 「상증령」§28③1·④1·⑤.
 * A(합병법인·존속) 200,000주 × 40,000 = 80억 / B(피합병) 100,000주 × 30,000 = 30억, 합병비율 1:1.
 * 합병 후 A' 300,000주 · 총평가 110억 → 1주 36,666(절사). 비상장 — 단순평균액.
 * 주주표: A 갑 120,000(60%)·을 60,000(30%)·소액주주 20,000(10%) / B 병 70,000(70%)·정 30,000(30%).
 * 손계산: 1주당 이익 36,666 − 30,000 = 6,666 → 병 70,000 × 6,666 = 466,620,000 · 정 30,000 × 6,666 = 199,980,000.
 *   기준금액 min(합병 후 평가의 30%, 3억): 병 min(770,000,000, 3억) · 정 min(329,994,000, 3억) = 3억
 *   → 병 과세 466,620,000 · 정 199,980,000 < 3억 제외. 증여자(A 주주) 안분: 병 몫을 60%·30%·10%.
 * 직접입력 모드 단건 anchor는 merger-supplement.anchor.test.ts [MRG-S1-병/정]이 고정한다 — 여기는 주주표 전체(매트릭스).
 */
const sh = {
  overvalued: [
    { id: "byung", name: "병", shares: 70_000 },
    { id: "jung", name: "정", shares: 30_000 },
  ],
  undervalued: [
    { id: "gap", name: "갑", shares: 120_000 },
    { id: "eul", name: "을", shares: 60_000 },
    { id: "small", name: "소액주주", shares: 20_000 },
  ],
  exchangeRatio: { numer: 1, denom: 1 },
};
const base = {
  caseType: "stock",
  mergedPriceMode: "auto",
  overvaluedSharePrice: 30_000,
  underSharePrice: 40_000,
  preMergerShares: 100_000,
  exchangedShares: 100_000,
  underPreShares: 200_000,
  postMergerTotalShares: 300_000,
  majorShares: 0, // 매트릭스 모드는 majorShares 미사용
  shareholders: sh,
} as MergerInput;
const rec = (r: ReturnType<typeof calcMergerGift>, id: string) => r.mergerMatrix!.recipients.find((x) => x.id === id)!;

describe("교재 합병 증여이익 사례1 — 주주표 전체(매트릭스)", () => {
  it("[CASE1-1] 병 466,620,000 과세 · 정 199,980,000 < 3억 제외 · 합계 466,620,000", () => {
    const r = calcMergerGift(base);
    expect(rec(r, "byung")).toMatchObject({ grossGain: 466_620_000, selfGift: 0, netGain: 466_620_000, applied: true, threshold: 300_000_000 });
    expect(rec(r, "jung")).toMatchObject({ grossGain: 199_980_000, selfGift: 0, netGain: 199_980_000, applied: false });
    expect(r.deemedGiftValue).toBe(466_620_000);
    expect(r.mergerMatrix!.totalDeemedGift).toBe(466_620_000);
  });

  it("[CASE1-2] 증여자(A 주주) 안분 — 병 ← 갑 60%·을 30%·소액주주 10% (제외된 정 몫도 보존)", () => {
    const a = calcMergerGift(base).mergerMatrix!.allocation;
    expect(a.byung).toEqual({ gap: 279_972_000, eul: 139_986_000, small: 46_662_000 });
    expect(a.jung).toEqual({ gap: 119_988_000, eul: 59_994_000, small: 19_998_000 });
    expect(a.byung.gap + a.byung.eul + a.byung.small).toBe(466_620_000);
  });

  it("[CASE1-3] 합병 후 1주 단순평균액은 36,666(110억 ÷ 300,000 = 36,666.67 절사) — 직접입력 36,666과 같은 결과", () => {
    const direct = calcMergerGift({ ...base, mergedPriceMode: "direct", mergedSharePrice: 36_666 } as MergerInput);
    expect(direct.deemedGiftValue).toBe(466_620_000);
    expect(rec(direct, "jung").grossGain).toBe(199_980_000);
  });

  it("[CASE1-4] 정이 3억을 넘으면 과세 — 정 45,100주(6,666 × 45,100 = 300,636,600) → 과세 (경계 반증)", () => {
    const r = calcMergerGift({
      ...base,
      shareholders: { ...sh, overvalued: [{ id: "byung", name: "병", shares: 54_900 }, { id: "jung", name: "정", shares: 45_100 }] },
    } as MergerInput);
    expect(rec(r, "jung")).toMatchObject({ grossGain: 300_636_600, applied: true });
  });
});
