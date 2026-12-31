/**
 * Phase 3 anchor — 사례 5·6 net-asset-calc + goodwill
 *
 * 검증 대상:
 *   - net-asset-calc.ts: 자산총액·부채총액·순자산가액 산정 (§55① + §17의2)
 *   - goodwill.ts: 영업권 평가 (§59② + §55③ 자동 배제)
 *
 * anchor 매트릭스 (계획서 §6 + 디자인 §4):
 *   U-12: 사례 6 영업권 포함 전 순자산가액 = 489,351,700원
 *   U-13: 사례 6 영업권 = 0원 (초과이익 음수)
 *   U-15: 사례 6 1주당 순자산가치 = 9,787원
 *   U-19: 사례 5 영업권 = 31,747,837원 (해마다 절사 합산 · PDF 표 3.7908 사용 시 31,747,950)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 * Design: docs/02-design/features/inheritance-unlisted-stock-valuation.engine.design.md §4
 */

import { describe, it, expect } from "vitest";
import {
  calcNetAssetTotal,
  calcNetAssetPerShare,
} from "@/lib/tax-engine/property-valuation/net-asset-calc";
import { calcGoodwill } from "@/lib/tax-engine/property-valuation/goodwill";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

// ============================================================
// 사례 6 — 종합평가 (PDF p1541~1548)
// ============================================================

describe("[U-12·U-13·U-15] 사례 6 — 종합평가 net-asset + goodwill", () => {
  // PDF 사례 6 별지 부표3 2~3쪽 (p1546~1547)
  const case6NetAsset: UnlistedNetAssetCalculation = {
    // 자산총액 (가) — ① + ② − ⑥
    bsTotalAssets: 2_476_889_520,         // ① 재무상태표상 자산가액
    assetValuationDelta: 91_548_350,      // ② 평가차액 (제2쪽 4.순자산가액 "가"의 ②)
    corpTaxReservedAmount: 0,             // ③
    paidInCapitalIncrease: 0,             // ④
    otherEarnedRights: 0,                 // ⑤
    prepaidExpenses: 65_400_500,          // ⑥ 선급비용 등 (차감)
    preGiftRetainedEarnings: 0,           // ⑦

    // 부채총액 (나) — ⑨ + ⑩ + ⑫ + ⑭ − ⑰
    bsTotalLiabilities: 1_833_780_000,    // ⑨ 재무상태표상 부채액
    corporateTaxPayable: 32_627_890,      // ⑩ 법인세
    farmingSurtax: 0,                     // ⑪
    localIncomeTax: 3_262_780,            // ⑫ 지방소득세
    dividendPayable: 0,                   // ⑬
    retirementProvision: 445_785_000,     // ⑭ 퇴직급여추계액
    otherProvision: 0,                    // ⑮
    reserveExcluded: 0,                   // ⑯
    allowanceExcluded: 301_770_000,       // ⑰ 제충당금 (부채 차감)
    deferredTaxAdjustment: 0,             // ⑱
  };

  it("[U-12] 영업권 포함 전 순자산가액 = 489,351,700원", () => {
    const result = calcNetAssetTotal(case6NetAsset);

    // 자산총액 = 2,476,889,520 + 91,548,350 + 0 + 0 + 0 − 65,400,500 − 0 = 2,503,037,370
    expect(result.totalAssets).toBe(2_503_037_370);

    // 부채총액 = 1,833,780,000 + 32,627,890 + 0 + 3,262,780 + 0 + 445,785,000 + 0 − 0 − 301,770,000 + 0
    //         = 2,013,685,670
    expect(result.totalLiabilities).toBe(2_013_685_670);

    // 다. 영업권 포함 전 순자산가액 = 489,351,700
    expect(result.netAssetBeforeGoodwill).toBe(489_351_700);
  });

  it("[U-13] 영업권 = 0원 (초과이익 음수 → 0)", () => {
    const result = calcGoodwill({
      weightedAvg3y: 58_341_511,    // 가. 3년 가중평균 순손익액
      selfCapital: 489_351_700,     // 다. 자기자본
      rate: 0.10,                   // 라. §19① 10%
    });

    // 나 = 58,341,511 × 50% = floor(29,170,755.5) = 29,170,755
    expect(result.weightedAvgHalf).toBe(29_170_755);

    // 마 = 489,351,700 × 10% = floor(48,935,170) = 48,935,170
    expect(result.selfCapitalRate).toBe(48_935_170);

    // 초과이익 = max(29,170,755 − 48,935,170, 0) = max(△19,764,415, 0) = 0
    expect(result.annualExcessProfit).toBe(0);

    // 사 = 0
    expect(result.goodwillCalc).toBe(0);

    // 자 = 0
    expect(result.goodwillFinal).toBe(0);
    expect(result.excludedByLaw).toBeUndefined(); // §55③ 사유가 아닌 산식상 0
  });

  it("[U-15] 1주당 순자산가치 ④ = 9,787원 (영업권 0 포함)", () => {
    // 영업권 0이므로 영업권 포함 후 순자산가액 = 영업권 포함 전 순자산가액 = 489,351,700
    const netAssetTotal = 489_351_700 + 0; // ③
    const totalShares = 50_000;
    expect(calcNetAssetPerShare(netAssetTotal, totalShares)).toBe(9_787);
    // 489,351,700 / 50,000 = 9,787.034 → floor 9,787
  });
});

