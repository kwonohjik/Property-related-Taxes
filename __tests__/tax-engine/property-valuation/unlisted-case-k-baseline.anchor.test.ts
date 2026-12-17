import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

/**
 * 사례 K 기준 anchor — 교재 종합사례(평가기준일 2025.3.20.)의 해답 칸값을 그대로 넣었을 때의 엔진 결과.
 * 계획: docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md PR-0a (엔진 무변경).
 *
 * 목적: PDF 자동 입력(PR-0b·0c·0d·3)이 엔진·매핑을 바꾸기 전의 기준선. 이후 PR이 이 값을 움직이면
 * 그 PR이 의도한 변경인지 이 파일에서 드러난다.
 *
 * 교재 대조(별지 제4호 서식 부표3 해답):
 *   제1쪽 ④ 377,183 · ⑤ 153,210 · ㉮ 242,799 · ㉯ 301,746 · ⑥ 301,746 — 엔진과 원 단위 일치.
 *   제5쪽 ①②③ 연도별 순손익액 · 가. 가중평균 1,685,386,380 — 일치.
 *   제4쪽 평가차액 3,785,972,591 — 아래 행 합계(자산 3,644,729,331 − 부채 △141,243,260)와 일치.
 *   제2쪽 「다」(= ⑧ − ⑲)만 교재가 41,490,185,111로 적었다. 교재 자신의 ⑧ 55,586,360,723 − ⑲ 14,096,175,652
 *   = 41,490,185,071이므로 교재의 40원 뺄셈 실수다(엔진이 맞다). ④는 어느 값으로 나눠도 377,183이라 1주당 결과는 같다.
 */
const d = (s: string) => new Date(s);
const asset = (name: string, evaluationAmount: number, bookAmount: number): EvaluationDeltaRow => ({
  rowId: `a-${name}`, category: "asset", accountName: name, evaluationAmount, bookAmount,
});
const liability = (name: string, evaluationAmount: number, bookAmount: number): EvaluationDeltaRow => ({
  rowId: `l-${name}`, category: "liability", accountName: name, evaluationAmount, bookAmount,
});

const caseK = (): UnlistedStockValuationInput => ({
  corpName: "사례 K",
  businessStartDate: d("1991-04-19"),
  evaluationDate: d("2025-03-20"),
  faceValuePerShare: 10_000,
  totalShares: 110_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    {
      fiscalYearLabel: "2024", fiscalYearStartDate: d("2024-01-01"), fiscalYearEndDate: d("2024-12-31"),
      taxableIncome: 2_528_625_298, addRefundInterest: 500_000, addLossFromDividend: 10_000_000,
      subCorporateTax: 412_866_301, subAdditionalTaxes: 48_572_505, subFines: 877_520,
      subEntertainmentExcess: 300_000, subNonBusinessCarExpenses: 18_969_658, subInterestPayment: 46_840_650,
    },
    {
      fiscalYearLabel: "2023", fiscalYearStartDate: d("2023-01-01"), fiscalYearEndDate: d("2023-12-31"),
      taxableIncome: 1_226_450_424, addLossFromDividend: 10_000_000, addCarriedDonation: 9_000_000,
      subCorporateTax: 214_540_084, subAdditionalTaxes: 24_679_008, subFines: 744_870,
      subEntertainmentExcess: 1_000_000, subNonBusinessCarExpenses: 37_339_719, subInterestPayment: 12_268_408,
    },
    {
      fiscalYearLabel: "2022", fiscalYearStartDate: d("2022-01-01"), fiscalYearEndDate: d("2022-12-31"),
      taxableIncome: 3_093_061_442, addLossFromDividend: 10_000_000, addCarriedCarPayment: 4_265_934,
      subCorporateTax: 596_112_288, subAdditionalTaxes: 63_331_228, subFines: 292_000,
      subWithholdingPenalty: 253_556_430, subDonationExcess: 9_000_000, subEntertainmentExcess: 700_000,
      subNonBusinessCarExpenses: 39_911_926, subInterestPayment: 11_457_886,
    },
  ],
  capitalChanges: [{ changeType: "paid_in", changeDate: d("2024-03-27"), sharesIssued: 10_000, pricePerShare: 10_000 }],
  netAssetValueRaw: {
    bsTotalAssets: 51_036_922_796,
    assetValuationDelta: 0,
    corpTaxReservedAmount: 265_465_336,
    paidInCapitalIncrease: 0,
    otherEarnedRights: 498_000_000,
    prepaidExpenses: 0,
    preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 13_752_605_132,
    corporateTaxPayable: 80_000_000,
    farmingSurtax: 0,
    localIncomeTax: 8_000_000,
    dividendPayable: 124_327_260,
    retirementProvision: 131_243_260,
    otherProvision: 0,
    reserveExcluded: 0,
    allowanceExcluded: 0,
    deferredTaxAdjustment: 0,
    evaluationDeltaRows: [
      asset("매출채권", 2_986_106_372, 2_956_245_314),
      asset("미수수익", 10_201_485, 12_058_493),
      asset("미수금", 23_922_949, 23_683_720),
      asset("외화외상매출금", 4_540_547_495, 4_495_142_021),
      asset("외상매출금", 1_261_457_527, 1_248_842_952),
      asset("제품", 5_316_479_563, 5_283_466_245),
      asset("원재료", 2_496_925_209, 2_194_480_246),
      asset("매도가능증권", 1_800_000_000, 1_601_200_000),
      asset("토지", 5_467_972_000, 5_202_788_049),
      asset("건물", 4_789_670_627, 2_256_899_037),
      asset("구축물", 2_300_709_068, 2_067_306_887),
      asset("개발비", 0, 50_000),
      asset("이연법인세자산", 0, 7_100_000),
      liability("퇴직급여충당부채", 0, 131_243_260),
      liability("판매보증충당부채", 0, 10_000_000),
    ],
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "small",
});

describe("사례 K 기준 anchor (PR-0a — 엔진 무변경 기준선)", () => {
  const r = evaluateUnlistedStockV2(caseK());

  it("[CK-1] 제1쪽 — ③ 41,490,185,071(교재 …111은 40원 뺄셈 실수) · ④ 377,183 · ⑤ 153,210 · ㉮ 242,799 · ㉯ 301,746 · ⑥ 301,746", () => {
    expect(r.netAssetTotal).toBe(41_490_185_071);
    expect(r.netAssetPerShare).toBe(377_183);
    expect(r.netIncomePerShare).toBe(153_210);
    expect(r.weightedAvgPerShare).toBe(242_799);
    expect(r.netAssetFloor80).toBe(301_746);
    expect(r.netAssetFloorApplied).toBe(true);
    expect(r.finalPerShareValue).toBe(301_746);
  });

  it("[CK-2] 제5쪽 — 연도별 순손익액 2,013,198,664 · 964,878,335 · 2,142,965,618 · 가중평균 1,685,386,380", () => {
    expect(r.fiscalYearBreakdowns.map((y) => y.finalNetIncome)).toEqual([2_013_198_664, 964_878_335, 2_142_965_618]);
    expect(r.goodwillCalculation?.weightedAvg3y).toBe(1_685_386_380);
  });

  it("[CK-3] 제5쪽 영업권 0 — 나 842,693,190 < 마 4,149,018,507(자기자본 × 10%)", () => {
    expect(r.goodwillCalculation?.weightedAvgHalf).toBe(842_693_190);
    expect(r.goodwillCalculation?.selfCapitalRate).toBe(4_149_018_507);
    expect(r.goodwillCalculation?.goodwillFinal).toBe(0);
  });
});
