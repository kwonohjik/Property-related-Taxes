/**
 * 상증령 §54④ 순자산가치 단독 사유가 겹칠 때 — docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.3
 *
 * 1·2·6호가 하나라도 있으면 조건 없이 순자산가치, 3·5호만 있으면 단서 비교, 영업권 제외는 1·3호 / 2호(단서 비해당) / 3년 결손.
 * 모든 조합을 「같은 판정이 나와야 하는 단일 사유」와 비교한다(단일 사유의 값은 기존 anchor가 고정).
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { netAssetOnlyReasonsOf } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { section54_4_2OverlapNote } from "@/lib/tax-engine/property-valuation/section-54-4-2-business-period";
import type {
  UnlistedNetAssetOnlyReason as Reason,
  UnlistedStockValuationInput,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const ALL: Reason[] = ["liquidation", "lt3y", "real_estate_80", "stock_holding_80", "remaining_3y"];
const SUBSETS = Array.from({ length: 32 }, (_, bits) => ALL.filter((_r, i) => bits & (1 << i)));

function input(patch: Partial<UnlistedStockValuationInput>, income = 600_000_000): UnlistedStockValuationInput {
  const fy = (y: number) => ({
    fiscalYearLabel: String(y),
    fiscalYearEndDate: new Date(`${y}-12-31`),
    taxableIncome: income,
  });
  return {
    corpName: "x",
    businessStartDate: new Date("2000-01-01"),
    evaluationDate: new Date("2026-06-30"),
    faceValuePerShare: 5_000,
    totalShares: 10_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [fy(2025), fy(2024), fy(2023)],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 2_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
      otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 1_000_000_000,
      corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
      otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
    ...patch,
  };
}
const value = (i: UnlistedStockValuationInput) => {
  const r = evaluateUnlistedStockV2(i);
  return { final: r.finalPerShareValue, netAsset: r.netAssetTotal, basis: r.netAssetOnlyBasis };
};

describe("3호 + 6호 — 단일 선택으로는 넣을 수 없던 경우", () => {
  it("6호로 조건 없이 순자산가치, 3호로 영업권 제외 → 1주당 100,000", () => {
    expect(value(input({ netAssetOnlyReasons: ["real_estate_80", "remaining_3y"] })).final).toBe(100_000);
    expect(value(input({ netAssetOnlyReasons: ["real_estate_80"] })).final).toBe(400_000);
    expect(value(input({ netAssetOnlyReasons: ["remaining_3y"] })).final).toBe(175_815);
  });
  it("고른 순서와 무관하다", () => {
    expect(value(input({ netAssetOnlyReasons: ["remaining_3y", "real_estate_80"] })).final).toBe(100_000);
  });
});

describe("사유 조합 전수 — 같은 판정의 단일 사유와 같은 값", () => {
  const dates = ["2026-02-26", "2026-06-30"]; // 3·5호 단서 신설 전·후
  const incomes = [600_000_000, 20_000_000]; // 가중평균 > / < 순자산가치
  const treasuries = [
    undefined,
    { shares: 1_000, purpose: "temporary_holding" as const },
    { shares: 1_000, purpose: "cancellation" as const },
  ];
  for (const date of dates)
    for (const income of incomes)
      for (const treasuryStock of treasuries)
        it(`${date} · 순손익 ${income} · 자기주식 ${treasuryStock?.purpose ?? "없음"}`, () => {
          const evaluationDate = new Date(date);
          let triggered = 0;
          for (const auto of [false, true])
            for (const proviso of [false, true])
              for (const loss of [false, true])
                for (const reasons of SUBSETS) {
                  const has = (r: Reason) => reasons.includes(r);
                  const lt3y = has("lt3y") || auto;
                  const unconditional = has("liquidation") || lt3y || has("remaining_3y");
                  const conditional = has("real_estate_80") || has("stock_holding_80");
                  const noGoodwill = has("liquidation") || has("real_estate_80") || (lt3y && !proviso) || loss;
                  const single: Reason | undefined = unconditional
                    ? noGoodwill ? "liquidation" : "remaining_3y"
                    : conditional
                      ? noGoodwill ? "real_estate_80" : "stock_holding_80"
                      : undefined;
                  const actual = value(
                    input(
                      {
                        evaluationDate,
                        treasuryStock,
                        netAssetOnlyReasons: reasons,
                        isContinuousLossLastThreeYears: loss,
                        ...(auto ? { businessStartDate: new Date("2024-01-01") } : {}),
                        ...(proviso ? { goodwillInputs: { section55_3_2Proviso: true } } : {}),
                      },
                      income,
                    ),
                  );
                  const expected = value(
                    input(
                      {
                        evaluationDate,
                        treasuryStock,
                        netAssetOnlyReason: single,
                        isContinuousLossLastThreeYears: single ? false : loss,
                      },
                      income,
                    ),
                  );
                  expect(actual, JSON.stringify({ reasons, auto, proviso, loss })).toEqual(expected);
                  if (actual.basis) triggered++;
                }
          expect(triggered).toBeGreaterThan(0);
        });
});

describe("netAssetOnlyReasonsOf — 저장분 호환", () => {
  it("배열이 없으면 단일 값, 있으면(빈 배열 포함) 배열", () => {
    expect(netAssetOnlyReasonsOf({ netAssetOnlyReason: "lt3y" })).toEqual(["lt3y"]);
    expect(netAssetOnlyReasonsOf({ netAssetOnlyReason: "lt3y", netAssetOnlyReasons: [] })).toEqual([]);
    expect(netAssetOnlyReasonsOf({})).toEqual([]);
  });
  it("호 순서로 정렬하고 중복을 없앤다", () => {
    expect(netAssetOnlyReasonsOf({ netAssetOnlyReasons: ["remaining_3y", "liquidation", "remaining_3y"] })).toEqual([
      "liquidation",
      "remaining_3y",
    ]);
  });
});

describe("자동 2호와 겹칠 때 안내 문구", () => {
  it("3호 + 6호 → 단서는 3호에만 있다", () => {
    expect(section54_4_2OverlapNote(["real_estate_80", "remaining_3y"], new Date("2026-06-30"))).toBe(
      "선택한 순자산가치 사유(3호·6호)와 2호가 함께 해당 — 2호 우선(3호 단서 판정 없이 순자산가치)",
    );
  });
  it("1호만 고르면 문구 없음", () => {
    expect(section54_4_2OverlapNote(["liquidation"], new Date("2026-06-30"))).toBeNull();
  });
});
