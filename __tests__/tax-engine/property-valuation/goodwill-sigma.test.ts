/**
 * PR-C 후속 anchor — 영업권 Σ 합산 산식 정합성
 *
 * 검증 대상 (계획서 §4-2 + 디자인 §6-2):
 *   GW-1 사례 6 음수 가드 (Σ 합산이 음수일 때 영업권 0)
 *   GW-2 Σ 합산값 (자기자본 1억 + 가중평균 5천만 → 초과이익 양수)
 *   GW-3 해마다 절사 합산 vs 한 번 절사 vs 3.7908 일괄 곱셈 — 차이 분석
 *   GW-4 교재 사례7(평가기준일 2025.5.10.) 755,124,118 · 초과이익 1원 → 영업권 0
 *
 * 절사 방식 (사용자 결정 2026-12-17): 해마다 할인한 금액 (나−마)/(1.1)ⁿ을 원 미만 절사한 뒤 합산한다.
 *   지상권 평가(property-valuation-special-rights.ts)와 같은 방식이고, 교재 사례7 표(755,124,118)와 같다.
 *
 * 본칙 3중 인용:
 *   상증령 §59② "초과이익금액을 평가기준일 이후의 영업권지속연수(원칙적으로 5년으로 한다)를
 *              고려하여 재정경제부령으로 정하는 방법에 따라 환산한 가액" — 산식 위임
 *   상증규 §19① "영 제59조제2항 산식에서 '재정경제부령이 정하는 율'이란 100분의 10" — 이자율 10%
 *   평가심의위 운영규정 별지 제4호 서식 부표3 제5쪽 본문: Σ[n=1→5] [(나−마)/(1+0.1)ⁿ] — Σ 산식 본칙
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-followup.plan.md §4-2
 * Design: docs/02-design/features/inheritance-unlisted-stock-valuation-followup.design.md §6-2
 */

import { describe, it, expect } from "vitest";
import { calcGoodwill } from "@/lib/tax-engine/property-valuation/goodwill";

// 별지 양식 본문 표기 (4자리 반올림)
const ANNUITY_5Y_ROUNDED = 3.7908;

// ============================================================
// GW-1 — 사례 6 음수 가드 (Σ ≤ 0 → 영업권 0)
// ============================================================

describe("[GW-1] 사례 6 음수 가드 — 나 < 마 → 영업권 0", () => {
  it("GW-1: 자기자본 489,351,700 + 가중평균 58,341,511 → 초과이익 음수 → 영업권 0", () => {
    const result = calcGoodwill({
      weightedAvg3y: 58_341_511,
      selfCapital: 489_351_700,
      rate: 0.10,
    });

    // 나 = floor(58,341,511 × 0.5) = floor(29,170,755.5) = 29,170,755
    expect(result.weightedAvgHalf).toBe(29_170_755);

    // 마 = floor(489,351,700 × 0.1) = 48,935,170
    expect(result.selfCapitalRate).toBe(48_935_170);

    // 초과이익 = max(나 − 마, 0) = max(−19,764,415, 0) = 0
    expect(result.annualExcessProfit).toBe(0);

    // 사 = 0 × Σ = 0
    expect(result.goodwillCalc).toBe(0);

    // 자 = max(사 − 아, 0) = 0
    expect(result.goodwillFinal).toBe(0);

    // §55③ 산식상 0 (자동 배제 사유는 아님)
    expect(result.excludedByLaw).toBeUndefined();
  });
});

// ============================================================
// GW-2 — Σ 합산값 (해마다 절사)
// ============================================================

describe("[GW-2] Σ 합산값 — 초과이익 양수 시", () => {
  it("GW-2: 자기자본 1억 + 가중평균 5천만 → 초과이익 1.5천만 → 사 = 56,861,799", () => {
    // 시나리오:
    //   가 = 50,000,000 · 나 = 25,000,000 · 다 = 100,000,000 · 라 = 0.1 · 마 = 10,000,000
    //   초과이익 = 15,000,000
    //   사 = floor(15M/1.1) + floor(15M/1.1²) + floor(15M/1.1³) + floor(15M/1.1⁴) + floor(15M/1.1⁵)
    //      = 13,636,363 + 12,396,694 + 11,269,722 + 10,245,201 + 9,313,819 = 56,861,799
    const result = calcGoodwill({
      weightedAvg3y: 50_000_000,
      selfCapital: 100_000_000,
      rate: 0.10,
    });

    expect(result.weightedAvgHalf).toBe(25_000_000);
    expect(result.selfCapitalRate).toBe(10_000_000);
    expect(result.annualExcessProfit).toBe(15_000_000);
    expect(result.goodwillCalc).toBe(56_861_799);
    expect(result.goodwillFinal).toBe(56_861_799);
  });
});

