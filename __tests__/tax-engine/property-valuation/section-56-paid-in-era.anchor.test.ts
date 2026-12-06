/**
 * 상증령 §56③·⑤ 유상증자·유상감자 연혁 게이트 anchor — 교재 「계산사례 ①~⑤」(2026-12-06 대조).
 *
 * - 부칙 <대통령령 제23040호> 제5조: §56③·⑤ 개정규정은 2011.7.25. 시행 후 최초 상속·증여분부터.
 *   그 전 §56② 단서는 무상증자·무상감자만 환산, 유상증자 순손익액 가산도 없다(MST 77435·115327 실독).
 * - 교재 ①의 「종전 규정」·「개정 후」 두 열을 평가기준일 2011.7.24.·2011.7.25.로 옮겨 원 단위 고정한다
 *   (2017.4.1. 전이라 §54① 단서 순자산 하한이 없어 교재 1주당 가치·총 주식가치와 그대로 비교된다).
 * - 교재 ①·②의 2022.7.30. 평가는 ⑥-㉠ 가중평균까지 교재와 같고, 최종 가액은 §54① 단서 80% 하한(16,000원)이다
 *   — 교재는 하한을 생략했다.
 */

import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { calcConvertedShares } from "@/lib/tax-engine/property-valuation/converted-shares";
import { hasSection56PaidInRule } from "@/lib/tax-engine/property-valuation/section-56-paid-in-era";
import { hasSection56FreeReductionRule } from "@/lib/tax-engine/property-valuation/section-56-paid-in-era";
import { convertMergerAcquirerShares } from "@/lib/tax-engine/property-valuation/merger-share-conversion";
import type { MergerNetIncomeContext } from "@/lib/tax-engine/types/merger-net-income.types";
import type {
  UnlistedStockValuationInput,
  UnlistedCapitalChange,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const NET_ASSET_20000_X_200000: UnlistedStockValuationInput["netAssetValueRaw"] = {
  bsTotalAssets: 4_000_000_000,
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
  otherProvision: 0,
  reserveExcluded: 0,
  allowanceExcluded: 0,
  deferredTaxAdjustment: 0,
};

/** 교재 ①·② 공통 — 순손익액 1억·2억·3억, 액면 5,000원 10만주 유상증자(주금 5억), 평가기준일 발행주식 20만주 */
function textbookInput(evaluationDate: string, changeDate: string, fyEnds: [string, string, string]): UnlistedStockValuationInput {
  return {
    corpName: "교재 계산사례",
    faceValuePerShare: 5_000,
    evaluationDate: new Date(evaluationDate),
    totalShares: 200_000,
    ownedShares: 1_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "1년전", fiscalYearEndDate: new Date(fyEnds[0]), taxableIncome: 100_000_000 },
      { fiscalYearLabel: "2년전", fiscalYearEndDate: new Date(fyEnds[1]), taxableIncome: 200_000_000 },
      { fiscalYearLabel: "3년전", fiscalYearEndDate: new Date(fyEnds[2]), taxableIncome: 300_000_000 },
    ],
    capitalChanges: [{ changeType: "paid_in", changeDate: new Date(changeDate), sharesIssued: 100_000, pricePerShare: 5_000 }],
    netAssetValueRaw: NET_ASSET_20000_X_200000,
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
  };
}

const perYear = (r: ReturnType<typeof evaluateUnlistedStockV2>) =>
  r.fiscalYearBreakdowns.map((b) => [b.finalNetIncome, b.convertedShares, b.perShareNetIncome]);

describe("§56③·⑤ 시기 게이트 — hasSection56PaidInRule 경계", () => {
  it("2011.7.24. 전 false · 2011.7.25. 이후 true · 날짜 모름은 현행(true)", () => {
    expect(hasSection56PaidInRule(new Date("2011-07-24"))).toBe(false);
    expect(hasSection56PaidInRule(new Date("2011-07-25"))).toBe(true);
    expect(hasSection56PaidInRule(undefined)).toBe(true);
  });
});

