/**
 * 유사상장법인 주가 비교평가액 — 교재 「(4) 유사상장법인 주가 비교평가액의 계산사례」 anchor
 *
 * 평가대상 甲: 1주당 경상이익 4,205 · 1주당 순자산가액 28,832 · 순자산가치(영 §54②) 28,832
 * 유사상장법인 F·I·J·K → 비교평가비율 10.06·12.17·1.20·25.55 → 19,687·8,823·7,492·16,607
 * 합계 52,609 · 평균 13,150 · 80% 하한 23,065 → 비교평가액 23,065
 *   (교재 표의 평균 13,152는 원 미만 절사 — 별지 제4호 작성요령 7 「원단위 이하는 절사」에 따라 10원 미만을 버린다 · 사용자 결정 2026-12-17)
 * (교재 4) 제목의 「23,832원」은 본문 ③ 23,065원의 오기)
 *
 * 근거: 국세청 「평가심의위원회 운영 규정」 §20②·§21 (훈령 제2752호, 2026.7.7.)
 */

import { describe, it, expect } from "vitest";
import {
  calcSimilarListedComparison,
  type SimilarListedComparisonInput,
} from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const TEXTBOOK: SimilarListedComparisonInput = {
  targetPerShareOrdinaryIncome: 4_205,
  targetPerShareNetAsset: 28_832,
  companies: [
    { name: "F", avgClosingPrice: 1_957, perShareOrdinaryIncome: 296, perShareNetAsset: 7_506 },
    { name: "I", avgClosingPrice: 725, perShareOrdinaryIncome: 309, perShareNetAsset: 2_881 },
    { name: "J", avgClosingPrice: 6_244, perShareOrdinaryIncome: 3_628, perShareNetAsset: 23_057 },
    { name: "K", avgClosingPrice: 650, perShareOrdinaryIncome: 182, perShareNetAsset: 987 },
  ],
};

describe("유사상장법인 비교평가 — 교재 사례", () => {
  const r = calcSimilarListedComparison(TEXTBOOK, {
    isRealEstateHeavy: false,
    netAssetValuePerShare: 28_832,
  });

  it("비교평가비율(소수점 셋째 자리 반올림)·법인별 비교평가액 = 교재", () => {
    expect(r.rows.map((x) => x.ratioHundredths)).toEqual([1006, 1217, 120, 2555]);
    expect(r.rows.map((x) => x.comparisonValue)).toEqual([19_687, 8_823, 7_492, 16_607]);
    expect(r.incomeWeight).toBe(3);
    expect(r.netAssetWeight).toBe(2);
  });

  it("합계 52,609 · 평균 13,150 · 80% 하한 23,065 → 비교평가액 23,065", () => {
    expect(r.sum).toBe(52_609);
    expect(r.average).toBe(13_150);
    expect(r.minimumValue).toBe(23_065);
    expect(r.comparisonValue).toBe(23_065);
    expect(r.minimumApplied).toBe(true);
  });
});

describe("유사상장법인 비교평가 — 분기", () => {
  it("부동산과다보유법인 → 경상이익 2 · 순자산 3 (운영규정 §21② 단서)", () => {
    const r = calcSimilarListedComparison(
      { ...TEXTBOOK, companies: [TEXTBOOK.companies[0]] },
      { isRealEstateHeavy: true, netAssetValuePerShare: 28_832 },
    );
    // (4,205/296×2 + 28,832/7,506×3) ÷ 5 = 7.98716… → 7.99 · 1,957 × 7.99 = 15,636.43 → 15,636
    expect(r.incomeWeight).toBe(2);
    expect(r.netAssetWeight).toBe(3);
    expect(r.rows[0].ratioHundredths).toBe(799);
    expect(r.rows[0].comparisonValue).toBe(15_636);
  });

  it("평균 ≥ 80% 하한 → 평균 적용", () => {
    const r = calcSimilarListedComparison(TEXTBOOK, {
      isRealEstateHeavy: false,
      netAssetValuePerShare: 10_000,
    });
    expect(r.minimumValue).toBe(8_000);
    expect(r.comparisonValue).toBe(13_150);
    expect(r.minimumApplied).toBe(false);
  });

  it("비율이 정확히 x.xx5면 올림 — 부동소수 오차로 내려가지 않는다", () => {
    // (100/100×3 + 81/80×2) ÷ 5 = 1.005 → 1.01
    const r = calcSimilarListedComparison(
      {
        targetPerShareOrdinaryIncome: 100,
        targetPerShareNetAsset: 81,
        companies: [{ name: "X", avgClosingPrice: 1_000, perShareOrdinaryIncome: 100, perShareNetAsset: 80 }],
      },
      { isRealEstateHeavy: false, netAssetValuePerShare: 0 },
    );
    expect(r.rows[0].ratioHundredths).toBe(101);
    expect(r.rows[0].comparisonValue).toBe(1_010);
    expect(r.minimumValue).toBe(0);
  });
});

