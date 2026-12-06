/**
 * 합병 합산 경로 × 합병법인 자체 자본변동 — 피합병 사업연도 없는 연도 분모 §17의3⑤ 환산 anchor
 *
 * 근거: 상증칙 §17의3⑤ · 서면4팀-945(2007.3.21.)(피합병 사업연도 없는 연도 = 합병법인 당해 사업연도말
 *   발행주식총수, 합병신주 환산 없음) · 상증통 63-56…12(겹치는 연도 = 합병후 발행주식총수).
 *
 * 공통 시료: 평가기준일 2024-03-31 · 발행주식총수 2,000 · 순손익액 연 60,000,000 ×3 · 환원율 10% ·
 *   자산 100,000,000(부채 0) · 대기업 · 무상증자 2023-06-30 +1,000주(1,000→2,000).
 * 수정 전(master 3684dfb66) 실측: 피합병 없음 1주당 [30,000, 60,000, 60,000] · 평가액 610,324,000 /
 *   피합병 있음 [30,000, 30,000, 60,000] · 490,324,000.
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { UnlistedCapitalChange } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { MergerNetIncomeContext } from "@/lib/tax-engine/types/merger-net-income.types";
import { BESSHI_P6_SECTION7 } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

const NET_ASSET: UnlistedStockValuationInput["netAssetValueRaw"] = {
  bsTotalAssets: 100_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0,
  paidInCapitalIncrease: 0, otherEarnedRights: 0, prepaidExpenses: 0,
  preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0,
  farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
  otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const FREE_ISSUE: UnlistedCapitalChange = { changeType: "free_issue", changeDate: d("2023-06-30"), sharesIssued: 1000 };

function input(
  capitalChanges: UnlistedCapitalChange[],
  mergerContext?: MergerNetIncomeContext,
  totalShares = 2000,
): UnlistedStockValuationInput {
  return {
    corpName: "합병×자체증자",
    businessStartDate: d("2000-01-01"),
    evaluationDate: d("2024-03-31"),
    faceValuePerShare: 5000,
    totalShares,
    ownedShares: totalShares,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 60_000_000 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 60_000_000 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: d("2021-12-31"), taxableIncome: 60_000_000 },
    ],
    capitalChanges,
    netAssetValueRaw: NET_ASSET,
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
    mergerContext,
  };
}

function acquirer(shares: [number, number, number]): MergerNetIncomeContext["acquirer"] {
  return [
    { shares: shares[0], netIncome: 60_000_000, startDate: d("2023-01-01"), endDate: d("2023-12-31") },
    { shares: shares[1], netIncome: 60_000_000, startDate: d("2022-01-01"), endDate: d("2022-12-31") },
    { shares: shares[2], netIncome: 60_000_000, startDate: d("2021-01-01"), endDate: d("2021-12-31") },
  ];
}

const NO_TARGET: MergerNetIncomeContext = {
  mergerRegistrationDate: d("2023-01-01"),
  postMergerShares: 2000,
  acquirer: acquirer([2000, 1000, 1000]),
  targetFiscalYears: [],
};

const WITH_TARGET: MergerNetIncomeContext = {
  mergerRegistrationDate: d("2022-07-01"),
  postMergerShares: 2000,
  acquirer: acquirer([2000, 1000, 1000]),
  targetFiscalYears: [{ netIncome: 0, startDate: d("2022-01-01"), endDate: d("2022-06-30") }],
};

const hasWarning = (w: string[], s: string) => w.some((x) => x.includes(s));

describe("합병 합산 × 자체 자본변동 — §17의3⑤ 환산 분모", () => {
  it("[기준] 합병 없음 — 환산주식수 2,000×3 · 1주당 30,000×3 · 평가액 430,324,000", () => {
    const r = evaluateUnlistedStockV2(input([FREE_ISSUE]));
    expect(r.fiscalYearBreakdowns.map((f) => f.convertedShares)).toEqual([2000, 2000, 2000]);
    expect(r.fiscalYearBreakdowns.map((f) => f.perShareNetIncome)).toEqual([30000, 30000, 30000]);
    expect(r.totalValuation).toBe(430_324_000);
  });

  it("[C-1] 피합병 없음 — 2022·2021 분모 1,000×(2,000÷1,000)=2,000 → 합병 없음과 같은 430,324,000", () => {
    const r = evaluateUnlistedStockV2(input([FREE_ISSUE], NO_TARGET));
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 2000, 2000]);
    expect(r.mergerResult?.perShare).toEqual([30000, 30000, 30000]);
    expect(r.mergerResult?.breakdown.map((b) => b.acquirerSharesBeforeConversion)).toEqual([undefined, 1000, 1000]);
    expect(r.totalValuation).toBe(430_324_000);
    expect(r.appliedRules.some((a) => a.includes("합병 합산 분모 환산") && a.includes("1건"))).toBe(true);
    // 겹치는 연도가 없으므로 (B) 경고 없음
    expect(hasWarning(r.warnings, "합병후 발행주식총수를 그대로")).toBe(false);
  });

  it("[C-2] 피합병 2022 상반기 — 2022는 합병후 2,000 그대로 · 2021만 환산 → [30,000×3] + (B) 경고", () => {
    const r = evaluateUnlistedStockV2(input([FREE_ISSUE], WITH_TARGET));
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 2000, 2000]);
    expect(r.mergerResult?.perShare).toEqual([30000, 30000, 30000]);
    expect(r.mergerResult?.breakdown.map((b) => b.acquirerSharesBeforeConversion)).toEqual([undefined, undefined, 1000]);
    expect(r.totalValuation).toBe(430_324_000);
    // 2023-06-30 > 합병등기일 2022-07-01 → (B) 확인 필요
    expect(hasWarning(r.warnings, "합병후 발행주식총수를 그대로")).toBe(true);
  });

  it("[C-2b] 피합병 있음 · 자본변동이 합병등기일 전 — (B) 경고 없음", () => {
    const early: UnlistedCapitalChange = { changeType: "free_issue", changeDate: d("2022-03-31"), sharesIssued: 1000 };
    const ctx: MergerNetIncomeContext = { ...WITH_TARGET, acquirer: acquirer([2000, 2000, 1000]) };
    const r = evaluateUnlistedStockV2(input([early], ctx));
    // 2021 분모 1,000 × (2,000÷1,000) = 2,000 (전진: 2021말 1,000 + 0)
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 2000, 2000]);
    expect(hasWarning(r.warnings, "합병후 발행주식총수를 그대로")).toBe(false);
  });

  it("[C-3] 유상감자 2023-06-30 −1,000(2,000→1,000) — 2022·2021 분모 2,000×(1,000÷2,000)=1,000 → 1주당 60,000×3", () => {
    const reduction: UnlistedCapitalChange = {
      changeType: "capital_reduction", changeDate: d("2023-06-30"), sharesIssued: 1000, pricePerShare: 5000,
    };
    const ctx: MergerNetIncomeContext = { ...NO_TARGET, postMergerShares: 1000, acquirer: acquirer([1000, 2000, 2000]) };
    const r = evaluateUnlistedStockV2(input([reduction], ctx, 1000));
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([1000, 1000, 1000]);
    expect(r.mergerResult?.perShare).toEqual([60000, 60000, 60000]);
  });

  it("[C-4] 합병등기일과 같은 날 자본변동 — 합병신주로 보고 환산 제외 + 확인 필요 경고", () => {
    const sameDay: UnlistedCapitalChange = { changeType: "free_issue", changeDate: d("2023-01-01"), sharesIssued: 1000 };
    const r = evaluateUnlistedStockV2(input([sameDay], NO_TARGET));
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 1000, 1000]);
    expect(r.mergerResult?.perShare).toEqual([30000, 60000, 60000]);
    expect(hasWarning(r.warnings, "같은 날 자본변동 1건은 합병신주 발행으로 보고")).toBe(true);
  });

  it("[C-5] 합병 뒤 증자 · 합병신주 있음 — 직전 잔고는 다음 연도말에서 후진(합병신주 포함), 합병신주 자체는 환산 안 함", () => {
    // 2021말 1,000 · 2022말 1,000 · 합병 2023-01-01 +500(1,500) · 무상증자 2023-06-30 +1,500(1,500→3,000) · 2023말 3,000
    const issue: UnlistedCapitalChange = { changeType: "free_issue", changeDate: d("2023-06-30"), sharesIssued: 1500 };
    const ctx: MergerNetIncomeContext = { ...NO_TARGET, postMergerShares: 1500, acquirer: acquirer([3000, 1000, 1000]) };
    const r = evaluateUnlistedStockV2(input([issue], ctx, 3000));
    // 비율 3,000÷1,500 = 2 → 1,000 × 2 = 2,000 (합병신주 500은 환산하지 않음 — 전진 1,000 기준이면 2,500이 된다)
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([3000, 2000, 2000]);
    expect(r.mergerResult?.perShare).toEqual([20000, 30000, 30000]);
  });

  it("[C-7] JSON 왕복(날짜가 ISO 문자열로 도달) — 합병 경로 날짜도 정규화해 C-1·C-2와 같은 값", () => {
    const rt = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const r1 = evaluateUnlistedStockV2(rt(input([FREE_ISSUE], NO_TARGET)));
    expect(r1.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 2000, 2000]);
    expect(r1.totalValuation).toBe(430_324_000);
    const r2 = evaluateUnlistedStockV2(rt(input([FREE_ISSUE], WITH_TARGET)));
    expect(r2.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 2000, 2000]);
    expect(r2.mergerResult?.perShare).toEqual([30000, 30000, 30000]);
    expect(hasWarning(r2.warnings, "합병후 발행주식총수를 그대로")).toBe(true);
  });

  it("[C-6] 자본변동 없음 — 분모·echo 불변(acquirerSharesBeforeConversion 없음)", () => {
    const r = evaluateUnlistedStockV2(input([], NO_TARGET));
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 1000, 1000]);
    expect(r.mergerResult?.breakdown.every((b) => !("acquirerSharesBeforeConversion" in b))).toBe(true);
  });
});

describe("리뷰 nit 후속 — 자본변동 여러 건 · 환산 전 주식수 표시", () => {
  it("[C-8] 2022-03-31 +500(1,000→1,500) · 2023-06-30 +500(1,500→2,000), 등기 2023-01-01 사이 — 분모 [2000,2000,2000]", () => {
    const caps: UnlistedCapitalChange[] = [
      { changeType: "free_issue", changeDate: d("2022-03-31"), sharesIssued: 500 },
      { changeType: "free_issue", changeDate: d("2023-06-30"), sharesIssued: 500 },
    ];
    const ctx: MergerNetIncomeContext = { ...NO_TARGET, acquirer: acquirer([2000, 1500, 1000]) };
    const r = evaluateUnlistedStockV2(input(caps, ctx));
    // 2021: 1,000 × 1,500/1,000 × 2,000/1,500 = 2,000 · 2022: 1,500 × 2,000/1,500 = 2,000
    expect(r.mergerResult?.breakdown.map((b) => b.sharesUsed)).toEqual([2000, 2000, 2000]);
    expect(r.mergerResult?.breakdown.map((b) => b.acquirerSharesBeforeConversion)).toEqual([undefined, 1500, 1000]);
    expect(r.totalValuation).toBe(evaluateUnlistedStockV2(input(caps)).totalValuation);
  });

  it("[C-9] 별지 제6쪽 부기 — 환산했으면 환산 전 주식수 병기, 아니면 종전 문구", () => {
    const row = { acquirerNetIncome: 60_000_000, targetApportioned: 0, combinedNetIncome: 60_000_000, sharesUsed: 2000, perShare: 30_000 };
    expect(BESSHI_P6_SECTION7.mergerSubNote({ ...row, acquirerSharesBeforeConversion: 1000 })).toBe(
      "상증통 63-56…12 · 합산 순손익액 60,000,000 · 적용 주식수 2,000주(상증칙 §17의3⑤ 환산 · 환산 전 1,000주)",
    );
    expect(BESSHI_P6_SECTION7.mergerSubNote(row)).toBe("상증통 63-56…12 · 합산 순손익액 60,000,000 · 적용 주식수 2,000주");
  });
});