describe("교재 계산사례 ① 사업연도 전 유상증자 — 종전 규정 / 개정 후 두 열", () => {
  const fy: [string, string, string] = ["2010-12-31", "2009-12-31", "2008-12-31"];

  it("평가기준일 2011.7.24.(종전 규정) — 가산·환산 없음 → 1주당 16,496 · 총 3,299,200,000", () => {
    const r = evaluateUnlistedStockV2(textbookInput("2011-07-24", "2010-06-30", fy));
    expect(perYear(r)).toEqual([
      [100_000_000, 200_000, 500],
      [200_000_000, 100_000, 2_000],
      [300_000_000, 100_000, 3_000],
    ]);
    expect(r.fiscalYearBreakdowns.map((b) => b.capitalIncreaseAdjustment)).toEqual([0, 0, 0]);
    expect(r.weightedNetIncomePerShare).toBe(1_416);
    expect(r.netIncomePerShare).toBe(14_160);
    expect(r.finalPerShareValue).toBe(16_496);
    expect(r.finalPerShareValue * 200_000).toBe(3_299_200_000);
    expect(r.warnings.some((w) => w.includes("2011.7.25. 전") && w.includes("제23040호 부칙 §5"))).toBe(true);
  });

  it("평가기준일 2011.7.25.(개정 후) — 1억+5억×10%×6/12 등 → 1주당 14,120 · 총 2,824,000,000", () => {
    const r = evaluateUnlistedStockV2(textbookInput("2011-07-25", "2010-06-30", fy));
    expect(perYear(r)).toEqual([
      [125_000_000, 200_000, 625],
      [250_000_000, 200_000, 1_250],
      [350_000_000, 200_000, 1_750],
    ]);
    expect(r.weightedNetIncomePerShare).toBe(1_020);
    expect(r.netIncomePerShare).toBe(10_200);
    expect(r.finalPerShareValue).toBe(14_120);
    expect(r.finalPerShareValue * 200_000).toBe(2_824_000_000);
    expect(r.warnings.some((w) => w.includes("제23040호 부칙 §5"))).toBe(false);
  });
});

describe("교재 계산사례 ①·② 원 날짜(평가기준일 2022.7.30.) — ⑥-㉠까지 교재 일치, 최종은 §54① 80% 하한", () => {
  const fy: [string, string, string] = ["2021-12-31", "2020-12-31", "2019-12-31"];

  it("① 2021.6.30. 유상증자 — 625·1,250·1,750 → 가중평균 1,020 → ⑥-㉠ 14,120 · 하한 16,000", () => {
    const r = evaluateUnlistedStockV2(textbookInput("2022-07-30", "2021-06-30", fy));
    expect(perYear(r).map((y) => y[2])).toEqual([625, 1_250, 1_750]);
    expect(r.weightedNetIncomePerShare).toBe(1_020);
    expect(r.weightedAvgPerShare).toBe(14_120);
    expect(r.finalPerShareValue).toBe(16_000);
  });

  it("② 2022.5.30. 유상증자(평가 사업연도 중) — 750·1,250·1,750 → 가중평균 1,083 → ⑥-㉠ 14,498 · 하한 16,000", () => {
    const r = evaluateUnlistedStockV2(textbookInput("2022-07-30", "2022-05-30", fy));
    expect(perYear(r)).toEqual([
      [150_000_000, 200_000, 750],
      [250_000_000, 200_000, 1_250],
      [350_000_000, 200_000, 1_750],
    ]);
    expect(r.weightedNetIncomePerShare).toBe(1_083);
    expect(r.weightedAvgPerShare).toBe(14_498);
    expect(r.finalPerShareValue).toBe(16_000);
  });
});