// ============================================================
// GW-3 — 해마다 절사 vs 한 번 절사 vs 3.7908 일괄 곱셈
// ============================================================

describe("[GW-3] 절사 방식별 차이 — 엔진은 해마다 절사", () => {
  /**
   * 본칙은 Σ[n=1→5] [(나−마)/(1+0.1)ⁿ] — 끝수 처리 명문 없음.
   *   - 해마다 절사 합산(엔진): 15M → 56,861,799 · 8,375,000 → 31,747,837
   *   - 합산 후 한 번 절사(종전 엔진): 15M → 56,861,801 · 8,375,000 → 31,747,839
   *   - 3.7908 일괄 곱셈(교재 간편법): 15M → 56,862,000 · 8,375,000 → 31,747,950
   */
  it("GW-3a: 3.7908 일괄 곱셈은 엔진 결과보다 201원 큼 (15M 기준)", () => {
    const result = calcGoodwill({
      weightedAvg3y: 50_000_000,
      selfCapital: 100_000_000,
      rate: 0.10,
    });
    const sigmaRounded = Math.floor(15_000_000 * ANNUITY_5Y_ROUNDED);
    expect(sigmaRounded - result.goodwillCalc).toBe(201);
  });

  it("GW-3b: 사례 5 초과이익 8,375,000 → 영업권 31,747,837 (교재 표 계수 31,747,950)", () => {
    // 해마다 절사: 7,613,636 + 6,921,487 + 6,292,261 + 5,720,237 + 5,200,216 = 31,747,837
    const result = calcGoodwill({
      weightedAvg3y: 28_750_000, // 가
      selfCapital: 60_000_000, // 다
      rate: 0.10,
    });

    expect(result.weightedAvgHalf).toBe(14_375_000); // 나
    expect(result.selfCapitalRate).toBe(6_000_000); // 마
    expect(result.annualExcessProfit).toBe(8_375_000);
    expect(result.goodwillCalc).toBe(31_747_837);
    expect(result.goodwillFinal).toBe(31_747_837);
  });
});

// ============================================================
// GW-4 — 교재 사례7 · 경계
// ============================================================

describe("[GW-4] 교재 사례7 「법인의 영업권 평가방법」 · 초과이익 경계", () => {
  it("GW-4a: 평가기준일 2025.5.10. — 가중평균 1,694,587,246 · 자기자본 6,480,937,822 → 영업권 755,124,118 (교재 표)", () => {
    // 가 = (1,801,591,174×3 + 1,646,964,831×2 + 1,468,820,296) ÷ 6 = 1,694,587,246
    // 초과이익 = 847,293,623 − 648,093,782 = 199,199,841
    // 사 = 181,090,764 + 164,627,967 + 149,661,788 + 136,056,171 + 123,687,428 = 755,124,118
    //   (교재 해설 첫 줄 755,124,167은 계수 3.790787 곱셈 — 표·⑤ 계산식은 755,124,118)
    const result = calcGoodwill({
      weightedAvg3y: 1_694_587_246,
      selfCapital: 8_494_199_647 - 2_013_261_825,
    });

    expect(result.weightedAvgHalf).toBe(847_293_623);
    expect(result.selfCapital).toBe(6_480_937_822);
    expect(result.selfCapitalRate).toBe(648_093_782);
    expect(result.annualExcessProfit).toBe(199_199_841);
    expect(result.goodwillCalc).toBe(755_124_118);
    expect(result.goodwillFinal).toBe(755_124_118);
  });

  it("GW-4b: 초과이익 1원 → 해마다 floor(1 ÷ 1.1ⁿ) = 0 → 영업권 0 · 2원 → 5(해마다 1원)", () => {
    const one = calcGoodwill({ weightedAvg3y: 2 * (100_000 + 1), selfCapital: 1_000_000 });
    expect(one.annualExcessProfit).toBe(1);
    expect(one.goodwillCalc).toBe(0);
    expect(one.goodwillFinal).toBe(0);
    expect(one.excludedByLaw).toBeUndefined();

    const two = calcGoodwill({ weightedAvg3y: 2 * (100_000 + 2), selfCapital: 1_000_000 });
    expect(two.annualExcessProfit).toBe(2);
    expect(two.goodwillCalc).toBe(5);
  });

  it("GW-4c: 입력 미완성(가중평균 NaN) — throw 없이 종전처럼 NaN (도구 화면 간편평가 숨은 V2 경로)", () => {
    const r = calcGoodwill({ weightedAvg3y: Number.NaN, selfCapital: 1_000_000 });
    expect(Number.isNaN(r.goodwillCalc)).toBe(true);
  });
});
