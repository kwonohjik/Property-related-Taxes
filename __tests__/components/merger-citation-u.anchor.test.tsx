/**
 * anchor: 합병 후 3년 미경과 순손익 합산의 **근거 인용** — 상증령 §56③을 합산 근거로 적지 않는다.
 *
 * 상증령 §56③은 「각 사업연도의 주식수는 각 사업연도 종료일 현재의 발행주식총수」와 단서(증자·감자 환산,
 * 상증칙 §17의3⑤ 위임)만 정하고 **합병 합산 규정이 없다**(2026-11-30 KoreanLaw MST 290845 실측).
 * 합산 근거는 상증통 63-56…12 제2호 · 사업연도가 다르면 개월수 안분은 서면4팀-1071(2004.7.13.).
 *
 * ① 입력 블록(MergerNetIncomeBlock) — 카드 설명·법령 버튼·합병후 발행주식총수 hint에 「§56③」 합산 인용 없음
 * ② 합병법인 「발행주식수」 hint — 피합병 사업연도가 없는 해에만 그 해 분모, 있는 해의 분모는 합병후 발행주식총수
 * ③ 엔진 appliedRules — 합병 합산 문구가 상증통 63-56…12 제2호·서면4팀-1071을 인용하고 §56③을 인용하지 않는다
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MergerNetIncomeBlock } from "@/components/calc/inheritance/unlisted-stock-v2/MergerNetIncomeBlock";
import { MERGER_INITIAL_STATE } from "@/components/calc/inheritance/unlisted-stock-v2/MergerNetIncomeBlock";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { MergerNetIncomeContext } from "@/lib/tax-engine/types/merger-net-income.types";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("① ② MergerNetIncomeBlock 인용·hint", () => {
  const c = render(
    <MergerNetIncomeBlock state={{ ...MERGER_INITIAL_STATE, enabled: true }} onChange={() => {}} />,
  ).container;
  const text = c.textContent ?? "";

  it("① 화면 어디에도 「§56③」이 없다 — 합산 근거는 상증통 63-56…12", () => {
    expect(text).not.toContain("§56③");
    expect(text).toContain("상증통 63-56…12 제2호");
    expect(text).toContain("피합병 사업연도와 겹치는 해의 분모 (상증통 63-56…12)");
  });

  it("① 법령 버튼은 실제 조문(상증령 §56)을 가리키되 라벨이 합산 근거를 주장하지 않는다", () => {
    expect(text).toContain("상증령 §56①③ 1주당 순손익액·주식수");
    expect(text).not.toMatch(/상증령 §56[①-⑩]* 합병/);
  });

  it("② 합병법인 「발행주식수」 hint — 피합병 사업연도 없는 해에만 그 해 분모 · 있는 해는 합병후 발행주식총수", () => {
    const hint =
      "그 사업연도 종료일 현재 실제 발행주식총수. 피합병 사업연도가 없는 해에만 그 해 분모로 씁니다" +
      "(자본금 변동에 넣은 증자·감자는 상증칙 §17의3⑤로 자동 환산). 피합병 사업연도가 있는 해의 분모는 합병후 발행주식총수입니다";
    // 합병법인 전1·2·3년 세 칸 모두 같은 hint
    expect(text.split(hint).length - 1).toBe(3);
  });
});

describe("③ 엔진 appliedRules — 합병 합산 인용", () => {
  const ctx: MergerNetIncomeContext = {
    mergerRegistrationDate: d("2022-07-01"),
    postMergerShares: 2000,
    acquirer: [
      { shares: 2000, netIncome: 60_000_000, startDate: d("2023-01-01"), endDate: d("2023-12-31") },
      { shares: 1000, netIncome: 60_000_000, startDate: d("2022-01-01"), endDate: d("2022-12-31") },
      { shares: 1000, netIncome: 60_000_000, startDate: d("2021-01-01"), endDate: d("2021-12-31") },
    ],
    targetFiscalYears: [{ netIncome: 0, startDate: d("2022-01-01"), endDate: d("2022-06-30") }],
  };
  const input: UnlistedStockValuationInput = {
    corpName: "합병 인용",
    businessStartDate: d("2000-01-01"),
    evaluationDate: d("2024-03-31"),
    faceValuePerShare: 5000,
    totalShares: 2000,
    ownedShares: 2000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 60_000_000 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 60_000_000 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: d("2021-12-31"), taxableIncome: 60_000_000 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 100_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0,
      paidInCapitalIncrease: 0, otherEarnedRights: 0, prepaidExpenses: 0,
      preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0,
      farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
      otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
    mergerContext: ctx,
  };
  const r = evaluateUnlistedStockV2(input);

  it("합산 문구가 상증통 63-56…12 제2호 + 서면4팀-1071을 인용한다", () => {
    const rule = r.appliedRules.find((a) => a.includes("합병 후 3년 미경과"));
    expect(rule).toBeDefined();
    expect(rule!.startsWith(VALUATION.UNLISTED_MERGER_COMBINE_RULE)).toBe(true);
    expect(rule).toContain(`(${VALUATION.UNLISTED_MERGER_TARGET_APPORTION_RULING})`);
    expect(VALUATION.UNLISTED_MERGER_COMBINE_RULE).toBe("상증통 63-56…12 제2호");
    expect(VALUATION.UNLISTED_MERGER_TARGET_APPORTION_RULING).toBe("서면4팀-1071(2004.7.13.)");
  });

  it("합병을 말하는 appliedRules 어느 줄도 「§56③」·「§56 ③」을 인용하지 않는다", () => {
    const mergerRules = r.appliedRules.filter((a) => a.includes("합병"));
    expect(mergerRules.length).toBeGreaterThan(0);
    for (const a of mergerRules) expect(a).not.toMatch(/§56\s*③/);
  });
});