describe("교재 계산사례 ③~⑤ 환산주식수", () => {
  const conv = (
    total: number,
    evaluationDate: string,
    fy: [string, string, string],
    changes: UnlistedCapitalChange[],
    convertPaidChanges?: boolean,
  ) =>
    calcConvertedShares({
      totalShares: total,
      evaluationDate: new Date(evaluationDate),
      fiscalYearEndDates: fy.map((d) => new Date(d)) as [Date, Date, Date],
      capitalChanges: changes,
      convertPaidChanges,
    }).convertedShares;
  const fy2022: [string, string, string] = ["2021-12-31", "2020-12-31", "2019-12-31"];
  const fy2007: [string, string, string] = ["2006-12-31", "2005-12-31", "2004-12-31"];

  it("③ 사례1 무상증자 2020.5.1. 1,000주·2022.3.1. 2,000주 → 각 8,000주", () => {
    expect(conv(8_000, "2022-05-01", fy2022, [
      { changeType: "free_issue", changeDate: new Date("2020-05-01"), sharesIssued: 1_000 },
      { changeType: "free_issue", changeDate: new Date("2022-03-01"), sharesIssued: 2_000 },
    ])).toEqual([8_000, 8_000, 8_000]);
  });

  it("③ 사례2 무상감자 2020.5.1. 1,000주·2022.3.1. 2,000주 → 각 3,000주", () => {
    expect(conv(3_000, "2022-05-01", fy2022, [
      { changeType: "free_reduction", changeDate: new Date("2020-05-01"), sharesIssued: 1_000 },
      { changeType: "free_reduction", changeDate: new Date("2022-03-01"), sharesIssued: 2_000 },
    ])).toEqual([3_000, 3_000, 3_000]);
  });

  const case4: UnlistedCapitalChange[] = [
    { changeType: "paid_in", changeDate: new Date("2005-06-30"), sharesIssued: 200_000, pricePerShare: 5_000 },
    { changeType: "free_issue", changeDate: new Date("2006-06-30"), sharesIssued: 500_000 },
  ];

  it("④ 2011.7.24. 이전 — 유상증자분은 환산 안 함 → 2004년 1,000,000 × 1,700,000 / 1,200,000", () => {
    // 교재 1,416,667은 반올림 — 엔진은 1주 미만 절사(PR-I 단주 정책, pr-i-fractional-shares.test.ts)
    expect(conv(1_700_000, "2007-05-31", fy2007, case4, false)).toEqual([1_700_000, 1_700_000, 1_416_666]);
  });

  it("④ 같은 자료를 현행 규정으로 — 유상증자까지 환산 → 각 1,700,000 (게이트가 결과를 바꾼다는 대조)", () => {
    expect(conv(1_700_000, "2007-05-31", fy2007, case4)).toEqual([1_700_000, 1_700_000, 1_700_000]);
  });

  it("⑤ 무상감자 200,000주 뒤 무상증자 500,000주 — 종전 규정에서도 각 1,300,000", () => {
    expect(conv(1_300_000, "2007-05-31", fy2007, [
      { changeType: "free_reduction", changeDate: new Date("2005-06-30"), sharesIssued: 200_000 },
      { changeType: "free_issue", changeDate: new Date("2006-06-30"), sharesIssued: 500_000 },
    ], false)).toEqual([1_300_000, 1_300_000, 1_300_000]);
  });
});