// ============================================================
// 사례 5 — 유상증자·최대주주·중소기업 (PDF p1538~1539)
// ============================================================

describe("[U-19] 사례 5 — 영업권 평가", () => {
  it("[U-19] 영업권 = {28,750,000×50% − 60,000,000×10%} → Σ floor(÷1.1ⁿ) = 31,747,837원", () => {
    // PDF 사례 5 자료:
    //   가중평균 = 28,750,000 (유상증자 가산 후)
    //   자기자본 = 60,000,000
    const result = calcGoodwill({
      weightedAvg3y: 28_750_000,
      selfCapital: 60_000_000,
      rate: 0.10,
    });

    // 나 = 28,750,000 × 50% = 14,375,000
    expect(result.weightedAvgHalf).toBe(14_375_000);

    // 마 = 60,000,000 × 10% = 6,000,000
    expect(result.selfCapitalRate).toBe(6_000_000);

    // 초과이익 = 14,375,000 − 6,000,000 = 8,375,000
    expect(result.annualExcessProfit).toBe(8_375_000);

    // 사 = Σ floor(8,375,000 ÷ 1.1ⁿ, n=1..5) = 7,613,636 + 6,921,487 + 6,292,261 + 5,720,237 + 5,200,216 = 31,747,837
    //   ★ PDF 표 3.7908 사용 시 31,747,950 (5년 연금현가표 4자리 반올림)
    //   본 엔진은 해마다 원 미만 절사 후 합산 (사용자 결정 2026-12-17 · 지상권 평가와 같은 방식)
    expect(result.goodwillCalc).toBe(31_747_837);

    // 자 = 31,747,837 (무체재산권 차감 없음, §55③ 미배제)
    expect(result.goodwillFinal).toBe(31_747_837);
    expect(result.excludedByLaw).toBeUndefined();
  });

  it("[U-19b] PDF 표 3.7908 정합 검증 — 8,375,000 × 3.7908 = 31,747,950 (참고)", () => {
    // 실무 보조 — 5년 연금현가표 4자리 반올림 사용 시 PDF 정합
    // (표 값과 해마다 절사 합산 113원 차이 — anchor는 해마다 절사 합산 채택)
    const tableValue = 3.7908;
    const annualExcess = 8_375_000;
    const pdfStyleGoodwill = Math.floor(annualExcess * tableValue);
    expect(pdfStyleGoodwill).toBe(31_747_950); // PDF 표기 정합
  });
});

// ============================================================
// §55③ 자동 배제 사유 검증
// ============================================================

describe("[D-13] §55③ 영업권 자동 배제 4사유", () => {
  const baseInput = {
    weightedAvg3y: 100_000_000,
    selfCapital: 50_000_000,
    rate: 0.10,
  };

  it("§55③ 1호 — 청산 시 영업권 0", () => {
    const result = calcGoodwill({ ...baseInput, netAssetOnlyReason: "liquidation" });
    expect(result.goodwillFinal).toBe(0);
    expect(result.excludedByLaw).toBe("liquidation");
  });

  it("§55③ 1호 — 부동산 80% 시 영업권 0", () => {
    const result = calcGoodwill({ ...baseInput, netAssetOnlyReason: "real_estate_80" });
    expect(result.goodwillFinal).toBe(0);
    expect(result.excludedByLaw).toBe("real_estate_80");
  });

  it("§55③ 2호 — 사업개시 3년 미만 시 영업권 0 (단서 미적용)", () => {
    const result = calcGoodwill({ ...baseInput, netAssetOnlyReason: "lt3y" });
    expect(result.goodwillFinal).toBe(0);
    expect(result.excludedByLaw).toBe("lt3y");
  });

  it("§55③ 3호 — 3년 계속 결손 시 영업권 0", () => {
    const result = calcGoodwill({ ...baseInput, isContinuousLossLastThreeYears: true });
    expect(result.goodwillFinal).toBe(0);
    expect(result.excludedByLaw).toBe("continuous_loss_3y");
  });

  it("§55③ 사유 없음 — 정상 산식 적용 (가>마 양수일 때)", () => {
    // 가중평균 100M × 50% = 50M / 자기자본 50M × 10% = 5M
    // 초과이익 = 45M / 사 = Σ floor(45M ÷ 1.1ⁿ) = 170,585,402
    const result = calcGoodwill(baseInput);
    expect(result.annualExcessProfit).toBe(45_000_000);
    expect(result.goodwillCalc).toBeGreaterThan(0);
    expect(result.excludedByLaw).toBeUndefined();
  });
});

