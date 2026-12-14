/**
 * 비율 정밀도 anchor 2건 (2026-12-14 사전증여 리뷰 5번 후속 — 원인이 달라 따로 고친 지점).
 *
 * ① 상증령 §3② 부표 5 ⑪ 주주별 면제분 납부세액 = (⑤ − ⑥) × 지분율.
 *    지분율은 화면에서 parseFloat(%) / 100인 double이라 금액 × 0.35가 31,499.999…가 되어 1원 과소였다.
 *    → applyRatio(십진 비율을 정확한 분수로 복원해 BigInt floor).
 * ② 상증법 §38 합병 자기증여 차감 = 이익 × (동일인 과소평가지분 × 과대평가 총주식) ÷ (과대평가지분 × 과소평가 총주식), 원 미만 반올림.
 *    두 주식수 곱을 double로 먼저 만들어 2^53을 넘으면 곱이 반올림돼 결과가 ±1원 어긋났다.
 *    → 세 인수 곱을 BigInt로 계산.
 */
import { describe, it, expect } from "vitest";
import { buildPerCorporateDetail } from "@/lib/tax-engine/inheritance-corporate-exemption";
import { calcMergerMatrix } from "@/lib/tax-engine/gift-deemed/merger-matrix";
import type { MergerInput } from "@/lib/tax-engine/gift-deemed/types";

const pct = (p: string) => parseFloat(p) / 100; // 화면 ShareRatioPercentInput과 같은 변환

describe("부표 5 ⑪ 주주별 면제분 납부세액 — 지분율 소수", () => {
  const pay = (residual: number, percent: string) =>
    buildPerCorporateDetail("corp", 0, residual, [{ id: "s1", shareRatio: pct(percent) } as never])
      .shareholderPayments[0].paymentAmount;

  it("90,000 × 35% = 31,500 (종전 31,499)", () => {
    expect(pay(90_000, "35")).toBe(31_500);
  });
  it("3,528,640,000 × 58% = 2,046,611,200 (종전 2,046,611,199)", () => {
    expect(pay(3_528_640_000, "58")).toBe(2_046_611_200);
  });
  it("3,000,000,000 × 33.33% = 999,900,000 (소수 퍼센트)", () => {
    expect(pay(3_000_000_000, "33.33")).toBe(999_900_000);
  });
  it("⑥ 10% 차감 후 잔액에 적용 — (1,000,000 − 100,000) × 35% = 315,000", () => {
    const d = buildPerCorporateDetail("corp", 1_000_000, 1_000_000, [{ id: "s1", shareRatio: pct("35") } as never]);
    expect(d.tenPercentBaseline).toBe(100_000);
    expect(d.shareholderPayments[0].paymentAmount).toBe(315_000);
  });
});

describe("합병 §38 자기증여 차감 — 주식수 곱 2^53 초과", () => {
  it("자기증여 8,544,159,797,459 → 8,544,159,797,460 · 순이익 1원 감소", () => {
    const input = {
      type: "merger",
      overvaluedSharePrice: 10_000,
      majorShares: 0,
      mergedSharePrice: 27_968,
      shareholders: {
        overvalued: [
          { id: "A", name: "A", shares: 547_171_333 },
          { id: "X", name: "X", shares: 278_921_646 },
        ],
        undervalued: [
          { id: "A", name: "A", shares: 92_496_911 },
          { id: "Y", name: "Y", shares: 68_192_233 },
        ],
        exchangeRatio: { numer: 1, denom: 1 },
      },
    } as unknown as MergerInput;
    const r = calcMergerMatrix(input);
    const a = r.mergerMatrix!.recipients[0];
    expect(a.grossGain).toBe(9_831_574_511_344);
    expect(a.selfGift).toBe(8_544_159_797_460);
    expect(a.netGain).toBe(1_287_414_713_884);
  });
});
