import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { CorpTaxReservedRow } from "@/lib/tax-engine/property-valuation/corp-tax-reserved";

/**
 * 사례 K(교재 종합사례, 평가기준일 2025.3.20.) 해답 칸값 입력 — 숫자만(교재 원문·PDF는 저장소 밖).
 * 쓰는 곳: unlisted-case-k-baseline.anchor(PR-0a 기준선) · book-value-floor-case-k.anchor(PR-0b 필지·건물별 행).
 */
export const d = (s: string) => new Date(s);
export const asset = (name: string, evaluationAmount: number, bookAmount: number): EvaluationDeltaRow => ({
  rowId: `a-${name}`, category: "asset", accountName: name, evaluationAmount, bookAmount,
});
export const liability = (name: string, evaluationAmount: number, bookAmount: number): EvaluationDeltaRow => ({
  rowId: `l-${name}`, category: "liability", accountName: name, evaluationAmount, bookAmount,
});

export const caseK = (): UnlistedStockValuationInput => ({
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

/**
 * 사례 K 제50호(을) 기말잔액 행(PR-0c) — 합계 1,501,396,038. 교재 해답 ③ 265,465,336 = 「미확정비용」 한 행만 포함.
 * 나머지 행의 처리(㉠·㉡·㉢)는 교재가 제외한 결과를 재현하기 위한 값이다(행별 사유 판단 근거는 아니다).
 */
export const caseKReservedRows = (): CorpTaxReservedRow[] => [
  { rowId: "r-1", accountName: "감가상각비", endingBalance: 927_040_654, treatment: "excluded_valued_asset" },
  { rowId: "r-2", accountName: "미수수익", endingBalance: -12_058_493, treatment: "excluded_valued_asset" },
  { rowId: "r-3", accountName: "미확정비용", endingBalance: 265_465_336, treatment: "included" },
  { rowId: "r-4", accountName: "재고자산평가충당금", endingBalance: 335_458_281, treatment: "excluded_allowance" },
  { rowId: "r-5", accountName: "퇴직급여충당부채", endingBalance: 131_243_260, treatment: "excluded_allowance" },
  { rowId: "r-6", accountName: "퇴직연금부담금", endingBalance: -145_753_000, treatment: "excluded_allowance" },
];