// ============================================================
// §55① 후단 — 「다」는 사실값. 0원 하한은 영업권 합산 후 ③에서 (§55③ · Q-1 2026-11-28)
// ============================================================

describe("[U-8 회귀] §55① 후단 — 부채 > 자산이어도 「다」는 사실값(음수)", () => {
  it("부채총액 > 자산총액 시 다 = 가 − 나 = −1억 (하한은 오케스트레이터 ③ — unlisted-zero-floor-after-goodwill.anchor)", () => {
    const negativeInput: UnlistedNetAssetCalculation = {
      bsTotalAssets: 100_000_000,
      assetValuationDelta: 0,
      corpTaxReservedAmount: 0,
      paidInCapitalIncrease: 0,
      otherEarnedRights: 0,
      prepaidExpenses: 0,
      preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 200_000_000, // 자산 < 부채
      corporateTaxPayable: 0,
      farmingSurtax: 0,
      localIncomeTax: 0,
      dividendPayable: 0,
      retirementProvision: 0,
      otherProvision: 0,
      reserveExcluded: 0,
      allowanceExcluded: 0,
      deferredTaxAdjustment: 0,
    };
    const result = calcNetAssetTotal(negativeInput);
    expect(result.totalAssets).toBe(100_000_000);
    expect(result.totalLiabilities).toBe(200_000_000);
    expect(result.netAssetBeforeGoodwill).toBe(-100_000_000); // 사실값 — 하한은 영업권 합산 후
  });
});

// ============================================================
// 2025.07.10 개정본 재현 — ⑮·⑱ 부호 anchor (계획 G-1·G-2 / AC-1·AC-2)
//   양식 ⑲소계 = (⑨+⑩+⑪+⑫+⑬+⑭+⑮) − ⑯ − ⑰ − ⑱
//   ⑮ otherProvision: 부채 가산 (§17의2 4호 단서 가)
//   ⑱ deferredTaxAdjustment: 부채 차감 (양식 ⑲소계 −⑱, §17의2 본칙 미명시)
// ============================================================

const ZERO_NET_ASSET: Omit<UnlistedNetAssetCalculation, "bsTotalAssets" | "otherProvision" | "deferredTaxAdjustment"> = {
  assetValuationDelta: 0,
  corpTaxReservedAmount: 0,
  paidInCapitalIncrease: 0,
  otherEarnedRights: 0,
  prepaidExpenses: 0,
  preGiftRetainedEarnings: 0,
  bsTotalLiabilities: 0,
  corporateTaxPayable: 0,
  farmingSurtax: 0,
  localIncomeTax: 0,
  dividendPayable: 0,
  retirementProvision: 0,
  reserveExcluded: 0,
  allowanceExcluded: 0,
};

describe("[AC-1] ⑱ 이연법인세대 = 부채 차감 (양식 ⑲소계 −⑱)", () => {
  it("⑱ 10,000,000 → 부채소계 −10,000,000 (차감)", () => {
    const result = calcNetAssetTotal({
      ...ZERO_NET_ASSET,
      bsTotalAssets: 100_000_000,
      otherProvision: 0,
      deferredTaxAdjustment: 10_000_000, // ⑱
    });
    expect(result.totalLiabilities).toBe(-10_000_000); // 차감
    expect(result.netAssetBeforeGoodwill).toBe(110_000_000); // 100,000,000 − (−10,000,000)
  });
});

describe("[AC-2] ⑮ 기타(⑨에 없는 확정액) = 부채 가산 (§17의2 3호 나)", () => {
  it("⑮ 5,000,000 → 부채소계 +5,000,000 (가산)", () => {
    const result = calcNetAssetTotal({
      ...ZERO_NET_ASSET,
      bsTotalAssets: 100_000_000,
      otherProvision: 5_000_000, // ⑮
      deferredTaxAdjustment: 0,
    });
    expect(result.totalLiabilities).toBe(5_000_000); // 가산
    expect(result.netAssetBeforeGoodwill).toBe(95_000_000);
  });
});