describe("합병 합산 경로 분모 — 같은 게이트(convertPaidChanges)", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const ctx: MergerNetIncomeContext = {
    mergerRegistrationDate: d("2009-01-01"),
    postMergerShares: 2_000,
    acquirer: [
      { shares: 2_000, netIncome: 60_000_000, startDate: d("2010-01-01"), endDate: d("2010-12-31") },
      { shares: 1_000, netIncome: 60_000_000, startDate: d("2009-01-01"), endDate: d("2009-12-31") },
      { shares: 1_000, netIncome: 60_000_000, startDate: d("2008-01-01"), endDate: d("2008-12-31") },
    ],
    targetFiscalYears: [],
  };
  const args = {
    ctx,
    hasOverlap: [false, false, false] as const,
    windowChanges: [{ changeType: "paid_in" as const, changeDate: d("2010-06-30"), sharesIssued: 1_000, pricePerShare: 5_000 }],
    totalShares: 2_000,
    evaluationDate: d("2011-03-31"),
  };

  it("유상증자 1,000→2,000 — 종전 규정이면 연도말 실제 주식수 그대로, 현행이면 2배 환산", () => {
    expect(convertMergerAcquirerShares({ ...args, convertPaidChanges: false }).shares).toEqual([2_000, 1_000, 1_000]);
    expect(convertMergerAcquirerShares(args).shares).toEqual([2_000, 2_000, 2_000]);
  });

  it("무상감자 2,000→1,000 — 2000.1.1. 전 규정이면 연도말 실제 주식수 그대로, 현행이면 절반 환산", () => {
    const reduction = { ...args, windowChanges: [{ changeType: "free_reduction" as const, changeDate: d("2010-06-30"), sharesIssued: 1_000 }] };
    const reductionCtx = { ...reduction, ctx: { ...ctx, acquirer: [
      { ...ctx.acquirer[0], shares: 1_000 }, { ...ctx.acquirer[1], shares: 2_000 }, { ...ctx.acquirer[2], shares: 2_000 },
    ] as MergerNetIncomeContext["acquirer"] }, totalShares: 1_000 };
    expect(convertMergerAcquirerShares({ ...reductionCtx, convertFreeReductions: false }).shares).toEqual([1_000, 2_000, 2_000]);
    expect(convertMergerAcquirerShares(reductionCtx).shares).toEqual([1_000, 1_000, 1_000]);
  });
});

describe("§56② 단서 무상감자 시기 게이트 — 2000.1.1. 이후 상속·증여분부터 (대통령령 제16660호 부칙 §2)", () => {
  it("hasSection56FreeReductionRule — 1999.12.31. false · 2000.1.1. true · 날짜 모름 true", () => {
    expect(hasSection56FreeReductionRule(new Date("1999-12-31"))).toBe(false);
    expect(hasSection56FreeReductionRule(new Date("2000-01-01"))).toBe(true);
    expect(hasSection56FreeReductionRule(undefined)).toBe(true);
  });

  // 1996말 6,000 → 1997.6.30. 무상감자 1,000(5,000) → 1998.6.30. 무상증자 500(5,500), 평가기준일 발행주식 5,500
  const changes: UnlistedCapitalChange[] = [
    { changeType: "free_reduction", changeDate: new Date("1997-06-30"), sharesIssued: 1_000 },
    { changeType: "free_issue", changeDate: new Date("1998-06-30"), sharesIssued: 500 },
  ];
  const fy: [string, string, string] = ["1998-12-31", "1997-12-31", "1996-12-31"];

  it("종전 규정 — 무상감자는 환산 안 함, 무상증자만: 1996년 6,000 × 5,500 / 5,000 = 6,600", () => {
    const r = calcConvertedShares({
      totalShares: 5_500,
      evaluationDate: new Date("1999-05-31"),
      fiscalYearEndDates: fy.map((x) => new Date(x)) as [Date, Date, Date],
      capitalChanges: changes,
      convertFreeReductions: false,
    });
    expect(r.convertedShares).toEqual([5_500, 5_500, 6_600]);
    expect(r.windowChangeCount).toBe(1);
  });

  it("orchestrator — 평가기준일 1999.5.31.이면 [5,500, 5,500, 6,600] + 고지 / 2000.1.1.이면 무상감자도 환산 → 각 5,500", () => {
    const base = (evaluationDate: string): UnlistedStockValuationInput => ({
      ...textbookInput(evaluationDate, "1998-06-30", fy),
      totalShares: 5_500,
      capitalChanges: changes,
    });
    const before = evaluateUnlistedStockV2(base("1999-05-31"));
    expect(before.fiscalYearBreakdowns.map((b) => b.convertedShares)).toEqual([5_500, 5_500, 6_600]);
    expect(before.warnings.some((w) => w.includes("2000.1.1. 전") && w.includes("제16660호 부칙 §2"))).toBe(true);

    const after = evaluateUnlistedStockV2(base("2000-01-01"));
    expect(after.fiscalYearBreakdowns.map((b) => b.convertedShares)).toEqual([5_500, 5_500, 5_500]);
    expect(after.warnings.some((w) => w.includes("제16660호 부칙 §2"))).toBe(false);
  });
});