// ── 오케스트레이터 통합 (사례 6 픽스처 — pr-k-1과 같은 값) ──
const case6Base: UnlistedStockValuationInput = {
  corpName: "㈜향기",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2024-01-20"),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 76_842_660 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 62_416_500 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: new Date("2021-12-31"), taxableIncome: -5_311_910 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 2_476_889_520, assetValuationDelta: 91_548_350,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 65_400_500, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_833_780_000, corporateTaxPayable: 32_627_890,
    farmingSurtax: 0, localIncomeTax: 3_262_780, dividendPayable: 0,
    retirementProvision: 445_785_000, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 301_770_000, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: true,
  companySize: "large",
};

describe("유사상장법인 비교평가 — 오케스트레이터", () => {
  const base = evaluateUnlistedStockV2(case6Base);
  const withClm = (over: Partial<UnlistedStockValuationInput> = {}, method: "clm" | "dcf" = "clm") =>
    evaluateUnlistedStockV2({
      ...case6Base,
      ...over,
      evaluationCommittee: { method, taxpayerPerShareValuation: 0, similarListed: TEXTBOOK },
    });

  it("계산기 ON → 신청 평가액 = 비교평가액 · 80% 하한 기준 = 엔진 순자산가치 · 본 결과 무변경", () => {
    const r = withClm();
    const ec = r.evaluationCommitteeApplied!;
    const minimum = Math.floor((base.netAssetPerShare * 80) / 100);
    expect(ec.similarListed?.netAssetValuePerShare).toBe(base.netAssetPerShare);
    expect(ec.similarListed?.average).toBe(13_150);
    expect(ec.similarListed?.minimumValue).toBe(minimum);
    expect(ec.similarListed?.comparisonValue).toBe(Math.max(13_150, minimum));
    expect(ec.taxpayerPerShareValuation).toBe(ec.similarListed?.comparisonValue);
    expect(ec.supplementary).toBe(base.finalPerShareValue);
    expect(r.totalValuation).toBe(base.totalValuation);
    expect(r.finalPerShareForReporting).toBe(base.finalPerShareForReporting);
  });

  it("최대주주(대기업) → 비교평가액에 §63③ 할증 20% (본 평가와 같은 할증률)", () => {
    const ec = withClm().evaluationCommitteeApplied!;
    expect(ec.similarListed?.premiumRate).toBe(base.premiumRate);
    expect(ec.similarListed?.premiumPerShare).toBe(
      Math.floor(ec.similarListed!.comparisonValue * 1.2),
    );
  });

  it("최대주주 아님 → 할증평가액 없음", () => {
    const ec = withClm({ isMaxShareholder: false }).evaluationCommitteeApplied!;
    expect(ec.similarListed?.premiumRate).toBe(0);
    expect(ec.similarListed?.premiumPerShare).toBeUndefined();
  });

  it("평가방법이 유사상장사례비교법이 아니면 계산기 입력은 쓰지 않는다", () => {
    const ec = withClm({}, "dcf").evaluationCommitteeApplied!;
    expect(ec.similarListed).toBeUndefined();
    expect(ec.taxpayerPerShareValuation).toBe(0);
  });

  it("순자산 단독 사유(부동산 80%) → 신청요건 확인 경고", () => {
    const r = withClm({ netAssetOnlyReason: "real_estate_80" });
    expect(r.warnings.some((w) => w.includes("운영규정 §18①2호·5호"))).toBe(true);
  });
});

describe("평균값 원 단위 이하 절사 — 교재 비교요소일람표 적용사례 1 (평가기준일 2023.8.1.)", () => {
  // 甲: 1주당 경상이익 4,205 · 1주당 순자산가액 36,983 · 1주당 순자산가치 28,832
  // 선정 A·D·E → 비율 8.28·7.05·16.95 → 90,765·57,513·116,599 · 합계 264,877
  // 264,877 ÷ 3 = 88,292.33 → 본문 ③ 「88,290원(원단위 이하 절사)」 (별지 제4호 작성요령 7)
  const r = calcSimilarListedComparison(
    {
      targetPerShareOrdinaryIncome: 4_205,
      targetPerShareNetAsset: 36_983,
      companies: [
        { name: "A", avgClosingPrice: 10_962, perShareOrdinaryIncome: 526, perShareNetAsset: 4_246 },
        { name: "D", avgClosingPrice: 8_158, perShareOrdinaryIncome: 530, perShareNetAsset: 6_475 },
        { name: "E", avgClosingPrice: 6_879, perShareOrdinaryIncome: 182, perShareNetAsset: 4_793 },
      ],
    },
    { isRealEstateHeavy: false, netAssetValuePerShare: 28_832 },
  );

  it("비율·법인별 비교평가액·합계 = 교재", () => {
    expect(r.rows.map((x) => x.ratioHundredths)).toEqual([828, 705, 1695]);
    expect(r.rows.map((x) => x.comparisonValue)).toEqual([90_765, 57_513, 116_599]);
    expect(r.sum).toBe(264_877);
  });

  it("평균 88,290 (10원 미만 절사) → 최소 평가액 23,065보다 커서 비교평가액 88,290", () => {
    expect(r.average).toBe(88_290);
    expect(r.minimumValue).toBe(23_065);
    expect(r.minimumApplied).toBe(false);
    expect(r.comparisonValue).toBe(88_290);
  });
});
