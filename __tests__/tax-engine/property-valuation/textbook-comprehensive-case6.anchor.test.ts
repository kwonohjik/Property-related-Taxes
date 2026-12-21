/**
 * 교재 「(6) 비상장주식 종합평가사례」(㈜향기 26,000주 상속, 평가기준일 2025.1.20.) —
 * 교재 원자료 그대로 전체 파이프라인(evaluateUnlistedStockV2) anchor.
 *
 * case-4-integration.test.ts(U-12~U-20)는 같은 사례를 순손익액 「다」와 평가차액 합계를
 * 직접 넣은 단순화 입력으로 고정한다. 여기서는 교재가 준 그대로 넣는다:
 *   - 사업연도별 ① 소득금액 + 가산(②③)·차감(⑧~⑲) 항목 → 다. 76,842,660 / 62,416,500 / △5,311,910
 *   - 평가차액 자산 8행·부채 3행(제4쪽) → 107,324,150 − 15,775,800 = 91,548,350
 *
 * 교재 표기 차이(정답에는 영향 없음):
 *   - 제6쪽 2024 「가. 소계」 138,867,000은 105,780,000 + 2,350,500 + 30,745,500 = 138,876,000의
 *     자리 바뀜이다. 「다」 76,842,660은 138,876,000 − 62,033,340으로 맞다.
 *   - 2022 「연구개발비 10,000,000」은 교재 해설 제6쪽에 넣지 않았다(가산·차감 항목 아님).
 *
 * 결손 연도 「사. 1주당 순손익액」 끝수: △5,311,910 ÷ 50,000 = △106.24 → 교재 △106.
 * 원 미만은 0 쪽으로 버린다(사용자 결정 2026-12-06). 종전 Math.floor는 △107을 냈다.
 * 같은 규칙을 V1 간편 3년치·연환산(§17의3②)에도 적용 — 아래 경계 anchor.
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { calcUnlistedStockPerShareValue } from "@/lib/tax-engine/property-valuation-stock";
import { computeMergerPerShareNetIncome } from "@/lib/tax-engine/property-valuation/merger-net-income";
import { annualizePerShareNetIncome } from "@/lib/tax-engine/property-valuation/fiscal-year-annualize";
import type { UnlistedStockData } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

const d = (s: string) => new Date(s);

const asset = (accountName: string, evaluationAmount: number, bookAmount: number): EvaluationDeltaRow => ({
  rowId: `a-${accountName}`, category: "asset", accountName, evaluationAmount, bookAmount,
});
const liability = (accountName: string, evaluationAmount: number, bookAmount: number): EvaluationDeltaRow => ({
  rowId: `l-${accountName}`, category: "liability", accountName, evaluationAmount, bookAmount,
});

const input: UnlistedStockValuationInput = {
  corpName: "㈜향기",
  businessStartDate: d("1992-01-01"), // 제33기 — 사업개시 3년 이상
  evaluationDate: d("2025-01-20"),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    {
      fiscalYearLabel: "2024", fiscalYearEndDate: d("2024-12-31"),
      taxableIncome: 105_780_000,
      addRefundInterest: 2_350_500,
      addLossFromDividend: 30_745_500,
      subCorporateTax: 32_627_890,
      subAdditionalTaxes: 3_262_780,
      subFines: 1_535_750,
      subExcessiveExpenses: 9_527_020, // 교재 제6쪽 ⑭에 지급이자 손금불산입을 기재
      subDonationExcess: 1_213_600,
      subEntertainmentExcess: 10_300_500,
      subNonBusinessExpenses: 3_565_800,
    },
    {
      fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"),
      taxableIncome: 82_558_700,
      addLossFromDividend: 18_500_000,
      subCorporateTax: 19_591_370,
      subAdditionalTaxes: 1_959_130,
      subFines: 5_295_700,
      subWithholdingPenalty: 3_965_500,
      subDonationExcess: 4_500_000,
      subInterestPayment: 3_330_500,
    },
    {
      fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"),
      taxableIncome: 60_450_730,
      addRefundInterest: 5_450_330,
      subCorporateTax: 19_232_230,
      subAdditionalTaxes: 1_923_220,
      subFines: 760_000,
      subExcessiveExpenses: 33_646_720,
      subEntertainmentExcess: 15_650_800,
    },
  ],
  capitalChanges: [], // ⑪ 설립 후 자본금 변동 없음
  netAssetValueRaw: {
    bsTotalAssets: 2_476_889_520,
    assetValuationDelta: 0, // 행 입력이 우선(resolveEvaluationDelta)
    corpTaxReservedAmount: 0,
    paidInCapitalIncrease: 0,
    otherEarnedRights: 0,
    prepaidExpenses: 65_400_500,
    preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_833_780_000,
    corporateTaxPayable: 32_627_890,
    farmingSurtax: 0,
    localIncomeTax: 3_262_780,
    dividendPayable: 0,
    retirementProvision: 445_785_000,
    otherProvision: 0,
    reserveExcluded: 0,
    allowanceExcluded: 301_770_000,
    deferredTaxAdjustment: 0,
    evaluationDeltaRows: [
      asset("미수이자", 5_744_770, 5_300_000),
      asset("매출채권", 299_050_000, 298_534_500),
      asset("단기대여금", 493_000_000, 495_000_000),
      asset("상품및제품", 49_527_500, 55_027_500),
      asset("투자유가증권", 275_554_500, 250_887_000),
      asset("외화채권", 145_300_200, 150_670_350),
      asset("토지", 400_550_000, 330_500_000),
      asset("기계장치", 334_410_000, 309_893_470),
      liability("외화채무", 185_335_800, 200_560_000),
      liability("손해배상금", 26_000_000, 0),
      liability("보증채무", 5_000_000, 0),
    ],
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: true, // 최대주주 50% 초과
  companySize: "large", // 중소·중견기업 아님
};

const r = evaluateUnlistedStockV2(input);

describe("교재 비상장주식 종합평가사례 (6) — 원자료 입력", () => {
  it("제6쪽 다. 순손익액 = 76,842,660 / 62,416,500 / △5,311,910", () => {
    expect(r.fiscalYearBreakdowns.map((f) => [f.addTotal, f.subTotal, f.adjustedNetIncome])).toEqual([
      [33_096_000, 62_033_340, 76_842_660],
      [18_500_000, 38_642_200, 62_416_500],
      [5_450_330, 71_212_970, -5_311_910],
    ]);
  });

  it("제6쪽 사. 1주당 순손익액 1,536 / 1,248 / △106 · 아. 1,166 · 차. 11,660", () => {
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([1_536, 1_248, -106]);
    expect(r.weightedNetIncomePerShare).toBe(1_166);
    expect(r.netIncomePerShare).toBe(11_660);
  });

  it("제2쪽 4. 순자산가액 — 평가차액 91,548,350 · ⑧ 2,503,037,370 · ⑲ 2,013,685,670 · 다 489,351,700", () => {
    expect(r.goodwillCalculation.selfCapital).toBe(489_351_700);
    expect(r.netAssetTotal).toBe(489_351_700);
  });

  it("제5쪽 영업권 — 가 58,341,511 · 나 29,170,755 · 마 48,935,170 · 자 0", () => {
    const g = r.goodwillCalculation;
    expect([g.weightedAvg3y, g.weightedAvgHalf, g.selfCapitalRate, g.goodwillFinal]).toEqual([
      58_341_511, 29_170_755, 48_935_170, 0,
    ]);
  });

  it("제1쪽 3. ③ 489,351,700 · ④ 9,787 · ⑥ 10,910 · ⑦ 13,092", () => {
    expect(r.netAssetPerShare).toBe(9_787);
    expect(r.weightedAvgPerShare).toBe(10_910);
    expect(r.netAssetFloor80).toBe(7_829);
    expect(r.finalPerShareValue).toBe(10_910);
    expect(r.premiumRate).toBe(0.2);
    expect(r.premiumPerShare).toBe(13_092);
  });

  it("상속재산 평가액 = 26,000주 × 10,910원 × 120% = 340,392,000원", () => {
    expect(r.finalPerShareForReporting).toBe(13_092);
    expect(r.totalValuation).toBe(340_392_000);
  });
});

describe("결손 연도 1주당 순손익액 — 원 미만 0 쪽 끝수 버림", () => {
  it("V1 간편 3년치: 사 2 / 0 / △0.5 → △0 (floor면 △1) · 아 1 · 차 10", () => {
    const data = {
      totalShares: 10, ownedShares: 10, netAssetValue: 0, capitalizationRate: 0.1,
      netIncomeY1: 20, netIncomeY2: 0, netIncomeY3: -5,
    } as UnlistedStockData;
    // floor였다면 (6 − 1)/6 → 아 0 → 차 0
    expect(calcUnlistedStockPerShareValue(data, false).perShareIncomeValue).toBe(10);
  });

  it("연환산(§17의3②): △5 × 12 / 7개월 = △8.57 → △8 (양수 5 → 8과 대칭)", () => {
    const start = d("2024-06-01");
    const end = d("2024-12-31");
    expect(annualizePerShareNetIncome(5, start, end)).toBe(8);
    expect(annualizePerShareNetIncome(-5, start, end)).toBe(-8);
  });

  it("합병 합산: 합병법인 −5 + 피합병 0 ÷ 10주 = △0.5 → △0 (floor면 △1)", () => {
    const y = (yr: number) => ({ startDate: new Date(Date.UTC(yr, 0, 1)), endDate: new Date(Date.UTC(yr, 11, 31)) });
    const r = computeMergerPerShareNetIncome({
      mergerRegistrationDate: new Date(Date.UTC(2023, 0, 1)),
      postMergerShares: 10,
      acquirer: [
        { shares: 10, netIncome: 20, ...y(2024) },
        { shares: 10, netIncome: 0, ...y(2023) },
        { shares: 10, netIncome: -5, ...y(2022) },
      ],
      targetFiscalYears: [],
    });
    expect(r.perShare).toEqual([2, 0, 0]);
  });
});

describe("§56① 후단 고지 — 가중평균이 음수일 때만", () => {
  const NOTICE = /가중평균액이 음수 — §56① 후단/;

  it("사례 (6): 2022만 △106이고 가중평균 1,166(양수) → 고지 없음", () => {
    expect(r.fiscalYearBreakdowns[2].perShareNetIncome).toBe(-106);
    expect(r.weightedNetIncomePerShare).toBe(1_166);
    expect(r.warnings.some((w) => NOTICE.test(w))).toBe(false);
  });

  it("2024 소득금액 △500,000,000 → 가중평균 음수 → 0 처리 + 고지", () => {
    const [fy2024, ...rest] = input.fiscalYears;
    const neg = evaluateUnlistedStockV2({
      ...input,
      fiscalYears: [{ ...fy2024, taxableIncome: -500_000_000 }, ...rest],
    });
    expect(neg.weightedNetIncomePerShare).toBe(0);
    expect(neg.warnings.some((w) => NOTICE.test(w))).toBe(true);
  });
});
