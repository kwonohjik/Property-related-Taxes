/**
 * 증여세 §69 신고세액공제 — breakdown 라벨의 율 표시 anchor (RO2612 별건 3, 2026-12-10).
 *
 * 결함: 2017년 증여분(율 0.07) 라벨이 「신고세액공제 (7.000000000000001%)」 — 결과 PDF 「계산 단계」 표와
 *   합산배제증여재산 카드 내역 행(GiftTaxResultViewHelpers — step.label 그대로)에 그대로 나왔다.
 * 수정: filing-credit.ts 라벨에 ratePercent. 공제액·결정세액은 그대로(아래 금액은 수정 전 실측과 같다 —
 *   filing-credit-year-rate.test.ts와 같은 시료).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const TAIL = /\d\.\d{6,}%/;

const mk = (giftDate: string, over: Partial<GiftTaxInput> = {}): GiftTaxInput => ({
  giftDate,
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: 320_000_000 }],
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
  ...over,
});

describe("증여세 result.breakdown — 연도별 「신고세액공제 (N%)」 (산출세액 44,000,000)", () => {
  // [증여일, 라벨, 공제액, 결정세액]
  const cases: [string, string, number, number][] = [
    ["2016-06-01", "신고세액공제 (10%)", 4_400_000, 39_600_000],
    ["2017-06-01", "신고세액공제 (7%)", 3_080_000, 40_920_000],
    ["2018-06-01", "신고세액공제 (5%)", 2_200_000, 41_800_000],
    ["2025-06-01", "신고세액공제 (3%)", 1_320_000, 42_680_000],
  ];
  for (const [date, label, credit, finalTax] of cases) {
    it(`${date} → 「${label}」 ${credit.toLocaleString()} · 결정세액 ${finalTax.toLocaleString()} (세액 불변)`, () => {
      const r = calcGiftTax(mk(date));
      expect(r.breakdown.find((s) => s.label === label)?.amount).toBe(credit);
      expect(r.creditDetail.filingCredit).toBe(credit);
      expect(r.finalTax).toBe(finalTax);
      expect(r.breakdown.filter((s) => TAIL.test(s.label)).map((s) => s.label)).toEqual([]);
    });
  }
});

describe("합산배제(§47 제외) 스트림 — aggregationExcludedDetail.breakdown 「신고세액공제 (7%)」", () => {
  it("2017-06-01 합산배제 5억 → 공제 5,880,000 · 합산배제 결정세액 78,120,000 · 꼬리 없음", () => {
    const r = calcGiftTax(
      mk("2017-06-01", {
        giftItems: [
          { id: "g", category: "cash", name: "상장이익(§41의3)", marketValue: 500_000_000, isAggregationExcludedGift: true },
        ],
      }),
    );
    const agg = r.aggregationExcludedDetail!;
    expect(agg.breakdown.find((s) => s.label === "신고세액공제 (7%)")?.amount).toBe(5_880_000);
    expect(agg.totalCredit).toBe(5_880_000);
    expect(agg.finalTax).toBe(78_120_000);
    expect(agg.breakdown.filter((s) => TAIL.test(s.label)).map((s) => s.label)).toEqual([]);
  });
});
